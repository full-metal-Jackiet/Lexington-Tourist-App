import MapKit
import SwiftUI

#if os(iOS)
struct MapCanvasView: UIViewRepresentable {
    @EnvironmentObject var store: AppStore

    func makeUIView(context: Context) -> MKMapView {
        let mapView = MKMapView()
        mapView.delegate = context.coordinator
        mapView.pointOfInterestFilter = .excludingAll
        mapView.showsUserLocation = false
        mapView.setRegion(
            MKCoordinateRegion(
                center: store.mapCenter,
                span: MKCoordinateSpan(latitudeDelta: 0.11, longitudeDelta: 0.11)
            ),
            animated: false
        )

        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleTap(_:)))
        mapView.addGestureRecognizer(tap)
        return mapView
    }

    func updateUIView(_ mapView: MKMapView, context: Context) {
        context.coordinator.store = store
        mapView.removeOverlays(mapView.overlays)
        mapView.removeAnnotations(mapView.annotations.filter { !($0 is MKUserLocation) })

        for trail in store.trails {
            let path = trail.routePath.isEmpty ? trail.points : trail.routePath
            guard path.count > 1 else { continue }
            let polyline = StyledPolyline(coordinates: path.coordinates, count: path.count)
            polyline.kind = .trail(colorHex: trail.colorHex, selected: trail.id == store.selectedTrailId)
            mapView.addOverlay(polyline)

            if !trail.routeLabel.isEmpty, let middle = path[safe: path.count / 2] {
                mapView.addAnnotation(LabelAnnotation(coordinate: middle.coordinate, title: trail.routeLabel, kind: .route))
            }
        }

        if store.draftRoutePath.count > 1 {
            let polyline = StyledPolyline(coordinates: store.draftRoutePath.coordinates, count: store.draftRoutePath.count)
            polyline.kind = .draft
            mapView.addOverlay(polyline)
        } else if store.draftPoints.count > 1 {
            let polyline = StyledPolyline(coordinates: store.draftPoints.coordinates, count: store.draftPoints.count)
            polyline.kind = .draft
            mapView.addOverlay(polyline)
        }

        for (index, point) in store.draftPoints.enumerated() {
            mapView.addAnnotation(LabelAnnotation(coordinate: point.coordinate, title: "\(index + 1)", kind: .draftPoint, draftIndex: index))
        }

        if store.mode == .walk {
            if store.walkPath.count > 1 {
                let polyline = StyledPolyline(coordinates: store.walkPath.coordinates, count: store.walkPath.count)
                polyline.kind = .walk
                mapView.addOverlay(polyline)
            }
            if let start = store.walkStart {
                mapView.addAnnotation(LabelAnnotation(coordinate: start.coordinate, title: "S", kind: .walkPin))
            }
            for (index, middle) in store.walkMiddle.enumerated() {
                mapView.addAnnotation(LabelAnnotation(coordinate: middle.coordinate, title: "\(index + 1)", kind: .walkPin))
            }
            if let end = store.walkEnd {
                mapView.addAnnotation(LabelAnnotation(coordinate: end.coordinate, title: "E", kind: .walkPin))
            }
        }

        if let draft = store.attractionDraftPosition {
            mapView.addAnnotation(LabelAnnotation(coordinate: draft.coordinate, title: "+", kind: .attractionDraft))
        }

        for attraction in store.visibleAttractions {
            guard let position = attraction.position else { continue }
            let title = attraction.sourceId.map(String.init) ?? "POI"
            mapView.addAnnotation(AttractionAnnotation(coordinate: position.coordinate, title: title, attraction: attraction))
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(store: store)
    }

    final class Coordinator: NSObject, MKMapViewDelegate {
        var store: AppStore

        init(store: AppStore) {
            self.store = store
        }

        @objc func handleTap(_ recognizer: UITapGestureRecognizer) {
            guard let mapView = recognizer.view as? MKMapView, recognizer.state == .ended else { return }
            let point = recognizer.location(in: mapView)
            guard !isAnnotationTap(at: point, in: mapView) else { return }
            let coordinate = mapView.convert(point, toCoordinateFrom: mapView)
            Task { @MainActor in
                store.handleMapTap(coordinate)
            }
        }

        private func isAnnotationTap(at point: CGPoint, in mapView: MKMapView) -> Bool {
            var hitView = mapView.hitTest(point, with: nil)
            while let view = hitView {
                if view is MKAnnotationView { return true }
                hitView = view.superview
            }
            return false
        }

        func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
            guard let polyline = overlay as? StyledPolyline else {
                return MKOverlayRenderer(overlay: overlay)
            }
            let renderer = MKPolylineRenderer(polyline: polyline)
            switch polyline.kind {
            case .trail(let colorHex, let selected):
                renderer.strokeColor = UIColor(hex: colorHex).withAlphaComponent(selected ? 1 : 0.72)
                renderer.lineWidth = selected ? 7 : 4
            case .draft:
                renderer.strokeColor = UIColor.systemOrange
                renderer.lineWidth = 4
                renderer.lineDashPattern = [7, 5]
            case .walk:
                renderer.strokeColor = UIColor.black
                renderer.lineWidth = 5
            }
            renderer.lineCap = .round
            renderer.lineJoin = .round
            return renderer
        }

        func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
            if annotation is MKUserLocation { return nil }

            if let attraction = annotation as? AttractionAnnotation {
                let view = mapView.dequeueReusableAnnotationView(withIdentifier: "attraction") as? MKMarkerAnnotationView
                    ?? MKMarkerAnnotationView(annotation: attraction, reuseIdentifier: "attraction")
                view.annotation = attraction
                view.markerTintColor = .systemRed
                view.glyphText = attraction.attraction.sourceId.map(String.init)
                view.canShowCallout = true
                view.detailCalloutAccessoryView = descriptionLabel(for: attraction.attraction)
                view.rightCalloutAccessoryView = UIButton(type: .detailDisclosure)
                return view
            }

            guard let label = annotation as? LabelAnnotation else { return nil }
            let view = mapView.dequeueReusableAnnotationView(withIdentifier: "label") as? MKMarkerAnnotationView
                ?? MKMarkerAnnotationView(annotation: label, reuseIdentifier: "label")
            view.annotation = label
            view.glyphText = label.title
            view.canShowCallout = false
            switch label.kind {
            case .route:
                view.markerTintColor = UIColor(red: 0.08, green: 0.61, blue: 0.83, alpha: 1)
            case .draftPoint, .attractionDraft:
                view.markerTintColor = .systemOrange
            case .walkPin:
                view.markerTintColor = .black
            }
            return view
        }

        func mapView(_ mapView: MKMapView, didSelect annotation: MKAnnotation) {
            guard let label = annotation as? LabelAnnotation,
                  label.kind == .draftPoint,
                  label.draftIndex == 0 else { return }
            mapView.deselectAnnotation(annotation, animated: false)
            Task { @MainActor in
                store.closeDraftLoop()
            }
        }

        func mapView(_ mapView: MKMapView, annotationView view: MKAnnotationView, calloutAccessoryControlTapped control: UIControl) {
            guard let annotation = view.annotation as? AttractionAnnotation,
                  let url = annotation.attraction.googleMapsURL else { return }
            UIApplication.shared.open(url)
        }

        private func descriptionLabel(for attraction: Attraction) -> UILabel {
            let label = UILabel()
            label.text = attraction.description
            label.font = .preferredFont(forTextStyle: .caption1)
            label.textColor = .secondaryLabel
            label.numberOfLines = 0
            label.lineBreakMode = .byWordWrapping
            label.widthAnchor.constraint(lessThanOrEqualToConstant: 240).isActive = true
            return label
        }
    }
}

