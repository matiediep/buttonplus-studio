#include "design_store.h"

#include "esp_heap_caps.h"
#include "esp_partition.h"
#include "esp_ota_ops.h"
#include "studio_layout.h"
#include "esp_task_wdt.h"
#include "mbedtls/sha256.h"
#include "panel_design.h"
#include "third_party/littlefs/lfs.h"
#include <stdlib.h>
#include <string.h>

enum {
    BLOCK_BYTES = 4096,
    HEADER_BYTES = 12, RECORD_HEADER = 7, HASH_BYTES = 32, ENTRY_BYTES = RECORD_HEADER + HASH_BYTES,
    MAX_ENTRIES = 1 + 1 + 1 + 17 + 16 + 17 * 32 + CUSTOM_ICON_COUNT,
};
#define ACTIVE_INDEX "/active"
#define TEMP_INDEX "/staged"
#define TEMP_OBJECT "/object"
#define OBJECTS "/objects"

static lfs_t fs;
static bool mounted;
static unsigned work;

// Only the serialized save owns this optional PSRAM buffer. Never cache across commits.
enum { READ_SLOTS = 8 };
static uint8_t *read_blocks;
static lfs_block_t tags[READ_SLOTS];
static unsigned next_slot;

// Drop the old contents even when a write or erase only partially succeeds.
static void invalidate_block(lfs_block_t block) {
    if (!read_blocks) return;
    for (unsigned i = 0; i < READ_SLOTS; ++i)
        if (tags[i] == block) tags[i] = (lfs_block_t)-1;
}

static void feed_watchdog(void) {
    if (++work % 64 == 0 && esp_task_wdt_status(NULL) == ESP_OK) esp_task_wdt_reset();
}

static int flash_read(const struct lfs_config *c, lfs_block_t block, lfs_off_t off,
                      void *data, lfs_size_t size) {
    feed_watchdog();
    const esp_partition_t *part = c->context;
    if (block >= part->size / BLOCK_BYTES || off > BLOCK_BYTES || size > BLOCK_BYTES - off) return LFS_ERR_IO;
    if (read_blocks) {
        for (unsigned i = 0; i < READ_SLOTS; ++i) {
            if (tags[i] != block) continue;
            memcpy(data, read_blocks + i * BLOCK_BYTES + off, size);
            return 0;
        }
        const unsigned slot = next_slot;
        next_slot = (slot + 1) % READ_SLOTS;
        uint8_t *buffer = read_blocks + slot * BLOCK_BYTES;
        tags[slot] = (lfs_block_t)-1;
        if (esp_partition_read(part, block * BLOCK_BYTES, buffer, BLOCK_BYTES) != ESP_OK) return LFS_ERR_IO;
        tags[slot] = block;
        memcpy(data, buffer + off, size);
        return 0;
    }
    return esp_partition_read(part, block * BLOCK_BYTES + off, data, size) == ESP_OK ? 0 : LFS_ERR_IO;
}

static int flash_write(const struct lfs_config *c, lfs_block_t block, lfs_off_t off,
                       const void *data, lfs_size_t size) {
    feed_watchdog();
    invalidate_block(block);
    return esp_partition_write(c->context, block * BLOCK_BYTES + off, data, size) == ESP_OK ? 0 : LFS_ERR_IO;
}

static int flash_erase(const struct lfs_config *c, lfs_block_t block) {
    feed_watchdog();
    invalidate_block(block);
    return esp_partition_erase_range(c->context, block * BLOCK_BYTES, BLOCK_BYTES) == ESP_OK ? 0 : LFS_ERR_IO;
}

static int flash_sync(const struct lfs_config *c) { (void)c; return 0; }

static struct lfs_config config = {
    .read = flash_read, .prog = flash_write, .erase = flash_erase, .sync = flash_sync,
    .read_size = 16, .prog_size = 16, .block_size = BLOCK_BYTES,
    .block_cycles = 200,
    .cache_size = 256, .lookahead_size = 128,
};

static esp_err_t result(int code) {
    if (code >= 0) return ESP_OK;
    if (code == LFS_ERR_NOENT) return ESP_ERR_NOT_FOUND;
    if (code == LFS_ERR_NOMEM) return ESP_ERR_NO_MEM;
    if (code == LFS_ERR_NOSPC) return ESP_ERR_INVALID_SIZE;
    return ESP_FAIL;
}

