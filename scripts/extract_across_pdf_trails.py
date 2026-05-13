#!/usr/bin/env python3
import json
import math
import re
import zlib
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PDF_PATH = ROOT / "map-trails-extractor" / "ACROSS%20Lexington%20Map%20Only%202026%20-%20Tagged.pdf"
ATTRACTIONS_JS_PATH = ROOT / "browser" / "attraction-data.js"
OUTPUT_JSON = ROOT / "browser" / "extracted-trails.json"
OUTPUT_JS = ROOT / "browser" / "trail-data.js"

PAGE_BBOX = (28.8, 14.775, 1605.6, 1245.975)
PAGE_GPTS = [
    (42.49351, -71.24044),  # left, top
    (42.44898, -71.30092),  # left, bottom
    (42.39163, -71.22395),  # right, bottom
    (42.43612, -71.16347),  # right, top
]

ROUTE_LAYER_RULES = {
    ("ACROSS Lexington", (0.067, 0.616, 0.851), 3.0): ("ACROSS route segment", "#119dd9", "ACROSS Routes"),
    ("Battle Road", (0.749, 0.09, 0.11), 3.0): ("Battle Road Trail", "#bf171c", "Battle Road Trail"),
    ("Battle Road and other", (0.749, 0.09, 0.11), 1.1): ("Battle Road connector", "#bf171c", "Battle Road Trail"),
    ("Local Routes", (1.0, 0.0, 0.0), 1.5): ("Red Marked Trail", "#e3312d", "Red Marked Trail"),
    ("Local Routes", (1.0, 1.0, 0.0), 1.5): ("Yellow Marked Trail", "#e2c900", "Yellow Marked Trail"),
    ("Regional Routes", (0.0, 0.0, 1.0), 3.0): ("Minuteman Bikeway", "#2344d8", "Minuteman Bikeway"),
    ("Regional Routes", (0.407, 0.61, 0.0), 3.0): ("Western Greenway", "#689c00", "Western Greenway"),
    ("Regional Routes", (1.0, 0.588, 0.588), 3.0): ("Metropolitan Bike Path", "#ff9696", "Metropolitan Bike Path"),
    ("Regional Routes", (1.0, 0.82, 0.0), 3.0): ("Regional route", "#ffd100", "Regional Route"),
    ("Other Trail", (0.0, 0.694, 0.0), 1.5): ("Other Trail", "#00b100", "Other Trail"),
}

ACROSS_ROUTE_CATALOG = [
    ("Battle Road", 5.1),
    ("A", 5.3),
    ("B", 4.5),
    ("C", 2.5),
    ("D", 3.5),
    ("E", 4.3),
    ("F", 1.7),
    ("G", 2.8),
    ("H", 3.8),
    ("J", 1.7),
    ("K", 1.8),
    ("L", 4.4),
    ("M", 3.3),
    ("N", 3.7),
    ("O", 3.0),
    ("P", 3.4),
    ("Q", 3.7),
]

OPEN_SPACE_CATEGORIES = [
    "Open Space",
    "State Reservation",
    "National Park",
    "Agricultural",
    "Other Municipality",
    "Lexington Conservation",
    "Lexington Other",
    "Private",
    "Recreation / School",
    "Water",
    "Other Information",
]

MARKED_TRAIL_LABELS = [
    "ACROSS Routes",
    "Western Greenway",
    "Battle Road Trail",
    "Minuteman Bikeway",
    "Metropolitan Bike Path",
    "Yellow Marked Trail",
    "Red Marked Trail",
    "Other Trail",
    "Street",
]

POI_LEGEND_LABELS = [
    "Wayfinding Maps",
    "Restrooms",
    "Visitors Center",
    "Cary Library",
    "Center Playground",
    "Lincoln Park",
    "DPW",
    "Community Center",
]

EXPORTED_ROUTE_LABELS = set(MARKED_TRAIL_LABELS) | {"Regional Route"}


