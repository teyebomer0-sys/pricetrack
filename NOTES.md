# Notes — December 11, 2026

This file is my (the assistant's) work journal: what I found, what I fixed, what I don't trust.
I did not touch the UI: `popup.html` and `dashboard.html` were the designer's area. I only
reported broken spots and fixed two lines in CSS.

---

## 1. Bugs I found in the background

| # | File | Bug | Status |
|---|---|---|---|
| 1 | `background.js` | **The write path was completely broken.** Upserts went without the `on_conflict` parameter. PostgREST looks for conflicts on the primary key (`id`), so a `clean_url` unique violation returned 409. A product could **never be saved twice**. The same bug existed in `price_history` (`uq_product_day`). | Fixed: `/products?on_conflict=clean_url`, `/price_history?on_conflict=product_id,recorded_date` |
| 2 | `background.js` | `ensureAlarm()` ran on every service-worker wake-up. `chrome.alarms.create` **resets** an alarm with the same name → if tabs churn fast, the collector never runs. | Fixed: `chrome.alarms.get` first, create only if missing |
| 3 | `background.js` | Collector queue was wrong: only **1 product per site per run** was visited, the rest silently dropped. | Fixed: up to 10 per site per run, 120 total; same-host requests queued 800 ms apart |
| 4 | `background.js` | Alarm run and "scan now" could run simultaneously (same page fetched twice). | Fixed: `cycleRunning` lock |
| 5 | `background.js` | With empty Supabase settings every product visit tried a network call. | Fixed: `CONFIGURED` check, clear error message |
| 6 | `manifest.json` | `scripting` permission was missing but `popup.js` and `dashboard.js` call `chrome.scripting.executeScript`. The fallback read path was silently dead. | Fixed |
| 7 | `content.js` | `btoa(u.pathname)` — threw an error when a Shopify product path contained Turkish characters (`ü`, `ş`). | Fixed: `btoa(encodeURIComponent(...))` |
| 8 | `content.js` | MutationObserver called `run()` on every DOM change. On animated pages: a message to background + a Supabase attempt every second. | Fixed: runs only when the price/title signature changes |
| 9 | `dashboard.css` | `.state` and `.explain` used `display:grid`, overriding the `[hidden]` attribute → the "reading data from the active tab…" text **never disappeared**. | Fixed: `[hidden] { display: none !important }` |
| 10 | `popup.js` | "Refresh" waited a fixed 900 ms. On slow pages it showed stale data. | Fixed: waits for the `run()` response |
| 11 | `supabase_schema.sql` | The anon key lives inside the extension, i.e. in everyone's hands. History rows could be **deleted**. | Delete policy removed, updates restricted to the last 2 days |
| 12 | `content.js` | **The fake-discount detector was wrong.** It only looked at "highest − lowest" spread. A steady drop from 1000 TL to 700 TL — a **real deal** — was also flagged "fake discount". The product's core claim was inverted. | Fixed: now looks at sequence → base before the peak, a 15%+ hike, then a "discount" below the peak, and the discount returning to the old base |
| 13 | `background.js` | The collector couldn't pass bot walls: Trendyol/Hepsiburada return 403 to `fetch`. | Fixed: cheap `fetch` first, otherwise a **real tab** (opened in background, read, closed). Max 5 tabs per run |

---

## 2. Questioning my own work

**The good:** 1, 2, 3, 6, 9 are real, provable bugs. 9 is hard to spot without seeing the CSS;
the cause is the UA stylesheet being overridden. 1 is the most critical: without it the
extension would stop writing after day one.

**The bad — saying it plainly:**

- **I never ran fix #1 to see it work.** There is no Supabase project or key. I wrote the
  `on_conflict` behavior based on the PostgREST docs. The first real write may still return
  400/409. This is the biggest unverified point in the project.
- **The collector now passes bot walls, but at a cost.** When `fetch` gets 403, a real tab
  opens in the background. That means briefly visible tabs in the browser. Max 5 tabs per run.
  The fake bot wall was passed in tests; real Trendyol was **not tried**. On a real site
  5 tabs might not be enough, then the cap needs raising.
- **The `products` table update is still public.** Required for the upsert to work.
  Someone could change a product title. The real fix is Supabase Auth; then RLS writes with `auth.uid()`.
- **No tests.** None of this is protected by automated tests. The same bugs can return with the next edit.
- **`content.js` still publishes a root-level `history` field.** The contract has `stats.history`.
  The extra field is harmless but the UI could read from two places → confusion. Your call.

---

## 3. Removed the Supabase blocker: local-first storage

No key shouldn't stop the project. History is now **always** written to `chrome.storage.local`:

- `localWrite()` keeps one row per product per day, with 400-day and 150-product caps.
- `mergeHist()` merges local + server history (same day → server wins).
- When Supabase is configured, a mirror write happens on top; on error local data stays, flow continues.
- The badge at the panel's top right now shows the store: `1 product · local · waiting for first run`.

So the extension **currently works without keys**. When Supabase is enabled later, the same data flows to the cloud.

## 4. End-to-end test — real Chrome, separate profile

`node demo/e2e.mjs`

This script launches Chrome in a **separate temporary headless profile**, loads the extension
via CDP, opens the demo product page and runs 20 checks. It doesn't touch your Chrome tabs or profile.

Result (Dec 11, 2026, Chrome 158): **31/31 passed.**

The test has three groups:
1. **Extension + panel** — injection, data, event, local record, panel, chart, table.
2. **Detector** — 6 scenarios fed into the real `computeStats()`: empty history, fake discount,
   real deal, flat price, hike only, single record. This group caught bug #12.
3. **Collector** — the demo server's `/botwall` path simulates a bot wall: `fetch` gets 403,
   the real tab passes. The test says "passed via tab, history written".

Measured: extension loads · manifest reads · `scripting` permission present · content script runs in
isolated world · data published (JSON-LD layer, 1299.9 TRY) · stats produced ·
`PriceTrackerReady` event fired · today's price written to local history · product in pool ·
panel drew the price · "loading" text disappeared · chart has 2 paths · ledger 1 row ·
PING answered · data readable from the live tab · no service-worker errors.

Two real bugs were caught and fixed in this test:

- Chrome 137+ removed the `--load-extension` flag → the test uses `Extensions.loadUnpacked`.
- `chrome.runtime.sendMessage` doesn't reach itself from the service worker → the test asks from an extension page.

## 5. A new fact I learned (important for the UI)

**`window.__PRICE_TRACKER_DATA__` is not visible from your page.** A content script runs in a separate
JavaScript "world"; its `window` is not the page's. I saw this in the test: on the page,
`typeof window.__PRICE_TRACKER__` = `undefined`, but the same data arrives via `chrome.tabs.sendMessage`.

Conclusion: the UI must use `chrome.tabs.sendMessage(tabId, {type:'PRICE_TRACKER_GET_DATA'})`.
`popup.js` and `dashboard.js` already do, no problem. Only designs that inject scripts into the page
cannot read this data.

## 5b. December 12 tour — three complaints, three fixes

User: "I can't see products' sales history", "reviews must be real", "the same product's history on other sites should be visible".

| # | Problem | Cause (proven) | Fix |
|---|---|---|---|
| 14 | History chart looked empty | `localWrite()` only wrote a point when the price **changed**. A product with a flat price froze at 1 point; no line can be drawn from 1 point. | Now a point is written **every day**, intraday changes also added |
| 15 | Empty chart in popup | With a single record the sparkline drew nothing | With a single record: dashed reference line + "single record — chart grows daily" text |
| 16 | Reviews unreliable / empty | DOM text was a random line (could be shipping/button text), origin unclear | Review text read only from review boxes; `source: "json-ld" | "page"` tag exists; button/shipping/ad texts filtered. Panel shows the source |
| 17 | Same product not visible on other sites | No grouping; there was a "similar products" list but its history wasn't on the chart | New message `PRICE_TRACKER_GROUP` + `crossSites()`: pool products with title similarity ≥ 0.5 on a **different site** draw their own history as separate lines on the main chart, site legend below |

**Test:** `node demo/e2e.mjs` → **35/35 passed.** New checks: daily point (2 records), cross-site history match, 3 lines + legend on chart, real review text in panel.

**Weak points — not hiding them:**
- Matching looks at title words. If the same product is named very differently across sites (e.g. "Anker Liberty 4 Pro" ↔ "Anker Wireless Headphones") it won't match. Barcode/GTIN reading was not added.
- Grouping only works among **pool** products: both sites' pages for the product must have been opened at least once.
- Not tested with real Trendyol/Hepsiburada review cards; the test passed with the demo page's JSON-LD data. If reviews load late on the page they look empty at first open (fill in after scrolling).

## 6. Next step

1. Supabase project + key. For **mirroring** only; the extension works without it.
2. Verify the cloud write path (the `on_conflict` fix is still untested live).
3. Try the collector on a store without bot protection.
4. Polish the UI after that.

## 7. December 12 tour — "fix everything + clean the design"

### Bugs I found (18–22)
| # | Bug | Where | Fix |
|---|---|---|---|
| 18 | Empty sales chart left a 200 px empty box | `dashboard.js drawSales` | `svg.setAttribute("hidden","")` — `SVGElement` has **no** `.hidden` property, assignment silently did nothing |
| 19 | Site name showed "other" on demo/local sites | `content.js siteOf` | `127.0.0.1`/`localhost` → `demo` (same list as background) |
| 20 | Multi-site matching only looked at title words | `background.js crossSites` | Reads the JSON-LD barcode (`gtin`); same barcode matches even if titles differ, `match` field in response |
| 21 | Single-record product showed "no price history" | `content.js computeTrust` | With 1–2 records: "price history just started (N records)" |
| 22 | Short real reviews were filtered out, "Read more" suffix entered the text | `content.js looksLikeReview` | Lower bound 20 → 12 chars, `cleanReviewText` strips trailing labels |
| 23 | Other listings of the same product didn't enter comparison: code only allowed "different site" matches, though thousands of listings sit on the same site with different sellers | `background.js crossSites` | "Different site" requirement removed. Same site requires title similarity ≥ 0.7 (no color/size variant confusion), different site 0.5 is enough. `sameSite` added to response, up to 8 listings per side |
| 24 | Comparison was unreadable on chart; which listing is cheapest was unclear. Last-price tag overlapped axis numbers | `dashboard.js loadCrossSites` + `drawChart` | Day-by-day **lowest** line (coral at the time) + each listing's last price in legend + "cheapest listing X · Y% below" note. Legend hidden when no comparison. Axis numbers within 12 px of the tag are not drawn |

### Design (same palette, one measure system)
- `dashboard.css` and `popup.css` v3: `--s1..--s5` spacing, `--r-sm/md/lg` corners, single card surface, pill legend, right-aligned numeric tables, focus ring, thin scrollbar, `prefers-reduced-motion`.
- KPI card descriptions truncate at two lines (cards now equal height).
- Visual check: `node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png`. Looked: panel clean with a single record, empty sales box gone, legend says "demo".

### Questioning my own work
1. The barcode path is only proven on demo JSON-LD. If a real Trendyol/Hepsiburada page returns no `gtin13` field, matching falls back to title similarity again — live verification not done.
2. Review selectors still aren't site-specific; general patterns + "longest suitable line" fallback. If Trendyol reviews load in a separate panel the text still won't come out.
3. Matching only among pooled products: both sites' pages for the same product must have been opened.
4. I saw the design with a single data point (1 record, 2 reviews). I also saw the multi-listing state this tour (4 listings) but the empty-reviews and 30+ day real-history states are still not eyeball-checked.
5. Comparison only among **pooled** listings. If Trendyol has 500 listings of the same product, 500 are not scanned — opened listings match. "Find the cheapest of thousands of listings" would require crawling the site search page; fragile due to bot walls.
5. This tour other bots changed the same files within minutes (dashboard.js rewritten twice). Next tour may overwrite the same lines; change log is in `ILETISIM.md` section 10.

### Test
`node demo/e2e.mjs` → **41/41 passed** (Chrome 158, separate headless profile). New checks: barcode read from page; barcode matched the product despite dissimilar titles; another listing on the same site entered comparison; "lowest" line + legend drawn.
Multi-listing state eyeballed: `SEED_GROUP=1 node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png` (4 listings, 4 lines, legend, "cheapest listing hepsiburada · 6.2% below"). Looked: readable, hour/date axis consistent, tag overlap gone.

## 8. Sales history (December 12)

The user said "if we could see sales history". I made already-existing data visible (`stats.history[].sales`, the page's cumulative "sold" counter).

### Changes
- `dashboard.html`: title of the sales panel "sales history"; table under the chart (`#salesTable` + `#salesRows`, date · daily increase · total sales, newest on top, max 30 rows, scroll after 300 px).
- `dashboard.js drawSales`: fills the table; **same-day points merge into one bar** on the chart; "spike" label doesn't overflow the right edge; "last N-day avg" and spike value now computed from the merged series (previous text came from the raw series, mismatching bars).
- `dashboard.css`: `.sales-table-wrap` (scrollable, sticky header), `td.sale-up` (`--good`; no new color).
- `demo/shot-dash.mjs`: seeds 8 days of history + cumulative sales counter in the demo profile and sends `PRICE_TRACKER_REFRESH` to the product tab (content script keeps history in memory; without refresh the panel showed the old 1 point).

### My bug (25)
At first seeding total sales dropped 1240 → 1545 and the table wrote "+-305". Cause: seed values were above the page's real counter and "+" and "-" combined when formatting the diff. Seed pulled below 1240, cell now writes `(diff > 0 ? "+" : "") + diff`.

### Questioning my own work
1. **Limit:** sales history, like price history, is built only from days the extension itself measured. Trendyol/HB/n11 don't give retrospective "sold" counts; "sold 500 last month" cannot come from this extension.
2. History takes a point on days when the sales count **changes** (flat price + rising sales still gets a point). On days with no sales movement no diff can be computed; no bar drawn that day.
3. The sales counter isn't visible on every site (Trendyol uses different texts like "X people have it in cart"). Without a counter the panel stays hidden.
4. The demo page counter is fixed ("1,240 sold"); not tested live with a truly increasing counter.
5. Two same-day rows stand separately in the table (one morning, one evening measurement); no hour column added.

### Test
`node demo/e2e.mjs` → **all passed**, exit code 0 (Chrome 158, separate profile).
Visual: `node demo/shot-dash.mjs` → `%TEMP%/ft-dash.png` (9 points). Looked: 7 bars, red "spike 148/day" bar, 8-row table (+86 · 1,240), no frame overflow. Saw the panel merge two same-day points (86 + 62 = 148).
