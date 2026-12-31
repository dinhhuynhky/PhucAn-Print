// The mono printers' test page (components/printers/test_sheet.c).
//   test_sheet_host                       checks
//   test_sheet_host <300|600> out.pgm     the page as a picture, sample values
//   test_sheet_host blank out.pgm         the page without values, 300 dpi
#include "test_sheet.h"

#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint8_t *page, *last;
static int W, H, rows, repeats, fail_at = -1, ended;
static const printer_paper_t a4 = {"A4", "iso_a4_210x297mm", 21000, 29700};

static void *begin(const printer_driver_t *d, const printer_io_t *io, int dpi, int paper) { rows = repeats = ended = 0; return &rows; }
static int page_begin(void *j, int w, int h, int bpp)
{
    assert(bpp == 1);
    W = w; H = h;
    page = realloc(page, (size_t)w * h);
    return 0;
}
static int line(void *j, int y, const uint8_t *px, bool repeat)
{
    assert(y == rows && px);
    if (y == fail_at)
        return -1;
    last = page + (size_t)y * W;
    memcpy(last, px, W);
    for (int x = 0; x < W; x++)
        assert(px[x] == 0 || px[x] == 255);
    if (repeat) {
        assert(y && !memcmp(last, last - W, W));    // a driver may reuse its converted row
        repeats++;
    }
    rows++;
    return 0;
}
static int plain_line(void *j, int y, const uint8_t *px) { return line(j, y, px, false); }
static int page_end(void *j) { assert(rows == H); return 0; }
static int end(void *j) { ended++; return 0; }
static const printer_driver_t fake = {
    .id = "fake", .papers = &a4, .npapers = 1, .job_begin = begin, .page_begin = page_begin, .page_line = plain_line,
    .page_line_repeat = line, .page_end = page_end, .job_end = end, .test_page = test_sheet_print,
};

static void save(const char *path)
{
    FILE *f = fopen(path, "wb");
    assert(f);
    fprintf(f, "P5\n%d %d\n255\n", W, H);
    fwrite(page, 1, (size_t)W * H, f);
    fclose(f);
}

int main(int argc, char **argv)
{
    const printer_io_t io = {0};
    const printer_test_info_t none = {0}, sample = {
        .name = "Phuc An Printer", .model = "Canon LBP2900 (CAPT)", .serial = "0000A1B2C3D4", .pages = "1.284 (mạch đếm)",
        .date = "09:41 31/12/2026", .paper = "A4, 300 dpi", .address = "192.168.1.45", .firmware = "3.0.0-RC4",
    };
    if (argc == 3) {
        bool blank = !strcmp(argv[1], "blank");
        assert(test_sheet_print(&fake, &io, blank ? 300 : atoi(argv[1]), blank ? &none : &sample) == 0);
        save(argv[2]);
        return 0;
    }
    // both resolutions are the same page, and a driver without page_line_repeat gets it too
    assert(test_sheet_print(&fake, &io, 300, &sample) == 0 && W == 2480 && H == 3507 && ended == 1);
    int same = repeats;
    uint8_t *small = page;
    page = NULL;
    assert(test_sheet_print(&fake, &io, 600, &sample) == 0 && W == 4960 && H == 7015);
    for (int y = 0; y < H && y / 2 < 3507; y++)
        for (int x = 0; x < W; x++)
            assert(page[(size_t)y * W + x] == small[(size_t)(y / 2) * 2480 + x / 2]);
    printer_driver_t simple = fake;
    simple.page_line_repeat = NULL;
    assert(test_sheet_print(&simple, &io, 300, &sample) == 0 && !memcmp(page, small, 2480u * 3507));
    // the density steps come out as dark as their labels say
    for (int i = 0; i <= 10; i++) {
        int x0 = (int)((19 + (i + 0.5) * 181 / 11) * 300 / 25.4) - 64, y0 = 830, ink = 0;
        for (int y = 0; y < 64; y++)
            for (int x = 0; x < 128; x++)
                ink += small[(size_t)(y0 + y) * 2480 + x0 + x] == 0;
        assert(abs(ink * 100 / (64 * 128) - i * 10) <= 2);
    }
    // values that do not fit, odd characters and broken UTF-8 stay in their own room
    char wide[200];
    memset(wide, 'W', sizeof(wide) - 1);
    wide[sizeof(wide) - 1] = 0;
    const char *odd[] = {wide, "Máy in quầy thu ngân lầu 1 cửa hàng Phúc An Long Xuyên An Giang", "\xE1\xBA", "\xFF\xFE\x80", "in \xF0\x9F\x96\xA8 a\xCC\x81", "日本語"};
    for (size_t k = 0; k < sizeof(odd) / sizeof(odd[0]); k++) {
        const printer_test_info_t i = {.name = odd[k], .model = odd[k], .serial = odd[k], .pages = odd[k], .date = odd[k], .paper = odd[k], .address = odd[k], .firmware = odd[k]};
        assert(test_sheet_print(&fake, &io, 300, &i) == 0);
        for (int y = 0; y < H; y++)
            for (int x = 0; x < W; x++) {
                bool inside = false;
                for (int f = 0; f < TEST_SHEET_FIELDS; f++) {
                    const test_sheet_field_t *a = &test_sheet_fields[f];
                    inside |= x >= a->x && x < a->x + a->w && y >= a->y && y < a->y + test_sheet_glyph_height;
                }
                assert(inside || page[(size_t)y * W + x] == small[(size_t)y * W + x]);
            }
    }
    // a page of the web UI's own: only a whole one is taken (shop_brand.c)
    size_t len = test_sheet_rows_len;
    uint8_t *own = malloc(len + 1);     // exact size below: the sanitizer sees a read past it
    memcpy(own, test_sheet_rows, len);
    assert(test_sheet_check(own, len) && !test_sheet_check(own, len + 1) && !test_sheet_check(own, 0));
    for (size_t cut = 1; cut < len; cut += 997) {
        uint8_t *part = malloc(cut);
        memcpy(part, own, cut);
        assert(!test_sheet_check(part, cut));
        free(part);
    }
    srand(1);
    for (int k = 0; k < 300; k++) {     // damaged pages: refused, or safe to print
        uint8_t *bad = malloc(len);
        memcpy(bad, own, len);
        for (int i = 0; i < 3; i++)
            bad[(size_t)rand() % (k % 2 ? 400 : len)] = (uint8_t)rand();
        if (test_sheet_check(bad, len)) {
            const printer_test_info_t i = {.name = "x", .sheet = bad};
            assert(test_sheet_print(&fake, &io, 300, &i) == 0);
        }
        free(bad);
    }
    free(own);
    // a printer that goes away still has its job ended, once
    fail_at = 1000;
    assert(test_sheet_print(&fake, &io, 300, &sample) != 0 && ended == 1);
    assert(test_sheet_print(&fake, &io, 203, &sample) != 0);
    free(small);
    free(page);
    printf("Test page: 300 and 600 dpi, %d repeated rows, long and broken values, failing printer passed\n", same);
    return 0;
}
