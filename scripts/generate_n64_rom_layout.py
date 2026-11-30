#!/usr/bin/env python3
"""Generates non-copyrighted N64 ROM offset & skeleton metadata catalog (n64-rom-layout.json)
for client-side WebGL2 N64 original-graphics decoding from the user's private ROM."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
import yaml

ROOT = Path("/media/seraphael/54fd19ae-24cc-4f93-9d34-be6366d64309/PC/COLEGIO XOCHITLAN/PAGINA PLATAFORMA ESTUDIANTIL")
DECOMP = ROOT / "games/snowboard-kids-n64/snowboardkids-decomp"
OUT_PATH = ROOT / "public/games/snowboard-kids/n64-rom-layout.json"

FIXED_TO_WORLD = 1.0 / 65536.0
WORLD_TO_WEBGL = 0.05  # N64 F3DEX Vtx world units -> WebGL meters (surface_data * 0.1 = Vtx * 0.05)


def to_s32(val_str: str) -> int:
    v = int(val_str, 0)
    return v - 0x100000000 if v >= 0x80000000 else v


def to_s16(val_str: str) -> int:
    v = int(val_str, 0)
    return v - 0x10000 if v >= 0x8000 else v


def collect_segments(cfg: dict) -> dict[str, dict]:
    leaves = []

    def flat(node):
        if isinstance(node, list):
            for x in node:
                if isinstance(x, dict) and "start" in x:
                    subs = x.get("subsegments")
                    if subs:
                        for sx in subs:
                            if isinstance(sx, dict) and "start" in sx:
                                leaves.append(sx)
                            elif isinstance(sx, list) and sx and isinstance(sx[0], int):
                                leaves.append(
                                    {
                                        "start": sx[0],
                                        "type": sx[1] if len(sx) > 1 else "bin",
                                        "name": sx[2] if len(sx) > 2 else None,
                                    }
                                )
                    else:
                        leaves.append(x)
                elif isinstance(x, list) and x and isinstance(x[0], int):
                    leaves.append(
                        {
                            "start": x[0],
                            "type": x[1] if len(x) > 1 else "bin",
                            "name": x[2] if len(x) > 2 else None,
                        }
                    )

    flat(cfg.get("segments", []))
    by_name = {}
    for i, item in enumerate(leaves):
        end = leaves[i + 1]["start"] if i + 1 < len(leaves) else None
        name = item.get("name")
        if name:
            by_name[name] = {**item, "end": item.get("rom_end") or end}
    return by_name


def parse_vtx_array(text: str, symbol: str) -> list[list[int]]:
    m = re.search(rf"Vtx\s+{symbol}\[\]\s*=\s*\{{(.*?)\}};", text, re.S)
    assert m, f"Missing {symbol}"
    verts = []
    for row in re.finditer(
        r"\{\{\{\s*([^,]+),\s*([^,]+),\s*([^}]+)\}\s*,\s*([^,]+),\s*\{\s*([^,]+),\s*([^}]+)\}\s*,\s*\{\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^}]+)\}\}\}",
        m.group(1),
    ):
        x, y, z = to_s16(row.group(1)), to_s16(row.group(2)), to_s16(row.group(3))
        s, t = to_s16(row.group(5)), to_s16(row.group(6))
        r, g, b, a = (int(row.group(i), 0) & 0xFF for i in range(7, 11))
        verts.append([x, y, z, s, t, r, g, b, a])
    return verts


def main() -> None:
    cfg = yaml.safe_load((DECOMP / "snowboardkids.yaml").read_text())
    segs = collect_segments(cfg)

    rce = (DECOMP / "src/race/course/race_course_effects.c").read_text()
    rui = (DECOMP / "src/race/ui/race_ui_effects.c").read_text()
    rcp = (DECOMP / "src/race/course/race_course_props_and_pickups.c").read_text()
    rpm = (DECOMP / "src/race/player/race_player_model_renderer.c").read_text()
    rmo = (DECOMP / "src/race/motion/race_motion.c").read_text()
    rfl = (DECOMP / "src/race/flow/race_flow.c").read_text()

    # Shared race bank (segment 0x02: 0x147910..0x14B450)
    shared_gfx_start = segs["SHARED_RACE_GRAPHICS"]["start"]
    shared_gfx_end = segs["SNOWBOARD_MODELS"]["start"]
    shared_res_seg = segs["SHARED_RACE_MODEL_RESOURCES"]

    # gRaceCourseObjectDisplayLists (0..25)
    obj_block = re.search(r"gRaceCourseObjectDisplayLists\[\]\s*=\s*\{(.*?)\};", rce, re.S)[1]
    obj_syms = [s.strip() for s in obj_block.split(",") if s.strip()]
    scenery_objects = []
    for sym in obj_syms:
        if sym == "gRaceCourseSceneryFogPanelDisplayList":
            scenery_objects.append({"source": "fog_panel", "off": 0})
            continue
        m = re.match(r"(.+?)_command_([0-9A-Fa-f]+)$", sym)
        assert m, f"Unexpected scenery symbol {sym}"
        base_name, cmd_off = m.group(1), int(m.group(2), 16)
        if base_name.startswith("_ADDR_2"):
            seg_addr = int(base_name.removeprefix("_ADDR_"), 16)
            scenery_objects.append({"source": "course", "off": (seg_addr & 0xFFFFFF) + cmd_off})
        elif base_name in segs:
            b_start = segs[base_name]["start"]
            if shared_gfx_start <= b_start < shared_gfx_end:
                scenery_objects.append({"source": "shared", "off": (b_start - shared_gfx_start) + cmd_off})
            else:
                raise ValueError(f"Unexpected non-shared segment for {sym}: {hex(b_start)}")
        else:
            raise ValueError(f"Unknown symbol base {sym}")

    # Course scrolling textures & water layers
    scroll_body = re.search(r"gRaceCourseScrollingTextureInit\[[^\]]+\]\s*=\s*\{(.*?)\};", rui, re.S)[1]
    scroll_courses = [
        "quicksand_valley",
        "quicksand_valley",
        "night_highway",
        "animal_land",
        "dizzy_land",
        "dizzy_land",
        "sunset_rock",
        "sunset_rock",
    ]
    scroll_by_course: dict[str, list[dict]] = {}
    for cname, row in zip(scroll_courses, re.finditer(r"\{\s*\(s32\)([^,]+),\s*(0x[0-9A-Fa-f]+|\d+)", scroll_body)):
        sym = row.group(1).strip()
        tex_entry = int(row.group(2), 0)
        # Map symbol to course seg 0x02 offset
        base_sym = sym.split("_command_")[0]
        cmd_off = int(sym.split("_command_")[1], 16) if "_command_" in sym else 0
        scroll_by_course.setdefault(cname, []).append({"sym": base_sym, "cmdOff": cmd_off, "texEntry": tex_entry})

    # Prop entries (Big Snowman solid pine trees)
    prop_body = re.search(r"gRaceCoursePropModelEntries\[\]\s*=\s*\{(.*?)\};", rui, re.S)[1]
    prop_entries = []
    for m in re.finditer(r"\{\s*(-?\d+)\s*,\s*\{[^}]+\}\s*,\s*\{\s*([^,]+),\s*([^,]+),\s*([^}]+)\}\s*,\s*(-?\d+)", prop_body):
        mi = int(m.group(1))
        if mi < 0:
            continue
        x = round(to_s32(m.group(2)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
        y = round(to_s32(m.group(3)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
        z = round(to_s32(m.group(4)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
        rot = int(m.group(5))
        prop_entries.append([mi, x, y, z, rot])

    # Courses
    courses = {}
    opp_match = re.search(r"gRaceCourseOpponentCharacterIds\s*=\s*\{\s*\{(.*?)\}", rfl, re.S)
    opp_ids = [int(v.strip(), 0) for v in opp_match.group(1).split(",") if v.strip()]

    for cf in sorted((DECOMP / "config/courses").glob("*.yaml")):
        c = yaml.safe_load(cf.read_text())
        cid = int(c["legacy_id"])
        ckey = c["key"]
        g_start, g_end = int(c["assets"]["graphics"]["rom_start"], 0), int(c["assets"]["graphics"]["rom_end"], 0)
        m_start, m_end = int(c["assets"]["model_resources"]["rom_start"], 0), int(c["assets"]["model_resources"]["rom_end"], 0)
        main_dl = segs[c["render"]["main_display_list"]]["start"] - g_start
        backdrops = [segs[s]["start"] - g_start for s in c["render"]["backdrop_display_lists"]]

        sc_sym = c["render"]["scenery_entries"]
        sc_block = re.search(rf"{sc_sym}\[\]\s*=\s*\{{(.*?)\}};", rce, re.S)[1]
        scenery = []
        for m in re.finditer(r"\{\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*\{\s*([^,]+),\s*([^,]+),\s*([^}]+)\}\s*,\s*(-?\d+)", sc_block):
            mi = int(m.group(1))
            if mi < 0:
                continue
            x = round(to_s32(m.group(3)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
            y = round(to_s32(m.group(4)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
            z = round(to_s32(m.group(5)) * FIXED_TO_WORLD * WORLD_TO_WEBGL, 3)
            rot = int(m.group(6))
            scenery.append([mi, x, y, z, rot])

        scrolls = []
        for item in scroll_by_course.get(ckey, []):
            off = (segs[item["sym"]]["start"] - g_start) + item["cmdOff"]
            scrolls.append({"off": off, "texEntry": item["texEntry"]})

        # CPU lineup & default boards for this track
        opps = opp_ids[cid * 4 : cid * 4 + 3]

        courses[ckey] = {
            "id": cid,
            "key": ckey,
            "gfxStart": g_start,
            "gfxEnd": g_end,
            "resStart": m_start,
            "resEnd": m_end,
            "mainDl": main_dl,
            "backdropDls": backdrops,
            "scrollingDls": scrolls,
            "scenery": scenery,
            "props": prop_entries if cid == 0 else [],
            "opponents": opps,
        }

    # Characters (0..5: SLASH, WENDY, JAM, LINDA, TOMMY, NINJA)
    char_names = ["SLASH", "WENDY", "JAM", "LINDA", "TOMMY", "NINJA"]
    part_positions_order = ["Short", "Tall", "Short", "Tall", "Wide", "Compact"]

    def parse_positions(suffix: str) -> list[list[int]]:
        body = re.search(rf"gRaceMotionModelPartPositions{suffix}\[\]\s*=\s*\{{(.*?)\}};", rmo, re.S)[1]
        return [[int(x.strip()) for x in p.group(1).split(",")] for p in re.finditer(r"\{([^}]+)\}", body)]

    pos_tables = {k: parse_positions(k) for k in set(part_positions_order)}
    parent_parts = [int(x.strip(), 0) for x in re.search(r"gRaceMotionModelPartCounts\[\]\s*=\s*\{(.*?)\};", rmo, re.S)[1].split(",") if x.strip()][8:22]

    # Parse 13 DL offsets per character from gRacePlayerModelPart*DisplayLists
    char_part_dls = [[] for _ in range(6)]
    for part_i in range(13):
        arr = re.search(rf"gRacePlayerModelPart{part_i}DisplayLists\[[^\]]+\]\s*=\s*\{{(.*?)\}};", rpm, re.S)[1]
        syms = [s.strip() for s in arr.split(",") if s.strip()]
        for ci, sym in enumerate(syms):
            char_part_dls[ci].append(int(sym.rsplit("_", 1)[1], 16))

    characters = []
    for ci, ch in enumerate(char_names):
        g_seg = segs[f"{ch}_GRAPHICS"]
        m_seg = segs[f"{ch}_MODEL_RESOURCES"]
        a_seg = segs[f"{ch}_RACE_ANIMATIONS"]
        characters.append(
            {
                "id": ci,
                "key": ch.lower(),
                "gfxStart": g_seg["start"],
                "gfxEnd": g_seg["end"],
                "resStart": m_seg["start"],
                "resEnd": m_seg["end"],
                "animStart": a_seg["start"],
                "animEnd": a_seg["end"],
                "partDls": char_part_dls[ci],
                "partPositions": pos_tables[part_positions_order[ci]],
            }
        )

    # Snowboards (15 entries)
    sb_block = re.search(r"gSnowboardDisplayLists\[[^\]]+\]\s*=\s*\{(.*?)\};", rpm, re.S)[1]
    sb_dls = [int(s.strip().rsplit("_", 1)[1], 16) for s in sb_block.split(",") if s.strip()]
    sb_models = segs["SNOWBOARD_MODELS"]
    sb_textures = segs["SNOWBOARD_TEXTURES"]

    layout = {
        "version": 1,
        "worldToWebgl": WORLD_TO_WEBGL,
        "playerModelScale": 0.25 * WORLD_TO_WEBGL,
        "sharedRace": {
            "gfxStart": shared_gfx_start,
            "gfxEnd": shared_gfx_end,
            "resStart": shared_res_seg["start"],
            "resEnd": shared_res_seg["end"],
            "sceneryObjects": scenery_objects,
            "speedFanDls": [0x2208, 0x23A8],
            "panDl": 0x2660,
        },
        "sprites": {
            "effect": {
                "start": segs["RACE_EFFECT_SPRITES"]["start"],
                "end": segs["RACE_EFFECT_SPRITES"]["end"],
                "ci8Ranges": [],
            },
            "item": {
                "start": segs["RACE_ITEM_SPRITES"]["start"],
                "end": segs["RACE_ITEM_SPRITES"]["end"],
                "ci8Ranges": [],
            },
            "ui": {
                "start": segs["SHARED_UI_SPRITES"]["start"],
                "end": segs["SHARED_UI_SPRITES"]["end"],
                "ci8Ranges": [[65, 72]],
            },
        },
        "pickupGeometry": {
            "base": parse_vtx_array(rcp, "gRacePickupBaseVertices")[:4],
            "top": parse_vtx_array(rcp, "gRacePickupTopVertices"),
            "coin": parse_vtx_array(rcp, "gCourseCollectibleSpriteVertices"),
        },
        "parentParts": parent_parts,
        "snowboards": {
            "modelsStart": sb_models["start"],
            "modelsEnd": sb_models["end"],
            "texturesStart": sb_textures["start"],
            "texturesEnd": sb_textures["end"],
            "dls": sb_dls,
        },
        "characters": characters,
        "courses": courses,
    }

    OUT_PATH.write_text(json.dumps(layout, separators=(",", ":")))
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB) covering {len(courses)} courses, {len(characters)} characters, {len(sb_dls)} boards")


if __name__ == "__main__":
    main()
