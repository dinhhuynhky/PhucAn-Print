#include "print_bridge.h"

#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <time.h>
#include <unistd.h>

#ifdef ESP_PLATFORM
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "lwip/netdb.h"
#include "lwip/sockets.h"
static const char *TAG = "print_bridge";
#define LOGI(...) ESP_LOGI(TAG, __VA_ARGS__)
#define LOGW(...) ESP_LOGW(TAG, __VA_ARGS__)
#define BULK_ALLOC(n) heap_caps_malloc_prefer((n), 2, MALLOC_CAP_SPIRAM, MALLOC_CAP_DEFAULT)
#else
#include <arpa/inet.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/select.h>
#include <sys/socket.h>
#define LOGI(...) (fprintf(stderr, "I print_bridge: " __VA_ARGS__), fputc('\n', stderr))
#define LOGW(...) (fprintf(stderr, "W print_bridge: " __VA_ARGS__), fputc('\n', stderr))
#define BULK_ALLOC(n) malloc(n)
#endif

#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0
#endif

#include "ipp.h"

#define RAW_TARGET_PORT 9100
#define MAX_LINKS 6             // 2 sockets each; the web UI needs some of the 28 too
#define BUF_SIZE 8192           // per direction
#define CONNECT_TIMEOUT_S 6
#define IDLE_TIMEOUT_S 150      // nothing waiting to be sent: an abandoned keep-alive connection
#define STALL_TIMEOUT_S 900     // data waiting: the printer may be out of paper
#define PROBE_TIMEOUT_S 5
#define PROBE_MAX_REPLY (64 * 1024)

static long now_s(void)
{
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long)ts.tv_sec;
}

// ---------------------------------------------------------------------------
// target

static pthread_mutex_t s_lock = PTHREAD_MUTEX_INITIALIZER;     // s_target, s_stats
static print_bridge_target_t s_target;
static print_bridge_stats_t s_stats;

bool print_bridge_parse_target(const char *text, print_bridge_target_t *out)
{
    print_bridge_target_t t = {.port = 631};
    if (!text || !out)
        return false;
    while (*text == ' ' || *text == '\t')
        text++;
    size_t len = strcspn(text, ": \t\r\n");
    if (len == 0 || len >= sizeof(t.host))
        return false;
    bool numeric = true;
    for (size_t i = 0; i < len; i++) {
        char c = text[i];
        bool digit = c >= '0' && c <= '9';
        if (!digit && c != '.')
            numeric = false;
        if (!digit && c != '.' && c != '-' && !(c >= 'a' && c <= 'z') && !(c >= 'A' && c <= 'Z'))
            return false;
        t.host[i] = c;
    }
    const char *p = text + len;
    if (*p == ':') {
        long port = 0;
        int digits = 0;
        for (p++; *p >= '0' && *p <= '9' && digits < 6; p++, digits++)
            port = port * 10 + (*p - '0');
        if (!digits || port < 1 || port > 65535)
            return false;
        t.port = (uint16_t)port;
    }
    if (p[strspn(p, " \t\r\n")])
        return false;
    if (numeric) {
        struct in_addr a;
        if (inet_pton(AF_INET, t.host, &a) != 1)
            return false;
        uint32_t first = ntohl(a.s_addr) >> 24;
        if (first == 0 || first == 127 || first >= 224)
            return false;
    }
    *out = t;
    return true;
}

void print_bridge_set_target(const print_bridge_target_t *target)
{
    pthread_mutex_lock(&s_lock);
    s_target = *target;
    pthread_mutex_unlock(&s_lock);
}

static bool resolve(const char *host, uint16_t port, struct sockaddr_in *out)
{
    memset(out, 0, sizeof(*out));
    out->sin_family = AF_INET;
    out->sin_port = htons(port);
    if (inet_pton(AF_INET, host, &out->sin_addr) == 1)
        return true;
    struct addrinfo hints = {.ai_family = AF_INET, .ai_socktype = SOCK_STREAM}, *r = NULL;
    if (getaddrinfo(host, NULL, &hints, &r) != 0 || !r)
        return false;
    out->sin_addr = ((struct sockaddr_in *)r->ai_addr)->sin_addr;
    freeaddrinfo(r);
    return true;
}

