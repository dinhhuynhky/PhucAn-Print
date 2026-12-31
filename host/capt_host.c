// SPDX-License-Identifier: GPL-3.0-or-later
// Deterministic CAPT device simulator, not a claim of physical compatibility.
#include "printer_driver.h"
#include "capt_transport.h"
#include "capt-command.h"
#include "capt-status.h"
#include "hiscoa-common.h"
#include "capt_reference/hiscoa-decompress.h"
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

extern const printer_driver_t canon_lbp2900_driver, canon_lbp3300_driver;
#include "capt_sim.h"
static void lifecycle(int paper, int rgb, int dpi)
{
    fake_t f={.force_full=(unsigned)rgb,.input_scale=600/dpi}; printer_io_t link=io(&f); const printer_driver_t *d=&canon_lbp2900_driver;
    f.crop_width=(d->papers[paper].width-d->margin_left-d->margin_right)*600/2540;
    void *j=d->job_begin(d,&link,dpi,paper); assert(j);
    for(int page=0;page<2;page++) {
        int w=d->papers[paper].width*dpi/2540, h=d->papers[paper].height*dpi/2540, bpp=rgb?3:1;
        uint8_t *line=malloc(w*bpp); assert(line);
        assert(!d->page_begin(j,w,h,bpp));
        for(int y=0;y<h;y++) {
            for(int x=0;x<w*bpp;x++) line[x]=((x/bpp+y)&1)?255:0;
            assert(!d->page_line(j,y,(y%5)?line:NULL));
        }
        free(line); assert(!d->page_end(j));
    }
    assert(!d->job_end(j));
    assert(f.paper_width==(unsigned)(d->papers[paper].width*600/2540));
    assert(f.paper_height==(unsigned)(d->papers[paper].height*600/2540));
    static const unsigned code[]={0x02,0x0D,0x0C,0x07}; assert(f.paper_code==code[paper]);   // A4, Letter, Legal, B5
    assert(f.pages==2 && f.black_end==2 && f.start_print==2 && f.video==2*(((d->papers[paper].height-d->margin_top-d->margin_bottom)*600/2540+69)/70) && f.bytes>1000);
}
static void failures(void)
{
    const printer_driver_t *d=&canon_lbp2900_driver;
    fake_t f={.fail_read=1}; printer_io_t link=io(&f);
    assert(!d->job_begin(d,&link,150,0));
    assert(!d->job_begin(d,&link,600,d->npapers));
    void *j=d->job_begin(d,&link,600,0); assert(j);
    assert(d->page_begin(j,4960,7015,1)<0); assert(d->job_end(j)<0);
    memset(&f,0,sizeof(f)); f.bad_cmd=1;
    j=d->job_begin(d,&link,600,0); assert(j);
    assert(d->page_begin(j,4960,7015,1)<0); assert(d->job_end(j)<0);
    memset(&f,0,sizeof(f));
    j=d->job_begin(d,&link,600,0); assert(j);
    assert(!d->page_begin(j,4960,7015,1));
    assert(d->page_line(j,1,NULL)<0); // no out-of-order line accepted
    assert(d->job_end(j)<0); // unfinished page triggers cleanup
    memset(&f,0,sizeof(f));
    j=d->job_begin(d,&link,600,0); assert(j);
    assert(!d->page_begin(j,4960,7015,1));
    f.fail_read=1;
    int failed=0;
    for(int y=0;y<7015;y++) if(d->page_line(j,y,NULL)<0) { failed=1;break; }
    assert(failed); assert(d->job_end(j)<0);
}
static void consecutive_jobs(void)
{
    fake_t f={.strict_session=1,.next_job_id=40};
    printer_io_t link=io(&f); const printer_driver_t *d=&canon_lbp2900_driver;
    for(int id=1;id<=3;id++) {
        void *j=d->job_begin(d,&link,600,0);assert(j);
        assert(!d->page_begin(j,4961,7016,1));
        for(int y=0;y<7016;y++) assert(!d->page_line(j,y,NULL));
        assert(!d->page_end(j));assert(!d->job_end(j));
        assert(f.released_jobs==(unsigned)id && !f.reserved && f.job_id==(unsigned)(40+id));
    }
    // The previous known ID can be stale even though the transport is alive.
    f.reserved=1;
    void *recovered=d->job_begin(d,&link,600,0);assert(recovered);
    assert(!d->page_begin(recovered,4961,7016,1));
    for(int y=0;y<7016;y++)assert(!d->page_line(recovered,y,NULL));
    assert(!d->page_end(recovered));assert(!d->job_end(recovered));
    assert(f.job_id==44 && f.released_jobs==5 && !f.reserved);
    assert(!f.discard_before_abort);
    f.refuse_release=1;
    void *j=d->job_begin(d,&link,600,0);assert(j);
    assert(!d->page_begin(j,4961,7016,1));
    for(int y=0;y<7016;y++)assert(!d->page_line(j,y,NULL));
    assert(!d->page_end(j));assert(d->job_end(j)<0);
}

