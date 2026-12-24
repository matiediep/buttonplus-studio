#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum { EMOJI_HEADER=15, EMOJI_TILE=560 };
#if defined(ESP_PLATFORM) || defined(TEST_EMOJI)
// Consume the longest complete sequence. An unmatched cursor stays put.
unsigned emoji_match(const uint8_t **cursor,const uint8_t *end);
// Borrow a tile during composition. Only the supervisor may install replies.
const uint8_t *emoji_lookup(unsigned id);
void emoji_begin_frame(void);
void emoji_cache_reset(void);
bool emoji_tick(int64_t now);
void emoji_install(const uint8_t *data,size_t size);
#else
// Isolated host font tests without the network or the embedded dictionary.
static inline unsigned emoji_match(const uint8_t **p,const uint8_t *end){(void)p;(void)end;return 0;}
static inline const uint8_t *emoji_lookup(unsigned id){(void)id;return NULL;}
#endif
