# SkyCast frontend maintenance and verification report

Date: 24 December 2026 · Existing integrated project, not a new version.

## 1. Recovery checkpoint and scope

The supplied original frontend, original WeatherIQ backend, latest requirements and integrated project were materialized and inspected. The local integrated folder matched the saved archive byte-for-byte for all original files before editing. The project was backed up to a local checkpoint before changes. The original saved archive remains available as the durable recovery copy (SHA-256: `05aa6748c53e5b059c0f8a078b07ecd2530473137c93613ef29b3362627c38c5`). No Git branch, commit, push or deployment was performed. The folder and branding remain SkyCast-Integrated / SkyCast. FastAPI metadata remains 2.0.0; the frontend package metadata and dependency files are unchanged. The source ZIP is an updated bundle of the same project, not a separate replacement app.

## 2. Findings and fixes

| Reported issue | Root cause found in supplied integrated source | Maintenance action |
|---|---|---|
| Duplicated search controls | Both a nav Search button and main right search control opened the same dialog. The main control was hidden at mobile widths. | Removed nav duplicate and slash visual cue, retained right search control with accessible label across breakpoints. Existing keyboard shortcut remains. |
| API Docs in public navigation | Analytics linked to /docs. | Removed navigation link, retained API docs and developer guide. |
| Hourly expansion and layout shifts | 24 fixed-minimum grid columns plus chart insertion increased width and height. Hourly view was inline, not a separate route; no duplicated Highlights component existed in supplied source. | In-place expansion with 24 cards, desktop wraps into rows, mobile scrolls within the forecast. Homepage sections remain single and in the original order. Show Less and Home collapse using existing data, no API request. |
| Back/Home behavior | Home only scrolled and did not collapse expanded content. | Home/brand close dialogs and collapse, no reload. Cross-page Home restores named public city from session storage; browser navigation retains normal behavior. Private/device/map coordinates are not stored by this change. |
| Temperature Trend graph | Homepage chart inserted dynamically, analytics had another graph with same title. | Removed both named charts and chart-specific JavaScript/CSS; retained rainfall visualization, temperature table/CSV and independent ML actual-versus-predicted graph. |
| Website zoom | No full-site zoom controls or scaling implementation existed in supplied files. | No invented removal. Native browser zoom and Leaflet map zoom stay available. |
| Horizontal overflow | Inflexible grid minimums, flex intrinsic sizes, hidden mobile search, nowrap headings, and analytics tables. | Constrained flexible children, fluid desktop tracks, mobile scroll regions for hourly/daily, card-style analytics tables at narrow widths, wrapping and bounded map dimensions. No page-wide overflow-x:hidden patch. |
| Map labels and resizing | OpenStreetMap Standard raster tiles have baked-in local-language labels; selected location popup already renders the place name in search results. | Retained map provider, independent zoom/pan, markers, metric controls and selection; added ResizeObserver and explicit language limitation. English-only basemap labels cannot be forced with this raster service. |
| Static image | The same PNG was used for background and weather hero regardless of city, time or conditions. | Added an independent responsive scene controller, licensed city lookup, local time/weather treatment, WebP regional variants and weather-themed fallback. |

## 3. Changed files and beginner-friendly explanation

- `frontend/index.html`: HTML describes which controls and sections appear. Removes the duplicate Search and hourly graph, keeps the main control available, adds accessible forecast regions and a photo credit beneath weather text. Adds background layers behind the existing hero and page.
- `frontend/analytics.html`: removes only the public API Docs link and titled Temperature Trend graph. Rainfall and ML graphs remain.
- `frontend/styles.css`: CSS determines layout and appearance. Adjusts intrinsic widths, responsive grid/flex behavior, scroll regions, background position, opacity/fallback colors and weather/day/night overlays. Keeps original colors, fonts, weather icons and glass cards.
- `frontend/analytics.css`: makes remaining charts width-safe, turns dense tables into vertically stacked records on small/tablet screens.
- `frontend/js/app.js`: JavaScript handles actions and existing weather API data. Expands/collapses without refetch, keeps Home usable, preserves selected public place between pages, fixes stale search, resizes map and drives the new background layer.
- `frontend/js/analytics.js`: removes the obsolete chart rendering call, supports responsive table cell labels, retains analytics filters, CSV, rainfall and ML.
- `frontend/js/background.js`: new independent, optional location-image controller; code selection does not alter any weather values.
- `frontend/assets/himalaya-small.webp`, `frontend/assets/himalaya-wide.webp`: optimized from original supplied Himalayan image; original PNG retained.
- `frontend/tests/background.test.mjs`: new dependency-free tests of the background controller.
- `frontend/tests/responsive_browser.py`: optional Playwright QA harness for ten requested widths and extra landscape checks; saves screenshots/test output on a machine with Chromium/Edge.
- `TEST_SKYCAST.bat`: runs existing and new JS tests.
- `README.md`: updated usage and testing guidance.
- `MAINTENANCE-REPORT.md`: this report.

