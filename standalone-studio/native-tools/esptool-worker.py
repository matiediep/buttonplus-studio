"""Private local worker for ROM/stub flashing and Studio USB setup."""
import sys,json,os,hashlib,re,time,secrets
from ipaddress import IPv4Address, AddressValueError
from pathlib import Path
protocol=sys.stdout
sys.stdout=sys.stderr
import esptool
from esptool.logger import EsptoolLogger, log
from esptool.cmds import erase_flash,erase_region,write_flash
from esptool.util import FatalError
from serial import Serial, SerialException
from serial.tools import list_ports
esp=None
FLASH=0x1000000
ALLOWED={0:0x8000,0x8000:0x1000,0xa000:0x2000,0xb000:0x1000,0x210000:0x200000,0x810000:0x200000}
EXPANDED_APPS={0x10000:0x300000,0x310000:0x300000}
# SHA-256 of the supported Studio partition table, padded with 0xff to one sector.
EXPANDED_TABLE_SHA256='367b49719c473dd23a06518443ef53efdd63b237bf36c441c04bb47289e86d38'
SELECTORS={0xa000,0xb000}
BACKUP_REGIONS={0xc000:0x3f4000,0x400000:0x400000,0x800000:0x400000,0xc00000:0x400000,0:0xa000}
RESET_REGIONS={(0x410000,0x204000),(0x614000,0xa000),(0x620000,0x1f0000),(0xa10000,0x400000)}
def emit(value):
 protocol.write(json.dumps(value)+'\n');protocol.flush()
class UploadProgress(EsptoolLogger):
 """Forward only numerical write progress to Desktop, never SDK diagnostics."""
 def progress_bar(self,cur_iter,total_iters,**kwargs):
  """Report at most one event per percent of the current compressed region."""
  if total_iters<=0:return
  percent=cur_iter*100//total_iters
  if percent!=self.last:
   self.last=percent
   emit({'event':'progress','received':cur_iter,'total':total_iters})
upload_progress=UploadProgress()
upload_progress.last=-1
log.set_logger(upload_progress)
def identity():
 info=esp.get_security_info();flags=info['flags']
 mac=':'.join(f'{b:02x}' for b in esp.read_mac())
 capacity=1 << ((esp.flash_id() >> 16)&255)
 return {'mac':mac,'chip':esp.CHIP_NAME,'flashSize':'16MB' if capacity==FLASH else str(capacity),'security':{'chipId':info.get('chip_id'),'flags':flags,'flashCryptCnt':info['flash_crypt_cnt'],'parsedFlags':{'SECURE_BOOT_EN':bool(flags&1),'SECURE_DOWNLOAD_ENABLE':bool(flags&4)}}}
def region(address,size):
 if not isinstance(address,int) or not isinstance(size,int) or address<0 or size<=0 or address+size>FLASH:raise ValueError('Invalid flash range')

def image_write_regions(files):
 """Allow one expanded app write only when the connected flash has the exact Studio table."""
 if not any(item['address'] in EXPANDED_APPS for item in files):
  return ALLOWED
 if len(files)!=1:
  raise ValueError('Write outside allowed region')
 table=esp.read_flash(0x8000,0x1000)
 if hashlib.sha256(table).hexdigest()!=EXPANDED_TABLE_SHA256:
  raise ValueError('Write outside allowed region')
 return EXPANDED_APPS
def port_path(port):
 return port.device.replace('/dev/tty.','/dev/cu.') if sys.platform=='darwin' else port.device

def restart_native_usb_from_rom(loader,port):
 mac=bytes(loader.read_mac()).hex()
 loader._port.close()
 # Give the OS time to release the flashing handle and update its USB ports.
 time.sleep(0.75)
 deadline=time.monotonic()+4
 while time.monotonic()<deadline:
  matches=[port_path(item) for item in list_ports.comports()
           if (item.vid,item.pid)==(port.vid,port.pid) and item.serial_number==port.serial_number]
  if len(matches)==1:
   client=Serial(baudrate=115200,write_timeout=2,exclusive=True)
   client.port=matches[0]
   client.dtr=client.rts=False
   with client:
    rom=esptool.detect_chip(client,connect_mode='usb-reset',connect_attempts=1)
    if rom.CHIP_NAME!='ESP32-S3' or rom.IS_STUB or bytes(rom.read_mac()).hex()!=mac:
     raise ValueError('USB identity changed before restarting the panel.')
    rom.write_reg(rom.RTC_CNTL_OPTION1_REG,0,rom.RTC_CNTL_FORCE_DOWNLOAD_BOOT_MASK)
    rom.watchdog_reset()
    return
  time.sleep(0.25)
 raise ValueError('The same USB panel did not reappear after flash verification.')

