# Calculadora de VPS: tráfico, tamaño y latencia / VPS sizing and bandwidth calculator

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/blureshot/vps-nvme-bandwidth-calc)

Homebrew (macOS, Linux): `brew install blureshot/tap/vps-nvme-bandwidth-calc`

**Abrir / Open:** https://blureshot.github.io/vps-nvme-bandwidth-calc/ ([English](https://blureshot.github.io/vps-nvme-bandwidth-calc/#en))

[Español](#español) | [English](#english)

## Español

Calculadora sin dependencias, en el navegador y en la línea de comandos, para planificar un VPS:

- **Tráfico mensual:** Mbps sostenidos, peticiones por segundo o páginas vistas a TB al mes, y al revés (TB al mes a Mbps medios). Opción de restar lo que sirve una CDN o caché.
- **Tamaño del VPS:** vCPU, RAM y disco NVMe para un stack con Nginx, Django + Gunicorn, PostgreSQL, Redis y Docker, con el desglose de cada componente, el número de workers de Gunicorn y `shared_buffers` de PostgreSQL.
- **Latencia:** distancia, mínimo físico del RTT y estimación realista entre centros de datos de Europa y EE. UU. y usuarios en Europa, EE. UU. y Latinoamérica, más el tiempo hasta el primer byte de una conexión HTTPS nueva.

La página es HTML, CSS y JavaScript sin dependencias ni build; su Content Security Policy bloquea cualquier petición de red. Idioma por defecto español, botón EN para inglés (`#en` en la URL).

### Línea de comandos

Node.js 18 o superior, sin instalar nada:

```
git clone https://github.com/blureshot/vps-nvme-bandwidth-calc
cd vps-nvme-bandwidth-calc

$ node bin/vps-calc.js transfer --mbps 100 --util 30
9.72 TB al mes (30 días) (8.84 TiB), Mbps medios: 30

$ node bin/vps-calc.js size --rps 50 --db 20 --stack nginx,django,postgres,docker
Recomendado: 3 vCPU, 8 GB RAM, 100 GB NVMe
  RAM: os 350 MB, nginx 40 MB, django 630 MB, postgres 4296 MB, docker 150 MB (+25 %)
  Disco: os 8 GB, images 5 GB, database 40 GB, files 10 GB, logs 5 GB (30 % libre)
  workers de Gunicorn (2 x vCPU + 1): 7
  shared_buffers de PostgreSQL (25 % de la RAM): 2048 MB

$ node bin/vps-calc.js latency --from madrid --to bogota
Madrid -> Bogotá: 8,012 km, mínimo físico 80.1 ms, estimado 120 ms RTT, primer byte HTTPS (TLS 1.3, 3 RTT) 361 ms
```

Más órdenes: `requests`, `pageviews`, `transfer --tb 10`, `latency --from madrid` (tabla con todas las ciudades), `cities`. `--json` en todas, `--lang en` para inglés.

### Cómo calcula

| Valor | Regla |
|---|---|
| Tráfico | mes de 30 días (2.592.000 s), TB decimal: 1 Mbps sostenido = 0,324 TB |
| vCPU | peticiones/s en pico x ms de CPU por petición / 1000 / 0,6, +0,5 con PostgreSQL |
| RAM | sistema 350 MB, Nginx 40 MB, (2 x vCPU + 1) workers de 90 MB, PostgreSQL 200 MB + 25 % de la base (máx. 4 GB), Redis 64 MB x 1,3, Docker 150 MB, +25 % de margen |
| Disco | sistema 8 GB + imágenes Docker + base x 2 (índices, WAL, un volcado) + archivos + logs, 30 % libre |
| Latencia | mínimo = distancia / 100 ms (luz en fibra, unos 200.000 km/s), estimado = mínimo x 1,5; HTTPS nuevo = 3 RTT con TLS 1.3 |

Son reglas prácticas para empezar, no una medición. La CPU por petición y la memoria por worker cambian mucho entre aplicaciones: mide la tuya y pasa los valores con `--cpu-ms` y `--worker-mb`, o en `size({...})`.

## English

A zero-dependency calculator, in the browser and on the command line, for planning a VPS:

- **Monthly transfer:** sustained Mbps, requests per second or page views to TB per month, and back (TB per month to average Mbps). Optional share served by a CDN or cache.
- **VPS size:** vCPU, RAM and NVMe disk for a stack with Nginx, Django + Gunicorn, PostgreSQL, Redis and Docker, with a per-component breakdown, the Gunicorn worker count and PostgreSQL `shared_buffers`.
- **Latency:** distance, physical RTT floor and a realistic estimate between data centers in Europe and the US and users in Europe, the US and Latin America, plus time to first byte for a new HTTPS connection.

```
$ node bin/vps-calc.js requests --rps 50 --kb 120 --cache 60 --lang en
6.221 TB per month (30 days), 129,600,000 requests per month
average Mbps: 19.2, peak Mbps: 57.6

$ node bin/vps-calc.js size --rps 50 --db 20 --stack nginx,django,postgres,docker --lang en
Recommended: 3 vCPU, 8 GB RAM, 100 GB NVMe
  RAM: os 350 MB, nginx 40 MB, django 630 MB, postgres 4296 MB, docker 150 MB (+25 %)
  Disk: os 8 GB, images 5 GB, database 40 GB, files 10 GB, logs 5 GB (30 % free)
  Gunicorn workers (2 x vCPU + 1): 7
  PostgreSQL shared_buffers (25 % of RAM): 2048 MB

$ node bin/vps-calc.js latency --from frankfurt --to newyork --lang en
Frankfurt -> New York: 6,203 km, physical floor 62 ms, estimate 93 ms RTT, HTTPS first byte (TLS 1.3, 3 RTT) 279 ms
```

The rules are in the table above: 30-day month and decimal TB, CPU kept at 60 % at peak, Gunicorn's 2 x vCPU + 1 workers, PostgreSQL `shared_buffers` at 25 % of RAM, disk with 30 % free, fiber floor of distance / 100 ms with a 1.5 route factor. They are starting points; measure your own app and override them.

As a library:

```js
const V = require('./src/vps.js');
V.transferFromMbps(100, 30).tb;                 // 9.72
V.size({ peakRps: 20, dbGB: 5, stack: ['nginx', 'django', 'postgres'] });
V.latency('madrid', 'newyork').rttMs;
```

## Docker

Imagen pública / public image (`node:20-alpine`, non-root):

```
docker run --rm ghcr.io/blureshot/vps-nvme-bandwidth-calc transfer --mbps 100 --util 30
docker run --rm ghcr.io/blureshot/vps-nvme-bandwidth-calc size --rps 50 --db 20 --stack nginx,django,postgres,docker --lang en
docker run --rm ghcr.io/blureshot/vps-nvme-bandwidth-calc latency --from madrid --to bogota
```

## Tests

```
node --test test/*.test.js
```

## Related

[NodoVPS](https://nodovps.com/?utm_source=github&utm_campaign=vps-sizing-calc): VPS con disco NVMe / NVMe VPS hosting.

## License

MIT
