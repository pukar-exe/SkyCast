# SkyCast — beginner-friendly developer guide

A static, mobile-friendly weather dashboard built with HTML5, CSS3 and modular vanilla JavaScript. It uses an original Himalayan dusk photograph generated for this project, rather than placing the reference screenshots into the interface. Design follows the supplied reference images; brand retained as SkyCast.

## 1. Run in VS Code (Windows)

1. Extract the ZIP to a folder such as `Documents\SkyCast`.
2. Open VS Code → File → Open Folder and select the extracted project.
3. Install the **Live Server** extension from the VS Code Marketplace, or use Python as shown below.
4. Right-click `dist/index.html` and select **Open with Live Server**.
5. A browser opens the dashboard. Internet access is required for the forecast, search, AQI, map tiles and optional chart.

Alternative: open the integrated terminal (Ctrl + backtick), then:
```powershell
cd dist
python -m http.server 8000
```
Visit http://localhost:8000. Do not double-click index.html using a file:// URL because browser ES modules require a web origin.

## 2. File structure

```text
SkyCast/
├── README.md             ← this guide
├── tests/
│   └── weather.test.mjs  ← API utilities and sample tests
└── dist/
    ├── index.html        ← page structure and controls
    ├── styles.css        ← visual theme and responsive layout
    ├── assets/
    │   └── himalaya.png  ← original background image
    └── js/
        ├── weather.js    ← API requests, weather codes, conversion
        └── app.js        ← application state, interactions, rendering
```

## 3. How the HTML works

HTML is the skeleton of the website. The browser turns tags into DOM elements.

- `<header>` contains the brand, navigation, search and theme controls.
- `<main>` contains the forecast dashboard.
- `<section class="weather-hero">` shows the chosen city, large temperature, condition, high/low and metrics.
- `<div id="hourlyForecast">` and `<div id="dailyForecast">` are initially empty and filled with tiles by JavaScript.
- `<aside>` contains today's highlights and the map launcher.
- Native `<dialog>` elements open accessible overlays for search, settings, about, daily detail and map. They can be dismissed by the Close button or Escape.
- `id` is a unique handle used by JavaScript. `class` groups elements by appearance.
- Semantic headings, labels and aria attributes help keyboard and screen-reader users.

Example:
```html
<div class="metric">
  <div>
    <span>Humidity</span>
    <strong id="humidity">—</strong>
  </div>
</div>
```
The dash is a placeholder. When the forecast arrives, JavaScript replaces it with a properly formatted humidity value.

## 4. How the CSS works

CSS controls design without altering weather values.

### Theme and palette

```css
:root {
  --bg: #07132d;
  --text: #f8faff;
  --muted: #bfcce9;
  --blue: #74a8ff;
  --glass: rgba(12,25,59,.86);
  --line: rgba(155,181,255,.22);
  --radius: 20px;
}
.glass {
  background: var(--glass);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  backdrop-filter: blur(13px);
}
```
CSS variables (custom properties) store repeatable colors. Light mode overrides them using `[data-theme="light"]`. The glass effect uses translucent panels, thin borders and background blur for separation. A second image layer and navy gradient ensure text remains legible over scenery.

### Layout

```css
.forecast-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 305px;
  gap: 20px;
}
```
Grid allocates flexible space for forecasts and a narrower highlights column. Flexbox aligns each icon, label and value. Width-limited containers and consistent spacing prevent empty or crowded layouts.

### Responsive layout
Media queries at 1180px, 930px, 680px and 365px simplify the header, stack panels, reduce spacing, and make forecast tiles scroll horizontally instead of squeezing tiny text into the phone screen. Keyboard focus remains visible. The light theme and reduced-motion preferences are respected.

### Weather graphics
The weather icons are CSS elements: radial/conic gradients represent sun rays, rounded shapes represent clouds, and small droplets represent rain. A weather code determines which icon class is used. The single mountain background asset is decorative, not a live view of Kathmandu.

## 5. How JavaScript works

### weather.js — the data layer
This file exports functions so that API logic is separate from UI logic.

- `getWeather(place, signal)`: requests current, hourly and daily Open-Meteo forecast.
- `getAir(place, signal)`: separately retrieves modeled US AQI; failure does not stop weather.
- `searchPlaces(query, signal)`: converts city names into geographic coordinates.
- `weatherInfo(code, isDay)`: converts WMO weather codes into plain-language conditions and CSS icon types.
- `temp()`, `speed()`, `compass()`, `clock()`: format temperatures, wind and local time.
- `sampleWeather()`: fixed illustrative Kathmandu-only fallback. It is explicitly labeled NOT LIVE. Other cities show no data if the forecast fails.

