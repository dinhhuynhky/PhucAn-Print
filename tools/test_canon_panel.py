#!/usr/bin/env python3
"""Paper key and lamp of the LBP2900: src/canon_panel.c and the panel part of
src/usb_printer.c, compiled against stubs. No USB stack, no real printer."""
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
usb = (ROOT / 'src/usb_printer.c').read_text()


def cut(start, end):
    a = usb.index(start)
    return usb[a:usb.index(end, a)]


CLAIM = cut('static bool claim_device(void)', '#if defined(PRINTSERVER_PROFILE_HP)')
PANEL = cut('#define PANEL_TIMEOUT_MS', 'esp_err_t usb_printer_wait_response')

STUB = r'''
#pragma once
#include <assert.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
typedef int esp_err_t; typedef uint32_t TickType_t; typedef int BaseType_t;
#define ESP_OK 0
#define ESP_FAIL -1
#define ESP_ERR_INVALID_STATE 0x103
#define ESP_ERR_TIMEOUT 0x107
#define ESP_ERR_INVALID_RESPONSE 0x108
#define pdPASS 1
#define pdMS_TO_TICKS(x) (x)
#define pdTICKS_TO_MS(x) (x)
#define MALLOC_CAP_SPIRAM 0
#define ESP_LOGI(t, ...) (logs++)
#define ESP_LOGW(t, ...) ((void)0)
#define esp_err_to_name(e) ""
extern int logs;
TickType_t xTaskGetTickCount(void);
void vTaskDelay(TickType_t);
int xTaskCreateWithCaps(void (*)(void *), const char *, int, void *, int, void *, int);
'''

