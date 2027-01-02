import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ipv4, staticProblem } from '../src/lib/ipv4.ts';

const ok = { ip: '192.168.1.50', mask: '255.255.255.0', gateway: '192.168.1.1', dns: '' };

test('an address is four plain numbers', () => {
  assert.equal(ipv4('10.0.0.1'), 0x0a000001);
  for (const bad of ['', '1.2.3', '1.2.3.256', '1.2.3.04', '1.2.3.4.5', 'a.b.c.d', '1..2.3']) assert.equal(ipv4(bad), null, bad);
});

test('static settings: the field at fault is named, as the firmware would refuse it', () => {
  assert.equal(staticProblem(ok), null);
  assert.equal(staticProblem({ ...ok, dns: '8.8.8.8' }), null);
  assert.equal(staticProblem({ ip: '172.20.9.7', mask: '255.255.0.0', gateway: '172.20.0.1', dns: '' }), null);
  assert.equal(staticProblem({ ...ok, ip: '192.168.1' }), 'ip');
  assert.equal(staticProblem({ ...ok, ip: '192.168.1.0' }), 'ip');
  assert.equal(staticProblem({ ...ok, ip: '192.168.1.255' }), 'ip');
  assert.equal(staticProblem({ ...ok, ip: '127.0.0.1' }), 'ip');
  assert.equal(staticProblem({ ...ok, mask: '255.0.255.0' }), 'mask');
  assert.equal(staticProblem({ ...ok, mask: '255.255.255.254' }), 'mask');
  assert.equal(staticProblem({ ...ok, gateway: '192.168.2.1' }), 'gateway');
  assert.equal(staticProblem({ ...ok, gateway: ok.ip }), 'gateway');
  assert.equal(staticProblem({ ...ok, dns: '0.0.0.0' }), 'dns');
});
