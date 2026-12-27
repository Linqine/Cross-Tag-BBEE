#!/usr/bin/env python3
"""
Standalone installer / uninstaller for Cross Tag (BlazBlue Entropy Effect, Steam).
Uses only Python stdlib + UnityPy + lz4. Zero external mod-loader dependencies.
"""
import argparse
import collections
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys

try:
    import lz4.frame
    import UnityPy
except ImportError as exc:
    print("Missing Python dependency:", exc)
    print("Install with:  pip install UnityPy lz4")
    sys.exit(2)


GAME_EXE = "BlazblueEntropyEffect.exe"
STEAM_APPID = "2273430"
VANILLA_FOLDER = "BlazblueEntropyEffect"
CONTAINER_NAME = "m_crosstag.m"
BAK_SUFFIX = ".ct_orig"
BUILD_SUFFIX = ".ct_orig.build"
SRC_VFX_BUNDLE = "effect/prefab/common/heroout_001.ab"
DST_VFX_BUNDLE = "effect/prefab/common/lsheroout_001.ab"

# Protobuf field map matching PlayerBattleTriggerDetail & PlayerBattleTriggerDetailFixedPoint
# 1: Idx (int), 3: Lvl (int), 4: Name (string), 5: Value (float[] / int64[]),
# 6: TrigType (string), 11: OPFunc (string), 17: UiShowType (string), 21: Pvpvalue (float[] / int64[])
TRIGGER_ROWS = [
    {
        "Idx": 980001,
        "Lvl": 1,
        "Name": "cross-tag: linger invuln & guard-safe",
        "Value": [0.0],
        "Pvpvalue": [0.0],
        "TrigType": "Behit_2",
        "OPFunc": "trLS_lingerBehit",
        "UiShowType": "HideCD",
    },
    {
        "Idx": 980002,
        "Lvl": 1,
        "Name": "cross-tag: off-field hit damage numbers",
        "Value": [0.0],
        "Pvpvalue": [0.0],
        "TrigType": "BoxHit_3",
        "OPFunc": "trLS_hitNum",
        "UiShowType": "HideCD",
    },
    {
        "Idx": 980003,
        "Lvl": 1,
        "Name": "cross-tag: damage potential icon",
        "Value": [0.0],
        "Pvpvalue": [0.0],
        "UiShowType": "CD",
    },
    {
        "Idx": 980004,
        "Lvl": 1,
        "Name": "cross-tag: master mode atk scale",
        "Value": [0.0],
        "Pvpvalue": [0.0],
        "TrigType": "BoxHit_2",
        "OPFunc": "trLS_masterDmg",
        "UiShowType": "HideCD",
    },
]


def say(msg=""):
    print(msg, flush=True)


def fail(msg):
    say("")
    say("ERROR: " + msg)
    sys.exit(1)


def is_game_running():
    if os.name != "nt":
        return False
    try:
        out = subprocess.run(
            ["tasklist", "/FI", f"IMAGENAME eq {GAME_EXE}"],
            capture_output=True,
            text=True,
        ).stdout
        return GAME_EXE.lower() in out.lower()
    except Exception:
        return False


def find_steam_libraries():
    libs = []
    if os.name == "nt":
        try:
            import winreg

            for hive, sub in (
                (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam"),
            ):
                try:
                    with winreg.OpenKey(hive, sub) as k:
                        for name in ("SteamPath", "InstallPath"):
                            try:
                                val, _ = winreg.QueryValueEx(k, name)
                                libs.append(os.path.normpath(val))
                            except OSError:
                                pass
                except OSError:
                    pass
        except ImportError:
            pass
        libs.append(r"C:\Program Files (x86)\Steam")
        libs.append(r"C:\Program Files\Steam")

    extra = []
    for base in libs:
        vdf = os.path.join(base, "steamapps", "libraryfolders.vdf")
        if os.path.isfile(vdf):
            txt = open(vdf, encoding="utf-8", errors="replace").read()
            for m in re.finditer(r'"path"\s+"([^"]+)"', txt):
                extra.append(os.path.normpath(m.group(1).replace("\\\\", "\\")))
    seen = set()
    out = []
    for p in libs + extra:
        key = p.lower()
        if key not in seen and os.path.isdir(p):
            seen.add(key)
            out.append(p)
    return out


def find_game_dir(explicit=None):
    if explicit:
        g = os.path.abspath(explicit)
        if os.path.isfile(os.path.join(g, GAME_EXE)):
            return g
        fail(f"{GAME_EXE} not found in specified directory: {g}")

    for lib in find_steam_libraries():
        cand = os.path.join(lib, "steamapps", "common", VANILLA_FOLDER)
        if os.path.isfile(os.path.join(cand, GAME_EXE)):
            return cand
    fail(
        "Could not automatically locate BlazBlue Entropy Effect.\n"
        "Pass the game folder explicitly:  python squad_installer.py install --game \"<SteamGameDir>\""
    )


def read_build_id(game_dir):
    acf = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(game_dir))),
        f"appmanifest_{STEAM_APPID}.acf",
    )
    if os.path.isfile(acf):
        txt = open(acf, encoding="utf-8", errors="replace").read()
        m = re.search(r'"buildid"\s+"(\d+)"', txt)
        if m:
            return m.group(1)
    return "unknown"


