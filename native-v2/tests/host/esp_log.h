#pragma once
// Keep arguments type-checked without writing logs.
#include <stdio.h>
#define ESP_LOGI(tag, ...) do { (void)(tag); if (0) printf(__VA_ARGS__); } while(0)
#define ESP_LOGW ESP_LOGI
