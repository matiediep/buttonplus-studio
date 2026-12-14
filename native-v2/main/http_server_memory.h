#pragma once

#include "esp_heap_caps.h"
#include "esp_http_server.h"

static inline uint32_t http_server_memory_caps(void) {
    const uint32_t external = MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT;
    return heap_caps_get_total_size(external) ? external : MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT;
}

static inline httpd_config_t http_server_config(void) {
    httpd_config_t config = HTTPD_DEFAULT_CONFIG();
    // These handlers submit credentials to a task with an internal stack for flash writes.
    config.task_caps = http_server_memory_caps();
    return config;
}
