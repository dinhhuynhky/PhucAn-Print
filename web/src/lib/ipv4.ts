// The same rules as components/network_config/network_config.c: what passes here is
// accepted by the board.

/** A dotted IPv4 address as a number, or null. */
export function ipv4(text: string): number | null {
  const parts = text.trim().split('.');
  if (parts.length !== 4 || parts.some((p) => !/^(0|[1-9]\d{0,2})$/.test(p) || +p > 255)) return null;
  return parts.reduce((n, p) => n * 256 + +p, 0);
}

export type StaticField = 'ip' | 'mask' | 'gateway' | 'dns';

/** The first field the board would refuse, or null. An empty dns means the gateway. */
export function staticProblem(v: Record<StaticField, string>): StaticField | null {
  const ip = ipv4(v.ip);
  const mask = ipv4(v.mask);
  const gateway = ipv4(v.gateway);
  const dns = ipv4(v.dns.trim() || v.gateway);
  const usable = (n: number | null): n is number => n !== null && n >= 2 ** 24 && n >>> 24 !== 127 && n < 224 * 2 ** 24;
  if (!usable(ip)) return 'ip';
  const rest = mask === null ? 0 : ~mask >>> 0;
  if (!mask || rest < 3 || (rest & (rest + 1)) !== 0) return 'mask';
  const inside = (n: number) => (n & rest) !== 0 && (n & rest) >>> 0 !== rest;
  if (!inside(ip)) return 'ip';
  if (!usable(gateway) || gateway === ip || (gateway & mask) !== (ip & mask) || !inside(gateway)) return 'gateway';
  return usable(dns) ? null : 'dns';
}