def decode_pdf_objects(pdf_bytes):
    objects = {}
    streams = {}
    stream_dicts = {}
    for match in re.finditer(rb"(\d+)\s+0\s+obj\s*(.*?)\s*endobj", pdf_bytes, re.S):
        objects[int(match.group(1))] = match.group(2)

    for match in re.finditer(rb"(\d+)\s+0\s+obj\s*<<(.*?)>>\s*stream\r?\n", pdf_bytes, re.S):
        obj_id = int(match.group(1))
        stream_dict = match.group(2)
        start = match.end()
        end = pdf_bytes.find(b"endstream", start)
        raw = pdf_bytes[start:end].rstrip(b"\r\n")
        stream_dicts[obj_id] = stream_dict
        if b"FlateDecode" in stream_dict:
            try:
                streams[obj_id] = zlib.decompress(raw)
            except zlib.error:
                pass

    for obj_id, decoded in list(streams.items()):
        stream_dict = stream_dicts.get(obj_id, b"")
        if b"/Type/ObjStm" not in stream_dict:
            continue
        first = int(re.search(rb"/First\s+(\d+)", stream_dict).group(1))
        count = int(re.search(rb"/N\s+(\d+)", stream_dict).group(1))
        header = decoded[:first].strip().split()
        pairs = [(int(header[i]), int(header[i + 1])) for i in range(0, 2 * count, 2)]
        for index, (nested_id, offset) in enumerate(pairs):
            next_offset = pairs[index + 1][1] if index + 1 < len(pairs) else len(decoded) - first
            objects[nested_id] = decoded[first + offset:first + next_offset]

    return objects, streams, stream_dicts


def pdf_layer_name(raw):
    if raw.startswith(b"\xfe\xff"):
        return raw[2:].decode("utf-16-be", "replace")
    return raw.decode("latin1", "replace")


def layer_map(objects, stream_dict):
    match = re.search(rb"/Properties<<(.*?)>>/XObject", stream_dict, re.S)
    if not match:
        return {}
    layers = {}
    for mc, obj_id in re.findall(rb"/(MC\d+)\s+(\d+)\s+0\s+R", match.group(1)):
        body = objects.get(int(obj_id), b"")
        name = re.search(rb"/Name\((.*?)\)", body, re.S)
        if name:
            layers[mc.decode()] = pdf_layer_name(name.group(1))
    return layers


def matmul(left, right):
    a, b, c, d, e, f = left
    g, h, i, j, k, l = right
    return (
        a * g + c * h,
        b * g + d * h,
        a * i + c * j,
        b * i + d * j,
        a * k + c * l + e,
        b * k + d * l + f,
    )


def transform_point(matrix, x, y):
    a, b, c, d, e, f = matrix
    return (a * x + c * y + e, b * x + d * y + f)


def load_app_attractions():
    text = ATTRACTIONS_JS_PATH.read_text()
    match = re.search(r"window\.LEXINGTON_ATTRACTIONS\s*=\s*(\[.*?\]);", text, re.S)
    if not match:
        return []
    jsonish = re.sub(r"([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:", r'\1"\2":', match.group(1))
    jsonish = re.sub(r",\s*([}\]])", r"\1", jsonish)
    return json.loads(jsonish)


def tokenize_content(decoded):
    text = decoded.decode("latin1", "ignore")
    text = re.sub(r"\([^\\()]*(?:\\.[^\\()]*)*\)", " ", text)
    text = re.sub(r"<[0-9A-Fa-f\s]+>", " ", text)
    return re.findall(r"/[A-Za-z0-9_]+|-?\d*\.\d+|-?\d+|[A-Za-z][A-Za-z0-9*]*|\[|\]|<<|>>", text)


