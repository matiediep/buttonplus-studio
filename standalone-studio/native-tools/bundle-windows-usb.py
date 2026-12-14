"""Assemble the private Windows x64 USB runtime from official Python ZIP and wheels.

Usage: python3 native-tools/bundle-windows-usb.py python-3.14.10-embed-amd64.zip wheels/
No Windows installation, pip at runtime, PATH or registry changes are required.
"""
import hashlib
import json
import shutil
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
runtime, wheels = Path(sys.argv[1]), Path(sys.argv[2])
python_version = '3.14.10'
python_abi = '314'
esptool_version = '5.7.0'
if runtime.name != f'python-{python_version}-embed-amd64.zip':
    raise SystemExit(f'Expected the official Python {python_version} Windows x64 runtime')
target = root / 'vendor/esptool-native/win32-x64'
target.mkdir(parents=True, exist_ok=True)
archives = [runtime, *sorted(wheels.glob('*.whl'))]
if not any(p.name.startswith(f'esptool-{esptool_version}-') for p in archives):
    raise SystemExit(f'Missing esptool {esptool_version} wheel')
for archive in archives:
    with zipfile.ZipFile(archive) as package:
        for item in package.infolist():
            if item.filename.startswith('/') or '..' in Path(item.filename).parts:
                raise SystemExit('Unsafe package path')
        package.extractall(target)
# Private isolated search path. No system site-packages or user Python is used.
(target / f'python{python_abi}._pth').write_text(f'python{python_abi}.zip\n.\n', encoding='ascii')
shutil.copyfile(root / 'native-tools/esptool-worker.py', target / 'esptool-worker.py')
(target / 'bundle-manifest.json').write_text(json.dumps({
    'python': python_version, 'platform': 'win32-x64', 'esptool': esptool_version,
    'archives': [{'name': p.name, 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p in archives],
    'workerSha256': hashlib.sha256((target / 'esptool-worker.py').read_bytes()).hexdigest(),
}, indent=2) + '\n')
print(target)
