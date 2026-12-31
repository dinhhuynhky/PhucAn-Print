// The full A4 test page of the mono printers: what the board's button prints,
// the same design as the web UI's (web/src/lib/test-sheet.ts). Portable C.
#pragma once

#include "printer_driver.h"

#define TEST_SHEET_W 2480       // A4 at 300 dpi
#define TEST_SHEET_H 3507
#define TEST_SHEET_FIELDS 8

// printer_driver_t.test_page of a mono driver: goes through its own job_begin,
// page_begin, page_line..., so any driver whose first paper is A4 can use it.
int test_sheet_print(const printer_driver_t *d, const printer_io_t *io, int dpi, const printer_test_info_t *info);

// Whether a page packed as in tools/gen_test_sheet.mjs is whole: only then may it
// be printer_test_info_t.sheet.
bool test_sheet_check(const uint8_t *rows, size_t len);

// A count or a length there: one byte, or two with the top bit of the first set.
static inline int test_sheet_number(const uint8_t **p)
{
    int n = *(*p)++;
    return n < 128 ? n : (n & 127) << 8 | *(*p)++;
}

// --- test_sheet_data.c, written by tools/gen_test_sheet.mjs
typedef struct {
    size_t offset;              // the value's const char * in printer_test_info_t
    int x, y, w;                // top left corner and room, dots at 300 dpi
} test_sheet_field_t;
typedef struct {
    uint16_t code, w;           // Unicode, width in dots
    uint32_t bits;              // first row in test_sheet_glyph_bits
} test_sheet_glyph_t;
extern const test_sheet_field_t test_sheet_fields[TEST_SHEET_FIELDS];
extern const int test_sheet_glyph_height, test_sheet_nglyphs;
extern const test_sheet_glyph_t test_sheet_glyphs[];    // ascending codes
extern const uint8_t test_sheet_glyph_bits[];
extern const uint8_t test_sheet_rows[];
extern const size_t test_sheet_rows_len;
