// SPDX-License-Identifier: GPL-3.0-or-later
// Epson colour inkjets that speak ESC/P-R (EcoTank L3250 and relatives).
//
// The printer takes 8-bit RGB rows at 360 dpi and does the colour matching and
// the ink dots itself, so a page is a short header and one packet per row.
// Command order, values, page geometry and the run-length coder follow
// epson-inkjet-printer-escpr 1.7.17 (Seiko Epson, GPL-2.0-or-later);
// tools/test_epson_escpr.c can compare the bytes with that program's output.
//
// Pages come at 360 dpi (AirPrint) or 300 dpi (our web page, the test sheet),
// which is stretched to 360 by averaging the area each dot covers.
#include "printer_driver.h"
#include "test_sheet.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define OUT_DPI 360
#define MARGIN 42                   // unprintable border, dots at 360 dpi (3 mm)
// One 300 dpi dot is 6 units wide and one 360 dpi dot 5 units.
#define IN_UNITS 6
#define OUT_UNITS 5

static const printer_paper_t papers[] = {
    {"A4", "iso_a4_210x297mm", 21000, 29700},
    {"Letter", "na_letter_8.5x11in", 21590, 27940},
    {"Legal", "na_legal_8.5x14in", 21590, 35560},
    {"B5", "jis_b5_182x257mm", 18200, 25700},
    {"A5", "iso_a5_148x210mm", 14800, 21000},
    {"A6", "iso_a6_105x148mm", 10500, 14800},
};
#define NPAPERS ((int)(sizeof(papers) / sizeof(papers[0])))
// The same papers in Epson's own dots at 360 dpi.
static const struct { uint16_t w, h; } dots[NPAPERS] = {
    {2976, 4209}, {3060, 3960}, {3060, 5040}, {2580, 3643}, {2098, 2976}, {1488, 2098},
};

typedef struct {
    printer_io_t io;
    int dpi, paper;
    int w, h;                       // printable dots at 360 dpi
    int sw, sh, bpp, y;             // the source page, the next source row
    int out_y;                      // next 360 dpi row, from the top of the sheet
    bool started, mono, open, failed;
    bool ink;                       // sum holds something other than white
    uint8_t *row;                   // one printable RGB row
    uint8_t *packet;                // header + coded row
    uint16_t *across, *sum;         // 300 dpi only: a stretched row, rows added up
} escpr_job;

#define PACKET_HEADER 17            // ESC d, length, "dsnd", x, y, coding, size

static int put(escpr_job *j, const void *p, size_t n)
{
    if (!j->failed && j->io.write(j->io.ctx, p, n) < 0)
        j->failed = true;
    return j->failed ? -1 : 0;
}
#define PUT(j, s) put(j, s, sizeof(s) - 1)

static void be16(uint8_t *p, unsigned v)
{
    p[0] = (uint8_t)(v >> 8);
    p[1] = (uint8_t)v;
}

static void be32(uint8_t *p, uint32_t v)
{
    be16(p, v >> 16);
    be16(p + 2, v & 0xffff);
}

static int start_job(escpr_job *j, bool mono)
{
    // Leave IEEE 1284.4 packet mode, reset, REMOTE1: time (not set), job start,
    // job name, who sends it, automatic paper path.
    PUT(j, "\0\0\0\033\001@EJL 1284.4\n@EJL     \n\033@"
           "\033(R\010\0\0REMOTE1"
           "TI\010\0\0\x07\x6c\001\001\001\001\001"
           "JS\004\0\0\0\0\0"
           "JH\016\0\0\0\0\0\0\0" "ESCPRLib"
           "HD\003\0\0\003\004"
           "PP\003\0\0\001\377"
           "\033\0\0\0"
           "\033(R\006\0\0ESCPR");
    // Plain paper, normal quality, colour or black, no colour changes.
    uint8_t quality[] = "\033q\011\0\0\0setq\0\001\0\0\0\0\0\0";
    quality[12] = mono;
    put(j, quality, sizeof(quality));
    uint8_t page[32] = "\033j\026\0\0\0setj";
    be32(page + 10, dots[j->paper].w);
    be32(page + 14, dots[j->paper].h);
    be16(page + 18, MARGIN);
    be16(page + 20, MARGIN);
    be32(page + 22, (uint32_t)j->w);
    be32(page + 26, (uint32_t)j->h);
    page[30] = 0;                   // 360 x 360 dpi
    page[31] = 0;                   // print direction: the printer's choice
    j->started = true;
    j->mono = mono;
    return put(j, page, sizeof(page));
}

static int finish_job(escpr_job *j)
{
    j->started = false;
    return PUT(j, "\033j\0\0\0\0endj\033@\033(R\010\0\0REMOTE1JE\001\0\0\033\0\0\0");
}

static void release(escpr_job *j)
{
    free(j->row);
    free(j->packet);
    free(j->across);
    free(j->sum);
    free(j);
}