def ab_dir_of(game_dir):
    p = os.path.join(game_dir, "BlazblueEntropyEffect_Data", "StreamingAssets", "ab")
    if not os.path.isdir(p):
        fail(f"StreamingAssets/ab folder missing: {p}")
    return p


def ensure_mod_root(mod_dir_arg):
    here = os.path.dirname(os.path.abspath(__file__))
    candidates = [mod_dir_arg] if mod_dir_arg else [here, os.path.dirname(here)]
    for c in candidates:
        if c and os.path.isfile(os.path.join(c, "mod.json")) and os.path.isdir(os.path.join(c, "files")):
            return os.path.abspath(c)
    fail("Could not find mod.json + files/ directory beside squad_installer.py or its parent.")


def resolve_base_index(ab_dir, build_id):
    merge_live = os.path.join(ab_dir, "merge.json")
    manifest_live = os.path.join(ab_dir, "manifest")
    merge_bak = merge_live + BAK_SUFFIX
    manifest_bak = manifest_live + BAK_SUFFIX
    stamp_file = merge_live + BUILD_SUFFIX

    if not os.path.isfile(merge_live) or not os.path.isfile(manifest_live):
        fail("Game ab/merge.json or ab/manifest is missing.")

    if os.path.isfile(merge_bak):
        bak_build = open(stamp_file, encoding="utf-8").read().strip() if os.path.isfile(stamp_file) else ""
        if build_id != "unknown" and bak_build and bak_build != build_id:
            live_txt = open(merge_live, encoding="utf-8", errors="replace").read()
            if CONTAINER_NAME in live_txt or '"m_mod.m"' in live_txt or '"m_lsquad.m"' in live_txt:
                fail(
                    f"Game updated (now build {build_id}, backup was {bak_build}), while merge.json still points to modded data.\n"
                    "Verify game integrity in Steam first, then run INSTALL again."
                )
            os.remove(merge_bak)
            if os.path.isfile(manifest_bak):
                os.remove(manifest_bak)
            if os.path.isfile(stamp_file):
                os.remove(stamp_file)
            say(f"Cleared outdated pre-update backup (old build {bak_build} -> {build_id}).")

    if not os.path.isfile(merge_bak):
        live_txt = open(merge_live, encoding="utf-8", errors="replace").read()
        if '"m_mod.m"' in live_txt or '"m_lsquad.m"' in live_txt or CONTAINER_NAME in live_txt:
            fail(
                "Other mods appear to be installed in merge.json already.\n"
                "Please uninstall existing mods (or verify Steam files) before using the standalone installer."
            )
        shutil.copy2(merge_live, merge_bak)
        shutil.copy2(manifest_live, manifest_bak)
        open(stamp_file, "w", encoding="utf-8").write(build_id)
        say(f"Created clean vanilla backups (*{BAK_SUFFIX}, build {build_id}).")

    return merge_bak, manifest_bak


class BundleArchive:
    def __init__(self, ab_dir, merge_path):
        self.ab_dir = ab_dir
        self.entries = json.load(open(merge_path, encoding="utf-8"))
        self.by_file = collections.defaultdict(list)
        for e in self.entries:
            self.by_file[e["m"]].append(e)
        for m in self.by_file:
            self.by_file[m].sort(key=lambda x: x["s"])
        self.index = {e["r"]: e for e in self.entries}

    def read_bundle(self, logical):
        e = self.index.get(logical)
        if not e:
            fail(f"Required vanilla bundle not found in merge.json: {logical}")
        lst = self.by_file[e["m"]]
        i = lst.index(e)
        m_path = os.path.join(self.ab_dir, e["m"])
        end = lst[i + 1]["s"] if i + 1 < len(lst) else os.path.getsize(m_path)
        with open(m_path, "rb") as f:
            f.seek(e["s"])
            return f.read(end - e["s"])


