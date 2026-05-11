# Bug Report

Test date: 2026-05-10  
Test target: `http://127.0.0.1:8000/`  
Scope: Lexington tourist map prototype, including route filters, tourist-stop filters, search, map markers, and Google Places integration path.

## Test Notes

- The local static server was reachable and returned `200 OK`.
- JavaScript syntax checks passed for `app.js`, `trail-data.js`, `place-data.js`, `google-places.js`, and `config.js`.
- Browser plugin automation was not available in this session because its required Node REPL control surface was not exposed, so this pass combines server verification, static interaction tracing, and code-level behavioral testing.

## Bugs Found

### 1. Route selection does not visually update the route layer

Severity: High  
Files: `app.js`

Repro:

1. Open the app.
2. Click a route card such as `ACROSS Lexington Route A`.
3. Observe the detail panel and map route styling.

Expected:

The selected route should be visually emphasized and non-selected routes should be dimmed or otherwise de-emphasized.

Actual:

`setDetails()` updates `selectedRouteId`, cards, and map bounds, but it does not redraw existing route polylines. The opacity logic in `drawRoutes()` only runs during `render()`, so clicking a route does not update polyline opacity.

Suggested fix:

Call `drawRoutes()` after setting `selectedRouteId`, or update existing polyline styles directly in `setDetails()`.

### 2. Filter/search can leave the details panel showing a hidden selection

Severity: High  
Files: `app.js`

Repro:

1. Select `Battle Road Trail`.
2. Search for `coffee` or switch to a filter that hides that selected item.
3. Observe the details panel and visible route/place lists.

Expected:

If the selected route or place is no longer visible, the app should clear the detail panel or select the first visible result.

Actual:

`selectedRouteId` or `selectedPlaceId` remains set even when the selected item no longer matches the filter/search. The details panel can describe an item that is no longer visible in the list. Because route opacity depends on `selectedRouteId`, all currently visible routes can also be dimmed when the selected route is filtered out.

Suggested fix:

After search/filter changes, check whether the current selection still matches. If not, clear selection state and reset route opacity, or choose a visible result.

### 3. Route-type filters show all trail POI markers

Severity: Medium  
Files: `app.js`

Repro:

1. Click `Nature`.
2. Observe the tourist-stop markers from `TRAIL_DATA.pois`.

Expected:

Only nature-relevant POIs should show, or POIs should follow a clearly documented route-foundation rule.

Actual:

`poiMatches()` returns true for every POI when `activeLayer` is any route type because it checks `routeTypes.has(activeLayer)`. That makes `Heritage`, `Nature`, and `Easy` all show all trail POIs.

Suggested fix:

Change the layer check to `poi.type === activeLayer` for route-type filters, unless the intended UX is to show all POIs while filtering routes. If that is intended, label it clearly.

### 4. Historical landmarks are requested but there is no explicit `Landmarks` filter

Severity: Medium  
Files: `index.html`, `app.js`

Repro:

1. Open the filter chips.
2. Look for a direct historical landmarks filter.

Expected:

A visible `Landmarks` chip should exist because landmarks are a primary requested layer.

Actual:

Landmarks are available under `Heritage`, but there is no explicit `Landmarks` chip. This makes the app feel incomplete for a tourist user looking specifically for historic sites.

Suggested fix:

Add a `Landmarks` chip with `data-layer="landmark"` and verify `placeMatches()` and `poiMatches()` support it cleanly.

### 5. Duplicate landmark markers create map clutter and conflicting popups

Severity: Medium  
Files: `trail-data.js`, `place-data.js`, `app.js`

Repro:

1. Open the app around Lexington Center.
2. Inspect markers near Battle Green, Buckman Tavern, Hancock-Clarke House, Munroe Tavern, and Visitors Center.

Expected:

Each tourist stop should appear once, with one popup and one detail-card behavior.

Actual:

Several landmarks exist in both `TRAIL_DATA.pois` and `TOURIST_PLACE_DATA.places`. `drawPois()` and `drawTouristPlaces()` render separate marker layers, causing overlapping markers and duplicate popups for the same destination.

