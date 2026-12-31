#include "print_job.h"
#include "airprint.h"
#include "airprint_esp.h"
#include "error_codes.h"
#include "esp_app_desc.h"
#include "nvs.h"
#include "shop_brand.h"
#include "wifi.h"

#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <time.h>

#include "canon_bjl.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "sdkconfig.h"
#include "usb_printer.h"

static const char *TAG = "print_job";

#if CONFIG_PRINTER_RES_300
#define TEST_PAGE_DPI 300
#else
#define TEST_PAGE_DPI 600
#endif

static const printer_driver_t *configured_driver(void)
{
    static const printer_driver_t *d;
    if (!d) {
#if defined(PRINTSERVER_PROFILE_HP_P1008)
        const char *id="hp-p1008";
#elif defined(PRINTSERVER_PROFILE_HP)
        const char *id="hp-p1006";
#elif defined(PRINTSERVER_PROFILE_CANON)
        const char *id="canon-lbp2900";
#elif defined(PRINTSERVER_PROFILE_PIXMA)
        const char *id="canon-mg2500";
#elif defined(PRINTSERVER_PROFILE_STANDARD)
        const char *id="generic-pcl5";
#elif defined(PRINTSERVER_PROFILE_THERMAL)
        const char *id="thermal-tspl";
#else
        const char *id=CONFIG_PRINTER_DRIVER;
#endif
        d = printer_driver_find(id);
        if (!d) {
            ESP_LOGE(TAG, "no printer driver \"%s\", using \"%s\"", id, printer_drivers[0]->id);
            d = printer_drivers[0];
        }
    }
    return d;
}

// the driver of the last printer plugged in, NULL if it had none
static const printer_driver_t *volatile s_attached;

const printer_driver_t *print_job_driver(void)
{
    const printer_driver_t *d = s_attached;
    return d ? d : configured_driver();
}

bool print_job_supported(void) { return s_attached != NULL; }

bool print_job_set_printer(const usb_printer_info_t *info)
{
    const printer_driver_t *before = print_job_driver();
    const printer_driver_t *d = printer_driver_match(info->vid, info->pid, info->device_id);
    s_attached = d;
    if (d)
        ESP_LOGI(TAG, "printer %04x:%04x: driver %s (%s)", info->vid, info->pid, d->id, d->make_model);
    else
        ESP_LOGW(TAG, "printer %04x:%04x \"%s\" is not a model the firmware knows: printing disabled (default metadata %s)",
                 info->vid, info->pid, info->product, print_job_driver()->id);
    return print_job_driver() != before;
}

int print_job_default_dpi(void)
{
    return printer_driver_has_dpi(print_job_driver(), TEST_PAGE_DPI) ? TEST_PAGE_DPI
                                                                     : print_job_driver()->resolutions[0];
}

// Canon's driver waits for each IVEC response; Gutenprint does not wait at
// all. Wait a bit, but carry on either way. The end of the job is answered
// once the page is out (which keeps the job "processing" until then), by a
// printer that answered the start of the job: one that did not (a model whose
// back channel we do not know) is not waited for for minutes.
int print_job_sync(const char *what)
{
    static bool s_start_answered;
    if (usb_printer_flush() != ESP_OK)
        return -1;
    bool end = strcmp(what, "EndJob") == 0;
    uint32_t timeout = !end ? 5000 : s_start_answered ? 180000 : 5000;
    esp_err_t err = usb_printer_wait_response(what, timeout);
    if (strcmp(what, "StartJob") == 0)
        s_start_answered = err == ESP_OK;
    if (err == ESP_OK)
        ESP_LOGI(TAG, "%s acknowledged", what);
    else if (err == ESP_ERR_TIMEOUT)
        ESP_LOGW(TAG, "no %s reply within %lu ms, continuing", what, (unsigned long)timeout);
    else if (err != ESP_ERR_NOT_SUPPORTED)
        return -1;
    return 0;
}

const char *print_job_fault(const char *code, char *detail, size_t n)
{
    static const struct {
        const char *code, *text;
    } USB[] = {
        [USB_JOB_OK] = {NULL, "ok"},
        [USB_JOB_GONE] = {"E22", "gone"},
        [USB_JOB_PORT_TAKEN] = {"E26", "port taken"},
        [USB_JOB_OUT_TIMEOUT] = {"E23", "OUT timeout"},
        [USB_JOB_IN_TIMEOUT] = {"E24", "IN timeout"},
        [USB_JOB_TRANSFER] = {"E25", "transfer error"},
    };
    usb_job_error_t err = usb_printer_job_error();
    if (err == USB_JOB_CANCELED)
        return NULL;
    // what the driver saw is closer to the cause, unless the printer has left
    if (!code || err == USB_JOB_GONE || err == USB_JOB_PORT_TAKEN)
        code = USB[err].code;
    size_t len = strlen(detail);
    snprintf(detail + len, n - len, "%sUSB %s", len ? ", " : "", USB[err].text);
    uint8_t port;
    if (err != USB_JOB_GONE && err != USB_JOB_PORT_TAKEN && usb_printer_port_status(&port) == ESP_OK) {
        len = strlen(detail);
        snprintf(detail + len, n - len, ", port=%02x", port);
        if ((port & 0x20) && (!code || !strcmp(code, "E23")))
            code = "E02";
    }
    return code ? code : "E06";
}

