#include "layout_migration.h"
#include "studio_layout.h"

#include "esp_flash.h"
#include "esp_flash_partitions.h"
#include "esp_heap_caps.h"
#include "esp_image_format.h"
#include "esp_log.h"
#include "esp_rom_crc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <stdlib.h>
#include <string.h>

enum {
    SECTOR = 4096,
    TABLE = 0x8000,
    SELECTOR = 0xa000,
    JOURNAL = STUDIO_FILES + STUDIO_FILES_BYTES,
    DESIGN_BLOCKS = STUDIO_LEGACY_FILES_BYTES / SECTOR,
    BITMAP_WORDS = DESIGN_BLOCKS / 32,
    MAGIC = 0x314d5042,
};
typedef struct {
    uint32_t magic;
    uint32_t done;
    uint32_t pending[BITMAP_WORDS];
} migration_journal;

extern const uint8_t old_table_start[] asm("_binary_legacy_partition_table_bin_start");
extern const uint8_t old_table_end[] asm("_binary_legacy_partition_table_bin_end");
extern const uint8_t new_table_start[] asm("_binary_studio_partition_table_bin_start");
extern const uint8_t new_table_end[] asm("_binary_studio_partition_table_bin_end");

static const char *TAG = "layout_migration";

static esp_err_t read_flash(unsigned address, void *data, size_t length) {
    return esp_flash_read(NULL, data, address, length);
}

static esp_err_t write_verified(unsigned address, const void *data, size_t length, uint8_t *check) {
    esp_err_t err = esp_flash_write(NULL, data, address, length);
    if (!err) err = read_flash(address, check, length);
    return !err && memcmp(data, check, length) ? ESP_ERR_INVALID_CRC : err;
}

static esp_err_t erase(unsigned address, size_t length) {
    const size_t erase_block = 16 * SECTOR;
    for (size_t offset = 0; offset < length;) {
        const size_t chunk = (address + offset) % erase_block == 0 && length - offset >= erase_block
            ? erase_block : SECTOR;
        esp_err_t err = esp_flash_erase_region(NULL, address + offset, chunk);
        if (err) return err;
        offset += chunk;
        if (offset % erase_block == 0) vTaskDelay(1);
    }
    return ESP_OK;
}

static esp_err_t copy_verified(unsigned source, unsigned destination, unsigned length, uint8_t *buffers) {
    for (unsigned offset = 0; offset < length; offset += SECTOR) {
        esp_err_t err = read_flash(source + offset, buffers, SECTOR);
        if (!err) err = write_verified(destination + offset, buffers, SECTOR, buffers + SECTOR);
        if (err) return err;
        if (!(offset % (16 * SECTOR))) vTaskDelay(1);
    }
    return ESP_OK;
}

static esp_err_t image_size(unsigned address, unsigned limit, unsigned *size) {
    const esp_partition_pos_t position = { .offset = address, .size = limit };
    esp_image_metadata_t info = {0};
    esp_err_t err = esp_image_verify(ESP_IMAGE_VERIFY_SILENT, &position, &info);
    if (!err && (!info.image_len || info.image_len > limit)) err = ESP_ERR_INVALID_SIZE;
    if (!err) *size = (info.image_len + SECTOR - 1) & ~(SECTOR - 1);
    return err;
}

static bool selector_valid(const esp_ota_select_entry_t *selector) {
    return selector->ota_seq != UINT32_MAX && selector->ota_seq &&
        selector->ota_state == ESP_OTA_IMG_VALID &&
        selector->crc == esp_rom_crc32_le(UINT32_MAX, (const uint8_t *)&selector->ota_seq, 4);
}

static esp_err_t bridge_selector(const esp_partition_t *running, uint8_t *check) {
    esp_ota_select_entry_t entries[2];
    esp_err_t err = read_flash(SELECTOR, &entries[0], sizeof(entries[0]));
    if (!err) err = read_flash(SELECTOR + SECTOR, &entries[1], sizeof(entries[1]));
    if (err) return err;
    bool a = selector_valid(&entries[0]), b = selector_valid(&entries[1]);
    if (!a && !b) return ESP_ERR_INVALID_STATE;
    unsigned current = b && (!a || entries[1].ota_seq > entries[0].ota_seq);
    unsigned old_index = running->subtype - ESP_PARTITION_SUBTYPE_APP_OTA_0;
    uint32_t previous = entries[current].ota_seq;
    if ((previous - 1) % 3 != old_index || previous >= UINT32_MAX - 6) return ESP_ERR_INVALID_STATE;
    // Keep selecting the current application with three slots and select Studio A with two slots.
    uint32_t next = previous;
    while ((next - 1) % 3 != old_index || !(next & 1)) next++;
    if (next == previous) return ESP_OK;
    esp_ota_select_entry_t record;
    memset(&record, 0xff, sizeof(record));
    record.ota_seq = next;
    record.ota_state = ESP_OTA_IMG_VALID;
    record.crc = esp_rom_crc32_le(UINT32_MAX, (const uint8_t *)&record.ota_seq, 4);
    unsigned address = SELECTOR + (1 - current) * SECTOR;
    err = erase(address, SECTOR);
    return err ? err : write_verified(address, &record, sizeof(record), check);
}

