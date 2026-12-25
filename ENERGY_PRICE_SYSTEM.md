# EEPA Energy Price Data System

## Overview

Country-based day-ahead electricity prices for the European Energy Price Analyzer,
stored in a compact positional binary format and loaded lazily per country.

- Countries: Austria (AT), Germany-Luxembourg (DE-LU), France (FR).
- Per country an hourly artifact and a 15-minute artifact (15-minute data starts
  2025-10-01, when day-ahead markets switched to a 15-minute MTU).
- AT hourly history starts at 2018-10-01 00:00 UTC, the first UTC midnight inside
  the AT bidding zone (which began 2018-09-30 22:00 UTC).
- Since that switch the hourly price is the mean of the four quarter-hours; the pipeline
  warns if the two artifacts ever disagree.
- Missing country files produce a no-data state; the app never generates mock prices.
- Coverage and record counts change daily; the backend metadata
  (`scripts/data/*_metadata.json`, `$DATA_DIR/metadata/` in production) is authoritative.

## File structure

```
public/
├── {at,de-lu,fr}_electricity_prices.bin        # hourly
└── {at,de-lu,fr}_electricity_prices_15min.bin  # 15-minute

scripts/                                        # download/encode pipeline, see scripts/README.md
worker/server.py                                # web server, API and daily scheduler
src/utils/optimized-binary-decoder.ts           # browser decoder
docs/optimized-binary-format.md                 # format specification
```

## Serving

The worker serves the artifacts at `/api/{cc}_electricity_prices[_15min].bin` from the
live data directory (never from the copies Vite places in `dist/`), plus:

- `/api/health` - liveness and data staleness (always HTTP 200 while serving; per-country
  details and update state only for loopback clients)
- `/api/{cc}_electricity_prices_recent.bin` - the last 400 days of the hourly artifact, cut from it on request
- `/api/data-freshness` (POST) - whether a client's cached data is current
- `/api/health?strict=1` - HTTP 503 unless every configured country covers the current market day; public `data_through` reports the last complete day shared by all countries and resolutions
- `/api/geoip` - country from edge headers (unavailable when no country header is supplied)

## Binary format (summary)

32-bit header with the UTC start and end dates, then one record per interval:
15 bits for 0.00-163.83 EUR/MWh, 21 bits for negative or higher prices. Timestamps are
`start date 00:00Z + index * interval`, so the series must be gapless and start at UTC
midnight. Details: `docs/optimized-binary-format.md`.

## Usage

```bash
pip install -r scripts/requirements.txt
python3 scripts/daily_update.py                                   # AT, DE-LU, FR
python3 scripts/smart_batch_downloader.py DE-LU 2026-10-01 2026-10-12
python3 scripts/build_interval_dataset.py DE-LU 2026-10-01 2026-10-12
```

Other Energy Charts bidding zones work the same way; a new country also needs a route
in `src/config/regions.ts` and an entry in `COUNTRIES`.

## Production notes

- No metadata files are served to browsers.
- Retry logic stays conservative because the upstream source is shared public
  infrastructure (only 429/5xx/connection errors are retried, honouring `Retry-After`).
- Data persists across redeploys only with a volume at `/app/storage`; see
  `scripts/README_DAILY_UPDATE.md`.
- Source and license: SMARD.de (`scripts/smard_downloader.py`), with the Energy Charts API
  (energy-charts.info) as backup and for days before 2025-10-01, CC BY 4.0 from
  Bundesnetzagentur | SMARD.de.