def xor_cipher(data, key4):
    out = bytearray(data)
    for i in range(len(out)):
        out[i] ^= key4[(i + (i >> 2)) & 3]
    return bytes(out)


def decode_noah_js(raw_bytes):
    if raw_bytes.startswith(b"NOAH"):
        enc = raw_bytes[4:]
        if len(enc) < 12:
            fail("Unexpected short NOAH JS payload.")
        key4 = bytes(enc[i] ^ b'"use'[i] for i in range(4))
        plain = xor_cipher(enc, key4)
        if not plain.startswith(b'"use strict"'):
            fail("Failed to recover NOAH XOR key from JS bundle header (expected '\"use strict\"').")
        return plain, key4
    return raw_bytes, None


def encode_noah_js(plain_bytes, key4):
    if key4 is None:
        return plain_bytes
    return b"NOAH" + xor_cipher(plain_bytes, key4)


def patch_js_bundle(raw_bundle, asset_name, edit_ops, root_dir):
    env = UnityPy.load(raw_bundle)
    root_norm = root_dir.replace("\\", "/")
    hit = False
    for obj in env.objects:
        if obj.type.name != "TextAsset":
            continue
        ta = obj.read()
        if ta.m_Name.lower() != asset_name.lower():
            continue
        raw_bytes = ta.m_Script.encode("utf-8", "surrogateescape")
        plain_bytes, key4 = decode_noah_js(raw_bytes)
        text = plain_bytes.decode("utf-8")

        for op in edit_ops:
            for old_s, new_s in op.get("replace", []):
                if old_s not in text:
                    fail(f"JS anchor not found in {asset_name}: {old_s[:80]!r}")
                text = text.replace(old_s, new_s.replace("@ROOT@", root_norm))
            if "appendText" in op:
                text = text + "\n" + op["appendText"].replace("@ROOT@", root_norm) + "\n"

        out_bytes = encode_noah_js(text.encode("utf-8"), key4)
        ta.m_Script = out_bytes.decode("utf-8", "surrogateescape")
        ta.save()
        hit = True
        break

    if not hit:
        fail(f"TextAsset '{asset_name}' not found inside bundle.")
    return env.file.save(packer="lz4")


def pb_varint(v):
    v &= (1 << 64) - 1
    out = bytearray()
    while True:
        b = v & 0x7F
        v >>= 7
        if v:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def pb_tag(fnum, wt):
    return pb_varint((fnum << 3) | wt)


def pb_read_varint(buf, i):
    shift = 0
    val = 0
    while True:
        c = buf[i]
        i += 1
        val |= (c & 0x7F) << shift
        shift += 7
        if not (c & 0x80):
            return val, i


def pb_row_idx(row_bytes):
    i = 0
    while i < len(row_bytes):
        t, i = pb_read_varint(row_bytes, i)
        f, wt = t >> 3, t & 7
        if wt == 0:
            v, i = pb_read_varint(row_bytes, i)
            if f == 1:
                return v
        elif wt == 2:
            ln, i = pb_read_varint(row_bytes, i)
            i += ln
        elif wt == 5:
            i += 4
        elif wt == 1:
            i += 8
        else:
            break
    return None


def encode_trigger_row(row, fixed=False):
    out = bytearray()
    out += pb_tag(1, 0) + pb_varint(int(row["Idx"]))
    out += pb_tag(3, 0) + pb_varint(int(row["Lvl"]))
    nb = row["Name"].encode("utf-8")
    out += pb_tag(4, 2) + pb_varint(len(nb)) + nb

    for fnum, key in ((5, "Value"), (21, "Pvpvalue")):
        vals = row.get(key) or []
        if vals:
            if fixed:
                body = b"".join(pb_varint(int(round(float(x) * (1 << 32)))) for x in vals)
            else:
                body = b"".join(struct.pack("<f", float(x)) for x in vals)
            out += pb_tag(fnum, 2) + pb_varint(len(body)) + body

    for fnum, key in ((6, "TrigType"), (11, "OPFunc"), (17, "UiShowType")):
        if key in row and row[key]:
            sb = row[key].encode("utf-8")
            out += pb_tag(fnum, 2) + pb_varint(len(sb)) + sb
    return bytes(out)


