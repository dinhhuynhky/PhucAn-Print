#include "error_codes.h"

#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

#ifdef ESP_PLATFORM
#include "esp_log.h"
#endif

static const error_code_t TABLE[] = {
#include "error_table.h"
};
#define NCODES ((int)(sizeof(TABLE) / sizeof(TABLE[0])))

const error_code_t *error_code_find(const char *code)
{
    for (int i = 0; code && i < NCODES; i++)
        if (!strcmp(TABLE[i].code, code))
            return &TABLE[i];
    return NULL;
}

const char *error_code_for_reason(const char *reason)
{
    for (int i = 0; reason && i < NCODES; i++)
        if (TABLE[i].reason && !strcmp(TABLE[i].reason, reason))
            return TABLE[i].code;
    return NULL;
}

static pthread_mutex_t s_lock = PTHREAD_MUTEX_INITIALIZER;
static struct {
    const char *code;
    char detail[ERROR_DETAIL_MAX];
    int count;
    time_t at;                  // monotonic: the clock may be set later
} s_log[ERROR_LOG_MAX];         // newest first
static int s_n;
static bool s_now[NCODES];

static time_t uptime(void)
{
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec;
}

static void add_locked(const error_code_t *e, const char *detail)
{
    char text[ERROR_DETAIL_MAX];
    snprintf(text, sizeof(text), "%s", detail ? detail : "");
#ifdef ESP_PLATFORM
    ESP_LOGW("error", "%s %s%s%s", e->code, e->label, text[0] ? ": " : "", text);
#endif
    // the same one again moves to the front, else the oldest makes room
    int from = 0;
    while (from < s_n && (s_log[from].code != e->code || strcmp(s_log[from].detail, text) != 0))
        from++;
    int count = from < s_n ? s_log[from].count + 1 : 1;
    if (from == ERROR_LOG_MAX)
        from--;
    else if (from == s_n)
        s_n++;
    memmove(&s_log[1], &s_log[0], (size_t)from * sizeof(s_log[0]));
    s_log[0].code = e->code;
    memcpy(s_log[0].detail, text, sizeof(text));
    s_log[0].count = count;
    s_log[0].at = uptime();
}

void error_log_add(const char *code, const char *detail)
{
    const error_code_t *e = error_code_find(code);
    if (!e)
        return;
    pthread_mutex_lock(&s_lock);
    add_locked(e, detail);
    pthread_mutex_unlock(&s_lock);
}

int error_log_get(error_entry_t *out, int max)
{
    time_t now = uptime();
    pthread_mutex_lock(&s_lock);
    int n = s_n < max ? s_n : max;
    for (int i = 0; i < n; i++) {
        snprintf(out[i].code, sizeof(out[i].code), "%s", s_log[i].code);
        memcpy(out[i].detail, s_log[i].detail, sizeof(out[i].detail));
        out[i].count = s_log[i].count;
        out[i].ago = (long)(now - s_log[i].at);
    }
    pthread_mutex_unlock(&s_lock);
    return n;
}

void error_log_current(const char *const *codes, int n)
{
    bool now[NCODES] = {false};
    for (int i = 0; i < n; i++) {
        const error_code_t *e = error_code_find(codes[i]);
        if (e)
            now[e - TABLE] = true;
    }
    pthread_mutex_lock(&s_lock);
    for (int i = 0; i < NCODES; i++)
        if (now[i] && !s_now[i])
            add_locked(&TABLE[i], NULL);
    memcpy(s_now, now, sizeof(now));
    pthread_mutex_unlock(&s_lock);
}