typedef struct {
    bool dry_run;
    uint32_t crc, bytes;
} test_out_t;

static int test_write(void *ctx, const uint8_t *data, size_t len)
{
    test_out_t *o = ctx;
    o->bytes += len;
    if (o->dry_run) {
        o->crc = bjl_crc32(o->crc, data, len);
        return 0;
    }
    return usb_printer_write(data, len) == ESP_OK ? 0 : -1;
}

static int test_read(void *ctx, uint8_t *data, size_t len, unsigned timeout_ms)
{
    return usb_printer_read(data, len, timeout_ms);
}
static int test_flush(void *ctx)
{
    return usb_printer_flush() == ESP_OK ? 0 : -1;
}

static int test_sync(void *ctx, const char *what)
{
    return print_job_sync(what);
}

static void test_paper_out(void *ctx, bool waiting)
{
    (void)ctx;
    airprint_set_paper_out(waiting);
}

static const char *s_test_fault;
static char s_test_detail[ERROR_DETAIL_MAX];

static void test_fault(void *ctx, const char *code, const char *detail)
{
    (void)ctx;
    s_test_fault = code;
    snprintf(s_test_detail, sizeof(s_test_detail), "%s", detail ? detail : "");
}

static void test_restart_required(void *ctx, bool required)
{
    (void)ctx;
    airprint_set_restart_required(required);
}

static void test_progress(void *ctx, int line, int lines)
{
    vTaskDelay(1);      // let the idle task run (task watchdog)
    if (line % 1024 == 0)
        ESP_LOGI(TAG, "line %d/%d, %lu bytes", line, lines, (unsigned long)((test_out_t *)ctx)->bytes);
}

// ---------------------------------------------------------------------------
// page counter

static uint32_t s_pages;
static bool s_pages_read;

uint32_t print_job_pages(void)
{
    nvs_handle_t h;
    if (!s_pages_read && nvs_open("printer_cfg", NVS_READONLY, &h) == ESP_OK) {
        nvs_get_u32(h, "pages", &s_pages);
        nvs_close(h);
        s_pages_read = true;
    }
    return s_pages;
}

// One job at a time has the printer, so nothing else adds at the same moment.
void print_job_add_pages(int pages)
{
    uint32_t total = print_job_pages() + (uint32_t)pages;
    nvs_handle_t h;
    if (nvs_open("printer_cfg", NVS_READWRITE, &h) != ESP_OK)
        return;
    if (nvs_set_u32(h, "pages", total) == ESP_OK && nvs_commit(h) == ESP_OK) {
        s_pages = total;
        s_pages_read = true;
    }
    nvs_close(h);
}

void print_job_serial(char *out, size_t n)
{
    usb_printer_info_t info;
    out[0] = 0;
    if (!usb_printer_get_info(&info))
        return;
    snprintf(out, n, "%s", info.serial);
    static const char *const KEYS[] = {"SN:", "SERN:", "SERIALNUMBER:"};
    for (size_t k = 0; !out[0] && k < sizeof(KEYS) / sizeof(KEYS[0]); k++)
        for (const char *p = info.device_id; *p; p++) {
            if ((p != info.device_id && p[-1] != ';') || strncasecmp(p, KEYS[k], strlen(KEYS[k])) != 0)
                continue;
            p += strlen(KEYS[k]);
            snprintf(out, n, "%.*s", (int)strcspn(p, ";"), p);
            break;
        }
}

// "MDL:MG2500 series;" from the IEEE 1284 ID, else the USB product string
static void printer_label(char *out, size_t n)
{
    usb_printer_info_t info;
    if (!usb_printer_get_info(&info)) {
        snprintf(out, n, "PRINTER: ?");
        return;
    }
    const char *mdl = strstr(info.device_id, "MDL:");
    char model[sizeof(info.product)] = "";
    if (mdl) {
        mdl += 4;
        size_t i = 0;
        while (mdl[i] && mdl[i] != ';' && i < sizeof(model) - 1) {
            model[i] = mdl[i];
            i++;
        }
        model[i] = 0;
    } else {
        snprintf(model, sizeof(model), "%s", info.product);
    }
    snprintf(out, n, "PRINTER: %s %04X:%04X", model, info.vid, info.pid);
}

