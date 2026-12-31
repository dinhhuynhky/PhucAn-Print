#include "device_report.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "activation.h"
#include "brand.h"
#include "cJSON.h"
#include "cloud_update.h"
#include "esp_app_desc.h"
#include "esp_crt_bundle.h"
#include "esp_http_client.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "nvs.h"
#include "print_job.h"
#include "usb_printer.h"
#include "wifi.h"

#define FIRST_S 60          // after the start: the update check comes first
#define EVERY_S 3600
#define EVERY_DEV_S 600     // a board on the dev channel follows the page faster
#define RETRY_S 900         // the server did not answer

// On from the start (the shop's choice, 31/12/2026). TOLD is only that the web UI has not been
// answered yet, so it still shows the note that the board reports. OFF stays off.
#define TERMS 2             // 2: also the LAN address, for the page that finds boards. Raise it when more is sent:
                            // the web UI then shows its note again, also on boards that had agreed
typedef enum { TOLD = 0, ON = 1, OFF = 2 } report_mode_t;

static const char *TAG = "report";
static volatile uint8_t s_mode;
static volatile int64_t s_sent_at = -1;     // us since the start, -1 = not yet
static volatile bool s_failed;
static char s_token[33];                    // new after an erase: the server sees a board set up again
static bool (*s_online)(void);
static TaskHandle_t s_task;

bool device_report_available(void) { return DEVICE_SERVER_URL[0] != 0; }

static esp_err_t save_u8(const char *key, uint8_t v)
{
    nvs_handle_t h;
    esp_err_t err = nvs_open("report", NVS_READWRITE, &h);
    if (err != ESP_OK)
        return err;
    err = nvs_set_u8(h, key, v);
    if (err == ESP_OK)
        err = nvs_set_u8(h, "terms", TERMS);
    if (err == ESP_OK)
        err = nvs_commit(h);
    nvs_close(h);
    return err;
}

static bool load(void)
{
    nvs_handle_t h;
    if (nvs_open("report", NVS_READWRITE, &h) != ESP_OK) {
        s_mode = OFF;       // it may have been turned off
        return false;
    }
    uint8_t mode = TOLD;
    uint8_t terms = 1;
    nvs_get_u8(h, "terms", &terms);
    if (nvs_get_u8(h, "mode", &mode) == ESP_OK && mode <= OFF)
        s_mode = mode == ON && terms < TERMS ? TOLD : mode;
    size_t len = sizeof(s_token);
    bool ok = nvs_get_str(h, "token", s_token, &len) == ESP_OK && len == sizeof(s_token);
    if (!ok) {
        uint8_t raw[16];
        esp_fill_random(raw, sizeof(raw));      // Wi-Fi is up: true random numbers
        for (int i = 0; i < 16; i++)
            snprintf(s_token + 2 * i, 3, "%02x", raw[i]);
        ok = nvs_set_str(h, "token", s_token) == ESP_OK && nvs_commit(h) == ESP_OK;
    }
    nvs_close(h);
    return ok;
}

// Everything that leaves the board. Keep the list in web/src/views/ReportView.svelte
// and docs/MANAGE.md the same.
static char *payload(bool with_token)
{
    cJSON *j = cJSON_CreateObject();
    cJSON_AddStringToObject(j, "id", activation_id());
    cJSON_AddStringToObject(j, "version", esp_app_get_description()->version);
    cJSON_AddStringToObject(j, "profile", APP_PROFILE);
    cJSON_AddNumberToObject(j, "pages", print_job_pages());
    char ip[24];
    if (wifi_get_ip(ip, sizeof(ip)))
        cJSON_AddStringToObject(j, "ip", ip);
    if (with_token)
        cJSON_AddStringToObject(j, "token", s_token);
    char *s = cJSON_PrintUnformatted(j);
    cJSON_Delete(j);
    return s;
}

static bool send_report(void)
{
    char *body = payload(true);
    if (!body)
        return false;
    esp_http_client_config_t cfg = {
        .url = DEVICE_SERVER_URL "/v1/ping",
        .method = HTTP_METHOD_POST,
        .crt_bundle_attach = esp_crt_bundle_attach,
        .timeout_ms = 10000,
        .disable_auto_redirect = true,
    };
    esp_http_client_handle_t c = esp_http_client_init(&cfg);
    bool ok = false;
    char reply[512];
    int n = 0;
    if (c) {
        int len = (int)strlen(body);
        esp_http_client_set_header(c, "Content-Type", "application/json");
        if (esp_http_client_open(c, len) == ESP_OK && esp_http_client_write(c, body, len) == len &&
            esp_http_client_fetch_headers(c) >= 0) {
            ok = esp_http_client_get_status_code(c) == 200;
            n = ok ? esp_http_client_read_response(c, reply, sizeof(reply) - 1) : 0;
        }
        esp_http_client_cleanup(c);
    }
    free(body);
    if (ok && n > 0) {
        cJSON *j = cJSON_ParseWithLength(reply, (size_t)n);
        cJSON *channel = cJSON_GetObjectItemCaseSensitive(j, "channel");
        cJSON *profile = cJSON_GetObjectItemCaseSensitive(j, "profile");
        cJSON *edition = cJSON_GetObjectItemCaseSensitive(j, "edition");
        if (cJSON_IsString(channel))
            cloud_update_target(!strcmp(channel->valuestring, "dev"), cJSON_GetStringValue(profile), cJSON_GetStringValue(edition));
        // a code the shop made for this board: it is checked like one typed in
        cJSON *code = cJSON_GetObjectItemCaseSensitive(j, "code");
        if (!activation_active() && cJSON_IsString(code) && activation_enter(code->valuestring) != 0)
            ESP_LOGW(TAG, "the server's activation code is not for this board");
        cJSON_Delete(j);
    }
    return ok;
}

