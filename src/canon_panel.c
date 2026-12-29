// 5 presses of the Paper key while the printer is idle open the setup Wi-Fi,
// like holding BOOT for 5 s; saved Wi-Fi is kept. The Paper lamp blinks while
// the setup Wi-Fi is open. The green lamp has no known USB command.
//
// The key's status bits are only known from inside a job (captdriver). Every
// change of the status words is logged, so /diagnostics.txt from a real
// printer shows what the key does while idle.
#include "canon_panel.h"

#include <stdatomic.h>
#include <stdbool.h>
#include <string.h>

#include "airprint.h"
#include "cloud_update.h"
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/idf_additions.h"
#include "freertos/task.h"
#include "oled.h"
#include "usb_printer.h"
#include "wifi.h"

static const char *TAG = "canon_panel";

#define POLL_MS 100
#define SETTLE_MS 3000      // after a job or a reconnect the engine still turns
#define LOG_CHANGES 60      // per connection: the log ring is shared

static void panel_task(void *arg)
{
    capt_panel_presses_t presses;
    capt_panel_status_t last = {0};
    bool logged = false, off = false;
    int changes = 0;
    TickType_t busy_at = xTaskGetTickCount();
    capt_panel_presses_reset(&presses);
    while (1) {
        vTaskDelay(pdMS_TO_TICKS(POLL_MS));
        TickType_t now = xTaskGetTickCount();
        bool present = usb_printer_has_panel();
        if (!present) {
            off = logged = false;
            changes = 0;
        }
        if (!present || off || usb_printer_job_active() || cloud_update_busy() || wifi_setup_pending() ||
            airprint_printer_restart_required()) {
            busy_at = now;
            capt_panel_presses_reset(&presses);
            continue;
        }
        if (now - busy_at < pdMS_TO_TICKS(SETTLE_MS))
            continue;

        capt_panel_status_t st;
        esp_err_t err = ESP_OK;
        bool blink = wifi_setup_active();
        if (blink != usb_printer_panel_lamp()) {
            err = usb_printer_panel_set_lamp(blink);
            if (err == ESP_OK)
                ESP_LOGI(TAG, "Paper lamp: %s", blink ? "blink" : "off");
        }
        if (err == ESP_OK)
            err = usb_printer_panel_status(&st);
        if (err == ESP_ERR_INVALID_STATE)
            continue;       // a job was faster
        if (err != ESP_OK) {
            // Printing comes first: do not ask this printer again until it
            // is plugged in or switched on again.
            off = usb_printer_has_panel();
            ESP_LOGW(TAG, "no usable answer (%s): Paper key and lamp are off until the printer reconnects",
                     esp_err_to_name(err));
            continue;
        }
        if ((!logged || memcmp(&st, &last, sizeof(st))) && changes < LOG_CHANGES) {
            changes++;
            ESP_LOGI(TAG, "status1=%04x status2=%04x status4=%04x", st.aux, st.key, st.lamp);
        }
        logged = true;
        last = st;
        if (capt_panel_presses_feed(&presses, &st, pdTICKS_TO_MS(now))) {
            ESP_LOGW(TAG, "Paper key pressed %d times: opening the setup Wi-Fi", CAPT_PANEL_PRESSES);
            oled_wake();
            cloud_update_arm();
        }
    }
}

void canon_panel_start(void)
{
    static atomic_bool started;
    if (!usb_printer_has_panel() || atomic_exchange(&started, true))
        return;
    // The stack is in PSRAM: a print job needs the internal RAM, and this
    // task never writes flash.
    if (xTaskCreateWithCaps(panel_task, "canon_panel", 4096, NULL, 3, NULL, MALLOC_CAP_SPIRAM) != pdPASS) {
        ESP_LOGW(TAG, "cannot start the task");
        atomic_store(&started, false);
    }
}
