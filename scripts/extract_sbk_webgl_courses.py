#!/usr/bin/env python3
"""Extracts all 10 courses, minimaps, pickups, coins, characters, and boards from snowboardkids-decomp + ROM
into compact WebGL-ready JSON files under public/games/snowboard-kids/."""

from __future__ import annotations

import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent.parent
DECOMP = ROOT / "games/snowboard-kids-n64/snowboardkids-decomp"
ROM_PATH = ROOT / "games/snowboard-kids-n64/rom/snowboardkids.us.n64"
OUT_DIR = ROOT / "public/games/snowboard-kids"
COURSES_OUT = OUT_DIR / "courses"

sys.path.insert(0, str(DECOMP))
from tools.huffman_asset import decompress_huffman_asset  # noqa: E402
from tools.sk1_to_sk2_course import PICKUP_INDICES, parse_surface_data  # noqa: E402

SCALE = 0.1  # 1 N64 surface unit -> 0.1 WebGL meters (Rookie Mountain ~739m, width 12–25m)
FIXED_TO_SURFACE = 1.0 / 131072.0  # Fixed-point 17-bit shift to surface coordinates

# Orden oficial para presentar las pistas al docente y estudiantes
COURSE_DISPLAY_META = {
    9: {
        "key": "rookie_mountain",
        "legacyAliases": ["snow_land", "rookie_mountain"],
        "name": "Rookie Mountain",
        "subtitle": "Nieve Clásica · Ideal para empezar",
        "biome": "alpine_day",
        "difficultyStars": 1,
        "skyTop": "#38bdf8",
        "skyBottom": "#e0f2fe",
        "fogColor": "#bae6fd",
        "fogDensity": 0.0014,
        "roadColor": "#f8fafc",
        "roadAccent": "#93c5fd",
        "bankColor": "#475569",
        "valleyColor": "#e2f2fe",
        "defaultLaps": 2,
    },
    0: {
        "key": "big_snowman",
        "legacyAliases": ["big_snowman"],
        "name": "Big Snowman",
        "subtitle": "Pista larga de montaña y muñeco gigante",
        "biome": "snowman",
        "difficultyStars": 2,
        "skyTop": "#2563eb",
        "skyBottom": "#dbeafe",
        "fogColor": "#c7e2ff",
        "fogDensity": 0.0013,
        "roadColor": "#f8fbff",
        "roadAccent": "#60a5fa",
        "bankColor": "#334155",
        "valleyColor": "#dbeafe",
        "defaultLaps": 1,
    },
    1: {
        "key": "sunset_rock",
        "legacyAliases": ["sunset_rock"],
        "name": "Sunset Rock",
        "subtitle": "Cañón rojo al atardecer con túneles y puentes",
        "biome": "canyon_sunset",
        "difficultyStars": 3,
        "skyTop": "#7c2d12",
        "skyBottom": "#fb923c",
        "fogColor": "#fdba74",
        "fogDensity": 0.0015,
        "roadColor": "#fef3c7",
        "roadAccent": "#f97316",
        "bankColor": "#9a3412",
        "valleyColor": "#b45309",
        "defaultLaps": 1,
    },
    2: {
        "key": "night_highway",
        "legacyAliases": ["night_highway"],
        "name": "Night Highway",
        "subtitle": "Autopista nocturna con carriles y neón",
        "biome": "night_city",
        "difficultyStars": 3,
        "skyTop": "#020617",
        "skyBottom": "#1e1b4b",
        "fogColor": "#172554",
        "fogDensity": 0.0016,
        "roadColor": "#1e293b",
        "roadAccent": "#facc15",
        "bankColor": "#0f172a",
        "valleyColor": "#0b1120",
        "defaultLaps": 1,
    },
    3: {
        "key": "grass_valley",
        "legacyAliases": ["grass_valley", "grassland"],
        "name": "Grass Valley",
        "subtitle": "Praderas verdes, río azul y atajos de madera",
        "biome": "grass_meadow",
        "difficultyStars": 3,
        "skyTop": "#0284c7",
        "skyBottom": "#dcfce7",
        "fogColor": "#bbf7d0",
        "fogDensity": 0.0014,
        "roadColor": "#f1f5f9",
        "roadAccent": "#22c55e",
        "bankColor": "#15803d",
        "valleyColor": "#4ade80",
        "defaultLaps": 1,
    },
    4: {
        "key": "dizzy_land",
        "legacyAliases": ["dizzy_land"],
        "name": "Dizzy-Land",
        "subtitle": "Parque de diversiones, rueda y carrusel",
        "biome": "amusement_park",
        "difficultyStars": 4,
        "skyTop": "#3b0764",
        "skyBottom": "#f472b6",
        "fogColor": "#f0abfc",
        "fogDensity": 0.0015,
        "roadColor": "#fdf4ff",
        "roadAccent": "#ec4899",
        "bankColor": "#6b21a8",
        "valleyColor": "#4c1d95",
        "defaultLaps": 1,
    },
    5: {
        "key": "quicksand_valley",
        "legacyAliases": ["quicksand_valley"],
        "name": "Quicksand Valley",
        "subtitle": "Dunas doradas, pirámides y oasis con atajos",
        "biome": "desert_ruins",
        "difficultyStars": 4,
        "skyTop": "#0369a1",
        "skyBottom": "#fde68a",
        "fogColor": "#fed7aa",
        "fogDensity": 0.0014,
        "roadColor": "#fef08a",
        "roadAccent": "#d97706",
        "bankColor": "#b45309",
        "valleyColor": "#eab308",
        "defaultLaps": 1,
    },
    6: {
        "key": "silver_mountain",
        "legacyAliases": ["silver_mountain"],
        "name": "Silver Mountain",
        "subtitle": "Alta montaña plateada con hielo y teleférico",
        "biome": "silver_peak",
        "difficultyStars": 5,
        "skyTop": "#0f172a",
        "skyBottom": "#7dd3fc",
        "fogColor": "#bae6fd",
        "fogDensity": 0.0015,
        "roadColor": "#e0f2fe",
        "roadAccent": "#38bdf8",
        "bankColor": "#475569",
        "valleyColor": "#cbd5e1",
        "defaultLaps": 1,
    },
    8: {
        "key": "ninja_land",
        "legacyAliases": ["ninja_land"],
        "name": "Ninja Land",
        "subtitle": "Pista secreta del dojo japonés con arcos Torii",
        "biome": "ninja_dojo",
        "difficultyStars": 5,
        "skyTop": "#1e1b4b",
        "skyBottom": "#9f1239",
        "fogColor": "#881337",
        "fogDensity": 0.0017,
        "roadColor": "#e2e8f0",
        "roadAccent": "#e11d48",
        "bankColor": "#312e81",
        "valleyColor": "#1e1b4b",
        "defaultLaps": 2,
    },
    7: {
        "key": "animal_land",
        "legacyAliases": ["animal_land"],
        "name": "Animal Land",
        "subtitle": "Pista safari especial de saltos y trucos",
        "biome": "safari_park",
        "difficultyStars": 2,
        "skyTop": "#0ea5e9",
        "skyBottom": "#fef9c3",
        "fogColor": "#bae6fd",
        "fogDensity": 0.0013,
        "roadColor": "#f8fafc",
        "roadAccent": "#f59e0b",
        "bankColor": "#16a34a",
        "valleyColor": "#86efac",
        "defaultLaps": 2,
    },
}

