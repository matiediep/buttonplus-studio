#include "memory_status.h"

#include "esp_flash.h"
#include "esp_heap_caps.h"
#include "esp_image_format.h"
#include "esp_log.h"
#include <stdatomic.h>

static memory_status capacities;
static atomic_int cpu_load[2] = {-1, -1};

void memory_status_cpu_set(unsigned core, int percent) { cpu_load[core] = percent; }
int memory_status_cpu(unsigned core) { return cpu_load[core]; }

void memory_status_init(const esp_partition_t *running) {
    uint32_t flash_bytes = 0;
    if (esp_flash_get_size(running->flash_chip, &flash_bytes) == ESP_OK) {
        capacities.flash_total = flash_bytes;
        // Keep the entire area before app0 reserved, including gaps near
        // the bootloader and OTA selector. Count other registered regions.
        unsigned reserved = 0x10000;
        for (esp_partition_iterator_t iter = esp_partition_find(ESP_PARTITION_TYPE_ANY,
                    ESP_PARTITION_SUBTYPE_ANY, NULL); iter; iter = esp_partition_next(iter)) {
            const esp_partition_t *part = esp_partition_get(iter);
            if (part->flash_chip == running->flash_chip && part->address >= 0x10000)
                reserved += part->size;
        }
        if (reserved <= flash_bytes) capacities.flash_unassigned = flash_bytes - reserved;
    }
    const esp_partition_pos_t position = {.offset = running->address, .size = running->size};
    esp_image_metadata_t image = {0};
    if (esp_image_get_metadata(&position, &image) == ESP_OK && image.image_len <= running->size) {
        capacities.app.total = running->size;
        capacities.app.free = running->size - image.image_len;
    } else {
        ESP_LOGW("memory", "Running image size unavailable");
    }
}

static memory_pool read_heap(uint32_t caps) {
    multi_heap_info_t info;
    heap_caps_get_info(&info, caps);
    return (memory_pool){
        .total = heap_caps_get_total_size(caps),
        .free = info.total_free_bytes,
        .largest = info.largest_free_block,
    };
}

memory_status memory_status_read(void) {
    memory_status result = capacities;
    result.internal = read_heap(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    result.psram = read_heap(MALLOC_CAP_SPIRAM);
    return result;
}

unsigned memory_free_percent(unsigned free_bytes, unsigned total_bytes) {
    return total_bytes ? (uint64_t)free_bytes * 10000 / total_bytes : 0;
}
