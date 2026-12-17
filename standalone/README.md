# Cross Tag (BlazBlue Entropy Effect) — Standalone Installer

A completely self-contained **4-character local tag-team** mod for **BlazBlue Entropy Effect** (Steam).  
Zero third-party mod-manager dependencies and zero extra mods required.

## Requirements
- Windows 10/11 + Steam version of **BlazBlue Entropy Effect** (tested on build `26424974`)
- Python 3.10+ with `UnityPy` and `lz4`:
  ```text
  pip install UnityPy lz4
  ```

## Install
1. **Close the game completely.**
2. Extract the mod archive anywhere on your PC, keeping `standalone/` together with `mod.json` and `files/`.
3. Open a terminal (`cmd` or PowerShell) in the `standalone/` folder and run:
   ```text
   python squad_installer.py install
   ```
   *(If Steam is installed in a custom path, run `python squad_installer.py install --game "<path-to-BlazblueEntropyEffect>"`.)*
4. Launch the game normally from Steam.

## Uninstall
1. **Close the game completely.**
2. In `standalone/`, run:
   ```text
   python squad_installer.py uninstall
   ```
   This restores your original `merge.json` / `manifest` and removes `m_crosstag.m`.

## Status Check
- In `standalone/`, run:
  ```text
  python squad_installer.py status
  ```

## In-Game Modes, Controls & Settings
- **Mind Training (Roguelike)**: Press **`T`** (or click **`[T] Squad Training / 联合意识训练`**) in the preparation room to pick 4 Prototypes + Legacy Evotypes sequentially.
- **Lobby TV — Squad Tryout / 联合试用**: Interact with the Lobby TV and choose **Squad Tryout** to form a 4-Evotype team without affecting single-player progression.
- **Lobby TV — Squad Challenge / 联合意识挑战**: Mirrors your single-player Challenge unlocks, allows any 4 distinct Evotypes without single-player usage restrictions, and grants no rewards/progress/records.
- **Lobby TV — Squad BossRush / 联合意识试炼（BossRush）**: Mirrors single-player unlocks, supports in-run rewards and 4-member No-Damage checks, without granting meta progression/records.
- **Settings -> Cross Tag / 联合** (automatically localized for EN / 简体中文 / 繁體中文 / 日本語 / 한국어):
  - **Joint Multiplier / 联合倍率**: `1x ~ 10x` (step `0.25x`, default `4x`, editable only outside battle). Scales enemy HP, stage countdown, rewards, extra time, and health flasks.
  - **Top-Left Squad HUD / 左上角状态UI**: Show (Default) or Hide the top-left 4-slot portrait + HP/MP bar HUD.
  - **Tag-Switch Slow Motion / 切人慢动作**: Off (Default) or On.
  - **Optimization Mode / 优化模式** *(Experimental)*: Off (Default) or On. Lingering tagged-out heroes automatically finish supported charge ultimates and follow-ups when unlocked and resources allow.
  - **Quick Sell Rewards / 简化出售确认**: Off (Default) or On. Skip hold-to-confirm delays and secondary confirmation dialogs when selling/skipping Potentials and Tactics.
  - **Skip Other Hold Prompts / 跳过其他长按**: Off (Default) or On. Shorten hold-to-confirm deploy buttons after selecting characters/Evotypes across modes (excludes delete/unlock).
  - **Tag Keys 1~4 / 联合切人键 1~4**: Click any slot cell to bind a custom key, `Alt/Ctrl/Shift` combo, or mouse side button (`Esc` cancels). Default: **`Alt + 1 / 2 / 3 / 4`**.
