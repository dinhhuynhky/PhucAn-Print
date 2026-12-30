#include "bridge_esp.h"

#ifdef PRINTSERVER_PROFILE_BRIDGE

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "airprint_esp.h"
#include "bridge_page.h"
#include "cJSON.h"
#include "cloud_update.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "mdns.h"
#include "nvs.h"
#include "print_bridge.h"
#include "wifi.h"

static const char *TAG = "bridge";

#define IPP_PORT 631
#define RAW_PORT 9100
#define ASK_AGAIN_OK_S 60
#define ASK_AGAIN_BAD_S 10

typedef enum { ST_UNSET, ST_CHECKING, ST_OK, ST_UNREACHABLE, ST_NOT_IPP } state_t;
static const char *const STATE_NAMES[] = {"unset", "checking", "ok", "unreachable", "not_ipp"};

static SemaphoreHandle_t s_lock;        // everything below
static print_bridge_target_t s_target;
static print_bridge_info_t s_info;      // of the last answer
static bool s_known;                    // s_info is from this target
static state_t s_state = ST_UNSET;
static char s_shown_name[64];           // as announced
static TaskHandle_t s_task;

static void lock(void) { xSemaphoreTake(s_lock, portMAX_DELAY); }
static void unlock(void) { xSemaphoreGive(s_lock); }

static void load_target(print_bridge_target_t *t)
{
    char text[72] = "";
    size_t len = sizeof(text);
    nvs_handle_t h;
    memset(t, 0, sizeof(*t));
    if (nvs_open("bridge", NVS_READONLY, &h) != ESP_OK)
        return;
    if (nvs_get_str(h, "printer", text, &len) != ESP_OK || !print_bridge_parse_target(text, t))
        memset(t, 0, sizeof(*t));
    nvs_close(h);
}

static void target_text(const print_bridge_target_t *t, char *buf, size_t n)
{
    if (!t->host[0])
        buf[0] = 0;
    else if (t->port == IPP_PORT)
        snprintf(buf, n, "%s", t->host);
    else
        snprintf(buf, n, "%s:%u", t->host, t->port);
}

static esp_err_t save_target(const print_bridge_target_t *t)
{
    char text[72];
    nvs_handle_t h;
    target_text(t, text, sizeof(text));
    esp_err_t err = nvs_open("bridge", NVS_READWRITE, &h);
    if (err != ESP_OK)
        return err;
    err = nvs_set_str(h, "printer", text);
    if (err == ESP_OK)
        err = nvs_commit(h);
    nvs_close(h);
    return err;
}

static bool same_printer(const print_bridge_info_t *a, const print_bridge_info_t *b)
{
    return !strcmp(a->path, b->path) && !strcmp(a->make_model, b->make_model) && !strcmp(a->uuid, b->uuid) &&
           !strcmp(a->pdl, b->pdl) && !strcmp(a->urf, b->urf) && a->color == b->color && a->duplex == b->duplex;
}

static void ask_task(void *arg)
{
    print_bridge_info_t *now = malloc(sizeof(*now));
    if (!now) {
        ESP_LOGE(TAG, "no memory");
        vTaskDelete(NULL);
        return;
    }
    for (;;) {
        lock();
        print_bridge_target_t t = s_target;
        state_t before = s_state;
        unlock();
        print_bridge_stats_t st;
        print_bridge_get_stats(&st);
        // A printer that takes one connection at a time would look switched
        // off while it prints: a job in progress is proof enough.
        if (t.host[0] && wifi_connected() && !(before == ST_OK && st.open > 0)) {
            print_bridge_result_t r = print_bridge_probe(&t, now);
            lock();
            bool current = !strcmp(t.host, s_target.host) && t.port == s_target.port;
            bool announce = false;
            if (current) {
                s_state = r == PRINT_BRIDGE_OK ? ST_OK : r == PRINT_BRIDGE_NOT_IPP ? ST_NOT_IPP : ST_UNREACHABLE;
                if (r == PRINT_BRIDGE_OK) {
                    announce = !s_known || !same_printer(now, &s_info);
                    s_info = *now;
                    s_known = true;
                }
            }
            unlock();
            if (announce)
                airprint_esp_reannounce();
        }
        lock();
        int wait = s_state == ST_OK ? ASK_AGAIN_OK_S : ASK_AGAIN_BAD_S;
        unlock();
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS((wifi_connected() ? wait : 2) * 1000));
    }
}