def extract_paths(decoded, layers):
    operators = set("q Q cm m l c v y h re S s f f* B B* b b* n w RG rg G g BDC EMC Do W W* BT ET Tj TJ Tf Td Tm Tr Tz TL gs".split())
    paths = []
    stack = []
    graphics_stack = []
    layer_stack = []
    ctm = (1, 0, 0, 1, 0, 0)
    stroke = (0, 0, 0)
    fill = (0, 0, 0)
    line_width = 1
    current_layer = None
    current_path = []

    def is_number(token):
        return re.fullmatch(r"-?\d*\.\d+|-?\d+", token)

    def flush(kind):
        nonlocal current_path
        if current_path:
            paths.append({
                "layer": current_layer,
                "stroke": stroke,
                "fill": fill,
                "line_width": line_width,
                "kind": kind,
                "path": current_path[:],
            })
        current_path = []

    for token in tokenize_content(decoded):
        if token not in operators:
            if is_number(token) or token.startswith("/"):
                stack.append(token)
            continue

        if token == "q":
            graphics_stack.append((ctm, stroke, fill, line_width, current_path[:], current_layer))
            current_path = []
        elif token == "Q":
            if graphics_stack:
                ctm, stroke, fill, line_width, current_path, current_layer = graphics_stack.pop()
        elif token == "cm" and len(stack) >= 6:
            values = tuple(map(float, stack[-6:]))
            del stack[-6:]
            ctm = matmul(ctm, values)
        elif token == "RG" and len(stack) >= 3:
            stroke = tuple(map(float, stack[-3:]))
            del stack[-3:]
        elif token == "rg" and len(stack) >= 3:
            fill = tuple(map(float, stack[-3:]))
            del stack[-3:]
        elif token == "w" and stack:
            line_width = float(stack.pop())
        elif token == "m" and len(stack) >= 2:
            y = float(stack.pop())
            x = float(stack.pop())
            current_path.append(("M", transform_point(ctm, x, y)))
        elif token == "l" and len(stack) >= 2:
            y = float(stack.pop())
            x = float(stack.pop())
            current_path.append(("L", transform_point(ctm, x, y)))
        elif token == "c" and len(stack) >= 6:
            values = list(map(float, stack[-6:]))
            del stack[-6:]
            current_path.append(("C", [transform_point(ctm, values[index], values[index + 1]) for index in range(0, 6, 2)]))
        elif token == "v" and len(stack) >= 4:
            values = list(map(float, stack[-4:]))
            del stack[-4:]
            current_path.append(("C", [None, transform_point(ctm, values[0], values[1]), transform_point(ctm, values[2], values[3])]))
        elif token == "y" and len(stack) >= 4:
            values = list(map(float, stack[-4:]))
            del stack[-4:]
            end = transform_point(ctm, values[2], values[3])
            current_path.append(("C", [transform_point(ctm, values[0], values[1]), end, end]))
        elif token == "re" and len(stack) >= 4:
            height = float(stack.pop())
            width = float(stack.pop())
            y = float(stack.pop())
            x = float(stack.pop())
            current_path += [
                ("M", transform_point(ctm, x, y)),
                ("L", transform_point(ctm, x + width, y)),
                ("L", transform_point(ctm, x + width, y + height)),
                ("L", transform_point(ctm, x, y + height)),
                ("Z", None),
            ]
        elif token in ("S", "s"):
            flush("stroke")
        elif token in ("B", "B*", "b", "b*"):
            flush("both")
        elif token in ("f", "f*"):
            flush("fill")
        elif token == "n":
            current_path = []
        elif token == "BDC":
            marker = next((item[1:] for item in reversed(stack) if isinstance(item, str) and item.startswith("/MC")), None)
            layer_stack.append(current_layer)
            if marker in layers:
                current_layer = layers[marker]
            stack = []
        elif token == "EMC":
            current_layer = layer_stack.pop() if layer_stack else None
            stack = []
        else:
            stack = []

    return paths


def mercator(lat, lng):
    siny = math.sin(math.radians(lat))
    siny = min(max(siny, -0.9999), 0.9999)
    return (
        256 * (0.5 + lng / 360),
        256 * (0.5 - math.log((1 + siny) / (1 - siny)) / (4 * math.pi)),
    )


def inverse_mercator(x, y):
    lng = (x / 256 - 0.5) * 360
    n = math.pi - (2 * math.pi * y) / 256
    lat = math.degrees(math.atan(0.5 * (math.exp(n) - math.exp(-n))))
    return {"lat": round(lat, 7), "lng": round(lng, 7)}


def solve_homography(src, dst):
    rows = []
    values = []
    for (x, y), (u, v) in zip(src, dst):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        values.append(u)
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        values.append(v)

    normal = [[0] * 8 for _ in range(8)]
    rhs = [0] * 8
    for row, value in zip(rows, values):
        for i in range(8):
            rhs[i] += row[i] * value
            for j in range(8):
                normal[i][j] += row[i] * row[j]
    solution = gaussian_solve(normal, rhs)
    return [
        [solution[0], solution[1], solution[2]],
        [solution[3], solution[4], solution[5]],
        [solution[6], solution[7], 1],
    ]