def restart_after_flash(loader,verified_recovery):
 if verified_recovery and loader.CHIP_NAME=='ESP32-S3' and loader.get_usb_vid_pid()==(0x303a,0x1001):
  port=next((item for item in list_ports.comports() if port_path(item)==loader._port.port
             and (item.vid,item.pid)==(0x303a,0x1001) and item.serial_number),None)
  if port:
   return restart_native_usb_from_rom(loader,port)
  # With no stable USB serial number, keep the already verified port open.
  try:
   loader.write_reg(loader.RTC_CNTL_OPTION1_REG,0,loader.RTC_CNTL_FORCE_DOWNLOAD_BOOT_MASK)
   loader.watchdog_reset()
   return
  except (OSError,FatalError):
   pass
 loader.hard_reset()

def setup_application(req):
 expected=req['port']
 mac=req['mac']
 version=req['version']
 if not re.fullmatch(r'(?:[a-f0-9]{2}:){5}[a-f0-9]{2}',mac):raise ValueError('Invalid panel MAC')
 request=req['setup']

 def exchange(port,command,timeout=1.5):
  nonce=secrets.token_hex(8)
  port.write(f'\nBPUSB1 {nonce} {mac} {command}\n'.encode('ascii'))
  deadline=time.monotonic()+timeout
  prefix=f'BPUSB1 {nonce} '.encode('ascii')
  while time.monotonic()<deadline:
   line=port.readline(512).strip()
   if line.startswith(prefix):
    fields=line[len(prefix):].decode('ascii',errors='replace').split()
    if len(fields)==2:return fields
  return None,None

 # After reset the OS may assign a different port name to the same USB device.
 # All commands additionally address the verified chip MAC.
 deadline=time.monotonic()+25
 while time.monotonic()<deadline:
  ports=list_ports.comports()
  matches=[p for p in ports if port_path(p)==expected['path'] or
   (p.vid==expected.get('vid') and p.pid==expected.get('pid') and
    ((p.serial_number and p.serial_number==expected.get('serialNumber')) or
     (p.location and p.location==expected.get('location'))))]
  for candidate in matches:
   client=Serial(baudrate=115200,timeout=0.15,write_timeout=2)
   client.port=port_path(candidate)
   client.dtr=client.rts=False
   try:
    with client:
     # Opening the serial port can reset the panel. Keep it open while it boots.
     while time.monotonic()<deadline:
      status,running=exchange(client,'INFO')
      if status=='version':
       if running!=version:return {'error':'The panel started a different firmware version.'}
       return configure_application(client,exchange,request)
      time.sleep(0.25)
   except (OSError,SerialException):
    pass
  time.sleep(0.25)
 return {'error':'The panel did not respond over USB after restart.'}

def configure_application(port,exchange,request):
 result={'detected':True}

 def station_address(timeout):
  deadline=time.monotonic()+timeout
  while time.monotonic()<deadline:
   status,address=exchange(port,'STATUS')
   if status=='wifi-failed':
    raise ValueError('The panel could not join Wi-Fi. Check the network name and password.')
   if status=='storage-failed':
    raise ValueError('The panel joined Wi-Fi but could not save the settings.')
   if status=='online':
    try:
     ip=IPv4Address(address)
     if not (ip.is_unspecified or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved):
      return str(ip)
    except AddressValueError:
     pass
   time.sleep(0.25)
  raise ValueError('The panel did not report a local IP address. Check its Wi-Fi connection.')

 try:
  wifi=request.get('wifi')
  if wifi is not None:
   ssid=wifi['ssid'].encode('utf-8')
   password=wifi['password'].encode('utf-8')
   if not 1<=len(ssid)<=32 or len(password)>64:raise ValueError('Invalid Wi-Fi details.')
   command=f'WIFI {ssid.hex()} {password.hex() or "-"}'
   deadline=time.monotonic()+8
   while True:
    status,_=exchange(port,command,3)
    if status=='connecting':break
    if status is None or status=='busy':
     current,_=exchange(port,'STATUS')
     if current=='connecting':break
     if time.monotonic()<deadline:
      time.sleep(0.25)
      continue
    raise ValueError('The panel did not accept the Wi-Fi details.')
   result.update(wifiConnected=True,address=station_address(30))

  if request.get('pair'):
   if 'address' not in result:
    result['address']=station_address(30)
   deadline=time.monotonic()+8
   while time.monotonic()<deadline:
    status,code=exchange(port,'PAIR')
    if status in ('code','unpaired-code') and re.fullmatch(r'[0-9A-HJKMNP-TV-Z]{5}',code):
     result.update(code=code,unpaired=status=='unpaired-code')
     break
    time.sleep(0.25)
   if 'code' not in result:raise ValueError('The panel did not open secure pairing. Press CONFIG twice to try again.')
 except (OSError,SerialException):
  result['error']='The USB connection was interrupted during setup.'
 except ValueError as error:
  result['error']=str(error)
 return result

def read_embedded_psram_mib(loader):
 """Read the in-package PSRAM size as decoded by esptool from the factory eFuse."""
 try:
  features=loader.get_chip_features()
 except (FatalError, SerialException):
  return 0
 for feature in features:
  capacity=re.fullmatch(r'Embedded PSRAM ([0-9]+)MB(?: \(.*\))?',feature)
  if capacity:
   return int(capacity[1])
 return 0

