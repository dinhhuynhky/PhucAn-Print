// Epson ESC/P-R driver: printer matching, and pages printed into a small
// decoder that rebuilds the sheet and checks every command on the way.
//   test_epson_escpr                        the self test
//   test_epson_escpr stream RASTER PAPER DPI BPP PAGES > out.prn
//     prints a raw full-page raster (paper corner at 0,0). At 360 dpi the bytes
//     equal those of Epson's own filter (epson-inkjet-printer-escpr) given the
//     printable part of it; see the "setn" note in epson_escpr.c for several pages.
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "printer_driver.h"

static uint8_t *out;
static size_t len, cap, limit = SIZE_MAX;
static int sink(void *ctx, const uint8_t *p, size_t n)
{
    (void)ctx;
    if (len + n > limit)
        return -1;
    if (len + n > cap)
        out = realloc(out, cap = (len + n) * 2);
    assert(out);
    memcpy(out + len, p, n);
    len += n;
    return 0;
}

static unsigned be(const uint8_t *p, int n)
{
    unsigned v = 0;
    while (n--)
        v = v << 8 | *p++;
    return v;
}

// The sheet of each page as the printer would see it
typedef struct {
    int jobs, pages, w, h, mono, rows;
    uint8_t *page[4];
} sheet_t;

static size_t expect(size_t at, const char *s, size_t n)
{
    assert(at + n <= len && !memcmp(out + at, s, n));
    return at + n;
}
#define EXPECT(s) at = expect(at, s, sizeof(s) - 1)

static sheet_t decode(void)
{
    sheet_t s = {0};
    size_t at = 0;
    while (at < len) {
        EXPECT("\0\0\0\033\001@EJL 1284.4\n@EJL     \n\033@\033(R\010\0\0REMOTE1TI\010\0\0");
        at += 7;
        EXPECT("JS\004\0\0\0\0\0JH\016\0\0\0\0\0\0\0" "ESCPRLibHD\003\0\0\003\004PP\003\0\0\001\377\033\0\0\0\033(R\006\0\0ESCPR");
        EXPECT("\033q\011\0\0\0setq\0\001");
        s.mono = out[at];
        at++;
        EXPECT("\0\0\0\0\0\0\033j\026\0\0\0setj");
        int left = (int)be(out + at + 10, 2), top = (int)be(out + at + 8, 2);
        int pw = (int)be(out + at, 4), ph = (int)be(out + at + 4, 4);
        s.w = (int)be(out + at + 12, 4), s.h = (int)be(out + at + 16, 4);
        assert(s.w + 2 * left == pw && s.h + 2 * top == ph && !out[at + 20] && !out[at + 21]);
        at += 22;
        while (out[at + 1] == 'p') {
            EXPECT("\033p\0\0\0\0sttp\033p\001\0\0\0setn\0");
            size_t n = (size_t)s.w * s.h * 3;
            uint8_t *pg = s.page[s.pages++] = malloc(n);
            assert(pg);
            memset(pg, 255, n);
            int last = -1;
            while (out[at + 1] == 'd') {
                const uint8_t *p = out + at;
                size_t param = p[2] | p[3] << 8 | p[4] << 16;
                int y = (int)be(p + 12, 2), size = (int)be(p + 15, 2);
                assert(p[0] == 27 && !p[5] && !memcmp(p + 6, "dsnd", 4) && !be(p + 10, 2));
                assert(param == (size_t)size + 7 && y > last && y < s.h && size <= s.w * 3);
                last = y;
                s.rows++;
                uint8_t *row = pg + (size_t)y * s.w * 3;
                p += 17;
                if (!out[at + 14]) {
                    assert(size == s.w * 3);
                    memcpy(row, p, size);
                } else {
                    int x = 0;
                    for (int i = 0; i < size;) {
                        int c = p[i++], copies = c > 127 ? 257 - c : c + 1;
                        assert(x + copies <= s.w && copies <= 129);
                        for (int k = 0; k < copies; k++, x++) {
                            memcpy(row + x * 3, p + i, 3);
                            i += c <= 127 ? 3 : 0;
                        }
                        i += c > 127 ? 3 : 0;
                    }
                    assert(x == s.w);
                }
                at += 10 + param;
            }
            EXPECT("\033p\001\0\0\0endp\0");
        }
        EXPECT("\033j\0\0\0\0endj\033@\033(R\010\0\0REMOTE1JE\001\0\0\033\0\0\0");
        s.jobs++;
    }
    return s;
}

static void drop(sheet_t *s)
{
    for (int i = 0; i < s->pages; i++)
        free(s->page[i]);
    len = 0;
}

