#!/bin/bash
# Exercise the resolved clock guard without an ESP-IDF build.
set -eu
cd "$(dirname "$0")/.."
# Verify a Studio profile or an unaffected migration profile.
check_clocks() {
    cmake -DCONFIG_PARTITION_TABLE_CUSTOM_FILENAME="$1" -DCONFIG_ESP_DEFAULT_CPU_FREQ_MHZ="$2" \
      -DCONFIG_SPIRAM_SPEED="$3" -DCONFIG_SPIRAM_MODE_OCT="$4" -P cmake/studio-clocks.cmake
}
check_clocks partitions-studio.csv 240 80 ON
check_clocks partitions-ota.csv 160 40 OFF
for profile in '160 80 ON' '240 40 ON' '240 80 OFF'; do
    read -r cpu ram octal <<< "$profile"
    if check_clocks partitions-studio.csv "$cpu" "$ram" "$octal" 2>/dev/null; then
        echo "Unexpected acceptance of $profile" >&2
        exit 1
    fi
done
