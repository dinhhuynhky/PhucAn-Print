// This board's id and whether the shop has activated it (activation_code.h).
#pragma once
#include <stdbool.h>

// Once, before the web server starts.
void activation_start(void);
// 12 hex digits, the MAC address: stays the same when the board is erased.
const char *activation_id(void);
// false in a build without ACTIVATION_PUBKEY (.env): nothing can be activated.
bool activation_available(void);
bool activation_active(void);
// Is this firmware (version.json) signed by the shop? True in a build without ACTIVATION_PUBKEY.
bool activation_firmware_ok(const char *profile, const char *version, const char *sha256, const char *code);
// Checks and keeps a code. 0 = active, 1 = wrong code, -1 = could not be kept.
int activation_enter(const char *code);
