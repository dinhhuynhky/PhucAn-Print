// What the board says about itself and its network. Polled slowly: these
// routes are not part of the /events stream.

export interface SetupStatus {
  connected: boolean;
  pending: boolean;
  ap: boolean;
  busy: boolean;
  error: number; // 0, 3 = could not join, 4 = joined but no address from DHCP, 5 = could not save
  ip: string;
  ap_name: string;
  mac?: string; // the Wi-Fi address the router sees
  firmware: string;
  reports?: boolean; // built to report to the shop's server
  hostname?: string; // firmware that does not send it: the row is hidden
}

export const board = $state({
  status: null as SetupStatus | null,
  wifi: null as { connected: boolean; rssi: number; ssid: string } | null,
});

async function json<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: 'no-store' });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function readBoard() {
  // one after the other: the board has few connections to give
  const status = await json<SetupStatus>('/api/setup/status');
  if (status) board.status = status;
  const wifi = await json<{ connected: boolean; rssi: number; ssid: string }>('/api/wifi-signal');
  if (wifi) board.wifi = wifi;
}

let users = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** For onMount: reads now, then every 10 s while some view needs it. */
export function watchBoard(): () => void {
  void readBoard();
  if (!users++) timer = setInterval(() => document.visibilityState === 'visible' && void readBoard(), 10_000);
  return () => {
    if (!--users) clearInterval(timer);
  };
}
