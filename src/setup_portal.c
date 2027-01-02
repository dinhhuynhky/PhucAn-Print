#include "brand.h"
#include "cJSON.h"
#include "cloud_update.h"
#include "device_report.h"
#include "esp_log.h"
#include "esp_app_desc.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/sockets.h"
#include "mdns.h"
#include "network_settings.h"
#include "portal_dns.h"
#include "usb_printer.h"
#include "webui.h"
#include "wifi.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
static void json(airprint_http_t *h, const char *status, cJSON *j) {
  char *s = cJSON_PrintUnformatted(j);
  if (s) {
    airprint_http_send_ex(h, status, "application/json",
                          "Cache-Control: no-store\r\n", s, strlen(s));
    free(s);
  } else
    airprint_http_send(h, "500 Internal Server Error", "text/plain", "Memory",
                       6);
  cJSON_Delete(j);
}
static void message(airprint_http_t *h, const char *status, const char *text) {
  cJSON *j = cJSON_CreateObject();
  cJSON_AddStringToObject(j, "message", text);
  json(h, status, j);
}
static const char *value(cJSON *j, const char *k) {
  cJSON *v = cJSON_GetObjectItemCaseSensitive(j, k);
  return cJSON_IsString(v) ? v->valuestring : NULL;
}
bool wifi_setup_http(airprint_http_t *h, const char *method, const char *path) {
  char route[128];
  size_t len = strcspn(path, "?");
  if (len >= sizeof(route))
    return false;
  memcpy(route, path, len);
  route[len] = 0;
  path = route;
  bool get = !strcmp(method, "GET");
  if (get && wifi_setup_active() &&
      (!strcmp(path, "/generate_204") || !strcmp(path, "/gen_204") ||
       !strcmp(path, "/hotspot-detect.html") ||
       !strcmp(path, "/connecttest.txt") || !strcmp(path, "/ncsi.txt") ||
       (!strcmp(path, "/") &&
        !strncmp(airprint_http_host(h), APP_SETUP_IP, strlen(APP_SETUP_IP))))) {
    airprint_http_send_ex(h, "302 Found", "text/plain",
                          "Location: http://" APP_SETUP_IP
                          "/setup\r\nCache-Control: no-store\r\n",
                          "Setup", 5);
    return true;
  }
  if (get && !strcmp(path, "/setup")) {
    /* web/setup.html: one self-contained file, a captive portal window often
     * drops extra requests. */
    if (webui_http(h, "GET", "/setup.html"))
      return true;
    static const char missing[] = "Firmware was built without the web UI.\n";
    airprint_http_send(h, "503 Service Unavailable", "text/plain", missing,
                       sizeof(missing) - 1);
    return true;
  }
  if (get && !strcmp(path, "/api/setup/status")) {
    cJSON *j = cJSON_CreateObject();
    char ip[24];
    wifi_get_ip(ip, sizeof(ip));
    cJSON_AddBoolToObject(j, "connected", wifi_connected());
    cJSON_AddBoolToObject(j, "pending", wifi_setup_pending());
    cJSON_AddBoolToObject(j, "ap", wifi_setup_active());
    cJSON_AddBoolToObject(j, "busy", usb_printer_job_active() || cloud_update_busy());
    cJSON_AddNumberToObject(j, "error", wifi_setup_error());
    cJSON_AddStringToObject(j, "ip", ip);
    cJSON_AddStringToObject(j, "ap_name", wifi_setup_name());
    /* the address the router sees, for a DHCP reservation */
    uint8_t mac[6];
    if (esp_wifi_get_mac(WIFI_IF_STA, mac) == ESP_OK) {
      char text[18];
      snprintf(text, sizeof(text), "%02X:%02X:%02X:%02X:%02X:%02X", mac[0],
               mac[1], mac[2], mac[3], mac[4], mac[5]);
      cJSON_AddStringToObject(j, "mac", text);
    }
    /* what the network calls this board now: mDNS renames it when another
     * board already holds the name */
    char host[MDNS_NAME_BUF_LEN];
    if (mdns_hostname_get(host) == ESP_OK && host[0])
      cJSON_AddStringToObject(j, "hostname", host);
    cJSON_AddBoolToObject(j, "reports", device_report_available());
    cJSON_AddStringToObject(j, "firmware", esp_app_get_description()->version);
    json(h, "200 OK", j);
    return true;
  }
  if (get && !strcmp(path, "/api/setup/scan")) {
    if ((!wifi_setup_active() && !wifi_connected()) || wifi_setup_pending() ||
        usb_printer_job_active() || cloud_update_busy()) {
      message(h, "409 Conflict",
              "Chỉ quét Wi-Fi khi ESP có kết nối hoặc đang mở thiết lập và máy đang rảnh.");
      return true;
    }
    uint16_t n = 24;
    wifi_ap_record_t *aps = calloc(n, sizeof(*aps));
    if (!aps) {
      message(h, "503 Service Unavailable", "Không đủ RAM để quét Wi-Fi.");
      return true;
    }
    if (wifi_scan_networks(aps, &n) != ESP_OK) {
      free(aps);
      message(h, "503 Service Unavailable",
              "Chưa quét được Wi-Fi. Chờ một lát rồi quét lại, hoặc nhập tên mạng.");
      return true;
    }
    cJSON *j = cJSON_CreateObject(),
          *arr = cJSON_AddArrayToObject(j, "networks");
    {
      /* Sort explicitly, then collapse roaming APs sharing an SSID. */
      for (int i = 1; i < n; i++) {
        wifi_ap_record_t ap = aps[i];
        int k = i;
        while (k > 0 && aps[k - 1].rssi < ap.rssi) { aps[k] = aps[k - 1]; k--; }
        aps[k] = ap;
      }
      for (int i = 0; i < n; i++) {
        if (!aps[i].ssid[0] || aps[i].primary < 1 || aps[i].primary > 14)
          continue;
        bool duplicate = false;
        for (int k = 0; k < i; k++)
          if (aps[k].primary >= 1 && aps[k].primary <= 14 && !strcmp((const char *)aps[k].ssid, (const char *)aps[i].ssid)) { duplicate = true; break; }
        if (duplicate) continue;
        cJSON *a = cJSON_CreateObject();
        cJSON_AddStringToObject(a, "ssid", (const char *)aps[i].ssid);
        cJSON_AddNumberToObject(a, "rssi", aps[i].rssi);
        cJSON_AddNumberToObject(a, "channel", aps[i].primary);
        cJSON_AddItemToArray(arr, a);
      }
    }
    free(aps);
    json(h, "200 OK", j);
    return true;
  }
  if (!strcmp(path, "/api/setup/handover") && !strcmp(method, "POST")) {
    if (!cloud_update_allowed()) {
      message(h, "403 Forbidden", "Giữ BOOT 5 giây trên mạch rồi bấm lại.");
      return true;
    }
    if (usb_printer_job_active() || cloud_update_busy() ||
        wifi_setup_pending()) {
      message(h, "409 Conflict", "Máy đang bận.");
      return true;
    }
    bool ok = wifi_handover() == ESP_OK;
    message(h, ok ? "202 Accepted" : "500 Internal Server Error",
            ok ? "Đã xóa Wi-Fi/IP. ESP sẽ khởi động lại khi rảnh; giữ nguyên "
                 "firmware HP."
               : "Không lưu được cấu hình.");
    return true;
  }
  if (strcmp(path, "/api/setup"))
    return false;
  if (strcmp(method, "POST")) {
    message(h, "405 Method Not Allowed", "Chỉ hỗ trợ POST.");
    return true;
  }
  char b[769];
  int n = airprint_http_read_body(h, b, 768);
  if (n <= 0 || n >= 768) {
    message(h, "400 Bad Request", "Dữ liệu quá dài hoặc trống.");
    return true;
  }
  b[n] = 0;
  cJSON *j = cJSON_ParseWithLength(b, n);
  const char *mode = value(j, "mode"), *ssid = value(j, "ssid"),
             *password = value(j, "password");
  network_config_t cfg = {0};
  bool valid =
      mode && (!strcmp(mode, "dhcp") ||
               (!strcmp(mode, "static") &&
                network_config_parse(&cfg, value(j, "ip"), value(j, "mask"),
                                     value(j, "gateway"), value(j, "dns"))));
  esp_err_t e = valid ? wifi_submit_setup(ssid, password, &cfg, false)
                      : ESP_ERR_INVALID_ARG;
  if (e == ESP_OK && cJSON_IsTrue(cJSON_GetObjectItemCaseSensitive(j, "agreed")))
    device_report_agreed();
  cJSON_Delete(j);
  memset(b, 0, sizeof(b));
  message(h,
          e == ESP_OK                ? "202 Accepted"
          : e == ESP_ERR_INVALID_ARG ? "400 Bad Request"
                                     : "409 Conflict",
          e == ESP_OK ? "Đang kết nối, vui lòng chờ tối đa 30 giây…"
          : e == ESP_ERR_INVALID_ARG
              ? "Tên Wi-Fi/mật khẩu/IP không hợp lệ. Mật khẩu 8–63 ký tự hoặc "
                "để trống cho mạng mở."
              : "Máy đang bận hoặc mất kết nối. Chờ máy rảnh rồi thử "
                "lại.");
  return true;
}
static void dns_task(void *arg) {
  int fd = -1;
  uint8_t q[512], out[528];
  const uint8_t ip[] = {192, 168, 4, 1};
  for (;;) {
    if (!wifi_setup_active()) {
      if (fd >= 0) {
        close(fd);
        fd = -1;
      }
      vTaskDelay(pdMS_TO_TICKS(500));
      continue;
    }
    if (fd < 0) {
      fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
      if (fd < 0) {
        vTaskDelay(pdMS_TO_TICKS(1000));
        continue;
      }
      struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(53)};
      inet_pton(AF_INET, APP_SETUP_IP, &a.sin_addr);
      struct timeval t = {.tv_sec = 1};
      setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &t, sizeof(t));
      if (bind(fd, (struct sockaddr *)&a, sizeof(a)) < 0) {
        close(fd);
        fd = -1;
        vTaskDelay(pdMS_TO_TICKS(1000));
        continue;
      }
    }
    struct sockaddr_in peer;
    socklen_t l = sizeof(peer);
    int n = recvfrom(fd, q, sizeof(q), 0, (struct sockaddr *)&peer, &l);
    if (n > 0) {
      size_t size = portal_dns_reply(q, n, out, sizeof(out), ip);
      if (size)
        sendto(fd, out, size, 0, (struct sockaddr *)&peer, l);
    }
  }
}
void setup_dns_start(void) {
  if (xTaskCreate(dns_task, "portal_dns", 3072, NULL, 2, NULL) != pdPASS)
    ESP_LOGE("setup", "DNS task allocation failed");
}
