#!/usr/bin/env python3
"""Derive a postcode-centre lookup from ABS ASGS Edition 3 Postal Areas.

Source: https://www.abs.gov.au/.../digital-boundary-files/POA_2021_AUST_GDA2020_SHP.zip
The ABS postal-area boundaries are CC BY 4.0. Coordinates are approximate planar
centroids computed in longitude/latitude, not property coordinates; very large
rural postal areas have lower spatial fidelity.
"""

from __future__ import annotations

import csv
import math
import struct
import sys
from pathlib import Path


def read_dbf(path: Path) -> list[dict[str, str]]:
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 4)[0]
    header_len = struct.unpack_from("<H", data, 8)[0]
    record_len = struct.unpack_from("<H", data, 10)[0]
    fields: list[tuple[str, int, int]] = []
    cursor = 32
    while cursor < header_len and data[cursor] != 0x0D:
        descriptor = data[cursor : cursor + 32]
        name = descriptor[:11].split(b"\0", 1)[0].decode("ascii")
        width = descriptor[16]
        fields.append((name, width, cursor))
        cursor += 32
    rows: list[dict[str, str]] = []
    record_start = header_len
    for idx in range(count):
        start = record_start + idx * record_len
        if data[start] == 0x2A:  # deleted DBF record
            rows.append({})
            continue
        offset = start + 1
        row: dict[str, str] = {}
        for name, width, _ in fields:
            row[name] = data[offset : offset + width].decode("ascii", "ignore").strip()
            offset += width
        rows.append(row)
    return rows


def ring_contribution(points: list[tuple[float, float]]) -> tuple[float, float, float]:
    twice_area = cx = cy = 0.0
    for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]):
        cross = x1 * y2 - x2 * y1
        twice_area += cross
        cx += (x1 + x2) * cross
        cy += (y1 + y2) * cross
    if abs(twice_area) < 1e-14:
        return 0.0, 0.0, 0.0
    area = twice_area / 2.0
    return area, cx / (3.0 * twice_area), cy / (3.0 * twice_area)


def read_shp_centroids(path: Path) -> list[tuple[float, float, float]]:
    data = path.read_bytes()
    out: list[tuple[float, float, float]] = []
    pos = 100
    while pos + 8 <= len(data):
        content_words = struct.unpack_from(">I", data, pos + 4)[0]
        start = pos + 8
        end = start + content_words * 2
        shape_type = struct.unpack_from("<I", data, start)[0]
        if shape_type == 0:
            out.append((math.nan, math.nan, 0.0))
        elif shape_type == 5:  # Polygon
            # 4-byte shape type, 32-byte bbox, part/point counts
            num_parts, num_points = struct.unpack_from("<II", data, start + 36)
            parts_start = start + 44
            point_start = parts_start + 4 * num_parts
            part_offsets = list(struct.unpack_from(f"<{num_parts}I", data, parts_start))
            point_pairs = [struct.unpack_from("<dd", data, point_start + i * 16) for i in range(num_points)]
            part_offsets.append(num_points)
            area_total = cx_total = cy_total = 0.0
            for i in range(num_parts):
                ring = point_pairs[part_offsets[i] : part_offsets[i + 1]]
                area, cx, cy = ring_contribution(ring)
                area_total += area
                cx_total += area * cx
                cy_total += area * cy
            if abs(area_total) < 1e-14:
                out.append((math.nan, math.nan, 0.0))
            else:
                # ABS attributes give land-area km2 in an equal-area projection.
                area_sqkm = 0.0
                out.append((cx_total / area_total, cy_total / area_total, area_sqkm))
        else:
            raise ValueError(f"Unexpected shapefile geometry type {shape_type}")
        pos = end
    return out


def main() -> None:
    base = Path(sys.argv[1])
    output = Path(sys.argv[2])
    module_output = Path(sys.argv[3]) if len(sys.argv) > 3 else None
    dbf = read_dbf(base.with_suffix(".dbf"))
    centroids = read_shp_centroids(base.with_suffix(".shp"))
    if len(dbf) != len(centroids):
        raise ValueError(f"DBF feature count {len(dbf)} does not match SHP {len(centroids)}")
    records: list[tuple[str, float, float, float]] = []
    with output.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["postcode", "latitude", "longitude", "postal_area_sqkm", "source"])
        for row, (lon, lat, _area_sqkm) in zip(dbf, centroids):
            postcode = row.get("POA_CODE21", "")
            if len(postcode) != 4 or not postcode.isdigit() or not math.isfinite(lat + lon):
                continue
            # ANU boundary data sometimes includes external territory / island areas;
            # retain any valid four-digit ABS postal area in PVGIS's global coverage.
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                continue
            try:
                area_sqkm = float(row.get("AREASQKM21", "0"))
            except ValueError:
                area_sqkm = 0.0
            writer.writerow([postcode, f"{lat:.6f}", f"{lon:.6f}", f"{area_sqkm:.4f}", "ABS ASGS Edition 3 Postal Areas 2021 (CC BY 4.0)"])
            records.append((postcode, lat, lon, area_sqkm))
    if module_output:
        with module_output.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write("// Generated from ABS ASGS Edition 3 Postal Areas 2021. CC BY 4.0; see data/abs/ATTRIBUTION.md.\n")
            handle.write("export type PostcodeCentroid = { latitude: number; longitude: number; areaKm2: number };\n")
            handle.write("export const POSTCODE_CENTROIDS: Record<string, PostcodeCentroid> = {\n")
            for postcode, latitude, longitude, area_sqkm in records:
                handle.write(f'  "{postcode}": {{ latitude: {latitude:.6f}, longitude: {longitude:.6f}, areaKm2: {area_sqkm:.4f} }},\n')
            handle.write("};\n")
    print(f"Wrote {len(records)} postcode-area centroids to {output}")
    if module_output:
        print(f"Wrote typed runtime lookup to {module_output}")


if __name__ == "__main__":
    main()
