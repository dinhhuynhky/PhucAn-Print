#pragma once
#include "airprint.h"
#include <stdbool.h>
void cloud_update_start(void);
// What the shop chose for this board on the management page: the dev channel or the released
// one, and another edition ("hp", "hp/p1006"; NULL: the one it runs). A change installs that
// channel's version, also when it is an older one.
void cloud_update_target(bool dev, const char *profile, const char *edition);
bool cloud_update_dev(void);
bool cloud_update_http(airprint_http_t *h, const char *method,
                       const char *path);
bool cloud_update_busy(void);
bool cloud_update_allowed(void);
void cloud_update_arm(void);
