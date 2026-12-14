#!/usr/bin/env python3
"""Prepare a USB migration directory or sign an OTA release. Offline only."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import zlib

APP_NAME = b"buttonplus-native"
SLOT_BYTES = 0x200000
FLASH_BYTES = 0x1000000
TABLE_OFFSET = 0x8000
OTA_OFFSET = 0xA000
APP0_OFFSET = 0x10000
APP1_OFFSET = 0x210000
APP2_OFFSET = 0x810000
ENTRY = struct.Struct("<HBBII16sI")
ROOT = Path(__file__).resolve().parents[1]
ESPTOOL = ROOT.parent / "esphome-v2/.venv/bin/esptool"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def esp_info(path):
    return subprocess.run([str(ESPTOOL), "--chip", "esp32s3", "image-info", str(path)],
                          check=True, capture_output=True, text=True).stdout


def checked_image(path, slot_bytes=SLOT_BYTES):
    image = path.read_bytes()
    require(288 <= len(image) <= slot_bytes and image[0] == 0xE9, "Image does not fit a Studio slot")
    # ESP32 image header (24), segment header (8), descriptor version (offset 16).
    version = re.fullmatch(rb"0\.3\.([1-9][0-9]{0,5})", image[48:80].split(b"\0")[0])
    project = image[80:112].split(b"\0")[0]
    require(version and project == APP_NAME, "Expected versioned buttonplus-native firmware")
    info = esp_info(path)
    require("Chip ID: 9" in info and all(re.search(rf"^{field}:.*\(valid\)$",info,re.M)
                for field in ("Checksum","Validation hash")), "ESP32-S3 image validation failed")
    return image, int(version.group(1))


def sign_release(image_path, private_key, output):
    image, version = checked_image(image_path, 0x300000)
    public_key = subprocess.run(["openssl","pkey","-in",str(private_key),"-pubout"],
                                check=True, capture_output=True).stdout.strip()
    require(public_key in image, "The firmware does not contain the matching OTA public key")
    manifest = struct.pack("<4sII32s", b"BPF1", len(image), version, hashlib.sha256(image).digest())
    signature = subprocess.run(["openssl","dgst","-sha256","-sign",str(private_key)],
                               input=manifest, check=True, capture_output=True).stdout
    require(1 <= len(signature) <= 72, "Expected a P-256 signature")
    with output.open("xb") as package:
        package.write(manifest + bytes([len(signature)]) + signature + image)


def entries(table):
    parsed = {}
    for offset in range(0, len(table), ENTRY.size):
        magic, ptype, subtype, address, size, label, flags = ENTRY.unpack_from(table, offset)
        if magic != 0x50AA:
            break
        name = label.split(b"\0")[0].decode("ascii")
        require(name not in parsed, "Duplicate partition")
        parsed[name] = (ptype, subtype, address, size, flags)
    return parsed


def selector(sequence):
    seq = struct.pack("<I", sequence)
    record = struct.pack("<I20sII",sequence,b"\xff"*20,2,zlib.crc32(seq,0xFFFFFFFF))
    return record.ljust(0x1000,b"\xff")


def prepare_usb(build, backup_path, output):
    backup = backup_path.read_bytes()
    require(len(backup) == FLASH_BYTES, "A complete 16 MiB backup from the target is required")
    table_path = build / "partition_table/partition-table.bin"
    vendor_table = backup[TABLE_OFFSET:TABLE_OFFSET + 0x1000]
    table = table_path.read_bytes()
    original = entries(vendor_table)
    expected = {
        "phy_init":(1,1,0x9000,0x1000,0), "otadata":(1,0,OTA_OFFSET,0x2000,0),
        "app0":(0,0x10,APP0_OFFSET,SLOT_BYTES,0), "app1":(0,0x11,APP1_OFFSET,SLOT_BYTES,0),
        "nvs":(1,2,0x410000,0x4000,0), "data":(1,0x82,0x414000,0x200000,0),
    }
    require(original == expected and entries(table) == {**expected,"app2":(0,0x12,APP2_OFFSET,SLOT_BYTES,0)},
            "The migration requires the verified Button+ V2 layout")
    require(table[:len(expected)*ENTRY.size] == vendor_table[:len(expected)*ENTRY.size],
            "Existing partition entries differ")
    require(backup[APP0_OFFSET] == 0xE9, "Vendor app0 is missing")
    require(backup[APP2_OFFSET:APP2_OFFSET+SLOT_BYTES] == b"\xff"*SLOT_BYTES, "Studio B overlaps existing flash data")
    bootloader_path = build / "bootloader/bootloader.bin"
    bootloader = bootloader_path.read_bytes()
    require(0 < len(bootloader) <= TABLE_OFFSET and "Chip ID: 9" in esp_info(bootloader_path),
            "Unexpected bootloader")
    config = (build/"bootloader/config/sdkconfig.h").read_text()
    require("#define CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE 1" in config and
            "#define CONFIG_BOOTLOADER_WDT_ENABLE 1" in config,"Build the rollback-enabled USB profile")
    image_path = build / "buttonplus-native.bin"
    _, version = checked_image(image_path)
    output.mkdir()
    for src,name in ((bootloader_path,"bootloader.bin"),(table_path,"partitions.bin"),(image_path,"studio-app1.bin")):
        shutil.copyfile(src,output/name)
    (output/"otadata-app1.bin").write_bytes(selector(1)+selector(2))
    (output/"restore-vendor-bootloader.bin").write_bytes(backup[:TABLE_OFFSET])
    (output/"restore-vendor-partitions.bin").write_bytes(vendor_table)
    # Use a fresh app0 selector for recovery regardless of which image the saved panel was running.
    (output/"restore-vendor-app0.bin").write_bytes(selector(1)+b"\xff"*0x1000)
    files = {file.name:hashlib.sha256(file.read_bytes()).hexdigest() for file in sorted(output.iterdir())}
    (output/"manifest.json").write_text(json.dumps({"version":f"0.3.{version}",
        "backupSha256":hashlib.sha256(backup).hexdigest(),
        "vendorApp0Sha256":hashlib.sha256(backup[APP0_OFFSET:APP0_OFFSET+SLOT_BYTES]).hexdigest(),
        "files":files},indent=2)+"\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command",required=True)
    usb = commands.add_parser("usb")
    usb.add_argument("build",type=Path)
    usb.add_argument("backup",type=Path)
    usb.add_argument("output",type=Path)
    release = commands.add_parser("release")
    release.add_argument("image",type=Path)
    release.add_argument("key",type=Path)
    release.add_argument("output",type=Path)
    args = parser.parse_args()
    if args.command == "usb":
        prepare_usb(args.build,args.backup,args.output)
    else:
        sign_release(args.image,args.key,args.output)


if __name__ == "__main__":
    main()
