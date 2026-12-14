#!/bin/sh
set -eu
cd "$(dirname "$0")"
json="${IDF_PATH:?Set IDF_PATH to the ESP-IDF framework}/components/json/cJSON"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
case "$(uname)" in Darwin) link=-Wl,-dead_strip ;; *) link="-Wl,--gc-sections -lcrypto" ;; esac
cc -std=gnu11 -O2 -ffunction-sections -fdata-sections -I. -I../host -I../../main -I"$json" test.c "$json/cJSON.c" $link -lm -o "$out/check"
"$out/check"
