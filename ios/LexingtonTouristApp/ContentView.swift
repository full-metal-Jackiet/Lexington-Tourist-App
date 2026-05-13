import MapKit
import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var store: AppStore
    @State private var isPanelHidden = false
    @State private var panelDragOffset: CGFloat = 0

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                mapCanvas

                controlPanel
            }
            .navigationTitle("ACROSS Map")
            .toolbar {
                ToolbarItem(placement: .automatic) {
                    Button("Resolve POIs") {
                        store.geocodeMissingAttractions()
                    }
                }
            }
            .onAppear {
                store.geocodeMissingAttractions()
            }
        }
    }

    private var controlPanel: some View {
        VStack(spacing: 10) {
            panelHandle
            if !isPanelHidden {
                modePicker
                activePanel
            }
        }
        .padding(12)
        .background(.thinMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .padding()
        .offset(y: isPanelHidden ? min(panelDragOffset, 0) : max(panelDragOffset, 0))
        .animation(.snappy(duration: 0.22), value: isPanelHidden)
        .simultaneousGesture(panelDragGesture)
    }

    private var panelHandle: some View {
        Button {
            withAnimation(.snappy(duration: 0.22)) {
                isPanelHidden.toggle()
                panelDragOffset = 0
            }
        } label: {
            VStack(spacing: 6) {
                Capsule()
                    .fill(Color.secondary.opacity(0.45))
                    .frame(width: 44, height: 5)
                Image(systemName: isPanelHidden ? "chevron.up" : "chevron.down")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var panelDragGesture: some Gesture {
        DragGesture(minimumDistance: 16)
            .onChanged { value in
                let vertical = value.translation.height
                let horizontal = abs(value.translation.width)
                guard abs(vertical) > horizontal else { return }
                panelDragOffset = isPanelHidden ? min(vertical, 0) : max(vertical, 0)
            }
            .onEnded { value in
                let vertical = value.translation.height
                let horizontal = abs(value.translation.width)
                guard abs(vertical) > horizontal else {
                    panelDragOffset = 0
                    return
                }

                withAnimation(.snappy(duration: 0.22)) {
                    if vertical > 60 {
                        isPanelHidden = true
                    } else if vertical < -40 {
                        isPanelHidden = false
                    }
                    panelDragOffset = 0
                }
            }
    }

    @ViewBuilder
    private var mapCanvas: some View {
        #if os(iOS)
        MapCanvasView()
            .ignoresSafeArea(edges: .top)
        #else
        Rectangle()
            .fill(Color.gray.opacity(0.15))
        #endif
    }

    private var modePicker: some View {
        Picker("Mode", selection: $store.mode) {
            ForEach(AppMode.allCases, id: \.self) { mode in
                Text(mode.rawValue).tag(mode)
            }
        }
        .pickerStyle(.segmented)
    }

    @ViewBuilder
    private var activePanel: some View {
        if store.mode == .admin {
            AdminPanel()
        } else {
            WalkPanel()
        }
    }
}

struct AdminPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        VStack(spacing: 10) {
            Picker("Admin tool", selection: $store.adminTab) {
                ForEach(AdminTab.allCases, id: \.self) { tab in
                    Text(tab.rawValue).tag(tab)
                }
            }
            .pickerStyle(.segmented)

            Group {
                switch store.adminTab {
                case .routes:
                    RoutesPanel()
                case .addTrail:
                    AddTrailPanel()
                case .addPOI:
                    AddAttractionPanel()
                case .data:
                    DataPanel()
                }
            }
        }
    }
}

struct RoutesPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Traced Routes")
                    .font(.headline)
                Spacer()
                Text("\(store.trails.count) traced")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    if store.trails.isEmpty {
                        Text("No traced routes yet.")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(store.trails) { trail in
                        TrailCard(trail: trail, isSelected: store.selectedTrailId == trail.id) {
                            store.selectedTrailId = trail.id
                        }
                    }
                }
            }

            if let trail = store.selectedTrail {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(trail.name)
                            .font(.subheadline.weight(.bold))
                        Text(trail.notes.isEmpty ? "No notes added." : trail.notes)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button(role: .destructive) {
                        store.deleteSelectedTrail()
                    } label: {
                        Image(systemName: "trash")
                    }
                }
            }
        }
    }
}