esp_err_t layout_migration_commit(const esp_partition_t *running) {
    if (!running || running->size != STUDIO_LEGACY_SLOT_BYTES ||
        (running->address != 0x210000 && running->address != 0x810000)) return ESP_ERR_INVALID_STATE;
    uint32_t flash_bytes;
    esp_err_t err = esp_flash_get_size(NULL, &flash_bytes);
    if (err || flash_bytes != STUDIO_FLASH_BYTES) return ESP_ERR_INVALID_SIZE;
    uint8_t *buffers = heap_caps_malloc(2 * SECTOR, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!buffers) return ESP_ERR_NO_MEM;
    const size_t old_size = old_table_end - old_table_start;
    const size_t new_size = new_table_end - new_table_start;
    unsigned bytes = 0, staged_bytes = 0;
    err = read_flash(TABLE, buffers, old_size);
    if (!err && memcmp(buffers, old_table_start, old_size)) err = ESP_ERR_INVALID_STATE;
    if (!err) err = image_size(running->address, STUDIO_LEGACY_SLOT_BYTES, &bytes);
    if (!err) err = read_flash(JOURNAL, buffers, SECTOR);
    if (!err) {
        uint32_t marker;
        memcpy(&marker, buffers, sizeof(marker));
        if (marker != MAGIC)
            for (unsigned i = 0; i < SECTOR; i++)
                if (buffers[i] != 0xff) { err = ESP_ERR_INVALID_STATE; break; }
    }
    if (!err) {
        ESP_LOGI(TAG, "Staging the Studio boot image");
        err = erase(STUDIO_SLOT_A, STUDIO_LEGACY_SLOT_BYTES);
    }
    if (!err) err = copy_verified(running->address, STUDIO_SLOT_A, bytes, buffers);
    if (!err) err = image_size(STUDIO_SLOT_A, STUDIO_LEGACY_SLOT_BYTES, &staged_bytes);
    if (!err && staged_bytes != bytes) err = ESP_ERR_INVALID_SIZE;
    if (!err) err = bridge_selector(running, buffers);
    if (!err) err = erase(JOURNAL, SECTOR);
    const uint32_t marker = MAGIC;
    if (!err) err = write_verified(JOURNAL, &marker, sizeof(marker), buffers);
    if (!err) {
        ESP_LOGI(TAG, "Activating the new partition table");
        // This is the only interval without a bootable partition table. USB recovery can rewrite it.
        err = esp_flash_erase_region(NULL, TABLE, SECTOR);
        if (!err) {
            memcpy(buffers, new_table_start, new_size);
            err = write_verified(TABLE, buffers, new_size, buffers + SECTOR);
        }
    }
    free(buffers);
    return err;
}

esp_err_t layout_migration_resume(const esp_partition_t *running) {
    if (!studio_layout_expanded(running)) return ESP_OK;
    migration_journal journal;
    esp_err_t err = read_flash(JOURNAL, &journal, sizeof(journal));
    if (err || journal.magic != MAGIC || journal.done == 0) return err;
    if (running->address != STUDIO_SLOT_A) return ESP_ERR_INVALID_STATE;
    uint8_t *buffers = heap_caps_malloc(2 * SECTOR, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!buffers) return ESP_ERR_NO_MEM;
    ESP_LOGI(TAG, "Moving LittleFS and retiring the former slots");
    // Destination is two MiB below source. The next source sector remains intact across a reboot.
    for (unsigned i = 0; !err && i < DESIGN_BLOCKS; i++) {
        unsigned word = i / 32;
        uint32_t mask = UINT32_C(1) << (i % 32);
        if (!(journal.pending[word] & mask)) continue;
        unsigned destination = STUDIO_FILES + i * SECTOR;
        err = read_flash(STUDIO_LEGACY_FILES + i * SECTOR, buffers, SECTOR);
        if (!err) err = erase(destination, SECTOR);
        if (!err) err = write_verified(destination, buffers, SECTOR, buffers + SECTOR);
        journal.pending[word] &= ~mask;
        if (!err) err = write_verified(JOURNAL + offsetof(migration_journal, pending) + word * 4,
            &journal.pending[word], 4, buffers);
        if (i % 16 == 15) vTaskDelay(1);
    }
    if (!err) err = erase(STUDIO_FILES + STUDIO_LEGACY_FILES_BYTES, STUDIO_FILES_BYTES - STUDIO_LEGACY_FILES_BYTES);
    unsigned bytes = 0, seeded = 0;
    if (!err) err = image_size(STUDIO_SLOT_A, STUDIO_LEGACY_SLOT_BYTES, &bytes);
    if (!err) err = erase(STUDIO_SLOT_A + STUDIO_LEGACY_SLOT_BYTES, STUDIO_SLOT_BYTES - STUDIO_LEGACY_SLOT_BYTES);
    if (!err) err = erase(STUDIO_SLOT_B, STUDIO_SLOT_BYTES);
    if (!err) err = copy_verified(STUDIO_SLOT_A, STUDIO_SLOT_B, bytes, buffers);
    if (!err) err = image_size(STUDIO_SLOT_B, STUDIO_LEGACY_SLOT_BYTES, &seeded);
    if (!err && seeded != bytes) err = ESP_ERR_INVALID_SIZE;
    if (!err) err = erase(STUDIO_SLOT_B + STUDIO_SLOT_BYTES, 0x614000 - (STUDIO_SLOT_B + STUDIO_SLOT_BYTES));
    const uint32_t done = 0;
    if (!err) err = write_verified(JOURNAL + offsetof(migration_journal, done), &done, sizeof(done), buffers);
    free(buffers);
    return err;
}