static void *allocate(size_t size) {
    return heap_caps_malloc(size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
}

static uint32_t u32(const uint8_t *p) {
    return (uint32_t)p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24;
}

static void put32(uint8_t *p, size_t value) {
    for (unsigned i = 0; i < 4; ++i) p[i] = value >> (8 * i);
}

static bool erased(const esp_partition_t *part) {
    uint8_t bytes[256];
    for (size_t off = 0; off < part->size; off += sizeof(bytes)) {
        if (esp_partition_read(part, off, bytes, sizeof(bytes)) != ESP_OK) return false;
        for (size_t i = 0; i < sizeof(bytes); ++i)
            if (bytes[i] != 0xff) return false;
        feed_watchdog();
    }
    return true;
}

static int compare_file(const char *path, const uint8_t *data, size_t size);
static int install_file(const char *temp, const char *path, const uint8_t *data, size_t size);

static int verify_owner(void) {
    static const uint8_t signature[] = "Button+ Studio design storage v1";
    int code = compare_file("/owner", signature, sizeof(signature));
    if (code != LFS_ERR_NOENT) return code;
    lfs_dir_t dir;
    code = lfs_dir_open(&fs, &dir, "/");
    if (code) return code;
    struct lfs_info info;
    while ((code = lfs_dir_read(&fs, &dir, &info)) > 0) {
        if (strcmp(info.name, ".") && strcmp(info.name, "..") && strcmp(info.name, "owner.tmp")) {
            code = LFS_ERR_CORRUPT;
            break;
        }
    }
    lfs_dir_close(&fs, &dir);
    return code < 0 ? code : install_file("/owner.tmp", "/owner", signature, sizeof(signature));
}

esp_err_t design_store_init(void) {
    if (mounted) return ESP_OK;
    const esp_partition_t *part = NULL;
    const bool expanded = studio_layout_expanded(esp_ota_get_running_partition());
    const unsigned capacity = expanded ? STUDIO_FILES_BYTES : STUDIO_LEGACY_FILES_BYTES;
    const unsigned blocks = capacity / BLOCK_BYTES;
    esp_err_t error = esp_partition_register_external(NULL, expanded ? STUDIO_FILES : STUDIO_LEGACY_FILES, capacity,
        "bp_files", ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_LITTLEFS, &part);
    if (error != ESP_OK) return error;
    config.context = (void *)part;
    config.block_count = 0;
    int code = lfs_mount(&fs, &config);
    if (code == LFS_ERR_CORRUPT && erased(part)) {
        config.block_count = blocks;
        code = lfs_format(&fs, &config);
        if (!code) code = lfs_mount(&fs, &config);
    }
    if (code) {
        esp_partition_deregister_external(part);
        config.context = NULL;
        return result(code);
    }
    code = verify_owner();
    struct lfs_fsinfo volume;
    if (!code) code = lfs_fs_stat(&fs, &volume);
    if (!code && volume.block_count != blocks) {
        code = expanded && volume.block_count == STUDIO_LEGACY_FILES_BYTES / BLOCK_BYTES
            ? lfs_fs_grow(&fs, blocks) : LFS_ERR_CORRUPT;
    }
    if (!code) {
        code = lfs_mkdir(&fs, OBJECTS);
        if (code == LFS_ERR_EXIST) code = 0;
    }
    if (code) {
        lfs_unmount(&fs);
        esp_partition_deregister_external(part);
        config.context = NULL;
        return result(code);
    }
    mounted = true;
    return ESP_OK;
}

bool design_store_ready(void) { return mounted; }

static void object_path(const uint8_t hash[HASH_BYTES], char path[sizeof(OBJECTS) + 2 * HASH_BYTES + 1]) {
    static const char digits[] = "0123456789abcdef";
    memcpy(path, OBJECTS "/", sizeof(OBJECTS));
    char *name = path + sizeof(OBJECTS);
    for (unsigned i = 0; i < HASH_BYTES; ++i) {
        name[2 * i] = digits[hash[i] >> 4];
        name[2 * i + 1] = digits[hash[i] & 15];
    }
    name[2 * HASH_BYTES] = 0;
}

static int read_file(const char *path, uint8_t *data, size_t size) {
    lfs_file_t file;
    int code = lfs_file_open(&fs, &file, path, LFS_O_RDONLY);
    if (code < 0) return code;
    const lfs_ssize_t length = lfs_file_size(&fs, &file);
    const lfs_ssize_t count = length == (lfs_ssize_t)size ? lfs_file_read(&fs, &file, data, size) : LFS_ERR_CORRUPT;
    const int closed = lfs_file_close(&fs, &file);
    return count < 0 ? count : (size_t)count != size ? LFS_ERR_CORRUPT : closed;
}

static int compare_file(const char *path, const uint8_t *data, size_t size) {
    lfs_file_t file;
    int code = lfs_file_open(&fs, &file, path, LFS_O_RDONLY);
    if (code < 0) return code;
    const lfs_ssize_t length_on_disk = lfs_file_size(&fs, &file);
    if (length_on_disk < 0) code = length_on_disk;
    else if ((size_t)length_on_disk != size) code = LFS_ERR_CORRUPT;
    uint8_t chunk[256];
    for (size_t off = 0; off < size && !code; off += sizeof(chunk)) {
        const size_t length = size - off < sizeof(chunk) ? size - off : sizeof(chunk);
        const lfs_ssize_t count = lfs_file_read(&fs, &file, chunk, length);
        if (count < 0) code = count;
        else if ((size_t)count != length || memcmp(chunk, data + off, length)) code = LFS_ERR_CORRUPT;
    }
    const int closed = lfs_file_close(&fs, &file);
    return code ? code : closed;
}

static int install_file(const char *temp, const char *path, const uint8_t *data, size_t size) {
    lfs_file_t file;
    int code = lfs_file_open(&fs, &file, temp, LFS_O_WRONLY | LFS_O_CREAT | LFS_O_TRUNC);
    if (code < 0) return code;
    const lfs_ssize_t count = lfs_file_write(&fs, &file, data, size);
    const int closed = lfs_file_close(&fs, &file);
    if (count < 0) return count;
    if ((size_t)count != size) return LFS_ERR_IO;
    if (closed) return closed;
    code = compare_file(temp, data, size);
    return code ? code : lfs_rename(&fs, temp, path);
}

static int read_index(uint8_t **index, size_t *size) {
    struct lfs_info info;
    int code = lfs_stat(&fs, ACTIVE_INDEX, &info);
    if (code < 0) return code;
    if (info.type != LFS_TYPE_REG || info.size <= HEADER_BYTES + HASH_BYTES ||
        (info.size - HEADER_BYTES - HASH_BYTES) % ENTRY_BYTES != 0 ||
        info.size > HEADER_BYTES + MAX_ENTRIES * ENTRY_BYTES + HASH_BYTES) return LFS_ERR_CORRUPT;
    *index = allocate(info.size);
    if (!*index) return LFS_ERR_NOMEM;
    code = read_file(ACTIVE_INDEX, *index, info.size);
    const size_t payload = info.size - HASH_BYTES;
    uint8_t hash[HASH_BYTES];
    if (code || memcmp(*index, "BPD1", 4) || !u32(*index + 4) ||
        mbedtls_sha256(*index, payload, hash, 0) || memcmp(hash, *index + payload, HASH_BYTES)) {
        free(*index);
        *index = NULL;
        return code ? code : LFS_ERR_CORRUPT;
    }
    *size = payload;
    return 0;
}

esp_err_t design_store_load(uint8_t **blob, size_t *size) {
    *blob = NULL;
    *size = 0;
    if (!mounted) return ESP_ERR_INVALID_STATE;
    uint8_t *index = NULL;
    size_t index_size;
    int code = read_index(&index, &index_size);
    if (code) return result(code);
    const uint32_t wire_size = u32(index + 8);
    uint8_t *data = NULL;
    if (wire_size < 2 || wire_size > DESIGN_MAX_BYTES) code = LFS_ERR_CORRUPT;
    else if (!(data = allocate(wire_size + 4))) code = LFS_ERR_NOMEM;
    if (!code) {
        memcpy(data, index + 4, 4);
        data[4] = 1;
        size_t output = 5;
        for (size_t pos = HEADER_BYTES; pos < index_size && !code; pos += ENTRY_BYTES) {
            const uint8_t *entry = index + pos;
            const size_t length = u32(entry + 3);
            if (!length || RECORD_HEADER + length > wire_size + 4 - output) {
                code = LFS_ERR_CORRUPT;
                break;
            }
            memcpy(data + output, entry, RECORD_HEADER);
            char path[sizeof(OBJECTS) + 2 * HASH_BYTES + 1];
            uint8_t hash[HASH_BYTES];
            object_path(entry + RECORD_HEADER, path);
            uint8_t *body = data + output + RECORD_HEADER;
            code = read_file(path, body, length);
            if (!code && (mbedtls_sha256(body, length, hash, 0) ||
                          memcmp(hash, entry + RECORD_HEADER, HASH_BYTES))) code = LFS_ERR_CORRUPT;
            output += RECORD_HEADER + length;
        }
        if (!code && output != wire_size + 4) code = LFS_ERR_CORRUPT;
    }
    free(index);
    if (code) free(data);
    else {
        *blob = data;
        *size = wire_size + 4;
    }
    return result(code);
}

static bool referenced(const uint8_t *index, size_t size, const char *name) {
    uint8_t hash[HASH_BYTES];
    for (unsigned i = 0; i < 2 * HASH_BYTES; ++i) {
        const char c = name[i];
        unsigned value;
        if (c >= '0' && c <= '9') value = c - '0';
        else if (c >= 'a' && c <= 'f') value = c - 'a' + 10;
        else return true;
        if (i % 2) hash[i / 2] |= value;
        else hash[i / 2] = value << 4;
    }
    for (size_t pos = HEADER_BYTES; pos < size; pos += ENTRY_BYTES)
        if (!memcmp(index + pos + RECORD_HEADER, hash, HASH_BYTES)) return true;
    return false;
}

static void prune(const uint8_t *index, size_t size) {
    lfs_remove(&fs, TEMP_INDEX);
    lfs_remove(&fs, TEMP_OBJECT);
    lfs_dir_t dir;
    if (lfs_dir_open(&fs, &dir, OBJECTS)) return;
    struct lfs_info info;
    while (lfs_dir_read(&fs, &dir, &info) > 0) {
        if (info.type != LFS_TYPE_REG || strlen(info.name) != 2 * HASH_BYTES ||
            referenced(index, size, info.name)) continue;
        char path[sizeof(OBJECTS) + 2 * HASH_BYTES + 1] = OBJECTS "/";
        memcpy(path + sizeof(OBJECTS), info.name, 2 * HASH_BYTES + 1);
        if (lfs_remove(&fs, path)) break;
    }
    lfs_dir_close(&fs, &dir);
}

static int save_object(const uint8_t *bytes, size_t size, const uint8_t hash[HASH_BYTES]) {
    char path[sizeof(OBJECTS) + 2 * HASH_BYTES + 1];
    object_path(hash, path);
    const int same = compare_file(path, bytes, size);
    if (same != LFS_ERR_NOENT && same != LFS_ERR_CORRUPT) return same;
    return install_file(TEMP_OBJECT, path, bytes, size);
}

esp_err_t design_store_save(const uint8_t *blob, size_t size) {
    if (!mounted) return ESP_ERR_INVALID_STATE;
    if (size < 6 || size > DESIGN_MAX_BYTES + 4 || blob[4] != 1 || !u32(blob)) return ESP_ERR_INVALID_ARG;
    uint8_t *index = allocate(HEADER_BYTES + MAX_ENTRIES * ENTRY_BYTES + HASH_BYTES);
    if (!index) return ESP_ERR_NO_MEM;

    uint8_t *previous = NULL;
    size_t previous_size = 0;
    const int old = read_index(&previous, &previous_size);
    memset(tags, 0xff, sizeof(tags));
    next_slot = 0;
    read_blocks = allocate(READ_SLOTS * BLOCK_BYTES);
    if (!old || old == LFS_ERR_NOENT) prune(previous, previous_size);
    free(previous);

    memcpy(index, "BPD1", 4);
    memcpy(index + 4, blob, 4);
    put32(index + 8, size - 4);
    size_t used = HEADER_BYTES;
    int code = 0;
    for (size_t pos = 5; pos < size;) {
        if (size - pos < RECORD_HEADER || used >= HEADER_BYTES + MAX_ENTRIES * ENTRY_BYTES) {
            code = LFS_ERR_INVAL;
            break;
        }
        const size_t length = u32(blob + pos + 3);
        if (!length || length > size - pos - RECORD_HEADER) {
            code = LFS_ERR_INVAL;
            break;
        }
        const uint8_t *body = blob + pos + RECORD_HEADER;
        memcpy(index + used, blob + pos, RECORD_HEADER);
        uint8_t *hash = index + used + RECORD_HEADER;
        if (mbedtls_sha256(body, length, hash, 0)) code = LFS_ERR_IO;
        else code = save_object(body, length, hash);
        if (code) break;
        used += ENTRY_BYTES;
        pos += RECORD_HEADER + length;
    }
    if (!code) {
        if (mbedtls_sha256(index, used, index + used, 0)) code = LFS_ERR_IO;
        else code = install_file(TEMP_INDEX, ACTIVE_INDEX, index, used + HASH_BYTES);
    }
    if (!code) prune(index, used);
    free(read_blocks);
    read_blocks = NULL;
    free(index);
    return result(code);
}

esp_err_t design_store_clear(void) {
    if (!mounted) return ESP_OK;
    const int code = lfs_remove(&fs, ACTIVE_INDEX);
    if (code && code != LFS_ERR_NOENT) return result(code);
    prune(NULL, 0);
    return ESP_OK;
}