Backend source, data ingestion, weather/AQI interfaces, historical analysis, ML, requirements, package metadata and original image are intentionally unchanged.

## 4. Background behavior and image sources

1. When a named public city is selected, the controller asks English Wikipedia for a candidate page using the city and country (not private GPS). It checks the candidate title, locally compares its page coordinates with selected city coordinates within 40 km, and excludes apparent flags, maps, logos and collages.
2. For a matching page it asks Commons for a suitably sized thumbnail and license metadata. It allows supported CC BY/CC BY-SA, CC0 and public-domain licenses only, requires appropriate author and source/license links and rejects unsuitable aspect ratios or low-resolution originals. Photo author, source, license and cropped/tinted disclosure are shown in the hero. The provider's lead image may not be an ideal landscape even where eligible; geographic checks reduce risk but cannot prove every photo's content.
3. If location-specific imagery is unavailable, the regional Himalayan illustration is used only for matching Nepal highland/valley presets (not as a photograph of that city). Other locations use a weather-themed gradient, never a random unrelated landmark. The original PNG remains a compatibility fallback.
4. Real weather codes drive clear/partly cloudy/overcast/rain/heavy rain/storm/snow/fog palettes. API local time and sunrise/sunset (±45 minutes) plus is_day determine the day phase, not device time. Demo data remains explicitly labeled; no values are fabricated by the background controller. The image is illustrative, not proof of current conditions.
5. Thumbnail widths are selected from 640/1024/1600/2560 tiers, factoring device pixel ratio up to 2. The 4K viewport is supported by cover layout, but 4K-native detail cannot be guaranteed; network images are capped at 2560. Regional supplied artwork was 1672×941; optimized WebP variants are 720×405 (22 KB) and 1672×941 (100 KB), versus original PNG 1.9 MB. No new location photos are bundled since image access is runtime and availability varies.
6. Images load after weather selection independently, with request timeout, preload, cache (bounded to 50 successful cached keys; short negative caching), race/abort protection, graceful fallback and reduced-motion support. On city change old artwork is cleared immediately to avoid misrepresenting the new city. On successful preload it fades into place. Device and arbitrary map coordinates are not sent to Wikimedia.
7. Commons API and third-party image hosts require internet access; provider failures do not block weather. Location-specific image selection, including photo licensing metadata and real provider availability, must be checked online on the user's machine. OpenStreetMap raster labels remain local-language where supplied; the weather app itself remains English.

Sources and terms:
- Wikimedia page images: https://www.mediawiki.org/wiki/Extension:PageImages
- MediaWiki image metadata: https://www.mediawiki.org/wiki/API:Imageinfo
- Reuse/attribution: https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia
- OpenStreetMap standard tiles: https://wiki.openstreetmap.org/wiki/OpenStreetMap_Carto ; tile policy https://operations.osmfoundation.org/policies/tiles/
- Original Himalayan asset: existing user-supplied SkyCast source; same artwork, resized/encoded only.
- Open-Meteo data and CAMS AQI/ERA5 attribution: original README. No external photo was copied into this ZIP.

## 5. Verified automated tests

