"""Check the app1 build and extract the original USB boot selector offline."""

import csv
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import zlib

root = Path(__file__).resolve().parent
build = root / "build"
image = build / "buttonplus-native.bin"
backup_dir = root.parent / "backups/buttonplus-usb.xyjcH4ma"
backup = (backup_dir / "flash-full.bin").read_bytes()
assert len(backup) == 0x1000000
assert hashlib.sha256(backup).hexdigest() == (
    backup_dir / "flash-full.bin.sha256"
).read_text().split()[0]

table = (build / "partition_table/partition-table.bin").read_bytes()
assert table == backup[0x8000:0x8000 + len(table)]
with (root / "partitions.csv").open() as config_file:
    parts = {
        row[0].strip(): (int(row[3], 0), int(row[4], 0))
        for row in csv.reader(config_file) if row and not row[0].startswith("#")
    }
assert parts["app0"] == (0x10000, 0x200000)
app_offset, app_size = parts["app1"]
assert (app_offset, app_size) == (0x210000, 0x200000)
assert backup[app_offset:app_offset + app_size] == b"\xff" * app_size
assert image.stat().st_size <= app_size

ota_offset, ota_size = parts["otadata"]
assert (ota_offset, ota_size) == (0xA000, 0x2000)
selector = backup[ota_offset:ota_offset + ota_size]
sequence, _, state, crc = struct.unpack_from("<I20sII", selector)
assert sequence == 1 and state == 2
assert crc == zlib.crc32(selector[:4], 0xFFFFFFFF)
assert selector[0x1000:] == b"\xff" * 0x1000

config = (root / "sdkconfig").read_text().splitlines()
assert "CONFIG_FREERTOS_GENERATE_RUN_TIME_STATS=y" in config
assert "CONFIG_FREERTOS_RUN_TIME_STATS_USING_ESP_TIMER=y" in config
for option in ("CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP", "CONFIG_MQTT_OUTBOX_DATA_ON_EXTERNAL_MEMORY",
               "CONFIG_NVS_ALLOCATE_CACHE_IN_SPIRAM"):
    assert f"{option}=y" in config, option
for option in [
    "CONFIG_ESP_WIFI_NVS_ENABLED", "CONFIG_ESP_PHY_CALIBRATION_AND_DATA_STORAGE",
    "CONFIG_ESP_COREDUMP_ENABLE_TO_FLASH", "CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE",
    "CONFIG_SECURE_BOOT", "CONFIG_SECURE_FLASH_ENC_ENABLED",
]:
    assert f"# {option} is not set" in config, option

main = (root / "main/main.c").read_text()
wifi = (root / "main/wifi_setup.c").read_text()
mqtt = (root / "main/mqtt_probe.c").read_text()
pair = (root / "main/mqtt_pair.c").read_text()
panel = (root / "main/panel_core.c").read_text()
views = (root / "main/button_views.c").read_text()
assets = (root / "main/button_assets.c").read_text()
design = (root / "main/panel_design.c").read_text()
main_views = (root / "main/main_views.c").read_text()
view_formats = (root / "main/button_view_format.c").read_text() + (root / "main/main_view_format.c").read_text()
portal = (root / "main/wifi_portal.c").read_text()
source = main + wifi + portal + mqtt + pair + panel + views + assets + main_views + view_formats + design
for forbidden in [
    "nvs_flash_init(", "nvs_open(", "esp_ota_begin(", "esp_ota_write(",
    "esp_ota_set_boot_partition(", "esp_ota_mark_app_", "esp_partition_write(",
]:
    assert forbidden not in source, forbidden