COURSE_ORDER = [9, 0, 1, 2, 3, 4, 5, 6, 8, 7]

CHARACTER_ROSTER = [
    {
        "id": 0,
        "key": "slash",
        "name": "Slash",
        "role": "Equilibrado rápido",
        "proportion": "short",
        "jacket": "#0ea5e9",
        "trim": "#facc15",
        "hat": "#111827",
        "visor": "#38bdf8",
        "skin": "#fde6c8",
        "scarf": "#facc15",
        "hair": "#92400e",
    },
    {
        "id": 1,
        "key": "nancy",
        "name": "Nancy",
        "role": "Máximo control y curvas",
        "proportion": "tall",
        "jacket": "#ec4899",
        "trim": "#ffffff",
        "hat": "#db2777",
        "visor": "#fbcfe8",
        "skin": "#fee2d5",
        "scarf": "#f472b6",
        "hair": "#b45309",
    },
    {
        "id": 2,
        "key": "jam",
        "name": "Jam",
        "role": "Ágil para saltos y trucos",
        "proportion": "short",
        "jacket": "#22c55e",
        "trim": "#f97316",
        "hat": "#15803d",
        "visor": "#fde047",
        "skin": "#c68642",
        "scarf": "#f97316",
        "hair": "#1c1917",
    },
    {
        "id": 3,
        "key": "linda",
        "name": "Linda",
        "role": "Crucero veloz y estable",
        "proportion": "tall",
        "jacket": "#7c3aed",
        "trim": "#fde047",
        "hat": "#5b21b6",
        "visor": "#e9d5ff",
        "skin": "#fde6c8",
        "scarf": "#fde047",
        "hair": "#f59e0b",
    },
    {
        "id": 4,
        "key": "tommy",
        "name": "Tommy",
        "role": "Máxima velocidad punta",
        "proportion": "wide",
        "jacket": "#ef4444",
        "trim": "#fef08a",
        "hat": "#b91c1c",
        "visor": "#fde047",
        "skin": "#f5cba7",
        "scarf": "#f8fafc",
        "hair": "#451a03",
    },
    {
        "id": 5,
        "key": "shinobin",
        "name": "Shinobin",
        "role": "Ninja secreto veloz y ágil",
        "proportion": "compact",
        "jacket": "#312e81",
        "trim": "#f43f5e",
        "hat": "#1e1b4b",
        "visor": "#22d3ee",
        "skin": "#fde6c8",
        "scarf": "#e11d48",
        "hair": "#0f172a",
    },
]