19 existing Python backend tests passed (forecast, live provider fixtures, city search, AQI, error states, Parquet storage, date filtering, ML holdout). 14 Node tests passed (6 existing weather adapter/format tests and 8 new background tests). Tests include all weather code groups, local sunrise/day/sunset/night, all ten image-width buckets, high-DPR bucket, same-name geographic validation, license rejection, private-location opt-out, old-response race prevention and offline fallback. Weather and image responses in automated tests are controlled fixtures, never presented as live observations. JavaScript syntax checks also passed.

## 6. Requested viewport results — actual vs not performed

Playwright is present in the development environment, but its Chromium browser binary is missing. The system Chromium launcher also points to an absent binary. The graphical QA runner was attempted and exited with BROWSER UNAVAILABLE, without executing any viewport. The table below distinguishes the successful image-sizing logic test from unperformed graphical checks. **No responsive layout width is claimed to have passed a real browser check.** No actual screenshots, touch gesture, native zoom, keyboard focus, map tile or contrast verification were performed in a browser here.

| Width | Device | image bucket at DPR 1 (unit test) | Browser layout |
|---:|---|---:|---|
| 320 | Small mobile | 640 — pass | Not run |
| 360 | Mobile | 640 — pass | Not run |
| 390 | Smartphone | 640 — pass | Not run |
| 430 | Large smartphone | 640 — pass | Not run |
| 768 | Tablet | 1024 — pass | Not run |
| 1024 | Small laptop | 1024 — pass | Not run |
| 1366 | Laptop | 1600 — pass | Not run |
| 1920 | Full HD | 2560 — pass | Not run |
| 2560 | QHD | 2560 — pass | Not run |
| 3840 | 4K | 2560 — pass | Not run |

The included optional browser harness checks viewport scrollWidth vs clientWidth on Home collapsed/expanded and analytics, 8/24/7 forecast tiles, Show Less/Home, no redundant weather query, independent mobile section scrolling, search, daily detail, theme, analytics and location restoration. It saves screenshots and logs for widths where a browser is available. Actual touch-based swipes, native browser zoom, real image downloads, map pan/resize and contrast still require manual testing; the harness uses scrollLeft to verify independent scrolling and blocks external image calls to exercise fallback. These tests do not constitute production-ready verification or physical device testing.

## 7. Run preview locally (Windows)

Stop the old server with Ctrl+C. Extract the ZIP. Back up the existing local project, then copy the updated files from the extracted SkyCast-Integrated folder into the corresponding existing folder; **do not overwrite your own uncommitted edits or data**. You can instead test the extracted copy independently. Do not copy or delete your existing .venv or backend/data.

If your existing virtual environment is still available, open PowerShell in that folder:
```powershell
.\.venv\Scripts\python.exe launch.py
```

If testing a fresh extracted folder and using your already installed Python 3.14.6:
```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe launch.py
```

Browser preview: http://127.0.0.1:8000 ; Analytics: http://127.0.0.1:8000/analytics.html . This is the local runnable preview, not a hosted deployment. Start in explicit demo mode, switch to Live when internet access is available.

Run automated tests from the project root via TEST_SKYCAST.bat. To run the optional real-browser QA on your Windows machine while SkyCast is running, open another terminal:
```powershell
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe frontend\tests\responsive_browser.py --channel msedge
```
If you prefer Playwright-managed Chromium, run `python -m playwright install chromium` with the virtual environment's Python and omit --channel. This installs a test-only tool, not a project requirement. Review browser-artifacts/responsive-results.json and screenshots. Check map interactions, native Zoom (Ctrl+plus/minus), live provider requests and photo attribution manually before submission.

## 8. Remaining limitations

- Full browser testing is blocked by missing development Chromium. Layout fixes were implemented, not visually certified.
- Live weather/AQI/Wikimedia requests and map tiles are not validated with actual network responses here; only controlled API fixtures and logic tests. Remote imagery may be missing, rate-limited or geographically unsuitable, and fallback is intentional. No claim that all worldwide cities have licensed photos.
- OSM raster labels cannot be translated client-side without changing basemap provider. Kept existing provider per requirement.
- Real archives not included; existing ingest launcher remains. No distributed processing/dependency change.
- No interaction with your local VS Code directory, GitHub, or hosting. Copy changes carefully to preserve local edits and datasets. No version change, branch, push or deployment.
