#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_tmp=$(mktemp -d /tmp/buttonplus-toggle-tests.XXXXXX)
trap 'rm -rf "$task_tmp"' EXIT
task_crypto=(-lm)
if [[ "$(uname -s)" != Darwin ]]; then task_crypto+=(-lcrypto); fi
node tests/toggle-fixtures.cjs "$task_tmp"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -DTEST_DEVICE_LIST -I tests/host -I main tests/button-toggle.c main/button_views.c main/button_view_format.c main/panel_core.c main/panel_navigation.c main/panel_buttons.c main/panel_pin.c main/panel_lighting.c main/panel_device_page.c main/panel_media_overview.c main/panel_incidents.c main/panel_notifications.c main/panel_incidents_render.c main/panel_clock.c main/panel_http_incidents.c main/startup_lights.c main/panel_auth.c \
  main/panel_model.c main/shared_values.c tests/host/design-stub.c "${task_crypto[@]}" -o "$task_tmp/test"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test" --unconfigured
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test" --startup-lights
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/test" "$task_tmp"
cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I main tests/panel-sleep.c main/panel_sleep.c -o "$task_tmp/sleep"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/sleep"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/incidents.c main/panel_incidents.c main/panel_notifications.c main/panel_incidents_render.c main/panel_clock.c main/panel_http_incidents.c -o "$task_tmp/incidents"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/incidents"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/incidents" multi "$task_tmp/relay-multi-nvs"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/incidents" dismiss "$task_tmp/relay-nvs"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/incidents" reload "$task_tmp/relay-nvs"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/panel-auth.c main/panel_auth.c -o "$task_tmp/auth"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/auth"

cc -std=c11 -Wall -Wextra -Werror -fsanitize=address,undefined -g \
  -I tests/host -I main tests/notifications.c -lm -o "$task_tmp/notifications"
ASAN_OPTIONS=detect_leaks=0 "$task_tmp/notifications"
