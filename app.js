const trailList = document.querySelector("#trailList");
const routeCount = document.querySelector("#routeCount");
const draftCount = document.querySelector("#draftCount");
const detailTitle = document.querySelector("#detailTitle");
const detailMiles = document.querySelector("#detailMiles");
const detailBody = document.querySelector("#detailBody");
const searchInput = document.querySelector("#searchInput");
const trailName = document.querySelector("#trailName");
const trailMiles = document.querySelector("#trailMiles");
const trailColor = document.querySelector("#trailColor");
const trailNotes = document.querySelector("#trailNotes");
const saveTrailButton = document.querySelector("#saveTrail");
const clearDraftButton = document.querySelector("#clearDraft");
const exportJsonButton = document.querySelector("#exportJson");
const clearAllButton = document.querySelector("#clearAll");
const importJson = document.querySelector("#importJson");
const importTrailsButton = document.querySelector("#importTrails");
const deleteSelectedButton = document.querySelector("#deleteSelected");
const resetMapButton = document.querySelector("#resetMap");
const zoomInButton = document.querySelector("#zoomIn");
const zoomOutButton = document.querySelector("#zoomOut");
const mapNotice = document.querySelector("#mapNotice");
const apiKeyInput = document.querySelector("#apiKeyInput");
const loadApiKeyButton = document.querySelector("#loadApiKey");
const routingStatus = document.querySelector("#routingStatus");

let map;
let directionsService;
let trails = loadTrails();
let draftPoints = [];
let draftRoutePath = [];
let draftPolyline = null;
let draftMarkers = [];
let trailOverlays = new Map();
let selectedTrailId = null;
let query = "";
let isGoogleScriptLoading = false;

const mapStyles = [
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "administrative.neighborhood", stylers: [{ visibility: "off" }] },
];

window.initTrailSandboxMap = initTrailSandboxMap;

function loadTrails() {
  try {
    const saved = window.localStorage.getItem(SANDBOX_MAP.storageKey);
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeTrail) : [];
  } catch {
    return [];
  }
}

function persistTrails() {
  window.localStorage.setItem(SANDBOX_MAP.storageKey, JSON.stringify(trails));
}

