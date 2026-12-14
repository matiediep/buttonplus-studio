#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_tmp=$(mktemp -d /tmp/buttonplus-main-tests.XXXXXX)
trap 'rm -rf "$task_tmp"' EXIT
node tests/main-views.test.cjs "$task_tmp"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/main-views.c main/main_views.c main/main_view_format.c main/shared_values.c main/panel_clock.c tests/host/design-stub.c -o "$task_tmp/test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test" "$task_tmp"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I main tests/main-font.c main/font_fit.c -o "$task_tmp/font-test"
for family in inter_text roboto roboto_condensed; do
  ASAN_OPTIONS=detect_leaks=0 "$task_tmp/font-test" "assets/${family}_semibold.ttf" "assets/${family}_small.hints"
done
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/main-scene.c -o "$task_tmp/scene-test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/scene-test"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/main-static-layer.c -o "$task_tmp/static-test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/static-test"
