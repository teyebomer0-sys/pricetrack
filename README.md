# PriceTrack — Universal Price-History Chrome Extension

Tracks a product's day-by-day price history across Trendyol, Hepsiburada, Amazon TR,
N11, Zara and Shopify stores. Flags fake discounts, compares the same product across
sites, and keeps watch with a continuous collector.

**Why PriceTrack?** Most price trackers are paid, account-gated, single-store, or send
your browsing to their servers. PriceTrack is free and open-source, works locally with
no account and no backend, covers multiple stores in one panel, and catches the tricks
paid tools miss: inflated-then-"discounted" prices and fake sales spikes.

![Panel screenshot](ekran-goruntusu.png)

## Features

- **7-tab panel:** Price (Area/Line/Candles chart, MA7/MA25, volume pane, crosshair) ·
  Sales (daily sales series + spike day) · Similar Products (cross-site comparison) ·
  Trust (0–100 signal score) · Reviews (review texts + star distribution) ·
  Pool (tracked products) · Ledger (record table). Keyboard: **1–7**
- **3 chart themes:** warm dark / pitch black (AMOLED) / white — chart area follows the theme
- **Continuous collector:** re-checks pooled products every 30 minutes,
  notifies on price drops, gracefully skips dead entries
- **Local-first:** history accumulates locally even without Supabase keys;
  with keys it also syncs to the cloud (one row per day)
- **Fake-discount detector:** catches raise-then-"discount" patterns and historic lows
- **Zero dependencies:** hand-rolled SVG charts, bundled local font, no backend required

## Install (developer mode)

1. Open `chrome://extensions`, enable **Developer mode**
2. **Load unpacked** → select this folder
3. Open a product page (Trendyol / Hepsiburada / Amazon / N11 / Shopify) —
   the popup fills automatically; click the extension icon for the full panel

## Supabase (optional, for crowdsourced history)

1. Run `supabase_schema.sql` in your Supabase project's SQL Editor
2. Fill `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `background.js`
3. Reload the extension — history now syncs to the cloud too

## Tests (`demo/` folder)

- `node demo/mock-test.mjs` — end-to-end backend test against a mock PostgREST (21 checks)
- `node demo/fixture-test.mjs` — browser E2E against a local fixture server (88 checks;
  needs the host-resolver profile described at the top of the file)
- `node demo/live-test.mjs --only=<site>` — live extraction check on real sites

## Architecture

- `content.js` — 3-layer extraction (JSON-LD → meta → DOM), stats + trust scoring
- `background.js` — MV3 service worker: Supabase bridge, local history, continuous collector
- `dashboard.*` — 7-tab panel with hand-rolled SVG charts
- `popup.*` — toolbar popup
- `DEVELOPMENT_LOG.md` — development logbook (multi-bot coordination notes)

UI strings are Turkish; the codebase is language-light and easy to localize.

## License

MIT
