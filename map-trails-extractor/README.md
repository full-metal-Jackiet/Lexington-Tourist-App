# ACROSS Map Trails Extractor

Browser-based calibration and extraction tool for turning the ACROSS PDF map image into browser-app trail JSON.

## Run

Serve the repository root, not this folder, so the tool can load the browser app assets:

```sh
python3 -m http.server 8011
```

Then open:

```text
http://localhost:8011/map-trails-extractor/
```

The tool reads:

- `../browser/config.js` for the Google Maps key
- `../browser/assets/across-map-2026.png` for the source map image

## Workflow

1. Click **Add control point**.
2. Click a known location on the PDF map.
3. Click the same location on Google Maps.
4. Repeat for at least 4 well-spread points. More points improve the least-squares projective fit.
5. Choose a route color target and click **Extract**.
6. Review the preview on Google Maps.
7. Click **Build JSON** and import the output into the browser app at Admin → Data → Import JSON.

## Important Limitations

The calibration transform can be precise when your control points are precise. The automatic line extraction still needs review because the PDF uses similar colors for route lines, labels, symbols, and other marks. For production route data, treat this tool as an extraction accelerator, not as a final source of truth.

The exported JSON matches the browser app import shape:

```json
{
  "trails": [],
  "attractions": []
}
```

