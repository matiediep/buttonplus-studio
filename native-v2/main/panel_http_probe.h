#pragma once

#include <stdbool.h>
#include <stddef.h>

bool panel_http_probe_accepts(const char *path);

// Takes an authenticated command in the supervisor's buffer with one spare byte.
// Returns true for the diagnosis route, including silently rejected payloads.
bool panel_http_probe_dispatch(const char *path, char *data, size_t size);