final class StyledPolyline: MKPolyline {
    enum Kind {
        case trail(colorHex: String, selected: Bool)
        case draft
        case walk
    }

    var kind: Kind = .draft
}

final class LabelAnnotation: NSObject, MKAnnotation {
    enum Kind {
        case route
        case draftPoint
        case walkPin
        case attractionDraft
    }

    let coordinate: CLLocationCoordinate2D
    let title: String?
    let kind: Kind
    let draftIndex: Int?

    init(coordinate: CLLocationCoordinate2D, title: String, kind: Kind, draftIndex: Int? = nil) {
        self.coordinate = coordinate
        self.title = title
        self.kind = kind
        self.draftIndex = draftIndex
    }
}

final class AttractionAnnotation: NSObject, MKAnnotation {
    let coordinate: CLLocationCoordinate2D
    let title: String?
    let subtitle: String?
    let attraction: Attraction

    init(coordinate: CLLocationCoordinate2D, title: String, attraction: Attraction) {
        self.coordinate = coordinate
        self.title = attraction.displayTitle
        self.subtitle = attraction.category
        self.attraction = attraction
    }
}

private extension UIColor {
    convenience init(hex: String) {
        let sanitized = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: sanitized).scanHexInt64(&value)
        self.init(
            red: CGFloat((value >> 16) & 0xff) / 255,
            green: CGFloat((value >> 8) & 0xff) / 255,
            blue: CGFloat(value & 0xff) / 255,
            alpha: 1
        )
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

private extension Array where Element == MapPoint {
    var coordinates: [CLLocationCoordinate2D] {
        map(\.coordinate)
    }
}
#endif