static void abort_recovery(void)
{
    const printer_driver_t *d = &canon_lbp2900_driver;
    fake_t f = {.strict_session = 1, .next_job_id = 80};
    printer_io_t link = io(&f);
    void *j = d->job_begin(d, &link, 300, 0);
    assert(j && !d->page_begin(j, 2480, 3508, 1));
    f.canceled = true;
    assert(!d->job_abort(j));
    assert(!f.reserved && f.aborts == 1 && !f.restart_needed);
    f.canceled = false;

    f.refuse_release = 1;
    j = d->job_begin(d, &link, 300, 0);
    assert(j && !d->page_begin(j, 2480, 3508, 1));
    assert(d->job_abort(j) < 0 && f.restart_needed);
    j = d->job_begin(d, &link, 300, 0);
    assert(j && d->page_begin(j, 2480, 3508, 1) < 0);
    assert(d->job_abort(j) < 0 && f.restart_needed);

    // The same simulated printer accepts recovery again, without a USB reset.
    f.refuse_release = 0;
    for (int i = 0; i < 3; i++) {
        j = d->job_begin(d, &link, 300, 0);
        assert(j && !d->page_begin(j, 2480, 3508, 1));
        assert(!f.restart_needed);
        for (int y = 0; y < 3508; y++) assert(!d->page_line(j, y, NULL));
        assert(!d->page_end(j) && !d->job_end(j));
    }
    assert(!f.reserved);
    j = d->job_begin(d, &link, 300, 0);
    assert(j && !d->page_begin(j, 2480, 3508, 1));
    for (int y = 0; y < 3508; y++) assert(!d->page_line(j, y, NULL));
    assert(!d->page_end(j));
    f.reject_release_once = 1;
    assert(d->job_end(j) > 0 && !f.reserved && !f.restart_needed);
    puts("CAPT recovery: cancel, release rejection, restart warning, and three following jobs");
}
static void paper_refill(unsigned confirmation_delay)
{
    const printer_driver_t *d=&canon_lbp2900_driver;
    fake_t f={.strict_session=1,.paper_out_page=2,.paper_out_confirmation_delay=confirmation_delay};
    printer_io_t link=io(&f);
    void *j=d->job_begin(d,&link,300,0); assert(j);
    for (int page=0; page<2; page++) {
        assert(!d->page_begin(j,2480,3508,1));
        for (int y=0; y<3508; y++) assert(!d->page_line(j,y,NULL));
        assert(!d->page_end(j));
    }
    assert(!d->job_end(j));
    assert(f.paper_pauses==1 && f.paper_resumes==1);
    assert(f.begin_pages==3 && f.start_print==3 && f.released_jobs==1);
    printf("CAPT paper-out: second page waited, reported refill, and replayed once (confirmation delay %u)\n",
           confirmation_delay);
}

static void stalled_drain_recovery(void)
{
    const printer_driver_t *d = &canon_lbp2900_driver;
    fake_t f = {.strict_session = 1, .next_job_id = 100};
    printer_io_t link = io(&f);
    for (int attempt = 0; attempt < 2; attempt++) {
        void *j = d->job_begin(d, &link, 300, 0);
        assert(j && !d->page_begin(j, 2480, 3508, 1));
        for (int y = 0; y < 3508; y++) assert(!d->page_line(j, y, NULL));
        assert(!d->page_end(j));
        f.stall_drain = attempt == 0;
        assert(d->job_end(j) == (attempt == 0 ? 1 : 0));
        assert(!f.reserved && !f.restart_needed && f.aborts == 1);
        assert(f.released_jobs == (unsigned)attempt + 1);
    }
    puts("CAPT stalled drain: recovered the reservation and printed the next job on the same connection");
}

// PaperSrc of a page sent with this tray on this paper
static unsigned paper_source(const printer_driver_t *d, int tray, int paper)
{
    fake_t f = {.strict_session = 1};
    printer_io_t link = io(&f);
    link.tray = tray;
    f.crop_width = (d->papers[paper].width - d->margin_left - d->margin_right) * 600 / 2540;
    int w = d->papers[paper].width * 300 / 2540, h = d->papers[paper].height * 300 / 2540;
    void *j = d->job_begin(d, &link, 300, paper);
    assert(j && !d->page_begin(j, w, h, 1));
    for (int y = 0; y < h; y++) assert(!d->page_line(j, y, NULL));
    assert(!d->page_end(j) && !d->job_end(j) && f.begin_pages == 1);
    return f.paper_source;
}

