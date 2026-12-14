idf_component_register(SRCS "main.c" "panel_overlays.c" "factory_reset.c" "firmware_update.c" "hardware.c" "display_parallel.c" "display_diff.c" "display_regions.c" "main_display_render.c" "overlay_display_render.c" "button_display_render.c" "ambient_light.c" "panel_temperature.c" "font_fit.c" "led_probe.c" "startup_lights.c" "panel_model.c" "panel_core.c" "panel_navigation.c" "panel_buttons.c" "panel_lighting.c" "panel_device_page.c" "panel_media_overview.c" "panel_control.c" "panel_incidents.c" "panel_notifications.c" "panel_pin.c" "panel_incidents_render.c" "panel_sleep.c" "panel_clock.c" "panel_auth.c" "button_views.c" "button_view_format.c" "main_views.c" "main_view_format.c" "media_art.c" "panel_design.c" "panel_hue.c" "panel_weather.c" "panel_design_format.c" "design_store.c" "third_party/littlefs/lfs.c" "third_party/littlefs/lfs_util.c" "shared_values.c" "button_assets.c" "wifi_setup.c" "panel_ethernet.c" "wifi_portal.c" "usb_setup.c" "portal_dns.c" "mqtt_probe.c" "panel_http.c" "panel_http_firmware.c" "panel_http_design.c" "panel_http_incidents.c" "panel_http_probe.c" "panel_actions.c" "mqtt_sources.c" "mqtt_pair.c" "pairing_spake.c" "memory_status.c" "texture_cache.c"
    INCLUDE_DIRS "."
    REQUIRES esp_wifi esp_eth esp_event esp_netif esp_http_server esp_http_client app_update
             esp_driver_i2c esp_driver_spi esp_driver_gpio esp_driver_ledc esp_driver_rmt esp_driver_usb_serial_jtag esp_psram esp_timer
             esp_system esp_hw_support spi_flash bootloader_support esp_app_format esp_partition json nvs_flash lwip mqtt mbedtls tcp_transport)
if(BUTTONPLUS_DISPLAY_SPI_TEST)
    if(NOT DEFINED BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ)
        set(BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ 40000000)
    endif()
    if(NOT BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ MATCHES "^(16000000|20000000|26666666|40000000)$")
        message(FATAL_ERROR "Choose a supported display SPI test boot rate in Hz")
    endif()
    target_compile_definitions(${COMPONENT_LIB} PRIVATE BUTTONPLUS_DISPLAY_SPI_TEST=1
        BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ=${BUTTONPLUS_DISPLAY_SPI_TEST_BOOT_HZ})
endif()

set(button_image_catalog "${CMAKE_CURRENT_SOURCE_DIR}/button_images.inc")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${button_image_catalog}")
file(STRINGS "${button_image_catalog}" button_images REGEX "^BUTTON_IMAGE\\(")
foreach(entry IN LISTS button_images)
    if(NOT entry MATCHES "^BUTTON_IMAGE\\(([a-z0-9_]+), *([1-9][0-9]*), *([1-9][0-9]*)\\)$")
        message(FATAL_ERROR "Invalid button image entry: ${entry}")
    endif()
    set(asset "../assets/${CMAKE_MATCH_1}.rgb565")
    math(EXPR expected_bytes "2 * ${CMAKE_MATCH_2} * ${CMAKE_MATCH_3}")
    file(SIZE "${CMAKE_CURRENT_SOURCE_DIR}/${asset}" actual_bytes)
    if(NOT actual_bytes EQUAL expected_bytes)
        message(FATAL_ERROR "Unexpected RGB565 image size: ${asset}")
    endif()
    target_add_binary_data(${COMPONENT_LIB} "${asset}" BINARY)
endforeach()
target_add_binary_data(${COMPONENT_LIB} "../assets/inter_text_semibold.ttf" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/inter_text_small.hints" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/startup_logo.rgb565" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/welcome_icon.rgb565" BINARY)

if(CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE)
    if(NOT EXISTS "${BUTTONPLUS_OTA_PUBLIC_KEY}")
        message(FATAL_ERROR "Set BUTTONPLUS_OTA_PUBLIC_KEY to a PEM-encoded P-256 public key")
    endif()
    configure_file("${BUTTONPLUS_OTA_PUBLIC_KEY}" "${CMAKE_CURRENT_BINARY_DIR}/ota_public.pem" COPYONLY)
    target_add_binary_data(${COMPONENT_LIB} "${CMAKE_CURRENT_BINARY_DIR}/ota_public.pem" TEXT)
endif()


target_add_binary_data(${COMPONENT_LIB} "../assets/wifi_portal.html" TEXT)

target_add_binary_data(${COMPONENT_LIB} "../assets/roboto_semibold.ttf" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/roboto_small.hints_z" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/roboto_condensed_semibold.ttf" BINARY)
target_add_binary_data(${COMPONENT_LIB} "../assets/roboto_condensed_small.hints_z" BINARY)

if(BUTTONPLUS_LAYOUT_MIGRATION)
    set(studio_table_csv "${CMAKE_CURRENT_SOURCE_DIR}/../partitions-studio.csv")
    set(studio_table_bin "${CMAKE_CURRENT_BINARY_DIR}/studio_partition_table.bin")
    set(legacy_table_csv "${CMAKE_CURRENT_SOURCE_DIR}/../partitions-ota.csv")
    set(legacy_table_bin "${CMAKE_CURRENT_BINARY_DIR}/legacy_partition_table.bin")
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${studio_table_csv}" "${legacy_table_csv}")
    execute_process(COMMAND "${PYTHON}" "${IDF_PATH}/components/partition_table/gen_esp32part.py"
        --flash-size 16MB "${studio_table_csv}" "${studio_table_bin}"
        COMMAND_ERROR_IS_FATAL ANY)
    execute_process(COMMAND "${PYTHON}" "${IDF_PATH}/components/partition_table/gen_esp32part.py"
        --flash-size 16MB "${legacy_table_csv}" "${legacy_table_bin}"
        COMMAND_ERROR_IS_FATAL ANY)
    target_sources(${COMPONENT_LIB} PRIVATE layout_migration.c)
    target_compile_definitions(${COMPONENT_LIB} PRIVATE BUTTONPLUS_LAYOUT_MIGRATION=1)
    target_add_binary_data(${COMPONENT_LIB} "${studio_table_bin}" BINARY)
    target_add_binary_data(${COMPONENT_LIB} "${legacy_table_bin}" BINARY)
endif()
target_add_binary_data(${COMPONENT_LIB} "../../standalone-studio/src/hue-roots.crt" TEXT)

# Use the trusted roots from this IDF version without a global runtime bundle.
file(READ "$ENV{IDF_PATH}/components/mbedtls/esp_crt_bundle/cacrt_all.pem" weather_store)
set(weather_roots "")
foreach(root "DigiCert Global Root G3" "ISRG Root X1" "ISRG Root X2")
    string(REGEX MATCH "${root}[\r\n=]+(-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----)" anchor "${weather_store}")
    if(NOT anchor)
        message(FATAL_ERROR "Missing IDF certificate for ${root}")
    endif()
    string(APPEND weather_roots "${CMAKE_MATCH_1}\n")
endforeach()
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/weather.pem" "${weather_roots}")
target_add_binary_data(${COMPONENT_LIB} "${CMAKE_CURRENT_BINARY_DIR}/weather.pem" TEXT)