USB_TEST = r'''
#include "stub.h"
#include "capt_panel.h"
#define TAG ""
#define portMAX_DELAY 0xffffffffu
#define OUT_XFER_COUNT 2
#define CANON_VID 0x04a9
#define RECOVERY_IDLE 0
#define USB_TRANSFER_STATUS_COMPLETED 0
#define USB_BM_REQUEST_TYPE_DIR_OUT 0
#define USB_BM_REQUEST_TYPE_TYPE_CLASS 0
#define USB_BM_REQUEST_TYPE_RECIP_INTERFACE 0
#define PRN_REQ_SOFT_RESET 2
#define ESP_RETURN_ON_ERROR(x, t, m) do { esp_err_t e_ = (x); if (e_) return e_; } while (0)
typedef struct { int num_bytes; } usb_transfer_t;
static struct {
    bool connected, gone, job_active, panel_active, panel_lamp, cancel, lbp2900, in_inflight, raw_wanted, raw_error;
    atomic_int recovery, out_inflight; int out_status, out_free, lock, raw_sem, client, intf; int ep_in, ep_out;
    struct { int vid, pid; } info; usb_transfer_t *fill; uint8_t raw[4096]; size_t raw_len;
} s_p = {.connected = true, .lbp2900 = true, .ep_in = 0x81, .ep_out = 1, .info = {0x04a9, 0x2676}};
int logs; static uint32_t now; static int locked, resets, aborts, step, panel_ends_at;
static const uint8_t *answer; static size_t answer_len, piece; static bool printing_waits;
TickType_t xTaskGetTickCount(void) { return now; }
void vTaskDelay(TickType_t t) { assert(!locked); now += t; if (panel_ends_at && now >= (uint32_t)panel_ends_at) s_p.panel_active = false; }
static bool usb_printer_connected(void) { return s_p.connected && !s_p.gone; }
static int job_check(void) { return s_p.cancel || s_p.gone ? ESP_ERR_INVALID_STATE : ESP_OK; }
static int uxQueueMessagesWaiting(int q) { return OUT_XFER_COUNT; }
static void xQueueSend(int q, void *x, int t) {}
static void xSemaphoreTake(int s, uint32_t t) { if (t == portMAX_DELAY) { assert(!locked); locked = 1; } else if (t) now += 5; }
static void xSemaphoreGive(int s) { assert(locked); locked = 0; }
static void usb_host_client_unblock(int c)
{   // the client task: one IN transfer
    assert(!locked && s_p.raw_wanted && s_p.panel_active);
    if (!answer) return;
    size_t n = answer_len < piece ? answer_len : piece;
    memcpy(s_p.raw + s_p.raw_len, answer, n);
    s_p.raw_len += n; answer += n; answer_len -= n; s_p.raw_wanted = false;
}
static int write_with_timeout(const uint8_t *d, size_t n, uint32_t limit) { assert(limit); step++; return ESP_OK; }
static int flush_with_timeout(uint32_t limit) { assert(limit); return printing_waits ? ESP_ERR_TIMEOUT : ESP_OK; }
static void abort_endpoint(int e) { aborts++; }
static int ctrl_request(int a, int req, int c, int d, int e, void *f, void *g) { assert(req == PRN_REQ_SOFT_RESET); resets++; return 0; }
''' + CLAIM + PANEL + r'''
static void give(const uint8_t *a, size_t n, size_t p) { answer = a; answer_len = n; piece = p; }
int main(void)
{
    uint8_t ok[84] = {0xa8, 0xa0, 84, 0}, lamp[6] = {0xa2, 0xe1, 6, 0}, wrong[6] = {0xa1, 0xa1, 6, 0};
    ok[4 + 11] = 1;
    capt_panel_status_t st;
    give(ok, 84, 64);                                   // a reply in two transfers
    assert(usb_printer_panel_status(&st) == ESP_OK && st.key == 0x100 && !s_p.panel_active && !resets);
    give(ok, 84, 3);                                    // even a split header
    assert(usb_printer_panel_status(&st) == ESP_OK && st.key == 0x100 && !resets);
    give(lamp, 6, 64);
    assert(usb_printer_panel_set_lamp(true) == ESP_OK && usb_printer_panel_lamp());
    // a job holds the printer: not one byte is sent
    step = 0; s_p.job_active = true;
    assert(usb_printer_panel_status(&st) == ESP_ERR_INVALID_STATE && step == 0);
    s_p.job_active = false; s_p.info.pid = 0x26da;      // another model: never
    assert(usb_printer_panel_status(&st) == ESP_ERR_INVALID_STATE && step == 0);
    s_p.info.pid = 0x2676;
    // no reply: gives up in about a second, resets the interface once
    give(NULL, 0, 64); uint32_t t = now;
    assert(usb_printer_panel_status(&st) == ESP_ERR_TIMEOUT && now - t < 1200 && resets == 1 && !s_p.panel_active);
    give(wrong, 6, 64);
    assert(usb_printer_panel_status(&st) == ESP_ERR_INVALID_RESPONSE && resets == 2);
    printing_waits = true;
    assert(usb_printer_panel_status(&st) == ESP_ERR_TIMEOUT && resets == 3);
    printing_waits = false;
    // a print arriving during an exchange waits for it, then gets the printer
    s_p.panel_active = true; panel_ends_at = now + 40;
    assert(claim_device() && s_p.job_active && !locked);
    s_p.job_active = false; s_p.panel_active = true; panel_ends_at = 0;
    assert(!claim_device() && !s_p.job_active && !locked);
    puts("USB panel exchange: split replies, busy, silence, wrong reply, waiting job");
}
'''

