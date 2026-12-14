#pragma once
#include <stddef.h>
#include <stdint.h>
#ifdef __APPLE__
#include <CommonCrypto/CommonDigest.h>
#else
#include <openssl/sha.h>
#endif

static inline int mbedtls_sha256(const uint8_t *data, size_t size, uint8_t *output, int sha224) {
    if (sha224) return -1;
#ifdef __APPLE__
    return CC_SHA256(data, (CC_LONG)size, output) ? 0 : -1;
#else
    return SHA256(data, size, output) ? 0 : -1;
#endif
}