static const char *match(const char *id)
{
    const printer_driver_t *d = printer_driver_match(0x04b8, 0, id);
    return d ? d->id : "none";
}

static void matching(void)
{
#define IS(ID, DRIVER) assert(!strcmp(match(ID), DRIVER))
    // a real L3250: its USB ids, or its Device ID alone
    assert(!strcmp(printer_driver_match(0x04b8, 0x118a, "")->id, "epson-l3250"));
    IS("MFG:EPSON;CMD:ESCPL2,BDC,D4,D4PX,ESCPR1,END4,GENEP;MDL:L3250 Series;CLS:PRINTER;DES:EPSON L3250 Series;"
       "CID:EpsonRGB;FID:FXN,DPN,WFA,ETN,AFN,DAN,WRA;RID:50;DDS:022500;ELG:1163;", "epson-l3250");
    IS("MFG:EPSON;CMD:ESCPL2,BDC,D4,D4PX,ESCPR1,END4,GENEP,PWGRaster;MDL:L3250 Series;CLS:PRINTER;", "epson-l3250");
    IS("MFG:EPSON;CMD:ESCPL2,BDC,D4,D4PX,ESCPR7,END4,GENEP;MDL:L3250 Series;", "epson-l3250");
    IS("MFG:EPSON;MDL:L3250 Series;", "epson-l3250");
    IS("MFG:EPSON;CMD:ESCPL2,BDC,D4,D4PX,ESCPR1;MDL:L3150 Series;", "epson-escpr");
    IS("MFG:EPSON;CMD:ESCPL2, ESCPR ;MDL:L805 Series;", "epson-escpr");
    IS("MFG:EPSON;CMD:ESCPL2,ESCPR7;MDL:WF-9999 Series;", "none");
    IS("MFG:EPSON;CMD:ESCPL2,ESCPR7,PWGRaster;MDL:WF-9999 Series;", "generic-pwg");
    IS("MFG:EPSON;MDL:L3210 Series;CMD:ESCPL2,ESCPR1;", "epson-l3210");
    IS("MFG:EPSON;MDL:LQ-310;CMD:ESCPL2;", "epson-escp24");
    IS("MFG:EPSON;MDL:LQ-350;CMD:ESCP2;", "epson-escp24");
    IS("MFG:EPSON;MDL:LQ-590;", "epson-escp24");
}

static int value(int x, int y, int c)
{
    if (y % 7 == 0 || (y > 900 && y < 1000))
        return 255;
    if (x < 700)
        return (x / 9 + y / 11) % 3 ? 255 : c * 60;
    return x < 1100 ? (x * 7919 + y * 31 + c * 97) & 255 : x < 1300 ? x / 5 & 255 : 255;
}

static int page(const printer_driver_t *d, void *job, int w, int h, int bpp)
{
    uint8_t *px = malloc((size_t)w * bpp);
    assert(px && !d->page_begin(job, w, h, bpp));
    int rc = 0;
    for (int y = 0; y < h && !rc; y++) {
        for (int x = 0; x < w; x++)
            for (int c = 0; c < bpp; c++)
                px[x * bpp + c] = (uint8_t)value(x, y, c);
        rc = d->page_line(job, y, y > 900 && y < 1000 ? NULL : px);
    }
    free(px);
    return rc ? rc : d->page_end(job);
}

// a 300 dpi page stretched to 360, in floating point
static int stretched(int x, int y, int w, int h, int c)
{
    double x0 = x / 1.2, x1 = (x + 1) / 1.2, y0 = y / 1.2, y1 = (y + 1) / 1.2, sum = 0;
    for (int v = (int)y0; v < y1 - 1e-9; v++)
        for (int u = (int)x0; u < x1 - 1e-9; u++) {
            double a = (x1 < u + 1 ? x1 : u + 1) - (x0 > u ? x0 : u), b = (y1 < v + 1 ? y1 : v + 1) - (y0 > v ? y0 : v);
            sum += a * b * (u < w && v < h ? value(u, v, c) : 255);
        }
    return (int)(sum * 1.44 + 0.5);
}

