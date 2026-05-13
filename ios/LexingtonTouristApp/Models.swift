import Foundation
import MapKit
import SwiftUI

struct MapPoint: Codable, Hashable {
    var lat: Double
    var lng: Double

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: lat, longitude: lng)
    }

    init(lat: Double, lng: Double) {
        self.lat = lat
        self.lng = lng
    }

    init(_ coordinate: CLLocationCoordinate2D) {
        self.lat = coordinate.latitude
        self.lng = coordinate.longitude
    }
}

struct Trail: Codable, Identifiable, Hashable {
    var id: UUID
    var name: String
    var routeLabel: String
    var miles: Double
    var colorHex: String
    var notes: String
    var points: [MapPoint]
    var routePath: [MapPoint]
    var createdAt: Date
}

struct Attraction: Codable, Identifiable, Hashable {
    var id: UUID
    var sourceId: Int?
    var name: String
    var category: String
    var address: String
    var description: String
    var position: MapPoint?
    var isCustom: Bool
    var createdAt: Date?

    var displayTitle: String {
        sourceId.map { "\($0). \(name)" } ?? name
    }

    var googleMapsURL: URL? {
        var components = URLComponents(string: "https://www.google.com/maps/search/")
        let query = [name, address, "Lexington MA"]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: ", ")
        guard !query.isEmpty else { return nil }
        components?.queryItems = [
            URLQueryItem(name: "api", value: "1"),
            URLQueryItem(name: "query", value: query),
        ]
        return components?.url
    }
}

struct SeedAttraction: Codable {
    var sourceId: Int?
    var name: String
    var category: String
    var address: String
    var description: String
}

struct ExportBundle: Codable {
    var trails: [Trail]
    var attractions: [Attraction]
}

enum AppMode: String, CaseIterable {
    case admin = "Admin"
    case walk = "Walk"
}

enum AdminTab: String, CaseIterable {
    case routes = "Routes"
    case addTrail = "Add Trail"
    case addPOI = "Add POI"
    case data = "Data"
}

enum PinMode: String, CaseIterable {
    case start = "Set start"
    case middle = "Add middle"
    case end = "Set end"
}

extension Color {
    init(hex: String) {
        let sanitized = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: sanitized).scanHexInt64(&value)
        let red = Double((value >> 16) & 0xff) / 255
        let green = Double((value >> 8) & 0xff) / 255
        let blue = Double(value & 0xff) / 255
        self.init(red: red, green: green, blue: blue)
    }

    var hexString: String {
        #if os(iOS)
        let uiColor = UIColor(self)
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        var alpha: CGFloat = 0
        uiColor.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
        return String(format: "#%02x%02x%02x", Int(red * 255), Int(green * 255), Int(blue * 255))
        #else
        return "#28745b"
        #endif
    }
}

