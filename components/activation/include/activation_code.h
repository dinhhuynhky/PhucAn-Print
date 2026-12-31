// The activation code of one board: an ECDSA P-256 signature over the board's
// id, made in the shop's browser (manage/static/sign.js) with a key the firmware does
// not have. Portable C, also compiled on the host (host/activation_host.c).
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define ACTIVATION_CODE_MAX 128     // with its end; a code has 90 characters
#define ACTIVATION_ID_LEN 12        // the MAC address, upper case hex

// id: 12 hex digits. code: as pasted, spaces and line breaks are skipped.
// pubkey_hex: 04 X Y, 130 digits; "" = no code is accepted.
// clean (ACTIVATION_CODE_MAX bytes, may be NULL) gets the code without spaces.
bool activation_code_ok(const char *id, const char *code, const char *pubkey_hex, char *clean);

// The same kind of signature over one edition's firmware.bin, made when the shop publishes it.
// sha256_hex: 64 lower case digits.
bool firmware_code_ok(const char *profile, const char *version, const char *sha256_hex, const char *code, const char *pubkey_hex);