def gaussian_solve(matrix, vector):
    size = len(vector)
    augmented = [row[:] + [vector[index]] for index, row in enumerate(matrix)]
    for col in range(size):
        pivot = max(range(col, size), key=lambda row: abs(augmented[row][col]))
        if abs(augmented[pivot][col]) < 1e-12:
            raise ValueError("singular homography")
        augmented[col], augmented[pivot] = augmented[pivot], augmented[col]
        pivot_value = augmented[col][col]
        for cursor in range(col, size + 1):
            augmented[col][cursor] /= pivot_value
        for row in range(size):
            if row == col:
                continue
            factor = augmented[row][col]
            for cursor in range(col, size + 1):
                augmented[row][cursor] -= factor * augmented[col][cursor]
    return [row[size] for row in augmented]


def apply_homography(matrix, point):
    x, y = point
    denominator = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2]
    return (
        (matrix[0][0] * x + matrix[0][1] * y + matrix[0][2]) / denominator,
        (matrix[1][0] * x + matrix[1][1] * y + matrix[1][2]) / denominator,
    )


def bezier(p0, p1, p2, p3, steps=8):
    points = []
    for index in range(1, steps + 1):
        t = index / steps
        mt = 1 - t
        points.append((
            mt ** 3 * p0[0] + 3 * mt ** 2 * t * p1[0] + 3 * mt * t ** 2 * p2[0] + t ** 3 * p3[0],
            mt ** 3 * p0[1] + 3 * mt ** 2 * t * p1[1] + 3 * mt * t ** 2 * p2[1] + t ** 3 * p3[1],
        ))
    return points


def path_to_points(path):
    points = []
    current = None
    for op, payload in path:
        if op in ("M", "L"):
            current = payload
            points.append(payload)
        elif op == "C" and current:
            c1, c2, end = payload
            if c1 is None:
                c1 = current
            points.extend(bezier(current, c1, c2, end))
            current = end
    return dedupe_points(points, 0.05)


def dedupe_points(points, tolerance):
    result = []
    for point in points:
        if not result or distance(result[-1], point) > tolerance:
            result.append(point)
    return result


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def path_length(points):
    return sum(distance(a, b) for a, b in zip(points, points[1:]))


def round_key(point, tolerance):
    return (round(point[0] / tolerance), round(point[1] / tolerance))


def merge_polylines(lines, endpoint_tolerance=3.0):
    lines = [line[:] for line in lines if len(line) >= 2 and path_length(line) >= 4]
    changed = True
    while changed:
        changed = False
        buckets = defaultdict(list)
        for index, line in enumerate(lines):
            buckets[round_key(line[0], endpoint_tolerance)].append((index, "start"))
            buckets[round_key(line[-1], endpoint_tolerance)].append((index, "end"))
        for bucket in list(buckets.values()):
            if len(bucket) < 2:
                continue
            first_index, first_end = bucket[0]
            second_index, second_end = next(((i, e) for i, e in bucket[1:] if i != first_index), (None, None))
            if second_index is None:
                continue
            a = lines[first_index]
            b = lines[second_index]
            if first_end == "start":
                a = list(reversed(a))
            if second_end == "end":
                b = list(reversed(b))
            merged = dedupe_points(a + b, 0.15)
            keep = min(first_index, second_index)
            drop = max(first_index, second_index)
            lines[keep] = merged
            lines.pop(drop)
            changed = True
            break
    return lines


def simplify(points, min_spacing=8.0):
    if len(points) <= 2:
        return points
    result = [points[0]]
    carried = 0
    for start, end in zip(points, points[1:]):
        carried += distance(start, end)
        if carried >= min_spacing:
            result.append(end)
            carried = 0
    if result[-1] != points[-1]:
        result.append(points[-1])
    return result


def perpendicular_distance(point, start, end):
    if start == end:
        return distance(point, start)
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    numerator = abs(dy * point[0] - dx * point[1] + end[0] * start[1] - end[1] * start[0])
    return numerator / math.hypot(dx, dy)


