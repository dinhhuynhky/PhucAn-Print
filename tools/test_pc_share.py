#!/usr/bin/env python3
"""switch_port() of src/usb_printer.c, which hands the USB lines to a computer,
compiled against stubs. No USB stack, no real printer."""
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
usb = (ROOT / 'src/usb_printer.c').read_text()
start = usb.index('static bool switch_port(void)')
CODE = usb[start:usb.index('static void client_task(void *arg)', start)]

TEST = r'''
#undef NDEBUG
#include <assert.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdio.h>
typedef int esp_err_t;
#define ESP_OK 0
#define ESP_LOGW(...) ((void)0)
#define esp_err_to_name(e) ""
enum { RECOVERY_IDLE, RECOVERY_REQUESTED, RECOVERY_PORT_OFF };
static struct {
    atomic_bool port_wanted, port_released; atomic_int recovery;
    bool port_on; void *dev; volatile bool gone, job_active, cancel; int pending_addr;
} s_p;
static bool power, pads; static int fail;
static esp_err_t usb_host_lib_set_root_port_power(bool on)
{
    if (fail) { fail--; return -1; }
    if (on) assert(!power && pads);     // pads first, never twice
    power = on;
    return ESP_OK;
}
static void set_pads(bool on) { pads = on; }
''' + CODE + r'''
int main(void)
{
    int dev;
    // starts off (a computer may be there): nothing is driven
    assert(!switch_port() && !pads && atomic_load(&s_p.port_released));
    atomic_store(&s_p.port_wanted, true);
    fail = 1;
    assert(!switch_port() && !s_p.port_on);
    assert(switch_port() && power && pads && !atomic_load(&s_p.port_released));
    // a computer arrives in the middle of a job and of a recovery
    s_p.dev = &dev; s_p.job_active = true; s_p.pending_addr = 3;
    atomic_store(&s_p.recovery, RECOVERY_REQUESTED);
    atomic_store(&s_p.port_wanted, false);
    assert(!switch_port() && !power && !pads && s_p.cancel && !s_p.pending_addr);
    assert(atomic_load(&s_p.recovery) == RECOVERY_IDLE);
    assert(!atomic_load(&s_p.port_released));       // the job still holds the old device
    // unplugged again at once: waits for the old device to be freed
    atomic_store(&s_p.port_wanted, true);
    assert(!switch_port() && !power && !pads);
    s_p.dev = NULL; s_p.job_active = s_p.cancel = false;
    assert(switch_port() && power && pads);
    atomic_store(&s_p.port_wanted, false);
    switch_port();
    assert(atomic_load(&s_p.port_released) && !s_p.cancel);
    puts("USB port hand-over: start off, job and recovery cut short, taken back once free");
}
'''
with tempfile.TemporaryDirectory() as d:
    src = pathlib.Path(d) / 't.c'
    src.write_text(TEST)
    subprocess.run(['cc', '-std=gnu17', '-Wall', '-Werror', '-o', f'{d}/t', src], check=True)
    subprocess.run([f'{d}/t'], check=True)