static void set_nonblocking(int fd)
{
    fcntl(fd, F_SETFL, fcntl(fd, F_GETFL, 0) | O_NONBLOCK);
}

static int start_connect(const struct sockaddr_in *a)
{
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0)
        return -1;
    set_nonblocking(fd);
    if (connect(fd, (const struct sockaddr *)a, sizeof(*a)) < 0 && errno != EINPROGRESS) {
        close(fd);
        return -1;
    }
    return fd;
}

static int socket_error(int fd)
{
    int e = 0;
    socklen_t l = sizeof(e);
    if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &e, &l) < 0)
        return errno;
    return e;
}

// ---------------------------------------------------------------------------
// passing bytes on

typedef struct {
    uint8_t *data;              // BUF_SIZE
    size_t pos, len;            // unsent: data[pos .. pos+len)
    bool eof;                   // the reading side is done
    bool closed;                // and the writing side was told
} pipe_t;

typedef struct {
    int client, printer;        // -1 = free link
    bool connecting, raw;
    long since;                 // last progress, or start of the connect
    pipe_t up, down;            // client -> printer, printer -> client
} link_t;

typedef struct {
    int fd;
    bool raw;
} listener_t;

static link_t s_links[MAX_LINKS];
static listener_t s_listeners[2];
static int s_nlisteners;

static void link_close(link_t *k)
{
    close(k->client);
    close(k->printer);
    k->client = k->printer = -1;
    pthread_mutex_lock(&s_lock);
    s_stats.open--;
    pthread_mutex_unlock(&s_lock);
}

// Tells an HTTP client at once instead of leaving it to time out.
static void refuse(int fd, bool raw)
{
    static const char busy[] = "HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nRetry-After: 5\r\n"
                               "Connection: close\r\n\r\n";
    if (!raw)
        send(fd, busy, sizeof(busy) - 1, MSG_NOSIGNAL | MSG_DONTWAIT);
}

static void count_failure(void)
{
    pthread_mutex_lock(&s_lock);
    s_stats.failed++;
    pthread_mutex_unlock(&s_lock);
}

