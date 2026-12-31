#include "shop_brand.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "activation.h"
#include "cJSON.h"
#include "cloud_update.h"
#include "esp_flash.h"
#include "esp_log.h"
#include "esp_partition.h"
#include "esp_rom_crc.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "spi_flash_mmap.h"
#include "test_sheet.h"
#include "usb_printer.h"

// Kept in flash behind the last partition: an update over the air cannot change
// the partition table, so boards already out there would not get a new partition.
// Two slots, the older one is overwritten: a power cut while saving loses only
// the new version.
#define AREA 0x890000
#define SLOT_SIZE 0x80000
#define SLOTS 2
#define MAGIC 0x52424150u   // "PABR"
#define MAX_TEXT 1024
#define MAX_LOGO (128 * 1024)

typedef struct {
    uint32_t magic, seq;
    uint32_t text_len, logo_len, sheet_len;     // the parts, in this order after the header
    uint32_t crc;                               // of the parts
} slot_t;
#define ROOM (SLOT_SIZE - sizeof(slot_t))

static const char *TAG = "shop_brand";
static const void *s_map[SLOTS];
static spi_flash_mmap_handle_t s_handle[SLOTS];
static bool s_ready;                    // both slots are mapped
static const slot_t *volatile s_slot;   // the one in use
static SemaphoreHandle_t s_lock;

static const uint8_t *text_of(const slot_t *s) { return (const uint8_t *)(s + 1); }
static const uint8_t *logo_of(const slot_t *s) { return text_of(s) + s->text_len; }
static const uint8_t *sheet_of(const slot_t *s) { return logo_of(s) + s->logo_len; }

static bool sizes_ok(uint32_t text, uint32_t logo, uint32_t sheet)
{
    return text && text <= MAX_TEXT && logo <= MAX_LOGO && sheet && sheet <= ROOM - text - logo;
}

