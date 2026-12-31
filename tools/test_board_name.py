#!/usr/bin/env python3
"""Names of a board nobody named: runs the production code of src/board_name.c
and keep_old_default_name() / load_printer_name() of src/airprint_esp.c with a
fake NVS. mDNS and the network are not emulated by this test.
"""
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
names = (root / 'src/board_name.c').read_text()
names = names[names.index('static char s_id[5]'):names.index('static void old_hostname_task(')]
printer = (root / 'src/airprint_esp.c').read_text()
printer = printer[printer.index('#define NAME_SEEN'):printer.index('static esp_err_t save_printer_name(')]

harness = r'''
#include <assert.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef int esp_err_t;
typedef const char *nvs_handle_t;
enum { ESP_OK, ESP_ERR_NVS_NOT_FOUND, NVS_READONLY, NVS_READWRITE, ESP_MAC_WIFI_SOFTAP };
#define HOSTNAME "phucan-print"
#define PRINTER_NAME "Phuc An Printer"
#define PRINTER_NAME_BEFORE "Canon LBP2900 ESP 32"
static uint8_t s_mac[6];
static int esp_read_mac(uint8_t *mac, int type) { memcpy(mac, s_mac, 6); return 0; }

static struct { char ns[16], key[16], val[80]; } nvs[8];
static char *find(const char *ns, const char *key, bool add)
{
    for (int i = 0; i < 8; i++) {
        if (add && !nvs[i].ns[0]) { strcpy(nvs[i].ns, ns); strcpy(nvs[i].key, key); }
        if (!strcmp(nvs[i].ns, ns) && !strcmp(nvs[i].key, key)) return nvs[i].val;
    }
    return NULL;
}
static int nvs_open(const char *ns, int mode, nvs_handle_t *h) { *h = ns; return ESP_OK; }
static void nvs_close(nvs_handle_t h) {}
static int nvs_commit(nvs_handle_t h) { return ESP_OK; }
static int nvs_set_str(nvs_handle_t h, const char *k, const char *v) { strcpy(find(h, k, true), v); return ESP_OK; }
static int nvs_get_str(nvs_handle_t h, const char *k, char *out, size_t *n)
{
    char *v = find(h, k, false);
    if (!v) return ESP_ERR_NVS_NOT_FOUND;
    *n = strlen(v) + 1;
    if (out) strcpy(out, v);
    return ESP_OK;
}
static int nvs_set_u8(nvs_handle_t h, const char *k, uint8_t v) { char s[4]; sprintf(s, "%d", v); return nvs_set_str(h, k, s); }
static int nvs_get_u8(nvs_handle_t h, const char *k, uint8_t *v)
{
    char *s = find(h, k, false);
    if (!s) return ESP_ERR_NVS_NOT_FOUND;
    *v = atoi(s);
    return ESP_OK;
}
static bool s_old_hostname;
static char s_name[64];
static void set_printer_name_buf(const char *n) { snprintf(s_name, sizeof(s_name), "%s", n); }
''' + names + printer + r'''
static void boot(const char *name, bool old_host)
{
    s_old_hostname = false;
    load_printer_name();
    if (strcmp(s_name, name) || s_old_hostname != old_host) {
        printf("got \"%s\" %d, expected \"%s\" %d\n", s_name, s_old_hostname, name, old_host);
        exit(1);
    }
}
static void fresh(void) { memset(nvs, 0, sizeof(nvs)); }
int main(void)
{
    s_mac[4] = 0x0f; s_mac[5] = 0xa2;
    assert(!strcmp(board_id(), "0FA2"));
    assert(!strcmp(board_hostname(), "phucan-print-0fa2"));
    assert(!strcmp(board_printer_name(), "Phuc An Printer 0FA2"));

    // new board: unique names, also after it joined the Wi-Fi
    fresh();
    boot("Phuc An Printer 0FA2", false);
    nvs_set_str("lbp2900", "ssid", "Tiem");
    boot("Phuc An Printer 0FA2", false);

    // on the Wi-Fi under RC4 to RC8, not named: keeps the old names
    fresh();
    nvs_set_u8("printer_cfg", "name_seen", 1);
    nvs_set_str("lbp2900", "ssid", "Tiem");
    boot("Phuc An Printer", true);
    boot("Phuc An Printer", true);
    // back to the default in Settings (the name is erased): the unique one
    strcpy(find("printer_cfg", "name", false), "");
    boot("Phuc An Printer 0FA2", true);

    // from before RC4: the edition's name
    fresh();
    nvs_set_str("lbp2900", "ssid", "Tiem");
    boot("Canon LBP2900 ESP 32", true);

    // the customer's own name stays; the Wi-Fi is not touched
    fresh();
    nvs_set_u8("printer_cfg", "name_seen", 1);
    nvs_set_str("lbp2900", "ssid", "Tiem");
    nvs_set_str("printer_cfg", "name", "May in ke toan");
    boot("May in ke toan", true);
    assert(!strcmp(find("lbp2900", "ssid", false), "Tiem"));

    // RC8 flashed but never set up: like a new board
    fresh();
    nvs_set_u8("printer_cfg", "name_seen", 1);
    boot("Phuc An Printer 0FA2", false);
    puts("board names: ok");
    return 0;
}
'''
with tempfile.TemporaryDirectory() as d:
    src = Path(d) / 't.c'
    src.write_text(harness)
    subprocess.run(['cc', '-Wall', '-Wno-unused-function', '-fsanitize=address,undefined', str(src), '-o', d + '/t'], check=True)
    subprocess.run([d + '/t'], check=True)