static void accept_link(const listener_t *l)
{
    int fd = accept(l->fd, NULL, NULL);
    if (fd < 0)
        return;
    set_nonblocking(fd);
    link_t *k = NULL;
    for (int i = 0; i < MAX_LINKS && !k; i++)
        if (s_links[i].client < 0)
            k = &s_links[i];
    pthread_mutex_lock(&s_lock);
    print_bridge_target_t t = s_target;
    pthread_mutex_unlock(&s_lock);
    struct sockaddr_in a;
    int up = -1;
    if (k && t.host[0] && resolve(t.host, l->raw ? RAW_TARGET_PORT : t.port, &a))
        up = start_connect(&a);
    if (up < 0) {
        LOGW("connection refused: %s", !k ? "too many open" : !t.host[0] ? "no printer set" : "printer not found");
        count_failure();
        refuse(fd, l->raw);
        close(fd);
        return;
    }
    int one = 1;
    setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
    setsockopt(up, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
    uint8_t *ub = k->up.data, *db = k->down.data;
    memset(k, 0, sizeof(*k));
    k->up.data = ub;
    k->down.data = db;
    k->client = fd;
    k->printer = up;
    k->connecting = true;
    k->raw = l->raw;
    k->since = now_s();
    pthread_mutex_lock(&s_lock);
    s_stats.open++;
    s_stats.total++;
    pthread_mutex_unlock(&s_lock);
}

static bool would_block(void)
{
    return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR;
}

// One direction, as far as it goes without waiting. False = the link is dead.
static bool pump(pipe_t *p, int from, int to, bool readable, bool writable, uint64_t *count, long *since)
{
    if (readable && !p->eof && p->len == 0) {
        int n = (int)recv(from, p->data, BUF_SIZE, 0);
        if (n > 0) {
            p->pos = 0;
            p->len = (size_t)n;
            *since = now_s();
            writable = true;    // most likely; a full socket only says EAGAIN
        } else if (n == 0) {
            p->eof = true;
        } else if (!would_block()) {
            return false;
        }
    }
    if (writable && p->len) {
        int n = (int)send(to, p->data + p->pos, p->len, MSG_NOSIGNAL);
        if (n > 0) {
            p->pos += (size_t)n;
            p->len -= (size_t)n;
            *count += (uint64_t)n;
            *since = now_s();
        } else if (n < 0 && !would_block()) {
            return false;
        }
    }
    if (p->eof && !p->len && !p->closed) {
        p->closed = true;
        shutdown(to, SHUT_WR);
    }
    return true;
}

static void *bridge_thread(void *arg)
{
    (void)arg;
    for (;;) {
        fd_set rd, wr;
        FD_ZERO(&rd);
        FD_ZERO(&wr);
        int top = -1;
#define WATCH(fd, set) do { FD_SET((fd), &(set)); if ((fd) > top) top = (fd); } while (0)
        for (int i = 0; i < s_nlisteners; i++)
            WATCH(s_listeners[i].fd, rd);
        for (int i = 0; i < MAX_LINKS; i++) {
            link_t *k = &s_links[i];
            if (k->client < 0)
                continue;
            if (k->connecting) {
                WATCH(k->printer, wr);
                continue;
            }
            // a full buffer stops the reading: the sender waits for the printer
            if (k->up.len)
                WATCH(k->printer, wr);
            else if (!k->up.eof)
                WATCH(k->client, rd);
            if (k->down.len)
                WATCH(k->client, wr);
            else if (!k->down.eof)
                WATCH(k->printer, rd);
        }
        struct timeval tv = {.tv_sec = 1};
        int ready = select(top + 1, &rd, &wr, NULL, &tv);
        if (ready < 0) {
            usleep(20000);
            continue;
        }
        long now = now_s();
        for (int i = 0; i < MAX_LINKS; i++) {
            link_t *k = &s_links[i];
            if (k->client < 0)
                continue;
            if (k->connecting) {
                bool answered = ready > 0 && FD_ISSET(k->printer, &wr);
                if (answered && socket_error(k->printer) == 0) {
                    k->connecting = false;
                    k->since = now;
                } else if (answered || now - k->since >= CONNECT_TIMEOUT_S) {
                    LOGW("the printer does not answer");
                    count_failure();
                    refuse(k->client, k->raw);
                    link_close(k);
                }
                continue;
            }
            uint64_t up = 0, down = 0;
            bool alive = true;
            if (ready > 0)
                alive = pump(&k->up, k->client, k->printer, FD_ISSET(k->client, &rd), FD_ISSET(k->printer, &wr), &up,
                             &k->since) &&
                        pump(&k->down, k->printer, k->client, FD_ISSET(k->printer, &rd), FD_ISSET(k->client, &wr),
                             &down, &k->since);
            if (up || down) {
                pthread_mutex_lock(&s_lock);
                s_stats.to_printer += up;
                s_stats.to_client += down;
                pthread_mutex_unlock(&s_lock);
            }
            // once the printer is done there is nobody left to read a request
            bool done = k->down.closed;
            long limit = k->up.len || k->down.len ? STALL_TIMEOUT_S : IDLE_TIMEOUT_S;
            if (!alive || done || now - k->since >= limit)
                link_close(k);
        }
        if (ready > 0)
            for (int i = 0; i < s_nlisteners; i++)
                if (FD_ISSET(s_listeners[i].fd, &rd))
                    accept_link(&s_listeners[i]);
    }
    return NULL;
}

static bool listen_on(int port, bool raw)
{
    int fd = socket(AF_INET, SOCK_STREAM, 0), one = 1;
    if (fd < 0)
        return false;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
    struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons((uint16_t)port)};
    a.sin_addr.s_addr = htonl(INADDR_ANY);
    if (bind(fd, (struct sockaddr *)&a, sizeof(a)) < 0 || listen(fd, 4) < 0) {
        close(fd);
        return false;
    }
    set_nonblocking(fd);
    s_listeners[s_nlisteners++] = (listener_t){.fd = fd, .raw = raw};
    return true;
}