static bool parts_ok(const slot_t *s)
{
    static const uint8_t PNG[8] = {0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'};
    if (s->logo_len && (s->logo_len < sizeof(PNG) || memcmp(logo_of(s), PNG, sizeof(PNG)) != 0))
        return false;
    cJSON *j = cJSON_ParseWithLength((const char *)text_of(s), s->text_len);
    bool ok = cJSON_IsObject(j);
    static const char *const KEYS[] = {"name", "address", "phone"};
    for (size_t i = 0; i < 3; i++) {
        cJSON *v = cJSON_GetObjectItemCaseSensitive(j, KEYS[i]);
        ok = ok && cJSON_IsString(v) && strlen(v->valuestring) <= 200;
    }
    cJSON_Delete(j);
    return ok && test_sheet_check(sheet_of(s), s->sheet_len);
}

static bool valid(const slot_t *s)
{
    return s->magic == MAGIC && sizes_ok(s->text_len, s->logo_len, s->sheet_len) &&
           esp_rom_crc32_le(0, text_of(s), s->text_len + s->logo_len + s->sheet_len) == s->crc && parts_ok(s);
}

static const slot_t *slot(int i) { return s_map[i]; }

// Maps a slot, anew after writing to it so that no old cached bytes are read.
static bool map_slot(int i)
{
    if (s_map[i])
        spi_flash_munmap(s_handle[i]);
    s_map[i] = NULL;
    return spi_flash_mmap(AREA + (size_t)i * SLOT_SIZE, SLOT_SIZE, SPI_FLASH_MMAP_DATA, &s_map[i], &s_handle[i]) == ESP_OK;
}

// 16 MB flash, and nothing of this board's partition table in the area.
static bool area_free(void)
{
    uint32_t size = 0;
    if (esp_flash_get_physical_size(NULL, &size) != ESP_OK || size < AREA + SLOTS * SLOT_SIZE)
        return false;
    bool ok = true;
    esp_partition_iterator_t it = esp_partition_find(ESP_PARTITION_TYPE_ANY, ESP_PARTITION_SUBTYPE_ANY, NULL);
    for (; it; it = esp_partition_next(it)) {
        const esp_partition_t *p = esp_partition_get(it);
        ok = ok && (p->address + p->size <= AREA || p->address >= AREA + SLOTS * SLOT_SIZE);
    }
    return ok;
}

void shop_brand_start(void)
{
    s_lock = xSemaphoreCreateMutex();
    if (!s_lock || !activation_available())
        return;
    s_ready = area_free();
    for (int i = 0; i < SLOTS; i++)
        s_ready = s_ready && map_slot(i);
    if (!s_ready) {
        ESP_LOGW(TAG, "no room in flash for a shop's own identity");
        return;
    }
    for (int i = 0; i < SLOTS; i++)
        if (valid(slot(i)) && (!s_slot || (int32_t)(slot(i)->seq - s_slot->seq) > 0))
            s_slot = slot(i);
    ESP_LOGI(TAG, "%s", s_slot ? "own identity on the test page" : "built-in test page");
}

const uint8_t *shop_brand_sheet(void)
{
    const slot_t *s = s_slot;
    return s && activation_active() ? sheet_of(s) : NULL;
}

// Body: three little endian lengths, then the parts. Streamed into the spare
// slot, checked there, and put in use by writing its magic number last.
static const char *save(airprint_http_t *h, const char **status)
{
    slot_t head = {0};
    uint32_t len[3];
    *status = "400 Bad Request";
    if (airprint_http_read_body(h, len, sizeof(len)) != sizeof(len) || !sizes_ok(len[0], len[1], len[2]))
        return "Logo quá lớn hoặc dữ liệu không hợp lệ.";
    uint32_t total = len[0] + len[1] + len[2], done = 0, crc = 0;
    int to = s_slot == slot(0) ? 1 : 0;
    uint32_t at = AREA + (uint32_t)to * SLOT_SIZE;
    uint8_t *buf = malloc(4096);
    if (!buf) {
        *status = "503 Service Unavailable";
        return "Mạch thiếu bộ nhớ, thử lại sau.";
    }
    bool wrote = esp_flash_erase_region(NULL, at, (sizeof(head) + total + 4095) & ~4095u) == ESP_OK;
    while (wrote && done < total) {
        size_t want = total - done < 4096 ? total - done : 4096;
        int got = airprint_http_read_body(h, buf, want);
        if (got != (int)want) {
            free(buf);
            return "Tải lên bị ngắt, thử lại.";
        }
        crc = esp_rom_crc32_le(crc, buf, want);
        wrote = esp_flash_write(NULL, buf, at + sizeof(head) + done, want) == ESP_OK;
        done += want;
    }
    free(buf);
    head = (slot_t){.magic = 0xffffffff, .seq = s_slot ? s_slot->seq + 1 : 1, .text_len = len[0], .logo_len = len[1], .sheet_len = len[2], .crc = crc};
    wrote = wrote && esp_flash_write(NULL, &head, at, sizeof(head)) == ESP_OK;
    if (!map_slot(to)) {
        s_ready = false;
        *status = "500 Internal Server Error";
        return "Mạch thiếu bộ nhớ, khởi động lại rồi thử.";
    }
    if (wrote && !parts_ok(slot(to)))
        return "Dữ liệu nhận diện không hợp lệ.";
    uint32_t magic = MAGIC;
    wrote = wrote && esp_flash_write(NULL, &magic, at, sizeof(magic)) == ESP_OK && map_slot(to);
    if (!wrote || !valid(slot(to))) {
        *status = "500 Internal Server Error";
        return "Không ghi được bộ nhớ của mạch.";
    }
    s_slot = slot(to);
    *status = "200 OK";
    ESP_LOGI(TAG, "own identity saved, %lu bytes", (unsigned long)total);
    return "Đã lưu nhận diện.";
}

static const char *reset(const char **status)
{
    s_slot = NULL;
    bool ok = true;
    for (int i = 0; i < SLOTS; i++)
        ok = esp_flash_erase_region(NULL, AREA + (uint32_t)i * SLOT_SIZE, 4096) == ESP_OK && ok;
    *status = ok ? "200 OK" : "500 Internal Server Error";
    return ok ? "Đã về nhận diện Phúc An." : "Không ghi được bộ nhớ của mạch.";
}

static void answer(airprint_http_t *h, const char *status, const char *message)
{
    cJSON *j = cJSON_CreateObject();
    const slot_t *s = s_slot;
    cJSON_AddStringToObject(j, "id", activation_id());
    cJSON_AddBoolToObject(j, "available", activation_available() && s_ready);
    cJSON_AddBoolToObject(j, "active", activation_active());
    if (message)
        cJSON_AddStringToObject(j, "message", message);
    if (s && activation_active()) {
        cJSON_AddItemToObject(j, "own", cJSON_ParseWithLength((const char *)text_of(s), s->text_len));
        cJSON_AddBoolToObject(j, "logo", s->logo_len != 0);
    }
    char *out = cJSON_PrintUnformatted(j);
    if (out)
        airprint_http_send_ex(h, status, "application/json", "Cache-Control: no-store\r\n", out, strlen(out));
    else
        airprint_http_send(h, "500 Internal Server Error", "text/plain", "No memory", 9);
    free(out);
    cJSON_Delete(j);
}

static void enter_code(airprint_http_t *h)
{
    char body[256];
    int n = airprint_http_read_body(h, body, sizeof(body) - 1);
    cJSON *j = n > 0 ? cJSON_ParseWithLength(body, (size_t)n) : NULL;
    cJSON *code = cJSON_GetObjectItemCaseSensitive(j, "code");
    int rc = cJSON_IsString(code) ? activation_enter(code->valuestring) : 1;
    cJSON_Delete(j);
    if (rc == 0)
        answer(h, "200 OK", "Đã kích hoạt mạch này.");
    else if (rc > 0)
        answer(h, "400 Bad Request", "Mã không đúng cho mạch này. Kiểm tra lại mã máy và chép đủ mã.");
    else
        answer(h, "500 Internal Server Error", "Không lưu được mã vào bộ nhớ của mạch.");
}

bool shop_brand_http(airprint_http_t *h, const char *method, const char *path)
{
    if (strncmp(path, "/api/brand", 10) != 0)
        return false;
    const char *what = path + 10;
    bool post = !strcmp(method, "POST");
    if (!post && !what[0]) {
        answer(h, "200 OK", NULL);
        return true;
    }
    if (!s_ready)
        return false;
    if (post && !strcmp(what, "/activate")) {
        enter_code(h);
        return true;
    }
    bool logo = !post && !strcmp(what, "/logo.png");
    if (!logo && !(post && (!what[0] || !strcmp(what, "/reset"))))
        return false;
    if (!activation_active()) {
        answer(h, "403 Forbidden", "Mạch chưa kích hoạt phần nhận diện riêng.");
        return true;
    }
    // the page in use is read from flash while it prints
    if (post && (usb_printer_job_active() || cloud_update_busy())) {
        answer(h, "409 Conflict", "Máy đang in hoặc đang cập nhật, thử lại khi rảnh.");
        return true;
    }
    if (xSemaphoreTake(s_lock, pdMS_TO_TICKS(5000)) != pdTRUE) {
        answer(h, "409 Conflict", "Đang lưu một nhận diện khác, thử lại sau.");
        return true;
    }
    const char *status = "404 Not Found", *message = NULL;
    const slot_t *s = s_slot;
    if (logo && s && s->logo_len)
        airprint_http_send_ex(h, "200 OK", "image/png", "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n",
                              logo_of(s), s->logo_len);
    else if (logo)
        airprint_http_send(h, status, "text/plain", "none", 4);
    else
        message = what[0] ? reset(&status) : save(h, &status);
    xSemaphoreGive(s_lock);
    if (message)
        answer(h, status, message);
    return true;
}
