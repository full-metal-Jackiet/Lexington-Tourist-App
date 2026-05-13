const trailList = document.querySelector("#trailList");
const routeCount = document.querySelector("#routeCount");
const draftCount = document.querySelector("#draftCount");
const detailTitle = document.querySelector("#detailTitle");
const detailMiles = document.querySelector("#detailMiles");
const detailBody = document.querySelector("#detailBody");
const trailName = document.querySelector("#trailName");
const trailLabel = document.querySelector("#trailLabel");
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
const modeButtons = Array.from(document.querySelectorAll("[data-mode]"));
const adminTabs = Array.from(document.querySelectorAll("[data-admin-tab]"));
const adminPanes = Array.from(document.querySelectorAll("[data-admin-pane]"));
const planState = document.querySelector("#planState");
const walkStatus = document.querySelector("#walkStatus");
const pinModeButtons = Array.from(document.querySelectorAll("[data-pin-mode]"));
const routePinsButton = document.querySelector("#routePins");
const clearPinsButton = document.querySelector("#clearPins");
const preferSavedTrailsInput = document.querySelector("#preferSavedTrails");
const attractionList = document.querySelector("#attractionList");
const attractionCount = document.querySelector("#attractionCount");
const attractionSearchInputs = Array.from(document.querySelectorAll("#attractionSearchInput, #searchInput"));
const attractionSearchInput = attractionSearchInputs.find((input) => input.id === "attractionSearchInput") || attractionSearchInputs[0];
const showAttractionsInput = document.querySelector("#showAttractions");
const attractionName = document.querySelector("#attractionName");
const attractionCategory = document.querySelector("#attractionCategory");
const attractionAddress = document.querySelector("#attractionAddress");
const attractionDescription = document.querySelector("#attractionDescription");
const attractionPositionStatus = document.querySelector("#attractionPositionStatus");
const placeAttractionPinButton = document.querySelector("#placeAttractionPin");
const saveAttractionButton = document.querySelector("#saveAttraction");

let map;
let directionsService;
let trails = loadTrails();
let attractions = loadAttractions();
let draftPoints = [];
let draftRoutePath = [];
let draftPolyline = null;
let draftMarkers = [];
let attractionDraftPosition = null;
let attractionDraftMarker = null;
let isPlacingAttraction = false;
let trailOverlays = new Map();
let selectedTrailId = null;
let attractionQuery = "";
let isGoogleScriptLoading = false;
let activeMode = "admin";
let activeAdminTab = "trails";
let activePinMode = "start";
let walkPlan = {
  start: null,
  middle: [],
  end: null,
  routePath: [],
  routeSource: "",
};
let walkPlanPolyline = null;
let walkPlanMarkers = [];
let walkRouteRequestId = 0;
let attractionMarkers = [];
let attractionInfoWindow = null;
let attractionGeocoder = null;
let attractionGeocodeCache = loadAttractionGeocodeCache();
let pendingAttractionGeocodes = new Set();
let routeLabelMarkers = [];

const mapStyles = [
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "administrative.neighborhood", stylers: [{ visibility: "off" }] },
];

window.initTrailSandboxMap = initTrailSandboxMap;

function loadTrails() {
  const seedTrails = (window.ACROSS_LEXINGTON_TRAILS || []).map(normalizeTrail);
  if (SANDBOX_MAP.resetCustomTrailsOnceKey && !window.localStorage.getItem(SANDBOX_MAP.resetCustomTrailsOnceKey)) {
    window.localStorage.removeItem(SANDBOX_MAP.storageKey);
    window.localStorage.setItem(SANDBOX_MAP.resetCustomTrailsOnceKey, "true");
  }
  try {
    const saved = window.localStorage.getItem(SANDBOX_MAP.storageKey);
    const parsed = saved ? JSON.parse(saved) : [];
    const savedTrails = Array.isArray(parsed) ? parsed.map(normalizeTrail) : [];
    const seedIds = new Set(seedTrails.map((trail) => trail.id));
    return [...seedTrails, ...savedTrails.filter((trail) => !seedIds.has(trail.id))];
  } catch {
    return seedTrails;
  }
}

