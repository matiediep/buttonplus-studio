#pragma once

#include "panel_model.h"

enum { STARTUP_LIGHTS_MS = 3000 };

// Returns false at completion. Only the temporary LED frame is changed.
bool startup_lights_frame(const panel_page *target, uint16_t connected, uint32_t elapsed, panel_page *frame);
