// The printer driver (the one of the attached printer, else the one the
// firmware is built for: CONFIG_PRINTER_DRIVER), its handshake with the
// printer, and the button's test page job: the driver
// renders the page line by line and it goes to the printer (or, for a dry
// run, into a CRC so the output can be compared with the host harness:
// `host/bjl_host testpage <dpi> out.prn`).
#pragma once

#include <stdbool.h>
#include <stdint.h>

#include "esp_err.h"
#include "printer_driver.h"
#include "usb_printer.h"

typedef struct {
    uint32_t bytes;     // stream size
    uint32_t crc32;     // stream CRC-32 (dry run only)
    uint32_t ms;        // wall time
} print_stats_t;

// The driver of the last printer plugged in, else the one chosen in
// menuconfig ("Printer server" menu).
const printer_driver_t *print_job_driver(void);
// A printer was plugged in: picks its driver (printer_driver_match). True if
// print_job_driver() changed.
bool print_job_supported(void);
bool print_job_set_printer(const usb_printer_info_t *info);
// A driver's handshake point (printer_io_t.sync): sends what is buffered and
// waits a while for the printer's reply to `what`; 0, or -1 if the printer is gone.
int print_job_sync(const char *what);
// The error code (error_codes.h) of the running job that failed: what the driver
// told (code, NULL = nothing) and what the USB port saw. Adds to detail. NULL =
// somebody canceled it. Call it before usb_printer_job_end.
const char *print_job_fault(const char *code, char *detail, size_t n);
// Test page resolution chosen in menuconfig
int print_job_default_dpi(void);
// Pages printed through this board since it was set up, kept in NVS. The
// printers do not report a total of their own.
uint32_t print_job_pages(void);
void print_job_add_pages(int pages);
// The attached printer's serial number: its USB descriptor, else its IEEE 1284
// ID. "" = it reports none.
void print_job_serial(char *out, size_t n);
esp_err_t print_job_test_page(bool dry_run, int dpi, print_stats_t *stats);
// Nozzle check or head cleaning on the attached inkjet, in a task of its own.
// ESP_ERR_NOT_SUPPORTED: the printer has none; ESP_ERR_INVALID_STATE: no printer,
// or it is busy (printing, or still cleaning).
esp_err_t print_job_maintenance(printer_maintenance_t what);