Simplified fetch example:
```js
const response = await fetch(
  'https://api.open-meteo.com/v1/forecast?latitude=27.7172&longitude=85.324&current=temperature_2m&timezone=auto'
);
if (!response.ok) throw new Error('Forecast unavailable');
const result = await response.json();
console.log(result.current.temperature_2m);
```

The production code constructs parameters using URLSearchParams and checks HTTP and JSON errors, uses a 12-second timeout, and aborts older requests. Forecasts use timezone=auto, so Kathmandu and Tokyo display their own local time rather than your computer's timezone. Surface pressure differs from sea-level pressure. Visibility is the upcoming hourly value.

### app.js — the controller and view
This file manages:

1. **State:** place, forecast data, preferences, saved places and expanded hourly view.
2. **Events:** button clicks, search form submission, settings changes.
3. **Request:** loadWeather() cancels old requests when choosing a new city.
4. **Render:** render() updates the current-weather fields; renderHourly() and renderDaily() create tiles; showDay() displays detailed daily values.

Example:
```js
function set(id, value) {
    document.getElementById(id).textContent = value;
}
set('humidity', '68%');
```
This example demonstrates updating a DOM element, not hard-coding live forecast values.

```js
$('tempUnit').onchange = e => {
    prefs.temp = e.target.value;
    applyPrefs();
    if (data) render();
};
```
When the user changes units, temperatures are recalculated from the original Celsius readings, not repeatedly converted from displayed numbers.

### Storage and privacy
localStorage saves only local preferences and locations you deliberately star. It is not a database and has no accounts. Geolocation is optional: the browser must grant permission; coordinates are rounded to about 0.1 degree before they are sent to Open-Meteo. Search terms and public city coordinates are sent to weather APIs. The application does not upload your name or email.

### External libraries
- Chart.js loads when opening Next 24h. The line chart is drawn from the actual hourly temperature data. If the library fails, tiles still work.
- Leaflet loads when opening Explore More. OpenStreetMap is the basemap; choose any map point to retrieve forecasts. Select temperature, wind or precipitation to update the marker popup. This is a real point forecast, not a radar/raster overlay.
- Official emergency warnings are not built in because Open-Meteo's forecast is not an official worldwide alerts feed. Consult local weather authorities.

## 6. Data flow

```text
City search / popular city / map point
              |
              v
          latitude, longitude
              |
              v
       Open-Meteo weather API
              |
              v
        JSON forecast object -----> optional air-quality API
              |
              v
        weather.js formatting
              |
              v
        app.js render()
              |
              v
        DOM weather panels
```

## 7. Change things yourself

- Website name: edit title and brand in index.html.
- Colors: change the variables at the top of styles.css.
- Background: replace assets/himalaya.png with your own image and adjust the CSS path.
- Default city: update KATHMANDU in weather.js and the initial placeholder text in index.html.
- Add a city shortcut: modify POPULAR in weather.js.
- More API variables: add the field to the appropriate API field list and render it in app.js. Read the provider documentation first.
- New section: add HTML with an id, style it with CSS, then write JavaScript that updates it.

## 8. Deployment

The project is buildless: no npm install, API key, SQL server or compilation is required.
Upload the contents of `dist/` (index.html, styles.css, assets/, js/) to a static HTTPS web host. For GitHub Pages, put the contents at repository root, then configure Pages to deploy that branch. For Cloudflare Pages, select no framework and static output directory dist. Geolocation generally requires localhost or HTTPS. Open-Meteo's free endpoint is for non-commercial use; check the provider's usage policy if launching commercially. Do not expose private API keys in frontend code.

## 9. Test and troubleshoot

Run the included tests with Node.js 22+ from the project root:
```powershell
node --test tests/weather.test.mjs
```

Manual checks:
- Kathmandu loads forecast and AQI (network required).
- Search Itahari and choose the correct country; live data updates.
- Open Settings and switch °C/°F and km/h/mph/m/s.
- Open Next 24h and use the horizontal forecast strip/chart.
- Select a day to view high/low, rain, wind and sunrise/sunset.
- Use dark/light, save/unstar a location, resize the browser or test a phone.
- Explore More should load a map and point weather; switch marker metric.
- Test a failed API request: Kathmandu shows clearly marked sample; other cities show no forecast. Retry works when services return.
- Deny location permission: site remains usable with city search.

API documentation:
https://open-meteo.com/en/docs
https://open-meteo.com/en/docs/geocoding-api
https://open-meteo.com/en/docs/air-quality-api
https://leafletjs.com/
https://www.chartjs.org/docs/latest/
https://www.openstreetmap.org/copyright