function persistTrails() {
  window.localStorage.setItem(SANDBOX_MAP.storageKey, JSON.stringify(trails.filter((trail) => !trail.isSeed)));
}

function attractionStorageKey() {
  return SANDBOX_MAP.attractionStorageKey || "lexington-attractions-v1";
}

function attractionGeocodeStorageKey() {
  return "lexington-attraction-geocodes-v1";
}

function loadAttractionGeocodeCache() {
  try {
    const saved = window.localStorage.getItem(attractionGeocodeStorageKey());
    const parsed = saved ? JSON.parse(saved) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function persistAttractionGeocodeCache() {
  window.localStorage.setItem(attractionGeocodeStorageKey(), JSON.stringify(attractionGeocodeCache));
}

function defaultAttractions() {
  return Array.isArray(window.LEXINGTON_ATTRACTIONS) ? window.LEXINGTON_ATTRACTIONS.map(normalizeAttraction) : [];
}

function loadAttractions() {
  try {
    const saved = window.localStorage.getItem(attractionStorageKey());
    const custom = saved ? JSON.parse(saved) : [];
    return [...defaultAttractions(), ...(Array.isArray(custom) ? custom.map(normalizeAttraction) : [])];
  } catch {
    return defaultAttractions();
  }
}

function customAttractions() {
  return attractions.filter((place) => place.isCustom);
}

function persistAttractions() {
  window.localStorage.setItem(attractionStorageKey(), JSON.stringify(customAttractions()));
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
  attractionGeocoder = new google.maps.Geocoder();

  map.addListener("click", (event) => {
    const point = latLngToPoint(event.latLng);
    if (activeMode === "admin") {
      if (isPlacingAttraction) {
        setAttractionDraftPosition(point);
        return;
      }
      draftPoints.push(point);
      updateDraftRoute();
      return;
    }
    addWalkPin(point);
  });

  renderMapTrails();
  renderRouteLabels();
  renderDraft();
  renderAttractionDraft();
  renderAttractions();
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
    routeLabel: trail.routeLabel || "",
    routePath,
    isSeed: Boolean(trail.isSeed),
  };
}

function normalizeAttraction(place) {
  const lat = Number(place.position?.lat);
  const lng = Number(place.position?.lng);
  const position = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  return {
    id: place.id || `across-poi-${place.sourceId || place.name || Date.now()}`,
    sourceId: place.sourceId || null,
    name: String(place.name || "Untitled attraction"),
    category: String(place.category || "Other"),
    description: String(place.description || ""),
    address: String(place.address || ""),
    position,
    isCustom: Boolean(place.isCustom),
    createdAt: place.createdAt || "",
  };
}

function hasPosition(place) {
  return Number.isFinite(place.position?.lat) && Number.isFinite(place.position?.lng);
}

function formatMiles(value) {
  const miles = Number(value);
  if (!Number.isFinite(miles) || miles <= 0) return "";
  return `${miles.toFixed(miles % 1 ? 1 : 0)} mi`;
}

function visibleTrails() {
  return trails;
}

function attractionMatches(place) {
  const text = [
    place.sourceId,
    place.name,
    place.category,
    place.address,
    place.description,
  ]
    .filter((value) => value !== null && value !== undefined)
    .join(" ")
    .toLowerCase();
  return !attractionQuery || text.includes(attractionQuery);
}

function visibleAttractions() {
  return attractions.filter(attractionMatches);
}

function setDetails(trail, shouldFit = true) {
  selectedTrailId = trail.id;
  detailTitle.textContent = trail.name;
  detailMiles.textContent = formatMiles(trail.miles);
  detailBody.textContent = trail.notes || "No notes added.";
  deleteSelectedButton.disabled = false;
  updateSelection();
  updateWalkStatus();

  if (shouldFit && map && trail.points.length > 1) {
    const bounds = new google.maps.LatLngBounds();
    (trail.routePath?.length ? trail.routePath : trail.points).forEach((point) => bounds.extend(pointToLatLng(point)));
    map.fitBounds(bounds, 64);
  }
}

function clearDetails() {
  selectedTrailId = null;
  detailTitle.textContent = "No trail selected";
  detailMiles.textContent = "";
  detailBody.textContent = "Create or select a trail to see its details.";
  deleteSelectedButton.disabled = true;
  updateWalkStatus();
}

function clearGoogleOverlay(overlay) {
  if (overlay?.setMap) overlay.setMap(null);
}

function markerIcon(color, label) {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    scale: 12,
    fillColor: color,
    fillOpacity: 1,
    strokeColor: "#ffffff",
    strokeWeight: 3,
    labelOrigin: new google.maps.Point(0, 0),
  };
}

