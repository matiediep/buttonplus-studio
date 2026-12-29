# A previous ESP-IDF sdkconfig takes precedence over sdkconfig.defaults.
# Check the resolved settings before compiling a Studio image.
if(CONFIG_PARTITION_TABLE_CUSTOM_FILENAME STREQUAL "partitions-studio.csv")
    if(NOT CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ EQUAL 240 OR NOT CONFIG_SPIRAM_SPEED EQUAL 80 OR NOT CONFIG_SPIRAM_MODE_OCT)
        message(FATAL_ERROR "Studio expects 240 MHz CPU and 80 MHz octal PSRAM. Move the stale sdkconfig.studio-local aside and configure from the project defaults.")
    endif()
endif()
