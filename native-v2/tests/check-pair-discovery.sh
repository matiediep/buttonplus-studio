#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d /tmp/buttonplus-discovery.XXXXXX)
trap 'rm -rf "$temp"' EXIT
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined tests/pair-discovery.c -o "$temp/test"
ASAN_OPTIONS=detect_leaks=0 "$temp/test"
