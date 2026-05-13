const ACROSS_IMAGE_URL = "../browser/assets/across-map-2026.png";
const GENERATED_TRAILS_URL = "../browser/extracted-trails.json";
const MAP_CENTER = { lat: 42.4473, lng: -71.2245 };
const PDF_PAGE = {
  width: 1620,
  height: 1260,
  bbox: { left: 28.8, bottom: 14.775, right: 1605.6, top: 1245.975 },
  gpts: [
    { lat: 42.49351, lng: -71.24044 },
    { lat: 42.44898, lng: -71.30092 },
    { lat: 42.39163, lng: -71.22395 },
    { lat: 42.43612, lng: -71.16347 },
  ],
};

const googleMapElement = document.querySelector("#googleMap");
const mapStage = document.querySelector(".map-stage");
const pdfCanvas = document.createElement("canvas");
const maskCanvas = document.createElement("canvas");
const vectorCanvas = document.createElement("canvas");
const pdfCtx = pdfCanvas.getContext("2d", { willReadFrequently: true });
const maskCtx = maskCanvas.getContext("2d");
const vectorCtx = vectorCanvas.getContext("2d");

const controlCount = document.querySelector("#controlCount");
const componentCount = document.querySelector("#componentCount");
const trailCount = document.querySelector("#trailCount");
const calibrationStatus = document.querySelector("#calibrationStatus");
const extractStatus = document.querySelector("#extractStatus");
const useGeoReferenceButton = document.querySelector("#useGeoReference");
const calibrateModeButton = document.querySelector("#calibrateMode");
const undoControlButton = document.querySelector("#undoControl");
const clearControlsButton = document.querySelector("#clearControls");
const extractLinesButton = document.querySelector("#extractLines");
const clearExtractionButton = document.querySelector("#clearExtraction");
const fitMapButton = document.querySelector("#fitMap");
const toggleOverlayButton = document.querySelector("#toggleOverlay");
const sampleColorButton = document.querySelector("#sampleColor");
const targetColorInput = document.querySelector("#targetColor");
const sampleSwatch = document.querySelector("#sampleSwatch");
const sampleValue = document.querySelector("#sampleValue");
const toleranceInput = document.querySelector("#tolerance");
const toleranceValue = document.querySelector("#toleranceValue");
const minPixelsInput = document.querySelector("#minPixels");
const sampleStepInput = document.querySelector("#sampleStep");
const overlayOpacityInput = document.querySelector("#overlayOpacity");
const manualXInput = document.querySelector("#manualX");
const manualYInput = document.querySelector("#manualY");
const manualScaleInput = document.querySelector("#manualScale");
const manualRotateInput = document.querySelector("#manualRotate");
const resetManualAlignButton = document.querySelector("#resetManualAlign");
const loadGeneratedTrailsButton = document.querySelector("#loadGeneratedTrails");
const routeLabelInput = document.querySelector("#routeLabel");
const trailPrefixInput = document.querySelector("#trailPrefix");
const buildJsonButton = document.querySelector("#buildJson");
const copyJsonButton = document.querySelector("#copyJson");
const downloadJsonButton = document.querySelector("#downloadJson");
const jsonOutput = document.querySelector("#jsonOutput");
const mapNotice = document.querySelector("#mapNotice");
const apiKeyInput = document.querySelector("#apiKeyInput");
const loadApiKeyButton = document.querySelector("#loadApiKey");

let map;
let overlay;
let isGoogleScriptLoading = false;
let pdfImageData = null;
let imageScale = 1;
let mode = "idle";
let pendingPdfPoint = null;
let controlPoints = [];
let homography = null;
let inverseHomography = null;
let extractedComponents = [];
let exportedTrails = [];
let customSample = null;
let previewPolylines = [];
let overlayVisible = true;

window.initExtractorMap = initExtractorMap;

loadPdfImage();
loadGoogleMaps();

useGeoReferenceButton.addEventListener("click", usePdfGeoReference);

calibrateModeButton.addEventListener("click", () => {
  mode = "control-pdf";
  pendingPdfPoint = null;
  setCalibrationStatus("Click a known point on the PDF.");
});

undoControlButton.addEventListener("click", () => {
  controlPoints.pop();
  pendingPdfPoint = null;
  recomputeCalibration();
});

clearControlsButton.addEventListener("click", () => {
  controlPoints = [];
  pendingPdfPoint = null;
  homography = null;
  inverseHomography = null;
  updateCalibrationUi();
  drawVectorOverlay();
  if (overlay) overlay.draw();
});