def rdp_indexes(points, tolerance):
    if len(points) <= 2:
        return {0, len(points) - 1}
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        if end <= start + 1:
            continue
        farthest_index = None
        farthest_distance = -1
        for index in range(start + 1, end):
            candidate_distance = perpendicular_distance(points[index], points[start], points[end])
            if candidate_distance > farthest_distance:
                farthest_distance = candidate_distance
                farthest_index = index
        if farthest_index is not None and farthest_distance > tolerance:
            keep.add(farthest_index)
            stack.append((start, farthest_index))
            stack.append((farthest_index, end))
    return keep


def turn_angle(previous, current, next_point):
    a = (previous[0] - current[0], previous[1] - current[1])
    b = (next_point[0] - current[0], next_point[1] - current[1])
    length_a = math.hypot(*a)
    length_b = math.hypot(*b)
    if length_a == 0 or length_b == 0:
        return 0
    cosine = max(-1, min(1, (a[0] * b[0] + a[1] * b[1]) / (length_a * length_b)))
    return math.degrees(math.acos(cosine))


def anchored_simplify(points, anchors=None, tolerance=3.0, turn_threshold=28, min_spacing=4.0, max_between_anchors=3):
    if len(points) <= 2:
        return points
    base_anchors = set(anchors or ())
    base_anchors.update({0, len(points) - 1})

    candidate_scores = defaultdict(float)
    for index in range(1, len(points) - 1):
        angle = turn_angle(points[index - 1], points[index], points[index + 1])
        if angle <= 180 - turn_threshold:
            candidate_scores[index] = max(candidate_scores[index], 180 - angle)

    keep = set(base_anchors)
    sorted_anchors = sorted(base_anchors)
    for start, end in zip(sorted_anchors, sorted_anchors[1:]):
        if end <= start + 1:
            continue
        segment = points[start:end + 1]
        for offset in rdp_indexes(segment, tolerance):
            index = start + offset
            if index in (start, end):
                continue
            candidate_scores[index] = max(
                candidate_scores[index],
                perpendicular_distance(points[index], points[start], points[end]),
            )

        candidates = [
            index for index in range(start + 1, end)
            if index in candidate_scores and distance(points[start], points[index]) >= min_spacing and distance(points[index], points[end]) >= min_spacing
        ]
        selected = sorted(candidates, key=lambda index: candidate_scores[index], reverse=True)[:max_between_anchors]
        keep.update(selected)

    simplified = []
    last_kept = None
    for index in sorted(keep):
        if last_kept is None or index in base_anchors or distance(points[last_kept], points[index]) >= min_spacing:
            simplified.append(points[index])
            last_kept = index
    if simplified[-1] != points[-1]:
        simplified.append(points[-1])
    return dedupe_points(simplified, 0.15)


def endpoint_anchor_indexes(lines, endpoint_tolerance=5.0):
    endpoints = []
    for line_index, line in enumerate(lines):
        if not line:
            continue
        endpoints.append((line_index, line[0]))
        endpoints.append((line_index, line[-1]))

    anchors_by_line = defaultdict(set)
    for line_index, line in enumerate(lines):
        anchors_by_line[line_index].update({0, len(line) - 1})
        for endpoint_line_index, endpoint in endpoints:
            if endpoint_line_index == line_index:
                continue
            nearest = min(range(len(line)), key=lambda index: distance(line[index], endpoint))
            if distance(line[nearest], endpoint) <= endpoint_tolerance:
                anchors_by_line[line_index].add(nearest)
    return anchors_by_line


def meters_between(a, b):
    radius = 6371000
    lat1, lat2 = math.radians(a["lat"]), math.radians(b["lat"])
    dlat = lat2 - lat1
    dlng = math.radians(b["lng"] - a["lng"])
    value = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * radius * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def miles(points):
    meters = sum(meters_between(a, b) for a, b in zip(points, points[1:]))
    return round(meters / 1609.344, 2)


