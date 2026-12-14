# Keep mbedTLS's internal allocator for keys and other TLS state. Replace only
# the two fixed record-buffer allocations in a build-local copy of ssl_tls.c.
if(NOT CONFIG_MBEDTLS_INTERNAL_MEM_ALLOC OR CONFIG_MBEDTLS_DYNAMIC_BUFFER OR CONFIG_MBEDTLS_SSL_VARIABLE_BUFFER_LENGTH)
    message(FATAL_ERROR "TLS record PSRAM requires fixed record buffers and internal mbedTLS allocations")
endif()

get_target_property(tls_dir mbedtls SOURCE_DIR)
get_target_property(tls_sources mbedtls SOURCES)
set(tls_original "${tls_dir}/ssl_tls.c")
if(NOT "ssl_tls.c" IN_LIST tls_sources)
    message(FATAL_ERROR "Cannot find the mbedTLS record-buffer source")
endif()
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS "${tls_original}")
file(READ "${tls_original}" tls_source)
foreach(direction IN ITEMS in out)
    set(original "ssl->${direction}_buf = mbedtls_calloc(1, ${direction}_buf_len);")
    if(NOT tls_source MATCHES "ssl->${direction}_buf = mbedtls_calloc\\(1, ${direction}_buf_len\\);")
        message(FATAL_ERROR "Cannot find the mbedTLS ${direction} record-buffer allocation")
    endif()
    string(REPLACE "${original}" "ssl->${direction}_buf = tls_record_calloc(${direction}_buf_len);" tls_source "${tls_source}")
endforeach()

set(tls_record_allocator [=[
#include "esp_heap_caps.h"

static void *tls_record_calloc(size_t size)
{
    const uint32_t external = MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT;
    const uint32_t caps = heap_caps_get_total_size(external) ? external : MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT;
    return heap_caps_calloc(1, size, caps);
}
]=])

set(tls_generated "${CMAKE_CURRENT_BINARY_DIR}/ssl_tls.c")
file(WRITE "${tls_generated}" "${tls_record_allocator}\n#line 1 \"${tls_original}\"\n${tls_source}")
list(REMOVE_ITEM tls_sources ssl_tls.c)
set_property(TARGET mbedtls PROPERTY SOURCES "${tls_sources};${tls_generated}")
target_link_libraries(mbedtls PRIVATE idf::heap)
