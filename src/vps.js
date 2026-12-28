/* vps-nvme-bandwidth-calc: monthly transfer, VPS sizing and latency estimates. No dependencies.
   Node: require('./src/vps.js'). Browser: window.VpsCalc. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.VpsCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MONTH_S = 30 * 24 * 3600; // 30-day month, 2,592,000 s
  var TB = 1e12, TIB = Math.pow(1024, 4);

  function num(v, name, min) {
    var n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
    if (typeof n !== 'number' || !isFinite(n)) throw new Error(name + ' must be a number');
    if (min !== undefined && n < min) throw new Error(name + ' must be >= ' + min);
    return n;
  }

  /** Sustained Mbps -> TB per 30-day month. utilization: average share of that rate, 0..100 %. */
  function transferFromMbps(mbps, utilization) {
    var m = num(mbps, 'mbps', 0), u = utilization === undefined ? 100 : num(utilization, 'utilization', 0);
    if (u > 100) throw new Error('utilization must be <= 100');
    var bytes = m * 1e6 / 8 * (u / 100) * MONTH_S;
    return { bytes: bytes, tb: bytes / TB, tib: bytes / TIB, avgMbps: m * u / 100 };
  }

  /** TB per month -> average Mbps needed to move it. */
  function mbpsForTransfer(tb) {
    var t = num(tb, 'tb', 0);
    return t * TB * 8 / MONTH_S / 1e6;
  }

  /** Requests per second and average response size (KB = 1000 bytes) -> monthly transfer and Mbps.
      cacheHit: % of bytes served by a CDN or cache in front of the VPS. peakFactor: peak / average traffic. */
  function transferFromRequests(o) {
    var rps = num(o.rps, 'rps', 0), kb = num(o.kb, 'kb', 0);
    var cache = o.cacheHit === undefined ? 0 : num(o.cacheHit, 'cacheHit', 0);
    var peak = o.peakFactor === undefined ? 3 : num(o.peakFactor, 'peakFactor', 1);
    if (cache > 100) throw new Error('cacheHit must be <= 100');
    var originBps = rps * kb * 1000 * (1 - cache / 100);
    var bytes = originBps * MONTH_S;
    var avgMbps = originBps * 8 / 1e6;
    return { bytes: bytes, tb: bytes / TB, tib: bytes / TIB, requestsPerMonth: rps * MONTH_S, avgMbps: avgMbps, peakMbps: avgMbps * peak };
  }

  /** Page views per month and page weight in MB -> monthly transfer and average Mbps. */
  function transferFromPageviews(o) {
    var pv = num(o.pageviews, 'pageviews', 0), mb = num(o.pageMB, 'pageMB', 0);
    var cache = o.cacheHit === undefined ? 0 : num(o.cacheHit, 'cacheHit', 0);
    var bytes = pv * mb * 1e6 * (1 - cache / 100);
    return { bytes: bytes, tb: bytes / TB, tib: bytes / TIB, avgMbps: bytes * 8 / MONTH_S / 1e6 };
  }

  var CPU_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
  var RAM_STEPS = [1, 2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
  var DISK_STEPS = [20, 25, 40, 50, 60, 80, 100, 120, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1500, 2000];
  function stepUp(list, v) { for (var i = 0; i < list.length; i++) if (list[i] >= v - 1e-9) return list[i]; return Math.ceil(v); }

  // Rule-of-thumb defaults. Every value can be overridden in the options of size().
  var DEFAULTS = {
    cpuMsPerRequest: 25,   // CPU time per dynamic request (app + DB), ms
    cpuTarget: 60,         // keep average CPU at or below this % at peak
    osMB: 350,             // idle Linux server
    nginxMB: 40,
    workerMB: 90,          // one Python app worker (Django + Gunicorn)
    dockerMB: 150,         // dockerd + containerd
    pgBaseMB: 200,
    pgCacheShare: 25,      // % of the database to keep in memory (shared_buffers + page cache)
    pgCacheCapMB: 4096,    // upper limit for that cache
    redisMB: 64,
    ramHeadroom: 25,       // % extra RAM on top of the sum
    osDiskGB: 8,
    dbDiskFactor: 2,       // database size x2: indexes grow, WAL, one local dump
    freeDisk: 30           // % of the disk left free
  };

  /** Size a VPS for a web stack. stack: array of 'nginx', 'django', 'postgres', 'redis', 'docker'. */
  function size(o) {
    var c = {};
    Object.keys(DEFAULTS).forEach(function (k) { c[k] = o && o[k] !== undefined ? num(o[k], k, 0) : DEFAULTS[k]; });
    var stack = (o.stack || ['nginx', 'django', 'postgres']).map(function (s) { return String(s).trim().toLowerCase(); });
    var has = function (s) { return stack.indexOf(s) >= 0; };
    var known = ['nginx', 'django', 'postgres', 'redis', 'docker'];
    stack.forEach(function (s) { if (known.indexOf(s) < 0) throw new Error('unknown stack item: ' + s + ' (use ' + known.join(', ') + ')'); });
    var rps = num(o.peakRps === undefined ? 20 : o.peakRps, 'peakRps', 0);
    var dbGB = num(o.dbGB === undefined ? 5 : o.dbGB, 'dbGB', 0);
    var imagesGB = num(o.imagesGB === undefined ? (has('docker') ? 5 : 0) : o.imagesGB, 'imagesGB', 0);
    var filesGB = num(o.filesGB === undefined ? 10 : o.filesGB, 'filesGB', 0);
    var logsGB = num(o.logsGB === undefined ? 5 : o.logsGB, 'logsGB', 0);

    var cores = rps * c.cpuMsPerRequest / 1000 / (c.cpuTarget / 100);
    if (has('postgres')) cores += 0.5;
    var vcpu = stepUp(CPU_STEPS, Math.max(1, cores));

    var ram = [['os', c.osMB]];
    if (has('nginx')) ram.push(['nginx', c.nginxMB]);
    var workers = has('django') ? 2 * vcpu + 1 : 0;
    if (has('django')) ram.push(['django', workers * c.workerMB]);
    if (has('postgres')) ram.push(['postgres', c.pgBaseMB + Math.min(dbGB * 1024 * c.pgCacheShare / 100, c.pgCacheCapMB)]);
    if (has('redis')) ram.push(['redis', c.redisMB * 1.3]);
    if (has('docker')) ram.push(['docker', c.dockerMB]);
    var ramMB = ram.reduce(function (s, r) { return s + r[1]; }, 0);
    var ramNeedGB = ramMB * (1 + c.ramHeadroom / 100) / 1024;
    var ramGB = stepUp(RAM_STEPS, ramNeedGB);

    var disk = [['os', c.osDiskGB]];
    if (has('docker')) disk.push(['images', imagesGB]);
    if (has('postgres')) disk.push(['database', dbGB * c.dbDiskFactor]);
    disk.push(['files', filesGB], ['logs', logsGB]);
    var diskUsed = disk.reduce(function (s, r) { return s + r[1]; }, 0);
    var diskNeed = diskUsed / (1 - c.freeDisk / 100);
    var diskGB = stepUp(DISK_STEPS, diskNeed);

    var tips = {};
    if (has('django')) tips.gunicornWorkers = workers;
    if (has('postgres')) tips.sharedBuffersMB = Math.round(ramGB * 1024 * 0.25);
    return {
      vcpu: vcpu, ramGB: ramGB, diskGB: diskGB,
      cpuCores: cores, ramNeedGB: ramNeedGB, diskNeedGB: diskNeed, diskUsedGB: diskUsed,
      ramBreakdownMB: ram.map(function (r) { return [r[0], Math.round(r[1])]; }),
      diskBreakdownGB: disk,
      tips: tips, assumptions: c, stack: stack
    };
  }

  // Data center and user cities (WGS84). Coordinates are city centers.
  var CITIES = {
    madrid: ['Madrid', 'EU', 40.4168, -3.7038], barcelona: ['Barcelona', 'EU', 41.3874, 2.1686],
    lisbon: ['Lisboa', 'EU', 38.7223, -9.1393], paris: ['Paris', 'EU', 48.8566, 2.3522],
    london: ['London', 'EU', 51.5074, -0.1278], amsterdam: ['Amsterdam', 'EU', 52.3676, 4.9041],
    frankfurt: ['Frankfurt', 'EU', 50.1109, 8.6821], milan: ['Milano', 'EU', 45.4642, 9.19],
    warsaw: ['Warszawa', 'EU', 52.2297, 21.0122], stockholm: ['Stockholm', 'EU', 59.3293, 18.0686],
    newyork: ['New York', 'US', 40.7128, -74.006], ashburn: ['Ashburn', 'US', 39.0438, -77.4874],
    miami: ['Miami', 'US', 25.7617, -80.1918], chicago: ['Chicago', 'US', 41.8781, -87.6298],
    dallas: ['Dallas', 'US', 32.7767, -96.797], losangeles: ['Los Angeles', 'US', 34.0522, -118.2437],
    seattle: ['Seattle', 'US', 47.6062, -122.3321],
    mexicocity: ['Ciudad de M\u00e9xico', 'LATAM', 19.4326, -99.1332], guatemala: ['Guatemala', 'LATAM', 14.6349, -90.5069],
    sanjose: ['San Jos\u00e9 (CR)', 'LATAM', 9.9281, -84.0907], santodomingo: ['Santo Domingo', 'LATAM', 18.4861, -69.9312],
    bogota: ['Bogot\u00e1', 'LATAM', 4.711, -74.0721], quito: ['Quito', 'LATAM', -0.1807, -78.4678],
    lima: ['Lima', 'LATAM', -12.0464, -77.0428], santiago: ['Santiago', 'LATAM', -33.4489, -70.6693],
    buenosaires: ['Buenos Aires', 'LATAM', -34.6037, -58.3816], montevideo: ['Montevideo', 'LATAM', -34.9011, -56.1645],
    saopaulo: ['S\u00e3o Paulo', 'LATAM', -23.5505, -46.6333]
  };

  function haversineKm(a, b) {
    var R = 6371.0088, r = Math.PI / 180;
    var dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function city(id) {
    var c = CITIES[String(id).toLowerCase().replace(/[\s_\-]/g, '')];
    if (!c) throw new Error('unknown city: ' + id + ' (known: ' + Object.keys(CITIES).join(', ') + ')');
    return c;
  }

  /** Round-trip latency estimate. Light in fiber covers about 200,000 km/s, so the floor is
      distance / 100 ms. routeFactor (default 1.5) stretches it for real cable paths and routing. */
  function latency(from, to, routeFactor) {
    var a = city(from), b = city(to);
    var f = routeFactor === undefined ? 1.5 : num(routeFactor, 'routeFactor', 1);
    var km = haversineKm([a[2], a[3]], [b[2], b[3]]);
    var floor = km / 100;
    var rtt = floor * f;
    return { from: a[0], to: b[0], km: km, minRttMs: floor, rttMs: rtt, httpsTls13Ms: rtt * 3, httpsTls12Ms: rtt * 4 };
  }

  function latencyTable(server, routeFactor) {
    return Object.keys(CITIES).filter(function (k) { return k !== server; }).map(function (k) {
      var r = latency(server, k, routeFactor); r.id = k; r.region = CITIES[k][1]; return r;
    }).sort(function (x, y) { return x.km - y.km; });
  }

  return {
    MONTH_SECONDS: MONTH_S, DEFAULTS: DEFAULTS, CITIES: CITIES,
    transferFromMbps: transferFromMbps, mbpsForTransfer: mbpsForTransfer,
    transferFromRequests: transferFromRequests, transferFromPageviews: transferFromPageviews,
    size: size, haversineKm: haversineKm, latency: latency, latencyTable: latencyTable
  };
});
