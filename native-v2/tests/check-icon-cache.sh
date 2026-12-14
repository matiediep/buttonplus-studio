#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_tmp=$(mktemp -d /tmp/buttonplus-icon-cache.XXXXXX)
trap 'rm -rf "$task_tmp"' EXIT
cc -std=c11 -Wall -Wextra -fsanitize=address,undefined -g \
  -I tests/host -I main tests/icon-cache.c main/texture_cache.c -lm -o "$task_tmp/test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test"
