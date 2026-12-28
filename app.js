(function () {
  'use strict';
  var V = window.VpsCalc;
  var $ = function (id) { return document.getElementById(id); };
  var I18N = {
    es: {
      h1: 'Calculadora de VPS: tr\u00e1fico, tama\u00f1o y latencia',
      lead: 'Calcula cu\u00e1ntos TB al mes mueve tu web, qu\u00e9 vCPU, RAM y disco NVMe necesita un stack con Nginx, Django, PostgreSQL y Docker, y qu\u00e9 latencia esperar entre Europa, EE. UU. y Latinoam\u00e9rica. Todo se calcula en tu navegador.',
      t_h: '1. Tr\u00e1fico mensual', t_mode: 'Calcular desde', t_m_mbps: 'Mbps sostenidos', t_m_rps: 'Peticiones por segundo',
      t_m_pv: 'P\u00e1ginas vistas al mes', t_m_tb: 'TB al mes (a Mbps)', t_util: 'Uso medio, %', t_rps: 'Peticiones/s (media)',
      t_kb: 'Respuesta media, KB', t_peak: 'Pico / media', t_pv: 'P\u00e1ginas vistas al mes', t_mb: 'Peso de p\u00e1gina, MB',
      t_tb: 'TB al mes', t_cache: 'Servido por CDN o cach\u00e9, %', t_r_tb: 'TB al mes', t_r_avg: 'Mbps medios',
      t_hint: 'Mes de 30 d\u00edas, TB decimal. 1 Mbps sostenido = 0,324 TB.', peak: 'pico', need: 'para mover',
      s_h: '2. Tama\u00f1o del VPS', s_rps: 'Peticiones din\u00e1micas/s en pico', s_cpu: 'CPU por petici\u00f3n, ms', s_db: 'Base de datos, GB',
      s_files: 'Archivos y media, GB', s_disk: 'Disco NVMe', need_v: 'calculado', workers: 'Workers de Gunicorn (2 x vCPU + 1)',
      sb: 'shared_buffers de PostgreSQL (25 % de la RAM)', used: 'ocupado',
      l_h: '3. Latencia estimada', l_srv: 'Servidor en', l_reg: 'Usuarios en', l_all: 'todas las regiones', l_f: 'Factor de ruta',
      l_city: 'Ciudad', l_floor: 'M\u00ednimo, ms', l_rtt: 'RTT estimado, ms', l_ttfb: 'Primer byte HTTPS, ms',
      l_hint: 'M\u00ednimo = distancia / 100 ms (luz en fibra). Primer byte = 3 RTT con TLS 1.3, sin contar el tiempo del servidor.'
    },
    en: {
      h1: 'VPS calculator: transfer, sizing and latency',
      lead: 'Work out how many TB per month your site moves, which vCPU, RAM and NVMe disk a stack with Nginx, Django, PostgreSQL and Docker needs, and what latency to expect between Europe, the US and Latin America. Everything runs in your browser.',
      t_h: '1. Monthly transfer', t_mode: 'Calculate from', t_m_mbps: 'Sustained Mbps', t_m_rps: 'Requests per second',
      t_m_pv: 'Page views per month', t_m_tb: 'TB per month (to Mbps)', t_util: 'Average use, %', t_rps: 'Requests/s (average)',
      t_kb: 'Average response, KB', t_peak: 'Peak / average', t_pv: 'Page views per month', t_mb: 'Page weight, MB',
      t_tb: 'TB per month', t_cache: 'Served by a CDN or cache, %', t_r_tb: 'TB per month', t_r_avg: 'Average Mbps',
      t_hint: '30-day month, decimal TB. 1 Mbps sustained = 0.324 TB.', peak: 'peak', need: 'to move',
      s_h: '2. VPS size', s_rps: 'Dynamic requests/s at peak', s_cpu: 'CPU per request, ms', s_db: 'Database, GB',
      s_files: 'Files and media, GB', s_disk: 'NVMe disk', need_v: 'computed', workers: 'Gunicorn workers (2 x vCPU + 1)',
      sb: 'PostgreSQL shared_buffers (25 % of RAM)', used: 'used',
      l_h: '3. Estimated latency', l_srv: 'Server in', l_reg: 'Users in', l_all: 'all regions', l_f: 'Route factor',
      l_city: 'City', l_floor: 'Floor, ms', l_rtt: 'Estimated RTT, ms', l_ttfb: 'HTTPS first byte, ms',
      l_hint: 'Floor = distance / 100 ms (light in fiber). First byte = 3 RTT with TLS 1.3, server time not included.'
    }
  };
  var lang = 'es';
  function fmt(n, d) { return Number(n).toLocaleString(lang === 'es' ? 'es-ES' : 'en-US', { maximumFractionDigits: d === undefined ? 2 : d }); }
  function val(id) { var n = parseFloat(String($(id).value).replace(',', '.')); return isFinite(n) ? n : 0; }

  function setLang(l) {
    lang = l === 'en' ? 'en' : 'es';
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (el) { el.textContent = I18N[lang][el.getAttribute('data-i18n')]; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-langblock]'), function (el) { el.hidden = el.getAttribute('data-langblock') !== lang; });
    Array.prototype.forEach.call(document.querySelectorAll('.lang button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang)); });
    if (location.hash.replace('#', '') !== (lang === 'en' ? 'en' : '')) history.replaceState(null, '', lang === 'en' ? '#en' : location.pathname + location.search);
    all();
  }

  function transfer() {
    var mode = $('tMode').value, r, t = I18N[lang];
    Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (el) { el.hidden = el.getAttribute('data-mode') !== mode; });
    document.querySelector('[data-cache]').hidden = mode === 'mbps' || mode === 'tb';
    try {
      if (mode === 'mbps') { r = V.transferFromMbps(val('mbps'), Math.min(100, val('util'))); $('rPeak').textContent = ''; }
      else if (mode === 'rps') { r = V.transferFromRequests({ rps: val('rps'), kb: val('kb'), cacheHit: Math.min(100, val('cache')), peakFactor: Math.max(1, val('peak')) }); $('rPeak').textContent = t.peak + ' ' + fmt(r.peakMbps); }
      else if (mode === 'pv') { r = V.transferFromPageviews({ pageviews: val('pv'), pageMB: val('pmb'), cacheHit: Math.min(100, val('cache')) }); $('rPeak').textContent = ''; }
      else { r = { tb: val('tb'), tib: val('tb') * 1e12 / Math.pow(1024, 4), avgMbps: V.mbpsForTransfer(val('tb')) }; $('rPeak').textContent = t.need + ' ' + fmt(r.tb) + ' TB'; }
      $('rTb').textContent = fmt(r.tb, 3);
      $('rTib').textContent = fmt(r.tib, 3) + ' TiB';
      $('rAvg').textContent = fmt(r.avgMbps);
    } catch (e) { $('rTb').textContent = '-'; $('rAvg').textContent = '-'; }
  }

  function sizing() {
    var t = I18N[lang];
    var stack = Array.prototype.filter.call(document.querySelectorAll('.stack input'), function (c) { return c.checked; }).map(function (c) { return c.value; });
    var r = V.size({ peakRps: val('sRps'), cpuMsPerRequest: Math.max(0.1, val('sCpu')), dbGB: val('sDb'), filesGB: val('sFiles'), stack: stack });
    $('zCpu').textContent = r.vcpu; $('zCpuN').textContent = t.need_v + ' ' + fmt(r.cpuCores, 2);
    $('zRam').textContent = r.ramGB + ' GB'; $('zRamN').textContent = t.need_v + ' ' + fmt(r.ramNeedGB, 2) + ' GB';
    $('zDisk').textContent = r.diskGB + ' GB'; $('zDiskN').textContent = t.used + ' ' + fmt(r.diskUsedGB, 1) + ' GB';
    var rows = r.ramBreakdownMB.map(function (x) { return '<tr><td>RAM: ' + x[0] + '</td><td class="num">' + fmt(x[1], 0) + ' MB</td></tr>'; })
      .concat(r.diskBreakdownGB.map(function (x) { return '<tr><td>' + t.s_disk + ': ' + x[0] + '</td><td class="num">' + fmt(x[1], 1) + ' GB</td></tr>'; }));
    if (r.tips.gunicornWorkers) rows.push('<tr><td>' + t.workers + '</td><td class="num">' + r.tips.gunicornWorkers + '</td></tr>');
    if (r.tips.sharedBuffersMB) rows.push('<tr><td>' + t.sb + '</td><td class="num">' + r.tips.sharedBuffersMB + ' MB</td></tr>');
    $('zTable').tBodies[0].innerHTML = rows.join('');
  }

  function latency() {
    var reg = $('lReg').value, f = Math.max(1, val('lF') || 1.5);
    var rows = V.latencyTable($('lSrv').value, f).filter(function (x) { return !reg || x.region === reg; });
    $('lTable').tBodies[0].innerHTML = rows.map(function (x) {
      return '<tr><td>' + x.to + ' <span class="pill">' + x.region + '</span></td><td class="num">' + fmt(x.km, 0) + '</td><td class="num">' + fmt(x.minRttMs, 1) +
        '</td><td class="num">' + fmt(x.rttMs, 0) + '</td><td class="num">' + fmt(x.httpsTls13Ms, 0) + '</td></tr>';
    }).join('');
  }

  function all() { transfer(); sizing(); latency(); }

  Object.keys(V.CITIES).forEach(function (k) {
    var c = V.CITIES[k];
    if (c[1] === 'LATAM') return;
    var o = document.createElement('option'); o.value = k; o.textContent = c[0] + ' (' + c[1] + ')';
    if (k === 'madrid') o.selected = true;
    $('lSrv').appendChild(o);
  });
  ['mbps', 'util', 'rps', 'kb', 'peak', 'pv', 'pmb', 'tb', 'cache'].forEach(function (id) { $(id).addEventListener('input', transfer); });
  $('tMode').addEventListener('change', transfer);
  ['sRps', 'sCpu', 'sDb', 'sFiles'].forEach(function (id) { $(id).addEventListener('input', sizing); });
  Array.prototype.forEach.call(document.querySelectorAll('.stack input'), function (c) { c.addEventListener('change', sizing); });
  ['lSrv', 'lReg'].forEach(function (id) { $(id).addEventListener('change', latency); });
  $('lF').addEventListener('input', latency);
  Array.prototype.forEach.call(document.querySelectorAll('.lang button'), function (b) { b.addEventListener('click', function () { setLang(b.getAttribute('data-lang')); }); });
  var want = /(^|[?&])lang=en/.test(location.search) || location.hash === '#en' ? 'en' : 'es';
  setLang(want);
})();