assert "WIFI_STORAGE_RAM" in source and "init.nvs_enable = 0" in source
assert '/update' not in wifi + portal + pair and '/configsave' not in wifi + portal + pair
assert '#define WIFI_STORE_OFFSET 0x614000' in wifi
assert '#define WIFI_STORE_SIZE   0x3000' in wifi
wifi_offset, wifi_size = 0x614000, 0x3000
assert max(offset + size for offset, size in parts.values()) <= wifi_offset
assert backup[wifi_offset:wifi_offset + wifi_size] == b"\xff" * wifi_size
assert "nvs_flash_init_partition_ptr(partition)" in wifi
assert "nvs_open_from_partition(WIFI_STORE_LABEL," in wifi
assert '#define MQTT_STORE_OFFSET 0x617000' in mqtt
assert '#define MQTT_STORE_SIZE   0x3000' in mqtt
mqtt_offset, mqtt_size = 0x617000, 0x3000
assert wifi_offset + wifi_size <= mqtt_offset
assert backup[mqtt_offset:mqtt_offset + mqtt_size] == b"\xff" * mqtt_size
assert "nvs_flash_init_partition_ptr(partition)" in mqtt
assert "nvs_open_from_partition(MQTT_STORE_LABEL," in mqtt
assert "panel_core_init(MQTT_STORE_LABEL," in mqtt
assert "nvs_open_from_partition(partition," in panel

assert '#define VIEW_STORE_OFFSET 0x61a000' in views
assert '#define VIEW_STORE_SIZE   0x4000' in views
view_offset, view_size = 0x61a000, 0x4000
assert mqtt_offset + mqtt_size <= view_offset
assert backup[view_offset:view_offset + view_size] == b"\xff" * view_size
assert "nvs_open_from_partition(VIEW_STORE_LABEL," in views

assert '#define ASSET_STORE_OFFSET 0x620000' in assets
assert '#define ASSET_STORE_SIZE   0x40000' in assets
asset_offset, asset_size = 0x620000, 0x40000
assert view_offset + view_size <= asset_offset
assert backup[asset_offset:asset_offset + asset_size] == b"\xff" * asset_size
assert "nvs_open_from_partition(ASSET_STORE_LABEL," in assets

assert '#define STORE_OFFSET 0x660000' in main_views
assert '#define STORE_SIZE 0x30000' in main_views
main_offset, main_size = 0x660000, 0x30000
assert asset_offset + asset_size <= main_offset
assert main_offset + main_size <= len(backup)
assert backup[main_offset:main_offset + main_size] == b"\xff" * main_size
assert 'nvs_open_from_partition(STORE,' in main_views

assert '#define STORE_OFFSET 0x690000' in design
assert '#define STORE_SIZE 0x180000' in design
design_offset, design_size = 0x690000, 0x180000
assert main_offset + main_size == design_offset
assert backup[design_offset:design_offset + design_size] == b"\xff" * design_size

tool = root.parent / "esphome-v2/.venv/bin/esptool"
result = subprocess.run(
    [str(tool), "image-info", str(image)], capture_output=True, text=True, check=True
)
for field in ["Chip ID: 9 (ESP32-S3)", "Project name: buttonplus-native", "App version: 0.3.68"]:
    assert field in result.stdout, field
for field in ["Checksum:", "Validation hash:"]:
    line = next(line for line in result.stdout.splitlines() if line.startswith(field))
    assert line.endswith("(valid)"), line

output = root / "output"
output.mkdir(exist_ok=True)
(output / "image-info.txt").write_text(result.stdout)
(output / "buttonplus-native.bin").write_bytes(image.read_bytes())
(output / "restore-app0-otadata.bin").write_bytes(selector)
report = {
    "version": "0.3.68",
    "esp_idf": "5.5.6",
    "app1_offset": hex(app_offset),
    "app1_bytes": app_size,
    "app_bytes": image.stat().st_size,
    "wifi_store_offset": hex(wifi_offset),
    "wifi_store_bytes": wifi_size,
    "mqtt_store_offset": hex(mqtt_offset),
    "mqtt_store_bytes": mqtt_size,
    "view_store_offset": hex(view_offset),
    "view_store_bytes": view_size,
    "image_store_offset": hex(asset_offset),
    "image_store_bytes": asset_size,
    "main_view_store_offset": hex(main_offset),
    "main_view_store_bytes": main_size,
    "app_sha256": hashlib.sha256(image.read_bytes()).hexdigest(),
    "restore_otadata_offset": hex(ota_offset),
    "restore_otadata_bytes": ota_size,
    "restore_otadata_sha256": hashlib.sha256(selector).hexdigest(),
    "partition_table_matches_device_backup": True,
    "hardware_tested": False,
    "flashed": False,
}
(output / "build-info.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))
