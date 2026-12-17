# BlazBlue Entropy Effect (Steam) — Reverse-Engineering & Modding Notes

> **Copyright / Clean-Room Notice**: This document contains original architectural notes, data-format documentation, and module maps produced while building **Cross-Tag Mode**. No copyrighted source code, compiled binaries, or original game assets from *BlazBlue Entropy Effect* (91Act / Arc System Works) are included in this repository.

---

## 1. Script Runtime & AssetBundle Layout

*BlazBlue Entropy Effect* runs its core gameplay, UI, and local simulation logic inside **Unity + PuerTS** (CommonJS-style `require(...)` JavaScript modules packaged as `TextAsset`s inside LZ4-compressed Unity AssetBundles).

Under `<GameDir>/BlazblueEntropyEffect_Data/StreamingAssets/ab/`:

- **`merge.json`**: A JSON array mapping logical bundle paths (`"r"`, e.g. `"data/js/gameplay/battle/battlejs.ab"`) to container files (`"m"`, e.g. an `.m` pack file) and byte offsets (`"s"`).
  - By appending custom payloads into a new container file (`m_crosstag.m`) and updating only the targeted entries in `merge.json`, mods can override bundles cleanly and uninstall simply by restoring the original `merge.json` and `manifest`.
- **`manifest` (`FastManifest V3`)**: An LZ4-frame compressed text manifest listing bundle names (`N:<count>`), dependency lists (hex indices), and GUID mappings, terminated by `----`.
  - When cloning/adding a new bundle (such as our silent tag-out vanish VFX bundle `effect/prefab/common/lsheroout_001.ab` cloned from `heroout_001.ab`), its entry and dependency list must be appended to `manifest`, and the internal `CAB-<32hex>` identifier inside the AssetBundle should be updated deterministically (e.g., MD5 of the new bundle name) to prevent CAB collisions at runtime.

---

## 2. `NOAH` JS Payload XOR Format & Non-Invasive Patching

Inside `data/js/**/*.ab`, each JavaScript `TextAsset` (`m_Script`) uses either plain UTF-8 or a lightweight obfuscation envelope prefixed with the 4-byte magic `b"NOAH"`:

1. Bytes `0..3`: `b"NOAH"`
2. Bytes `4..end`: payload XORed with a 4-byte key using index rotation:
   ```python
   out[i] ^= key4[(i + (i >> 2)) & 3]
   ```
3. Because every compiled CommonJS module starts with `b'"use strict"'`, the 4-byte key can be recovered directly from the first 4 payload bytes (`enc[i] ^ b'"use'[i]` for `i in 0..3`) and verified against `plain.startswith(b'"use strict"')`.
4. After applying anchor replacements or appending hook scripts (using `UnityPy`), the modified payload is re-encrypted with the same `key4` + `b"NOAH"` prefix and saved with `packer="lz4"`.

---

## 3. Binary Data Tables & Localization Bundles

### 3.1 Protobuf Tables (`data/xlsx/` & `data/xlsxfixed/`)

Skill/trigger tables such as `PlayerBattleTriggerDetail` and `PlayerBattleTriggerDetailFixedPointWrap` are stored as length-prefixed (`<I` little-endian `uint32`) serialized Protobuf rows inside a `TextAsset`:

| Field # | Wire Type | Meaning | Notes |
|---:|---|---|---|
| `1` | Varint (`0`) | `Idx` | Trigger row ID (mod custom rows use `980001..980003`) |
| `3` | Varint (`0`) | `Lvl` | Trigger level |
| `4` | Length-delimited (`2`) | `Name` | UTF-8 string |
| `5` | Length-delimited (`2`) | `Value` | Packed `<f` floats (`xlsx`) or 32-bit fixed-point `round(x * 2^32)` varints (`xlsxfixed`) |
| `6` | Length-delimited (`2`) | `TrigType` | e.g. `"Behit_2"`, `"BoxHit_3"` |
| `11` | Length-delimited (`2`) | `OPFunc` | JS/runtime trigger handler name (e.g. `"trLS_lingerBehit"`) |
| `17` | Length-delimited (`2`) | `UiShowType` | e.g. `"HideCD"`, `"CD"` |
| `21` | Length-delimited (`2`) | `Pvpvalue` | Packed floats or fixed-point varints |

### 3.2 Localization Bundles (`data/localization/localization_<lang>.ab`)

Each `localization_<lang>` `TextAsset` stores sequential records of `[4-byte key hash][<I byte_length][UTF-8 text]`, where the 4-byte hash is computed by:

```python
h = 0x1234567
for ch in key:
    h = (((ord(ch) & 0xFF) ^ h) * 0x89ABCDEF) & 0xFFFFFFFF
key_hash = struct.pack("<I", (h * 0x89ABCDEF) & 0xFFFFFFFF)
```

Supported locale packs patched by `cross-tag` (`mod.json -> content.locale`): `enu`, `chs`, `cht`, `jpn`, `kor`, `deu`, `esp`, `fac`, `ptb`, `rus`.

---

## 4. Key Runtime Modules (`require(...)` Map)

Below are the primary PuerTS module paths hooked or inspected by Cross-Tag Mode:

