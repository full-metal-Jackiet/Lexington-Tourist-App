# Changelog

## 2026-05-10

- Reset design intent to the new brief: a Lexington-area sandbox map where users input trail information themselves, with no point-of-interest feature.
- Rebuilt the app as a user-authored trail sandbox with a blank Lexington-area SVG canvas, draft trail drawing, saved trail list, local persistence, and JSON import/export.
- Replaced the SVG sandbox canvas with Google Maps JavaScript API support centered on Lexington, MA. User-entered trails are now stored as latitude/longitude paths, and Google POI/transit labels are hidden in the map style where possible.
- Updated drawing behavior so clicked waypoints render through Google walking directions between each point, making trail lines follow existing walkable roads/trails where Google routing is available.
- Improved route conformity by using detailed Google walking step geometry instead of the simplified overview path, disabling geodesic line drawing, surfacing routing failures, and re-routing saved trails when Google Maps loads.
- Removed straight-line fallback drawing/saving for failed walking routes. If Google Directions cannot route a segment, the app now shows the exact routing status and leaves that segment undrawn rather than pretending it follows a road.
- Created the initial static Lexington tourist map app with Leaflet, OpenStreetMap tiles, ACROSS Lexington route cards, Battle Road, landmarks, search, and route filters.
- Added curated tourist place data for cafes, food, shops, historical landmarks, visitor services, and churches.
- Added an optional Google Places integration that can fetch live nearby places when `window.GOOGLE_MAPS_API_KEY` is configured.
- Added `config.js` as the local runtime configuration point for a Google Maps API key.
- Merged Google Places results with curated tourist stops instead of replacing official fallback landmarks.
- Added tourist relevance filtering to exclude non-visitor-oriented places such as banks, medical offices, schools, auto services, insurance, real estate, storage, and similar local-service clutter.
- Added a tourist stops panel, place markers, category filters, Google/source links, and map detail behavior for businesses and landmarks.
- Added `DESIGN_INTENT.md` to preserve product, data, and UX direction.
- Added this changelog.
- Simplified the working app back to a trail-only map: ACROSS Lexington route list, Battle Road, route search/filtering, source links, and no small-business, landmark, church, event, Google Places, or tourist-stop UI.
- Rebuilt the trail-only app again to remove the Leaflet/OpenStreetMap basemap and all leftover POI data. The map surface now uses the official local 2026 ACROSS Lexington map PDF, with a clean route index beside it.
- Rebuilt the app as a custom SVG trail-network map so it no longer depends on a PDF viewer or any third-party basemap. The active app now renders only ACROSS Lexington route lines, Battle Road, route labels, route search/filtering, and route details.
