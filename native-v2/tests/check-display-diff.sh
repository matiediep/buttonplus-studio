#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_tmp=$(mktemp -d /tmp/buttonplus-diff-tests.XXXXXX)
trap 'rm -rf "$task_tmp"' EXIT
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I main tests/display-diff.c main/display_diff.c -o "$task_tmp/test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test" pixels
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -DBUTTONPLUS_DISPLAY_SPI_TEST -I tests/host -I main tests/display-diff.c main/display_diff.c -o "$task_tmp/timed"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/timed"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/timed" pixels
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/display-regions.c main/display_regions.c main/display_diff.c -o "$task_tmp/regions"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/regions"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -DBUTTONPLUS_DISPLAY_SPI_TEST -I tests/host -I main tests/display-regions.c main/display_regions.c main/display_diff.c -o "$task_tmp/regions-timed"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/regions-timed"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I main tests/display-spi-test.c -o "$task_tmp/spi-test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/spi-test"