def patch_trigger_table_bundle(raw_bundle, asset_name, fixed):
    env = UnityPy.load(raw_bundle)
    hit = False
    add_ids = {int(r["Idx"]) for r in TRIGGER_ROWS}
    for obj in env.objects:
        if obj.type.name != "TextAsset":
            continue
        ta = obj.read()
        if ta.m_Name.lower() != asset_name.lower():
            continue
        raw = ta.m_Script.encode("utf-8", "surrogateescape")
        out = bytearray()
        i = 0
        while i + 4 <= len(raw):
            ln = struct.unpack_from("<I", raw, i)[0]
            body = raw[i + 4 : i + 4 + ln]
            i += 4 + ln
            if pb_row_idx(body) in add_ids:
                continue
            out += struct.pack("<I", ln) + body
        for row in TRIGGER_ROWS:
            rb = encode_trigger_row(row, fixed=fixed)
            out += struct.pack("<I", len(rb)) + rb
        ta.m_Script = bytes(out).decode("utf-8", "surrogateescape")
        ta.save()
        hit = True
        break
    if not hit:
        fail(f"Table TextAsset '{asset_name}' not found inside bundle.")
    return env.file.save(packer="lz4")


def clone_vanish_vfx_bundle(raw_bundle):
    env = UnityPy.load(raw_bundle)
    andi_hub_pid = None

    for obj in env.objects:
        if obj.type.name == "GameObject":
            go = obj.read()
            if go.m_Name in ("andi01", "glow01"):
                if go.m_Name == "andi01":
                    for comp_ptr in go.m_Components:
                        if comp_ptr.type.name == "MonoBehaviour":
                            co = comp_ptr.read()
                            sc = co.m_Script.read() if getattr(co, "m_Script", None) and co.m_Script.path_id else None
                            if getattr(sc, "m_ClassName", "") == "VFXEffectHub":
                                andi_hub_pid = comp_ptr.path_id
                go.m_IsActive = False
                go.save()
            elif go.m_Name == "HeroOut_001":
                go.m_Name = "LSHeroOut_001"
                go.save()
        elif obj.type.name == "AssetBundle":
            ab = obj.read()
            ab.m_Name = DST_VFX_BUNDLE
            ab.m_AssetBundleName = DST_VFX_BUNDLE
            if getattr(ab, "m_Container", None):
                new_container = []
                for k, v in ab.m_Container:
                    nk = k.replace("heroout_001", "lsheroout_001").replace("HeroOut_001", "LSHeroOut_001")
                    new_container.append((nk, v))
                ab.m_Container = new_container
            ab.save()

    if andi_hub_pid is not None:
        pat = struct.pack("<IIq", 1, 0, andi_hub_pid)
        rep = struct.pack("<I", 0)
        for obj in env.objects:
            if obj.type.name != "MonoBehaviour":
                continue
            raw_mb = obj.get_raw_data()
            if pat in raw_mb:
                obj.set_raw_data(raw_mb.replace(pat, rep, 1))

    saved = env.file.save(packer="lz4")
    # Replace original CAB-<32hex> with deterministic CAB for lsheroout_001 to avoid bundle CAB collisions
    cab_match = re.search(rb"CAB-[0-9a-f]{32}", saved)
    if cab_match:
        old_cab = cab_match.group(0)
        new_cab = ("CAB-" + hashlib.md5(DST_VFX_BUNDLE.encode("utf-8")).hexdigest()).encode("ascii")
        saved = saved.replace(old_cab, new_cab)
    return saved


def update_manifest_with_vfx_clone(manifest_bak_path, manifest_out_path):
    raw = lz4.frame.decompress(open(manifest_bak_path, "rb").read()).decode("utf-8")
    lines = raw.split("\r\n")
    if not lines or lines[0] != "FastManifest V3":
        fail("Unexpected FastManifest header in ab/manifest.")

    n1 = int(lines[1][2:])
    names = lines[2 : 2 + n1]
    i = 2 + n1
    n2 = int(lines[i][2:])
    i += 1
    entries = []
    while i < len(lines) and not lines[i].startswith("N:"):
        if lines[i].startswith(" "):
            entries[-1][1].append(lines[i].strip())
        else:
            entries.append([lines[i], []])
        i += 1
    n3 = int(lines[i][2:])
    i += 1
    guids = []
    while i < len(lines) and lines[i] != "----":
        if lines[i].startswith(" "):
            guids[-1][1].append(lines[i].strip())
        else:
            guids.append([lines[i], []])
        i += 1

    src_name = SRC_VFX_BUNDLE[:-3]
    dst_name = DST_VFX_BUNDLE[:-3]
    if dst_name not in names:
        src_idx = names.index(src_name)
        src_hex = f"{src_idx:x}"
        src_deps = []
        for idx_hex, deps in entries:
            if idx_hex == src_hex:
                src_deps = list(deps)
                break
        dst_idx = len(names)
        names.append(dst_name)
        entries.append([f"{dst_idx:x}", src_deps])

    out = ["FastManifest V3", f"N:{len(names)}"] + names + [f"N:{len(entries)}"]
    for idx_hex, deps in entries:
        out += [idx_hex] + [" " + d for d in deps]
    out += [f"N:{len(guids)}"]
    for idx_hex, gs in guids:
        out += [idx_hex] + [" " + g for g in gs]
    out += ["----", ""]
    open(manifest_out_path, "wb").write(lz4.frame.compress("\r\n".join(out).encode("utf-8")))


