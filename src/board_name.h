// The names a board goes by when nobody chose one. Two boards on one network
// must differ, so each ends in the board's own four hex digits: the ones in
// the name of its setup hotspot (PhucAn-Print-3FA2).
#pragma once

const char *board_id(void);             // "3FA2"
const char *board_hostname(void);       // "phucan-print-3fa2", <that>.local on the network
const char *board_printer_name(void);   // "Phuc An Printer 3FA2"

// Boards up to 3.0.0-RC8 were all HOSTNAME.local. A board that was on the
// Wi-Fi then also answers to that name, unless another device already does.
// Call after mDNS started.
void board_old_hostname_start(void);
