# Design Intent

Build a map app around the Lexington, Massachusetts area using Google Maps.

Admins will input curated walking path information themselves. The app should provide an Admin mode with trail drawing/editing controls, saved trail list, and import/export of user-entered trail data.

The app must not ship guessed ACROSS route geometry. ACROSS route lines should be created only through verified tracing on the real Google map, using the PDF as a side reference. Route labels such as `BE`, `BH`, `LQ`, and `KQ` should be assigned as data to traced route segments and rendered at the segment midpoint.

The ACROSS Lexington PDF map is the visual source of truth for route labels and point numbering, but the app should not stretch the PDF over Google Maps. Instead, it should use the PDF as a side reference while admins trace real map data.

Native route styling should match the PDF color language: ACROSS routes use the PDF blue, Battle Road uses red, route labels are blue blocks with white text, and points of interest are red numbered circles.

The app should also provide a Walk mode where a visitor can create a one-off walking route by placing a start pin, end pin, and optional middle pins. Walk mode should draw a start-to-finish path on the map using Google walking directions. Current-location GPS tracking is intentionally out of scope for this version.

Walk mode should prefer admin-entered saved trails when the "Prefer saved trails" option is enabled. The app should compare the direct Google walking route against routes that enter a saved trail, follow the saved trail segment, and exit toward the destination. It should choose the saved-trail option only when it is a reasonable scenic alternative, not when it creates a large detour.

Add an attractions layer seeded only from the ACROSS Lexington 7th Edition Points of Interest list. Each attraction should have the official point number, short description, category, and an "Open in Google Maps" link. Items with no stored latitude/longitude should be resolved by Google geocoding near Lexington when the map loads.

Admin mode should allow adding custom attractions by entering a name, category, address, short description, and placing a pin on the map. Admin-entered attractions should persist locally and be included in JSON export/import.

The app requires a Google Maps JavaScript API key in `config.js`. The map should hide Google point-of-interest labels/icons where possible so the active product surface remains trail entry only.

Drawn trails should follow existing walkable roads and trails where Google routing supports it. User clicks define waypoints; the rendered trail should use Google walking directions between those waypoints rather than straight-line drawing.
