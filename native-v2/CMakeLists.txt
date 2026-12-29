cmake_minimum_required(VERSION 3.16)
if(NOT DEFINED PROJECT_VER)
    set(PROJECT_VER "0.3.306")
endif()
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(buttonplus-native)
include(cmake/studio-clocks.cmake)

# Prefer PSRAM for SDK HTTP and transport buffers without changing the global heap policy.
foreach(component IN ITEMS esp_http_server mqtt tcp_transport)
    idf_component_get_property(network_lib ${component} COMPONENT_LIB)
    target_compile_options(${network_lib} PRIVATE "-include${CMAKE_CURRENT_SOURCE_DIR}/main/network_psram_alloc.h")
endforeach()

include(cmake/tls-record-psram.cmake)
