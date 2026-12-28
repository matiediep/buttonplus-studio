import io,runpy,sys,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace
class WorkerSafety(unittest.TestCase):
 def setUp(self):
  old=sys.stdin;sys.stdin=io.StringIO('')
  try:self.ns=runpy.run_path(str(Path(__file__).parents[1]/'esptool-worker.py'))
  finally:sys.stdin=old;sys.stdout=self.ns['protocol']
  self.op=self.ns['operate'];self.g=self.op.__globals__;self.g['esp']=object();self.calls=[]
  from esptool.util import get_bytes
  def sdk_input(esp,files,**kw):
   # Use the actual SDK input normalizer: a BytesIO without .name must fail here.
   for address,image in files:
    data,_=get_bytes(image);self.assertEqual(data,b'hello' if address not in (0xa000,0xb000) else b'\xff'*0x1000);self.calls.append((address,kw))
  self.g['write_flash']=sdk_input
 def test_usb_connection_requires_v2_psram_before_flash_access(self):
  """Reject V1-like and unreadable hardware before opening a flash session."""
  from esptool.targets.esp32s3 import ESP32S3ROM
  from esptool.util import FatalError
  self.g['esp']=None

  def unreadable_psram():
   raise FatalError('Read failed')

  loader=SimpleNamespace(
   CHIP_NAME='ESP32-S3',
   get_security_info=lambda:{'chip_id':9,'flags':0,'flash_crypt_cnt':0},
   read_mac=lambda:bytes.fromhex('aabbcc112233'),
   flash_id=lambda:0x184046,
   get_flash_cap=lambda:0,
   get_psram_vendor=lambda:'AP_3v3',
   change_baud=lambda baud:self.calls.append(baud),
   flash_set_parameters=lambda size:self.calls.append(size),
   hard_reset=lambda:self.calls.append('reset'),
   _port=SimpleNamespace(close=lambda:self.calls.append('close')),
  )

  def run_stub():
   self.calls.append('stub')
   return loader

  loader.run_stub=run_stub
  self.g['esptool']=SimpleNamespace(detect_chip=lambda *_args,**_options:loader)
  connect={'op':'connect','port':'test'}
  loader.get_chip_features=lambda:ESP32S3ROM.get_chip_features(loader)
  for read_psram in (lambda:0,lambda:2,lambda:4,lambda:7,unreadable_psram):
   with self.subTest(read_psram=read_psram):
    loader.get_psram_cap=read_psram
    with self.assertRaisesRegex(ValueError,'V2 base board could not be verified'):
     self.op(connect)
    self.assertEqual(self.calls,['reset','close'])
    with self.assertRaisesRegex(ValueError,'USB not connected'):
     self.op({'op':'erase-factory-flash'})
    self.calls.clear()

  for capacity_code in (1,3):
   with self.subTest(capacity_code=capacity_code):
    loader.get_psram_cap=lambda:capacity_code
    self.assertEqual(self.op(connect)['flashSize'],'16MB')
    self.assertEqual(self.calls,['stub',460800,0x1000000])
    self.op({'op':'close'})
    self.calls.clear()

  loader.get_chip_features=lambda:['Embedded PSRAM 32MB (future vendor)']
  self.assertEqual(self.op(connect)['flashSize'],'16MB')
  self.op({'op':'close'})

 def test_verified_recovery_restarts_from_rom_on_the_same_usb_device(self):
  before=SimpleNamespace(device='/dev/cu.test',vid=0x303a,pid=0x1001,serial_number='panel-one')
  after=SimpleNamespace(device='/dev/cu.new',vid=0x303a,pid=0x1001,serial_number='panel-one')
  other=SimpleNamespace(device=before.device,vid=0x303a,pid=0x1001,serial_number='other-panel')
  scans=iter([[before],[other,after]])
  self.g['list_ports']=SimpleNamespace(comports=lambda:next(scans))
  self.g['time']=SimpleNamespace(sleep=lambda delay:self.calls.append(delay),monotonic=lambda:0)
  mac=bytes.fromhex('aabbcc112233')
  rom=SimpleNamespace(CHIP_NAME='ESP32-S3',IS_STUB=False,read_mac=lambda:mac,
                      RTC_CNTL_OPTION1_REG=1,RTC_CNTL_FORCE_DOWNLOAD_BOOT_MASK=2,
                      write_reg=lambda *args:self.calls.append(args),
                      watchdog_reset=lambda:self.calls.append('watchdog'))
  class Client:
   def __init__(self,**_options):pass
   def __enter__(self):self_outer.calls.append(self.port);return self
   def __exit__(self,*_error):self_outer.calls.append('new port closed')
  self_outer=self
  self.g['Serial']=Client
  def detect(_client,**options):
   self.assertEqual(options,{'connect_mode':'usb-reset','connect_attempts':1})
   return rom
  self.g['esptool']=SimpleNamespace(detect_chip=detect)
  loader=SimpleNamespace(CHIP_NAME='ESP32-S3',get_usb_vid_pid=lambda:(0x303a,0x1001),
                         read_mac=lambda:mac,
                         _port=SimpleNamespace(port=before.device,close=lambda:self.calls.append('old port closed')))
  self.ns['restart_after_flash'](loader,True)
  self.assertEqual(self.calls,['old port closed',0.75,after.device,(1,0,2),'watchdog','new port closed'])
  self.calls.clear()
  scans=iter([[before],[after]])
  rom.read_mac=lambda:bytes.fromhex('aabbcc112234')
  with self.assertRaisesRegex(ValueError,'identity changed'):
   self.ns['restart_after_flash'](loader,True)
  self.assertNotIn('watchdog',self.calls)
 def test_verified_recovery_can_restart_the_existing_port_without_a_usb_serial_number(self):
  def watchdog():
   self.calls.append('watchdog')
  loader=SimpleNamespace(CHIP_NAME='ESP32-S3',get_usb_vid_pid=lambda:(0x303a,0x1001),
                         RTC_CNTL_OPTION1_REG=1,RTC_CNTL_FORCE_DOWNLOAD_BOOT_MASK=2,
                         write_reg=lambda *args:self.calls.append(args),watchdog_reset=watchdog,
                         hard_reset=lambda:self.calls.append('hard'),
                         _port=SimpleNamespace(port='/dev/cu.test',close=lambda:self.calls.append('close')))
  self.g['list_ports']=SimpleNamespace(comports=lambda:[])
  self.g['esp']=loader
  self.op({'op':'close','verifiedRecovery':True})
  self.assertEqual(self.calls,[(1,0,2),'watchdog','close'])
  self.assertIsNone(self.g['esp'])
  self.calls.clear()
  self.g['esp']=loader
  self.op({'op':'close'})
  self.assertEqual(self.calls,['hard','close'])
  self.calls.clear()
  def disconnected():
   raise OSError('reset failed')
  loader.watchdog_reset=disconnected
  self.g['esp']=loader
  self.op({'op':'close','verifiedRecovery':True})
  self.assertEqual(self.calls,[(1,0,2),'hard','close'])
 def test_write_commits_selector_last_and_never_erases_all(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'block';p.write_bytes(b'hello')
   selector=Path(d)/'selector';selector.write_bytes(b'\xff'*0x1000)
   self.op({'op':'write','phase':'image','files':[{'address':0x810000,'file':str(p)}]})
   self.op({'op':'write','phase':'selector','files':[{'address':0xb000,'file':str(selector)}]})
  self.assertEqual([x[0] for x in self.calls],[0x810000,0xb000]);self.assertTrue(all(x[1]['erase_all'] is False for x in self.calls))
 def test_factory_mode_uses_full_erase_and_writes_vendor_app0(self):
  self.g['erase_flash']=lambda esp:self.calls.append('factory-erase')
  self.op({'op':'erase-factory-flash'})
  with tempfile.TemporaryDirectory() as d:
   app=Path(d)/'app';app.write_bytes(b'hello')
   self.op({'op':'write','phase':'vendor-image','files':[{'address':0x10000,'file':str(app)}]})
   with self.assertRaises(ValueError):
    self.op({'op':'write','phase':'vendor-image','files':[{'address':0x210000,'file':str(app)}]})
  self.assertEqual(self.calls[0],'factory-erase')
  self.assertEqual(self.calls[1][0],0x10000)
 def test_backup_write_requires_exact_regions_and_protects_the_selector(self):
  self.g['write_flash']=lambda esp,files,**kw:self.calls.extend((addr,len(data)) for addr,data in files)
  with tempfile.TemporaryDirectory() as d:
   backup=Path(d)/'backup';backup.write_bytes(b'\xff'*0xa000)
   for addr in [0xa000,0x400000,0x10000]:
    with self.assertRaises(ValueError):
     self.op({'op':'write','phase':'backup-image','files':[{'address':addr,'file':str(backup)}]})
   self.op({'op':'write','phase':'backup-image','files':[{'address':0,'file':str(backup)}]})
  self.assertEqual(self.calls,[(0,0xa000)])
 def test_rejects_protected_write_before_any_write(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'block';p.write_bytes(b'hello')
   with self.assertRaises(ValueError):self.op({'op':'write','phase':'image','files':[{'address':0x10000,'file':str(p)},{'address':0xa000,'file':str(p)}]})
  self.assertEqual(self.calls,[])
 def test_rejects_selector_in_image_stage(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'selector';p.write_bytes(b'\xff'*0x1000)
   with self.assertRaises(ValueError):self.op({'op':'write','phase':'image','files':[{'address':0xa000,'file':str(p)}]})
  self.assertEqual(self.calls,[])
 def test_expanded_image_writes_require_the_exact_partition_table(self):
  """Accept each 3 MiB slot only after reading the matching table from the panel."""
  bundle=Path(__file__).parents[2]/'vendor/upgrade-firmware/partitions-studio.bin'
  supported_table=bundle.read_bytes().ljust(0x1000,b'\xff')
  table=supported_table
  payload=b'\xe9'*(0x200000+16)
  reads=[]
  writes=[]
  def read_table(address,size):
   reads.append((address,size))
   return table
  self.g['esp']=SimpleNamespace(read_flash=read_table)
  self.g['write_flash']=lambda esp,files,**kw:writes.extend((address,data) for address,data in files)
  with tempfile.TemporaryDirectory() as d:
   file=Path(d)/'app.bin';file.write_bytes(payload)
   for address in (0x10000,0x310000):
    self.op({'op':'write','phase':'image','files':[{'address':address,'file':str(file)}]})
   self.assertEqual(writes,[(0x10000,payload),(0x310000,payload)])
   self.assertEqual(reads,[(0x8000,0x1000)]*2)
   writes.clear()
   for invalid_table in (supported_table[:-1],supported_table[:-1]+b'\x00',b'\xff'*0x1000):
    table=invalid_table
    with self.assertRaisesRegex(ValueError,'Write outside allowed region'):
     self.op({'op':'write','phase':'image','files':[{'address':0x310000,'file':str(file)}]})
   self.assertEqual(writes,[])
   table=supported_table
   with self.assertRaisesRegex(ValueError,'Write outside allowed region'):
    self.op({'op':'write','phase':'image','files':[
     {'address':0x310000,'file':str(file)},{'address':0x10000,'file':str(file)}]})
   file.write_bytes(b'\xe9'*(0x300000+1))
   with self.assertRaisesRegex(ValueError,'Write outside allowed region'):
    self.op({'op':'write','phase':'image','files':[{'address':0x310000,'file':str(file)}]})
   self.assertEqual(writes,[])
 def test_reset_erases_only_the_exact_data_regions(self):
  self.g['erase_region']=lambda esp,address,size:self.calls.append((address,size))
  self.op({'op':'erase-region','address':0xa10000,'size':0x400000})
  for address,size in [(0,0x1000000),(0x10000,0x200000),(0x810000,0x200000),(0xa10000,0x401000)]:
   with self.assertRaises(ValueError):self.op({'op':'erase-region','address':address,'size':size})
  self.assertEqual(self.calls,[(0xa10000,0x400000)])
 def test_usb_setup_waits_for_wifi_and_can_skip_desktop_pairing(self):
  configure=self.ns['configure_application']
  attempts=[]
  replies=iter([('busy','-'),('ready','-'),('connecting','-'),
                ('online','0.0.0.0'),('online','192.168.10.8')])
  def exchange(port,command,timeout=1.5):
   attempts.append(command)
   return next(replies)
  result=configure(None,exchange,{'wifi':{'ssid':'Caravan 🏕️','password':''},'pair':False})
  self.assertEqual(attempts,['WIFI 4361726176616e20f09f8f95efb88f -','STATUS','WIFI 4361726176616e20f09f8f95efb88f -','STATUS','STATUS'])
  self.assertEqual(result,{'detected':True,'wifiConnected':True,'address':'192.168.10.8'})
 def test_usb_setup_keeps_the_port_open_until_the_application_answers(self):
  ticks=iter(range(100))
  self.g['time']=SimpleNamespace(monotonic=lambda:next(ticks)/4,sleep=lambda _:None)
  opens=[]
  class Port:
   command=None
   requests=0
   def __init__(self,**options):pass
   def __enter__(self):opens.append(self);return self
   def __exit__(self,*args):pass
   def write(self,data):
    self.command=data.split()
    self.requests+=1
   def readline(self,size):
    if self.requests==1:return b''
    return b'BPUSB1 '+self.command[1]+b' version 0.3.215\n'
  self.g['Serial']=Port
  self.g['list_ports']=SimpleNamespace(comports=lambda:[SimpleNamespace(device='/dev/cu.test')])
  result=self.ns['setup_application']({'port':{'path':'/dev/cu.test'},'mac':'aa:bb:cc:11:22:33',
                                       'version':'0.3.215','setup':{}})
  self.assertEqual(result,{'detected':True})
  self.assertEqual(len(opens),1)
  self.assertEqual(opens[0].requests,2)
 def test_usb_setup_does_not_pair_when_credentials_fail(self):
  def exchange(port,command,timeout=1.5):
   if command.startswith('WIFI '):return 'connecting','-'
   self.assertEqual(command,'STATUS')
   return 'wifi-failed','-'
  result=self.ns['configure_application'](None,exchange,{'wifi':{'ssid':'Studio','password':'secret123'},'pair':True})
  self.assertEqual(result,{'detected':True,'error':'The panel could not join Wi-Fi. Check the network name and password.'})

class UploadEvents(unittest.TestCase):
 def test_write_progress_uses_the_installed_sdk(self):
  """Check the same logger and progress API that write_flash calls."""
  old=sys.stdin;sys.stdin=io.StringIO('')
  try:module=runpy.run_path(str(Path(__file__).parents[1]/'esptool-worker.py'))
  finally:sys.stdin=old;sys.stdout=module['protocol']
  events=[]
  module['operate'].__globals__['emit']=events.append
  with module['log'].progress(total=1000,unit='B') as task:
   task.update(advance=501,description='Writing')
   task.update(advance=1)
   task.update(advance=498)
  self.assertEqual(events,[{'event':'progress','received':501,'total':1000},{'event':'progress','received':1000,'total':1000}])

if __name__=='__main__':unittest.main()
