#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "main_views.h"

#define PANEL_NOTIFICATION_COMMAND "core/notifications/set"
#define PANEL_NOTIFICATION_REPLY "core/notifications/state"
enum { PANEL_NOTIFICATION_REQUEST_MAX = 139, PANEL_NOTIFICATION_OBJECTS = 3,
       PANEL_NOTIFICATION_LOCAL_SLOTS = 64, PANEL_NOTIFICATION_LOCAL_ID_BYTES = 36,
       PANEL_NOTIFICATION_TEXT_BYTES = 88 };
enum { NOTIFICATION_OK, NOTIFICATION_INVALID, NOTIFICATION_FULL, NOTIFICATION_STORAGE, NOTIFICATION_TRIAL };

#define NOTIFICATION_COLOR(id, rgb) PANEL_NOTIFICATION_COLOR_ ## id,
typedef enum {
#include "notification_palette.def"
    PANEL_NOTIFICATION_COLOR_COUNT
} notification_color;
#undef NOTIFICATION_COLOR

/* Start a clean notification session after the new panel link has been saved. */
bool panel_notifications_reset_for_pairing(void);
uint8_t panel_notifications_command(bool shared, const uint8_t *data, size_t size);
void panel_notifications_retain_local(uint8_t source, const uint8_t *const *ids, unsigned count);
bool panel_notifications_set_local(uint8_t source, const uint8_t id[PANEL_NOTIFICATION_LOCAL_ID_BYTES],
                                   const char *text, notification_color color);
/* Only full-screen popups can cover secondary pages. */
typedef enum { NOTIFY_HIDDEN, NOTIFY_HOME, NOTIFY_OTHER } notification_view;
bool panel_notifications_popup_pending(uint32_t now);
unsigned panel_notifications_generation(notification_view view, uint32_t now);
uint32_t panel_notifications_popup_order(void);
// Consume a press on either main key, even if a newer popup has just arrived.
bool panel_notifications_popup_press(uint32_t drawn, int screen, unsigned button);
bool panel_notifications_visible(void);
unsigned panel_notifications_objects(main_object out[PANEL_NOTIFICATION_OBJECTS]);
