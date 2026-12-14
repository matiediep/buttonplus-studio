#include "pairing_spake.h"

#include <stdbool.h>
#include <stdio.h>
#include <string.h>

#include "esp_random.h"
#include "mbedtls/constant_time.h"
#include "mbedtls/ecp.h"
#include "mbedtls/hkdf.h"
#include "mbedtls/platform_util.h"
#include "mbedtls/sha256.h"

static mbedtls_ecp_group group;
static mbedtls_mpi secret, password;
static uint8_t offer[SPAKE_POINT_BYTES];
static bool active;

// RFC 9382, section 6, with P-256 points encoded in uncompressed SEC1 form.
static const uint8_t mask_m[] =
    "\x04\x88\x6e\x2f\x97\xac\xe4\x6e\x55\xba\x9d\xd7\x24\x25\x79\xf2\x99\x3b\x64\xe1\x6e\xf3\xdc\xab\x95\xaf\xd4\x97\x33\x3d\x8f\xa1\x2f"
    "\x5f\xf3\x55\x16\x3e\x43\xce\x22\x4e\x0b\x0e\x65\xff\x02\xac\x8e\x5c\x7b\xe0\x94\x19\xc7\x85\xe0\xca\x54\x7d\x55\xa1\x2e\x2d\x20";
static const uint8_t mask_n[] =
    "\x04\xd8\xbb\xd6\xc6\x39\xc6\x29\x37\xb0\x4d\x99\x7f\x38\xc3\x77\x07\x19\xc6\x29\xd7\x01\x4d\x49\xa2\x4b\x4f\x98\xba\xa1\x29\x2b\x49"
    "\x07\xd6\x0a\xa6\xbf\xad\xe4\x50\x08\xa6\x36\x33\x7f\x51\x68\xc6\x4d\x9b\xd3\x60\x34\x80\x8c\xd5\x64\x49\x0b\x1e\x65\x6e\xdb\xe7";

static int random_bytes(void *context, unsigned char *data, size_t size) {
    (void)context;
    esp_fill_random(data, size);
    return 0;
}

static int multiply(mbedtls_ecp_point *out, const mbedtls_mpi *scalar, const mbedtls_ecp_point *point) {
    return mbedtls_ecp_mul(&group, out, scalar, point, random_bytes, NULL);
}

static int add(mbedtls_ecp_point *out, const mbedtls_ecp_point *left, const mbedtls_ecp_point *right) {
    mbedtls_mpi one;
    mbedtls_mpi_init(&one);
    int result = mbedtls_mpi_lset(&one, 1);
    if (!result) result = mbedtls_ecp_muladd(&group, out, &one, left, &one, right);
    mbedtls_mpi_free(&one);
    return result;
}

static int encode(const mbedtls_ecp_point *point, uint8_t output[SPAKE_POINT_BYTES]) {
    size_t size = 0;
    int result = mbedtls_ecp_point_write_binary(&group, point, MBEDTLS_ECP_PF_UNCOMPRESSED,
        &size, output, SPAKE_POINT_BYTES);
    return result ? result : size == SPAKE_POINT_BYTES ? 0 : -1;
}

void pairing_spake_reset(void) {
    if (!active) return;
    mbedtls_ecp_group_free(&group);
    mbedtls_mpi_free(&secret);
    mbedtls_mpi_free(&password);
    active = false;
}

int pairing_spake_offer(const char *identity, const char *code, uint8_t panel[SPAKE_POINT_BYTES]) {
    pairing_spake_reset();
    mbedtls_ecp_group_init(&group);
    mbedtls_mpi_init(&secret);
    mbedtls_mpi_init(&password);
    active = true;
    mbedtls_ecp_point ephemeral, mask, masked, public;
    mbedtls_ecp_point_init(&ephemeral);
    mbedtls_ecp_point_init(&mask);
    mbedtls_ecp_point_init(&masked);
    mbedtls_ecp_point_init(&public);

    char source[80];
    uint8_t digest[32];
    snprintf(source, sizeof(source), "%s/%s", identity, code);
    int result = mbedtls_sha256((const uint8_t *)source, strlen(source), digest, 0);
    if (!result) result = mbedtls_ecp_group_load(&group, MBEDTLS_ECP_DP_SECP256R1);
    if (!result) result = mbedtls_mpi_read_binary(&password, digest, sizeof(digest));
    if (!result) result = mbedtls_mpi_mod_mpi(&password, &password, &group.N);
    if (!result && mbedtls_mpi_cmp_int(&password, 0) == 0) result = mbedtls_mpi_lset(&password, 1);
    if (!result) result = mbedtls_ecp_gen_privkey(&group, &secret, random_bytes, NULL);
    if (!result) result = mbedtls_ecp_point_read_binary(&group, &mask, mask_n, sizeof(mask_n) - 1);
    if (!result) result = multiply(&ephemeral, &secret, &group.G);
    if (!result) result = multiply(&masked, &password, &mask);
    if (!result) result = add(&public, &ephemeral, &masked);
    if (!result) result = encode(&public, offer);
    if (!result) memcpy(panel, offer, sizeof(offer));

    mbedtls_platform_zeroize(source, sizeof(source));
    mbedtls_platform_zeroize(digest, sizeof(digest));
    mbedtls_ecp_point_free(&public);
    mbedtls_ecp_point_free(&masked);
    mbedtls_ecp_point_free(&mask);
    mbedtls_ecp_point_free(&ephemeral);
    if (result) pairing_spake_reset();
    return result;
}