struct TrailCard: View {
    let trail: Trail
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 4) {
                Text(trail.routeLabel.isEmpty ? trail.name : "\(trail.routeLabel) - \(trail.name)")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text(trail.notes.isEmpty ? "\(trail.points.count) map points" : trail.notes)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .frame(width: 210, alignment: .leading)
            .padding(10)
            .background(isSelected ? Color.green.opacity(0.16) : cardBackground)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private var cardBackground: Color {
        #if os(iOS)
        Color(uiColor: .secondarySystemBackground)
        #else
        Color.gray.opacity(0.12)
        #endif
    }
}

struct AddTrailPanel: View {
    @EnvironmentObject private var store: AppStore
    @State private var showingReference = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Trace Route")
                        .font(.headline)
                    Spacer()
                    Text("\(store.draftPoints.count) points")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }

                TextField("Route name", text: $store.trailName)
                    .textFieldStyle(.roundedBorder)

                HStack {
                    Picker("ACROSS label", selection: $store.trailLabel) {
                        ForEach(store.routeLabels, id: \.self) { label in
                            Text(label).tag(label)
                        }
                    }
                    .pickerStyle(.menu)

                    mileageField

                    ColorPicker("", selection: $store.trailColor)
                        .labelsHidden()
                }

                TextField("Optional trail details", text: $store.trailNotes, axis: .vertical)
                    .textFieldStyle(.roundedBorder)
                    .lineLimit(2...4)

                HStack {
                    Button {
                        store.saveDraftTrail()
                    } label: {
                        Label("Save", systemImage: "checkmark.circle")
                    }
                    .buttonStyle(.borderedProminent)

                    Button {
                        store.clearDraft()
                    } label: {
                        Label("Clear", systemImage: "xmark.circle")
                    }
                    .buttonStyle(.bordered)

                    Button {
                        showingReference = true
                    } label: {
                        Label("PDF", systemImage: "map")
                    }
                    .buttonStyle(.bordered)
                }

                Text(store.draftStatus.isEmpty ? "Tap the map to add waypoints. Tap point 1 to close a loop." : store.draftStatus)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxHeight: 260)
        .sheet(isPresented: $showingReference) {
            ReferenceMapView()
        }
    }

    @ViewBuilder
    private var mileageField: some View {
        #if os(iOS)
        TextField("mi", text: $store.trailMiles)
            .keyboardType(.decimalPad)
            .textFieldStyle(.roundedBorder)
            .frame(width: 80)
        #else
        TextField("mi", text: $store.trailMiles)
            .textFieldStyle(.roundedBorder)
            .frame(width: 80)
        #endif
    }
}

struct AddAttractionPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("New Attraction")
                        .font(.headline)
                    Spacer()
                    Text(store.attractionDraftPosition == nil ? "No pin" : "Pin set")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }

                TextField("Name", text: $store.attractionName)
                    .textFieldStyle(.roundedBorder)

                Picker("Category", selection: $store.attractionCategory) {
                    ForEach(store.categories, id: \.self) { category in
                        Text(category).tag(category)
                    }
                }
                .pickerStyle(.menu)

                TextField("Address", text: $store.attractionAddress)
                    .textFieldStyle(.roundedBorder)

                TextField("Short description", text: $store.attractionDescription, axis: .vertical)
                    .textFieldStyle(.roundedBorder)
                    .lineLimit(2...4)

                HStack {
                    Button {
                        store.startAttractionPlacement()
                    } label: {
                        Label(store.isPlacingAttraction ? "Tap Map" : "Place Pin", systemImage: "mappin.and.ellipse")
                    }
                    .buttonStyle(.bordered)

                    Button {
                        store.saveAttraction()
                    } label: {
                        Label("Save", systemImage: "checkmark.circle")
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
        }
        .frame(maxHeight: 260)
    }
}