esp_err_t print_job_test_page(bool dry_run, int dpi, print_stats_t *stats)
{
    const printer_driver_t *d = print_job_driver();
    int64_t t0 = esp_timer_get_time();
    memset(stats, 0, sizeof(*stats));
    if (!d->test_page)
        return ESP_ERR_NOT_SUPPORTED;
    esp_err_t err;
    if (!dry_run && !print_job_supported()) return ESP_ERR_NOT_SUPPORTED;
    if (!dry_run && (err = usb_printer_job_begin()) != ESP_OK) {
        ESP_LOGE(TAG, "printer not ready: %s", esp_err_to_name(err));
        return err;
    }
    char label[64];
    if (dry_run)
        snprintf(label, sizeof(label), "DRY RUN");      // = TESTPAGE_DRYRUN_INFO, as the host harness
    else
        printer_label(label, sizeof(label));
    ESP_LOGI(TAG, "%s: %s test page at %d dpi, free heap %lu", dry_run ? "dry run" : "printing", d->id, dpi,
             (unsigned long)esp_get_free_heap_size());
    test_out_t out = {.dry_run = dry_run};
    printer_io_t io = {.write = test_write, .read = dry_run ? NULL : test_read, .flush = dry_run ? NULL : test_flush, .sync = dry_run ? NULL : test_sync, .progress = test_progress, .restart_required = dry_run ? NULL : test_restart_required,
                       .paper_out = dry_run ? NULL : test_paper_out, .fault = test_fault, .ctx = &out,
                       .tray = printer_driver_tray(d, airprint_default_tray(d), 0)};
    char serial[48], pages[40], paper[24], date[24] = "", ip[16];
    print_job_serial(serial, sizeof(serial));
    snprintf(pages, sizeof(pages), "%lu (mạch đếm)", (unsigned long)print_job_pages());
    snprintf(paper, sizeof(paper), "A4, %d dpi", dpi);
    time_t now = time(NULL) + 7 * 3600;     // Vietnam
    struct tm tm;
    if (gmtime_r(&now, &tm) && tm.tm_year >= 2025 - 1900)   // else the clock was never set
        strftime(date, sizeof(date), "%H:%M %d/%m/%Y", &tm);
    wifi_get_ip(ip, sizeof(ip));
    const printer_test_info_t info = {
        .label = label, .name = airprint_esp_name(), .model = d->make_model,
        .serial = serial[0] ? serial : "Máy in không báo",
        .pages = pages, .date = date[0] ? date : "Chưa có giờ mạng", .paper = paper,
        .address = ip[0] ? ip : "Chưa vào Wi-Fi", .firmware = esp_app_get_description()->version, .sheet = shop_brand_sheet(),
    };
    s_test_fault = NULL;
    s_test_detail[0] = 0;
    if (!dry_run)
        airprint_set_fault(NULL, NULL);
    err = d->test_page(d, &io, dpi, &info) == 0 ? ESP_OK : ESP_FAIL;
    if (!dry_run) {
        airprint_set_paper_out(false);
        if (err != ESP_OK)
            airprint_set_fault(print_job_fault(s_test_fault, s_test_detail, sizeof(s_test_detail)), s_test_detail);
    }
    if (!dry_run && err == ESP_OK)
        print_job_add_pages(1);
    if (!dry_run)
        usb_printer_job_end(err == ESP_OK);
    stats->bytes = out.bytes;
    stats->crc32 = out.crc;
    stats->ms = (uint32_t)((esp_timer_get_time() - t0) / 1000);
    return err;
}

// ---------------------------------------------------------------------------
// inkjet head maintenance

// The printer takes the command at once and cleans for about a minute. A second
// command in that time would only wait inside it, and waste ink.
#define MAINTENANCE_MS 90000

static volatile int64_t s_maintenance_until;

static void maintenance_task(void *arg)
{
    printer_maintenance_t what = (printer_maintenance_t)(intptr_t)arg;
    test_out_t out = {0};
    const printer_io_t io = {.write = test_write, .flush = test_flush, .ctx = &out};
    const printer_driver_t *d = print_job_driver();
    bool ok = d->maintenance && d->maintenance(&io, what) == 0;
    if (ok) {
        ESP_LOGI(TAG, "%s sent, %lu bytes", what == PRINTER_HEAD_CLEAN ? "head cleaning" : "nozzle check", (unsigned long)out.bytes);
    } else {
        char detail[ERROR_DETAIL_MAX] = "";
        ESP_LOGE(TAG, "maintenance command failed");
        s_maintenance_until = 0;
        const char *code = print_job_fault(NULL, detail, sizeof(detail));
        airprint_set_fault(code, detail);
    }
    usb_printer_job_end(ok);
    if (ok && what == PRINTER_NOZZLE_CHECK)
        print_job_add_pages(1);
    vTaskDelete(NULL);
}

esp_err_t print_job_maintenance(printer_maintenance_t what)
{
    if (!print_job_supported() || !print_job_driver()->maintenance)
        return ESP_ERR_NOT_SUPPORTED;
    if (esp_timer_get_time() < s_maintenance_until)
        return ESP_ERR_INVALID_STATE;
    esp_err_t err = usb_printer_job_begin();    // refuses while anything prints
    if (err != ESP_OK)
        return err;
    airprint_set_fault(NULL, NULL);
    s_maintenance_until = esp_timer_get_time() + (what == PRINTER_HEAD_CLEAN ? MAINTENANCE_MS * 1000LL : 0);
    if (xTaskCreate(maintenance_task, "maintenance", 4096, (void *)(intptr_t)what, 4, NULL) != pdPASS) {
        s_maintenance_until = 0;
        usb_printer_job_end(true);
        return ESP_ERR_NO_MEM;
    }
    return ESP_OK;
}
