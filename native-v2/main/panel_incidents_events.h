#pragma once

#include <stdbool.h>
#include <stdint.h>

enum { PANEL_INCIDENT_ID_SIZE = 36 };

// Publishes a legacy dismissal through the panel's transport adapter.
// Returns whether the existing event queue accepted the dismissal.
bool panel_incidents_publish_dismissal(uint32_t token, uint8_t page,
    const uint8_t id[PANEL_INCIDENT_ID_SIZE]);
