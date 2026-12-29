// Shares the printer between the ESP and a computer on the printer's own USB
// port (LBP2900 with the ESP wired inside, docs/PHUCAN.md). Does nothing on a
// board without the wire.
#pragma once

#include <stdbool.h>

// Looks for the wire, takes ~150 ms. false: not wired, the ESP keeps the port.
// true: the USB port must start switched off, pc_share_start() turns it on.
bool pc_share_init(void);
void pc_share_start(void);
bool pc_share_pc_active(void);      // the computer has the printer
