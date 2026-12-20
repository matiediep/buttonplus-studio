#include "panel_http_incidents.h"

#include <string.h>

#include "esp_timer.h"
#include "esp_heap_caps.h"
#include <stdlib.h>
#include "panel_http.h"
#include "panel_incidents.h"
#include "panel_incidents_events.h"

enum { INCIDENT_CONTEXT_SIZE = 5, INCIDENT_TRANSACTION_OFFSET = 7, INCIDENT_TRANSACTION_SIZE = 4,
       INCIDENT_REVISIONED = 64, MANAGEMENT_NONCE_SIZE=4, MANAGEMENT_HEADER_SIZE=5 };

// Recognizes the incident command accepted after owner authentication.
bool panel_http_incidents_accepts(const char *path) {
    return strcmp(path, "core/incidents/set") == 0 || strcmp(path, "core/incidents/permanent") == 0;
}

// Confirms a durable removal and returns the panel's current list to the paired owner.
static void dispatch_permanent(const uint8_t *data, size_t size) {
    if(size<MANAGEMENT_NONCE_SIZE)return;
    const bool selection=size!=MANAGEMENT_NONCE_SIZE&&size!=MANAGEMENT_NONCE_SIZE+INCIDENT_STABLE_KEY_SIZE;
    uint8_t status[MANAGEMENT_HEADER_SIZE];
    memcpy(status,data,MANAGEMENT_NONCE_SIZE);
    status[MANAGEMENT_NONCE_SIZE]=1;
    uint8_t *reply=heap_caps_malloc(MANAGEMENT_HEADER_SIZE+INCIDENT_PERMANENT_WIRE_MAX,
                                    MALLOC_CAP_SPIRAM|MALLOC_CAP_8BIT);
    size_t written=0;
    if(reply&&selection)
        status[MANAGEMENT_NONCE_SIZE]=panel_incidents_permanent_selection(data+MANAGEMENT_NONCE_SIZE,
            size-MANAGEMENT_NONCE_SIZE,reply+MANAGEMENT_HEADER_SIZE,&written);
    if(reply && (selection?status[MANAGEMENT_NONCE_SIZE]==0:
       ((size==MANAGEMENT_NONCE_SIZE || panel_incidents_permanent_remove(data+MANAGEMENT_NONCE_SIZE)) &&
       panel_incidents_permanent_list(reply+MANAGEMENT_HEADER_SIZE,&written)))){
        memcpy(reply,data,MANAGEMENT_NONCE_SIZE);
        reply[MANAGEMENT_NONCE_SIZE]=0;
        panel_http_send("core/incidents/permanent/state",reply,MANAGEMENT_HEADER_SIZE+written);
    } else panel_http_send("core/incidents/permanent/state",status,sizeof(status));
    free(reply);
}

// Applies the incident command and echoes its context and optional transaction ID on success.
bool panel_http_incidents_dispatch(const char *path, const uint8_t *data, size_t size) {
    if (!panel_http_incidents_accepts(path)) return false;
    if (!strcmp(path,"core/incidents/permanent")){
        dispatch_permanent(data,size);
        return true;
    }
    if (panel_incidents_receive(data, size, (uint32_t)(esp_timer_get_time() / 1000))) {
        uint8_t ack[INCIDENT_CONTEXT_SIZE + INCIDENT_TRANSACTION_SIZE];
        memcpy(ack, data, INCIDENT_CONTEXT_SIZE);
        const bool revisioned = (data[5] & INCIDENT_REVISIONED) != 0;
        if (revisioned) memcpy(ack + INCIDENT_CONTEXT_SIZE, data + INCIDENT_TRANSACTION_OFFSET,
            INCIDENT_TRANSACTION_SIZE);
        panel_http_send("core/incidents/state", ack, revisioned ? sizeof(ack) : INCIDENT_CONTEXT_SIZE);
    }
    return true;
}

// Queues the legacy dismissal with the original little-endian token, page and occurrence ID.
bool panel_incidents_publish_dismissal(uint32_t token, uint8_t page,
    const uint8_t id[PANEL_INCIDENT_ID_SIZE]) {
    uint8_t ack[INCIDENT_CONTEXT_SIZE + PANEL_INCIDENT_ID_SIZE];
    for (unsigned i = 0; i < 4; ++i) ack[i] = token >> (8 * i);
    ack[4] = page;
    memcpy(ack + INCIDENT_CONTEXT_SIZE, id, PANEL_INCIDENT_ID_SIZE);
    return panel_http_send("core/incidents/dismiss", ack, sizeof(ack));
}