def main():
    objects, streams, stream_dicts = decode_pdf_objects(PDF_PATH.read_bytes())
    layers = layer_map(objects, stream_dicts[7])
    paths = extract_paths(streams[7], layers)

    left, bottom, right, top = PAGE_BBOX
    src = [(left, top), (left, bottom), (right, bottom), (right, top)]
    dst = [mercator(lat, lng) for lat, lng in PAGE_GPTS]
    page_to_world = solve_homography(src, dst)

    grouped = defaultdict(list)
    for item in paths:
        if item["kind"] not in ("stroke", "both"):
            continue
        color = tuple(round(value, 3) for value in item["stroke"])
        key = (item["layer"], color, round(item["line_width"], 3))
        if key not in ROUTE_LAYER_RULES:
            continue
        points = path_to_points(item["path"])
        points = [point for point in points if left - 5 <= point[0] <= right + 5 and bottom - 5 <= point[1] <= top + 5]
        if len(points) >= 2:
            grouped[key].append(points)

    trails = []
    for key, lines in grouped.items():
        name_prefix, color_hex, route_label = ROUTE_LAYER_RULES[key]
        if route_label not in EXPORTED_ROUTE_LABELS:
            continue
        merged = sorted(merge_polylines(lines), key=path_length, reverse=True)
        spaced = [simplify(page_points, min_spacing=8.0) for page_points in merged]
        anchors_by_line = endpoint_anchor_indexes(spaced)
        for index, page_points in enumerate(spaced, start=1):
            page_points = anchored_simplify(page_points, anchors_by_line.get(index - 1), tolerance=3.25)
            latlngs = [inverse_mercator(*apply_homography(page_to_world, point)) for point in page_points]
            latlngs = [
                point for point in latlngs
                if 42.38 <= point["lat"] <= 42.51 and -71.31 <= point["lng"] <= -71.15
            ]
            if len(latlngs) < 2:
                continue
            trail_miles = miles(latlngs)
            if trail_miles < 0.03:
                continue
            route_name = f"{name_prefix} {index}" if len(merged) > 1 else name_prefix
            trail_id = re.sub(r"[^a-z0-9]+", "-", f"{route_name}-{color_hex}".lower()).strip("-")
            trails.append({
                "id": trail_id,
                "name": route_name,
                "routeLabel": "",
                "category": route_label,
                "miles": trail_miles,
                "color": color_hex,
                "notes": (
                    "Vector-extracted from the georeferenced ACROSS Lexington Map Only 2026 PDF. "
                    "ACROSS route letters and mileages are listed in routeCatalog; the PDF vector paths "
                    "do not encode which blue segment belongs to each lettered route."
                ),
                "points": latlngs,
                "routePath": [],
                "isSeed": True,
                "createdAt": "2026-05-12T00:00:00.000Z",
            })

    trails.sort(key=lambda trail: (trail["routeLabel"], trail["name"]))
    attractions = load_app_attractions()
    payload = {
        "trails": trails,
        "attractions": attractions,
        "routeCatalog": [
            {"label": label, "miles": miles_value}
            for label, miles_value in ACROSS_ROUTE_CATALOG
        ],
        "markedTrailLabels": MARKED_TRAIL_LABELS,
        "openSpaceCategories": OPEN_SPACE_CATEGORIES,
        "poiLegendLabels": POI_LEGEND_LABELS,
    }
    OUTPUT_JSON.write_text(json.dumps(payload, indent=2) + "\n")

    labels = [
        "Battle Road", "A", "B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "O", "P", "Q",
        "AB", "AE", "AG", "AN", "AP", "BE", "BH", "BL", "BM", "CD", "CJ", "EF", "EP", "HM", "JK",
        "JL", "JQ", "KQ", "LM", "LO", "LQ", "MO", "NP", "OQ", *MARKED_TRAIL_LABELS,
    ]
    OUTPUT_JS.write_text(
        "const SANDBOX_MAP = {\n"
        '  storageKey: "lexington-trail-sandbox-google-v2",\n'
        '  resetCustomTrailsOnceKey: "lexington-custom-trails-cleared-verified-tracing-v1",\n'
        '  resetSeedOverridesOnceKey: "lexington-seed-overrides-cleared-simplified-v2",\n'
        '  seedGeometryVersion: "simplified-routes-v2",\n'
        "  center: {\n"
        "    lat: 42.4473,\n"
        "    lng: -71.2245,\n"
        "  },\n"
        "  defaultZoom: 13,\n"
        "};\n\n"
        f"window.ACROSS_LEXINGTON_TRAILS = {json.dumps(trails, indent=2)};\n\n"
        f"window.ACROSS_ROUTE_LABEL_OPTIONS = {json.dumps(labels, indent=2)};\n",
    )
    print(f"Wrote {len(trails)} trails to {OUTPUT_JSON.relative_to(ROOT)} and {OUTPUT_JS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