TASK_TEST = r'''
#include "stub.h"
#include <setjmp.h>
#include "canon_panel.c"
int logs; static uint32_t now; static jmp_buf done; static void (*task)(void *);
static bool panel = true, job, ap, lamp, restart; static esp_err_t answer; static int polls, armed, lamp_sets;
static uint32_t end; static bool (*key)(uint32_t);
TickType_t xTaskGetTickCount(void) { return now; }
void vTaskDelay(TickType_t t) { now += t; if (now >= end) longjmp(done, 1); }
int xTaskCreateWithCaps(void (*f)(void *), const char *n, int s, void *a, int p, void *h, int c) { assert(!task); task = f; return pdPASS; }
bool usb_printer_has_panel(void) { return panel; }
bool usb_printer_job_active(void) { return job; }
bool cloud_update_busy(void) { return false; }
bool wifi_setup_pending(void) { return false; }
bool wifi_setup_active(void) { return ap; }
bool airprint_printer_restart_required(void) { return restart; }
bool oled_wake(void) { return false; }
void cloud_update_arm(void) { armed++; ap = true; }
bool usb_printer_panel_lamp(void) { return lamp; }
esp_err_t usb_printer_panel_set_lamp(bool b) { lamp_sets++; if (!answer) lamp = b; return answer; }
esp_err_t usb_printer_panel_status(capt_panel_status_t *st) { polls++; memset(st, 0, sizeof *st); st->aux = key && key(now) ? 0x20 : 0; return answer; }
static uint32_t from; static int presses;
static bool taps(uint32_t t) { return t >= from && (t - from) / 600 < (uint32_t)presses && (t - from) % 600 < 300; }
static void run(uint32_t ms) { end = now + ms; polls = armed = lamp_sets = 0; if (!setjmp(done)) task(NULL); }
int main(void)
{
    panel = false; canon_panel_start(); assert(!task);
    panel = true; canon_panel_start(); canon_panel_start(); assert(task);
    key = taps; from = now + 5000; presses = 4; run(15000); assert(polls > 100 && !armed && !lamp);
    from = now + 5000; presses = 5; run(15000); assert(armed == 1 && lamp && lamp_sets == 1);
    ap = false; from = 0; presses = 0; run(5000); assert(!lamp && lamp_sets == 1);
    job = true; from = now + 5000; presses = 5; run(15000); assert(!polls && !armed);
    job = false; restart = true; run(5000); assert(!polls); restart = false;
    answer = ESP_ERR_INVALID_STATE; run(5000); assert(polls > 10);     // busy: keeps trying
    answer = ESP_ERR_TIMEOUT; run(20000); assert(polls == 1);          // silent: asked once
    logs = 0; answer = ESP_OK; from = now; presses = 1000000; run(200000);
    assert(logs <= LOG_CHANGES + 100);
    puts("canon_panel task: 5 presses, lamp, jobs untouched, silent printer asked once");
}
'''

