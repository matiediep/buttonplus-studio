#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// Internal to the secured HTTP command dispatcher and its supervisor.
typedef enum {
    PANEL_HTTP_DESIGN_UNHANDLED,
    PANEL_HTTP_DESIGN_HANDLED,
    PANEL_HTTP_DESIGN_COMMITTED,
} panel_http_design_result;

typedef bool (*panel_http_design_send)(const char *path, const void *data, size_t size);

// Recognizes the placement commands accepted on the paired owner's channel.
bool panel_http_design_accepts(const char *path);

// Processes one authenticated command on the supervisor.
// A successful (including repeated) commit requests a page and button announcement.
panel_http_design_result panel_http_design_dispatch(const char *path, const uint8_t *data,
    size_t size, bool firmware_trial, panel_http_design_send send);

// Releases the immutable archive snapshot after its deadline or on disconnect.
void panel_http_design_expire_archive(int64_t now, bool connected);
