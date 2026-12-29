#!/bin/bash
# Build only. This script never calls flash, upload, erase-flash or monitor.
set -euo pipefail
cd "$(dirname "$0")"
task_idf_cache="${BUTTONPLUS_IDF_CACHE:-$HOME/Library/Caches/esphome/idf}"
export IDF_PATH="$task_idf_cache/frameworks/5.5.7"
export IDF_TOOLS_PATH="$task_idf_cache"
export IDF_PYTHON_ENV_PATH="$task_idf_cache/penvs/5.5.7"
export PATH="$IDF_PYTHON_ENV_PATH/bin:$PATH"
task_spi_test_options=(
    "-DBUTTONPLUS_DISPLAY_SPI_TEST=${BUTTONPLUS_DISPLAY_SPI_TEST:-OFF}"
    "-DBUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ=${BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ:-40000000}"
)
source "$IDF_PATH/export.sh"
if [[ ${1:-} == ota || ${1:-} == migration || ${1:-} == studio ]]; then
    : "${BUTTONPLUS_OTA_PUBLIC_KEY:?Supply the P-256 public key as an absolute path}"
    task_profile="$1"
    case "$task_profile" in
        migration) task_version=${2:-0.3.280} ;;
        studio) task_version=${2:-0.3.400} ;;
        *) task_version=${2:-0.3.69} ;;
    esac
    [[ "$task_version" =~ ^0\.3\.[1-9][0-9]{0,5}$ ]] || exit 2
    task_defaults="sdkconfig.defaults;sdkconfig.ota"
    task_migration=OFF
    case "$task_profile" in
        migration) task_defaults+=";sdkconfig.migration"; task_migration=ON ;;
        studio)
            task_defaults+=";sdkconfig.studio"
            if [[ -n ${BUTTONPLUS_OPENH264:-} ]]; then task_defaults+=";sdkconfig.h264"; fi
            ;;
    esac
    idf.py -B "build-$task_profile" "${task_spi_test_options[@]}" -DSDKCONFIG="$PWD/sdkconfig.$task_profile-local" \
        -DSDKCONFIG_DEFAULTS="$task_defaults" -DBUTTONPLUS_LAYOUT_MIGRATION="$task_migration" \
        -DBUTTONPLUS_OTA_PUBLIC_KEY="$BUTTONPLUS_OTA_PUBLIC_KEY" \
        -DPROJECT_VER="$task_version" -DIDF_TARGET=esp32s3 build
else
    idf.py "${task_spi_test_options[@]}" -DIDF_TARGET=esp32s3 build
fi
