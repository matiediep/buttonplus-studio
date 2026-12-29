#pragma once
#include <stdint.h>
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
// Decode a bounded Annex B access unit using the supervisor's single video context.
uint8_t *camera_h264_decode(const uint8_t *data,size_t size,unsigned slot,unsigned *w,unsigned *h);
// Drop reference frames on expiry or layout replacement. Zero selects every slot.
void camera_h264_reset(unsigned slot);
#ifdef __cplusplus
}
#endif