esp_err_t bridge_esp_start(void)
{
    s_lock = xSemaphoreCreateMutex();
    if (!s_lock)
        return ESP_ERR_NO_MEM;
    load_target(&s_target);
    s_state = s_target.host[0] ? ST_CHECKING : ST_UNSET;
    print_bridge_set_target(&s_target);
    if (print_bridge_start(IPP_PORT, RAW_PORT) != 0)
        return ESP_FAIL;
    return xTaskCreate(ask_task, "bridge_ask", 6144, NULL, 3, &s_task) == pdPASS ? ESP_OK : ESP_ERR_NO_MEM;
}

bool bridge_esp_ready(void)
{
    if (!s_lock)
        return false;
    lock();
    bool ok = s_state == ST_OK;
    unlock();
    return ok;
}

bool bridge_esp_busy(void)
{
    // phones keep a connection open for a while after printing; one that has
    // moved a document's worth of bytes since the last look is a job
    static uint64_t last;
    static TickType_t at, active;
    static bool busy;
    print_bridge_stats_t st;
    if (!s_lock)
        return false;
    lock();
    TickType_t now = xTaskGetTickCount();
    if (now - at < pdMS_TO_TICKS(500)) {
        bool same = busy;
        unlock();
        return same;
    }
    at = now;
    print_bridge_get_stats(&st);
    if (st.to_printer - last > 16384)
        active = now;
    last = st.to_printer;
    busy = active && st.open > 0 && now - active < pdMS_TO_TICKS(3000);
    bool result = busy;
    unlock();
    return result;
}

void bridge_esp_status(airprint_status_t *st)
{
    st->connected = bridge_esp_ready();
    snprintf(st->message, sizeof(st->message), "%s", st->connected ? "" : "Chưa nối được với máy in trong mạng.");
}

// Cuts at a whole UTF-8 character; a DNS-SD name has at most 63 bytes
static void trim_utf8(char *s, size_t max)
{
    if (strlen(s) <= max)
        return;
    while (max && ((unsigned char)s[max] & 0xc0) == 0x80)
        max--;
    s[max] = 0;
}

esp_err_t bridge_esp_announce(const char *hostname, const char *custom_name, const char *board_uuid)
{
    if (!s_lock)
        return ESP_OK;
    print_bridge_info_t *in = malloc(sizeof(*in));
    if (!in)
        return ESP_ERR_NO_MEM;
    lock();
    bool known = s_known;
    *in = s_info;
    unlock();
    if (!known) {
        free(in);
        return ESP_OK;
    }
    char name[64], product[80], adminurl[96];
    if (custom_name[0]) {
        snprintf(name, sizeof(name), "%s", custom_name);
    } else {
        char model[96];
        snprintf(model, sizeof(model), "%s", in->make_model);
        trim_utf8(model, 48);
        snprintf(name, sizeof(name), "%.48s Phúc An", model);
    }
    snprintf(product, sizeof(product), "(%.64s)", in->make_model);
    snprintf(adminurl, sizeof(adminurl), "http://%s.local/", hostname);
    const char *uuid = in->uuid[0] ? in->uuid : board_uuid;
    // As the printer describes itself: phones compare this with its IPP answers
    mdns_txt_item_t txt[] = {
        {"txtvers", "1"},
        {"qtotal", "1"},
        {"rp", in->path[1] ? in->path + 1 : ""},
        {"ty", in->make_model},
        {"product", product},
        {"note", ""},
        {"adminurl", adminurl},
        {"priority", "50"},
        {"pdl", in->pdl},
        {"UUID", uuid},
        {"Color", in->color ? "T" : "F"},
        {"Duplex", in->duplex ? "T" : "F"},
        {"kind", "document"},
        {"air", "none"},
        {"URF", in->urf},           // last: left out for a printer without AirPrint
    };
    size_t n = sizeof(txt) / sizeof(txt[0]) - (in->urf[0] ? 0 : 1);
    esp_err_t err = mdns_service_add(name, "_ipp", "_tcp", IPP_PORT, txt, n);
    if (err == ESP_OK) {
        if (in->urf[0])
            mdns_service_subtype_add_for_host(name, "_ipp", "_tcp", NULL, "_universal");
        mdns_service_subtype_add_for_host(name, "_ipp", "_tcp", NULL, "_print");
        lock();
        snprintf(s_shown_name, sizeof(s_shown_name), "%s", name);
        unlock();
        ESP_LOGI(TAG, "announced \"%s\" for %s", name, in->make_model);
    }
    free(in);
    return err;
}