PROBE_TEST = r'''
#include "stub.h"
#include <setjmp.h>
#undef ESP_LOGI
#undef ESP_LOGW
static char text[200000];
#define NOTE(t, ...) (snprintf(text + strlen(text), 400, __VA_ARGS__), strcat(text, "\n"))
#define ESP_LOGI NOTE
#define ESP_LOGW NOTE
#define vTaskDeleteWithCaps(x) longjmp(done, 1)
static jmp_buf done;
#include "capt_counter_probe.c"
int logs; static uint32_t now, end; static bool job; static void (*task)(void *);
static int sent[3], ids, silent_from = 99, no_total, dead; static uint32_t pages = 1000; static bool status_dead;
TickType_t xTaskGetTickCount(void) { return now; }
void vTaskDelay(TickType_t t)
{
    now += t; job = now % 60000 >= 40000 && now % 60000 < 45000;
    if (now % 60000 == 44900) pages += 3;
    if (now > end) longjmp(done, 2);
}
int xTaskCreateWithCaps(void (*f)(void *), const char *n, int s, void *a, int p, void *h, int c) { task = f; return pdPASS; }
bool usb_printer_connected(void) { return true; }
bool usb_printer_job_active(void) { return job; }
bool usb_printer_is_canon_capt(void) { return true; }
bool cloud_update_busy(void) { return false; }
bool wifi_setup_pending(void) { return false; }
bool airprint_printer_restart_required(void) { return false; }
esp_err_t usb_printer_capt_query(const uint8_t *q, size_t n, uint8_t *r, size_t cap, size_t *got)
{
    assert(!job && n == q[2] && !q[3]);
    uint16_t cmd = q[0] | q[1] << 8;
    static int busy; if (++busy % 7 == 0) return ESP_ERR_INVALID_STATE;
    memset(r, 0, cap); memcpy(r, q, 2); *got = 12; r[2] = 12;
    if (cmd == 0xA0A8) { sent[0]++; assert(n == 4); return status_dead && sent[1] ? ESP_ERR_TIMEOUT : ESP_OK; }
    if (cmd == 0xA3A3) { sent[1]++; assert(n == 6 && q[4] < 16); if (q[4] >= silent_from) return ESP_ERR_TIMEOUT;
        if (q[4] == 2) { r[8] = pages; r[9] = pages >> 8; } return ESP_OK; }
    assert(cmd == 0xA0A5 && n == 4); sent[2]++; return no_total ? ESP_ERR_TIMEOUT : ESP_OK;
}
static int run(void) { now = 0; end = 3600000; text[0] = 0; job = false; memset(sent, 0, sizeof sent); int r = setjmp(done); if (!r) task(NULL); return r; }
int main(void)
{
    capt_counter_probe_start(); capt_counter_probe_start();
    assert(run() == 1 && sent[0] == 6 && sent[1] == 96 && sent[2] == 6);
    assert(strstr(text, "counter #2: 1003, was 1000") && strstr(text, "A3A3 answered, A0A5 answered"));
    silent_from = 0; no_total = 1;
    assert(run() == 1 && sent[1] == 1 && sent[2] == 1 && strstr(text, "A3A3 no answer, A0A5 no answer"));
    status_dead = true;                 // the printer stops answering: nothing more is sent
    assert(run() == 1 && sent[1] == 1 && sent[2] == 0);
    puts("counter trial: reads only while idle, 6 rounds, a silent command is sent once, stops when the printer is silent");
}
'''

with tempfile.TemporaryDirectory() as tmp:
    d = pathlib.Path(tmp)
    (d / 'freertos').mkdir()
    (d / 'stub.h').write_text(STUB)
    for h in ('esp_heap_caps.h', 'esp_log.h', 'esp_err.h', 'airprint.h', 'cloud_update.h', 'oled.h', 'wifi.h',
              'freertos/FreeRTOS.h', 'freertos/task.h', 'freertos/idf_additions.h'):
        (d / h).write_text('#include "stub.h"\nbool cloud_update_busy(void); void cloud_update_arm(void);'
                           'bool wifi_setup_pending(void); bool wifi_setup_active(void); bool oled_wake(void);'
                           'bool airprint_printer_restart_required(void);\n')
    (d / 'usb.c').write_text(USB_TEST)
    # the real canon_panel.c, next to the stubs so that they win over src/
    (d / 'canon_panel.c').write_text((ROOT / 'src/canon_panel.c').read_text())
    (d / 'canon_panel.h').write_text((ROOT / 'src/canon_panel.h').read_text())
    (d / 'usb_printer.h').write_text((ROOT / 'src/usb_printer.h').read_text())
    (d / 'task.c').write_text(TASK_TEST)
    (d / 'probe.c').write_text(PROBE_TEST)
    for f in ('capt_counter_probe.c', 'capt_counter_probe.h'):
        (d / f).write_text((ROOT / 'src' / f).read_text())
    for name in ('usb', 'task', 'probe'):
        subprocess.run(['cc', '-g', *(['-DCAPT_COUNTER_PROBE'] if name == 'probe' else []), '-Wall', '-Wno-unused', '-fsanitize=address,undefined', '-I', str(d),
                        '-I', str(ROOT / 'components/capt/include'), '-I', str(ROOT / 'components/capt/vendor'),
                        str(d / f'{name}.c'), str(ROOT / 'components/capt/capt_panel.c'), '-o', str(d / name)],
                       check=True)
        subprocess.run([str(d / name)], check=True, timeout=60)
