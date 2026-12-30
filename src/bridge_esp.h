// The bridge edition (PRINTSERVER_PROFILE_BRIDGE): no printer on the USB port.
// The board stands in, on its own Wi-Fi, for a network printer whose address
// it was given, and announces that printer with mDNS (components/print_bridge).
#pragma once

#include <stdbool.h>

#include "airprint.h"
#include "esp_err.h"

// Loads the saved printer address, opens ports 631 and 9100, and starts asking
// the printer what it is. After airprint_esp_start.
esp_err_t bridge_esp_start(void);
// The printer answered when last asked.
bool bridge_esp_ready(void);
bool bridge_esp_busy(void);
void bridge_esp_status(airprint_status_t *st);
// The mDNS records of the printer; nothing until it has answered once.
// custom_name: "" = named after the printer.
esp_err_t bridge_esp_announce(const char *hostname, const char *custom_name, const char *board_uuid);
// "/" and /api/bridge
bool bridge_esp_http(airprint_http_t *h, const char *method, const char *path);
