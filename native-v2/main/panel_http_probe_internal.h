#pragma once

#include <stdbool.h>
#include <stdio.h>
#include <string.h>

#include "cJSON.h"
#include "panel_temperature.h"

enum { PANEL_HTTP_PROBE_JSON_LIMIT = 384, MAX_REQUEST_ID = 32,
       PANEL_HTTP_PROBE_TEMP_BYTES = sizeof("-21474836.48") };

// Formats centidegrees in the existing JSON and telemetry representation.
static inline int panel_http_probe_temperature(char *json, size_t size, int temperature) {
    if (temperature == PANEL_TEMPERATURE_UNAVAILABLE)
        return snprintf(json, size, "null");
    const unsigned magnitude = temperature < 0 ? -temperature : temperature;
    return snprintf(json, size, "%s%u.%02u", temperature < 0 ? "-" : "",
                    magnitude / 100, magnitude % 100);
}

// Checks the request ID accepted by the existing JSON probe commands.
static inline bool panel_http_probe_valid_id(const cJSON *id) {
    if (!cJSON_IsString(id)) return false;
    const size_t length = strlen(id->valuestring);
    return length > 0 && length <= MAX_REQUEST_ID &&
           strspn(id->valuestring, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-") == length;
}