def close_panel(verified_recovery=False):
 """Release the active USB connection and return the chip to its application."""
 global esp
 loader,esp=esp,None
 if loader:
  try:restart_after_flash(loader,verified_recovery)
  finally:loader._port.close()

def operate(req):
 """Handle local USB requests and admit only compatible panels to a flash session."""
 global esp
 op=req['op']
 if op=='list':return [{'path':port_path(p),'vid':p.vid,'pid':p.pid,'serialNumber':p.serial_number,'location':p.location,'vendorId':f'{p.vid:04x}' if p.vid else None,'productId':f'{p.pid:04x}' if p.pid else None,'friendlyName':p.description} for p in list_ports.comports() if p.vid or 'usb' in p.device.lower() or p.device.startswith('COM')]
 if op=='setup-application':
  if esp:raise ValueError('Close the flash session before USB setup')
  return setup_application(req)
 if op=='connect':
  if esp:raise ValueError('Already connected')
  esp=esptool.detect_chip(req['port'],115200,connect_attempts=3)
  try:
   security=esp.get_security_info()
   if esp.CHIP_NAME!='ESP32-S3' or security.get('chip_id')!=9 or security['flags']&5 or security['flash_crypt_cnt'].bit_count()%2:raise ValueError('Unsupported chip or security configuration')
   # The original V1 can share the S3 and flash size, but has no PSRAM.
   if read_embedded_psram_mib(esp) < 8:
    raise ValueError('V2 base board could not be verified. Use a Button+ V2 or a V1 with the V2 base board upgrade.')
   esp=esp.run_stub();esp.change_baud(460800);esp.flash_set_parameters(FLASH)
   meta=identity()
   if meta['flashSize']!='16MB':raise ValueError('Unsupported flash capacity')
   return meta
  except (Exception, KeyboardInterrupt):
   try:
    close_panel()
   except Exception:
    # Preserve the connection error even if the device has already disconnected.
    pass
   raise
 if op=='close':
  close_panel(req.get('verifiedRecovery') is True)
  return {}
 if not esp:raise ValueError('USB not connected')
 if op=='identity':return identity()
 if op=='read':
  address=req['address'];size=req['size'];region(address,size)
  last=-1
  def progress(received,total,offset=0):
   nonlocal last
   percent=received*100//total
   if percent!=last:last=percent;emit({'event':'progress','received':received,'total':total})
  data=esp.read_flash(address,size,progress)
  if len(data)!=size:raise ValueError('Incomplete verified flash read')
  with open(req['file'],'wb') as f:os.chmod(req['file'],0o600);f.write(data)
  return {'size':len(data),'md5':hashlib.md5(data).hexdigest(),'sha256':hashlib.sha256(data).hexdigest()}
 if op=='md5':
  region(req['address'],req['size']);return {'md5':esp.flash_md5sum(req['address'],req['size'])}
 if op=='erase-factory-flash':
  erase_flash(esp)
  return {}
 if op=='erase-region':
  address=req['address'];size=req['size'];region(address,size)
  if (address,size) not in RESET_REGIONS:raise ValueError('USB erase region is not allowed')
  erase_region(esp,address,size)
  return {}
 if op=='write':
  files=req['files'];phase=req.get('phase');seen=set();buffers=[]
  if not files or phase not in ('image','selector','vendor-image','backup-image'):raise ValueError('Invalid USB write stage')
  if phase=='selector' and (len(files)!=1 or files[0]['address'] not in SELECTORS):raise ValueError('Expected only the start selector')
  allowed={0:0x8000,0x8000:0x1000,0x10000:0x200000} if phase=='vendor-image' else ALLOWED
  if phase=='image':allowed=image_write_regions(files)
  if phase=='backup-image':allowed=BACKUP_REGIONS
  for item in files:
   addr=item['address'];data=Path(item['file']).read_bytes()
   if addr not in allowed or addr in seen or not data or len(data)>allowed[addr]:raise ValueError('Write outside allowed region')
   if phase=='backup-image' and len(data)!=allowed[addr]:raise ValueError('Incomplete backup write region')
   if (addr in SELECTORS)!=(phase=='selector') or (addr in SELECTORS and len(data) not in (0x1000,0x2000)):raise ValueError('Invalid start selector write')
   seen.add(addr);buffers.append((addr,data))
  # Studio reads back each image before making the separate selector request.
  for item in buffers:
   upload_progress.last=-1
   write_flash(esp,[item],flash_size='keep',flash_mode='keep',flash_freq='keep',erase_all=False,compress=True,no_progress=phase!='backup-image')
  return {}
 raise ValueError('Unknown operation')
for line in sys.stdin:
 req={}
 try:
  req=json.loads(line);result=operate(req);emit({'id':req['id'],'result':result})
 except KeyboardInterrupt:emit({'id':req.get('id'),'error':'USB-uitlezing geannuleerd.'})
 except Exception as error:emit({'id':req.get('id'),'error':str(error)})
if esp:
 try:esp.hard_reset()
 except Exception:pass
 esp._port.close()
