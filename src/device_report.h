// Tells the shop's server that this board is online and how many pages it has
// printed (docs/MANAGE.md). It does so from the start until someone turns it
// off in the web UI, and printing never waits for it.
#pragma once
#include "airprint.h"
#include <stdbool.h>

// Asks the server again soon: someone looks for an update.
void device_report_now(void);
void device_report_start(bool (*online)(void));
// The terms on the setup page were agreed to: the web UI need not mention the report again.
// A board where it was turned off keeps it off.
void device_report_agreed(void);
bool device_report_available(void);
// /api/report
bool device_report_http(airprint_http_t *h, const char *method, const char *path);