def tag_hash(s):
    h = 0x1234567
    for ch in s:
        h = (((ord(ch) & 0xFF) ^ h) * 0x89ABCDEF) & 0xFFFFFFFF
    return struct.pack("<I", (h * 0x89ABCDEF) & 0xFFFFFFFF)


def patch_locale_bundle(raw_bundle, asset_name, table):
    env = UnityPy.load(raw_bundle)
    hit = False
    for obj in env.objects:
        if obj.type.name != "TextAsset":
            continue
        ta = obj.read()
        if ta.m_Name.lower() != asset_name.lower():
            continue
        raw = ta.m_Script.encode("utf-8", "surrogateescape")
        entries = []
        p = 0
        while p + 8 <= len(raw):
            h = raw[p : p + 4]
            n = struct.unpack("<I", raw[p + 4 : p + 8])[0]
            entries.append([h, raw[p + 8 : p + 8 + n]])
            p += 8 + n
        idx = {e[0]: e for e in entries}
        for k, text in table.items():
            h = tag_hash(k)
            val = text.encode("utf-8")
            if h in idx:
                idx[h][1] = val
            else:
                entries.append([h, val])
        ta.m_Script = b"".join(h + struct.pack("<I", len(v)) + v for h, v in entries).decode(
            "utf-8", "surrogateescape"
        )
        ta.save()
        hit = True
        break
    if not hit:
        fail(f"Locale TextAsset '{asset_name}' not found inside bundle.")
    return env.file.save(packer="lz4")


def build_payload_bundles(archive, mod_root):
    mod = json.load(open(os.path.join(mod_root, "mod.json"), encoding="utf-8"))
    js_groups = collections.defaultdict(list)
    for spec in mod["content"]["js"]:
        entry = {"replace": spec.get("replace", [])}
        if "appendFile" in spec:
            fp = os.path.join(mod_root, *spec["appendFile"].split("/"))
            entry["appendText"] = open(fp, encoding="utf-8").read()
        if "append" in spec:
            entry["appendText"] = spec["append"]
        js_groups[spec["file"]].append(entry)

    bundles = {}
    for logical_no_ext, ops in js_groups.items():
        logical = logical_no_ext.lower() + ".ab"
        asset_name = logical_no_ext.split("/")[-1]
        bundles[logical] = patch_js_bundle(archive.read_bundle(logical), asset_name, ops, mod_root)

    for lang, table in (mod["content"].get("locale") or {}).items():
        if not table:
            continue
        asset_name = f"localization_{lang}"
        logical = f"data/localization/{asset_name.lower()}.ab"
        bundles[logical] = patch_locale_bundle(archive.read_bundle(logical), asset_name, table)

    bundles["data/xlsx/playerbattletriggerdetail.ab"] = patch_trigger_table_bundle(
        archive.read_bundle("data/xlsx/playerbattletriggerdetail.ab"),
        "PlayerBattleTriggerDetail",
        fixed=False,
    )
    bundles["data/xlsxfixed/playerbattletriggerdetailfixedpointwrap.ab"] = patch_trigger_table_bundle(
        archive.read_bundle("data/xlsxfixed/playerbattletriggerdetailfixedpointwrap.ab"),
        "PlayerBattleTriggerDetailFixedPointWrap",
        fixed=True,
    )
    bundles[DST_VFX_BUNDLE] = clone_vanish_vfx_bundle(archive.read_bundle(SRC_VFX_BUNDLE))
    return bundles