extractLinesButton.addEventListener("click", extractLines);
clearExtractionButton.addEventListener("click", () => {
  extractedComponents = [];
  exportedTrails = [];
  maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
  drawVectorOverlay();
  clearPreviewPolylines();
  updateExtractionUi();
});

fitMapButton.addEventListener("click", () => {
  if (!map) return;
  map.setCenter(MAP_CENTER);
  map.setZoom(13);
});

toggleOverlayButton.addEventListener("click", () => {
  overlayVisible = !overlayVisible;
  if (overlay?.div) overlay.div.style.display = overlayVisible ? "block" : "none";
});

overlayOpacityInput.addEventListener("input", () => {
  applyOverlayOpacity();
});

[manualXInput, manualYInput, manualScaleInput, manualRotateInput].forEach((input) => {
  input.addEventListener("input", () => {
    overlay?.draw();
    syncHomographyToVisibleOverlay();
  });
});

resetManualAlignButton.addEventListener("click", () => {
  manualXInput.value = "0";
  manualYInput.value = "0";
  manualScaleInput.value = "0.55";
  manualRotateInput.value = "0";
  overlay?.draw();
  syncHomographyToVisibleOverlay();
});

loadGeneratedTrailsButton.addEventListener("click", previewGeneratedTrails);

toleranceInput.addEventListener("input", () => {
  toleranceValue.textContent = toleranceInput.value;
});

sampleColorButton.addEventListener("click", () => {
  mode = "sample-color";
  extractStatus.textContent = "Click a route-colored pixel on the PDF.";
});

targetColorInput.addEventListener("change", () => {
  if (targetColorInput.value !== "custom") customSample = null;
});

buildJsonButton.addEventListener("click", buildJson);
copyJsonButton.addEventListener("click", async () => {
  if (!jsonOutput.value.trim()) buildJson();
  await navigator.clipboard.writeText(jsonOutput.value);
});
downloadJsonButton.addEventListener("click", () => {
  if (!jsonOutput.value.trim()) buildJson();
  const blob = new Blob([jsonOutput.value], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "lexington-extracted-trails.json";
  link.click();
  URL.revokeObjectURL(url);
});

loadApiKeyButton.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  if (!key) return;
  window.localStorage.setItem("google-maps-api-key", key);
  window.GOOGLE_MAPS_API_KEY = key;
  mapNotice.classList.remove("is-visible");
  loadGoogleMaps();
});

apiKeyInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") loadApiKeyButton.click();
});

googleMapElement.addEventListener("click", (event) => {
  const point = eventToPdfPoint(event);
  if (!point) return;

  if (mode === "control-pdf") {
    pendingPdfPoint = point;
    mode = "control-map";
    setCalibrationStatus("Now click the matching point on Google Maps.");
    drawVectorOverlay();
    return;
  }

  if (mode === "sample-color") {
    customSample = samplePixel(point);
    targetColorInput.value = "custom";
    sampleSwatch.style.background = rgbCss(customSample);
    sampleValue.textContent = `${customSample.r}, ${customSample.g}, ${customSample.b}`;
    mode = "idle";
    extractStatus.textContent = "Custom color sampled. Click Extract.";
  }
});

function loadPdfImage() {
  const image = new Image();
  image.onload = () => {
    const maxCanvasWidth = 2200;
    imageScale = Math.min(1, maxCanvasWidth / image.naturalWidth);
    const width = Math.round(image.naturalWidth * imageScale);
    const height = Math.round(image.naturalHeight * imageScale);

    [pdfCanvas, maskCanvas, vectorCanvas].forEach((canvas) => {
      canvas.width = width;
      canvas.height = height;
    });

    pdfCtx.drawImage(image, 0, 0, width, height);
    pdfImageData = pdfCtx.getImageData(0, 0, width, height);
    applyOverlayOpacity();
    if (map && overlay && !homography) {
      usePdfGeoReference();
    } else {
      setCalibrationStatus("PDF loaded. Waiting for Google Maps.");
    }
  };
  image.src = ACROSS_IMAGE_URL;
}

