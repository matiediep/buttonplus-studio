#pragma once

#include "esp_err.h"

// Erase Studio settings and restart. Returns only if the reset fails.
esp_err_t factory_reset(void);
