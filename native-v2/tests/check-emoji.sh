#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
temp=$(mktemp -d /tmp/buttonplus-emoji.XXXXXX)
trap 'rm -rf "$temp"' EXIT
cc -std=c11 -Wall -Wextra -Werror -DTEST_EMOJI -fsanitize=address,undefined -g \
  -I tests/host -I main tests/emoji.c main/emoji_cache.c main/font_fit.c -o "$temp/test"
ASAN_OPTIONS=detect_leaks=0 "$temp/test"
