// SPDX-License-Identifier: GPL-3.0-or-later
// The Canon LBP2900's own Paper key and Paper lamp, over the USB cable.
// Portable C: packets, status bits and the press counter. The USB side is
// usb_printer_panel_transfer() and src/canon_panel.c.
//
// Bits and lamp payloads come from captdriver (SPECS section 1.3 and
// lbp2900_wait_user). They were seen there during a job; whether the printer
// also reports the key while idle is NOT verified on a real LBP2900.
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define CAPT_PANEL_CMD_MAX 16
#define CAPT_PANEL_PRESSES 5            // this many presses are the command
#define CAPT_PANEL_GAP_MS 2000          // between one press and the next

typedef struct {
    uint16_t aux;       // reply bytes 8-9, STATUS1
    uint16_t key;       // reply bytes 10-11, STATUS2
    uint16_t lamp;      // reply bytes 24-25, STATUS4
} capt_panel_status_t;

// Build a request; the number of bytes to send.
size_t capt_panel_status_request(uint8_t out[CAPT_PANEL_CMD_MAX]);
size_t capt_panel_lamp_request(uint8_t out[CAPT_PANEL_CMD_MAX], bool blink);
// A reply is complete once it holds capt_panel_reply_size() bytes.
// 0 = the header has not arrived yet, SIZE_MAX = not a reply to this request.
size_t capt_panel_reply_size(const uint8_t *request, const uint8_t *reply, size_t got);
bool capt_panel_parse_status(const uint8_t *reply, size_t size, capt_panel_status_t *st);

// Counts presses. The two bits that may carry the key are counted apart, and
// only a 0 -> 1 change counts, so a bit that stays on is never a command.
typedef struct {
    bool primed;
    bool was[2];
    unsigned count[2];
    uint32_t last_ms[2];
} capt_panel_presses_t;

// Forget everything: after a job, a reconnect or a pause in polling.
void capt_panel_presses_reset(capt_panel_presses_t *p);
// True once, when the last of CAPT_PANEL_PRESSES presses arrives.
bool capt_panel_presses_feed(capt_panel_presses_t *p, const capt_panel_status_t *st, uint32_t now_ms);
