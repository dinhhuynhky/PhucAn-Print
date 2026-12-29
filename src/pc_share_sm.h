// Who drives the printer's USB: the ESP, or a computer on the printer's own
// USB-B port. Pure logic, no hardware: tested in host/pc_share_host.c.
//
// One wire goes to the printer's "cable present" input (behind its 5 V
// divider), through PC_SHARE_R on the ESP side. DETECT drives the resistor,
// SENSE measures the wire. A computer's 5 V raises the wire above the level
// the ESP makes on its own; with DETECT released, the wire shows only the
// computer. The computer always wins.
#pragma once

#include <stdbool.h>
#include <stdint.h>

#define PC_SHARE_ABSENT_MV 800      // released wire below this: no computer
#define PC_SHARE_PRESENT_MV 1500    // released wire above this: a computer
#define PC_SHARE_RISE_MV 120        // driven wire this much over its own level: a computer
#define PC_SHARE_RISE_MS 50         // two hosts must not meet for long
#define PC_SHARE_QUIET_MS 500       // the computer's 5 V has really gone
#define PC_SHARE_UNSURE_MS 10000    // neither present nor absent: print anyway
#define PC_SHARE_SETTLE_MS 300      // learn the driven level
#define PC_SHARE_DROP_MS 300        // the printer sees its cable pulled
#define PC_SHARE_RELEASE_MS 3000    // give up waiting for the USB driver
#define PC_SHARE_RECHECK_MS 30000   // no printer for this long: look again

#define PC_SHARE_PULLED_MV 1000     // LOW through the resistor takes a computer's level down this much

// Are both pins on the wire? What SENSE read at boot: DETECT released, LOW, HIGH.
// high is not needed (and may be 0) when the released wire is up. A wire tied to
// 3V3, with DETECT left open, is up too but does not follow DETECT: there the
// board must print as before, not wait for a computer that never leaves.
static inline bool pc_share_wired(int released, int low, int high)
{
    if (released >= PC_SHARE_PRESENT_MV)
        return released - low >= PC_SHARE_PULLED_MV;
    return high >= PC_SHARE_PRESENT_MV && low < PC_SHARE_ABSENT_MV;
}

// Without the resistor DETECT holds the wire at 3.3 V by itself: the ESP
// prints, but cannot notice a computer plugged in later.
#define PC_SHARE_DIRECT_MV 3050

typedef enum { PC_PIN_RELEASED, PC_PIN_LOW, PC_PIN_HIGH } pc_pin_t;
typedef enum { PC_SHARE_CHECK, PC_SHARE_TAKE, PC_SHARE_ESP, PC_SHARE_YIELD, PC_SHARE_DROP, PC_SHARE_PC } pc_share_state_t;

typedef struct {
    pc_share_state_t state;
    uint32_t since;             // entered the state
    uint32_t steady_since;      // the condition being timed holds since
    bool steady, steady_high;
    int32_t base_x16;           // own level of the driven wire, mV * 16
    uint32_t printer_seen;
    pc_pin_t pin;               // out: what DETECT does
    bool usb_on;                // out: the ESP may use the USB port
} pc_share_t;

static inline void pc_share_enter(pc_share_t *s, pc_share_state_t state, uint32_t now)
{
    s->state = state;
    s->since = now;
    s->steady = false;
    s->usb_on = state == PC_SHARE_ESP;
    s->pin = state == PC_SHARE_TAKE || state == PC_SHARE_ESP ? PC_PIN_HIGH :
             state == PC_SHARE_YIELD || state == PC_SHARE_DROP ? PC_PIN_LOW : PC_PIN_RELEASED;
    if (state == PC_SHARE_ESP)
        s->printer_seen = now;
}

static inline void pc_share_init_sm(pc_share_t *s, uint32_t now)
{
    *s = (pc_share_t){0};
    pc_share_enter(s, PC_SHARE_CHECK, now);
}

// cond has held without a break for ms
static inline bool pc_share_held(pc_share_t *s, bool cond, uint32_t now, uint32_t ms)
{
    if (!cond) {
        s->steady = false;
        return false;
    }
    if (!s->steady) {
        s->steady = true;
        s->steady_since = now;
    }
    return now - s->steady_since >= ms;
}

// The computer has the printer (or it is being handed over)
static inline bool pc_share_pc_in_use(const pc_share_t *s)
{
    return s->state == PC_SHARE_YIELD || s->state == PC_SHARE_DROP || s->state == PC_SHARE_PC;
}

// Every ~10 ms. mv: the wire; printer: the ESP sees the printer; released: the
// USB driver is off the bus.
static inline void pc_share_step(pc_share_t *s, int mv, bool printer, bool released, uint32_t now)
{
    uint32_t age = now - s->since;
    switch (s->state) {
    case PC_SHARE_CHECK:
        // a charged capacitor on the wire decays, a computer does not
        if (s->steady && s->steady_high != (mv >= PC_SHARE_PRESENT_MV))
            s->steady = false;
        s->steady_high = mv >= PC_SHARE_PRESENT_MV;
        if (pc_share_held(s, s->steady_high || mv < PC_SHARE_ABSENT_MV, now, PC_SHARE_QUIET_MS))
            pc_share_enter(s, s->steady_high ? PC_SHARE_PC : PC_SHARE_TAKE, now);
        else if (age >= PC_SHARE_UNSURE_MS)
            pc_share_enter(s, PC_SHARE_TAKE, now);
        break;
    case PC_SHARE_TAKE:
        s->base_x16 = age < PC_SHARE_SETTLE_MS / 2 ? mv * 16 : s->base_x16 + (mv * 16 - s->base_x16) / 8;
        if (age >= PC_SHARE_SETTLE_MS)
            pc_share_enter(s, PC_SHARE_ESP, now);
        break;
    case PC_SHARE_ESP: {
        int rise = mv - s->base_x16 / 16;
        if (printer)
            s->printer_seen = now;
        if (pc_share_held(s, rise >= PC_SHARE_RISE_MV, now, PC_SHARE_RISE_MS))
            pc_share_enter(s, PC_SHARE_YIELD, now);
        else if (now - s->printer_seen >= PC_SHARE_RECHECK_MS)
            pc_share_enter(s, PC_SHARE_CHECK, now);     // also mends a level learned with a computer on
        else if (rise < PC_SHARE_RISE_MV / 2 && rise > -PC_SHARE_RISE_MV)
            s->base_x16 += rise > 0 ? 1 : rise < 0 ? -1 : 0;    // follows the 3.3 V rail, 6 mV/s
        break;
    }
    case PC_SHARE_YIELD:
        if (released || age >= PC_SHARE_RELEASE_MS)
            pc_share_enter(s, PC_SHARE_DROP, now);
        break;
    case PC_SHARE_DROP:
        if (age >= PC_SHARE_DROP_MS)
            pc_share_enter(s, PC_SHARE_PC, now);
        break;
    case PC_SHARE_PC:
        if (pc_share_held(s, mv < PC_SHARE_ABSENT_MV, now, PC_SHARE_QUIET_MS))
            pc_share_enter(s, PC_SHARE_TAKE, now);
        break;
    }
}
