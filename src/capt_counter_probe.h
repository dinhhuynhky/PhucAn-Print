// Trial build only (-DCAPT_COUNTER_PROBE=ON): asks an idle Canon CAPT printer
// for its own page counters and logs the raw replies in /diagnostics.txt.
#pragma once
void capt_counter_probe_start(void);