BOARD_METADATA = [
    {"id": 0, "family": "freestyle", "level": 1, "name": "Free Style Nv.1", "tag": "Control", "desc": "Fácil de controlar y girar en curvas.", "shape": "freestyle", "primary": "#0284c7", "secondary": "#38bdf8", "accent": "#facc15"},
    {"id": 1, "family": "allround", "level": 1, "name": "All Around Nv.1", "tag": "Balance", "desc": "Tabla equilibrada para todo terreno.", "shape": "allround", "primary": "#16a34a", "secondary": "#4ade80", "accent": "#f8fafc"},
    {"id": 2, "family": "alpine", "level": 1, "name": "Alpine Nv.1", "tag": "Velocidad", "desc": "Más rápida en bajadas, giro amplio.", "shape": "alpine", "primary": "#dc2626", "secondary": "#f87171", "accent": "#fef08a"},
    {"id": 3, "family": "freestyle", "level": 2, "name": "Free Style Nv.2", "tag": "Control+", "desc": "Mejor velocidad manteniendo control ágil.", "shape": "freestyle", "primary": "#2563eb", "secondary": "#60a5fa", "accent": "#fde047"},
    {"id": 4, "family": "allround", "level": 2, "name": "All Around Nv.2", "tag": "Balance+", "desc": "Mayor aceleración sin perder estabilidad.", "shape": "allround", "primary": "#0d9488", "secondary": "#2dd4bf", "accent": "#e2e8f0"},
    {"id": 5, "family": "alpine", "level": 2, "name": "Alpine Nv.2", "tag": "Veloz+", "desc": "Tabla rápida de competición nivel 2.", "shape": "alpine", "primary": "#ea580c", "secondary": "#fb923c", "accent": "#fef08a"},
    {"id": 6, "family": "freestyle", "level": 3, "name": "Free Style Nv.3", "tag": "Pro Control", "desc": "Máxima agilidad y giro cerrado nivel 3.", "shape": "freestyle", "primary": "#4f46e5", "secondary": "#818cf8", "accent": "#fde047"},
    {"id": 7, "family": "allround", "level": 3, "name": "All Around Nv.3", "tag": "Pro Balance", "desc": "El equilibrio definitivo de nivel 3.", "shape": "allround", "primary": "#059669", "secondary": "#34d399", "accent": "#facc15"},
    {"id": 8, "family": "alpine", "level": 3, "name": "Alpine Nv.3", "tag": "Pro Veloz", "desc": "Tabla estándar más veloz en rectas.", "shape": "alpine", "primary": "#111827", "secondary": "#ef4444", "accent": "#facc15"},
    {"id": 9, "family": "special", "level": 4, "name": "Star Board", "tag": "Especial", "desc": "Rápida y muy fácil de controlar (N64 Especial).", "shape": "star", "primary": "#eab308", "secondary": "#fef08a", "accent": "#0ea5e9"},
    {"id": 10, "family": "special", "level": 4, "name": "Feather Board", "tag": "Planeo", "desc": "Gravedad aérea ligera para grandes saltos y trucos.", "shape": "feather", "primary": "#f8fafc", "secondary": "#7dd3fc", "accent": "#f59e0b"},
    {"id": 11, "family": "special", "level": 4, "name": "Ice Board", "tag": "Secreta", "desc": "Cristal ultradeslizante (derrape extremo).", "shape": "ice", "primary": "#06b6d4", "secondary": "#cffafe", "accent": "#ffffff"},
    {"id": 12, "family": "shinobin", "level": 4, "name": "Ninja Free Style", "tag": "Ninja", "desc": "Tabla secreta de Shinobin enfocada en trucos.", "shape": "freestyle", "primary": "#312e81", "secondary": "#c026d3", "accent": "#22d3ee"},
    {"id": 13, "family": "shinobin", "level": 4, "name": "Ninja All Round", "tag": "Ninja", "desc": "Tabla secreta equilibrada del dojo ninja.", "shape": "allround", "primary": "#1e1b4b", "secondary": "#e11d48", "accent": "#facc15"},
    {"id": 14, "family": "shinobin", "level": 4, "name": "Ninja Alpine", "tag": "Ninja Pro", "desc": "Tabla secreta ninja de máxima velocidad.", "shape": "alpine", "primary": "#0f172a", "secondary": "#be123c", "accent": "#38bdf8"},
]


