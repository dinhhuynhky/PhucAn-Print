// Apart from test_sheet.c: also in the editions whose button prints another page.
#include "test_sheet.h"

// Reads like next_row, which trusts what it is given.
bool test_sheet_check(const uint8_t *p, size_t len)
{
    const uint8_t *end = p + len;
    int y = 0;
    while (y < TEST_SHEET_H) {
        // a number takes two bytes at most, the grey after it one more
        if (end - p < 2)
            return false;
        int n = test_sheet_number(&p);
        if (!n || n > TEST_SHEET_H - y)
            return false;
        y += n;
        for (int x = 0; x < TEST_SHEET_W; x += n >> 1) {
            if (end - p < 1 || (*p >= 128 && end - p < 2))
                return false;
            n = test_sheet_number(&p);
            if (n < 2 || n >> 1 > TEST_SHEET_W - x || (n & 1 && p++ == end))
                return false;
        }
    }
    return p == end;
}
