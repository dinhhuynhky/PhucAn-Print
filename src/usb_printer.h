// USB host driver for a single USB printer-class device (interface class 7)
// on the ESP32-S3 OTG port, plus the scanner function of the same device.
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "capt_panel.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"

#define CANON_VID 0x04a9

typedef struct {
    uint16_t vid, pid;
    char manufacturer[48];
    char product[48];
    char serial[48];
    char device_id[384];        // IEEE 1284 Device ID, e.g. "MFG:Canon;CMD:...;MDL:MG2500 series;..."
    bool bidirectional;         // has a bulk IN endpoint
} usb_printer_info_t;

// Last status the printer reported on the back channel (IVEC GetStatusResponse)
typedef struct {
    bool valid;
    char state[24];             // "idle", "processing", ...
    char detail[48];            // e.g. "MarkerSupplyAttention"
    char data[240];             // Canon status fields, e.g. "BST:04;...;CIR:CL=000,BK=UK;..."
} usb_printer_status_t;

// Called from the USB client task on attach/detach of a printer-class device.
typedef void (*usb_printer_conn_cb_t)(bool connected, const usb_printer_info_t *info);

// port_on = false: the port stays off the bus until usb_printer_set_port(true)
esp_err_t usb_printer_start(usb_printer_conn_cb_t cb, bool port_on);
// Hands the USB lines to another host and takes them back (pc_share.h). Off
// ends a running job at once. The USB client task does the switching.
void usb_printer_set_port(bool on);
bool usb_printer_port_released(void);   // off, and D+/D- are not driven
bool usb_printer_connected(void);
bool usb_printer_get_info(usb_printer_info_t *out);
bool usb_printer_get_status(usb_printer_status_t *out);
bool usb_printer_job_active(void);      // a job (AirPrint or test page) holds the printer

// --- job I/O, one job at a time, from a single task -------------------------
esp_err_t usb_printer_job_begin(void);
// Buffered write; blocks while the printer is busy (it NAKs until it has room).
// Fails if the device disappears or the job is cancelled.
esp_err_t usb_printer_write(const uint8_t *data, size_t len);
// Sends any buffered data and waits until the printer has accepted it.
esp_err_t usb_printer_flush(void);
esp_err_t usb_printer_raw_write(const uint8_t *data, size_t len);
esp_err_t usb_printer_raw_flush(void);
// Returns 0 while no reply is available. An idle printer may NAK bulk IN.
int usb_printer_raw_poll_reply(uint8_t *buf, size_t len);
// CAPT binary back channel, byte count or -1. Only while a job owns the device.
int usb_printer_read(uint8_t *buf, size_t len, uint32_t timeout_ms);
// Waits until the back channel has delivered text containing `needle`.
// ESP_OK = found, ESP_ERR_TIMEOUT = not seen in time, ESP_ERR_NOT_SUPPORTED =
// the printer has no bulk IN endpoint.
esp_err_t usb_printer_wait_response(const char *needle, uint32_t timeout_ms);
void usb_printer_job_end(bool ok);
// Why the running job's I/O failed. Ask before usb_printer_job_end.
typedef enum {
    USB_JOB_OK,             // no USB error: look elsewhere
    USB_JOB_CANCELED,       // somebody stopped it
    USB_JOB_GONE,           // the printer left the bus
    USB_JOB_PORT_TAKEN,     // a computer has the port (usb_printer_set_port)
    USB_JOB_OUT_TIMEOUT,    // the printer takes no data
    USB_JOB_IN_TIMEOUT,     // the printer does not answer
    USB_JOB_TRANSFER,       // a transfer failed
} usb_job_error_t;
usb_job_error_t usb_printer_job_error(void);
bool usb_printer_needs_reconnect(void);
bool usb_printer_recovering(void);

// Abort a running job from any task: stops pending transfers and makes the
// job's write/flush calls fail with ESP_ERR_INVALID_STATE.
void usb_printer_cancel(void);
// Printer class GET_PORT_STATUS: bit 5 paper empty, bit 4 selected, bit 3 no error.
esp_err_t usb_printer_port_status(uint8_t *status);

// --- the Paper key and lamp of a Canon LBP2900/LBP3000, only between jobs.
// ESP_ERR_INVALID_STATE = the device is in use, try later; any other error =
// the printer did not answer as expected.
bool usb_printer_has_panel(void);
esp_err_t usb_printer_panel_status(capt_panel_status_t *st);
esp_err_t usb_printer_panel_set_lamp(bool blink);
#ifdef CAPT_COUNTER_PROBE
bool usb_printer_has_counters(void);
// One request and its reply while no job runs; ESP_ERR_INVALID_STATE = busy
esp_err_t usb_printer_capt_query(const uint8_t *req, size_t len, uint8_t *reply, size_t cap, size_t *got);
#endif
bool usb_printer_panel_lamp(void);      // told to blink; a job turns it off first

// --- scanner: the device's vendor-specific interface (interface 0 on the
// MG2500), Canon's pixma protocol on its bulk endpoints. A scan holds the
// device like a print job: one or the other.
#define USB_SCAN_ERROR (-1)
#define USB_SCAN_TIMEOUT (-2)
#define USB_SCAN_MAX_READ 8192      // = PIXMA_READ_CHUNK

bool usb_scanner_present(void);
bool usb_scanner_active(void);
esp_err_t usb_scanner_begin(void);
// Synchronous bulk transfers: bytes transferred (0 = zero-length packet),
// USB_SCAN_TIMEOUT or USB_SCAN_ERROR. A read returns one USB transfer of up
// to len (<= USB_SCAN_MAX_READ) bytes.
int usb_scanner_write(const uint8_t *data, size_t len, uint32_t timeout_ms);
int usb_scanner_read(uint8_t *buf, size_t len, uint32_t timeout_ms);
void usb_scanner_end(void);
