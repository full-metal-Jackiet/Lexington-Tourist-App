# Lexington Tourist App iOS

Native SwiftUI + MapKit version of the browser app.

## What Is Included

- Admin and Walk modes
- Admin route tracing by tapping the map
- Apple walking-directions routing for traced routes
- Saved route list, selection, and delete
- ACROSS route label options
- ACROSS map reference image bundled in the app
- Attractions list seeded from the browser attraction data
- Attraction search by number, name, category, address, or description
- Attraction pins on the map after Apple geocoding resolves them
- Custom attraction entry with map pin placement
- Walk planner with start, middle, and end pins
- Optional saved-trail preference for walk routing
- Local persistence with `UserDefaults`
- JSON export/import for trails and custom attractions

## Requirements

- Xcode 15 or newer
- iOS 17 SDK or newer

This workspace currently has only Command Line Tools selected, so `xcodebuild` cannot run here until full Xcode is installed and selected.

After installing Xcode, run:

```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
```

Then open:

```sh
open ios/LexingtonTouristApp.xcodeproj
```

No Google Maps API key is needed for the iOS app. It uses Apple MapKit, `MKDirections`, and `CLGeocoder`.

## Notes

Apple geocoding is intentionally rate-limited in the app. The first launch may take a little while to resolve all attraction pins. Resolved coordinates are cached locally.

