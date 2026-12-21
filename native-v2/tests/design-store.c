#include <assert.h>
#include <stdio.h>
#include "design_store.c"

#define FLASH_SIZE STUDIO_LEGACY_FILES_BYTES
#define FLASH_ADDRESS STUDIO_LEGACY_FILES

const esp_partition_t *esp_ota_get_running_partition(void) { return NULL; }

static uint8_t chip[FLASH_SIZE], snapshot[FLASH_SIZE];
static int cut_after = -1;
static unsigned writes, reads;
static bool deny_cache;
static esp_partition_t partition = {.size = FLASH_SIZE};

void *heap_caps_malloc(size_t size, unsigned caps) {
    assert(caps == (MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    if (deny_cache && size == READ_SLOTS * BLOCK_BYTES) return NULL;
    return malloc(size);
}

esp_err_t esp_partition_register_external(const void *flash, size_t offset, size_t size,
        const char *label, int type, int subtype, const esp_partition_t **part) {
    assert(!flash && offset == FLASH_ADDRESS && size == FLASH_SIZE);
    assert(!strcmp(label, "bp_files") && type == ESP_PARTITION_TYPE_DATA &&
        subtype == ESP_PARTITION_SUBTYPE_DATA_LITTLEFS);
    *part = &partition;
    return ESP_OK;
}

esp_err_t esp_partition_deregister_external(const esp_partition_t *part) {
    assert(part == &partition);
    return ESP_OK;
}

esp_err_t esp_partition_read(const esp_partition_t *part, size_t off, void *out, size_t size) {
    assert(part == &partition && off + size <= sizeof(chip));
    ++reads;
    memcpy(out, chip + off, size);
    return ESP_OK;
}

static bool write_allowed(void) {
    if (cut_after == 0) return false;
    if (cut_after > 0) --cut_after;
    ++writes;
    return true;
}

esp_err_t esp_partition_write(const esp_partition_t *part, size_t off, const void *in, size_t size) {
    assert(part == &partition && off + size <= sizeof(chip));
    if (!write_allowed()) return ESP_FAIL;
    const uint8_t *bytes = in;
    for (size_t i = 0; i < size; ++i) {
        assert((chip[off + i] & bytes[i]) == bytes[i]);
        chip[off + i] = bytes[i];
    }
    return ESP_OK;
}

esp_err_t esp_partition_erase_range(const esp_partition_t *part, size_t off, size_t size) {
    assert(part == &partition && off + size <= sizeof(chip));
    assert(off % BLOCK_BYTES == 0 && size % BLOCK_BYTES == 0);
    if (!write_allowed()) return ESP_FAIL;
    memset(chip + off, 0xff, size);
    return ESP_OK;
}

static void reboot(void) {
    if (mounted) assert(lfs_unmount(&fs) == 0);
    mounted = false;
    config.context = NULL;
    cut_after = -1;
}

static unsigned objects(void) {
    lfs_dir_t dir;
    struct lfs_info info;
    assert(!lfs_dir_open(&fs, &dir, OBJECTS));
    unsigned count = 0;
    while (lfs_dir_read(&fs, &dir, &info) > 0)
        if (info.type == LFS_TYPE_REG) ++count;
    assert(!lfs_dir_close(&fs, &dir));
    return count;
}

static uint8_t *make_design(size_t *size) {
    enum { IMAGES = 8, RGB565_BYTES = 320 * 240 * 2 + 4 };
    *size = 5 + IMAGES * (RECORD_HEADER + RGB565_BYTES);
    uint8_t *data = malloc(*size);
    assert(data && *size > 1024 * 1024 && *size < DESIGN_MAX_BYTES);
    put32(data, 0x12345678);
    data[4] = 1;
    for (unsigned i = 0; i < IMAGES; ++i) {
        uint8_t *p = data + 5 + i * (RECORD_HEADER + RGB565_BYTES);
        p[0] = DESIGN_IMAGE; p[1] = 0; p[2] = 128 + i;
        put32(p + 3, RGB565_BYTES);
        memset(p + RECORD_HEADER, i == IMAGES - 1 ? 0 : i, RGB565_BYTES);
    }
    return data;
}

static void check_active(const uint8_t *before, const uint8_t *after, size_t size, bool allow_new) {
    uint8_t *read;
    size_t length;
    assert(design_store_load(&read, &length) == ESP_OK);
    assert(length == size);
    assert(!memcmp(read, before, size) || (allow_new && !memcmp(read, after, size)));
    free(read);
}

static void read_snapshot(const char *path) {
    FILE *file = fopen(path, "rb");
    assert(file && fread(chip, 1, sizeof(chip), file) == sizeof(chip) && fgetc(file) == EOF);
    fclose(file);
    assert(design_store_init() == ESP_OK && writes == 0);
    uint8_t *data;
    size_t size;
    assert(design_store_load(&data, &size) == ESP_OK);
    printf("Flash snapshot: token=%02x%02x%02x%02x designBytes=%zu objects=%u\n",
        data[0], data[1], data[2], data[3], size - 4, objects());
    free(data);
    reboot();
}

// Exercise identical commits with and without PSRAM and repair a damaged shared file.
static void check_reuse(const uint8_t *design, size_t size) {
    deny_cache = true;
    reads = 0;
    assert(design_store_save(design, size) == ESP_OK);
    const unsigned direct = reads;
    deny_cache = false;
    reads = 0;
    assert(design_store_save(design, size) == ESP_OK && !read_blocks);
    printf("Identical save: %u direct vs %u cached partition reads.\n", direct, reads);
    assert(reads < direct / 2);
    check_active(design, NULL, size, false);

    const uint8_t *body = design + 5 + RECORD_HEADER;
    const size_t length = u32(design + 8);
    uint8_t hash[HASH_BYTES];
    assert(!mbedtls_sha256(body, length, hash, 0));
    char path[sizeof(OBJECTS) + 2 * HASH_BYTES + 1];
    object_path(hash, path);
    for (unsigned extra = 0; extra <= 1; ++extra) {
        uint8_t *bad = calloc(length + extra, 1);
        assert(bad);
        memcpy(bad, body, length);
        if (!extra) bad[length - 1] ^= 1;
        assert(!install_file(TEMP_OBJECT, path, bad, length + extra));
        free(bad);
        uint8_t *loaded;
        size_t bytes;
        assert(design_store_load(&loaded, &bytes) != ESP_OK && !loaded);
        assert(design_store_save(design, size) == ESP_OK);
        check_active(design, NULL, size, false);
    }
}

int main(void) {
    const char *snapshot_path = getenv("BUTTONPLUS_FLASH_IMAGE");
    if (snapshot_path) {
        read_snapshot(snapshot_path);
        return 0;
    }
    memset(chip, 0xff, sizeof(chip));
    chip[sizeof(chip) - 1] = 0;
    assert(design_store_init() != ESP_OK && writes == 0);
    chip[sizeof(chip) - 1] = 0xff;
    assert(design_store_init() == ESP_OK);

    size_t size;
    uint8_t *before = make_design(&size);
    assert(design_store_save(before, size) == ESP_OK);
    assert(objects() == 7);
    reboot();
    assert(design_store_init() == ESP_OK);
    check_active(before, NULL, size, false);
    check_reuse(before, size);
    memcpy(snapshot, chip, sizeof(chip));

    uint8_t *after = malloc(size);
    assert(after);
    memcpy(after, before, size);
    put32(after, 0x87654321);
    after[5 + RECORD_HEADER] = 42;
    writes = 0;
    assert(design_store_save(after, size) == ESP_OK);
    const unsigned total_writes = writes;
    assert(objects() == 8);
    reboot();
    assert(design_store_init() == ESP_OK);
    check_active(after, NULL, size, false);

    const unsigned interruptions[] = {0, 1, 20, 100, total_writes / 2,
        total_writes - 20, total_writes - 3, total_writes - 1};
    for (unsigned i = 0; i < sizeof(interruptions) / sizeof(interruptions[0]); ++i) {
        reboot();
        memcpy(chip, snapshot, sizeof(chip));
        assert(design_store_init() == ESP_OK);
        cut_after = interruptions[i];
        const esp_err_t written = design_store_save(after, size);
        reboot();
        assert(design_store_init() == ESP_OK);
        if (written == ESP_OK) check_active(after, NULL, size, false);
        else check_active(before, after, size, true);
        assert(design_store_save(after, size) == ESP_OK);
        check_active(after, NULL, size, false);
    }
    assert(design_store_clear() == ESP_OK);
    reboot();
    assert(design_store_init() == ESP_OK);
    uint8_t *empty;
    size_t empty_size;
    assert(design_store_load(&empty, &empty_size) == ESP_ERR_NOT_FOUND && objects() == 0);
    reboot();
    free(before);
    free(after);
    printf("LittleFS: %zu bytes restored, duplicate reused, eight interrupted writes recovered, factory clear verified.\n", size);
}