static void reply(airprint_http_t *h, const char *status, cJSON *j)
{
    char *s = j ? cJSON_PrintUnformatted(j) : NULL;
    if (s)
        airprint_http_send_ex(h, status, "application/json", "Cache-Control: no-store\r\n", s, strlen(s));
    else
        airprint_http_send(h, "500 Internal Server Error", "text/plain", "No memory", 9);
    free(s);
    cJSON_Delete(j);
}

static void message(airprint_http_t *h, const char *status, const char *text)
{
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "message", text);
    reply(h, status, j);
}

static void set_printer(airprint_http_t *h)
{
    char body[200];
    int n = airprint_http_read_body(h, body, sizeof(body) - 1);
    if (n <= 0 || n >= (int)sizeof(body) - 1) {
        message(h, "400 Bad Request", "Dữ liệu không hợp lệ.");
        return;
    }
    cJSON *j = cJSON_ParseWithLength(body, (size_t)n);
    cJSON *v = cJSON_GetObjectItemCaseSensitive(j, "printer");
    print_bridge_target_t t;
    bool ok = cJSON_IsString(v) && print_bridge_parse_target(v->valuestring, &t);
    cJSON_Delete(j);
    char own[24];
    if (ok && wifi_get_ip(own, sizeof(own)) && !strcmp(own, t.host)) {
        message(h, "400 Bad Request", "Đây là địa chỉ của mạch này. Hãy nhập địa chỉ của máy in.");
        return;
    }
    if (!ok) {
        message(h, "400 Bad Request", "Địa chỉ IP không đúng. Ví dụ: 192.168.1.50");
        return;
    }
    lock();
    bool same = !strcmp(t.host, s_target.host) && t.port == s_target.port;
    bool set = s_target.host[0] != 0;
    unlock();
    // Otherwise anyone on this Wi-Fi could point the bridge at another device
    if (set && !same && !cloud_update_allowed()) {
        message(h, "403 Forbidden", "Để đổi máy in, giữ nút BOOT trên mạch 5 giây rồi bấm lưu lại.");
        return;
    }
    if (!same && save_target(&t) != ESP_OK) {
        message(h, "500 Internal Server Error", "Không lưu được địa chỉ.");
        return;
    }
    lock();
    s_target = t;
    s_state = ST_CHECKING;
    if (!same)
        s_known = false;
    unlock();
    print_bridge_set_target(&t);
    if (!same)
        airprint_esp_reannounce();      // the old printer is gone from the lists
    if (s_task)
        xTaskNotifyGive(s_task);
    message(h, "200 OK", "Đã lưu.");
}

bool bridge_esp_http(airprint_http_t *h, const char *method, const char *path)
{
    size_t len = strcspn(path, "?");
    bool get = !strcmp(method, "GET");
    if (get && len == 1 && path[0] == '/') {
        airprint_http_send_ex(h, "200 OK", "text/html; charset=utf-8", "Cache-Control: no-cache\r\n", BRIDGE_PAGE,
                              sizeof(BRIDGE_PAGE) - 1);
        return true;
    }
    if (strlen("/api/bridge") != len || strncmp(path, "/api/bridge", len))
        return false;
    if (!s_lock) {
        message(h, "503 Service Unavailable", "Mạch đang khởi động.");
        return true;
    }
    if (!strcmp(method, "POST")) {
        set_printer(h);
        return true;
    }
    if (!get) {
        message(h, "405 Method Not Allowed", "Chỉ hỗ trợ GET/POST.");
        return true;
    }
    print_bridge_stats_t st;
    print_bridge_get_stats(&st);
    char text[72];
    cJSON *j = cJSON_CreateObject();
    lock();
    target_text(&s_target, text, sizeof(text));
    cJSON_AddStringToObject(j, "printer", text);
    cJSON_AddStringToObject(j, "state", STATE_NAMES[s_state]);
    cJSON_AddStringToObject(j, "model", s_known ? s_info.make_model : "");
    cJSON_AddBoolToObject(j, "airprint", s_known && s_info.urf[0]);
    cJSON_AddStringToObject(j, "name", s_known ? s_shown_name : "");
    unlock();
    cJSON_AddNumberToObject(j, "open", st.open);
    cJSON_AddNumberToObject(j, "total", st.total);
    cJSON_AddNumberToObject(j, "failed", st.failed);
    cJSON_AddNumberToObject(j, "bytes", (double)st.to_printer);
    reply(h, "200 OK", j);
    return true;
}

#endif
