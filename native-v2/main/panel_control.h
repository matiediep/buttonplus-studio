#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "panel_notifications.h"

enum { PANEL_CONTROL_LEGACY_REQUEST_MAX = 8, PANEL_CONTROL_REQUEST_MAX = PANEL_NOTIFICATION_REQUEST_MAX,
       PANEL_CONTROL_RESULT_MAX = 82 };

bool panel_control_allowed(const char *route);
size_t panel_control_apply(const char *route, const uint8_t *request, size_t size,
    uint8_t result[PANEL_CONTROL_RESULT_MAX]);
