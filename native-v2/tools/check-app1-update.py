#!/usr/bin/env python3
"""Validate an unsigned Button+ Studio app1 image without connecting to a panel."""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import struct
import sys

from esptool.bin_image import ESP32S3FirmwareImage
from esptool.util import FatalError

PARTITIONS = Path(__file__).resolve().parents[1] / "partitions.csv"
APP_DESCRIPTOR_MAGIC = 0xABCD5432


def app1_layout():
    with PARTITIONS.open() as file:
        for row in csv.reader(line for line in file if not line.startswith("#")):
            if row and row[0] == "app1" and row[1:3] == ["app", "ota_1"]:
                return int(row[3], 0), int(row[4], 0)
    raise ValueError("App1 ontbreekt in de partitietabel.")


def inspect_image(path):
    offset, capacity = app1_layout()
    with path.open("rb") as file:
        data = file.read(capacity + 1)
    if not data or len(data) > capacity:
        raise ValueError(f"Het bestand moet binnen app1 passen ({capacity} bytes).")

    try:
        image = ESP32S3FirmwareImage(io.BytesIO(data))
    except (FatalError, struct.error, TypeError) as error:
        raise ValueError("Ongeldige of afgebroken ESP32-S3-image.") from error
    if image.chip_id != 9:
        raise ValueError("De firmware is niet voor de ESP32-S3.")
    if not image.append_digest or len(data) != image.data_length + 32:
        raise ValueError("Verwacht één app-image met een SHA-256-footer en zonder extra gegevens.")
    if image.checksum != image.calculate_checksum() or image.stored_digest != image.calc_digest:
        raise ValueError("De checksum of SHA-256-footer van de firmware is ongeldig.")

    # ESP-IDF stores esp_app_desc_t at the start of the first DROM segment.
    descriptor = image.segments[0].data if image.segments else b""
    if len(descriptor) < 256 or struct.unpack_from("<I", descriptor)[0] != APP_DESCRIPTOR_MAGIC:
        raise ValueError("De ESP-IDF applicatiebeschrijving ontbreekt.")
    version = descriptor[16:48].split(b"\0", 1)[0].decode("ascii")
    project = descriptor[48:80].split(b"\0", 1)[0]
    if project != b"buttonplus-native" or not version or not version.isprintable():
        raise ValueError("Verwacht een firmwarebuild van Button+ Studio.")
    return {
        "project": project.decode("ascii"),
        "version": version,
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "intended_slot": "app1",
        "offset": hex(offset),
        "slot_bytes": capacity,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path, help="Path to the single application .bin")
    args = parser.parse_args()
    try:
        report = inspect_image(args.image)
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
