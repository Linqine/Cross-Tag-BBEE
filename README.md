# Cross Tag — Local Tag Team Mod

**BlazBlue Entropy Effect (Steam)** · Version `1.0.3`

A completely self-contained **2–10 character local tag-team** mod for *BlazBlue Entropy Effect*. Build a custom-sized hero squad (default 4, adjustable 2–10 per save), tag between members mid-combat with active linger swaps, manage shared team progression, and play across Mind Training, Squad Tryout, Squad Challenge, and Squad BossRush.

No third-party mod manager or extra dependencies are required (works both **standalone** via the included installer and alongside compatible mod loaders).

- **Download (GitHub Releases)**: Grab `Cross-Tag-v1.0.3.zip` from the [Releases page](https://github.com/Linqine/Cross-Tag-BBEE/releases).
- **Reverse-Engineering & Modding Notes**: See [docs/REVERSE_ENGINEERING.md](docs/REVERSE_ENGINEERING.md) for clean-room technical documentation on PuerTS runtime hooking, `NOAH` JS XOR payloads, Protobuf data tables, localization hashes, and `AssetBundle` (`merge.json` / `FastManifest V3`) patching.

---

## Features / 核心功能

- **4-Member Local Tag Team / 四人本地联合切人**
  - Switch manually between up to 4 characters at any time in combat (default: `Alt + 1 / 2 / 3 / 4`, or click any slot in Settings to bind custom keys, combos, or mouse side buttons).
  - Outgoing character completes active animations/skills briefly before leaving the field (`Linger`), while the incoming character performs a dash entry.
  - Automatic switch on death; squad members revive at the start of the next room.
- **4 Playable Squad Modes / 四种联合模式**
  - **Mind Training (Roguelike) / 联合意识训练**: Press **`T`** (or click **`[T] Squad Training / 联合意识训练`**) in the preparation room to draft 4 distinct Prototypes & Legacy Evotypes sequentially. Rewards scale cleanly with your squad multiplier; room/event/shop character upgrades apply across teammates, and clearing a run lets you save Evotypes for your squad.
  - **Squad Tryout / 联合试用**: Access via the Lobby TV to form a 4-Evotype team without single-player usage restrictions or progression pollution.
  - **Squad Challenge / 联合意识挑战**: Mirrors your single-player Challenge unlock progress while allowing any 4 distinct Evotypes (no single-player usage locks; grants no rewards or records).
  - **Squad BossRush / 联合意识试炼（BossRush）**: Access via the Lobby TV with in-run BossRush rewards and 4-member No-Damage checks (no meta progression/rewards).
- **Top-Left Squad HUD / 左上角四人状态面板**
  - Displays all 4 members' portraits, slot indices, **HP bars**, and **MP bars**, modeled after co-op HUD styling (toggleable in Settings).
- **Cross Tag Settings (`Settings -> Cross Tag / Optimize / Lock-On`)**
  - **Cross Tag / 联合**: Joint Multiplier (`1x–10x`, step `0.25x`, default `4x`), Squad Size (`2–10`, per save), Top-Left Squad HUD, Entry Phase Duration (`0.00–0.60 s`, step `0.05 s`, default `0.15 s`; phase + invincible dodge), Tag-In / Assist Cooldowns (`0–5 s`), independent Tag-In / Assist prefix keys, up to 10 customizable slot keys, and Reset Defaults.
  - **Optimize / 优化**: Tag-Switch Slow Motion (duration bound to Entry Phase Duration), Tag-Out Optimization, Assist Optimization, Combo Optimization mode selector (`Classic` / `Smart (WIP)` / `Free (WIP)`), Quick Sell Rewards, Auto-Sell Excess Potentials, Auto-Sell Tactics (excludes Black Market), Master Mode (outside combat only), Skip Other Hold Prompts, and Reset Optimize Defaults.
  - **Lock-On / 锁定**: Lock-On System toggle (default On; Red/Green/Yellow/Unlocked states for chasing, assists, and combo optimization; turning it off defaults to unlocked while leaving basic optimization partially active), Icon Style (`Starwing` / `Up Triangle` / `Down Triangle`), Marker Size (`50%–150%`), Opacity (`0%–100%`), Red Lock Distance (`6–20 m`), Auto Lock-On, custom Lock-On Key & Visibility Key, and Reset Lock-On Defaults.
- **Multi-Language UI / 多语言界面支持**
  - Automatically follows your in-game language: **English**, **简体中文**, **繁體中文**, **日本語**, **한국어** (Western locales fall back cleanly to English).

---

## Installation / 安装方法

### Option A: Standalone (No Mod Loader Required / 独立安装，无需加载器)
1. **Requirements**: Windows 10/11, Steam version of *BlazBlue Entropy Effect* (tested on build `26424974`), and Python 3.10+ with `UnityPy` and `lz4`:
   ```text
   pip install UnityPy lz4
   ```
2. Download `Cross-Tag-v1.0.3.zip` from [Releases](https://github.com/Linqine/Cross-Tag-BBEE/releases) (or clone this repository) and extract it anywhere on your PC, keeping `mod.json`, `files/`, and `standalone/` together.
3. **Close the game completely.**
4. Open a terminal (`cmd` or PowerShell) in the extracted `cross-tag` folder and run:
   ```text
   python standalone\squad_installer.py install
   ```
   *(If Steam is installed in a custom path, pass `--game "<path-to-BlazblueEntropyEffect>"`.)*
5. Launch the game normally from Steam.

To uninstall cleanly: close the game and run `python standalone\squad_installer.py uninstall`.  
To check status: run `python standalone\squad_installer.py status`.

### Option B: With a Compatible Mod Loader (e.g. Zenith Terminal)
1. Place the `cross-tag` folder (containing `mod.json` and `files/`) inside your launcher's `mods/` directory.
2. Enable **`cross-tag`** and deploy/install mods as usual.

---

## Notes & Compatibility / 注意事项

- Requires **no external dependencies** (`dependencies: []`).
- Wait until outside of battle before changing **Joint Multiplier**.
- If a game update resets or modifies `StreamingAssets/ab`, run `python standalone\squad_installer.py uninstall`, verify Steam game integrity if needed, and re-run `python standalone\squad_installer.py install`.
- All mod configuration & runtime logs (`squad_select.json`, `squad.log`) are stored locally without touching Steam Cloud save structure or polluting single-player records in Tryout / Challenge / BossRush modes.
