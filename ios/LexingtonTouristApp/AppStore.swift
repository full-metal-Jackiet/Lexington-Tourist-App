import CoreLocation
import Foundation
import MapKit
import SwiftUI

@MainActor
final class AppStore: ObservableObject {
    @Published var mode: AppMode = .admin
    @Published var adminTab: AdminTab = .routes
    @Published var pinMode: PinMode = .start
    @Published var trails: [Trail] = []
    @Published var attractions: [Attraction] = []
    @Published var selectedTrailId: UUID?
    @Published var showAttractions = true
    @Published var attractionSearch = ""
    @Published var draftPoints: [MapPoint] = []
    @Published var draftRoutePath: [MapPoint] = []
    @Published var draftStatus = ""
    @Published var isPlacingAttraction = false
    @Published var attractionDraftPosition: MapPoint?
    @Published var trailName = ""
    @Published var trailLabel = "A"
    @Published var trailMiles = ""
    @Published var trailColor = Color(red: 0.09, green: 0.61, blue: 0.83)
    @Published var trailNotes = ""
    @Published var attractionName = ""
    @Published var attractionCategory = "Historic site"
    @Published var attractionAddress = ""
    @Published var attractionDescription = ""
    @Published var walkStart: MapPoint?
    @Published var walkMiddle: [MapPoint] = []
    @Published var walkEnd: MapPoint?
    @Published var walkPath: [MapPoint] = []
    @Published var walkStatus = "Set start and end pins to show a walking path."
    @Published var preferSavedTrails = true
    @Published var importExportText = ""

    let routeLabels = [
        "Battle Road", "A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "O", "P", "Q",
        "AB", "AE", "AG", "AN", "AP", "BE", "BH", "BL", "BM", "CD", "CJ", "EF", "EP", "HM", "JK", "JL",
        "JQ", "KQ", "LM", "LO", "LQ", "MO", "NP", "OQ",
    ]

    let categories = [
        "Historic site", "Historic house", "Church", "Visitor services", "Arts", "Food and drink", "Shop", "Other",
    ]

    private let trailsKey = "lexington-ios-trails-v1"
    private let customAttractionsKey = "lexington-ios-custom-attractions-v1"
    private let geocodeCacheKey = "lexington-ios-attraction-geocodes-v1"
    private let geocodeRequestDelayNanoseconds: UInt64 = 1_400_000_000
    private var geocodeTask: Task<Void, Never>?

    init() {
        trails = loadTrails()
        attractions = loadAttractions()
    }

    var selectedTrail: Trail? {
        trails.first { $0.id == selectedTrailId }
    }

    var filteredAttractions: [Attraction] {
        let query = attractionSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else { return attractions }
        return attractions.filter { place in
            [
                place.sourceId.map(String.init),
                place.name,
                place.category,
                place.address,
                place.description,
            ]
            .compactMap { $0 }
            .joined(separator: " ")
            .lowercased()
            .contains(query)
        }
    }

    var visibleAttractions: [Attraction] {
        showAttractions ? filteredAttractions : []
    }

