#!/bin/bash
# Compile the lab decoder against the same external Cisco sources as the S3 build.
set -eu
cd "$(dirname "$0")/.."
codec="${BUTTONPLUS_OPENH264:?Set BUTTONPLUS_OPENH264 to the Cisco v2.7.0 checkout}/codec"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
c++ -std=c++17 -O1 -Itests/host -I"$codec/api/wels" -I"$codec/common/inc" \
    -I"$codec/decoder/core/inc" -I"$codec/decoder/plus/inc" \
    "$codec"/common/src/*.cpp "$codec"/decoder/{core,plus}/src/*.cpp \
    tests/camera-h264.cpp -o "$out/check"
"$out/check"
