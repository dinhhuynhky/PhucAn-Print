#include "activation_code.h"

#include <stdio.h>
#include <string.h>

#include "mbedtls/ecdsa.h"
#include "mbedtls/md.h"

static int hex(char c)
{
    return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1;
}

static int b64(char c)
{
    return c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 :
           c == '-' ? 62 : c == '_' ? 63 : -1;
}

static bool signed_ok(const char *message, const char *code, const char *pubkey_hex, char *clean)
{
    char text[ACTIVATION_CODE_MAX];
    uint8_t key[65], sig[64], hash[32];
    size_t n = 0;
    for (const char *p = code; *p; p++) {
        if (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n')
            continue;
        if (n == sizeof(text) - 1)
            return false;
        text[n++] = *p;
    }
    text[n] = 0;
    // "PA1." and 64 bytes as base64url
    if (n != 4 + 86 || memcmp(text, "PA1.", 4) != 0)
        return false;
    uint32_t bits = 0;
    int have = 0;
    size_t out = 0;
    for (const char *p = text + 4; *p; p++) {
        int v = b64(*p);
        if (v < 0)
            return false;
        bits = bits << 6 | (uint32_t)v;
        have += 6;
        if (have >= 8) {
            have -= 8;
            if (out < sizeof(sig))
                sig[out++] = (uint8_t)(bits >> have);
        }
    }
    if (out != sizeof(sig) || strlen(pubkey_hex) != 2 * sizeof(key))
        return false;
    for (size_t i = 0; i < sizeof(key); i++) {
        int a = hex(pubkey_hex[2 * i]), b = hex(pubkey_hex[2 * i + 1]);
        if (a < 0 || b < 0)
            return false;
        key[i] = (uint8_t)(a << 4 | b);
    }

    if (mbedtls_md(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), (const unsigned char *)message, strlen(message), hash) != 0)
        return false;

    mbedtls_ecp_group grp;
    mbedtls_ecp_point q;
    mbedtls_mpi r, s;
    mbedtls_ecp_group_init(&grp);
    mbedtls_ecp_point_init(&q);
    mbedtls_mpi_init(&r);
    mbedtls_mpi_init(&s);
    bool ok = mbedtls_ecp_group_load(&grp, MBEDTLS_ECP_DP_SECP256R1) == 0 &&
              mbedtls_ecp_point_read_binary(&grp, &q, key, sizeof(key)) == 0 &&
              mbedtls_ecp_check_pubkey(&grp, &q) == 0 &&
              mbedtls_mpi_read_binary(&r, sig, 32) == 0 && mbedtls_mpi_read_binary(&s, sig + 32, 32) == 0 &&
              mbedtls_ecdsa_verify(&grp, hash, sizeof(hash), &q, &r, &s) == 0;
    mbedtls_mpi_free(&s);
    mbedtls_mpi_free(&r);
    mbedtls_ecp_point_free(&q);
    mbedtls_ecp_group_free(&grp);
    if (ok && clean)
        memcpy(clean, text, n + 1);
    return ok;
}

bool activation_code_ok(const char *id, const char *code, const char *pubkey_hex, char *clean)
{
    char message[48];
    if (strlen(id) != ACTIVATION_ID_LEN)
        return false;
    snprintf(message, sizeof(message), "PhucAn-Print:1:brand:%s", id);
    return signed_ok(message, code, pubkey_hex, clean);
}

bool firmware_code_ok(const char *profile, const char *version, const char *sha256_hex, const char *code, const char *pubkey_hex)
{
    char message[160];
    int n = snprintf(message, sizeof(message), "PhucAn-Print:1:firmware:%s:%s:%s", profile, version, sha256_hex);
    return n > 0 && (size_t)n < sizeof(message) && signed_ok(message, code, pubkey_hex, NULL);
}