static void trays(void)
{
    const printer_driver_t *d = &canon_lbp3300_driver;
    for (int tray = 0; tray <= 2; tray++) assert(paper_source(d, tray, 0) == (unsigned)tray);
    assert(paper_source(d, 3, 0) == 0);                         // no such cassette
    assert(!strcmp(d->papers[8].name, "EnvDL") && paper_source(d, 2, 8) == 0);  // envelopes: manual slot
    assert(paper_source(&canon_lbp2900_driver, 2, 0) == 0);     // LBP2900: unchanged
    puts("CAPT trays: LBP3300 auto/cassette 1/cassette 2, envelopes by the manual slot, LBP2900 unchanged");
}

// The chosen source is empty while another one has paper, or the page jams
static void tray_empty(int tray, unsigned pap_out, bool jam)
{
    const printer_driver_t *d = &canon_lbp3300_driver;
    fake_t f = {.strict_session = 1, .paper_out_page = 1, .pap_out = pap_out, .jam = jam};
    printer_io_t link = io(&f);
    link.tray = tray;
    void *j = d->job_begin(d, &link, 300, 0);
    assert(j && !d->page_begin(j, 2480, 3508, 1));
    for (int y = 0; y < 3508; y++) assert(!d->page_line(j, y, NULL));
    int r = d->page_end(j);
    if (jam) {
        assert(r < 0 && !strcmp(f.reason, "E03") && !f.paper_pauses);
        d->job_abort(j);
        return;
    }
    assert(!r && !d->job_end(j));
    assert(f.paper_pauses == 1 && f.paper_resumes == 1 && f.begin_pages == 2 && f.paper_source == (unsigned)tray);
}

// What the printer raises while a page does not come out, and the code it becomes
static void fault_codes(void)
{
    static const struct { unsigned eng, cnt; const char *code; } CASES[] = {
        {CAPT_ENG_DOOR_OPEN, 0, "E04"}, {CAPT_ENG_NO_CARTRIDGE, 0, "E05"}, {CAPT_ENG_SERVICE_CALL, 0, "E11"},
        {CAPT_ENG_ILLEGAL_CONN, 0, "E12"}, {0, CAPT_CNT_ENGINE_COMM_ERROR, "E13"}, {0, CAPT_CNT_UNDERRUN, "E14"},
        {CAPT_ENG_CLEANING, 0, "E15"},
    };
    const printer_driver_t *d = &canon_lbp2900_driver;
    for (unsigned i = 0; i <= sizeof(CASES) / sizeof(CASES[0]); i++) {
        bool gone = i == sizeof(CASES) / sizeof(CASES[0]);
        fake_t f = {.strict_session = 1, .paper_out_page = 1, .pap_out = 0x80};
        if (gone) f.gone = 20;
        else f.eng = CASES[i].eng, f.cnt = CASES[i].cnt;
        printer_io_t link = io(&f);
        void *j = d->job_begin(d, &link, 300, 0);
        int r = d->page_begin(j, 2480, 3508, 1);
        for (int y = 0; !r && y < 3508; y++) r = d->page_line(j, y, NULL);
        if (!r) r = d->page_end(j);
        assert(r < 0 && f.detail[0]);
        if (gone) assert(!f.reason);    // the cable: only the USB layer can tell
        else assert(f.reason && !strcmp(f.reason, CASES[i].code) && strstr(f.detail, "Eng="));
        d->job_abort(j);
    }
    puts("CAPT faults: E04, E05, E11 to E15 from the printer's flags, none made up for a lost cable");
}

int main(void)
{
    fault_codes();
    tray_empty(0, 0x40, false);     // the manual slot is empty, the cassette is not
    tray_empty(1, 0x80, false);     // the other way round
    tray_empty(2, 0xc0, false);
    tray_empty(1, 0x40, false);     // rejected though the bit says paper: after 5 s
    tray_empty(1, 0x40, true);
    puts("CAPT trays: an empty source waits for paper and resumes, a jam says so");
    trays();
    assert(printer_driver_match(0x04a9,0x2676,"")==&canon_lbp2900_driver);
    for (int dpi=300; dpi<=600; dpi+=300) for(int paper=0;paper<4;paper++) for(int rgb=0;rgb<2;rgb++) lifecycle(paper,rgb,dpi);
    failures();
    consecutive_jobs();
    abort_recovery();
    stalled_drain_recovery();
    paper_refill(0);
    paper_refill(8);
    puts("CAPT sessions: 3 consecutive jobs on one device, incrementing IDs 41-43, delayed delivery and rejected ReleaseUnit passed");
    puts("CAPT: PASS: A4/Letter/Legal/B5, grayscale/RGB, two pages, full-buffer streaming, fragmented replies, disconnect, malformed reply, incomplete/canceled job");
}
