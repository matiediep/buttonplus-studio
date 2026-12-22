#pragma once
#include "esp_wifi.h"

enum { WIFI_ALTERNATIVES = 8 };
typedef struct {
    uint8_t mac[6], channel;
    int8_t signal;
} wifi_point;
typedef struct {
    uint32_t date;
    uint8_t count;
    wifi_point points[WIFI_ALTERNATIVES];
} wifi_survey;

// Copy only non-secret station attributes.
wifi_point wifi_point_from_ap(const wifi_ap_record_t *ap);
// Publish a completed scan or invalidate it on a network change.
void wifi_publish_survey(const wifi_survey *survey);
// Count established connections lost since startup.
void wifi_record_loss(uint8_t reason);
