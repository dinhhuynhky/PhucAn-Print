// The customer's own identity on the test page, for an activated board: name,
// address, phone, logo, and the page itself as the web UI drew it.
#pragma once
#include "airprint.h"
#include <stdbool.h>
#include <stdint.h>

void shop_brand_start(void);
// The page to print instead of the built-in one (test_sheet.h), NULL if none.
const uint8_t *shop_brand_sheet(void);
// /api/brand...
bool shop_brand_http(airprint_http_t *h, const char *method, const char *path);
