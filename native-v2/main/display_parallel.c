#include "display_render_internal.h"

#include <stdlib.h>

#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

enum { MINI_BUFFERS = 2, MINI_PIXELS = MINI_WIDTH * MINI_HEIGHT };
enum { MAIN_PRESENTED = 1u << 0, MINIS_PRESENTED = 1u << 1 };

typedef enum { FRAME_MAIN, FRAME_MINI, PREPARATION_DONE } frame_kind;

// Carries one ready frame or the producer's terminal result to the SPI owner.
typedef struct {
    frame_kind kind;
    union {
        struct {
            int slot;
            const uint16_t *pixels;
            bool full_frame;
            int64_t ready_at;
        } main;
        button_display_frame mini;
        esp_err_t result;
    };
} display_work;

static QueueHandle_t ready_frames;
static SemaphoreHandle_t available_buffers;
static EventGroupHandle_t presented;
static TaskHandle_t mini_worker, spi_worker;
static unsigned render_page;
static uint16_t *mini_pixels;
static unsigned next_buffer;

// Holds the SPI writer's outcomes and timings until both producers have joined.
typedef struct {
    int64_t start, main_us, main_build_us, main_queue_us, main_check_us;
    bool main_reused;
    int64_t first_button_us, last_button_us, first_changed_button_us;
    esp_err_t main_error, mini_error;
    unsigned buttons, main_bytes;
} display_transition;

static display_transition transition;

// Provides the next buffer in the ring after the SPI owner releases capacity.
static uint16_t *acquire_mini_buffer(void *context) {
    (void)context;
    xSemaphoreTake(available_buffers, portMAX_DELAY);
    uint16_t *pixels = mini_pixels + next_buffer * MINI_PIXELS;
    next_buffer = (next_buffer + 1) % MINI_BUFFERS;
    return pixels;
}

// Queues a button frame in physical slot order for the sole SPI writer.
static void queue_mini_frame(void *context, const button_display_frame *frame) {
    (void)context;
    const display_work work = {.kind = FRAME_MINI, .mini = *frame};
    xQueueSendToBack(ready_frames, &work, portMAX_DELAY);
}

// Returns a buffer when preparation fails before its frame can be queued.
static void discard_mini_buffer(void *context) {
    (void)context;
    xSemaphoreGive(available_buffers);
}

// Prepares successive button frames on CPU1 while the supervisor handles the main screen.
static void prepare_minis(void *context) {
    (void)context;
    const button_display_sink sink = {
        .acquire = acquire_mini_buffer, .submit = queue_mini_frame, .discard = discard_mini_buffer,
    };
    for (;;) {
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        const esp_err_t error = button_display_prepare_page(render_page, &sink);
        const display_work done = {.kind = PREPARATION_DONE, .result = error};
        xQueueSendToBack(ready_frames, &done, portMAX_DELAY);
    }
}

// Presents ready frames in arrival order, with sole ownership of SPI during the transition.
static void send_ready_frames(void *context) {
    (void)context;
    for (;;) {
        display_work work;
        xQueueReceive(ready_frames, &work, portMAX_DELAY);
        switch (work.kind) {
            case FRAME_MAIN: {
                const int64_t dequeued_at = esp_timer_get_time();
                transition.main_build_us = work.main.ready_at - transition.start;
                transition.main_queue_us = dequeued_at - work.main.ready_at;
                const unsigned before = display_wire_pixel_bytes();
                transition.main_error = main_display_present(work.main.slot, work.main.pixels, work.main.full_frame);
                transition.main_bytes = display_wire_pixel_bytes() - before;
                if (transition.main_error == ESP_OK)
                    transition.main_us = esp_timer_get_time() - transition.start;
                xEventGroupSetBits(presented, MAIN_PRESENTED);
                break;
            }
            case FRAME_MINI:
                if (transition.mini_error == ESP_OK) {
                    const unsigned before = display_wire_pixel_bytes();
                    transition.mini_error = button_display_present(&work.mini);
                    if (transition.mini_error == ESP_OK) {
                        const int64_t elapsed = esp_timer_get_time() - transition.start;
                        if (!transition.buttons) transition.first_button_us = elapsed;
                        if (transition.first_changed_button_us < 0 && display_wire_pixel_bytes() != before)
                            transition.first_changed_button_us = elapsed;
                        transition.last_button_us = elapsed;
                        ++transition.buttons;
                    }
                }
                xSemaphoreGive(available_buffers);
                break;
            case PREPARATION_DONE:
                if (transition.mini_error == ESP_OK) transition.mini_error = work.result;
                xEventGroupSetBits(presented, MINIS_PRESENTED);
                break;
        }
    }
}