function loadGoogleMaps() {
  if (map || isGoogleScriptLoading) return;

  const apiKey = window.GOOGLE_MAPS_API_KEY || window.localStorage.getItem("google-maps-api-key") || "";
  if (!apiKey) {
    mapNotice.classList.add("is-visible");
    return;
  }

  const script = document.createElement("script");
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
    apiKey,
  )}&callback=initTrailSandboxMap&v=weekly`;
  script.async = true;
  script.defer = true;
  isGoogleScriptLoading = true;
  script.onerror = () => {
    isGoogleScriptLoading = false;
    mapNotice.classList.add("is-visible");
    mapNotice.querySelector("h2").textContent = "Google Maps failed to load";
    mapNotice.querySelector("p").textContent = "Check the API key, referrer restrictions, and Maps JavaScript API status.";
  };
  document.head.append(script);
}

function loadApiKeyFromInput() {
  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) return;
  window.localStorage.setItem("google-maps-api-key", apiKey);
  window.GOOGLE_MAPS_API_KEY = apiKey;
  mapNotice.classList.remove("is-visible");
  loadGoogleMaps();
}

function initTrailSandboxMap() {
  isGoogleScriptLoading = false;
  mapNotice.classList.remove("is-visible");
  map = new google.maps.Map(document.querySelector("#googleMap"), {
    center: SANDBOX_MAP.center,
    zoom: SANDBOX_MAP.defaultZoom,
    mapTypeControl: false,
    fullscreenControl: false,
    streetViewControl: false,
    clickableIcons: false,
    styles: mapStyles,
  });
  directionsService = new google.maps.DirectionsService();

  map.addListener("click", (event) => {
    draftPoints.push(latLngToPoint(event.latLng));
    updateDraftRoute();
  });

  renderMapTrails();
  renderDraft();
  rerouteSavedTrails();
}

function latLngToPoint(latLng) {
  return {
    lat: Number(latLng.lat().toFixed(6)),
    lng: Number(latLng.lng().toFixed(6)),
  };
}

function pointToLatLng(point) {
  return { lat: Number(point.lat), lng: Number(point.lng) };
}

function latLngLikeToPoint(latLng) {
  const lat = typeof latLng.lat === "function" ? latLng.lat() : latLng.lat;
  const lng = typeof latLng.lng === "function" ? latLng.lng() : latLng.lng;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function normalizeTrail(trail) {
  const points = Array.isArray(trail.points) ? trail.points : [];
  const candidateRoutePath = Array.isArray(trail.routePath) ? trail.routePath : [];
  const routePath = candidateRoutePath.length > points.length ? candidateRoutePath : [];
  return {
    ...trail,
    routePath,
  };
}

function formatMiles(value) {
  const miles = Number(value);
  if (!Number.isFinite(miles) || miles <= 0) return "";
  return `${miles.toFixed(miles % 1 ? 1 : 0)} mi`;
}

function trailMatches(trail) {
  const text = [trail.name, trail.notes, formatMiles(trail.miles)].join(" ").toLowerCase();
  return !query || text.includes(query);
}

function visibleTrails() {
  return trails.filter(trailMatches);
}

function setDetails(trail, shouldFit = true) {
  selectedTrailId = trail.id;
  detailTitle.textContent = trail.name;
  detailMiles.textContent = formatMiles(trail.miles);
  detailBody.textContent = trail.notes || "No notes added.";
  deleteSelectedButton.disabled = false;
  updateSelection();

  if (shouldFit && map && trail.points.length > 1) {
    const bounds = new google.maps.LatLngBounds();
    (trail.routePath || trail.points).forEach((point) => bounds.extend(pointToLatLng(point)));
    map.fitBounds(bounds, 64);
  }
}

function clearDetails() {
  selectedTrailId = null;
  detailTitle.textContent = "No trail selected";
  detailMiles.textContent = "";
  detailBody.textContent = "Create or select a trail to see its details.";
  deleteSelectedButton.disabled = true;
}

function clearGoogleOverlay(overlay) {
  if (overlay?.setMap) overlay.setMap(null);
}

function setRoutingStatus(message, tone = "muted") {
  routingStatus.textContent = message;
  routingStatus.dataset.tone = tone;
}

function renderMapTrails() {
  trailOverlays.forEach((overlaySet) => {
    clearGoogleOverlay(overlaySet.polyline);
  });
  trailOverlays.clear();

  if (!map) return;

  visibleTrails().forEach((trail) => {
    if (!trail.routePath?.length) return;

    const polyline = new google.maps.Polyline({
      path: trail.routePath.map(pointToLatLng),
      geodesic: false,
      strokeColor: trail.color,
      strokeOpacity: 0.95,
      strokeWeight: selectedTrailId === trail.id ? 8 : 5,
      map,
      clickable: true,
    });
    polyline.addListener("click", () => setDetails(trail));
    trailOverlays.set(trail.id, { polyline });
  });
}

function requestWalkingSegment(start, end) {
  if (!directionsService) return Promise.resolve({ path: [start, end], routed: false, status: "NO_SERVICE" });

  return new Promise((resolve) => {
    directionsService.route(
      {
        origin: pointToLatLng(start),
        destination: pointToLatLng(end),
        travelMode: google.maps.TravelMode.WALKING,
        provideRouteAlternatives: false,
      },
      (result, status) => {
        const route = result?.routes?.[0];
        if (status !== "OK" || !route) {
          resolve({ path: [start, end], routed: false, status });
          return;
        }
        const stepPath = route.legs
          .flatMap((leg) => leg.steps || [])
          .flatMap((step) => step.path || []);
        const path = stepPath.length ? stepPath : route.overview_path || [];
        if (!path.length) {
          resolve({ path: [start, end], routed: false, status: "NO_PATH" });
          return;
        }
        resolve({ path: path.map(latLngLikeToPoint), routed: true, status });
      },
    );
  });
}

async function updateDraftRoute() {
  const result = await buildWalkingRoute(draftPoints);
  draftRoutePath = result.path;
  if (draftPoints.length < 2) {
    setRoutingStatus("");
  } else if (result.failedSegments) {
    const statusText = [...new Set(result.statuses)].join(", ");
    setRoutingStatus(`Google walking routing failed: ${statusText}. The app is not drawing a straight fallback.`, "warning");
  } else {
    setRoutingStatus("Draft is following Google walking directions.", "ok");
  }
  renderDraft();
}

async function buildWalkingRoute(points) {
  if (points.length < 2) {
    return { path: points, failedSegments: 0, statuses: [] };
  }

  const routedSegments = [];
  let failedSegments = 0;
  const statuses = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const segment = await requestWalkingSegment(points[index], points[index + 1]);
    statuses.push(segment.status);
    if (!segment.routed) {
      failedSegments += 1;
      continue;
    }
    routedSegments.push(...(routedSegments.length ? segment.path.slice(1) : segment.path));
  }
  return { path: routedSegments, failedSegments, statuses };
}

async function rerouteSavedTrails() {
  if (!trails.length || !directionsService) return;

  let changed = false;
  for (const trail of trails) {
    if (!trail.points || trail.points.length < 2) continue;
    const result = await buildWalkingRoute(trail.points);
    trail.routePath = !result.failedSegments && result.path.length > 1 ? result.path : [];
    changed = true;
  }

  if (changed) {
    persistTrails();
    render();
  }
}

function renderDraft() {
  draftCount.textContent = `${draftPoints.length} point${draftPoints.length === 1 ? "" : "s"}`;
  clearGoogleOverlay(draftPolyline);
  draftMarkers.forEach(clearGoogleOverlay);
  draftMarkers = [];

  if (!map) return;

  const displayedDraftPath = draftRoutePath.length > 1 ? draftRoutePath : [];

  if (displayedDraftPath.length > 1) {
    draftPolyline = new google.maps.Polyline({
      path: displayedDraftPath.map(pointToLatLng),
      geodesic: false,
      strokeColor: "#111827",
      strokeOpacity: 0.9,
      strokeWeight: 4,
      map,
    });
  }

  draftPoints.forEach((point, index) => {
    const marker = new google.maps.Marker({
      position: pointToLatLng(point),
      map,
      label: String(index + 1),
      draggable: true,
      title: "Draft trail point",
    });
    marker.addListener("dragend", (event) => {
      draftPoints[index] = latLngToPoint(event.latLng);
      updateDraftRoute();
    });
    marker.addListener("dblclick", () => {
      draftPoints.splice(index, 1);
      updateDraftRoute();
    });
    draftMarkers.push(marker);
  });
}

function renderTrailList() {
  const shown = visibleTrails();
  trailList.innerHTML = "";
  routeCount.textContent = `${trails.length} saved`;

  if (selectedTrailId) {
    const selected = trails.find((trail) => trail.id === selectedTrailId);
    if (!selected || !trailMatches(selected)) clearDetails();
  }

  if (!shown.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = trails.length ? "No saved trails match that search." : "No trails yet. Click the map to start one.";
    trailList.append(empty);
    return;
  }

  shown.forEach((trail) => {
    const card = document.createElement("button");
    card.className = "trail-card";
    card.type = "button";
    card.dataset.trailId = trail.id;
    card.style.setProperty("--trail-color", trail.color);

    const main = document.createElement("span");
    const title = document.createElement("h3");
    const summary = document.createElement("p");
    const meta = document.createElement("span");

    title.textContent = trail.name;
    summary.textContent = trail.notes || `${trail.points.length} map points`;
    meta.className = "trail-meta";
    meta.textContent = formatMiles(trail.miles) || `${trail.points.length} pts`;

    main.append(title, summary);
    card.append(main, meta);
    card.addEventListener("click", () => setDetails(trail));
    trailList.append(card);
  });
}

function updateSelection() {
  document.querySelectorAll(".trail-card").forEach((card) => {
    card.classList.toggle("is-selected", card.dataset.trailId === selectedTrailId);
  });

  trailOverlays.forEach((overlaySet, trailId) => {
    overlaySet.polyline.setOptions({
      strokeColor: trailId === selectedTrailId ? "#111827" : trails.find((trail) => trail.id === trailId)?.color,
      strokeOpacity: selectedTrailId && trailId !== selectedTrailId ? 0.32 : 0.95,
      strokeWeight: trailId === selectedTrailId ? 8 : 5,
    });
  });
}

function render() {
  renderTrailList();
  renderMapTrails();
  renderDraft();
  updateSelection();
}

async function saveDraftTrail() {
  const name = trailName.value.trim();
  if (!name) {
    trailName.focus();
    return;
  }
  if (draftPoints.length < 2) {
    detailTitle.textContent = "Add more points";
    detailMiles.textContent = "";
    detailBody.textContent = "A trail needs at least two map points.";
    return;
  }

  if (draftPoints.length > 1 && draftRoutePath.length < 2) {
    const result = await buildWalkingRoute(draftPoints);
    if (result.failedSegments || result.path.length < 2) {
      const statusText = [...new Set(result.statuses)].join(", ");
      detailTitle.textContent = "Routing failed";
      detailMiles.textContent = "";
      detailBody.textContent = `Google walking routing failed: ${statusText}. Move the waypoints onto mapped roads/trails, or enable Directions API for this key.`;
      return;
    }
    draftRoutePath = result.path;
  }

  const trail = {
    id: crypto.randomUUID ? crypto.randomUUID() : `trail-${Date.now()}`,
    name,
    miles: Number(trailMiles.value) || 0,
    color: trailColor.value || "#28745b",
    notes: trailNotes.value.trim(),
    points: draftPoints,
    routePath: draftRoutePath,
    createdAt: new Date().toISOString(),
  };

  trails.push(trail);
  persistTrails();
  draftPoints = [];
  draftRoutePath = [];
  trailName.value = "";
  trailMiles.value = "";
  trailNotes.value = "";
  render();
  setDetails(trail);
}

function clearDraft() {
  draftPoints = [];
  draftRoutePath = [];
  renderDraft();
  draftCount.textContent = "0 points";
  setRoutingStatus("");
}

function exportTrails() {
  importJson.value = JSON.stringify({ trails }, null, 2);
  importJson.focus();
  importJson.select();
}

function importTrailData() {
  try {
    const parsed = JSON.parse(importJson.value);
    const importedTrails = Array.isArray(parsed) ? parsed : parsed.trails;
    if (!Array.isArray(importedTrails)) return;

    trails = importedTrails
      .filter((trail) => trail.name && Array.isArray(trail.points) && trail.points.length >= 2)
      .map((trail) => ({
        id: trail.id || (crypto.randomUUID ? crypto.randomUUID() : `trail-${Date.now()}`),
        name: String(trail.name),
        miles: Number(trail.miles) || 0,
        color: trail.color || "#28745b",
        notes: trail.notes ? String(trail.notes) : "",
        points: trail.points.map((point) => ({
          lat: Number(point.lat),
          lng: Number(point.lng),
        })),
        routePath: (trail.routePath || trail.points).map((point) => ({
          lat: Number(point.lat),
          lng: Number(point.lng),
        })),
        createdAt: trail.createdAt || new Date().toISOString(),
      }))
      .filter((trail) =>
        [...trail.points, ...trail.routePath].every(
          (point) => Number.isFinite(point.lat) && Number.isFinite(point.lng),
        ),
      )
      .map(normalizeTrail);
    persistTrails();
    clearDetails();
    render();
  } catch {
    detailTitle.textContent = "Import failed";
    detailMiles.textContent = "";
    detailBody.textContent = "The pasted JSON could not be read.";
  }
}

function clearAllTrails() {
  trails = [];
  draftPoints = [];
  draftRoutePath = [];
  persistTrails();
  clearDetails();
  render();
}

function deleteSelectedTrail() {
  if (!selectedTrailId) return;
  trails = trails.filter((trail) => trail.id !== selectedTrailId);
  persistTrails();
  clearDetails();
  render();
}

function resetMap() {
  if (!map) return;
  map.setCenter(SANDBOX_MAP.center);
  map.setZoom(SANDBOX_MAP.defaultZoom);
}

function zoomMap(delta) {
  if (!map) return;
  map.setZoom(map.getZoom() + delta);
}

saveTrailButton.addEventListener("click", saveDraftTrail);
clearDraftButton.addEventListener("click", clearDraft);
exportJsonButton.addEventListener("click", exportTrails);
importTrailsButton.addEventListener("click", importTrailData);
clearAllButton.addEventListener("click", clearAllTrails);
deleteSelectedButton.addEventListener("click", deleteSelectedTrail);
resetMapButton.addEventListener("click", resetMap);
zoomInButton.addEventListener("click", () => zoomMap(1));
zoomOutButton.addEventListener("click", () => zoomMap(-1));
searchInput.addEventListener("input", (event) => {
  query = event.target.value.trim().toLowerCase();
  render();
});
loadApiKeyButton.addEventListener("click", loadApiKeyFromInput);
apiKeyInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") loadApiKeyFromInput();
});

renderTrailList();
loadGoogleMaps();
