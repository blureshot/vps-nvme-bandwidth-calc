#!/usr/bin/env node
'use strict';
const V = require('../src/vps.js');

const T = {
  es: {
    help: `vps-calc: tr\u00e1fico mensual, tama\u00f1o de VPS y latencia (sin conexi\u00f3n, sin dependencias)

uso:
  vps-calc transfer --mbps 100 [--util 30]          Mbps sostenidos -> TB/mes
  vps-calc transfer --tb 10                          TB/mes -> Mbps medios necesarios
  vps-calc requests --rps 50 --kb 120 [--cache 60] [--peak 3]
  vps-calc pageviews --pv 1000000 --mb 2 [--cache 60]
  vps-calc size --rps 50 [--stack nginx,django,postgres,docker,redis] [--db 20] [--files 10]
  vps-calc latency --from madrid [--to newyork] [--factor 1.5]
  vps-calc cities

opciones: --lang es|en, --json, -h
M\u00e1s: https://nodovps.com/?utm_source=github&utm_campaign=vps-sizing-calc`,
    month: 'TB al mes (30 d\u00edas)', avg: 'Mbps medios', peak: 'Mbps en pico', req: 'peticiones al mes',
    need: 'Mbps medios para mover', size: 'Recomendado', ram: 'RAM', disk: 'Disco', workers: 'workers de Gunicorn (2 x vCPU + 1)',
    sb: 'shared_buffers de PostgreSQL (25 % de la RAM)', floor: 'm\u00ednimo f\u00edsico', est: 'estimado', first: 'primer byte HTTPS (TLS 1.3, 3 RTT)', free: 'libre'
  },
  en: {
    help: `vps-calc: monthly transfer, VPS sizing and latency (offline, no dependencies)

usage:
  vps-calc transfer --mbps 100 [--util 30]          sustained Mbps -> TB per month
  vps-calc transfer --tb 10                          TB per month -> average Mbps needed
  vps-calc requests --rps 50 --kb 120 [--cache 60] [--peak 3]
  vps-calc pageviews --pv 1000000 --mb 2 [--cache 60]
  vps-calc size --rps 50 [--stack nginx,django,postgres,docker,redis] [--db 20] [--files 10]
  vps-calc latency --from madrid [--to newyork] [--factor 1.5]
  vps-calc cities

options: --lang es|en, --json, -h
More: https://nodovps.com/?utm_source=github&utm_campaign=vps-sizing-calc`,
    month: 'TB per month (30 days)', avg: 'average Mbps', peak: 'peak Mbps', req: 'requests per month',
    need: 'average Mbps to move', size: 'Recommended', ram: 'RAM', disk: 'Disk', workers: 'Gunicorn workers (2 x vCPU + 1)',
    sb: 'PostgreSQL shared_buffers (25 % of RAM)', floor: 'physical floor', est: 'estimate', first: 'HTTPS first byte (TLS 1.3, 3 RTT)', free: 'free'
  }
};

function parse(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
    else o._.push(a);
  }
  return o;
}
const f = (n, d) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d === undefined ? 2 : d, minimumFractionDigits: 0 });

function main(argv, out) {
  const o = parse(argv);
  const lang = (o.lang || process.env.VPS_CALC_LANG || 'es').slice(0, 2) === 'en' ? 'en' : 'es';
  const t = T[lang];
  const cmd = o._[0];
  if (o.help || !cmd) { out(t.help); return o.help ? 0 : 2; }
  let r;
  if (cmd === 'transfer') {
    if (o.tb !== undefined) {
      r = { tb: Number(o.tb), avgMbps: V.mbpsForTransfer(o.tb) };
      if (!o.json) out(`${t.need} ${f(r.tb)} TB: ${f(r.avgMbps)} Mbps`);
    } else {
      if (o.mbps === undefined) throw new Error('--mbps or --tb required');
      r = V.transferFromMbps(o.mbps, o.util);
      if (!o.json) out(`${f(r.tb, 3)} ${t.month} (${f(r.tib, 3)} TiB), ${t.avg}: ${f(r.avgMbps)}`);
    }
  } else if (cmd === 'requests') {
    r = V.transferFromRequests({ rps: o.rps, kb: o.kb, cacheHit: o.cache, peakFactor: o.peak });
    if (!o.json) out(`${f(r.tb, 3)} ${t.month}, ${f(r.requestsPerMonth, 0)} ${t.req}\n${t.avg}: ${f(r.avgMbps)}, ${t.peak}: ${f(r.peakMbps)}`);
  } else if (cmd === 'pageviews') {
    r = V.transferFromPageviews({ pageviews: o.pv, pageMB: o.mb, cacheHit: o.cache });
    if (!o.json) out(`${f(r.tb, 3)} ${t.month}, ${t.avg}: ${f(r.avgMbps)}`);
  } else if (cmd === 'size') {
    r = V.size({ peakRps: o.rps, dbGB: o.db, filesGB: o.files, logsGB: o.logs, imagesGB: o.images,
      cpuMsPerRequest: o['cpu-ms'], workerMB: o['worker-mb'], stack: o.stack ? o.stack.split(',') : undefined });
    if (!o.json) {
      out(`${t.size}: ${r.vcpu} vCPU, ${r.ramGB} GB ${t.ram}, ${r.diskGB} GB NVMe`);
      out(`  ${t.ram}: ${r.ramBreakdownMB.map(x => x[0] + ' ' + x[1] + ' MB').join(', ')} (+${r.assumptions.ramHeadroom} %)`);
      out(`  ${t.disk}: ${r.diskBreakdownGB.map(x => x[0] + ' ' + f(x[1]) + ' GB').join(', ')} (${r.assumptions.freeDisk} % ${t.free})`);
      if (r.tips.gunicornWorkers) out(`  ${t.workers}: ${r.tips.gunicornWorkers}`);
      if (r.tips.sharedBuffersMB) out(`  ${t.sb}: ${r.tips.sharedBuffersMB} MB`);
    }
  } else if (cmd === 'latency') {
    if (!o.from) throw new Error('--from required');
    r = o.to ? [V.latency(o.from, o.to, o.factor)] : V.latencyTable(o.from, o.factor);
    if (!o.json) r.forEach(x => out(`${x.from} -> ${x.to}: ${f(x.km, 0)} km, ${t.floor} ${f(x.minRttMs, 1)} ms, ${t.est} ${f(x.rttMs, 0)} ms RTT, ${t.first} ${f(x.httpsTls13Ms, 0)} ms`));
  } else if (cmd === 'cities') {
    r = Object.keys(V.CITIES).map(k => ({ id: k, name: V.CITIES[k][0], region: V.CITIES[k][1] }));
    if (!o.json) r.forEach(c => out(`${c.id}\t${c.region}\t${c.name}`));
  } else { out(t.help); return 2; }
  if (o.json) out(JSON.stringify(r, null, 2));
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2), s => console.log(s)); }
  catch (e) { console.error('error: ' + e.message); process.exitCode = 2; }
}
module.exports = { main };