// Creates one SPI queue and starts the two workers. Unavailable resources keep the serial route.
static bool start_display_workers(void) {
    if (mini_worker) return true;
    if (!display_font_worker_available()) return false;
    ready_frames = xQueueCreate(MINI_BUFFERS + 2, sizeof(display_work));
    available_buffers = xSemaphoreCreateCounting(MINI_BUFFERS, MINI_BUFFERS);
    presented = xEventGroupCreate();
    if (ready_frames && available_buffers && presented &&
        xTaskCreatePinnedToCore(send_ready_frames, "display-spi", 5120, NULL, 4, &spi_worker, 0) == pdPASS &&
        xTaskCreatePinnedToCore(prepare_minis, "button-render", 8192, NULL, 3, &mini_worker, 1) == pdPASS)
        return true;
    if (spi_worker) {
        vTaskDelete(spi_worker);
        spi_worker = NULL;
    }
    if (presented) vEventGroupDelete(presented);
    if (ready_frames) vQueueDelete(ready_frames);
    if (available_buffers) vSemaphoreDelete(available_buffers);
    return false;
}

// Records when the main frame is ready and retains it until the SPI task has finished.
static esp_err_t queue_main_frame(int slot, const uint16_t *pixels, bool full_frame) {
    const display_work work = {
        .kind = FRAME_MAIN,
        .main = {.slot = slot, .pixels = pixels, .full_frame = full_frame, .ready_at = esp_timer_get_time()},
    };
    xQueueSendToBack(ready_frames, &work, portMAX_DELAY);
    xEventGroupWaitBits(presented, MAIN_PRESENTED, pdTRUE, pdTRUE, portMAX_DELAY);
    return transition.main_error;
}

// Joins both renderers before the supervisor may change the active page or its data.
esp_err_t display_parallel_transition(int main_slot, unsigned page, bool show_sync) {
    mini_pixels = heap_caps_malloc(MINI_BUFFERS * MINI_PIXELS * sizeof(*mini_pixels),
                                   MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!mini_pixels) return ESP_ERR_NOT_SUPPORTED;
    if (!start_display_workers()) {
        free(mini_pixels);
        return ESP_ERR_NOT_SUPPORTED;
    }

    render_page = page;
    next_buffer = 0;
#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    ESP_LOGI("display", "P%02u profile_start", page);
#endif
    transition = (display_transition){
        .start = esp_timer_get_time(), .main_us = -1, .main_build_us = -1, .main_queue_us = -1,
        .first_button_us = -1,
        .last_button_us = -1, .first_changed_button_us = -1,
    };
    xTaskNotifyGive(mini_worker);
    esp_err_t error = main_display_render_to(main_slot, show_sync, false, queue_main_frame);
    if (error == ESP_OK && transition.main_build_us < 0) {
        transition.main_reused = true;
        transition.main_us = esp_timer_get_time() - transition.start;
        transition.main_check_us = transition.main_us;
        transition.main_build_us = transition.main_queue_us = 0;
    }
    xEventGroupWaitBits(presented, MINIS_PRESENTED, pdTRUE, pdTRUE, portMAX_DELAY);
    if (error == ESP_OK) error = transition.mini_error;
    free(mini_pixels);

#ifdef BUTTONPLUS_DISPLAY_SPI_TEST
    ESP_LOGI("display", "P%02u fifo first_button_us=%lld main_us=%lld last_button_us=%lld "
             "first_changed_button_us=%lld total_us=%lld main_bytes=%u buttons=%u result=%s "
             "main_build_us=%lld main_queue_us=%lld main_reused=%d main_check_us=%lld",
             page, (long long)transition.first_button_us, (long long)transition.main_us,
             (long long)transition.last_button_us, (long long)transition.first_changed_button_us,
             (long long)(esp_timer_get_time() - transition.start), transition.main_bytes,
             transition.buttons, esp_err_to_name(error), (long long)transition.main_build_us,
             (long long)transition.main_queue_us, transition.main_reused, (long long)transition.main_check_us);
#endif
    return error;
}