    var mapCenter: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: 42.4473, longitude: -71.2245)
    }

    func handleMapTap(_ coordinate: CLLocationCoordinate2D) {
        let point = MapPoint(coordinate)
        if mode == .admin {
            if isPlacingAttraction {
                attractionDraftPosition = point
                isPlacingAttraction = false
            } else if adminTab == .addTrail {
                draftPoints.append(point)
                rebuildDraftRoute()
            }
            return
        }

        switch pinMode {
        case .start:
            walkStart = point
        case .middle:
            walkMiddle.append(point)
        case .end:
            walkEnd = point
        }
        routeWalk()
    }

    func clearDraft() {
        draftPoints = []
        draftRoutePath = []
        draftStatus = ""
    }

    func closeDraftLoop() {
        guard mode == .admin, adminTab == .addTrail else { return }
        guard draftPoints.count > 2, let first = draftPoints.first else {
            draftStatus = "Add at least three points before closing a loop."
            return
        }
        guard draftPoints.last != first else {
            draftStatus = "Loop already closed."
            return
        }

        draftPoints.append(first)
        rebuildDraftRoute()
    }

    func rebuildDraftRoute() {
        let points = draftPoints
        guard points.count > 1 else {
            draftRoutePath = []
            draftStatus = points.isEmpty ? "" : "Add at least one more point."
            return
        }

        Task {
            let result = await walkingPath(through: points)
            draftRoutePath = result.path
            draftStatus = result.failed ? "Some segments could not be routed by Apple Maps." : "Walking route ready."
        }
    }

    func saveDraftTrail() {
        let name = trailName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, draftPoints.count > 1 else {
            draftStatus = "A traced route needs a name and at least two points."
            return
        }
        let trail = Trail(
            id: UUID(),
            name: name,
            routeLabel: trailLabel,
            miles: Double(trailMiles) ?? 0,
            colorHex: trailColor.hexString,
            notes: trailNotes.trimmingCharacters(in: .whitespacesAndNewlines),
            points: draftPoints,
            routePath: draftRoutePath.isEmpty ? draftPoints : draftRoutePath,
            createdAt: Date()
        )
        trails.append(trail)
        selectedTrailId = trail.id
        persistTrails()
        trailName = ""
        trailMiles = ""
        trailNotes = ""
        clearDraft()
        adminTab = .routes
    }

    func deleteSelectedTrail() {
        guard let selectedTrailId else { return }
        trails.removeAll { $0.id == selectedTrailId }
        self.selectedTrailId = nil
        persistTrails()
    }

    func startAttractionPlacement() {
        isPlacingAttraction = true
    }

    func saveAttraction() {
        let name = attractionName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, let attractionDraftPosition else { return }
        let place = Attraction(
            id: UUID(),
            sourceId: nil,
            name: name,
            category: attractionCategory,
            address: attractionAddress.trimmingCharacters(in: .whitespacesAndNewlines),
            description: attractionDescription.trimmingCharacters(in: .whitespacesAndNewlines),
            position: attractionDraftPosition,
            isCustom: true,
            createdAt: Date()
        )
        attractions.append(place)
        persistCustomAttractions()
        attractionName = ""
        attractionAddress = ""
        attractionDescription = ""
        self.attractionDraftPosition = nil
        adminTab = .routes
    }

    func routeWalk() {
        guard let walkStart, let walkEnd else {
            walkStatus = "Set both start and end pins. Middle pins are optional."
            walkPath = []
            return
        }
        let points = [walkStart] + walkMiddle + [walkEnd]
        walkStatus = "Routing walk."
        Task {
            let direct = await walkingPath(through: points)
            if preferSavedTrails, walkMiddle.isEmpty, let scenic = await scenicSavedTrailPath(start: walkStart, end: walkEnd, directPath: direct.path) {
                walkPath = scenic.path
                walkStatus = "Walking path ready via \(scenic.trailName)."
            } else {
                walkPath = direct.path
                walkStatus = direct.failed ? "Apple Maps could not route every segment." : "Walking path ready."
            }
        }
    }

    func clearWalkPins() {
        walkStart = nil
        walkMiddle = []
        walkEnd = nil
        walkPath = []
        walkStatus = "Set start and end pins to show a walking path."
    }

    func exportData() {
        let custom = attractions.filter(\.isCustom)
        let bundle = ExportBundle(trails: trails, attractions: custom)
        if let data = try? JSONEncoder.lexington.encode(bundle),
           let text = String(data: data, encoding: .utf8) {
            importExportText = text
        }
    }

    func importData() {
        guard let data = importExportText.data(using: .utf8) else { return }
        if let bundle = try? JSONDecoder.lexington.decode(ExportBundle.self, from: data) {
            trails = bundle.trails
            attractions = seedAttractions() + bundle.attractions.map { custom in
                var place = custom
                place.isCustom = true
                return place
            }
            persistTrails()
            persistCustomAttractions()
        }
    }

    func clearAll() {
        trails = []
        attractions = seedAttractions()
        selectedTrailId = nil
        clearDraft()
        clearWalkPins()
        persistTrails()
        persistCustomAttractions()
    }

    func geocodeMissingAttractions() {
        guard geocodeTask == nil else { return }
        let pendingIds = attractions
            .filter { $0.position == nil }
            .map(\.id)

        guard !pendingIds.isEmpty else { return }

        geocodeTask = Task {
            defer { geocodeTask = nil }

            var cache = loadGeocodeCache()
            applyCachedGeocodes(cache)
            let geocoder = CLGeocoder()

            for id in pendingIds {
                if Task.isCancelled { return }
                guard let index = attractions.firstIndex(where: { $0.id == id }) else { continue }
                if attractions[index].position != nil { continue }

                let cacheKey = id.uuidString
                let query = geocodeQuery(for: attractions[index].address)
                guard !query.isEmpty else { continue }

                do {
                    let placemarks = try await geocoder.geocodeAddressString(query)
                    if let coordinate = placemarks.first?.location?.coordinate,
                       let updatedIndex = attractions.firstIndex(where: { $0.id == id }) {
                        let point = MapPoint(coordinate)
                        attractions[updatedIndex].position = point
                        cache[cacheKey] = point
                        persistGeocodeCache(cache)
                    }
                } catch {
                    if Task.isCancelled { return }
                }

                try? await Task.sleep(nanoseconds: geocodeRequestDelayNanoseconds)
            }
        }
    }

    private func walkingPath(through points: [MapPoint]) async -> (path: [MapPoint], failed: Bool) {
        guard points.count > 1 else { return (points, false) }
        var combined: [MapPoint] = []
        var failed = false
        for index in 0..<(points.count - 1) {
            let segment = await walkingSegment(from: points[index], to: points[index + 1])
            if segment.isEmpty {
                failed = true
                combined.append(contentsOf: combined.isEmpty ? [points[index], points[index + 1]] : [points[index + 1]])
            } else {
                combined.append(contentsOf: combined.isEmpty ? segment : Array(segment.dropFirst()))
            }
        }
        return (combined, failed)
    }

    private func walkingSegment(from start: MapPoint, to end: MapPoint) async -> [MapPoint] {
        let request = MKDirections.Request()
        request.source = MKMapItem(placemark: MKPlacemark(coordinate: start.coordinate))
        request.destination = MKMapItem(placemark: MKPlacemark(coordinate: end.coordinate))
        request.transportType = .walking
        do {
            let response = try await MKDirections(request: request).calculate()
            guard let polyline = response.routes.first?.polyline else { return [] }
            var coordinates = Array(repeating: CLLocationCoordinate2D(), count: polyline.pointCount)
            polyline.getCoordinates(&coordinates, range: NSRange(location: 0, length: polyline.pointCount))
            return coordinates.map(MapPoint.init)
        } catch {
            return []
        }
    }

    private func scenicSavedTrailPath(start: MapPoint, end: MapPoint, directPath: [MapPoint]) async -> (path: [MapPoint], trailName: String)? {
        let directMeters = pathDistance(directPath.isEmpty ? [start, end] : directPath)
        guard directMeters > 0 else { return nil }

        let candidates = trails.compactMap { trail -> (Trail, [MapPoint], Double)? in
            let path = trail.routePath.isEmpty ? trail.points : trail.routePath
            guard path.count > 1 else { return nil }
            let entryIndex = nearestIndex(to: start, in: path)
            let exitIndex = nearestIndex(to: end, in: path)
            let segment = routeSegment(path: path, startIndex: entryIndex, endIndex: exitIndex)
            guard segment.count > 1 else { return nil }
            let estimate = distance(start, path[entryIndex]) + pathDistance(segment) + distance(path[exitIndex], end)
            return (trail, segment, estimate)
        }
        .sorted { $0.2 < $1.2 }

        guard let candidate = candidates.first, candidate.2 <= directMeters * 1.65 else { return nil }
        let approach = await walkingPath(through: [start, candidate.1.first ?? start])
        let exit = await walkingPath(through: [candidate.1.last ?? end, end])
        let combined = approach.path + Array(candidate.1.dropFirst()) + Array(exit.path.dropFirst())
        return (combined, candidate.0.name)
    }

    private func applyCachedGeocodes(_ cache: [String: MapPoint]) {
        for index in attractions.indices where attractions[index].position == nil {
            if let cached = cache[attractions[index].id.uuidString] {
                attractions[index].position = cached
            }
        }
    }

    private func geocodeQuery(for address: String) -> String {
        let trimmed = address.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }
        if trimmed.localizedCaseInsensitiveContains("Lexington, MA") {
            return trimmed
        }
        return "\(trimmed), Lexington, MA"
    }

    private func loadTrails() -> [Trail] {
        guard let data = UserDefaults.standard.data(forKey: trailsKey) else { return [] }
        return (try? JSONDecoder.lexington.decode([Trail].self, from: data)) ?? []
    }

    private func persistTrails() {
        if let data = try? JSONEncoder.lexington.encode(trails) {
            UserDefaults.standard.set(data, forKey: trailsKey)
        }
    }

    private func loadAttractions() -> [Attraction] {
        seedAttractions() + loadCustomAttractions()
    }

    private func seedAttractions() -> [Attraction] {
        guard let url = Bundle.main.url(forResource: "attractions", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let seeds = try? JSONDecoder().decode([SeedAttraction].self, from: data) else {
            return []
        }
        return seeds.map { seed in
            Attraction(
                id: UUID(uuidString: "00000000-0000-0000-0000-\(String(format: "%012d", seed.sourceId ?? 0))") ?? UUID(),
                sourceId: seed.sourceId,
                name: seed.name,
                category: seed.category,
                address: seed.address,
                description: seed.description,
                position: nil,
                isCustom: false,
                createdAt: nil
            )
        }
    }

    private func loadCustomAttractions() -> [Attraction] {
        guard let data = UserDefaults.standard.data(forKey: customAttractionsKey) else { return [] }
        return (try? JSONDecoder.lexington.decode([Attraction].self, from: data)) ?? []
    }

    private func persistCustomAttractions() {
        if let data = try? JSONEncoder.lexington.encode(attractions.filter(\.isCustom)) {
            UserDefaults.standard.set(data, forKey: customAttractionsKey)
        }
    }

    private func loadGeocodeCache() -> [String: MapPoint] {
        guard let data = UserDefaults.standard.data(forKey: geocodeCacheKey) else { return [:] }
        return (try? JSONDecoder().decode([String: MapPoint].self, from: data)) ?? [:]
    }

    private func persistGeocodeCache(_ cache: [String: MapPoint]) {
        if let data = try? JSONEncoder().encode(cache) {
            UserDefaults.standard.set(data, forKey: geocodeCacheKey)
        }
    }
}

private extension JSONEncoder {
    static var lexington: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return encoder
    }
}

private extension JSONDecoder {
    static var lexington: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}

private func distance(_ a: MapPoint, _ b: MapPoint) -> Double {
    CLLocation(latitude: a.lat, longitude: a.lng).distance(from: CLLocation(latitude: b.lat, longitude: b.lng))
}

private func pathDistance(_ path: [MapPoint]) -> Double {
    guard path.count > 1 else { return 0 }
    return zip(path, path.dropFirst()).reduce(0) { $0 + distance($1.0, $1.1) }
}

private func nearestIndex(to point: MapPoint, in path: [MapPoint]) -> Int {
    path.enumerated().min { distance(point, $0.element) < distance(point, $1.element) }?.offset ?? 0
}

private func routeSegment(path: [MapPoint], startIndex: Int, endIndex: Int) -> [MapPoint] {
    if startIndex <= endIndex {
        return Array(path[startIndex...endIndex])
    }
    return Array(path[endIndex...startIndex].reversed())
}