function poiMarkerIcon() {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    scale: 12,
    fillColor: "#f23b1d",
    fillOpacity: 1,
    strokeColor: "#ffffff",
    strokeWeight: 2,
    labelOrigin: new google.maps.Point(0, 0),
  };
}

function routeLabelIcon(label) {
  const width = Math.max(26, label.length * 15 + 12);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="24" viewBox="0 0 ${width} 24">
      <rect x="0" y="2" width="${width}" height="20" rx="2" fill="#159bd3"/>
      <path d="M0 12h-8M${width} 12h8" stroke="#159bd3" stroke-width="5" stroke-linecap="round"/>
      <text x="${width / 2}" y="16" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="800" fill="#fff">${label}</text>
    </svg>
  `;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(width, 24),
    anchor: new google.maps.Point(width / 2, 12),
  };
}

function googleMapsLink(place) {
  const queryText = `${place.name}, ${place.address}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText)}`;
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
    const displayPath = trail.routePath?.length ? trail.routePath : trail.points;
    if (!displayPath?.length) return;

    const polyline = new google.maps.Polyline({
      path: displayPath.map(pointToLatLng),
      geodesic: false,
      strokeColor: trail.color,
      strokeOpacity: trail.routePath?.length ? 0.95 : 0.58,
      strokeWeight: selectedTrailId === trail.id ? 8 : activeMode === "walk" ? 4 : 5,
      icons: trail.routePath?.length
        ? []
        : [{
            icon: { path: "M 0,-1 0,1", strokeOpacity: 1, scale: 3 },
            offset: "0",
            repeat: "14px",
          }],
      map,
      clickable: true,
    });
    polyline.addListener("click", () => setDetails(trail));
    trailOverlays.set(trail.id, { polyline });
  });
}

function routeLabelPosition(trail) {
  const path = trail.routePath?.length ? trail.routePath : trail.points;
  if (!path?.length) return null;
  return path[Math.floor(path.length / 2)];
}

function shouldRenderRouteLabel(label) {
  return /^(?:Battle Road|[A-Z]{1,2})$/.test(String(label || "").trim());
}

function renderRouteLabels() {
  routeLabelMarkers.forEach(clearGoogleOverlay);
  routeLabelMarkers = [];
  if (!map) return;

  trails.filter((trail) => shouldRenderRouteLabel(trail.routeLabel)).forEach((trail) => {
    const position = routeLabelPosition(trail);
    if (!position) return;
    const marker = new google.maps.Marker({
      position,
      map,
      title: `ACROSS route ${trail.routeLabel}`,
      icon: routeLabelIcon(trail.routeLabel),
      zIndex: 20,
    });
    routeLabelMarkers.push(marker);
  });
}

function renderAttractionList() {
  const shown = visibleAttractions();
  attractionList.innerHTML = "";
  attractionCount.textContent = `${shown.length} shown`;

  if (!shown.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = attractions.length ? "No attractions match that search." : "No attractions loaded.";
    attractionList.append(empty);
    return;
  }

  shown.forEach((place) => {
    const card = document.createElement("article");
    card.className = "attraction-card";
    card.dataset.attractionId = place.id;

    const main = document.createElement("span");
    const title = document.createElement("h3");
    const description = document.createElement("p");
    const mapLink = document.createElement("a");
    const category = document.createElement("span");

    title.textContent = place.sourceId ? `${place.sourceId}. ${place.name}` : place.name;
    description.textContent = place.description;
    mapLink.className = "map-link";
    mapLink.href = googleMapsLink(place);
    mapLink.target = "_blank";
    mapLink.rel = "noopener noreferrer";
    mapLink.textContent = "Open in Google Maps";
    category.className = "attraction-meta";
    category.textContent = place.isCustom ? `${place.category} / saved` : place.category;

    main.append(title, description, mapLink);
    card.append(main, category);
    card.addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      if (map && hasPosition(place)) {
        map.panTo(place.position);
        map.setZoom(Math.max(map.getZoom(), 16));
      } else if (map) {
        geocodeAttraction(place, (position) => {
          map.panTo(position);
          map.setZoom(Math.max(map.getZoom(), 16));
        });
      }
    });
    attractionList.append(card);
  });
}

function renderAttractions() {
  attractionMarkers.forEach(clearGoogleOverlay);
  attractionMarkers = [];

  if (!map || !showAttractionsInput.checked) return;
  if (!attractionInfoWindow) attractionInfoWindow = new google.maps.InfoWindow();

  const missingPositions = [];
  visibleAttractions().forEach((place) => {
    const cached = attractionGeocodeCache[place.id];
    if (!hasPosition(place) && cached) place.position = cached;
    if (hasPosition(place)) {
      addAttractionMarker(place);
    } else {
      missingPositions.push(place);
    }
  });

  missingPositions.forEach((place, index) => {
    window.setTimeout(() => geocodeAttraction(place), index * 220);
  });
}

function addAttractionMarker(place) {
  const marker = new google.maps.Marker({
    position: place.position,
    map,
    title: place.name,
    label: place.sourceId
      ? {
          text: String(place.sourceId),
          color: "#ffffff",
          fontSize: "10px",
          fontWeight: "900",
        }
      : undefined,
    icon: place.sourceId ? poiMarkerIcon() : markerIcon(place.category === "Church" ? "#28745b" : "#7a5cff", ""),
  });
  marker.addListener("click", () => {
    const link = googleMapsLink(place);
    attractionInfoWindow.setContent(`
      <div class="map-info-window">
        <strong>${place.sourceId ? `${place.sourceId}. ` : ""}${place.name}</strong>
        <p>${place.description}</p>
        <a href="${link}" target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
      </div>
    `);
    attractionInfoWindow.open({ anchor: marker, map });
  });
  attractionMarkers.push(marker);
}

function geocodeAttraction(place, onResolved) {
  if (!attractionGeocoder || hasPosition(place) || pendingAttractionGeocodes.has(place.id)) return;

  pendingAttractionGeocodes.add(place.id);
  attractionGeocoder.geocode(
    {
      address: `${place.address || place.name}, Lexington, MA`,
      bounds: new google.maps.LatLngBounds(
        { lat: 42.35, lng: -71.32 },
        { lat: 42.53, lng: -71.12 },
      ),
    },
    (results, status) => {
      pendingAttractionGeocodes.delete(place.id);
      const location = results?.[0]?.geometry?.location;
      if (status !== "OK" || !location) return;
      place.position = latLngToPoint(location);
      attractionGeocodeCache[place.id] = place.position;
      persistAttractionGeocodeCache();
      if (showAttractionsInput.checked && attractionMatches(place)) addAttractionMarker(place);
      if (onResolved) onResolved(place.position);
    },
  );
}

function renderAttractionDraft() {
  clearGoogleOverlay(attractionDraftMarker);
  attractionDraftMarker = null;

  if (!map || !attractionDraftPosition || activeMode !== "admin") return;
  attractionDraftMarker = new google.maps.Marker({
    position: pointToLatLng(attractionDraftPosition),
    map,
    title: "New attraction pin",
    draggable: true,
    icon: markerIcon("#a53b32", ""),
  });
  attractionDraftMarker.addListener("dragend", (event) => {
    setAttractionDraftPosition(latLngToPoint(event.latLng), false);
  });
}

function setAttractionDraftPosition(point, shouldRender = true) {
  attractionDraftPosition = point;
  isPlacingAttraction = false;
  placeAttractionPinButton.textContent = "Place pin";
  attractionPositionStatus.textContent = "Pin set";
  if (shouldRender) renderAttractionDraft();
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

function distanceMeters(a, b) {
  const earthRadius = 6371000;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const deltaLat = ((b.lat - a.lat) * Math.PI) / 180;
  const deltaLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const value = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return earthRadius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function pathDistanceMeters(path) {
  return path.slice(1).reduce((total, point, index) => total + distanceMeters(path[index], point), 0);
}

function nearestPathIndex(point, path) {
  return path.reduce(
    (best, candidate, index) => {
      const meters = distanceMeters(point, candidate);
      return meters < best.meters ? { index, meters } : best;
    },
    { index: 0, meters: Infinity },
  ).index;
}

function trailSegment(path, startIndex, endIndex) {
  const segment = startIndex <= endIndex
    ? path.slice(startIndex, endIndex + 1)
    : path.slice(endIndex, startIndex + 1).reverse();
  return segment.length > 1 ? segment : [];
}

async function buildScenicSavedTrailRoute(start, end, directMeters) {
  if (!preferSavedTrailsInput.checked || walkPlan.middle.length) return null;

  const candidates = trails
    .map((trail) => {
      const path = trail.routePath || [];
      if (path.length < 2) return null;
      const entryIndex = nearestPathIndex(start, path);
      const exitIndex = nearestPathIndex(end, path);
      if (entryIndex === exitIndex) return null;
      const segment = trailSegment(path, entryIndex, exitIndex);
      if (segment.length < 2) return null;
      const trailMeters = pathDistanceMeters(segment);
      if (trailMeters < 80) return null;
      const approachMeters = distanceMeters(start, segment[0]);
      const exitMeters = distanceMeters(segment[segment.length - 1], end);
      return {
        trail,
        segment,
        approximateMeters: approachMeters + trailMeters + exitMeters,
        trailMeters,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.approximateMeters - b.approximateMeters)
    .slice(0, 6);

  let best = null;
  for (const candidate of candidates) {
    const approach = await requestWalkingSegment(start, candidate.segment[0]);
    if (!approach.routed) continue;
    const exit = await requestWalkingSegment(candidate.segment[candidate.segment.length - 1], end);
    if (!exit.routed) continue;
    const path = [...approach.path, ...candidate.segment.slice(1), ...exit.path.slice(1)];
    const totalMeters = pathDistanceMeters(path);
    if (directMeters && totalMeters > directMeters * 1.7) continue;
    const score = totalMeters - candidate.trailMeters * 0.45;
    if (!best || score < best.score) {
      best = {
        path,
        totalMeters,
        score,
        trailName: candidate.trail.name,
      };
    }
  }

  return best;
}

async function rerouteSavedTrails() {
  if (!trails.length || !directionsService) return;

  let changed = false;
  for (const trail of trails) {
    if (!trail.points || trail.points.length < 2) continue;
    const result = await buildWalkingRoute(trail.points);
    trail.routePath = result.path.length > 1 ? result.path : [];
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

  if (!map || activeMode !== "admin") return;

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
  routeCount.textContent = `${trails.length} traced`;

  if (selectedTrailId) {
    const selected = trails.find((trail) => trail.id === selectedTrailId);
    if (!selected) clearDetails();
  }

  if (!shown.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No traced routes yet. Use Add Trail to trace ACROSS routes from the PDF.";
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

    title.textContent = trail.routeLabel ? `${trail.routeLabel} - ${trail.name}` : trail.name;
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
    const trail = trails.find((candidate) => candidate.id === trailId);
    overlaySet.polyline.setOptions({
      strokeColor: trail?.color,
      strokeOpacity: selectedTrailId && trailId !== selectedTrailId ? 0.32 : 0.95,
      strokeWeight: trailId === selectedTrailId ? 9 : activeMode === "walk" ? 4 : 5,
    });
  });
}

function render() {
  renderTrailList();
  renderMapTrails();
  renderRouteLabels();
  renderDraft();
  renderAttractionList();
  renderAttractions();
  renderAttractionDraft();
  updateSelection();
}

function setMode(mode) {
  activeMode = mode;
  document.body.dataset.mode = mode;
  modeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mode === mode);
  });
  if (mode === "walk") {
    draftPoints = [];
    draftRoutePath = [];
    isPlacingAttraction = false;
    placeAttractionPinButton.textContent = "Place pin";
    renderDraft();
    renderAttractionDraft();
    setRoutingStatus("");
    renderWalkPlan();
  }
  renderMapTrails();
  updateSelection();
  updateWalkStatus();
}

function setAdminTab(tab) {
  activeAdminTab = tab;
  adminTabs.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.adminTab === tab);
  });
  adminPanes.forEach((pane) => {
    pane.classList.toggle("is-active", pane.dataset.adminPane === tab);
  });
}

function setPinMode(mode) {
  activePinMode = mode;
  pinModeButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.pinMode === mode);
  });
}

function addWalkPin(point) {
  if (activePinMode === "start") {
    walkPlan.start = point;
  } else if (activePinMode === "end") {
    walkPlan.end = point;
  } else {
    walkPlan.middle.push(point);
  }
  walkPlan.routePath = [];
  walkPlan.routeSource = "";
  renderWalkPlan();
  updateWalkStatus();
  if (walkPlan.start && walkPlan.end) routeWalkPins();
}

function orderedWalkPins() {
  return [walkPlan.start, ...walkPlan.middle, walkPlan.end].filter(Boolean);
}

function renderWalkPlan() {
  clearGoogleOverlay(walkPlanPolyline);
  walkPlanMarkers.forEach(clearGoogleOverlay);
  walkPlanMarkers = [];

  if (!map || activeMode !== "walk") return;

  if (walkPlan.routePath.length > 1) {
    walkPlanPolyline = new google.maps.Polyline({
      path: walkPlan.routePath.map(pointToLatLng),
      geodesic: false,
      strokeColor: "#111827",
      strokeOpacity: 0.95,
      strokeWeight: 6,
      map,
    });
  }

  const markerConfigs = [
    ...(walkPlan.start ? [{ point: walkPlan.start, label: "A", color: "#28745b", type: "start" }] : []),
    ...walkPlan.middle.map((point, index) => ({
      point,
      label: String(index + 1),
      color: "#7a5cff",
      type: "middle",
      index,
    })),
    ...(walkPlan.end ? [{ point: walkPlan.end, label: "B", color: "#a53b32", type: "end" }] : []),
  ];

  markerConfigs.forEach((config) => {
    const marker = new google.maps.Marker({
      position: pointToLatLng(config.point),
      map,
      label: {
        text: config.label,
        color: "#ffffff",
        fontWeight: "900",
      },
      icon: markerIcon(config.color, config.label),
      draggable: true,
      title: config.type,
    });
    marker.addListener("dragend", (event) => {
      const nextPoint = latLngToPoint(event.latLng);
      if (config.type === "start") walkPlan.start = nextPoint;
      if (config.type === "end") walkPlan.end = nextPoint;
      if (config.type === "middle") walkPlan.middle[config.index] = nextPoint;
      walkPlan.routePath = [];
      walkPlan.routeSource = "";
      renderWalkPlan();
      updateWalkStatus();
      if (walkPlan.start && walkPlan.end) routeWalkPins();
    });
    marker.addListener("dblclick", () => {
      if (config.type === "start") walkPlan.start = null;
      if (config.type === "end") walkPlan.end = null;
      if (config.type === "middle") walkPlan.middle.splice(config.index, 1);
      walkPlan.routePath = [];
      walkPlan.routeSource = "";
      renderWalkPlan();
      updateWalkStatus();
      if (walkPlan.start && walkPlan.end) routeWalkPins();
    });
    walkPlanMarkers.push(marker);
  });
}

async function routeWalkPins() {
  const points = orderedWalkPins();
  if (!walkPlan.start || !walkPlan.end) {
    walkStatus.textContent = "Set a start pin and an end pin first.";
    planState.textContent = "Pins needed";
    return;
  }
  const requestId = (walkRouteRequestId += 1);
  walkStatus.textContent = preferSavedTrailsInput.checked && !walkPlan.middle.length
    ? "Checking saved trails, then routing start to end."
    : "Routing start to end with Google walking directions.";
  planState.textContent = "Routing";
  const result = await buildWalkingRoute(points);
  if (requestId !== walkRouteRequestId) return;
  if (result.failedSegments || result.path.length < 2) {
    const statusText = [...new Set(result.statuses)].join(", ");
    walkStatus.textContent = `Google walking routing failed: ${statusText}. Move pins onto mapped roads/trails.`;
    planState.textContent = "Failed";
    walkPlan.routePath = [];
    walkPlan.routeSource = "";
    renderWalkPlan();
    return;
  }
  const directMeters = pathDistanceMeters(result.path);
  const scenic = await buildScenicSavedTrailRoute(walkPlan.start, walkPlan.end, directMeters);
  if (requestId !== walkRouteRequestId) return;
  if (scenic) {
    walkPlan.routePath = scenic.path;
    walkPlan.routeSource = `via ${scenic.trailName}`;
  } else {
    walkPlan.routePath = result.path;
    walkPlan.routeSource = preferSavedTrailsInput.checked && !walkPlan.middle.length ? "direct; no useful saved trail found" : "direct";
  }
  renderWalkPlan();
  fitPath(walkPlan.routePath);
  updateWalkStatus();
}

function clearWalkPins() {
  walkRouteRequestId += 1;
  walkPlan = {
    start: null,
    middle: [],
    end: null,
    routePath: [],
    routeSource: "",
  };
  renderWalkPlan();
  updateWalkStatus();
}

function fitPath(path) {
  if (!map || !path.length) return;
  const bounds = new google.maps.LatLngBounds();
  path.forEach((point) => bounds.extend(pointToLatLng(point)));
  map.fitBounds(bounds, 64);
}

async function saveDraftTrail() {
  const routeLabel = trailLabel.value;
  const name = trailName.value.trim() || (routeLabel ? `ACROSS ${routeLabel}` : "");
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
    routeLabel,
    miles: Number(trailMiles.value) || 0,
    color: routeLabel === "Battle Road" ? "#c91523" : "#159bd3",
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
  trailLabel.value = "A";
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

function populateTrailLabels() {
  const labels = Array.isArray(window.ACROSS_ROUTE_LABEL_OPTIONS) ? window.ACROSS_ROUTE_LABEL_OPTIONS : [];
  trailLabel.innerHTML = "";
  labels.forEach((label) => {
    const option = document.createElement("option");
    option.value = label;
    option.textContent = label;
    trailLabel.append(option);
  });
  if (labels.length) trailLabel.value = labels.includes("A") ? "A" : labels[0];
}

function clearAttractionForm() {
  attractionName.value = "";
  attractionCategory.value = "Historic site";
  attractionAddress.value = "";
  attractionDescription.value = "";
  attractionDraftPosition = null;
  isPlacingAttraction = false;
  placeAttractionPinButton.textContent = "Place pin";
  attractionPositionStatus.textContent = "No pin";
  renderAttractionDraft();
}

function startAttractionPlacement() {
  isPlacingAttraction = true;
  placeAttractionPinButton.textContent = "Click map";
  attractionPositionStatus.textContent = "Click map";
}

function saveAttraction() {
  const name = attractionName.value.trim();
  if (!name) {
    attractionName.focus();
    return;
  }
  if (!attractionDraftPosition) {
    startAttractionPlacement();
    return;
  }

  const place = normalizeAttraction({
    id: crypto.randomUUID ? crypto.randomUUID() : `attraction-${Date.now()}`,
    name,
    category: attractionCategory.value,
    description: attractionDescription.value.trim(),
    address: attractionAddress.value.trim(),
    position: attractionDraftPosition,
    isCustom: true,
    createdAt: new Date().toISOString(),
  });

  attractions.push(place);
  persistAttractions();
  clearAttractionForm();
  renderAttractionList();
  renderAttractions();
}

function exportTrails() {
  importJson.value = JSON.stringify({ trails, attractions: customAttractions() }, null, 2);
  importJson.focus();
  importJson.select();
}

function importTrailData() {
  try {
    const parsed = JSON.parse(importJson.value);
    const importedTrails = Array.isArray(parsed) ? parsed : parsed.trails;
    const importedAttractions = Array.isArray(parsed.attractions) ? parsed.attractions : null;
    if (!Array.isArray(importedTrails) && !importedAttractions) return;

    if (Array.isArray(importedTrails)) {
      const seedTrails = [];
      trails = importedTrails
        .filter((trail) => trail.name && Array.isArray(trail.points) && trail.points.length >= 2)
        .map((trail) => ({
          id: trail.id || (crypto.randomUUID ? crypto.randomUUID() : `trail-${Date.now()}`),
          name: String(trail.name),
          routeLabel: trail.routeLabel || "",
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
      const seedIds = new Set(seedTrails.map((trail) => trail.id));
      trails = [...seedTrails, ...trails.filter((trail) => !seedIds.has(trail.id))];
      persistTrails();
    }

    if (importedAttractions) {
      const custom = importedAttractions
        .map((place) => normalizeAttraction({ ...place, isCustom: true }))
        .filter((place) => Number.isFinite(place.position.lat) && Number.isFinite(place.position.lng));
      attractions = [...defaultAttractions(), ...custom];
      persistAttractions();
    }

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
  attractions = defaultAttractions();
  clearAttractionForm();
  persistTrails();
  persistAttractions();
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

function updateWalkStatus() {
  if (activeMode !== "walk") return;
  if (!walkPlan.start && !walkPlan.end && !walkPlan.middle.length) {
    walkStatus.textContent = "Set start and end pins to show a walking path.";
    planState.textContent = "No route";
    return;
  }

  if (!walkPlan.start || !walkPlan.end) {
    walkStatus.textContent = "Set both start and end pins. Middle pins are optional.";
    planState.textContent = "Pins needed";
    return;
  }

  if (!walkPlan.routePath.length) {
    walkStatus.textContent = "Routing start to end with Google walking directions.";
    planState.textContent = "Routing";
    return;
  }

  const middleCount = walkPlan.middle.length;
  const middleText = middleCount ? ` through ${middleCount} middle point${middleCount === 1 ? "" : "s"}` : "";
  const sourceText = walkPlan.routeSource ? ` ${walkPlan.routeSource}.` : ".";
  walkStatus.textContent = `Walking path ready from start to finish${middleText}${sourceText}`;
  planState.textContent = "Ready";
}

function zoomMap(delta) {
  if (!map) return;
  map.setZoom(map.getZoom() + delta);
}

saveTrailButton.addEventListener("click", saveDraftTrail);
clearDraftButton.addEventListener("click", clearDraft);
placeAttractionPinButton.addEventListener("click", startAttractionPlacement);
saveAttractionButton.addEventListener("click", saveAttraction);
exportJsonButton.addEventListener("click", exportTrails);
importTrailsButton.addEventListener("click", importTrailData);
clearAllButton.addEventListener("click", clearAllTrails);
deleteSelectedButton.addEventListener("click", deleteSelectedTrail);
resetMapButton.addEventListener("click", resetMap);
zoomInButton.addEventListener("click", () => zoomMap(1));
zoomOutButton.addEventListener("click", () => zoomMap(-1));
function updateAttractionSearch(value) {
  attractionQuery = value.trim().toLowerCase();
  attractionSearchInputs.forEach((input) => {
    if (input.value !== value) input.value = value;
  });
  render();
}

if (attractionSearchInput) {
  attractionQuery = attractionSearchInput.value.trim().toLowerCase();
}
attractionSearchInputs.forEach((input) => {
  input.addEventListener("input", (event) => updateAttractionSearch(event.target.value));
});
modeButtons.forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});
adminTabs.forEach((button) => {
  button.addEventListener("click", () => setAdminTab(button.dataset.adminTab));
});
pinModeButtons.forEach((button) => {
  button.addEventListener("click", () => setPinMode(button.dataset.pinMode));
});
routePinsButton.addEventListener("click", routeWalkPins);
clearPinsButton.addEventListener("click", clearWalkPins);
preferSavedTrailsInput.addEventListener("change", () => {
  if (walkPlan.start && walkPlan.end) routeWalkPins();
});
showAttractionsInput.addEventListener("change", renderAttractions);
loadApiKeyButton.addEventListener("click", loadApiKeyFromInput);
apiKeyInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") loadApiKeyFromInput();
});

renderTrailList();
renderAttractionList();
populateTrailLabels();
setMode("admin");
setAdminTab("saved");
setPinMode("start");
loadGoogleMaps();
