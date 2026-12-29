// SPDX-License-Identifier: GPL-3.0-or-later
#include "capt_panel.h"

#include <string.h>

#include "capt-command.h"

#define KEY_AUX 0x0020      // CAPT_FL_BUTTON
#define KEY_STATUS2 0x0100  // CAPT_FL_BUTTON1, "Paper button pressed"

static size_t request(uint8_t *out, uint16_t cmd, const uint8_t *data, size_t n)
{
    out[0] = cmd & 0xff;
    out[1] = cmd >> 8;
    out[2] = (uint8_t)(n + 4);
    out[3] = 0;
    if (n)
        memcpy(out + 4, data, n);
    return n + 4;
}

size_t capt_panel_status_request(uint8_t out[CAPT_PANEL_CMD_MAX])
{
    return request(out, CAPT_GET_EXTENDED_STATUS, NULL, 0);
}

size_t capt_panel_lamp_request(uint8_t out[CAPT_PANEL_CMD_MAX], bool blink)
{
    // lbp2900_gpio_blink and lbp2900_gpio_init
    static const uint8_t on[12] = {0, 0, 1, 2, 1, 0, 0, 0, 0, 0, 1, 0}, off[12] = {0};
    return request(out, CAPT_SET_LED_STATUS, blink ? on : off, sizeof(on));
}

size_t capt_panel_reply_size(const uint8_t *req, const uint8_t *reply, size_t got)
{
    if (got < 4)
        return 0;
    size_t size = reply[2] | (size_t)reply[3] << 8;
    return reply[0] == req[0] && reply[1] == req[1] && size >= 6 ? size : SIZE_MAX;
}

static uint16_t word(const uint8_t *p)
{
    return (uint16_t)(p[0] | p[1] << 8);
}

bool capt_panel_parse_status(const uint8_t *reply, size_t size, capt_panel_status_t *st)
{
    // the same minimum as decode_status() in capt-status.c
    if (size < 4 + 40)
        return false;
    const uint8_t *s = reply + 4;
    st->aux = word(s + 8);
    st->key = word(s + 10);
    st->lamp = word(s + 24);
    return true;
}

void capt_panel_presses_reset(capt_panel_presses_t *p)
{
    memset(p, 0, sizeof(*p));
}

bool capt_panel_presses_feed(capt_panel_presses_t *p, const capt_panel_status_t *st, uint32_t now_ms)
{
    const bool now[2] = {(st->aux & KEY_AUX) != 0, (st->key & KEY_STATUS2) != 0};
    bool fired = false;
    for (int i = 0; i < 2; i++) {
        if (p->count[i] && now_ms - p->last_ms[i] > CAPT_PANEL_GAP_MS)
            p->count[i] = 0;
        if (p->primed && now[i] && !p->was[i]) {
            p->last_ms[i] = now_ms;
            if (++p->count[i] >= CAPT_PANEL_PRESSES)
                fired = true;
        }
        p->was[i] = now[i];
    }
    p->primed = true;
    if (fired)
        p->count[0] = p->count[1] = 0;
    return fired;
}
