// Stands in for a network printer that clients cannot see: listens on the
// printer's ports, passes the bytes to the printer unchanged, and asks the
// printer what it is so it can be announced here. Portable (BSD sockets +
// pthreads), used on the ESP32 and by host/print_bridge_host.c.
#pragma once

#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    char host[64];              // IPv4 address or host name, "" = not set
    uint16_t port;              // IPP port, 631 unless written after a colon
} print_bridge_target_t;

// "192.168.1.50", "192.168.1.50:631" or "printer.lan"; surrounding spaces are fine.
bool print_bridge_parse_target(const char *text, print_bridge_target_t *out);

// What the printer says it is (Get-Printer-Attributes)
typedef struct {
    char path[48];              // resource, "/ipp/print"
    char make_model[96];
    char name[64];              // DNS-SD name the printer uses itself, "" if it does not say
    char uuid[48];              // without urn:uuid:, "" if none
    char pdl[200];              // document formats, comma separated
    char urf[128];              // "" = the printer does not speak AirPrint
    bool color, duplex;
    int state;                  // 3 idle, 4 printing, 5 stopped
} print_bridge_info_t;

typedef enum {
    PRINT_BRIDGE_OK = 0,
    PRINT_BRIDGE_UNREACHABLE,   // no TCP connection
    PRINT_BRIDGE_NOT_IPP,       // answers, but not as an IPP printer
} print_bridge_result_t;

// Asks the printer, trying the usual resource paths. Blocks for some seconds.
print_bridge_result_t print_bridge_probe(const print_bridge_target_t *target, print_bridge_info_t *info);

// Where new connections go; those already open stay with the old printer.
void print_bridge_set_target(const print_bridge_target_t *target);

// Listens on ipp_port (to the target's port) and, unless 0, raw_port (to 9100).
int print_bridge_start(int ipp_port, int raw_port);

typedef struct {
    int open;                   // connections being passed on now
    uint32_t total, failed;     // since boot; failed = the printer did not answer
    uint64_t to_printer, to_client;
} print_bridge_stats_t;
void print_bridge_get_stats(print_bridge_stats_t *out);

#ifdef __cplusplus
}
#endif
