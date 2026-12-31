#include "activation.h"

#include <stdio.h>

#include "activation_code.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "local_config.h"
#include "nvs.h"

#define CHECK_STACK 8192

static const char *TAG = "activation";
static char s_id[ACTIVATION_ID_LEN + 1];
static volatile bool s_active;

const char *activation_id(void) { return s_id; }
bool activation_available(void) { return ACTIVATION_PUBKEY[0] && s_id[0]; }
bool activation_active(void) { return s_active; }

// Checking a signature takes more stack than a web server thread has left.
typedef struct {
    const char *profile, *version, *sha256;     // a firmware's; NULL: this board's code
    const char *code;
    char *clean;
    bool ok;
    TaskHandle_t caller;
} check_t;

static void check_task(void *arg)
{
    check_t *c = arg;
    c->ok = c->profile ? firmware_code_ok(c->profile, c->version, c->sha256, c->code, ACTIVATION_PUBKEY)
                       : activation_code_ok(s_id, c->code, ACTIVATION_PUBKEY, c->clean);
    ESP_LOGI(TAG, "checked, %u bytes of stack left", (unsigned)uxTaskGetStackHighWaterMark(NULL));
    xTaskNotifyGive(c->caller);
    vTaskDelete(NULL);
}

static bool run(check_t *c)
{
    c->caller = xTaskGetCurrentTaskHandle();
    if (xTaskCreate(check_task, "activation", CHECK_STACK, c, 3, NULL) != pdPASS)
        return false;
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
    return c->ok;
}

static bool check(const char *code, char *clean)
{
    check_t c = {.code = code, .clean = clean};
    return run(&c);
}

bool activation_firmware_ok(const char *profile, const char *version, const char *sha256, const char *code)
{
    if (!ACTIVATION_PUBKEY[0])
        return true;    // a build without the shop's key takes what its HTTPS address gives
    check_t c = {.profile = profile, .version = version, .sha256 = sha256, .code = code ? code : ""};
    return run(&c);
}

void activation_start(void)
{
    uint8_t mac[6];
    if (esp_efuse_mac_get_default(mac) != ESP_OK)
        return;     // no id: nothing to activate, printing goes on
    snprintf(s_id, sizeof(s_id), "%02X%02X%02X%02X%02X%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
    char code[ACTIVATION_CODE_MAX] = "";
    size_t len = sizeof(code);
    nvs_handle_t h;
    if (nvs_open("activation", NVS_READONLY, &h) == ESP_OK) {
        if (nvs_get_str(h, "code", code, &len) != ESP_OK)
            code[0] = 0;
        nvs_close(h);
    }
    s_active = code[0] && check(code, NULL);
    ESP_LOGI(TAG, "board %s: %s", s_id, s_active ? "activated" : code[0] ? "the kept code is not valid" : "not activated");
}

int activation_enter(const char *code)
{
    char clean[ACTIVATION_CODE_MAX];
    if (!check(code, clean))
        return 1;
    nvs_handle_t h;
    if (nvs_open("activation", NVS_READWRITE, &h) != ESP_OK)
        return -1;
    esp_err_t err = nvs_set_str(h, "code", clean);
    if (err == ESP_OK)
        err = nvs_commit(h);
    nvs_close(h);
    if (err != ESP_OK)
        return -1;
    s_active = true;
    ESP_LOGI(TAG, "board %s activated", s_id);
    return 0;
}