Suggested fix:

Unify tourist stops into one place model, or suppress `TRAIL_DATA.pois` entries when a matching `TOURIST_PLACE_DATA.places` record exists nearby/name-matches.

### 6. Google Places data is inserted with `innerHTML`

Severity: High  
Files: `app.js`, `google-places.js`

Repro:

1. Configure a Google Maps API key.
2. Let live Google Places results populate.
3. Inspect card and popup rendering paths.

Expected:

External data should be inserted with `textContent` or escaped before use in HTML strings.

Actual:

Place names and descriptions are interpolated into `innerHTML` for cards, markers, and popups. Google Places data is external input, so this creates an avoidable injection risk.

Suggested fix:

Build cards with DOM nodes and `textContent`. For Leaflet popups, either pass a DOM node or escape all interpolated strings before binding popup HTML.

### 7. Tourist business filtering is too strict for shops

Severity: Medium  
Files: `google-places.js`

Repro:

1. Configure Google Places.
2. Search for tourist-friendly shops in Lexington Center.

Expected:

Gift shops, bookstores, local galleries, bike rentals, and similar visitor-useful businesses should be eligible.

Actual:

`mapGoogleTypesToTouristCategory()` only classifies stores as `shop` when the name includes `gift` or `craft`. Useful tourist businesses may be dropped if Google returns generic `store` or specialized types without those words.

Suggested fix:

Expand shop allow rules to include curated Google types and terms such as `book_store`, `art_gallery`, `bicycle_store`, `jewelry_store`, `souvenir`, `gallery`, `local`, and known Lexington tourist shops.

### 8. Google Places can overwrite curated historic descriptions

Severity: Medium  
Files: `app.js`

Repro:

1. Configure Google Places.
2. Fetch a Google result with the same lowercased name as a curated landmark.

Expected:

Curated descriptions for official historic landmarks should remain, while Google rating/hours enrich the record.

Actual:

`mergeGooglePlaces()` uses lowercase name as the key and lets Google results replace curated fallback entries. This can lose richer official descriptions and source links.

Suggested fix:

Merge fields instead of replacing records. Prefer curated description/source for known official landmarks, and append Google rating, review count, and maps URL.

### 9. The app depends on CDN Leaflet with no visible failure state

Severity: Medium  
Files: `index.html`, `app.js`

Repro:

1. Open the app with blocked internet or failed CDN access.

Expected:

The app should show a readable failure message, or bundle Leaflet locally for the prototype.

Actual:

If Leaflet fails to load from `unpkg.com`, `app.js` will throw because `L` is undefined and the map experience will fail without guidance.

Suggested fix:

Vendor Leaflet locally for the prototype, or add a small guard before `app.js` initialization that displays a map-load error.

### 10. Cafe/business filters still report all routes as shown

Severity: Low  
Files: `app.js`, `index.html`

Repro:

1. Click `Cafes`.
2. Look at `Main Walking Trails`.

Expected:

The route panel should explain that the walking foundation remains visible, or route count should not imply that the cafe filter matched every route.

Actual:

All routes intentionally remain visible when a place-category filter is active, but the route counter says every route is `shown`. This is technically true but confusing because the active filter is `Cafes`.

Suggested fix:

When a place-category filter is active, change the route count label to something like `foundation visible`, or add a secondary note that trails stay visible for context.

### 11. No empty-state message for zero search results

Severity: Low  
Files: `app.js`

Repro:

1. Search for a nonsense string such as `zzzzzz`.

Expected:

The route and tourist-stop panels should show a clear empty state.

Actual:

The panels become empty and only the counters communicate that nothing is shown.

Suggested fix:

Render an empty-state row in each list when there are no matching routes or places.

## Suggested Fix Order

1. Fix external-data escaping before enabling live Google Places broadly.
2. Fix selection redraw and stale selection state.
3. Add the `Landmarks` chip and clean up layer-matching semantics.
4. De-duplicate landmark markers.
5. Improve Google Places merge behavior and tourist-shop allow rules.
6. Add CDN failure and empty-state handling.
