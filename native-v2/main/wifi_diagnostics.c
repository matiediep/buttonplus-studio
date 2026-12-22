#include "wifi_diagnostics.h"
#include "wifi_setup.h"
#include "cJSON.h"
#include <stdio.h>
#include <string.h>
#include <time.h>
#include "freertos/FreeRTOS.h"

static portMUX_TYPE guard = portMUX_INITIALIZER_UNLOCKED;
static struct {
    wifi_survey survey;
    uint32_t losses, when;
    uint8_t reason;
} history;

// Copy only the radio identifiers and measurement from the driver.
wifi_point wifi_point_from_ap(const wifi_ap_record_t *ap) {
    wifi_point point = {.channel=ap->primary, .signal=ap->rssi};
    memcpy(point.mac, ap->bssid, sizeof(point.mac));
    return point;
}

// The supervisor owns measurements, while HTTP may read them concurrently.
void wifi_publish_survey(const wifi_survey *survey) {
    portENTER_CRITICAL(&guard);
    history.survey = *survey;
    portEXIT_CRITICAL(&guard);
}

// Store the raw driver reason and UTC timestamp once per established link loss.
void wifi_record_loss(uint8_t reason) {
    time_t now = time(NULL);
    portENTER_CRITICAL(&guard);
    history.losses++;
    history.when = now >= 1728000000 ? now : 0;
    history.reason = reason;
    portEXIT_CRITICAL(&guard);
}

// Encode a single radio without the network credentials.
static cJSON *point_json(wifi_point point) {
    const uint8_t *m = point.mac;
    char address[18];
    snprintf(address, sizeof(address), "%02X:%02X:%02X:%02X:%02X:%02X",m[0],m[1],m[2],m[3],m[4],m[5]);
    cJSON *item = cJSON_CreateObject();
    if (item && (!cJSON_AddStringToObject(item,"bssid",address) ||
        !cJSON_AddNumberToObject(item,"channel",point.channel) ||
        !cJSON_AddNumberToObject(item,"rssi",point.signal))) {
        cJSON_Delete(item);
        return NULL;
    }
    return item;
}

// Read current radio attributes on demand. No scan or flash access is needed.
char *wifi_setup_diagnostics_json(void) {
    portENTER_CRITICAL(&guard);
    __typeof__(history) snapshot = history;
    portEXIT_CRITICAL(&guard);
    cJSON *root = cJSON_CreateObject();
    cJSON *list = root ? cJSON_AddArrayToObject(root,"alternatives") : NULL;
    bool ok = list && cJSON_AddNumberToObject(root,"date",snapshot.survey.date) &&
        cJSON_AddNumberToObject(root,"losses",snapshot.losses) &&
        cJSON_AddNumberToObject(root,"reason",snapshot.reason) &&
        cJSON_AddNumberToObject(root,"when",snapshot.when);
    wifi_ap_record_t ap;
    if (ok && esp_wifi_sta_get_ap_info(&ap) == ESP_OK) {
        cJSON *point = point_json(wifi_point_from_ap(&ap));
        ok = point && cJSON_AddItemToObject(root,"station",point);
        if (!ok) cJSON_Delete(point);
        else ok = cJSON_AddStringToObject(root,"ssid",(const char *)ap.ssid) != NULL;
    }
    for (unsigned i=0; ok && i<snapshot.survey.count; ++i) {
        cJSON *point = point_json(snapshot.survey.points[i]);
        ok = point && cJSON_AddItemToArray(list,point);
        if (!ok) cJSON_Delete(point);
    }
    char *result = ok ? cJSON_PrintUnformatted(root) : NULL;
    cJSON_Delete(root);
    return result;
}