struct AttractionsPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Attractions")
                    .font(.headline)
                Spacer()
                Toggle("Map", isOn: $store.showAttractions)
                    .labelsHidden()
                Text("\(store.filteredAttractions.count) shown")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
            }

            TextField("Search attractions", text: $store.attractionSearch)
                .textFieldStyle(.roundedBorder)

            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 8) {
                    ForEach(store.filteredAttractions) { place in
                        AttractionCard(place: place)
                    }
                }
            }
        }
    }

}

struct AttractionCard: View {
    let place: Attraction

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(place.displayTitle)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
            Text(place.description)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)

            HStack(spacing: 8) {
                Text(place.isCustom ? "\(place.category) / saved" : place.category)
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                    .textCase(.uppercase)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(tagBackground)
                    .clipShape(Capsule())

                Spacer(minLength: 8)

                if let url = place.googleMapsURL {
                    Link(destination: url) {
                        Label("Google Maps", systemImage: "map")
                            .font(.caption.weight(.semibold))
                    }
                }
            }
        }
        .frame(width: 250, alignment: .leading)
        .padding(10)
        .background(cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
    }

    private var cardBackground: Color {
        #if os(iOS)
        Color(uiColor: .secondarySystemBackground)
        #else
        Color.gray.opacity(0.12)
        #endif
    }

    private var tagBackground: Color {
        #if os(iOS)
        Color(uiColor: .tertiarySystemFill)
        #else
        Color.gray.opacity(0.18)
        #endif
    }
}

struct WalkPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Plan Walk")
                    .font(.headline)
                Spacer()
                Toggle("Prefer saved trails", isOn: $store.preferSavedTrails)
                    .font(.caption)
                    .onChange(of: store.preferSavedTrails) {
                        store.routeWalk()
                    }
            }

            Picker("Pin mode", selection: $store.pinMode) {
                ForEach(PinMode.allCases, id: \.self) { mode in
                    Text(mode.rawValue).tag(mode)
                }
            }
            .pickerStyle(.segmented)

            HStack {
                Button {
                    store.routeWalk()
                } label: {
                    Label("Route", systemImage: "point.topleft.down.curvedto.point.bottomright.up")
                }
                .buttonStyle(.borderedProminent)

                Button {
                    store.clearWalkPins()
                } label: {
                    Label("Clear", systemImage: "xmark.circle")
                }
                .buttonStyle(.bordered)
            }

            Text(store.walkStatus)
                .font(.caption)
                .foregroundStyle(.secondary)

            AttractionsPanel()
        }
    }
}

struct DataPanel: View {
    @EnvironmentObject private var store: AppStore

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Local JSON")
                .font(.headline)

            HStack {
                Button {
                    store.exportData()
                } label: {
                    Label("Export", systemImage: "square.and.arrow.up")
                }
                .buttonStyle(.bordered)

                Button {
                    store.importData()
                } label: {
                    Label("Import", systemImage: "square.and.arrow.down")
                }
                .buttonStyle(.bordered)

                Button(role: .destructive) {
                    store.clearAll()
                } label: {
                    Label("Clear All", systemImage: "trash")
                }
                .buttonStyle(.bordered)
            }

            TextEditor(text: $store.importExportText)
                .font(.system(.caption, design: .monospaced))
                .frame(height: 150)
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(Color.secondary.opacity(0.3))
                )
        }
    }
}

struct ReferenceMapView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView([.horizontal, .vertical]) {
                Image("across-map-2026")
                    .resizable()
                    .scaledToFit()
                    .padding()
            }
            .navigationTitle("PDF Reference")
            .toolbar {
                ToolbarItem(placement: .automatic) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
        }
    }
}