| Module Path | Role |
|---|---|
| `GamePlay/Battle/BattleJs` | Core battle manager (`BattleJs.Instance`, `PlayerSelf`, `ActorList`, `NotifyTimeTick`, `AddPlayerTriggersFromFesActor`) |
| `GamePlay/BattleBreedRun/BattleBreedRun` | Mind Training run controller (`SilentInstance`, `enterData.dungeon`, `curPhaseInfo`, `Quit(quitMode)`) |
| `Server/Model/BreedDungeon` | Local server-side dungeon model (`ModelBreedDungeon`, `BreedDungeonBalance`, `SetDeadStatus`, `baseInfo.beginTimestamp`, `fesActor`) |
| `GamePlay/Battle/BattleChallenge` / `GamePlay/BattleChanlenge/BattleChallengeRun` / `BattleChallengeHandler` | Consciousness Challenge mode runtime & level progression (note engine path spelling `battlechanlenge`) |
| `GamePlay/BattleTeamBossRush/BattleTeamBossRushRun` / `BattleTeamBossRushRunUtil` | Team BossRush flow, reward selection (`BossRushChooseReward`), and finish UI (`BattleUIFinishBossRush`) |
| `GamePlay/BattleTryout/BattleTryoutRun` | Training / Tryout battle flow (`BattlePrepareFesActor` Evotype selection) |
| `GamePlay/PlayerTrigger/PlayerTriggerFuncs` | Scripted player trigger callbacks (`OPFunc` hooks such as `trLS_lingerBehit` and `trLS_hitNum`) |
| `Window/BreedPrepareUI` / `SceneUIFesSelect` | Mind Training preparation room UI, Prototype picker, and Legacy Evotype selector |
| `Window/Dialog/TsDialogCmdHandler` & `Manager/TsDialogManager` | Lobby TV (`"IOTV"`) dialog entry table (`ShowIObjEntries`, `CheckExcludeFunc`) and command dispatch |
| `Window/Battle/BattleUI` & `BattleUI_Standalone` | Combat HUD (`BindActorSpecificSkillButtons`, potential/bless lists) |
| `Window/GameSettings` | In-game settings window (tabs, style widgets, controller cell navigation) |
| `Archive/ArchiveEnv` & `Manager/TsDataSaveManager` | Save slot tracking (`ArchiveEnv.ActiveSlot`, `PlayerData` key `"ActiveArchive"`) |

---

## 5. Character Attributes, Resource Slots & `FesActor` Data

### 5.1 `FesActor` Structure

A saved or active fighter build (`FesActor`) carries:
- `id` (hero/prototype ID, e.g. `100101` Ragna, `100201` Noel, `100301` Jin, `101101` Hakumen) & `uid` (runtime actor instance UID)
- `potentials`: learned Potentials (`STPotential` `{ id, level, strengthenLevel }`)
- `skills`: Inherited / Legacy skills (`{ id, fromActorId, level }`)
- `blesses`: Mind / Elemental Tactics (`STBless` `{ id, quality, source, active, timestamp }`)
- `talents`: prototype Talents (`{ id, level, quality, fromActorId }`)
- `baseAttrs` / `activeAttrs`: attribute array entries (`{ type, value }`)

### 5.2 Observed `FesActor` Attr Types & MP Slots

- **MP Slots** accessed via `actor.Attr.GetMP(slot)` / `SetMP(val, slot)` / `GetMPMax(slot)`:
  - Slot `2`: Primary MP pool (`MP_SLOT`)
  - Slot `3`: SP / Ultra skill energy
  - Slot `11`: Burst / Overload gauge
  - Slots `1`, `9`, `10`: Hero-specific / secondary energy pools
- **Common `FesActor` Attribute Types**:
  - `1`, `2`: Base MaxHP (`1`) & MaxHP % bonus (`2`, e.g. `4.0` = +400% MaxHP -> 500% total)
  - `3`, `4`, `6`, `7`, `8`, `9`, `18`, `19`: Attack, MaxMP / MaxMpAdd2 (`19`), Crit, Speed & combat stats
  - `92`, `97`, `99`: Health Flask base max (`92`), used count (`97`), extra max (`99`)
  - `113`, `114`, `121`: Reborn / Second-Wind base max (`113`), used (`114`), extra max (`121`)
  - `116`, `117`, `122`: Additive / lock survival attributes

---

## 6. Save Slots, SL Checkpoints & Mode Isolation Pitfalls

1. **Active Save Slot & `beginTimestamp`**:
   - `ArchiveEnv.ActiveSlot` tracks the active save slot (`1..10`, defaulting to `1`).
   - Inside `ModelBreedDungeon`, `baseInfo.beginTimestamp` is updated not only on run start, but also whenever a room completes or a run resumes (`BreedDungeonResume` / `NotifyServerForRestore`), while `fesActor.uid` reflects whichever squad member was active when the save flushed.
   - Therefore, SL matching must key active runs per slot **and** maintain a timestamp-indexed run history across member UIDs (`memberUids`), while blocking any checkpoint writes once `BattleBreedRun.Quit` or `BreedDungeonBalance` settlement has locked/completed the run.
2. **Keep Modes Strictly Isolated**:
   - External modes (`BattleTryout`, `BattleChallenge`, `BattleTeamBossRush`) share the same `BattleJs` runtime singleton as `BattleBreed`.
   - Any Mind Training SL restore caches (`slMemberData`, `slSharedRes`, `slSelfAttrDiff`, `slRestoredIds`) must be cleared on exit to `BattleLobby` (`not-rogue`) and guarded against running inside external modes, or Mind Training HP/Potentials will leak directly into Tryout/Challenge teammates.