int print_bridge_start(int ipp_port, int raw_port)
{
    for (int i = 0; i < MAX_LINKS; i++) {
        s_links[i].client = s_links[i].printer = -1;
        s_links[i].up.data = BULK_ALLOC(BUF_SIZE);
        s_links[i].down.data = BULK_ALLOC(BUF_SIZE);
        if (!s_links[i].up.data || !s_links[i].down.data)
            return -1;
    }
    if (!listen_on(ipp_port, false) || (raw_port && !listen_on(raw_port, true)))
        return -1;
    pthread_attr_t attr;
    pthread_t th;
    pthread_attr_init(&attr);
    pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
#ifdef ESP_PLATFORM
    pthread_attr_setstacksize(&attr, 6144);
#endif
    int r = pthread_create(&th, &attr, bridge_thread, NULL);
    pthread_attr_destroy(&attr);
    return r ? -1 : 0;
}

void print_bridge_get_stats(print_bridge_stats_t *out)
{
    pthread_mutex_lock(&s_lock);
    *out = s_stats;
    pthread_mutex_unlock(&s_lock);
}

// ---------------------------------------------------------------------------
// asking the printer

static bool wait_fd(int fd, bool write, long deadline)
{
    fd_set set;
    FD_ZERO(&set);
    FD_SET(fd, &set);
    long left = deadline - now_s();
    if (left <= 0)
        return false;
    struct timeval tv = {.tv_sec = left};
    return select(fd + 1, write ? NULL : &set, write ? &set : NULL, NULL, &tv) > 0;
}

static bool send_all(int fd, const void *data, size_t len, long deadline)
{
    const uint8_t *p = data;
    while (len) {
        if (!wait_fd(fd, true, deadline))
            return false;
        int n = (int)send(fd, p, len, MSG_NOSIGNAL);
        if (n < 0 && would_block())
            continue;
        if (n <= 0)
            return false;
        p += n;
        len -= (size_t)n;
    }
    return true;
}

// Value of a header in a NUL terminated header block, NULL if absent
static const char *header(const char *head, const char *name)
{
    size_t n = strlen(name);
    for (const char *p = strstr(head, "\r\n"); p; p = strstr(p, "\r\n")) {
        p += 2;
        if (!strncasecmp(p, name, n) && p[n] == ':')
            return p + n + 1 + strspn(p + n + 1, " \t");
    }
    return NULL;
}

// In place; the body's new length, or -1 while it is incomplete or if it is malformed
static long dechunk(uint8_t *body, size_t len, bool *bad)
{
    size_t in = 0, out = 0;
    for (;;) {
        size_t size = 0, digits = 0;
        while (in < len) {
            int c = body[in], v = c >= '0' && c <= '9' ? c - '0' : (c | 32) >= 'a' && (c | 32) <= 'f' ? (c | 32) - 'a' + 10 : -1;
            if (v < 0)
                break;
            size = size * 16 + (size_t)v;
            in++;
            if (++digits > 6) {
                *bad = true;
                return -1;
            }
        }
        while (in < len && body[in] != '\n')
            in++;
        if (in >= len)
            return -1;
        in++;
        if (!digits) {
            *bad = true;
            return -1;
        }
        if (size == 0)
            return (long)out;
        if (len - in < size + 2)
            return -1;
        memmove(body + out, body + in, size);
        out += size;
        in += size + 2;
    }
}

typedef struct {
    const uint8_t *p;
    size_t len;
} mem_t;

static int mem_read(void *ctx, uint8_t *buf, size_t n)
{
    mem_t *m = ctx;
    if (n > m->len)
        return -1;
    memcpy(buf, m->p, n);
    m->p += n;
    m->len -= n;
    return (int)n;
}