function loadGoogleMaps() {
  if (map || isGoogleScriptLoading) return;
  const apiKey = window.GOOGLE_MAPS_API_KEY || window.localStorage.getItem("google-maps-api-key") || "";
  if (!apiKey) {
    mapNotice.classList.add("is-visible");
    return;
  }

  const script = document.createElement("script");
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=initExtractorMap&v=weekly`;
  script.async = true;
  script.defer = true;
  script.onerror = () => {
    isGoogleScriptLoading = false;
    mapNotice.classList.add("is-visible");
    mapNotice.querySelector("h2").textContent = "Google Maps failed to load";
  };
  isGoogleScriptLoading = true;
  document.head.append(script);
}

function initExtractorMap() {
  isGoogleScriptLoading = false;
  mapNotice.classList.remove("is-visible");
  map = new google.maps.Map(document.querySelector("#googleMap"), {
    center: MAP_CENTER,
    zoom: 13,
    isFractionalZoomEnabled: true,
    gestureHandling: "greedy",
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    clickableIcons: false,
    styles: [
      { featureType: "poi", stylers: [{ visibility: "off" }] },
      { featureType: "transit", stylers: [{ visibility: "off" }] },
    ],
  });
  map.addListener("click", (event) => {
    if (mode === "control-map" && pendingPdfPoint) {
      controlPoints.push({
        pdf: pendingPdfPoint,
        latLng: { lat: event.latLng.lat(), lng: event.latLng.lng() },
      });
      pendingPdfPoint = null;
      mode = "control-pdf";
      recomputeCalibration();
    } else if (mode === "control-pdf") {
      setCalibrationStatus("Click on the visible PDF overlay, not the base map.");
    }
  });
  overlay = createPdfGroundOverlay(map);
  if (pdfImageData && !homography) usePdfGeoReference();
}

function usePdfGeoReference() {
  if (!pdfCanvas.width || !pdfCanvas.height) {
    setCalibrationStatus("PDF image is still loading.");
    return;
  }
  const src = [
    pageToCanvasPoint(PDF_PAGE.bbox.left, PDF_PAGE.bbox.top),
    pageToCanvasPoint(PDF_PAGE.bbox.left, PDF_PAGE.bbox.bottom),
    pageToCanvasPoint(PDF_PAGE.bbox.right, PDF_PAGE.bbox.bottom),
    pageToCanvasPoint(PDF_PAGE.bbox.right, PDF_PAGE.bbox.top),
  ];
  const dst = PDF_PAGE.gpts.map(projectLatLng);
  homography = solveHomography(src, dst);
  inverseHomography = homography ? invert3x3(homography) : null;
  controlPoints = [];
  pendingPdfPoint = null;
  mode = "idle";
  updateCalibrationUi();
  setCalibrationStatus("Using the PDF's embedded georeference. Use the alignment controls only for visual checking.");
  drawVectorOverlay();
  overlay?.draw();
}

function pageToCanvasPoint(x, y) {
  return {
    x: (x / PDF_PAGE.width) * pdfCanvas.width,
    y: ((PDF_PAGE.height - y) / PDF_PAGE.height) * pdfCanvas.height,
  };
}

function applyOverlayOpacity() {
  const opacity = String(Number(overlayOpacityInput.value) / 100);
  if (overlay?.img) overlay.img.style.opacity = opacity;
}

function eventToPdfPoint(event) {
  syncHomographyToVisibleOverlay();
  const point = screenToPdfPoint({ x: event.clientX, y: event.clientY });
  if (!point) return null;
  const { x, y } = point;
  return {
    x,
    y,
  };
}

function overlayGeometry() {
  if (!overlay?.div || !pdfCanvas.width || !pdfCanvas.height) return null;
  const stageRect = mapStage.getBoundingClientRect();
  const baseWidth = Math.min(pdfCanvas.width, Math.max(320, stageRect.width * 0.92));
  const baseHeight = baseWidth * (pdfCanvas.height / pdfCanvas.width);
  const left = (stageRect.width - baseWidth) / 2;
  const top = (stageRect.height - baseHeight) / 2;
  const center = { x: left + baseWidth / 2, y: top + baseHeight / 2 };
  const manualX = Number(manualXInput.value) || 0;
  const manualY = Number(manualYInput.value) || 0;
  const manualScale = Number(manualScaleInput.value) || 1;
  const angle = ((Number(manualRotateInput.value) || 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const stageToViewport = (point) => ({
    x: point.x + stageRect.left,
    y: point.y + stageRect.top,
  });
  const transform = (x, y) => {
    const dx = (x - center.x) * manualScale;
    const dy = (y - center.y) * manualScale;
    return stageToViewport({
      x: center.x + dx * cos - dy * sin + manualX,
      y: center.y + dx * sin + dy * cos + manualY,
    });
  };
  return {
    pdf: [
      { x: 0, y: 0 },
      { x: 0, y: pdfCanvas.height },
      { x: pdfCanvas.width, y: pdfCanvas.height },
      { x: pdfCanvas.width, y: 0 },
    ],
    viewport: [
      transform(left, top),
      transform(left, top + baseHeight),
      transform(left + baseWidth, top + baseHeight),
      transform(left + baseWidth, top),
    ],
    center: transform(center.x, center.y),
  };
}

function screenToPdfPoint(viewportPoint) {
  const geometry = overlayGeometry();
  if (!geometry || !inverseHomography) return null;
  const mapRect = googleMapElement.getBoundingClientRect();
  const world = screenPixelToWorld({
    x: viewportPoint.x - mapRect.left,
    y: viewportPoint.y - mapRect.top,
  });
  if (!world) return null;
  const pdfPoint = applyHomography(inverseHomography, world);
  if (!pdfPoint || pdfPoint.x < 0 || pdfPoint.y < 0 || pdfPoint.x >= pdfCanvas.width || pdfPoint.y >= pdfCanvas.height) {
    return null;
  }
  return pdfPoint;
}

function screenPixelToWorld(pixel) {
  if (!map) return null;
  const center = projectLatLng({ lat: map.getCenter().lat(), lng: map.getCenter().lng() });
  const rect = googleMapElement.getBoundingClientRect();
  const scale = 2 ** map.getZoom();
  return {
    x: center.x + (pixel.x - rect.width / 2) / scale,
    y: center.y + (pixel.y - rect.height / 2) / scale,
  };
}

function syncHomographyToVisibleOverlay() {
  const geometry = overlayGeometry();
  if (!geometry || !map) return false;
  const mapRect = googleMapElement.getBoundingClientRect();
  const worldCorners = geometry.viewport.map((point) =>
    screenPixelToWorld({
      x: point.x - mapRect.left,
      y: point.y - mapRect.top,
    }),
  );
  if (worldCorners.some((point) => !point)) return false;
  homography = solveHomography(geometry.pdf, worldCorners);
  inverseHomography = homography ? invert3x3(homography) : null;
  if (!homography) return false;
  setCalibrationStatus("Using current visible PDF overlay alignment for extraction/export.");
  return true;
}

function samplePixel(point) {
  const x = Math.max(0, Math.min(pdfCanvas.width - 1, Math.round(point.x)));
  const y = Math.max(0, Math.min(pdfCanvas.height - 1, Math.round(point.y)));
  const index = (y * pdfCanvas.width + x) * 4;
  return {
    r: pdfImageData.data[index],
    g: pdfImageData.data[index + 1],
    b: pdfImageData.data[index + 2],
  };
}

function recomputeCalibration() {
  if (controlPoints.length >= 4) {
    const src = controlPoints.map((point) => point.pdf);
    const dst = controlPoints.map((point) => projectLatLng(point.latLng));
    homography = solveHomography(src, dst);
    inverseHomography = homography ? invert3x3(homography) : null;
  } else {
    homography = null;
    inverseHomography = null;
  }
  updateCalibrationUi();
  drawVectorOverlay();
  if (overlay) overlay.draw();
}

function updateCalibrationUi() {
  controlCount.textContent = `${controlPoints.length} point${controlPoints.length === 1 ? "" : "s"}`;
  if (homography && controlPoints.length === 0) {
    setCalibrationStatus("Using embedded PDF georeference.");
  } else if (controlPoints.length < 4) {
    setCalibrationStatus(`${Math.max(0, 4 - controlPoints.length)} more control point${4 - controlPoints.length === 1 ? "" : "s"} needed.`);
  } else if (homography) {
    setCalibrationStatus(`Calibrated with ${controlPoints.length} points. PDF overlay and extraction can now project to Google Maps.`);
  } else {
    setCalibrationStatus("Calibration failed. Use non-collinear points spread across the map.");
  }
}

function setCalibrationStatus(message) {
  calibrationStatus.textContent = message;
}

function extractLines() {
  if (!pdfImageData) return;
  syncHomographyToVisibleOverlay();
  if (!homography) {
    extractStatus.textContent = "Align the visible PDF overlay over Google Maps before extracting.";
    return;
  }

  const target = selectedTargetColor();
  if (!target) {
    extractStatus.textContent = "Sample a custom color or choose a built-in target.";
    return;
  }

  const tolerance = Number(toleranceInput.value);
  const minPixels = Number(minPixelsInput.value) || 180;
  const width = pdfCanvas.width;
  const height = pdfCanvas.height;
  const data = pdfImageData.data;
  const mask = new Uint8Array(width * height);
  const preview = maskCtx.createImageData(width, height);

  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4;
    const colorDistance = Math.hypot(
      data[offset] - target.r,
      data[offset + 1] - target.g,
      data[offset + 2] - target.b,
    );
    const isInk = colorDistance <= tolerance && data[offset + 3] > 128;
    if (!isInk) continue;
    mask[index] = 1;
    preview.data[offset] = target.r;
    preview.data[offset + 1] = target.g;
    preview.data[offset + 2] = target.b;
    preview.data[offset + 3] = 190;
  }

  maskCtx.putImageData(preview, 0, 0);
  extractedComponents = connectedComponents(mask, width, height)
    .filter((component) => component.length >= minPixels)
    .map((component) => componentToPolyline(component, width))
    .filter((component) => component.points.length >= 2)
    .sort((a, b) => b.pixelCount - a.pixelCount);

  updateExtractionUi();
  drawVectorOverlay();
  previewOnMap();
}

function selectedTargetColor() {
  const targets = {
    across: { r: 17, g: 157, b: 217, hex: "#119dd9", label: "ACROSS Routes" },
    battle: { r: 191, g: 23, b: 28, hex: "#bf171c", label: "Battle Road Trail" },
    western: { r: 104, g: 156, b: 0, hex: "#689c00", label: "Western Greenway" },
    minuteman: { r: 35, g: 68, b: 216, hex: "#2344d8", label: "Minuteman Bikeway" },
    metropolitan: { r: 255, g: 150, b: 150, hex: "#ff9696", label: "Metropolitan Bike Path" },
    yellow: { r: 226, g: 201, b: 0, hex: "#e2c900", label: "Yellow Marked Trail" },
    redMarked: { r: 227, g: 49, b: 45, hex: "#e3312d", label: "Red Marked Trail" },
    otherTrail: { r: 0, g: 177, b: 0, hex: "#00b100", label: "Other Trail" },
    street: { r: 178, g: 178, b: 178, hex: "#b2b2b2", label: "Street" },
  };
  if (targetColorInput.value === "custom") return customSample;
  return targets[targetColorInput.value] || targets.across;
}

function selectedTargetMeta() {
  const target = selectedTargetColor();
  return {
    color: target?.hex || rgbCss(target || { r: 21, g: 155, b: 211 }),
    label: target?.label || routeLabelInput.value.trim(),
  };
}

function connectedComponents(mask, width, height) {
  const visited = new Uint8Array(mask.length);
  const components = [];
  const queue = [];
  const neighbors = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;
    const component = [];
    visited[start] = 1;
    queue.length = 0;
    queue.push(start);
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const index = queue[cursor];
      component.push(index);
      const x = index % width;
      const y = Math.floor(index / width);
      for (const [dx, dy] of neighbors) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const next = ny * width + nx;
        if (!mask[next] || visited[next]) continue;
        visited[next] = 1;
        queue.push(next);
      }
    }
    components.push(component);
  }
  return components;
}

function componentToPolyline(component, width) {
  const pixels = component.map((index) => ({
    x: index % width,
    y: Math.floor(index / width),
  }));
  const endpoints = farthestPairApprox(pixels);
  const sorted = sortPixelsByAxis(pixels, endpoints.a, endpoints.b);
  const points = simplifyExtractedLine(sorted, Number(sampleStepInput.value));
  return { points, pixelCount: component.length };
}

function farthestPairApprox(points) {
  const seed = points[0];
  const a = farthestFrom(seed, points);
  const b = farthestFrom(a, points);
  return { a, b };
}

function farthestFrom(origin, points) {
  return points.reduce((best, point) => {
    const distance = squaredDistance(origin, point);
    return distance > best.distance ? { point, distance } : best;
  }, { point: origin, distance: -1 }).point;
}

function squaredDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function sortPixelsByAxis(points, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lengthSquared = Math.max(1, vx * vx + vy * vy);
  return [...points].sort((p1, p2) => {
    const t1 = ((p1.x - a.x) * vx + (p1.y - a.y) * vy) / lengthSquared;
    const t2 = ((p2.x - a.x) * vx + (p2.y - a.y) * vy) / lengthSquared;
    return t1 - t2;
  });
}

function simplifyExtractedLine(points, maxBendPoints) {
  if (points.length <= 2) return points;
  const maxInterior = Math.max(0, Math.min(12, Number.isFinite(maxBendPoints) ? maxBendPoints : 3));
  const start = points[0];
  const end = points[points.length - 1];
  const scores = new Map();

  rdpIndexes(points, 3).forEach((index) => {
    if (index === 0 || index === points.length - 1) return;
    scores.set(index, Math.max(scores.get(index) || 0, perpendicularDistance(points[index], start, end)));
  });

  for (let index = 1; index < points.length - 1; index += 1) {
    const angle = turnAngle(points[index - 1], points[index], points[index + 1]);
    const bendScore = Math.max(0, 180 - angle);
    if (bendScore >= 28) {
      scores.set(index, Math.max(scores.get(index) || 0, bendScore));
    }
  }

  const selected = [];
  const minSpacing = 8;
  [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([index]) => {
      if (selected.length >= maxInterior) return;
      if (selected.every((selectedIndex) => squaredDistance(points[selectedIndex], points[index]) >= minSpacing * minSpacing)) {
        selected.push(index);
      }
    });
  selected.sort((a, b) => a - b);

  return dedupePolylinePoints([start, ...selected.map((index) => points[index]), end], 2);
}

function rdpIndexes(points, tolerance) {
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    if (end <= start + 1) continue;
    let farthestIndex = -1;
    let farthestDistance = -1;
    for (let index = start + 1; index < end; index += 1) {
      const candidateDistance = perpendicularDistance(points[index], points[start], points[end]);
      if (candidateDistance > farthestDistance) {
        farthestDistance = candidateDistance;
        farthestIndex = index;
      }
    }
    if (farthestIndex !== -1 && farthestDistance > tolerance) {
      keep.add(farthestIndex);
      stack.push([start, farthestIndex], [farthestIndex, end]);
    }
  }
  return keep;
}

function perpendicularDistance(point, start, end) {
  if (start.x === end.x && start.y === end.y) return Math.sqrt(squaredDistance(point, start));
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return Math.abs(dy * point.x - dx * point.y + end.x * start.y - end.y * start.x) / Math.hypot(dx, dy);
}

function turnAngle(previous, current, next) {
  const ax = previous.x - current.x;
  const ay = previous.y - current.y;
  const bx = next.x - current.x;
  const by = next.y - current.y;
  const lengthA = Math.hypot(ax, ay);
  const lengthB = Math.hypot(bx, by);
  if (!lengthA || !lengthB) return 180;
  const cosine = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (lengthA * lengthB)));
  return (Math.acos(cosine) * 180) / Math.PI;
}

function dedupePolylinePoints(points, tolerance) {
  const result = [];
  points.forEach((point) => {
    if (!result.length || squaredDistance(point, result[result.length - 1]) > tolerance * tolerance) {
      result.push(point);
    }
  });
  return result;
}

function updateExtractionUi() {
  componentCount.textContent = `${extractedComponents.length} component${extractedComponents.length === 1 ? "" : "s"}`;
  trailCount.textContent = `${exportedTrails.length || extractedComponents.length} trails`;
  extractStatus.textContent = extractedComponents.length
    ? `Extracted ${extractedComponents.length} candidate line component${extractedComponents.length === 1 ? "" : "s"}.`
    : "No matching route components found. Adjust target color or tolerance.";
}

function drawVectorOverlay() {
  vectorCtx.clearRect(0, 0, vectorCanvas.width, vectorCanvas.height);
  vectorCtx.lineWidth = 2;

  controlPoints.forEach((point, index) => {
    drawCross(vectorCtx, point.pdf.x, point.pdf.y, "#111827", String(index + 1));
  });
  if (pendingPdfPoint) drawCross(vectorCtx, pendingPdfPoint.x, pendingPdfPoint.y, "#f59e0b", "?");

  vectorCtx.strokeStyle = "#111827";
  extractedComponents.forEach((component) => {
    vectorCtx.beginPath();
    component.points.forEach((point, index) => {
      if (index === 0) vectorCtx.moveTo(point.x, point.y);
      else vectorCtx.lineTo(point.x, point.y);
    });
    vectorCtx.stroke();
  });
}

function drawCross(ctx, x, y, color, label) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 10, y);
  ctx.lineTo(x + 10, y);
  ctx.moveTo(x, y - 10);
  ctx.lineTo(x, y + 10);
  ctx.stroke();
  ctx.font = "bold 16px system-ui";
  ctx.fillText(label, x + 12, y - 8);
  ctx.restore();
}

function previewOnMap() {
  clearPreviewPolylines();
  if (!map || !homography) return;
  extractedComponents.forEach((component) => {
    const path = component.points.map(pixelToLatLng).filter(Boolean);
    if (path.length < 2) return;
    previewPolylines.push(new google.maps.Polyline({
      map,
      path,
      geodesic: false,
      strokeColor: selectedTargetMeta().color,
      strokeOpacity: 0.85,
      strokeWeight: 4,
    }));
  });
}

async function previewGeneratedTrails() {
  if (!map) {
    extractStatus.textContent = "Google Maps has not loaded yet.";
    return;
  }
  clearPreviewPolylines();
  try {
    const response = await fetch(GENERATED_TRAILS_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const trails = Array.isArray(payload.trails) ? payload.trails : [];
    trails.forEach((trail) => {
      const path = (trail.routePath?.length ? trail.routePath : trail.points || []).filter(
        (point) => Number.isFinite(point.lat) && Number.isFinite(point.lng),
      );
      if (path.length < 2) return;
      previewPolylines.push(new google.maps.Polyline({
        map,
        path,
        geodesic: false,
        strokeColor: trail.color || "#159bd3",
        strokeOpacity: 0.8,
        strokeWeight: 4,
      }));
    });
    exportedTrails = trails;
    jsonOutput.value = JSON.stringify({ trails, attractions: [] }, null, 2);
    trailCount.textContent = `${trails.length} trails`;
    extractStatus.textContent = `Previewing ${trails.length} generated PDF vector trails on Google Maps.`;
  } catch (error) {
    extractStatus.textContent = `Could not load generated trail JSON: ${error.message}`;
  }
}

function clearPreviewPolylines() {
  previewPolylines.forEach((polyline) => polyline.setMap(null));
  previewPolylines = [];
}

function buildJson() {
  syncHomographyToVisibleOverlay();
  if (!homography) {
    jsonOutput.value = "";
    extractStatus.textContent = "Align the visible PDF overlay over Google Maps before building JSON.";
    return;
  }
  if (!extractedComponents.length) extractLines();
  const targetMeta = selectedTargetMeta();
  const routeLabel = routeLabelInput.value.trim() || targetMeta.label;
  const prefix = trailPrefixInput.value.trim() || targetMeta.label || "Extracted route";
  const color = targetMeta.color;

  exportedTrails = extractedComponents.map((component, index) => {
    const points = component.points.map(pixelToLatLng).filter(Boolean);
    return {
      id: `extracted-${Date.now()}-${index + 1}`,
      name: `${prefix} ${index + 1}`,
      routeLabel,
      miles: 0,
      color,
      notes: `Extracted from ACROSS map image. Source pixels: ${component.pixelCount}. Review before publishing.`,
      points,
      routePath: [],
      createdAt: new Date().toISOString(),
    };
  }).filter((trail) => trail.points.length >= 2);

  jsonOutput.value = JSON.stringify({ trails: exportedTrails, attractions: [] }, null, 2);
  trailCount.textContent = `${exportedTrails.length} trails`;
}

function pixelToLatLng(point) {
  const projected = applyHomography(homography, point);
  if (!projected || !Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return null;
  return unprojectPoint(projected);
}

function projectLatLng(latLng) {
  const siny = Math.sin((latLng.lat * Math.PI) / 180);
  const boundedSiny = Math.min(Math.max(siny, -0.9999), 0.9999);
  return {
    x: 256 * (0.5 + latLng.lng / 360),
    y: 256 * (0.5 - Math.log((1 + boundedSiny) / (1 - boundedSiny)) / (4 * Math.PI)),
  };
}

function unprojectPoint(point) {
  const lng = (point.x / 256 - 0.5) * 360;
  const n = Math.PI - (2 * Math.PI * point.y) / 256;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

function solveHomography(src, dst) {
  const rows = [];
  const values = [];
  for (let i = 0; i < src.length; i += 1) {
    const { x, y } = src[i];
    const u = dst[i].x;
    const v = dst[i].y;
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    rows.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }

  const normal = Array.from({ length: 8 }, () => Array(8).fill(0));
  const rhs = Array(8).fill(0);
  rows.forEach((row, rowIndex) => {
    for (let i = 0; i < 8; i += 1) {
      rhs[i] += row[i] * values[rowIndex];
      for (let j = 0; j < 8; j += 1) normal[i][j] += row[i] * row[j];
    }
  });

  const solution = gaussianSolve(normal, rhs);
  if (!solution) return null;
  return [
    [solution[0], solution[1], solution[2]],
    [solution[3], solution[4], solution[5]],
    [solution[6], solution[7], 1],
  ];
}

function gaussianSolve(matrix, vector) {
  const n = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(augmented[row][col]) > Math.abs(augmented[pivot][col])) pivot = row;
    }
    if (Math.abs(augmented[pivot][col]) < 1e-12) return null;
    [augmented[col], augmented[pivot]] = [augmented[pivot], augmented[col]];
    const pivotValue = augmented[col][col];
    for (let c = col; c <= n; c += 1) augmented[col][c] /= pivotValue;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = augmented[row][col];
      for (let c = col; c <= n; c += 1) augmented[row][c] -= factor * augmented[col][c];
    }
  }
  return augmented.map((row) => row[n]);
}

function applyHomography(matrix, point) {
  if (!matrix) return null;
  const denominator = matrix[2][0] * point.x + matrix[2][1] * point.y + matrix[2][2];
  if (Math.abs(denominator) < 1e-12) return null;
  return {
    x: (matrix[0][0] * point.x + matrix[0][1] * point.y + matrix[0][2]) / denominator,
    y: (matrix[1][0] * point.x + matrix[1][1] * point.y + matrix[1][2]) / denominator,
  };
}

function invert3x3(matrix) {
  const m = matrix;
  const a = m[0][0], b = m[0][1], c = m[0][2];
  const d = m[1][0], e = m[1][1], f = m[1][2];
  const g = m[2][0], h = m[2][1], i = m[2][2];
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(determinant) < 1e-12) return null;
  return [
    [(e * i - f * h) / determinant, (c * h - b * i) / determinant, (b * f - c * e) / determinant],
    [(f * g - d * i) / determinant, (a * i - c * g) / determinant, (c * d - a * f) / determinant],
    [(d * h - e * g) / determinant, (b * g - a * h) / determinant, (a * e - b * d) / determinant],
  ];
}

function rgbCss(color) {
  return `rgb(${color.r} ${color.g} ${color.b})`;
}

function createPdfGroundOverlay(attachedMap) {
  const overlayObject = {
    div: document.createElement("div"),
    img: document.createElement("img"),
    draw() {
      if (!this.div || !pdfCanvas.width) return;
      this.div.style.display = overlayVisible ? "block" : "none";
      const stageRect = mapStage.getBoundingClientRect();
      const baseWidth = Math.min(pdfCanvas.width, Math.max(320, stageRect.width * 0.92));
      const baseHeight = baseWidth * (pdfCanvas.height / pdfCanvas.width);
      const manualX = Number(manualXInput.value) || 0;
      const manualY = Number(manualYInput.value) || 0;
      const manualScale = Number(manualScaleInput.value) || 1;
      const manualRotate = Number(manualRotateInput.value) || 0;
      this.div.style.left = `${(stageRect.width - baseWidth) / 2}px`;
      this.div.style.top = `${(stageRect.height - baseHeight) / 2}px`;
      this.div.style.width = `${baseWidth}px`;
      this.div.style.height = `${baseHeight}px`;
      this.div.style.transform = [
        `translate(${manualX}px, ${manualY}px)`,
        `rotate(${manualRotate}deg)`,
        `scale(${manualScale})`,
      ].join(" ");
    },
    onRemove() {
      this.div.remove();
    },
  };

  overlayObject.div.className = "pdf-ground-overlay";
  overlayObject.img.src = ACROSS_IMAGE_URL;
  overlayObject.img.alt = "";
  overlayObject.img.draggable = false;
  overlayObject.div.append(overlayObject.img);
  mapStage.append(overlayObject.div);
  applyOverlayOpacity();
  overlayObject.draw();
  attachedMap.addListener("idle", () => overlayObject.draw());
  window.addEventListener("resize", () => overlayObject.draw());
  return overlayObject;
}
