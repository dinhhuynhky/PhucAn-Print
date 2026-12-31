// Tells the shop's server that this board is online and how many pages it has
// printed (docs/MANAGE.md). Nothing is sent until someone allows it in the web
// UI, and printing never waits for it.
#pragma once
#include "airprint.h"
#include <stdbool.h>

// Asks the server again soon: someone looks for an update.
void device_report_now(void);
void device_report_start(bool (*online)(void));
// /api/report
bool device_report_http(airprint_http_t *h, const char *method, const char *path);
