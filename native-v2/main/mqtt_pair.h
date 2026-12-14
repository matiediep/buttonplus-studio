#pragma once

#include <stdbool.h>

void mqtt_pair_tick(bool wifi_connected, bool requested);
bool mqtt_pair_active(void);
void mqtt_pair_dismiss(void);
const char *mqtt_pair_status_text(void);

const char *mqtt_pair_code(void);
const char *mqtt_pair_ready_code(void);
