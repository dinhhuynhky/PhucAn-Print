#include "test_sheet.h"

#include <stdlib.h>
#include <string.h>

#define MAX_CHARS 64

typedef struct {
    const uint8_t *next;        // the packed page
    int repeat;                 // rows left that equal the last one
    uint8_t row[TEST_SHEET_W];
    uint8_t dots[TEST_SHEET_W * 2]; // what the driver gets: only 0 and 255
    bool grey;                      // the row has greys, dithered anew on every line
    const test_sheet_glyph_t *text[TEST_SHEET_FIELDS][MAX_CHARS];
    int len[TEST_SHEET_FIELDS];
} sheet_t;

static const test_sheet_glyph_t *glyph(unsigned code)
{
    int lo = 0, hi = test_sheet_nglyphs - 1;
    while (lo <= hi) {
        int mid = (lo + hi) / 2;
        if (test_sheet_glyphs[mid].code == code)
            return &test_sheet_glyphs[mid];
        if (test_sheet_glyphs[mid].code < code)
            lo = mid + 1;
        else
            hi = mid - 1;
    }
    return NULL;
}

// One UTF-8 character; a broken sequence gives '?' and skips a byte.
static unsigned next_char(const char **s)
{
    const unsigned char *p = (const unsigned char *)*s;
    int more = p[0] < 0x80 ? 0 : (p[0] & 0xE0) == 0xC0 ? 1 : (p[0] & 0xF0) == 0xE0 ? 2 : (p[0] & 0xF8) == 0xF0 ? 3 : -1;
    unsigned c = more <= 0 ? p[0] : p[0] & (0x3F >> more);
    for (int i = 1; i <= more; i++) {
        if ((p[i] & 0xC0) != 0x80) {
            more = -1;
            break;
        }
        c = c << 6 | (p[i] & 0x3F);
    }
    *s += more < 0 ? 1 : more + 1;
    return more < 0 ? '?' : c;
}

// Vietnamese typed on a Mac or iPhone can arrive decomposed (a + combining
// marks). Those marks have no glyph of their own and are left out.
static void layout(sheet_t *s, int f, const char *text)
{
    const test_sheet_glyph_t *dots = glyph(0x2026);
    int n = 0, w = 0, fits = 0, room = test_sheet_fields[f].w;
    bool cut = false;
    while (text && *text) {
        unsigned c = next_char(&text);
        if (c >= 0x300 && c < 0x370)
            continue;
        const test_sheet_glyph_t *g = glyph(c);
        if (!g)
            g = glyph('?');
        if (w + g->w > room || n == MAX_CHARS - 1) {
            cut = true;
            break;
        }
        s->text[f][n++] = g;
        w += g->w;
        if (w + dots->w <= room)
            fits = n;
    }
    if (cut) {
        n = fits;
        s->text[f][n++] = dots;
    }
    s->len[f] = n;
}

static int number(const uint8_t **p)
{
    int n = *(*p)++;
    return n < 128 ? n : (n & 127) << 8 | *(*p)++;
}

// The next 300 dpi row into s->row; false if it is the same as the one before.
static bool next_row(sheet_t *s, int y)
{
    bool fresh = s->repeat == 0;
    if (fresh) {
        s->repeat = number(&s->next);
        s->grey = false;
        uint8_t plain = 255;
        for (int x = 0; x < TEST_SHEET_W;) {
            int n = number(&s->next);
            uint8_t v = n & 1 ? *s->next++ : plain;
            n >>= 1;
            memset(s->row + x, v, (size_t)n);
            x += n;
            s->grey |= v != 0 && v != 255;
            plain = v == 255 ? 0 : 255;
        }
    }
    s->repeat--;
    for (int f = 0; f < TEST_SHEET_FIELDS; f++) {
        const test_sheet_field_t *at = &test_sheet_fields[f];
        int gy = y - at->y;
        if (gy < 0 || gy > test_sheet_glyph_height)
            continue;
        fresh = true;
        // the letters' area is blank on the page, whose rows repeat there
        memset(s->row + at->x, 255, (size_t)at->w);
        if (gy == test_sheet_glyph_height)
            continue;
        int x = at->x;
        for (int i = 0; i < s->len[f]; i++) {
            const test_sheet_glyph_t *g = s->text[f][i];
            const uint8_t *bits = test_sheet_glyph_bits + g->bits + gy * ((g->w + 7) / 8);
            for (int k = 0; k < g->w; k++)
                if (bits[k / 8] & (0x80 >> (k % 8)))
                    s->row[x + k] = 0;
            x += g->w;
        }
    }
    return fresh || s->grey;
}

// 8 x 8 ordered dither, the same as in web/src/lib/test-sheet.ts. Done here
// because the drivers' own dither at 300 dpi drops light greys.
static void to_dots(sheet_t *s, int y, int scale)
{
    uint8_t threshold[8];
    for (int x = 0; x < 8; x++) {
        int v = 0;
        for (int b = 0; b < 3; b++)
            v = v << 2 | (((x ^ y) >> b) & 1) << 1 | ((y >> b) & 1);
        threshold[x] = (uint8_t)(v * 4 + 2);
    }
    for (int x = 0; x < TEST_SHEET_W; x++) {
        uint8_t v = s->row[x] < threshold[x & 7] ? 0 : 255;
        if (scale == 2)
            s->dots[2 * x] = s->dots[2 * x + 1] = v;
        else
            s->dots[x] = v;
    }
}

int test_sheet_print(const printer_driver_t *d, const printer_io_t *io, int dpi, const printer_test_info_t *info)
{
    int scale = dpi / 300;
    if (dpi % 300 || scale < 1 || scale > 2)
        return -1;
    sheet_t *s = calloc(1, sizeof(*s));
    if (!s)
        return -1;
    s->next = test_sheet_rows;
    for (int f = 0; f < TEST_SHEET_FIELDS; f++)
        layout(s, f, *(const char *const *)((const char *)info + test_sheet_fields[f].offset));

    void *job = d->job_begin(d, io, dpi, 0);
    if (!job) {
        free(s);
        return -1;
    }
    int w = d->papers[0].width * dpi / 2540, h = d->papers[0].height * dpi / 2540;
    int rc = w > TEST_SHEET_W * scale ? -1 : d->page_begin(job, w, h, 1);
    for (int y = 0; !rc && y < h; y++) {
        bool fresh = false;
        if (y % scale == 0 && y / scale < TEST_SHEET_H) {
            fresh = next_row(s, y / scale);
            if (fresh)
                to_dots(s, y / scale, scale);
        }
        rc = d->page_line_repeat ? d->page_line_repeat(job, y, s->dots, !fresh) : d->page_line(job, y, s->dots);
        if (io->progress && y % 64 == 0)
            io->progress(io->ctx, y, h);
    }
    free(s);
    if (!rc)
        rc = d->page_end(job);
    int end = d->job_end(job);
    return rc ? rc : end;
}