static int append(mbedtls_sha256_context *hash, const void *field, uint8_t size) {
    const uint8_t length[8] = {size};
    int result = mbedtls_sha256_update(hash, length, sizeof(length));
    return result ? result : mbedtls_sha256_update(hash, field, size);
}

static int derive(const char *identity, const uint8_t *client, const mbedtls_ecp_point *shared,
    uint8_t keys[32]) {
    uint8_t point[SPAKE_POINT_BYTES], scalar[32];
    mbedtls_sha256_context hash;
    mbedtls_sha256_init(&hash);
    int result = encode(shared, point);
    if (!result) result = mbedtls_mpi_write_binary(&password, scalar, sizeof(scalar));
    if (!result) result = mbedtls_sha256_starts(&hash, 0);
    if (!result) result = append(&hash, "studio", 6);
    if (!result) result = append(&hash, identity, strlen(identity));
    if (!result) result = append(&hash, client, SPAKE_POINT_BYTES);
    if (!result) result = append(&hash, offer, SPAKE_POINT_BYTES);
    if (!result) result = append(&hash, point, sizeof(point));
    if (!result) result = append(&hash, scalar, sizeof(scalar));
    if (!result) result = mbedtls_sha256_finish(&hash, keys);
    mbedtls_sha256_free(&hash);
    mbedtls_platform_zeroize(point, sizeof(point));
    mbedtls_platform_zeroize(scalar, sizeof(scalar));
    return result;
}

int pairing_spake_finish(const char *identity, const uint8_t client[SPAKE_POINT_BYTES],
    const uint8_t client_mac[SPAKE_MAC_BYTES], uint8_t encryption[SPAKE_KEY_BYTES],
    uint8_t panel_mac[SPAKE_MAC_BYTES]) {
    if (!active || client[0] != 4) return -1;
    mbedtls_ecp_point peer, mask, masked, unmasked, shared;
    mbedtls_mpi inverse;
    mbedtls_ecp_point_init(&peer);
    mbedtls_ecp_point_init(&mask);
    mbedtls_ecp_point_init(&masked);
    mbedtls_ecp_point_init(&unmasked);
    mbedtls_ecp_point_init(&shared);
    mbedtls_mpi_init(&inverse);

    uint8_t keys[32], confirmation[32], expected[SPAKE_MAC_BYTES];
    const mbedtls_md_info_t *sha256 = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
    int result = mbedtls_ecp_point_read_binary(&group, &peer, client, SPAKE_POINT_BYTES);
    if (!result) result = mbedtls_ecp_check_pubkey(&group, &peer);
    if (!result) result = mbedtls_ecp_point_read_binary(&group, &mask, mask_m, sizeof(mask_m) - 1);
    if (!result) result = mbedtls_mpi_sub_mpi(&inverse, &group.N, &password);
    if (!result) result = multiply(&masked, &inverse, &mask);
    if (!result) result = add(&unmasked, &peer, &masked);
    if (!result) result = multiply(&shared, &secret, &unmasked);
    if (!result) result = derive(identity, client, &shared, keys);
    static const char info[] = "ConfirmationKeys";
    if (!result) result = mbedtls_hkdf(sha256, NULL, 0, keys + SPAKE_KEY_BYTES, SPAKE_KEY_BYTES,
        (const uint8_t *)info, sizeof(info) - 1, confirmation, sizeof(confirmation));
    if (!result) result = mbedtls_md_hmac(sha256, confirmation, SPAKE_KEY_BYTES, offer, sizeof(offer), expected);
    if (!result && mbedtls_ct_memcmp(expected, client_mac, sizeof(expected)) != 0) result = -1;
    if (!result) result = mbedtls_md_hmac(sha256, confirmation + SPAKE_KEY_BYTES, SPAKE_KEY_BYTES,
        client, SPAKE_POINT_BYTES, panel_mac);
    if (!result) memcpy(encryption, keys, SPAKE_KEY_BYTES);

    mbedtls_platform_zeroize(expected, sizeof(expected));
    mbedtls_platform_zeroize(confirmation, sizeof(confirmation));
    mbedtls_platform_zeroize(keys, sizeof(keys));
    mbedtls_mpi_free(&inverse);
    mbedtls_ecp_point_free(&shared);
    mbedtls_ecp_point_free(&unmasked);
    mbedtls_ecp_point_free(&masked);
    mbedtls_ecp_point_free(&mask);
    mbedtls_ecp_point_free(&peer);
    return result;
}