// All values of an attribute, comma separated; whole values only
static void join(const ipp_request_t *r, const char *name, char *out, size_t cap)
{
    out[0] = 0;
    size_t used = 0;
    int i = ipp_find_index(r, IPP_TAG_PRINTER, name);
    for (int first = i; i >= 0 && i < r->nattrs && (i == first || r->attrs[i].name_len == 0); i++) {
        size_t n = r->attrs[i].value_len;
        if (r->attrs[i].tag < IPP_TAG_TEXT || used + (used > 0) + n + 1 > cap)
            continue;
        if (used)
            out[used++] = ',';
        memcpy(out + used, r->attrs[i].value, n);
        used += n;
        out[used] = 0;
    }
}

static bool has_value(const ipp_request_t *r, const char *name, const char *prefix)
{
    int i = ipp_find_index(r, IPP_TAG_PRINTER, name);
    for (int first = i; i >= 0 && i < r->nattrs && (i == first || r->attrs[i].name_len == 0); i++)
        if (r->attrs[i].value_len >= strlen(prefix) && !memcmp(r->attrs[i].value, prefix, strlen(prefix)))
            return true;
    return false;
}

// Control characters would break the TXT record and the page
static void clean(char *s)
{
    for (; *s; s++)
        if ((unsigned char)*s < 0x20 || *s == 0x7f)
            *s = ' ';
}

static bool parse_reply(const uint8_t *body, size_t len, print_bridge_info_t *info)
{
    ipp_request_t *r = malloc(sizeof(*r));
    if (!r)
        return false;
    mem_t m = {body, len};
    int err = ipp_request_read(r, mem_read, &m);
    // for a response, op is the status: 0x00xx = successful
    bool ok = err == 0 && r->op < 0x0100 && ipp_find(r, IPP_TAG_PRINTER, "document-format-supported");
    if (ok) {
        char uuid[64];
        ipp_attr_str(ipp_find(r, IPP_TAG_PRINTER, "printer-make-and-model"), info->make_model, sizeof(info->make_model));
        ipp_attr_str(ipp_find(r, IPP_TAG_PRINTER, "printer-dns-sd-name"), info->name, sizeof(info->name));
        ipp_attr_str(ipp_find(r, IPP_TAG_PRINTER, "printer-uuid"), uuid, sizeof(uuid));
        snprintf(info->uuid, sizeof(info->uuid), "%.47s", !strncasecmp(uuid, "urn:uuid:", 9) ? uuid + 9 : uuid);
        join(r, "document-format-supported", info->pdl, sizeof(info->pdl));
        join(r, "urf-supported", info->urf, sizeof(info->urf));
        const ipp_attr_t *color = ipp_find(r, IPP_TAG_PRINTER, "color-supported");
        info->color = color && color->value_len == 1 && color->value[0];
        info->duplex = has_value(r, "sides-supported", "two-sided");
        info->state = ipp_attr_int(ipp_find(r, IPP_TAG_PRINTER, "printer-state"), 0);
        if (!info->make_model[0])
            snprintf(info->make_model, sizeof(info->make_model), "Printer");
        clean(info->make_model);
        clean(info->name);
        clean(info->uuid);
        clean(info->pdl);
        clean(info->urf);
    }
    ipp_request_free(r);
    free(r);
    return ok;
}

