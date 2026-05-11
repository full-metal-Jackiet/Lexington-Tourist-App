# Design Intent

Build a sandbox map around the Lexington, Massachusetts area using Google Maps.

Users will input all trail information themselves. The app should provide a simple map canvas, trail drawing/editing controls, saved trail list, and import/export of user-entered trail data.

Do not include a point-of-interest feature for now. Do not add businesses, landmarks, churches, events, tourist stops, or other destination layers.

The app requires a Google Maps JavaScript API key in `config.js`. The map should hide Google point-of-interest labels/icons where possible so the active product surface remains trail entry only.

Drawn trails should follow existing walkable roads and trails where Google routing supports it. User clicks define waypoints; the rendered trail should use Google walking directions between those waypoints rather than straight-line drawing.
