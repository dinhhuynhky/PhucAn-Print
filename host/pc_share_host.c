// The hand-over logic against a model of the wire: R14 4.7k from the USB
// port's 5 V, a pull-down, C11, the ESP's 1.2k. No USB, no real printer.
#undef NDEBUG
#include <assert.h>
#include <stdio.h>
#include "../src/pc_share_sm.h"

typedef struct {
    pc_share_t s;
    double wire, bus;       // V: the wire, the USB port's 5 V net (C13)
    double pc;              // V from a computer, 0 = unplugged
    double leg;             // pull-down, kOhm
    double vdd;
    uint32_t now, off_at;
    int release_ms;         // the USB driver needs this long; -1 = never
    bool printer_on;
    uint32_t both;          // ms with a computer plugged in and the ESP on the bus
} sim_t;

static void step(sim_t *m)
{
    // 1 ms steps, capacitors 0.1 uF on the wire and 1 uF on the 5 V net
    for (int i = 0; i < 10; i++) {
        double out = m->s.pin == PC_PIN_HIGH ? m->vdd : 0;
        double g = 1 / 4.7 + 1 / m->leg, in = m->bus / 4.7;
        if (m->s.pin != PC_PIN_RELEASED) {
            g += 1 / 1.2;
            in += out / 1.2;
        }
        double target = in / g, tau = 0.1 / g;      // kOhm * uF = ms
        m->wire += (target - m->wire) * (tau < 1 ? 1 : 1 / tau);
        if (m->pc > 0)
            m->bus = m->pc;
        else
            m->bus += (m->wire - m->bus) / 4.7;
        if (m->pc > 0 && m->s.usb_on)
            m->both++;
    }
    bool was = m->s.usb_on;
    int noise = (int)(m->now / 10 % 5) * 8 - 16;
    int mv = (int)(m->wire * 1000) + noise;
    if (mv > 3150) mv = 3150;       // the ADC's ceiling
    if (mv < 0) mv = 0;
    bool released = !was && m->release_ms >= 0 && m->now - m->off_at >= (uint32_t)m->release_ms;
    pc_share_step(&m->s, mv, m->printer_on && was && m->now - m->s.since > 1000, released, m->now);
    if (was && !m->s.usb_on)
        m->off_at = m->now;
    m->now += 10;
}

static void run(sim_t *m, int ms) { while ((ms -= 10) >= 0) step(m); }

static sim_t boot(double leg, double pc)
{
    sim_t m = {.pc = pc, .leg = leg, .vdd = 3.3, .release_ms = 80, .printer_on = true, .now = 0xffffff00u};
    pc_share_init_sm(&m.s, m.now);
    return m;
}

static void cycle(double leg, double volts)
{
    sim_t m = boot(leg, 0);
    run(&m, 2000);
    assert(m.s.state == PC_SHARE_ESP && m.s.usb_on && m.s.pin == PC_PIN_HIGH);
    double high = m.wire;
    run(&m, 120000);
    assert(m.s.state == PC_SHARE_ESP);          // stays, no false alarm
    m.pc = volts;
    double rise = 0;
    for (int i = 0; i < 20 && m.s.usb_on; i++) { step(&m); rise = m.wire - high; }
    assert(!m.s.usb_on && m.s.pin == PC_PIN_LOW && pc_share_pc_in_use(&m.s));
    assert(m.both <= 100);
    double low = 9;
    for (int i = 0; i < 100 && m.s.state != PC_SHARE_PC; i++) { step(&m); if (m.wire < low) low = m.wire; }
    assert(m.s.state == PC_SHARE_PC && m.s.pin == PC_PIN_RELEASED);
    run(&m, 1000);
    double with_pc = m.wire;
    run(&m, 3600000);
    assert(m.s.state == PC_SHARE_PC);           // an hour of computer use
    m.pc = 0;
    run(&m, 2000);
    assert(m.s.state == PC_SHARE_ESP && m.s.usb_on);
    printf("pull-down %.1fk, computer %.1f V: ESP %.2f V, +%.2f V on plug-in, let go in %u ms, cable pulled %.2f V, computer %.2f V\n",
           leg, volts, high, rise, (unsigned)m.both, low, with_pc);
}

int main(void)
{
    // released, low, high in mV
    assert(!pc_share_wired(0, 0, 0));           // GPIO6 and 7 left open
    assert(!pc_share_wired(3000, 3000, 0));     // wire on 3V3, only GPIO7 on it
    assert(!pc_share_wired(2880, 2880, 0));     // the same through 1.2k
    assert(pc_share_wired(0, 0, 2880));         // as in the drawing, no computer
    assert(pc_share_wired(0, 0, 3100));         // no resistor, no computer
    assert(pc_share_wired(3180, 910, 0));       // a computer, 8.2k pull-down
    assert(pc_share_wired(2500, 840, 0));       // a computer, the measured 2.5 V
    assert(pc_share_wired(2500, 0, 0));         // a computer, no resistor

    // no resistor: the wire sits at the ADC's ceiling, the ESP keeps the printer
    pc_share_t d;
    uint32_t t = 0;
    pc_share_init_sm(&d, t);
    for (; t < 600000; t += 10)
        pc_share_step(&d, d.pin == PC_PIN_HIGH ? 3100 : 0, d.usb_on, !d.usb_on, t);
    assert(d.state == PC_SHARE_ESP && d.usb_on);

    // 8.2k as printed on R13; 4.7k explains the 2.5 V measured on the real board
    const double legs[] = {8.2, 4.7}, volts[] = {4.5, 5.0, 5.25};
    for (int i = 0; i < 2; i++)
        for (int k = 0; k < 3; k++)
            cycle(legs[i], volts[k]);

    // a computer is already there at power-on: the ESP never touches the bus
    sim_t m = boot(8.2, 5);
    run(&m, 60000);
    assert(m.s.state == PC_SHARE_PC && m.both == 0);

    // plugged in while the level is being learned: found once no printer shows up
    m = boot(8.2, 0);
    while (m.s.state != PC_SHARE_TAKE) step(&m);
    m.pc = 5;
    m.printer_on = false;
    run(&m, 60000);
    assert(m.s.state == PC_SHARE_PC);

    // no printer answers: looks again every 30 s and goes on
    m = boot(8.2, 0);
    m.printer_on = false;
    run(&m, 90000);
    m.printer_on = true;
    run(&m, 3000);
    assert(m.s.state == PC_SHARE_ESP || m.s.state == PC_SHARE_TAKE || m.s.state == PC_SHARE_CHECK);
    run(&m, 3000);
    assert(m.s.state == PC_SHARE_ESP);

    // the USB driver never lets go: the hand-over still finishes
    m = boot(8.2, 0);
    run(&m, 2000);
    m.release_ms = -1;
    m.pc = 5;
    run(&m, 4000);
    assert(m.s.state == PC_SHARE_PC);

    // a short spike is not a computer; a drifting 3.3 V rail neither
    m = boot(8.2, 0);
    run(&m, 2000);
    m.pc = 5; run(&m, 30); m.pc = 0; m.bus = m.wire;
    run(&m, 2000);
    assert(m.s.state == PC_SHARE_ESP);
    for (int i = 0; i < 1000; i++) { m.vdd = 3.3 + 0.1 * i / 1000; run(&m, 50); }
    assert(m.s.state == PC_SHARE_ESP);
    m.pc = 4.75;
    run(&m, 2000);
    assert(m.s.state == PC_SHARE_PC);
    puts("PC share: hand-over, power-on with a computer, late plug-in, stuck driver, spike and drift OK");
    return 0;
}