static bool ask(int fd, const print_bridge_target_t *t, const char *path, print_bridge_info_t *info)
{
    long deadline = now_s() + PROBE_TIMEOUT_S;
    static const char *const WANTED[] = {
        "printer-make-and-model", "printer-dns-sd-name", "printer-uuid", "printer-state", "color-supported",
        "sides-supported", "urf-supported", "document-format-supported", NULL,
    };
    char uri[160], head[320];
    snprintf(uri, sizeof(uri), "ipp://%s:%u%s", t->host, t->port, path);
    ipp_out_t o;
    ipp_out_init(&o);
    ipp_out_header(&o, 1, 1, IPP_OP_GET_PRINTER_ATTRIBUTES, 1);
    ipp_out_group(&o, IPP_TAG_OPERATION);
    ipp_out_str(&o, IPP_TAG_CHARSET, "attributes-charset", "utf-8");
    ipp_out_str(&o, IPP_TAG_LANGUAGE, "attributes-natural-language", "en");
    ipp_out_str(&o, IPP_TAG_URI, "printer-uri", uri);
    ipp_out_strs(&o, IPP_TAG_KEYWORD, "requested-attributes", WANTED);
    ipp_out_end(&o);
    int n = snprintf(head, sizeof(head),
                     "POST %s HTTP/1.1\r\nHost: %s:%u\r\nContent-Type: application/ipp\r\nContent-Length: %u\r\n"
                     "Connection: close\r\n\r\n",
                     path, t->host, t->port, (unsigned)o.len);
    bool sent = !o.oom && send_all(fd, head, (size_t)n, deadline) && send_all(fd, o.buf, o.len, deadline);
    ipp_out_free(&o);
    uint8_t *buf = sent ? BULK_ALLOC(PROBE_MAX_REPLY + 1) : NULL;
    if (!buf)
        return false;

    bool ok = false, bad = false;
    size_t len = 0;
    while (!bad && len < PROBE_MAX_REPLY && wait_fd(fd, false, deadline)) {
        int got = (int)recv(fd, buf + len, PROBE_MAX_REPLY - len, 0);
        if (got < 0 && would_block())
            continue;
        if (got < 0)
            break;
        len += (size_t)got;
        buf[len] = 0;
        char *end = strstr((char *)buf, "\r\n\r\n");
        if (end) {
            int status = 0;
            if (sscanf((char *)buf, "HTTP/%*d.%*d %d", &status) != 1)
                break;
            if (status == 100) {    // Continue: the real answer follows
                size_t skip = (size_t)(end + 4 - (char *)buf);
                memmove(buf, buf + skip, len - skip + 1);
                len -= skip;
                if (got)
                    continue;
                break;
            }
            if (status != 200)
                break;
            uint8_t *body = (uint8_t *)end + 4;
            size_t have = len - (size_t)(body - buf);
            end[2] = 0;             // so that header() stops at the body
            const char *cl = header((char *)buf, "Content-Length"), *te = header((char *)buf, "Transfer-Encoding");
            bool chunked = te && !strncasecmp(te, "chunked", 7);
            unsigned long want = cl ? strtoul(cl, NULL, 10) : 0;
            end[2] = '\r';
            long size = -1;
            if (chunked) {
                // dechunk works in place: only on a complete body, so on a copy
                uint8_t *copy = BULK_ALLOC(have + 1);
                if (!copy)
                    break;
                memcpy(copy, body, have);
                size = dechunk(copy, have, &bad);
                if (size >= 0)
                    ok = parse_reply(copy, (size_t)size, info);
                free(copy);
            } else if (cl ? have >= want : got == 0) {
                size = (long)(cl ? want : have);
                ok = parse_reply(body, (size_t)size, info);
            }
            if (size >= 0)
                break;
        }
        if (got == 0)
            break;
    }
    free(buf);
    return ok;
}

print_bridge_result_t print_bridge_probe(const print_bridge_target_t *target, print_bridge_info_t *info)
{
    static const char *const PATHS[] = {"/ipp/print", "/ipp/printer", "/ipp", "/"};
    struct sockaddr_in a;
    memset(info, 0, sizeof(*info));
    if (!target->host[0] || !resolve(target->host, target->port, &a))
        return PRINT_BRIDGE_UNREACHABLE;
    for (size_t i = 0; i < sizeof(PATHS) / sizeof(PATHS[0]); i++) {
        int fd = start_connect(&a);
        if (fd < 0 || !wait_fd(fd, true, now_s() + PROBE_TIMEOUT_S) || socket_error(fd) != 0) {
            if (fd >= 0)
                close(fd);
            return i ? PRINT_BRIDGE_NOT_IPP : PRINT_BRIDGE_UNREACHABLE;
        }
        bool ok = ask(fd, target, PATHS[i], info);
        close(fd);
        if (ok) {
            snprintf(info->path, sizeof(info->path), "%s", PATHS[i]);
            LOGI("printer: %s at %s:%u%s, AirPrint %s", info->make_model, target->host, target->port, info->path,
                 info->urf[0] ? "yes" : "no");
            return PRINT_BRIDGE_OK;
        }
    }
    return PRINT_BRIDGE_NOT_IPP;
}