static void report_task(void *arg)
{
    while (!s_online())
        vTaskDelay(pdMS_TO_TICKS(2000));
    if (!load())
        ESP_LOGW(TAG, "settings not readable");
    int64_t due = esp_timer_get_time() + FIRST_S * 1000000LL;
    char last[24] = "", ip[24];
    for (;;) {
        // turning it on in the web UI wakes the task: the first report goes at once
        if (ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(5000)))
            due = 0;
        if (last[0] && wifi_get_ip(ip, sizeof(ip)) && strcmp(ip, last) != 0)
            due = 0;        // another address: the page that finds boards must not give the old one
        if (s_mode == OFF || esp_timer_get_time() < due || !s_online() || usb_printer_job_active() || cloud_update_busy())
            continue;
        if (!wifi_get_ip(last, sizeof(last)))
            last[0] = 0;
        bool ok = send_report();
        s_failed = !ok;
        if (ok)
            s_sent_at = esp_timer_get_time();
        ESP_LOGI(TAG, "%s", ok ? "reported to the shop's server" : "the shop's server did not answer");
        due = esp_timer_get_time() + (!ok ? RETRY_S : cloud_update_dev() ? EVERY_DEV_S : EVERY_S) * 1000000LL;
    }
}

void device_report_agreed(void)
{
    uint8_t mode = TOLD;
    nvs_handle_t h;
    if (!device_report_available() || nvs_open("report", NVS_READWRITE, &h) != ESP_OK)
        return;
    nvs_get_u8(h, "mode", &mode);
    if (mode != OFF && nvs_set_u8(h, "mode", ON) == ESP_OK && nvs_set_u8(h, "terms", TERMS) == ESP_OK && nvs_commit(h) == ESP_OK)
        s_mode = ON;
    nvs_close(h);
}

void device_report_now(void)
{
    if (s_task && s_mode != OFF)
        xTaskNotifyGive(s_task);
}

void device_report_start(bool (*online)(void))
{
    if (!device_report_available() || s_task)
        return;
    s_online = online;
    xTaskCreate(report_task, "report", 6144, NULL, 1, &s_task);
}

bool device_report_http(airprint_http_t *h, const char *method, const char *path)
{
    if (strcmp(path, "/api/report") != 0)
        return false;
    const char *status = "200 OK";
    if (!strcmp(method, "POST")) {
        char body[64];
        int n = airprint_http_read_body(h, body, sizeof(body) - 1);
        cJSON *j = n > 0 ? cJSON_ParseWithLength(body, (size_t)n) : NULL;
        cJSON *on = cJSON_GetObjectItemCaseSensitive(j, "enabled");
        bool good = cJSON_IsBool(on) && device_report_available() && s_task;
        uint8_t mode = cJSON_IsTrue(on) ? ON : OFF;
        cJSON_Delete(j);
        if (!good) {
            status = "400 Bad Request";
        } else if (save_u8("mode", mode) != ESP_OK) {
            status = "500 Internal Server Error";
        } else {
            s_mode = mode;
            if (mode == ON)
                xTaskNotifyGive(s_task);
            else
                cloud_update_target(false, NULL, NULL);     // the shop could not call it back from dev
        }
    }
    cJSON *j = cJSON_CreateObject();
    cJSON_AddBoolToObject(j, "available", device_report_available());
    if (device_report_available()) {
        cJSON_AddStringToObject(j, "mode", s_mode == ON ? "on" : s_mode == OFF ? "off" : "told");
        cJSON_AddStringToObject(j, "server", DEVICE_SERVER_URL);
        cJSON_AddBoolToObject(j, "failed", s_failed);
        if (s_sent_at >= 0)
            cJSON_AddNumberToObject(j, "sentAgo", (double)((esp_timer_get_time() - s_sent_at) / 1000000));
        char *p = payload(false);
        cJSON_AddItemToObject(j, "sends", cJSON_Parse(p));
        free(p);
    }
    char *s = cJSON_PrintUnformatted(j);
    if (s)
        airprint_http_send_ex(h, status, "application/json", "Cache-Control: no-store\r\n", s, strlen(s));
    else
        airprint_http_send(h, "500 Internal Server Error", "text/plain", "No memory", 9);
    free(s);
    cJSON_Delete(j);
    return true;
}