def cmd_install(args):
    if is_game_running():
        fail(f"{GAME_EXE} is currently running. Close the game first.")
    mod_root = ensure_mod_root(args.mod_dir)
    game_dir = find_game_dir(args.game)
    ab_dir = ab_dir_of(game_dir)
    build_id = read_build_id(game_dir)
    say(f"Game directory: {game_dir} (Steam build {build_id})")
    say(f"Mod source:     {mod_root}")

    merge_bak, manifest_bak = resolve_base_index(ab_dir, build_id)
    archive = BundleArchive(ab_dir, merge_bak)
    bundles = build_payload_bundles(archive, mod_root)

    entries = json.load(open(merge_bak, encoding="utf-8"))
    by_r = {e["r"]: e for e in entries}
    blob = bytearray()
    for logical, data in sorted(bundles.items()):
        if logical not in by_r:
            e = {"r": logical, "m": CONTAINER_NAME, "s": 0}
            entries.append(e)
            by_r[logical] = e
        else:
            e = by_r[logical]
        e["m"] = CONTAINER_NAME
        e["s"] = str(len(blob)) if isinstance(e["s"], str) else len(blob)
        blob += data

    container_path = os.path.join(ab_dir, CONTAINER_NAME)
    tmp_m = container_path + ".tmp"
    tmp_j = os.path.join(ab_dir, "merge.json.tmp")
    tmp_man = os.path.join(ab_dir, "manifest.tmp")

    open(tmp_m, "wb").write(blob)
    open(tmp_j, "w", encoding="utf-8").write(json.dumps(entries, separators=(",", ":"), ensure_ascii=False))
    update_manifest_with_vfx_clone(manifest_bak, tmp_man)

    os.replace(tmp_m, container_path)
    os.replace(tmp_j, os.path.join(ab_dir, "merge.json"))
    os.replace(tmp_man, os.path.join(ab_dir, "manifest"))
    say(f"Installed {len(bundles)} bundles into {CONTAINER_NAME} ({len(blob) // 1024} KB). Done!")


def cmd_uninstall(args):
    if is_game_running():
        fail(f"{GAME_EXE} is currently running. Close the game first.")
    game_dir = find_game_dir(args.game)
    ab_dir = ab_dir_of(game_dir)
    merge_live = os.path.join(ab_dir, "merge.json")
    manifest_live = os.path.join(ab_dir, "manifest")
    merge_bak = merge_live + BAK_SUFFIX
    manifest_bak = manifest_live + BAK_SUFFIX
    stamp_file = merge_live + BUILD_SUFFIX
    container_path = os.path.join(ab_dir, CONTAINER_NAME)

    restored = False
    if os.path.isfile(merge_bak):
        shutil.copy2(merge_bak, merge_live)
        os.remove(merge_bak)
        restored = True
    if os.path.isfile(manifest_bak):
        shutil.copy2(manifest_bak, manifest_live)
        os.remove(manifest_bak)
        restored = True
    if os.path.isfile(stamp_file):
        os.remove(stamp_file)
    if os.path.isfile(container_path):
        os.remove(container_path)
        say(f"Removed {CONTAINER_NAME}.")
    if restored:
        say("Restored pristine vanilla merge.json and manifest.")
    else:
        say("Nothing to restore (standalone Cross Tag was not installed).")


def cmd_status(args):
    game_dir = find_game_dir(args.game)
    ab_dir = ab_dir_of(game_dir)
    build_id = read_build_id(game_dir)
    merge_live = os.path.join(ab_dir, "merge.json")
    has_bak = os.path.isfile(merge_live + BAK_SUFFIX)
    has_container = os.path.isfile(os.path.join(ab_dir, CONTAINER_NAME))
    live_txt = open(merge_live, encoding="utf-8", errors="replace").read()
    say(f"Game directory: {game_dir}")
    say(f"Steam build:    {build_id}")
    say(f"Standalone mod: {'INSTALLED' if (has_container and CONTAINER_NAME in live_txt) else 'not installed'}")
    say(f"Backup present: {has_bak}")


def main():
    p = argparse.ArgumentParser(description="Standalone installer for Cross Tag mod.")
    sub = p.add_subparsers(dest="cmd", required=True)
    for name in ("install", "uninstall", "status"):
        sp = sub.add_parser(name)
        sp.add_argument("--game", default=None, help="Path to BlazblueEntropyEffect game folder")
        sp.add_argument("--mod-dir", default=None, help="Path to mod folder containing mod.json and files/")
    args = p.parse_args()
    if args.cmd == "install":
        cmd_install(args)
    elif args.cmd == "uninstall":
        cmd_uninstall(args)
    elif args.cmd == "status":
        cmd_status(args)


if __name__ == "__main__":
    main()