static void *begin(const printer_driver_t *d, const printer_io_t *io, int dpi, int paper)
{
    if (!d || !io || !io->write || (dpi != 300 && dpi != OUT_DPI) || paper < 0 || paper >= NPAPERS)
        return NULL;
    escpr_job *j = calloc(1, sizeof(*j));
    if (!j)
        return NULL;
    j->io = *io;
    j->dpi = dpi;
    j->paper = paper;
    j->w = dots[paper].w - 2 * MARGIN;
    j->h = dots[paper].h - 2 * MARGIN;
    size_t samples = (size_t)j->w * 3;
    j->row = malloc(samples);
    j->packet = malloc(PACKET_HEADER + samples);
    if (dpi != OUT_DPI) {
        j->across = malloc(samples * sizeof(uint16_t));
        j->sum = malloc(samples * sizeof(uint16_t));
    }
    if (!j->row || !j->packet || (dpi != OUT_DPI && (!j->across || !j->sum))) {
        release(j);
        return NULL;
    }
    return j;                       // the header waits for the first page: colour or black
}

static int page_begin(void *ctx, int w, int h, int bpp)
{
    escpr_job *j = ctx;
    if (j->open || j->failed || w <= 0 || h <= 0 || w > 5200 || h > 8600 || (bpp != 1 && bpp != 3))
        return -1;
    // A black job turns the colour inks off, so a colour page needs a new job.
    if (j->started && j->mono && bpp == 3)
        finish_job(j);
    if (!j->started && start_job(j, bpp == 1))
        return -1;
    j->sw = w;
    j->sh = h;
    j->bpp = bpp;
    j->y = j->out_y = 0;
    j->ink = false;
    if (j->sum)
        memset(j->sum, 0, (size_t)j->w * 3 * sizeof(uint16_t));
    j->open = true;
    // The number is how many pages follow. A stream does not say, and a wrong
    // promise could leave a sheet waiting in the rollers, so always 0.
    return PUT(j, "\033p\0\0\0\0sttp\033p\001\0\0\0setn\0");
}

static bool same(const uint8_t *a, const uint8_t *b)
{
    return a[0] == b[0] && a[1] == b[1] && a[2] == b[2];
}

// Runs of 2 to 129 dots as (257 - n) + the dot, others as (n - 1) + n dots.
// Returns 0 if that would be longer than the plain row.
static size_t encode(const uint8_t *in, int n, uint8_t *out)
{
    size_t limit = (size_t)n * 3, len = 0;
    for (int x = 0; x < n;) {
        const uint8_t *p = in + (size_t)x * 3;
        int run = 1;
        if (x + 1 < n && same(p, p + 3)) {
            for (run = 2; x + run < n && run < 129 && same(p, p + run * 3); run++) {}
            if (len + 4 > limit)
                return 0;
            out[len++] = (uint8_t)(257 - run);
            memcpy(out + len, p, 3);
            len += 3;
        } else {
            while (x + run + 1 < n && run < 128 && !same(p + run * 3, p + run * 3 + 3))
                run++;
            size_t bytes = (size_t)run * 3;
            if (len + 1 + bytes > limit)
                return 0;
            out[len++] = (uint8_t)(run - 1);
            memcpy(out + len, p, bytes);
            len += bytes;
        }
        x += run;
    }
    return len;
}

// Sends j->row as printable row y; white rows are left out.
static int send_row(escpr_job *j, int y)
{
    size_t bytes = (size_t)j->w * 3;
    if (j->row[0] == 0xff && !memcmp(j->row, j->row + 1, bytes - 1))
        return 0;
    uint8_t *p = j->packet;
    size_t len = encode(j->row, j->w, p + PACKET_HEADER);
    bool coded = len != 0;
    if (!coded) {
        len = bytes;
        memcpy(p + PACKET_HEADER, j->row, bytes);
    }
    uint32_t param = (uint32_t)len + 7;
    p[0] = 0x1b;
    p[1] = 'd';
    for (int i = 0; i < 4; i++)
        p[2 + i] = (uint8_t)(param >> (8 * i));
    memcpy(p + 6, "dsnd", 4);
    be16(p + 10, 0);
    be16(p + 12, (unsigned)y);
    p[14] = coded;
    be16(p + 15, (unsigned)len);
    return put(j, p, PACKET_HEADER + len);
}

// One 300 dpi source row across to 360 dpi: OUT_UNITS times each value.
static void stretch(escpr_job *j, const uint8_t *px)
{
    int step = j->bpp;
    for (int x = 0; x < j->w; x++) {
        int from = (x + MARGIN) * OUT_UNITS, s = from / IN_UNITS;
        int right = from % IN_UNITS + OUT_UNITS - IN_UNITS;  // units in the next dot
        if (right < 0)
            right = 0;
        const uint8_t *a = s < j->sw ? px + (size_t)s * step : NULL;
        const uint8_t *b = s + 1 < j->sw ? a + step : NULL;
        for (int c = 0; c < 3; c++) {
            int k = step == 3 ? c : 0;
            j->across[x * 3 + c] = (uint16_t)((OUT_UNITS - right) * (a ? a[k] : 255) + right * (b ? b[k] : 255));
        }
    }
}