static void pages(const printer_driver_t *d)
{
    printer_io_t io = {.write = sink};
    const int a6 = 5;
    for (int dpi = 300; dpi <= 360; dpi += 60) {
        int w = d->papers[a6].width * dpi / 2540, h = d->papers[a6].height * dpi / 2540;
        // gray, then colour (a new job), then gray inside the colour job
        void *job = d->job_begin(d, &io, dpi, a6);
        assert(job && !page(d, job, w, h, 1) && !page(d, job, w, h, 3) && !page(d, job, w, h, 1) && !d->job_end(job));
        sheet_t s = decode();
        assert(s.jobs == 2 && s.pages == 3 && !s.mono && s.w == 1404 && s.h == 2014);
        for (int p = 0; p < 3; p++)
            for (int y = 0; y < s.h; y++)
                for (int x = 0; x < s.w; x++)
                    for (int c = 0; c < 3; c++) {
                        int k = p == 1 ? c : 0, sx = x + 42, sy = y + 42;
                        int want = dpi == 300 ? stretched(sx, sy, w, h, k) : sx < w && sy < h ? value(sx, sy, k) : 255;
                        assert(abs(s.page[p][((size_t)y * s.w + x) * 3 + c] - want) <= (dpi == 300));
                    }
        drop(&s);
    }

    // a white page is only page commands; a canceled one is fed out, link kept
    void *job = d->job_begin(d, &io, 360, 0);
    assert(!d->page_begin(job, 2976, 4209, 3));
    for (int y = 0; y < 4209; y++)
        assert(!d->page_line(job, y, NULL));
    assert(!d->page_end(job) && !d->page_begin(job, 2976, 4209, 3) && !d->page_line(job, 0, NULL));
    assert(d->job_end(job) > 0);
    sheet_t s = decode();
    assert(s.pages == 2 && !s.rows);
    drop(&s);

    // canceled before the first page: nothing is sent
    job = d->job_begin(d, &io, 360, 0);
    assert(!d->job_end(job) && !len);

    // the cable is pulled in the middle of a page
    limit = 100000;
    job = d->job_begin(d, &io, 360, a6);
    assert(page(d, job, 1488, 2097, 3) && d->job_end(job) < 0);
    limit = SIZE_MAX;
    len = 0;

    // the button's test sheet
    assert(!d->test_page(d, &io, 300, &(printer_test_info_t){.name = "Phuc An", .model = "L3250"}));
    s = decode();
    assert(s.jobs == 1 && s.pages == 1 && s.mono == 1 && s.rows > 1000);
    drop(&s);
}

static void maintenance(void)
{
    const printer_driver_t *d = printer_driver_find("epson-l3250");
    const printer_io_t io = {.write = sink};
    static const char *const cmd[] = {[PRINTER_NOZZLE_CHECK] = "NC", [PRINTER_HEAD_CLEAN] = "CH"};
    assert(d->maintenance && !printer_driver_find("epson-escpr")->maintenance && !printer_driver_find("epson-escp24")->maintenance);
    for (int what = 0; what < 2; what++) {
        static const uint8_t before[] = "\033@\033(R\010\0\0REMOTE1JS\004\0\0\0\0\0",
                             after[] = "\002\0\0\0\033\0\0\0\033@\033(R\010\0\0REMOTE1JE\001\0\0\033\0\0\0";
        len = 0;
        assert(!d->maintenance(&io, what));
        const uint8_t *p = out + 27;    // after leaving packet mode
        assert(len == 27 + sizeof(before) - 1 + 2 + sizeof(after) - 1 && !memcmp(p, before, sizeof(before) - 1));
        p += sizeof(before) - 1;
        assert(!memcmp(p, cmd[what], 2) && !memcmp(p + 2, after, sizeof(after) - 1));
    }
    len = 0;
    limit = 0;                      // the cable is out
    assert(d->maintenance(&io, PRINTER_NOZZLE_CHECK) < 0);
    limit = SIZE_MAX;
    len = 0;
}

int main(int argc, char **argv)
{
    if (argc == 7 && !strcmp(argv[1], "stream")) {
        const printer_driver_t *d = printer_driver_find("epson-l3250");
        FILE *f = fopen(argv[2], "rb");
        int paper = atoi(argv[3]), dpi = atoi(argv[4]), bpp = atoi(argv[5]), n = atoi(argv[6]);
        printer_io_t io = {.write = sink};
        void *job = d->job_begin(d, &io, dpi, paper);
        int w = (d->papers[paper].width * dpi + 1270) / 2540, h = (d->papers[paper].height * dpi + 1270) / 2540;
        uint8_t *px = malloc((size_t)w * bpp);
        assert(f && job && px);
        while (n--) {
            assert(!d->page_begin(job, w, h, bpp));
            for (int y = 0; y < h; y++)
                assert(fread(px, (size_t)w * bpp, 1, f) == 1 && !d->page_line(job, y, px));
            assert(!d->page_end(job));
        }
        assert(!d->job_end(job));
        fwrite(out, 1, len, stdout);
        free(px);
        free(out);
        fclose(f);
        return 0;
    }
    matching();
    maintenance();
    pages(printer_driver_find("epson-l3250"));
    free(out);
    puts("PASS Epson ESC/P-R: matching, 300 and 360 dpi, colour and black, cancel, lost link, test sheet");
}
