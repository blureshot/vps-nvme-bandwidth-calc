'use strict';
const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/vps.js');
const { main } = require('../bin/vps-calc.js');
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= (eps || 1e-9), `${a} != ${b}`);

test('1 Mbps sustained for 30 days is 0.324 TB', () => {
  const r = V.transferFromMbps(1);
  assert.strictEqual(r.bytes, 324e9);
  near(r.tb, 0.324);
  near(V.transferFromMbps(100, 30).tb, 9.72);
  near(V.transferFromMbps(1000).tb, 324);
});

test('TB per month back to Mbps', () => {
  near(V.mbpsForTransfer(0.324), 1);
  near(V.mbpsForTransfer(10), 30.8641975308642, 1e-9);
});

test('requests and page views to transfer', () => {
  const r = V.transferFromRequests({ rps: 50, kb: 120 });
  near(r.avgMbps, 48);
  near(r.tb, 15.552);
  near(r.peakMbps, 144);
  assert.strictEqual(r.requestsPerMonth, 129600000);
  near(V.transferFromRequests({ rps: 50, kb: 120, cacheHit: 60 }).tb, 6.2208, 1e-9);
  near(V.transferFromPageviews({ pageviews: 1e6, pageMB: 2 }).tb, 2);
  near(V.transferFromPageviews({ pageviews: 1e6, pageMB: 2, cacheHit: 50 }).tb, 1);
});

test('input validation', () => {
  assert.throws(() => V.transferFromMbps('x'), /mbps must be a number/);
  assert.throws(() => V.transferFromMbps(10, 150), /utilization/);
  assert.throws(() => V.transferFromMbps(-1), />= 0/);
  assert.throws(() => V.size({ stack: ['nginx', 'mysql'] }), /unknown stack item/);
  near(V.transferFromMbps('2,5').avgMbps, 2.5);
});

test('sizing: small Django site fits a 1 vCPU / 2 GB plan', () => {
  const r = V.size({ peakRps: 5, dbGB: 1, stack: ['nginx', 'django', 'postgres'] });
  assert.strictEqual(r.vcpu, 1);
  assert.strictEqual(r.ramGB, 2);
  assert.strictEqual(r.tips.gunicornWorkers, 3);
  assert.strictEqual(r.tips.sharedBuffersMB, 512);
  assert.ok(r.diskGB >= r.diskNeedGB);
});

test('sizing: bigger stack, numbers follow the documented rules', () => {
  const r = V.size({ peakRps: 50, dbGB: 20, stack: ['nginx', 'django', 'postgres', 'docker', 'redis'] });
  near(r.cpuCores, 50 * 25 / 1000 / 0.6 + 0.5, 1e-9);
  assert.strictEqual(r.vcpu, 3);
  assert.strictEqual(r.tips.gunicornWorkers, 7);
  const pg = r.ramBreakdownMB.find(x => x[0] === 'postgres')[1];
  assert.strictEqual(pg, 200 + 4096);
  assert.strictEqual(r.ramGB, 8);
  assert.strictEqual(r.diskUsedGB, 8 + 5 + 40 + 10 + 5);
  assert.strictEqual(r.diskGB, 100);
  const custom = V.size({ peakRps: 50, dbGB: 20, cpuMsPerRequest: 100, stack: ['nginx', 'django', 'postgres'] });
  assert.strictEqual(custom.vcpu, 12);
});

test('static site without app or database', () => {
  const r = V.size({ peakRps: 200, cpuMsPerRequest: 1, stack: ['nginx'], filesGB: 2, logsGB: 1 });
  assert.strictEqual(r.vcpu, 1);
  assert.strictEqual(r.ramGB, 1);
  assert.strictEqual(r.diskGB, 20);
  assert.deepStrictEqual(r.tips, {});
});

test('latency: distance and fiber floor', () => {
  const r = V.latency('madrid', 'newyork');
  assert.ok(r.km > 5700 && r.km < 5850, String(r.km));
  near(r.minRttMs, r.km / 100);
  near(r.rttMs, r.minRttMs * 1.5);
  near(r.httpsTls13Ms, r.rttMs * 3);
  const fr = V.latency('frankfurt', 'amsterdam', 1);
  assert.ok(fr.km > 350 && fr.km < 380, String(fr.km));
  near(fr.rttMs, fr.minRttMs);
  assert.throws(() => V.latency('madrid', 'atlantis'), /unknown city/);
  assert.strictEqual(V.latency('Buenos Aires', 'sao-paulo').to, 'S\u00e3o Paulo');
});

test('latency table is sorted by distance', () => {
  const t = V.latencyTable('madrid');
  assert.strictEqual(t.length, Object.keys(V.CITIES).length - 1);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].km >= t[i - 1].km);
  assert.deepStrictEqual(t.slice(0, 2).map(x => x.id), ['lisbon', 'barcelona']);
});

test('CLI in Spanish by default and in English with --lang en', () => {
  const lines = [];
  const out = s => lines.push(s);
  assert.strictEqual(main(['transfer', '--mbps', '100', '--util', '30'], out), 0);
  assert.match(lines[0], /^9\.72 TB al mes/);
  lines.length = 0;
  assert.strictEqual(main(['transfer', '--mbps', '100', '--util', '30', '--lang', 'en'], out), 0);
  assert.match(lines[0], /^9\.72 TB per month/);
  lines.length = 0;
  assert.strictEqual(main(['size', '--rps', '5', '--db', '1', '--json'], out), 0);
  assert.strictEqual(JSON.parse(lines[0]).vcpu, 1);
  lines.length = 0;
  assert.strictEqual(main(['latency', '--from', 'madrid', '--to', 'bogota', '--lang', 'en'], out), 0);
  assert.match(lines[0], /Madrid -> Bogot\u00e1/);
  lines.length = 0;
  assert.strictEqual(main(['--help'], out), 0);
  assert.match(lines[0], /vps-calc/);
});
