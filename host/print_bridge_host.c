// The print bridge on the development machine (tools/test_print_bridge.py):
//   ./print_bridge_host selftest
//   ./print_bridge_host probe <printer>
//   ./print_bridge_host run <port> <raw port or 0> <printer>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#include "print_bridge.h"

static int selftest(void)
{
    static const struct { const char *text, *host; int port; } GOOD[] = {
        {"192.168.1.50", "192.168.1.50", 631},   {" 10.0.0.9:8631 \n", "10.0.0.9", 8631},
        {"may-in.lan", "may-in.lan", 631},       {"HP-1:631", "HP-1", 631},
    };
    static const char *const BAD[] = {
        "", " ", ":631", "192.168.1", "192.168.1.256", "127.0.0.1", "0.0.0.0", "239.1.1.1", "255.255.255.255",
        "10.0.0.9:", "10.0.0.9:0", "10.0.0.9:65536", "10.0.0.9:999999999", "10.0.0.9 x", "10.0.0.9:631/ipp",
        "http://10.0.0.9", "a\"b", "a\r\nHost: b",
        "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    };
    print_bridge_target_t t;
    int bad = 0;
    for (size_t i = 0; i < sizeof(GOOD) / sizeof(GOOD[0]); i++)
        if (!print_bridge_parse_target(GOOD[i].text, &t) || strcmp(t.host, GOOD[i].host) || t.port != GOOD[i].port)
            bad += printf("FAIL: refused or misread \"%s\"\n", GOOD[i].text) > 0;
    for (size_t i = 0; i < sizeof(BAD) / sizeof(BAD[0]); i++)
        if (print_bridge_parse_target(BAD[i], &t))
            bad += printf("FAIL: accepted \"%s\"\n", BAD[i]) > 0;
    printf("print bridge addresses: %s\n", bad ? "FAILED" : "ok");
    return bad != 0;
}

// Loopback is refused on the device but is where the tests run
static print_bridge_target_t target(const char *text)
{
    print_bridge_target_t t = {.port = 631};
    if (sscanf(text, "127.0.0.1:%hu", &t.port) == 1)
        strcpy(t.host, "127.0.0.1");
    else if (!print_bridge_parse_target(text, &t))
        exit(2);
    return t;
}

int main(int argc, char **argv)
{
    signal(SIGPIPE, SIG_IGN);
    if (argc == 2 && !strcmp(argv[1], "selftest"))
        return selftest();
    if (argc == 3 && !strcmp(argv[1], "probe")) {
        print_bridge_target_t t = target(argv[2]);
        print_bridge_info_t in;
        int r = print_bridge_probe(&t, &in);
        printf("%d|%s|%s|%s|%s|%s|%d|%d|%d\n", r, in.path, in.make_model, in.uuid, in.pdl, in.urf, in.color, in.duplex,
               in.state);
        return 0;
    }
    if (argc == 5 && !strcmp(argv[1], "run")) {
        print_bridge_target_t t = target(argv[4]);
        print_bridge_set_target(&t);
        if (print_bridge_start(atoi(argv[2]), atoi(argv[3])))
            return 1;
        for (;;) {
            print_bridge_stats_t s;
            sleep(1);
            print_bridge_get_stats(&s);
            printf("open=%d total=%u failed=%u up=%llu down=%llu\n", s.open, (unsigned)s.total, (unsigned)s.failed,
                   (unsigned long long)s.to_printer, (unsigned long long)s.to_client);
            fflush(stdout);
        }
    }
    return 2;
}
