#include "board_name.h"

#include <ctype.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#include "esp_log.h"
#include "esp_mac.h"
#include "esp_netif.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "local_config.h"
#include "mdns.h"
#include "wifi.h"

static const char *TAG = "board_name";

static char s_id[5], s_hostname[64], s_printer_name[64];

// First called from app_main, before other tasks ask
static void make_names(void)
{
    if (s_id[0])
        return;
    uint8_t mac[6] = {0};
    esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP);
    snprintf(s_hostname, sizeof(s_hostname), "%s-%02x%02x", HOSTNAME, mac[4], mac[5]);
    snprintf(s_printer_name, sizeof(s_printer_name), "%s %02X%02X", PRINTER_NAME, mac[4], mac[5]);
    snprintf(s_id, sizeof(s_id), "%02X%02X", mac[4], mac[5]);
}

const char *board_id(void)
{
    make_names();
    return s_id;
}

const char *board_hostname(void)
{
    make_names();
    return s_hostname;
}

const char *board_printer_name(void)
{
    make_names();
    return s_printer_name;
}

static void old_hostname_task(void *arg)
{
    bool ours = false;
    char last[24] = "";
    uint8_t mac[6] = {0};
    esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP);
    for (;; vTaskDelay(pdMS_TO_TICKS(2000))) {
        char ip[24];
        if (!wifi_get_ip(ip, sizeof(ip)) || strcmp(ip, last) == 0)
            continue;
        mdns_ip_addr_t addr = {0};
        addr.addr.type = ESP_IPADDR_TYPE_V4;
        addr.addr.u_addr.ip4.addr = esp_ip4addr_aton(ip);
        if (ours) {
            if (mdns_delegate_hostname_set_address(HOSTNAME, &addr) == ESP_OK)
                snprintf(last, sizeof(last), "%s", ip);
            continue;
        }
        // boards powered on together must not all find the name free
        vTaskDelay(pdMS_TO_TICKS((mac[5] % 16) * 1200));
        esp_ip4_addr_t other;
        esp_err_t err = mdns_query_a(HOSTNAME, 1000, &other);
        if (err == ESP_OK) {
            ESP_LOGI(TAG, "%s.local is " IPSTR ", this board is only %s.local", HOSTNAME, IP2STR(&other), s_hostname);
            snprintf(last, sizeof(last), "%s", ip);     // asked again on another address
        } else if (err == ESP_ERR_NOT_FOUND && mdns_delegate_hostname_add(HOSTNAME, &addr) == ESP_OK) {
            ESP_LOGI(TAG, "also answering to %s.local", HOSTNAME);
            ours = true;
            snprintf(last, sizeof(last), "%s", ip);
        }
    }
}

void board_old_hostname_start(void)
{
    if (xTaskCreate(old_hostname_task, "old_hostname", 4096, NULL, 2, NULL) != pdPASS)
        ESP_LOGW(TAG, "no memory to answer to %s.local", HOSTNAME);
}