def load_z64_rom() -> bytes:
    raw = ROM_PATH.read_bytes()
    magic = raw[:4]
    if magic == b"\x80\x37\x12\x40":
        return raw
    if magic == b"\x37\x80\x40\x12":
        buf = bytearray(raw)
        buf[0::2], buf[1::2] = buf[1::2], buf[0::2]
        return bytes(buf)
    if magic == b"\x40\x12\x37\x80":
        return b"".join(raw[i : i + 4][::-1] for i in range(0, len(raw), 4))
    raise RuntimeError(f"Unexpected N64 ROM byte order: {magic.hex()}")


def parse_struct_props(text: str, symbol: str, count: int) -> list[dict[str, int]]:
    pat = rf"{re.escape(symbol)}\[[^\]]+\]\s*=\s*\{{(.*?)\n\}};"
    m = re.search(pat, text, re.S)
    if not m:
        raise RuntimeError(f"Could not locate {symbol} in race_player_properties.c")
    blocks = re.findall(r"\{([^{}]+)\}", m.group(1))
    result = []
    for block in blocks[:count]:
        fields = {}
        for k, v in re.findall(r"\.(\w+)\s*=\s*(0x[0-9a-fA-F]+|-?\d+)", block):
            fields[k] = int(v, 0)
        result.append(fields)
    return result


def parse_start_entries() -> list[tuple[int, int]]:
    src = (DECOMP / "src/race/effects/race_start_transition.c").read_text()
    m = re.search(r"gRaceCourseStartEntries\[RACE_COURSE_COUNT\]\s*=\s*\{(.*?)\n\};", src, re.S)
    entries = []
    for item in re.findall(r"^\s*\{\s*(\d+),\s*\n\s*(\d+),", m.group(1), re.M):
        entries.append((int(item[0]), int(item[1])))
    if len(entries) != 10:
        raise RuntimeError(f"Expected 10 start entries, parsed {len(entries)}")
    return entries


def parse_pickups() -> list[tuple[float, float, float, int, int]]:
    src = (DECOMP / "src/race/course/race_course_props_and_pickups.c").read_text()
    m = re.search(r"PickupSpawnEntry gRacePickupSpawnEntries\[\]\s*=\s*\{(.*?)\n\};", src, re.S)
    out = []
    for row in re.findall(r"\{\s*\{\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\s*\},\s*(-?\d+),\s*(-?\d+)\s*\}", m.group(1)):
        x, y, z, yaw, var = (int(v) for v in row)
        out.append((x * FIXED_TO_SURFACE, y * FIXED_TO_SURFACE, z * FIXED_TO_SURFACE, yaw, var))
    return out


def parse_collectibles_by_course() -> dict[int, list[tuple[float, float, float]]]:
    src = (DECOMP / "src/race/course/race_course_props_and_pickups.c").read_text()
    lists_m = re.search(r"gCourseCollectibleSpriteListsByCourse\[\]\s*=\s*\{(.*?)\n\};", src, re.S)
    names = re.findall(r"g\w+CollectibleSpriteEntries", lists_m.group(1))
    out: dict[int, list[tuple[float, float, float]]] = {}
    for cid, sym in enumerate(names):
        if cid == 7:
            out[cid] = []
            continue
        arr_m = re.search(rf"{re.escape(sym)}\[\]\s*=\s*\{{(.*?)\n\}};", src, re.S)
        pts = []
        if arr_m:
            for row in re.findall(r"\{\s*\d+,\s*(-?\d+),\s*\{\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\s*\}\s*\}", arr_m.group(1)):
                flag, x, y, z = (int(v) for v in row)
                if flag < 0:
                    continue
                pts.append((x * FIXED_TO_SURFACE, y * FIXED_TO_SURFACE, z * FIXED_TO_SURFACE))
        out[cid] = pts
    return out


