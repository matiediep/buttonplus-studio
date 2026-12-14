#pragma once
typedef void *QueueHandle_t;
#define pdPASS 1
unsigned xTaskGetTickCount(void);
int xQueueSend(QueueHandle_t,const void *,unsigned);
int xQueueReceive(QueueHandle_t,void *,unsigned);
QueueHandle_t xQueueCreate(unsigned,unsigned);
void vQueueDelete(QueueHandle_t);
void vTaskDelete(void *);
int xTaskCreate(void (*)(void *),const char *,unsigned,void *,unsigned,void *);
