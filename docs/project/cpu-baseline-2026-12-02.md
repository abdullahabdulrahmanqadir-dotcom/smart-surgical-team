# Worker CPU baseline, 2026-12-02

Measured before the Breast & Pilonidal units work
(`docs/superpowers/plans/2026-12-02-breast-pilonidal-units.md`). Worker `smart`, account
`9239fb176e5496e967b95267c9989b53`, Cloudflare Free plan (10 ms CPU).

## Site-wide, 30 days (2026-11-02 → 2026-12-02)

Source: Cloudflare GraphQL `workersInvocationsAdaptive`, filter `scriptName: "smart"`. CPU quantiles
are reported in microseconds and shown here in ms.

| Status | Requests | CPU p50 | p90 | p99 |
|---|---|---|---|---|
| success | 106,210 | 11.9 | 124.8 | 243.7 |
| exceededResources (1102) | 400 | 10.0 | 10.0 | 34.8 |
| clientDisconnected | 1,270 | 36.5 | 128.4 | 178.4 |
| loadShed | 10 | 0.6 | 0.6 | 0.6 |
| responseStreamDisconnected | 10 | 0.9 | 0.9 | 0.9 |

1102 share: 400 / 107,900 = **0.37%**.

## Site-wide, daily (2026-11-25 → 2026-12-02)

| Day | Requests | Errors | CPU p50 | p75 | p90 | p99 |
|---|---|---|---|---|---|---|
| 11-25 | 3,621 | 0 | 17.2 | 87.2 | 137.1 | 247.3 |
| 11-26 | 3,140 | 28 | 10.0 | 74.6 | 127.5 | 230.7 |
| 11-27 | 3,507 | 0 | 19.8 | 93.2 | 139.1 | 239.4 |
| 11-28 | 2,842 | 0 | 19.8 | 90.1 | 135.6 | 245.6 |
| 11-29 | 2,954 | 0 | 9.1 | 73.2 | 122.6 | 222.6 |
| 11-30 | 3,880 | 51 | 19.8 | 63.0 | 122.1 | 238.1 |
| 12-01 | 4,127 | 0 | 13.9 | 42.1 | 107.7 | 220.3 |

## Per route (production, 10:40–11:05 UTC)

`curl` against `https://ssthyroid.com`, 4 s apart, each request tagged with an `x-probe` header and
joined to `wrangler tail smart --format json` (`cpuTime`, ms).

| Route | Cached visit | Render 1 | Render 2 | In-app nav (RSC) |
|---|---|---|---|---|
| `/en` | 69 (STALE) | 54 | 51 | 45 |
| `/ar` | 44 (STALE) | 87 | 86 | 60 |
| `/en/topics` | 66 (STALE) | 28 | 48 | 48 |
| `/en/topics/thyroid-parathyroid` | 63 (STALE) | 54 | 45 | 74 |
| `/en/library` | 127 (STALE) | 99 | 119 | 135 |
| `/en/library/targeted-parathyroidectomy-…` | 68 (STALE) | 97 | 37 | 39 |
| `/en/research` | 91 (STALE) | 92 | 76 | 78 |
| `/en/research/1462` | 48 (STALE) | 49 | 44 | 53 |
| `/en/about` | 41 (STALE) | 29 | 29 | 50 |
| `/en/about/abdulwahid-m-salih` | 113 (STALE) | 1102 | 1102 | 91 |
| `/en/news` | 51 (STALE) | 1102 | 37 | 1102 |
| `/en/events` | invalid | 1102 | 1102 | 1102 |
| `/en/posters` | invalid | 1102 | 1102 | 1102 |
| `/en/mdt` | invalid | 117 | 1102 | 1102 |
| `/en/terms` | 10 (STALE) | 36 | 34 | 22 |

The rows marked 1102 / invalid were measured after the probe had used up the Worker's burst
allowance. Those 12 Error 1102s were the probe's own requests; no real visitor got one in that
window (tail + GraphQL, 11:00 UTC hour). Re-measure them with 15 s spacing.

## What it shows

- Every plain visit came back `STALE`. A STALE serve re-renders the page in the same invocation
  (`refreshInBackground`), so with a 60 s fresh window and ~2 requests a minute across the whole
  site, nearly every page view costs a full render.
- `/en/library` is the heaviest page; the case and topic pages also load the whole catalogue.

## After the units launch (PR #17, live 12:08 UTC; migrations 0031 and 0032 applied)

Production, 12:10–12:15 UTC, 15 s apart. Render = a unique query string forcing a full render.

| Route | Plain visit | Render 1 | Render 2 | Baseline renders |
|---|---|---|---|---|
| `/en/breast` (new) | 51 (STALE) | 38 | 64 | bar: ≤ topic page (54 / 45) |
| `/ar/breast` (new) | 40 (STALE) | 52 | 40 | |
| `/en/pilonidal` (new) | 0 (HIT) | 95 | 43 | |
| `/en/research` | 85 (STALE) | 98 | 100 | 92 / 76 |
| `/en/library` | 93 (STALE) | 154 | 117 | 99 / 119 |
| `/en/topics/thyroid-parathyroid` | 53 (MISS) | 1102 | 1102 | 54 / 45 |

- Two samples per route are inside the spread single renders show between isolates; `/en/library`
  (+24% on the mean) and `/en/pilonidal` (one 95 ms cold render) need a quieter re-measure before
  the bar can be called met or missed.
- The last three requests hit the burst ceiling: the probe ran right after a deploy, while every
  cached page was re-rendering for the new version. All three 1102s (GraphQL, 12:00 UTC hour) were
  the probe's own; tail saw 45 real requests and no failures. Measure at least an hour after a
  deploy next time.