def parse_scenery_by_course() -> dict[int, list[tuple[int, float, float, float]]]:
    src = (DECOMP / "src/race/course/race_course_effects.c").read_text()
    lists_m = re.search(r"gRaceCourseSceneryEntriesByCourse\[\]\s*=\s*\{(.*?)\n\};", src, re.S)
    names = re.findall(r"g\w+CourseSceneryEntries", lists_m.group(1))
    out: dict[int, list[tuple[int, float, float, float]]] = {}
    for cid, sym in enumerate(names):
        arr_m = re.search(rf"{re.escape(sym)}\[\]\s*=\s*\{{(.*?)\n\}};", src, re.S)
        items = []
        if arr_m:
            for row in re.findall(
                r"\{\s*(-?\d+),\s*\d+,\s*\{\s*(0x[0-9a-fA-F]+),\s*(0x[0-9a-fA-F]+),\s*(0x[0-9a-fA-F]+)\s*\}",
                arr_m.group(1),
            ):
                kind = int(row[0])
                if kind < 0:
                    continue
                vals = []
                for h in row[1:]:
                    v = int(h, 16)
                    if v >= 0x80000000:
                        v -= 0x100000000
                    vals.append(v * FIXED_TO_SURFACE)
                items.append((kind, vals[0], vals[1], vals[2]))
        out[cid] = items
    return out


