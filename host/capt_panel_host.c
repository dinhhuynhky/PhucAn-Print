// The Paper key and lamp packets and the press counter (components/capt/capt_panel.c).
#include <assert.h>
#include <stdio.h>
#include <string.h>

#include "capt_panel.h"

static capt_panel_presses_t p;
static uint32_t t;

static bool feed(uint16_t aux, uint16_t key)
{
    capt_panel_status_t st = {.aux = aux, .key = key};
    t += 100;
    return capt_panel_presses_feed(&p, &st, t);
}

static int fired(int presses, uint16_t aux, uint16_t key, int gap)
{
    int n = 0;
    capt_panel_presses_reset(&p);
    n += feed(0, 0);
    for (int i = 0; i < presses; i++) {
        n += feed(aux, key);
        t += gap;
        n += feed(0, 0);
    }
    return n;
}

int main(void)
{
    uint8_t req[CAPT_PANEL_CMD_MAX], reply[64] = {0xa8, 0xa0, 64, 0};
    assert(capt_panel_status_request(req) == 4 && !memcmp(req, "\xa8\xa0\x04\x00", 4));
    assert(capt_panel_reply_size(req, reply, 3) == 0);
    assert(capt_panel_reply_size(req, reply, 4) == 64);
    reply[0] = 0xa2;
    assert(capt_panel_reply_size(req, reply, 64) == SIZE_MAX);
    reply[0] = 0xa8; reply[2] = 5;
    assert(capt_panel_reply_size(req, reply, 64) == SIZE_MAX);
    reply[4 + 8] = 0x20; reply[4 + 11] = 0x01; reply[4 + 24] = 0x21;
    capt_panel_status_t st;
    assert(!capt_panel_parse_status(reply, 43, &st));
    assert(capt_panel_parse_status(reply, 64, &st) && st.aux == 0x20 && st.key == 0x100 && st.lamp == 0x21);

    assert(capt_panel_lamp_request(req, true) == 16);
    assert(!memcmp(req, "\xa2\xe1\x10\x00\x00\x00\x01\x02\x01\x00\x00\x00\x00\x00\x01\x00", 16));
    assert(capt_panel_lamp_request(req, false) == 16);
    assert(!memcmp(req, "\xa2\xe1\x10\x00\0\0\0\0\0\0\0\0\0\0\0\0", 16));

    assert(fired(5, 0x20, 0, 0) == 1);          // either bit
    assert(fired(5, 0, 0x100, 0) == 1);
    assert(fired(5, 0x20, 0x100, 0) == 1);      // both: still one command
    assert(fired(4, 0x20, 0x100, 0) == 0);      // 4 presses in two bits are not 5
    assert(fired(9, 0x20, 0, 0) == 1);
    assert(fired(10, 0x20, 0, 0) == 2);
    assert(fired(20, 0x20, 0, 2500) == 0);      // slow, unrelated presses

    capt_panel_presses_reset(&p);               // held or latched: one press at most
    int n = feed(0, 0);
    for (int i = 0; i < 1000; i++) n += feed(0x20, 0x100);
    assert(n == 0);
    capt_panel_presses_reset(&p);               // already on when polling starts
    n = 0;
    for (int i = 0; i < 4; i++) { n += feed(0x20, 0); n += feed(0, 0); }
    n += feed(0x20, 0);
    assert(n == 0);
    puts("capt panel: ok");
    return 0;
}
