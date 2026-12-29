#include "pc_share.h"

#include <stdatomic.h>

#include "driver/gpio.h"
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_oneshot.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "pc_share_sm.h"
#include "sdkconfig.h"
#include "usb_printer.h"

static const char *TAG = "pc_share";

#define STEP_MS 10
#define SAMPLES 16
#define PROBE_MS 50
#define PROBE_LOW_MS 10    // a computer may be on the wire: only a blink

static adc_oneshot_unit_handle_t s_adc;
static adc_cali_handle_t s_cali;
static adc_channel_t s_channel;
static atomic_bool s_pc_active;

static int read_mv(void)
{
    int sum = 0, n = 0;
    for (int i = 0; i < SAMPLES; i++) {
        int raw, mv;
        if (adc_oneshot_read(s_adc, s_channel, &raw) != ESP_OK)
            continue;
        if (!s_cali || adc_cali_raw_to_voltage(s_cali, raw, &mv) != ESP_OK)
            mv = raw * 3100 / 4095;
        sum += mv;
        n++;
    }
    return n ? sum / n : -1;
}

static void set_pin(pc_pin_t pin)
{
    if (pin == PC_PIN_RELEASED) {
        gpio_set_direction(CONFIG_PC_SHARE_DETECT_GPIO, GPIO_MODE_INPUT);
        return;
    }
    gpio_set_level(CONFIG_PC_SHARE_DETECT_GPIO, pin == PC_PIN_HIGH);
    gpio_set_direction(CONFIG_PC_SHARE_DETECT_GPIO, GPIO_MODE_OUTPUT);
}

static int probe(pc_pin_t pin, int ms)
{
    set_pin(pin);
    vTaskDelay(pdMS_TO_TICKS(ms));
    return read_mv();
}

bool pc_share_init(void)
{
#if defined(PRINTSERVER_PROFILE_HP) || defined(PRINTSERVER_PROFILE_PIXMA) || \
    defined(PRINTSERVER_PROFILE_STANDARD) || defined(PRINTSERVER_PROFILE_THERMAL)
    return false;       // only the LBP2900's wiring is known: leave the pins alone
#endif
    if (CONFIG_PC_SHARE_DETECT_GPIO < 0 || CONFIG_PC_SHARE_SENSE_GPIO < 0)
        return false;
    adc_unit_t unit;
    if (adc_oneshot_io_to_channel(CONFIG_PC_SHARE_SENSE_GPIO, &unit, &s_channel) != ESP_OK || unit != ADC_UNIT_1) {
        ESP_LOGE(TAG, "GPIO%d is not on ADC1", CONFIG_PC_SHARE_SENSE_GPIO);
        return false;
    }
    const adc_oneshot_unit_init_cfg_t unit_cfg = {.unit_id = ADC_UNIT_1};
    if (adc_oneshot_new_unit(&unit_cfg, &s_adc) != ESP_OK)
        return false;
    const adc_oneshot_chan_cfg_t chan = {.atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
    if (adc_oneshot_config_channel(s_adc, s_channel, &chan) != ESP_OK)
        goto off;
    const adc_cali_curve_fitting_config_t cali = {
        .unit_id = ADC_UNIT_1, .chan = s_channel, .atten = ADC_ATTEN_DB_12, .bitwidth = ADC_BITWIDTH_12};
    if (adc_cali_create_scheme_curve_fitting(&cali, &s_cali) != ESP_OK)
        s_cali = NULL;

    // Without the resistor between the two pins SENSE does not follow DETECT:
    // the pull-down holds it low.
    const gpio_config_t io = {.pin_bit_mask = 1ULL << CONFIG_PC_SHARE_DETECT_GPIO, .mode = GPIO_MODE_INPUT};
    gpio_config(&io);
    gpio_pulldown_en(CONFIG_PC_SHARE_SENSE_GPIO);
    int idle = probe(PC_PIN_RELEASED, PROBE_MS), high = 0;
    if (idle < PC_SHARE_PRESENT_MV)
        high = probe(PC_PIN_HIGH, PROBE_MS);
    int low = probe(PC_PIN_LOW, PROBE_LOW_MS);
    set_pin(PC_PIN_RELEASED);
    bool wired = pc_share_wired(idle, low, high);
    gpio_pulldown_dis(CONFIG_PC_SHARE_SENSE_GPIO);
    ESP_LOGI(TAG, "%s (GPIO%d/%d: released %d mV, high %d mV, low %d mV)", wired ? "wired" : "not wired",
             CONFIG_PC_SHARE_DETECT_GPIO, CONFIG_PC_SHARE_SENSE_GPIO, idle, high, low);
    if (wired && high >= PC_SHARE_DIRECT_MV)
        ESP_LOGW(TAG, "no 1.2 kOhm resistor: a computer plugged in while the ESP prints is not noticed");
    if (wired)
        return true;
off:
    if (s_cali)
        adc_cali_delete_scheme_curve_fitting(s_cali);
    adc_oneshot_del_unit(s_adc);
    s_cali = NULL;
    s_adc = NULL;
    return false;
}

static void share_task(void *arg)
{
    static const char *const names[] = {"looking for a computer", "taking the printer", "ESP prints",
                                        "computer plugged in, letting go", "cable pulled for the printer",
                                        "computer prints"};
    pc_share_t s;
    pc_share_init_sm(&s, pdTICKS_TO_MS(xTaskGetTickCount()));
    TickType_t wake = xTaskGetTickCount();
    while (1) {
        int mv = read_mv();
        pc_share_state_t before = s.state;
        if (mv >= 0)
            pc_share_step(&s, mv, usb_printer_connected() || usb_printer_recovering(), usb_printer_port_released(),
                          pdTICKS_TO_MS(xTaskGetTickCount()));
        if (s.state != before) {
            // off the bus first, then the printer's cable
            atomic_store(&s_pc_active, pc_share_pc_in_use(&s));
            usb_printer_set_port(s.usb_on);
            set_pin(s.pin);
            ESP_LOGI(TAG, "%s (%d mV, own level %d mV)", names[s.state], mv, (int)(s.base_x16 / 16));
        }
        vTaskDelayUntil(&wake, pdMS_TO_TICKS(STEP_MS));
    }
}

void pc_share_start(void)
{
    if (!s_adc)
        return;
    // Above the print tasks: a computer must not wait behind the renderer
    if (xTaskCreate(share_task, "pc_share", 3072, NULL, 6, NULL) != pdPASS) {
        ESP_LOGE(TAG, "cannot start the task: the ESP keeps the printer");
        usb_printer_set_port(true);
        set_pin(PC_PIN_HIGH);
    }
}

bool pc_share_pc_active(void)
{
    return atomic_load(&s_pc_active);
}
