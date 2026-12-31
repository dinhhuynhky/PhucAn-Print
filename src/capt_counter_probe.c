// Which command returns the lifetime page count of a Canon CAPT printer is not
// published. Two commands of the family are named as reading counters; whether
// an LBP2900 answers them is what this finds out, on an LBP2900 and an LBP3300
// only. Remove it, or show the count, once a real printer has answered.
//
// Only requests that read are sent, only while the printer is idle:
//   A0A8  status, known to work: shows that the printer still answers
//   A3A3  "get counter", one byte of counter number (the LBP3300 has it)
//   A0A5  "get total counter": not seen in use, so it goes last
// A command that gets no answer is not sent again before the next restart.
// The round repeats after a print: the counter that grew by the number of
// printed pages is the page count.
#include "capt_counter_probe.h"

#include <stdatomic.h>
#include <stdbool.h>
#include <stdio.h>
#include <string.h>

#include "airprint.h"
#include "cloud_update.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/idf_additions.h"
#include "freertos/task.h"
#include "usb_printer.h"
#include "wifi.h"

static const char *TAG = "capt_counter";

#define SETTLE_MS 8000      // the engine has stopped, the Paper key task has logged
#define ROUNDS 6            // the first, then after each of 5 prints
#define COUNTERS 16

enum { CMD_STATUS = 0xA0A8, CMD_COUNTER = 0xA3A3, CMD_TOTAL = 0xA0A5 };

static bool idle(void)
{
    return usb_printer_connected() && !usb_printer_job_active() && !cloud_update_busy() && !wifi_setup_pending() &&
           !airprint_printer_restart_required();
}

// Sends one request and logs the reply. ESP_ERR_INVALID_STATE: a job was faster.
static esp_err_t ask(uint16_t cmd, int id, uint8_t *reply, size_t cap, size_t *got)
{
    uint8_t req[6] = {cmd & 0xff, cmd >> 8, id < 0 ? 4 : 6, 0, id < 0 ? 0 : (uint8_t)id, 0};
    esp_err_t err = ESP_ERR_INVALID_STATE;
    for (int i = 0; i < 20 && err == ESP_ERR_INVALID_STATE && idle(); i++) {
        if (i)
            vTaskDelay(pdMS_TO_TICKS(50));      // the Paper key task is asking
        err = usb_printer_capt_query(req, req[2], reply, cap, got);
    }
    char name[16], hex[2 * 80 + 1] = "";
    snprintf(name, sizeof(name), id < 0 ? "%04X" : "%04X #%d", cmd, id);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "%s: no usable answer (%s)", name, esp_err_to_name(err));
        return err;
    }
    for (size_t i = 0; i < *got && i < 80; i++)
        snprintf(hex + 2 * i, 3, "%02x", reply[i]);
    ESP_LOGI(TAG, "%s: %u bytes %s", name, (unsigned)*got, hex);
    return ESP_OK;
}

static void probe_task(void *arg)
{
    static uint8_t reply[512];
    static uint32_t last[COUNTERS];
    static bool known[COUNTERS];
    bool counter = true, total = true;
    size_t got;
    for (int round = 1; round <= ROUNDS && (counter || total); round++) {
        // the first round after a connection, the others after a print
        for (bool printed = round == 1; !printed; vTaskDelay(pdMS_TO_TICKS(100)))
            printed = usb_printer_job_active();
        for (int quiet = 0; quiet < SETTLE_MS; quiet = idle() ? quiet + 100 : 0)
            vTaskDelay(pdMS_TO_TICKS(100));

        ESP_LOGI(TAG, "round %d", round);
        esp_err_t err = ask(CMD_STATUS, -1, reply, sizeof(reply), &got);
        if (err == ESP_ERR_INVALID_STATE)
            continue;
        if (err != ESP_OK)
            break;
        for (int id = 0; counter && id < COUNTERS; id++) {
            err = ask(CMD_COUNTER, id, reply, sizeof(reply), &got);
            if (err != ESP_OK) {
                counter = err == ESP_ERR_INVALID_STATE;
                break;
            }
            if (got < 12)
                continue;
            uint32_t v = reply[8] | reply[9] << 8 | reply[10] << 16 | (uint32_t)reply[11] << 24;
            if (known[id] && v != last[id])
                ESP_LOGI(TAG, "counter #%d: %lu, was %lu", id, (unsigned long)v, (unsigned long)last[id]);
            else if (v)
                ESP_LOGI(TAG, "counter #%d: %lu", id, (unsigned long)v);
            last[id] = v;
            known[id] = true;
        }
        if (err != ESP_OK && err != ESP_ERR_INVALID_STATE)
            err = ask(CMD_STATUS, -1, reply, sizeof(reply), &got);
        if (err == ESP_ERR_INVALID_STATE)
            continue;
        if (err != ESP_OK)
            break;
        if (total) {
            err = ask(CMD_TOTAL, -1, reply, sizeof(reply), &got);
            total = err == ESP_OK || err == ESP_ERR_INVALID_STATE;
            if (!total && ask(CMD_STATUS, -1, reply, sizeof(reply), &got) != ESP_OK)
                break;
        }
    }
    ESP_LOGI(TAG, "finished: A3A3 %s, A0A5 %s", counter ? "answered" : "no answer", total ? "answered" : "no answer");
    vTaskDeleteWithCaps(NULL);
}

void capt_counter_probe_start(void)
{
    static atomic_bool started;
    if (!usb_printer_has_counters() || atomic_exchange(&started, true))
        return;
    if (xTaskCreateWithCaps(probe_task, "capt_counter", 4096, NULL, 2, NULL, MALLOC_CAP_SPIRAM) != pdPASS) {
        ESP_LOGW(TAG, "cannot start the task");
        atomic_store(&started, false);
    }
}