static int line_300(escpr_job *j, int y, const uint8_t *px)
{
    int n = j->w * 3, top = y * IN_UNITS, bottom = top + IN_UNITS;
    if (px)
        stretch(j, px);
    while (j->out_y * OUT_UNITS < bottom) {
        int from = j->out_y * OUT_UNITS, to = from + OUT_UNITS;
        int units = (to < bottom ? to : bottom) - (from > top ? from : top);
        if (px) {
            if (!j->ink) {          // white so far: the units above this row
                int above = from < top ? top - from : 0;
                for (int i = 0; i < n; i++)
                    j->sum[i] = (uint16_t)(above * OUT_UNITS * 255);
                j->ink = true;
            }
            for (int i = 0; i < n; i++)
                j->sum[i] = (uint16_t)(j->sum[i] + units * j->across[i]);
        } else if (j->ink) {
            for (int i = 0; i < n; i++)
                j->sum[i] = (uint16_t)(j->sum[i] + units * OUT_UNITS * 255);
        }
        if (to > bottom)
            break;                  // the next source row completes it
        int row = j->out_y++ - MARGIN;
        if (j->ink && row >= 0 && row < j->h) {
            const unsigned all = OUT_UNITS * OUT_UNITS;
            for (int i = 0; i < n; i++)
                j->row[i] = (uint8_t)((j->sum[i] + all / 2) / all);
            if (send_row(j, row))
                return -1;
        }
        j->ink = false;
    }
    return 0;
}

static int line(void *ctx, int y, const uint8_t *px)
{
    escpr_job *j = ctx;
    if (!j->open || j->failed || y != j->y || y >= j->sh)
        return -1;
    j->y++;
    if (j->dpi != OUT_DPI)
        return line_300(j, y, px);
    int row = y - MARGIN;
    if (!px || row < 0 || row >= j->h)
        return 0;
    int have = j->sw - MARGIN;
    if (have > j->w)
        have = j->w;
    if (have <= 0)
        return 0;
    if (j->bpp == 3) {
        memcpy(j->row, px + MARGIN * 3, (size_t)have * 3);
    } else {
        for (int x = 0; x < have; x++)
            memset(j->row + x * 3, px[MARGIN + x], 3);
    }
    memset(j->row + (size_t)have * 3, 0xff, (size_t)(j->w - have) * 3);
    return send_row(j, row);
}

static int page_end(void *ctx)
{
    escpr_job *j = ctx;
    if (!j->open || j->failed || j->y != j->sh)
        return -1;
    j->open = false;
    return PUT(j, "\033p\001\0\0\0endp\0");
}

static int end(void *ctx)
{
    escpr_job *j = ctx;
    bool partial = j->open;
    if (partial)                    // canceled: feed the sheet out
        PUT(j, "\033p\001\0\0\0endp\0");
    if (j->started)
        finish_job(j);
    int r = j->failed ? -1 : partial;
    if (!j->failed && j->io.flush && j->io.flush(j->io.ctx) < 0)
        r = -1;
    release(j);
    return r;
}

// The printer runs these itself, as a job of one REMOTE1 command. NC and CH
// with a zero argument (pattern; all colours, normal strength) are what
// Gutenprint's escputil sends; job start and end as in start_job.
static int maintenance(const printer_io_t *io, printer_maintenance_t what)
{
    uint8_t cmd[] = "\0\0\0\033\001@EJL 1284.4\n@EJL     \n\033@"
                    "\033(R\010\0\0REMOTE1"
                    "JS\004\0\0\0\0\0"
                    "NC\002\0\0\0"
                    "\033\0\0\0"
                    "\033@\033(R\010\0\0REMOTE1JE\001\0\0\033\0\0\0";
    const size_t at = 29 + 13 + 8;  // the command, after its three headers
    if (what == PRINTER_HEAD_CLEAN)
        memcpy(cmd + at, "CH", 2);
    if (io->write(io->ctx, cmd, sizeof(cmd) - 1) < 0)
        return -1;
    return io->flush && io->flush(io->ctx) < 0 ? -1 : 0;
}

#define DRIVER(ID, NAME, MDL, ...)                                                                                          \
    {                                                                                                                  \
        .id = ID, .make_model = NAME, .usb_mfg = "EPSON", .usb_mdl = MDL, .color = true,                               \
        .resolutions = {300, OUT_DPI}, .nresolutions = 2, .papers = papers, .npapers = NPAPERS,                        \
        .margin_left = 300, .margin_right = 300, .margin_top = 300, .margin_bottom = 300,                              \
        .job_begin = begin, .page_begin = page_begin, .page_line = line, .page_end = page_end,                         \
        .job_end = end, .test_page = test_sheet_print, __VA_ARGS__                                                     \
    }

const printer_driver_t epson_l3250_driver = DRIVER("epson-l3250", "Epson L3250 Series", "L3250",
                                                   .usb_vid = 0x04b8, .usb_pid = 0x118a, .maintenance = maintenance);
// Any other printer whose Device ID lists ESCPR or ESCPR1 (printers.c).
const printer_driver_t epson_escpr_driver = DRIVER("epson-escpr", "Epson ESC/P-R Inkjet", "ESC/P-R", .usb_vid = 0);
