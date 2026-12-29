// The Canon LBP2900's own Paper key and lamp as the board's button and light,
// for a board closed up inside the printer. No extra wires: both go over USB.
#pragma once

// Call when a printer is attached; starts the task once, on a printer that
// has the panel.
void canon_panel_start(void);
