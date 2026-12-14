#pragma once
#include "FreeRTOS.h"

typedef void *SemaphoreHandle_t;
SemaphoreHandle_t xSemaphoreCreateMutex(void);
int xSemaphoreTake(SemaphoreHandle_t semaphore, TickType_t timeout);
void xSemaphoreGive(SemaphoreHandle_t semaphore);