def build_course_payload(rom: bytes, yml_path: Path, start_entries, pickup_entries, collectibles_by_cid, scenery_by_cid):
    cfg = yaml.safe_load(yml_path.read_text())
    cid = int(cfg["legacy_id"])
    meta = COURSE_DISPLAY_META[cid]

    ss = int(cfg["assets"]["surface_data"]["rom_start"], 16)
    se = int(cfg["assets"]["surface_data"]["rom_end"], 16)
    surf_data, _ = decompress_huffman_asset(rom[ss:se])
    surf = parse_surface_data(surf_data)

    raw_coords = surf["coordinates"]
    raw_faces = surf["faces"]
    raw_surfaces = surf["surfaces"]

    # Scale coordinates to WebGL meters & shift so summit origin starts cleanly around (0, y0, 0)
    coords_m = [[round(c["x"] * SCALE, 2), round(c["y"] * SCALE, 2), round(c["z"] * SCALE, 2)] for c in raw_coords]

    # Build main downhill chain: sector 0 -> finish_sec
    finish_sec, native_laps = start_entries[cid]
    chain: list[int] = []
    seen = set()
    cur = 0
    while 0 <= cur < len(raw_surfaces) and cur not in seen:
        seen.add(cur)
        chain.append(cur)
        if cur == finish_sec:
            break
        cur = raw_surfaces[cur]["neighbors"][1]
    assert chain[-1] == finish_sec, f"Course {meta['key']} did not reach finish_sec {finish_sec}"

    # Compute center, halfWidth, dominant surfaceType, cumulative length for chain sectors
    chain_centers = []
    for idx in chain:
        s = raw_surfaces[idx]
        b0, b1, b2, b3 = [coords_m[i] for i in s["boundary"]]
        cx = (b0[0] + b1[0] + b2[0] + b3[0]) * 0.25
        cy = (b0[1] + b1[1] + b2[1] + b3[1]) * 0.25
        cz = (b0[2] + b1[2] + b2[2] + b3[2]) * 0.25
        w0 = math.hypot(b1[0] - b0[0], b1[2] - b0[2]) * 0.5
        w1 = math.hypot(b3[0] - b2[0], b3[2] - b2[2]) * 0.5
        chain_centers.append((cx, cy, cz, (w0 + w1) * 0.5))

    cum = [0.0]
    for i in range(1, len(chain_centers)):
        cum.append(cum[-1] + math.dist(chain_centers[i - 1][:3], chain_centers[i][:3]))
    total_length = max(1.0, cum[-1])

    s_by_sector = {}
    for pos_in_chain, sec_idx in enumerate(chain):
        s_by_sector[sec_idx] = cum[pos_in_chain] / total_length

    # Compute normalized s & geometry summary for ALL sectors (including split shortcuts!)
    sectors_out = []
    for sec_idx, s in enumerate(raw_surfaces):
        b0, b1, b2, b3 = [coords_m[i] for i in s["boundary"]]
        cx = (b0[0] + b1[0] + b2[0] + b3[0]) * 0.25
        cy = (b0[1] + b1[1] + b2[1] + b3[1]) * 0.25
        cz = (b0[2] + b1[2] + b2[2] + b3[2]) * 0.25
        hw = (math.hypot(b1[0] - b0[0], b1[2] - b0[2]) + math.hypot(b3[0] - b2[0], b3[2] - b2[2])) * 0.25
        fx = (b2[0] + b3[0]) * 0.5 - (b0[0] + b1[0]) * 0.5
        fz = (b2[2] + b3[2]) * 0.5 - (b0[2] + b1[2]) * 0.5
        yaw = math.atan2(fx, fz)

        if sec_idx in s_by_sector:
            prog = s_by_sector[sec_idx]
        else:
            best_i = min(range(len(chain_centers)), key=lambda i: (chain_centers[i][0] - cx) ** 2 + (chain_centers[i][2] - cz) ** 2)
            prog = cum[best_i] / total_length

        type_counts = Counter(raw_faces[fi]["surface_type"] for fi in range(s["face_start"], s["face_end"]))
        dom_type = type_counts.most_common(1)[0][0] if type_counts else 0
        sectors_out.append({
            "id": sec_idx,
            "nb": s["neighbors"],
            "bnd": s["boundary"],
            "f0": s["face_start"],
            "f1": s["face_end"],
            "c": [round(cx, 2), round(cy, 2), round(cz, 2)],
            "hw": round(hw, 2),
            "yaw": round(yaw, 4),
            "s": round(prog, 5),
            "st": dom_type,
        })

    # Reorient triangle winding to +Y upward normal and store flat coords + faces
    # Swap (v0, v2, v1) where needed so (b - a) x (c - a) points +Y upward!
    faces_out = []
    edge_opposite_vtx: dict[tuple[int, int], int] = {}
    for f in raw_faces:
        v0, v1, v2 = f["coordinate_indices"]
        a, b, c = coords_m[v0], coords_m[v2], coords_m[v1]
        ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
        tri = (v0, v2, v1) if ny >= 0 else (v0, v1, v2)
        faces_out.append([tri[0], tri[1], tri[2], f["surface_type"]])
        edge_opposite_vtx[(tri[0], tri[1])] = tri[2]
        edge_opposite_vtx[(tri[1], tri[2])] = tri[0]
        edge_opposite_vtx[(tri[2], tri[0])] = tri[1]

    # Boundary wall edges: half-edges whose reverse does NOT exist in faces
    # Compute true inward normal using dot product against opposite triangle vertex w
    outer_edges = []
    for (u, v), w in edge_opposite_vtx.items():
        if (v, u) not in edge_opposite_vtx:
            p0, p1, pw = coords_m[u], coords_m[v], coords_m[w]
            dx = p1[0] - p0[0]
            dz = p1[2] - p0[2]
            elen = math.hypot(dx, dz)
            if elen < 0.2:
                continue
            nx = dz / elen
            nz = -dx / elen
            to_in_x = pw[0] - (p0[0] + p1[0]) * 0.5
            to_in_z = pw[2] - (p0[2] + p1[2]) * 0.5
            if nx * to_in_x + nz * to_in_z < 0:
                nx = -nx
                nz = -nz
            outer_edges.append([
                round(p0[0], 2), round(p0[1], 2), round(p0[2], 2),
                round(p1[0], 2), round(p1[1], 2), round(p1[2], 2),
                round(nx, 4), round(nz, 4),
            ])

    # Project pickup boxes onto scaled N64 coordinates and nearest sector
    pickups_out = []
    for pid in PICKUP_INDICES[cid]:
        if pid >= len(pickup_entries):
            continue
        px, py, pz, _, var = pickup_entries[pid]
        sx, sy, sz = px * SCALE, py * SCALE, pz * SCALE
        best_sec = min(sectors_out, key=lambda sec: (sec["c"][0] - sx) ** 2 + (sec["c"][2] - sz) ** 2)
        pickups_out.append({
            "x": round(sx, 2),
            "y": round(sy, 2),
            "z": round(sz, 2),
            "v": 0 if var == 0 else 1,
            "sec": best_sec["id"],
            "s": best_sec["s"],
        })

    # Animal Land has 0 race boxes in ROM -> place evenly spaced boxes along course so Modo B works!
    if len(pickups_out) == 0:
        for k, frac in enumerate([0.14, 0.28, 0.42, 0.56, 0.70, 0.84]):
            c_idx = min(len(chain) - 1, max(1, int(frac * len(chain))))
            sec = sectors_out[chain[c_idx]]
            for lane_i, lat in enumerate([-2.6, 2.6]):
                nx = math.cos(sec["yaw"]) * lat
                nz = -math.sin(sec["yaw"]) * lat
                pickups_out.append({
                    "x": round(sec["c"][0] + nx, 2),
                    "y": round(sec["c"][1], 2),
                    "z": round(sec["c"][2] + nz, 2),
                    "v": (k + lane_i) % 2,
                    "sec": sec["id"],
                    "s": sec["s"],
                })

    # Coins
    coins_raw = collectibles_by_cid.get(cid, [])
    coins_out = [
        [round(cx * SCALE, 2), round(cy * SCALE, 2), round(cz * SCALE, 2)]
        for (cx, cy, cz) in coins_raw
    ]

    # Scenery anchors
    scenery_raw = scenery_by_cid.get(cid, [])
    scenery_out = [
        {"k": kind, "x": round(sx * SCALE, 2), "y": round(sy * SCALE, 2), "z": round(sz * SCALE, 2)}
        for (kind, sx, sy, sz) in scenery_raw
    ]

    # Compute normalized 2D minimap points (0..100 SVG/Canvas space preserving aspect ratio)
    xs_all = [c[0] for c in coords_m]
    zs_all = [c[2] for c in coords_m]
    min_x, max_x = min(xs_all), max(xs_all)
    min_z, max_z = min(zs_all), max(zs_all)
    span = max(1.0, max_x - min_x, max_z - min_z)
    pad_x = (span - (max_x - min_x)) * 0.5
    pad_z = (span - (max_z - min_z)) * 0.5

    def to_map_xy(x: float, z: float) -> list[float]:
        mx = 8.0 + ((x - min_x + pad_x) / span) * 84.0
        my = 8.0 + ((z - min_z + pad_z) / span) * 84.0
        return [round(mx, 2), round(my, 2)]

    # Downsample main chain for minimap preview in roster-data.json
    step = max(1, len(chain) // 56)
    minimap_pts = [to_map_xy(sectors_out[i]["c"][0], sectors_out[i]["c"][2]) for i in chain[::step]]
    if chain[-1] not in chain[::step]:
        minimap_pts.append(to_map_xy(sectors_out[chain[-1]]["c"][0], sectors_out[chain[-1]]["c"][2]))

    # Extra shortcut lines for minimap
    extra_chains = []
    for s in sectors_out:
        if s["id"] not in seen and s["nb"][1] >= 0:
            nxt = sectors_out[s["nb"][1]]
            extra_chains.append([to_map_xy(s["c"][0], s["c"][2]), to_map_xy(nxt["c"][0], nxt["c"][2])])

    start_sec_obj = sectors_out[0]
    fin_sec_obj = sectors_out[finish_sec]

    course_doc = {
        "id": cid,
        "key": meta["key"],
        "name": meta["name"],
        "subtitle": meta["subtitle"],
        "biome": meta["biome"],
        "theme": {
            "skyTop": meta["skyTop"],
            "skyBottom": meta["skyBottom"],
            "fogColor": meta["fogColor"],
            "fogDensity": meta["fogDensity"],
            "roadColor": meta["roadColor"],
            "roadAccent": meta["roadAccent"],
            "bankColor": meta["bankColor"],
            "valleyColor": meta["valleyColor"],
        },
        "laps": meta["defaultLaps"],
        "nativeLaps": native_laps,
        "lengthMeters": round(total_length, 1),
        "bounds": {
            "minX": round(min_x, 2),
            "maxX": round(max_x, 2),
            "minZ": round(min_z, 2),
            "maxZ": round(max_z, 2),
            "span": round(span, 2),
            "padX": round(pad_x, 2),
            "padZ": round(pad_z, 2),
            "minY": round(min(c[1] for c in coords_m), 2),
            "maxY": round(max(c[1] for c in coords_m), 2),
        },
        "start": {
            "sec": 0,
            "x": start_sec_obj["c"][0],
            "y": start_sec_obj["c"][1],
            "z": start_sec_obj["c"][2],
            "yaw": start_sec_obj["yaw"],
            "hw": start_sec_obj["hw"],
        },
        "finish": {
            "sec": finish_sec,
            "x": fin_sec_obj["c"][0],
            "y": fin_sec_obj["c"][1],
            "z": fin_sec_obj["c"][2],
            "yaw": fin_sec_obj["yaw"],
            "hw": fin_sec_obj["hw"],
        },
        "chain": chain,
        "coords": coords_m,
        "faces": faces_out,
        "sectors": sectors_out,
        "outerEdges": outer_edges,
        "pickups": pickups_out,
        "coins": coins_out,
        "scenery": scenery_out,
        "minimap": {
            "main": minimap_pts,
            "extra": extra_chains,
            "start": to_map_xy(start_sec_obj["c"][0], start_sec_obj["c"][2]),
            "finish": to_map_xy(fin_sec_obj["c"][0], fin_sec_obj["c"][2]),
        },
    }

    summary = {
        "id": cid,
        "key": meta["key"],
        "legacyAliases": meta["legacyAliases"],
        "name": meta["name"],
        "subtitle": meta["subtitle"],
        "biome": meta["biome"],
        "difficultyStars": meta["difficultyStars"],
        "lengthMeters": round(total_length, 1),
        "laps": meta["defaultLaps"],
        "accent": meta["roadAccent"],
        "skyTop": meta["skyTop"],
        "skyBottom": meta["skyBottom"],
        "minimap": course_doc["minimap"],
    }
    return course_doc, summary


def main() -> None:
    rom = load_z64_rom()
    props_src = (DECOMP / "src/race/player/race_player_properties.c").read_text()
    board_props = parse_struct_props(props_src, "RacePlayerProperties gRaceBoardProperties", 15)
    char_props = parse_struct_props(props_src, "RacePlayerProperties gRaceCharacterProperties", 7)[:6]

    start_entries = parse_start_entries()
    pickup_entries = parse_pickups()
    collectibles_by_cid = parse_collectibles_by_course()
    scenery_by_cid = parse_scenery_by_course()

    COURSES_OUT.mkdir(parents=True, exist_ok=True)
    yml_by_cid = {}
    for yml in sorted((DECOMP / "config/courses").glob("*.yaml")):
        cfg = yaml.safe_load(yml.read_text())
        yml_by_cid[int(cfg["legacy_id"])] = yml

    summaries = []
    total_bytes = 0
    for cid in COURSE_ORDER:
        course_doc, summary = build_course_payload(
            rom, yml_by_cid[cid], start_entries, pickup_entries, collectibles_by_cid, scenery_by_cid
        )
        summaries.append(summary)
        out_file = COURSES_OUT / f"{course_doc['key']}.json"
        text = json.dumps(course_doc, separators=(",", ":"), ensure_ascii=False)
        out_file.write_text(text, encoding="utf-8")
        total_bytes += len(text.encode("utf-8"))
        print(f"Wrote {out_file.name:24s} | {len(text)/1024:5.1f} KB | len={course_doc['lengthMeters']:6.1f}m | faces={len(course_doc['faces']):4d} | boxes={len(course_doc['pickups']):2d} | coins={len(course_doc['coins']):2d}")

    # Normalize real character stats from gRaceCharacterProperties into 1..10 gameplay bars + modifiers
    characters_out = []
    for ch in CHARACTER_ROSTER:
        p = char_props[ch["id"]]
        spd_bar = round(4 + ((p["maxSpeed"]) / 128.0) * 5, 1)  # 0x00..0x80
        ctrl_bar = round(4 + ((p["turnStrength"] - 0x190) / (0x310 - 0x190)) * 5, 1)
        trick_bar = round(4 + ((0x406 - p["aerialGravity"]) / (0x406 - 0x33E)) * 5, 1)
        characters_out.append({
            **ch,
            "stats": {
                "speed": max(3, min(10, round(spd_bar))),
                "control": max(3, min(10, round(ctrl_bar))),
                "trick": max(3, min(10, round(trick_bar))),
            },
            "physics": {
                "speedBonus": round(p["maxSpeed"] * 0.045, 2),
                "turnScale": round(p["turnStrength"] / 512.0, 3),
                "aerialGravityScale": round(p["aerialGravity"] / 930.0, 3),
            },
        })

    # Normalize real board stats from gRaceBoardProperties[0..14]
    boards_out = []
    for bm in BOARD_METADATA:
        p = board_props[bm["id"]]
        spd_bar = round(4 + ((p["maxSpeed"] - 0xB28) / (0xD80 - 0xB28)) * 6, 1)
        ctrl_bar = 2 if bm["id"] == 11 else round(3 + ((p["turnStrength"] - 0x17C) / (0x3D0 - 0x17C)) * 7, 1)
        trick_bar = 10 if bm["id"] == 10 else round(5 + ((0x366 - p["aerialGravity"]) / 0x366) * 4, 1)
        boards_out.append({
            **bm,
            "stats": {
                "speed": max(2, min(10, round(spd_bar))),
                "control": max(1, min(10, round(ctrl_bar))),
                "trick": max(3, min(10, round(trick_bar))),
            },
            "physics": {
                "topSpeed": round(30.0 + ((p["maxSpeed"] - 0xB00) / 640.0) * 14.0, 2),
                "turnMultiplier": round(1.55 if bm["id"] == 11 else (p["turnStrength"] / 600.0) * 1.15, 3),
                "grip": 0.35 if bm["id"] == 11 else (1.15 if bm["id"] == 9 else round(p["lateralDeceleration"] / 700.0, 3)),
                "gravityScale": 0.42 if bm["id"] == 10 else (1.28 if bm["id"] == 9 else 1.0),
            },
        })

    roster_doc = {
        "version": 1,
        "courses": summaries,
        "characters": characters_out,
        "boards": boards_out,
    }
    roster_file = OUT_DIR / "roster-data.json"
    roster_text = json.dumps(roster_doc, separators=(",", ":"), ensure_ascii=False)
    roster_file.write_text(roster_text, encoding="utf-8")
    print(f"Wrote roster-data.json       | {len(roster_text)/1024:5.1f} KB")
    print(f"TOTAL 10 COURSES + ROSTER: {(total_bytes + len(roster_text))/1024:.1f} KB")


if __name__ == "__main__":
    main()
