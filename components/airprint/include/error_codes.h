// The error codes shown to people: the web UI, the device's screen and the log.
// The table is error_codes.json; tools/gen_error_codes.py makes the C from it.
#pragma once

#include <stdbool.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    const char *code;           // "E03"
    const char *reason;         // the IPP printer-state-reasons keyword, NULL = none
    const char *label;          // ASCII, up to 20 characters, for a small screen
    const char *name;           // Vietnamese, UTF-8
} error_code_t;

const error_code_t *error_code_find(const char *code);              // NULL = not in the table
const char *error_code_for_reason(const char *reason);              // NULL = none

// The last errors since the board started, newest first. Any task may record;
// the same error again only counts up. detail: raw values for a technician, ASCII.
#define ERROR_LOG_MAX 16
#define ERROR_DETAIL_MAX 96
typedef struct {
    char code[4];
    char detail[ERROR_DETAIL_MAX];
    int count;
    long ago;                   // seconds since the last time
} error_entry_t;

void error_log_add(const char *code, const char *detail);           // detail may be NULL
int error_log_get(error_entry_t *out, int max);
// The problems there are right now: those that were not there last time are recorded.
void error_log_current(const char *const *codes, int n);

#ifdef __cplusplus
}
#endif
