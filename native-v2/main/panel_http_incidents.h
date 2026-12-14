#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// Identifies the incident command on the paired owner's channel.
bool panel_http_incidents_accepts(const char *path);

// Handles a matching authenticated command on the supervisor, including rejected payloads.
bool panel_http_incidents_dispatch(const char *path, const uint8_t *data, size_t size);
