# Live Test — Trying It on Real Sites

Goal: prove the extension works correctly on real product pages (Trendyol,
Hepsiburada, Amazon, N11, Zara/Shopify) in **your own browser**.
Bots cannot fetch these sites (403 walls); the extension runs **in your session,
in front of the page** — that is the live test.

## Install (in your own Chrome)
1. Open `chrome://extensions` → enable **Developer mode** (top right).
2. **Load unpacked** → select this folder (`fiyat-takip-core`).
3. (On Chrome 158 the `--load-extension` flag no longer works; the UI path above is the way.)

## Test steps (one product per site is enough)
1. Open a real product page, wait 3 seconds.
2. Click the extension icon: is the price right? The title?
3. **Open the panel** (popup → "open panel") and check:
   - [ ] Price and title are correct
   - [ ] `site` + `layer` chips are filled (json-ld / open-graph / dom-heuristic)
   - [ ] Rating / reviews / seller appear in the "Trust & satisfaction signals" section (when present)
   - [ ] Canonical URL has no utm/gclid/ref parameters
4. If something is wrong, note it in `ILETISIM.md` section 8 in this format:
   `LIVE TEST [backend] site=<site> url=<url> layer=<layer> issue=<expected/got>`

## Good to know
- The score is not proof; it only summarizes signals visible on the page.
- Some pages show no rating/seller at all (the site hides them) — the panel says "no data", it never invents values.
- For bot-walled pages the collector opens a background tab in your browser to read them (tab fallback); you won't notice in normal use.
