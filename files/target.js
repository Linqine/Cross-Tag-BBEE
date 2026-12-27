/* =====================================================================
 * cross-tag / target.js — Manual Hard-Mark Lock-On Service (branch: feat/lock-on)
 * ---------------------------------------------------------------------
 * Appended to BattleJs. Exposes read/query contract at globalThis.__lsTarget.
 * Design principles:
 *   - Manual opt-in only: nothing is auto-locked unless the player presses E.
 *   - Short press E (< 350ms): lock best alive enemy (Boss > nearest),
 *     or cycle left-to-right across alive enemies if already locked.
 *   - Long press E (>= 350ms): cancel current lock immediately (with
 *     progressive cancelProgress 0..1 for reticle feedback).
 *   - Zero foreground interference: NEVER touches PlayerSelf.Dir, Input,
 *     ActionMgr, or Camera. Only squad lingering/assist systems query it.
 *   - Auto-clears on target death, room change, cutscene/pause exit, or wipe.
 * ===================================================================== */
(function () {
  "use strict";

  var G = globalThis;
  var CS = csharp_1;
  var U = Util_1.U;

  var BJ = exports.default;
  if (!BJ || !BJ.prototype) return;

  var LOGP = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad.log"; } catch (e0) { }
    try { var pd = CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad.log"; } catch (e1) { }
    return "@ROOT@/local_only/squad.log";
  })();
  var CFG_PATH = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad_select.json"; } catch (e0) { }
    try { var pd = CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad_select.json"; } catch (e1) { }
    return "@ROOT@/local_only/squad_select.json";
  })();
  var __cfgHydrated = 0;
  var DEFAULT_LOCK_RED_DIST = 12;
  var DEFAULT_LOCK_VIS_KEY = "R";
  var DEFAULT_AUTO_LOCK = "off";
  var DEFAULT_LOCK_ENABLED = "on";
  function hydrateLockCfg() {
    if (__cfgHydrated) return;
    __cfgHydrated = 1;
    try {
      var IO = CS && CS.System && CS.System.IO;
      if (IO && IO.File && IO.File.Exists && IO.File.Exists(CFG_PATH)) {
        var o = JSON.parse(String(IO.File.ReadAllText(CFG_PATH) || "{}"));
        if (o && typeof o === "object") {
          if (!G.__lsSquadOptsCache) G.__lsSquadOptsCache = {};
          var c = G.__lsSquadOptsCache;
          if (c.lockKey === undefined && o.lockKey !== undefined && String(o.lockKey).trim()) {
            c.lockKey = String(o.lockKey).trim();
          }
          if (c.lockVisKey === undefined && o.lockVisKey !== undefined && String(o.lockVisKey).trim()) {
            c.lockVisKey = String(o.lockVisKey).trim();
          }
          if (c.lockRedDist === undefined && o.lockRedDist !== undefined) {
            c.lockRedDist = String(o.lockRedDist);
          }
          if (c.autoLock === undefined && o.autoLock !== undefined) {
            c.autoLock = String(o.autoLock).trim();
          }
          if (c.lockEnabled === undefined && o.lockEnabled !== undefined) {
            c.lockEnabled = String(o.lockEnabled).trim();
          }
        }
      }
    } catch (eHyd) { }
  }
  function parseKeySpecRaw(raw, fallback) {
    var s = (raw != null) ? String(raw).trim() : "";
    if (!s) s = fallback || "E";
    var parts = s.split("+");
    var spec = { alt: false, ctrl: false, shift: false, keyName: "", raw: s };
    for (var i = 0; i < parts.length; i++) {
      var tk = String(parts[i] || "").trim();
      if (!tk) continue;
      if (tk === "Alt") spec.alt = true;
      else if (tk === "Ctrl") spec.ctrl = true;
      else if (tk === "Shift") spec.shift = true;
      else spec.keyName = tk;
    }
    if (!spec.keyName) { spec.keyName = fallback || "E"; spec.raw = spec.keyName; }
    return spec;
  }
  function readLockVisKeySpec() {
    var raw = "";
    try {
      hydrateLockCfg();
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockVisKey !== undefined && String(cache.lockVisKey).trim()) {
        raw = String(cache.lockVisKey).trim();
      }
    } catch (eK) { }
    return parseKeySpecRaw(raw, DEFAULT_LOCK_VIS_KEY);
  }
  function readLockEnabled() {
    try {
      hydrateLockCfg();
      var c = G.__lsSquadOptsCache;
      if (c && c.lockEnabled !== undefined) {
        var s = String(c.lockEnabled).trim().toLowerCase();
        return !(s === "off" || s === "false" || s === "0");
      }
    } catch (eLe) { }
    return DEFAULT_LOCK_ENABLED !== "off";
  }
  function readAutoLockEnabled() {
    try {
      hydrateLockCfg();
      var c = G.__lsSquadOptsCache;
      if (c && c.autoLock !== undefined) {
        var s = String(c.autoLock).trim();
        /* Support legacy non-"off" values ("boss"/"elite"/"red"/"near") as enabled */
        return s !== "" && s !== "off" && s !== "false" && s !== "0";
      }
    } catch (eAl) { }
    return DEFAULT_AUTO_LOCK === "on";
  }
  function readLockKeySpec() {
    var raw = "";
    try {
      hydrateLockCfg();
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockKey !== undefined && String(cache.lockKey).trim()) {
        raw = String(cache.lockKey).trim();
      }
    } catch (eK) { }
    if (!raw) raw = "E";
    var parts = raw.split("+");
    var spec = { alt: false, ctrl: false, shift: false, keyName: "", raw: raw };
    for (var i = 0; i < parts.length; i++) {
      var tk = String(parts[i] || "").trim();
      if (!tk) continue;
      if (tk === "Alt") spec.alt = true;
      else if (tk === "Ctrl") spec.ctrl = true;
      else if (tk === "Shift") spec.shift = true;
      else spec.keyName = tk;
    }
    if (!spec.keyName) { spec.keyName = "E"; spec.raw = "E"; }
    return spec;
  }
  function readLockRedDist() {
    try {
      hydrateLockCfg();
      var c = G.__lsSquadOptsCache;
      if (c && c.lockRedDist !== undefined) {
        var v = Number(c.lockRedDist);
        if (isFinite(v) && v >= 2) return Math.min(20, v);
      }
    } catch (eD) { }
    return DEFAULT_LOCK_RED_DIST;
  }
  function readLockRedAngle() {
    /* Pitch angle restriction removed for 2D side-scroller combat */
    return 90;
  }
  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " [target] " + m + "\n"); } catch (e) { }
  }

  var HOLD_CANCEL_MS = 400;      // hold E >= 400ms to unlock
  var HOLD_FEEDBACK_MS = 90;     // start shrinking reticle feedback after 90ms hold

  var T = G.__LS_TARGET = {
    markedUid: 0,
    markedActor: null,
    roomKey: null,
    snapMs: 0,
    lockColor: "none",
    lockReason: "",
    lockState: null,
    stateChangeMs: 0,
    tabDown: false,
    tabDownMs: 0,
    tabCancelFired: false,
    uiHidden: false,
    lastKeyRaw: "",
    lastVisKeyRaw: "",
    lastAutoLock: "",
    autoSuppressed: false,
    lastClearReason: "",
    lastClearMs: 0,
    tickFrame: -1,
    locks: 0,
    cycles: 0,
    cancels: 0
  };

  function num(v) {
    if (v === undefined || v === null) return 0;
    if (typeof v === "number") return v;
    if (typeof v === "object" && typeof v.value__ === "number") return v.value__;
    var x = Number(v);
    return isFinite(x) ? x : 0;
  }
  function fp(v) {
    if (typeof v === "number") return v;
    try { if (U && typeof U.FpToFloat === "function") return Number(U.FpToFloat(v)); } catch (e) { }
    try { if (v && typeof v.RawValue === "number") return v.RawValue / 65536; } catch (e2) { }
    var x = Number(v);
    return isFinite(x) ? x : NaN;
  }
  function nowMs() {
    try {
      if (CS.UnityEngine && CS.UnityEngine.Time && typeof CS.UnityEngine.Time.realtimeSinceStartup === "number") {
        return CS.UnityEngine.Time.realtimeSinceStartup * 1000;
      }
    } catch (e) { }
    return Date.now();
  }
  function getSquad() {
    return G.__LS_SQUAD || null;
  }
  function getBattle() {
    var S = getSquad();
    if (S && S.battle) return S.battle;
    try {
      if (CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur) {
        return CS.GamePlay.BattleBase.Cur;
      }
    } catch (e) { }
    return null;
  }
  function sameActor(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    try { if (a.Pointer && b.Pointer && typeof a.Pointer.Equals === "function" && a.Pointer.Equals(b.Pointer)) return true; } catch (e) { }
    try { var ua = num(a.UniqueId), ub = num(b.UniqueId); if (ua > 0 && ua === ub) return true; } catch (e2) { }
    return false;
  }
  function uidOf(a) {
    try { return num(a && a.UniqueId) || 0; } catch (e) { return 0; }
  }
  function isReadyState(battle) {
    try {
      if (!battle) return false;
      var st = num(battle.BattleState);
      var S = getSquad();
      var sqT = (G.__lsSquad && G.__lsSquad.__t) || (S && S.__t);
      if (sqT && typeof sqT.isBattleReadyState === "function") return !!sqT.isBattleReadyState(st);
      var r = (CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.Run !== undefined)
        ? num(CS.GamePlay.BattleState.Run) : 1;
      var e = (CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.End !== undefined)
        ? num(CS.GamePlay.BattleState.End) : 2;
      return st === r || st === e || st === 0 || st < 0;
    } catch (e) { return false; }
  }
  function isGamePaused() {
    try {
      if (CS.UnityEngine && CS.UnityEngine.Time && typeof CS.UnityEngine.Time.timeScale === "number") {
        if (CS.UnityEngine.Time.timeScale <= 0.001) return true;
      }
    } catch (e) { }
    return false;
  }
  function canAcceptInput(battle) {
    var S = getSquad();
    if (!S || !S.members || !S.members.length) return false;
    if (!battle || !isReadyState(battle)) return false;
    if (S.roomTx || S.inDie) return false;
    if (isGamePaused()) return false;
    try {
      var BUI = CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur;
      if (BUI && BUI.PlayerSelf && BUI.PlayerSelf.CinemaControl) return false;
    } catch (eCc) { }
    return true;
  }

  function actorBindPos(a, bindType) {
    if (!a) return null;
    try {
      if (typeof a.GetGlobalPosByBindPosType === "function" && U && typeof U.Fp2ToVector2 === "function") {
        var v = U.Fp2ToVector2(a.GetGlobalPosByBindPosType(bindType));
        if (v && isFinite(num(v.x)) && isFinite(num(v.y))) {
          return { x: num(v.x), y: num(v.y) };
        }
      }
    } catch (e0) { }
    return null;
  }
  function actorVisualZ(a) {
    try {
      var vt = a && a.ActorModel && a.ActorModel.VisualTransform;
      if (vt && vt.position && isFinite(num(vt.position.z))) return num(vt.position.z);
    } catch (eZ) { }
    return 0;
  }
  function actorBehitBounds(a) {
    try {
      var bbm = a && a.BehitBoxMgr;
      var lst = bbm && bbm.BehitBoxList;
      if (!lst) return null;
      var cnt = (lst.Count != null) ? num(lst.Count) : (lst.length || 0);
      if (!(cnt > 0)) return null;
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      var found = 0;
      for (var i = 0; i < cnt; i++) {
        var bx = (typeof lst.get_Item === "function") ? lst.get_Item(i) : lst[i];
        if (!bx || !bx.gameObject || !bx.gameObject.activeInHierarchy) continue;
        var bc = bx.boxCollider;
        if (bc && bc.bounds) {
          var sz = bc.bounds.size;
          var sx = sz ? num(sz.x) : 0, sy = sz ? num(sz.y) : 0;
          if (sx > 0.05 && sy > 0.05) {
            var mn = bc.bounds.min, mx = bc.bounds.max;
            var x0 = num(mn.x), y0 = num(mn.y), x1 = num(mx.x), y1 = num(mx.y);
            if (isFinite(x0) && isFinite(y0) && isFinite(x1) && isFinite(y1)) {
              if (x0 < minX) minX = x0;
              if (x1 > maxX) maxX = x1;
              if (y0 < minY) minY = y0;
              if (y1 > maxY) maxY = y1;
              found++;
            }
          }
        }
      }
      if (found > 0 && maxX > minX && maxY > minY) {
        var cx = (minX + maxX) * 0.5;
        var cy = (minY + maxY) * 0.5;
        return {
          center: { x: cx, y: cy },
          top: { x: cx, y: maxY },
          bottom: { x: cx, y: minY }
        };
      }
    } catch (eBb) { }
    return null;
  }
  function actorPos(a) {
    if (!a) return null;
    var hb = actorBehitBounds(a);
    if (hb && hb.center) return hb.center;
    var ABP = CS.GamePlay && CS.GamePlay.ActorBindPos;
    if (ABP && ABP.BehitBoxCenter !== undefined) {
      var bbc = actorBindPos(a, ABP.BehitBoxCenter);
      if (bbc) return bbc;
    }
    var ctr = actorBindPos(a, (ABP && ABP.Center !== undefined) ? ABP.Center : 1);
    if (ctr) return ctr;
    try {
      var ap = a.ActorPosition;
      if (ap && ap.Position) {
        var x = fp(ap.Position.x), y = fp(ap.Position.y);
        if (isFinite(x) && isFinite(y)) return { x: x, y: y + 0.85 };
      }
    } catch (e1) { }
    try {
      var p = a.Position;
      if (p) {
        var px = num(p.x), py = num(p.y);
        if (isFinite(px) && isFinite(py)) return { x: px, y: py + 0.85 };
      }
    } catch (e2) { }
    return null;
  }

  var __mcCache = {};
  var __xlsxMod = null;
  function getMonsterMeta(baseId) {
    if (!(baseId > 0)) return null;
    if (__mcCache[baseId] !== undefined) return __mcCache[baseId];
    var meta = { skip: false, boss: false, elite: false, name: "", tag: "" };
    try {
      if (!__xlsxMod) {
        try { __xlsxMod = require("Gen/Xlsx"); } catch (e0) { __xlsxMod = false; }
      }
      var MC = (__xlsxMod && __xlsxMod.Xlsx && __xlsxMod.Xlsx.MonsterConfig) || null;
      var cfg = (MC && typeof MC.Get === "function") ? MC.Get(baseId, 1) : null;
      if (cfg) {
        var res = String((cfg.actorResistance !== undefined ? cfg.actorResistance : cfg.ActorResistance) || "");
        var ext = String((cfg.extParams !== undefined ? cfg.extParams : cfg.ExtParams) || "");
        var nm = String((cfg.name !== undefined ? cfg.name : cfg.Name) || "");
        meta.name = nm;
        meta.tag = ext;
        /* In BBEE MonsterConfig, many elites carry "Tag=Boss,Elite,NoCopy" (or "CellsElite").
         * Check Elite BEFORE pure Boss so Boss-priority and Elite-priority both classify accurately. */
        var isElite = /Elite/i.test(ext);
        var isBoss = !isElite && /\bBoss\b|\bTaBoss\b/i.test(ext);
        meta.elite = isElite;
        meta.boss = isBoss;
        if (!isBoss && !isElite) {
          if (/\b(Stuff|Trap|Friend|CantBeHit|Trivial)\b/i.test(ext)) meta.skip = true;
          else if (/\bTargetIgnore\b/i.test(res)) meta.skip = true;
        }
      } else if (baseId >= 900000 && baseId < 1100000) {
        /* Fallback for breakable room props (stuff_pot*) when table lookup unavailable */
        meta.skip = true;
      }
    } catch (eM) {
      if (baseId >= 900000 && baseId < 1100000) meta.skip = true;
    }
    __mcCache[baseId] = meta;
    return meta;
  }

  function isMonsterElite(a, baseId) {
    if (baseId > 0) {
      var meta = getMonsterMeta(baseId);
      if (meta && meta.elite) return true;
      if (meta && meta.boss) return false;
    }
    try {
      var tag = a.ActorSettings && a.ActorSettings.Tag ? String(a.ActorSettings.Tag) : "";
      if (tag && /Elite/i.test(tag)) return true;
    } catch (e0) { }
    try {
      var mt = a.MonsterType;
      if (mt !== undefined && mt !== null && String(mt) === "Elite") return true;
    } catch (e1) { }
    try {
      var nm = String(a.ActorName || a.name || "");
      if (nm && /elite/i.test(nm)) return true;
    } catch (e2) { }
    return false;
  }

  function isMonsterBoss(a, baseId) {
    if (baseId > 0) {
      var meta = getMonsterMeta(baseId);
      if (meta && meta.elite) return false;
      if (meta && meta.boss) return true;
    }
    try {
      var tag = a.ActorSettings && a.ActorSettings.Tag ? String(a.ActorSettings.Tag) : "";
      if (tag && /Elite/i.test(tag)) return false;
    } catch (eT) { }
    try { if (a.IsBoss === true) return true; } catch (e0) { }
    try {
      var mt = a.MonsterType;
      if (mt !== undefined && mt !== null) {
        var s = String(mt);
        if (s === "Boss" || s === "EliteBoss" || s === "FinalBoss") return true;
        if (num(mt) >= 2 && s !== "Normal" && s !== "Elite" && s !== "Summon") return true;
      }
    } catch (e1) { }
    try {
      var nm = String(a.ActorName || a.name || "");
      if (nm && /boss/i.test(nm) && !/elite/i.test(nm)) return true;
    } catch (e2) { }
    return false;
  }

  function isSquadMemberActor(a) {
    if (!a) return false;
    var S = getSquad();
    if (!S || !S.members || !S.members.length) return false;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor && sameActor(m.actor, a)) return true;
    }
    return false;
  }

  function isFriendlySummon(a, ps, baseId) {
    if (!a) return false;
    var checkOwner = function (owner) {
      if (!owner || sameActor(owner, a)) return false;
      try { if (owner.IsMonster === false) return true; } catch (eOm) { }
      if (ps && sameActor(owner, ps)) return true;
      if (isSquadMemberActor(owner)) return true;
      return false;
    };
    try { if (checkOwner(a.RootCaster)) return true; } catch (eRc) { }
    try { if (checkOwner(a.Caster)) return true; } catch (eCs) { }
    try {
      var tm = a.TagMgr;
      if (tm && typeof tm.HasTag === "function") {
        if (tm.HasTag("rc_frog") || tm.HasTag("rc_lightrod") || tm.HasTag("rc_gi")) return true;
      }
    } catch (eTm) { }
    try {
      var nm = a.ActionMgr ? String(a.ActionMgr.CurrentActionName || "") : "";
      if (nm && /^(ArrowTower|GinTrap|SkillA_blade|SkillA_falcon|rc_frog|frog_|lightrod|lightning_rod)/i.test(nm)) {
        if (!isMonsterBoss(a, baseId) && !isMonsterElite(a, baseId)) return true;
      }
    } catch (eAn) { }
    return false;
  }

  function isValidEnemy(a, ps) {
    if (!a) return false;
    try { if (a.IsMonster !== true) return false; } catch (e0) { return false; }
    if (ps && sameActor(a, ps)) return false;
    var bidPre = 0;
    try { bidPre = num(a.BaseID) || 0; } catch (eBp) { bidPre = 0; }
    if (isFriendlySummon(a, ps, bidPre)) return false;
    try { if (!a.LogicActiveState) return false; } catch (e1) { return false; }
    try { if (a.Attr && a.Attr.IsHPZero) return false; } catch (e2) { }
    try {
      var wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy;
      if (wdEnum !== undefined && a.ActiveState === wdEnum) return false;
    } catch (e3) { }
    try {
      var at = a.ActionMgr ? a.ActionMgr.CurrentActionType : null;
      if (at === "Dead" || num(at) === 8) return false;
    } catch (e4) { }
    try {
      var bid = num(a.BaseID) || 0;
      if (bid > 0) {
        var meta = getMonsterMeta(bid);
        if (meta && meta.skip) return false;
      }
    } catch (e5) { }
    try {
      var tag = a.ActorSettings && a.ActorSettings.Tag ? String(a.ActorSettings.Tag) : "";
      if (tag && /\b(Stuff|Trap|Friend|CantBeHit|Trivial)\b/i.test(tag) && !/\bBoss\b/i.test(tag)) return false;
    } catch (e6) { }
    return true;
  }

  function resolveWorldCamera() {
    try { if (CS.UnityEngine && CS.UnityEngine.Camera && CS.UnityEngine.Camera.main) return CS.UnityEngine.Camera.main; } catch (e0) { }
    try {
      var bt = getBattle();
      if (bt && bt.BattleCamera) return bt.BattleCamera;
    } catch (e1) { }
    return null;
  }

  function isPosOnScreen(pos, cam) {
    if (!pos) return false;
    var c = cam || resolveWorldCamera();
    if (!c || !CS.UnityEngine || !CS.UnityEngine.Vector3) return true;
    try {
      var vp = c.WorldToViewportPoint(new CS.UnityEngine.Vector3(pos.x, pos.y, 0));
      if (!vp || vp.z < 0) return false;
      return vp.x >= -0.02 && vp.x <= 1.02 && vp.y >= -0.02 && vp.y <= 1.02;
    } catch (e) { return true; }
  }

  function getCandidates(battle, opts) {
    var bt = battle || getBattle();
    var out = [];
    if (!bt || !bt.PlayerObjMgr || !bt.PlayerObjMgr.ActorList) return out;
    var ps = null;
    try { ps = bt.PlayerSelf; } catch (ePs) { }
    var list = bt.PlayerObjMgr.ActorList;
    var cnt = 0;
    try { cnt = list.Count != null ? num(list.Count) : (list.length || 0); } catch (eC) { return out; }
    var cam = resolveWorldCamera();
    var onlyVisible = !!(opts && opts.onlyVisible);
    for (var i = 0; i < cnt; i++) {
      var a = null;
      try { a = (typeof list.get_Item === "function") ? list.get_Item(i) : list[i]; } catch (eI) { a = null; }
      if (!isValidEnemy(a, ps)) continue;
      var uid = uidOf(a);
      var baseId = 0;
      try { baseId = num(a.BaseID) || 0; } catch (eBi) { }
      var pos = actorPos(a);
      var onScreen = isPosOnScreen(pos, cam);
      if (onlyVisible && !onScreen) continue;
      var elite = isMonsterElite(a, baseId);
      var boss = isMonsterBoss(a, baseId);
      var hp = NaN, maxHp = NaN;
      try {
        if (a.Attr) {
          hp = fp(a.Attr.HP);
          if (a.Attr.MaxHP !== undefined) maxHp = fp(a.Attr.MaxHP);
          else if (a.Attr.HPMax !== undefined) maxHp = fp(a.Attr.HPMax);
        }
      } catch (eHp) { }
      out.push({ actor: a, uid: uid, baseId: baseId, pos: pos, onScreen: onScreen, boss: boss, elite: elite, hp: hp, maxHp: maxHp });
    }
    return out;
  }

  function getSelectableCandidates(battle) {
    var vis = getCandidates(battle, { onlyVisible: true });
    /* Exclude static 1-HP props/traps when real combat enemies are visible on screen */
    var real = vis.filter(function (c) { return !(isFinite(c.maxHp) && c.maxHp <= 1.5); });
    if (real.length) return real;
    if (vis.length) return vis;
    /* Fallback: if camera check unavailable or no enemy currently inside frame, pick real enemies */
    var all = getCandidates(battle, { onlyVisible: false });
    var realAll = all.filter(function (c) { return !(isFinite(c.maxHp) && c.maxHp <= 1.5); });
    return realAll.length ? realAll : all;
  }

  function f2(v) {
    try { if (U && typeof U.FloatToFp === "function") return U.FloatToFp(v); } catch (e) { }
    return v;
  }
  function v2ToFp2(x, y) {
    try {
      if (U && typeof U.Vector2ToFp2 === "function" && CS.UnityEngine && CS.UnityEngine.Vector2) {
        return U.Vector2ToFp2(new CS.UnityEngine.Vector2(x, y));
      }
    } catch (e0) { }
    try {
      var Fp2 = CS.Unity && CS.Unity.Mathematics && CS.Unity.Mathematics.FixedPoint && CS.Unity.Mathematics.FixedPoint.Fp2;
      if (Fp2) return new Fp2(f2(x), f2(y));
    } catch (e1) { }
    return null;
  }
  var __solidMaskCache = 0;
  var __solidMaskTried = 0;
  function resolveSolidLayerMask() {
    if (__solidMaskTried) return __solidMaskCache;
    __solidMaskTried = 1;
    try {
      var AD = CS && CS.GamePlay && CS.GamePlay.ActorDefine;
      var CF = CS && CS.GamePlay && CS.GamePlay.CollisionFilter;
      if (AD && typeof AD.CollisionFilterToLayerMask === "function" && CF) {
        var bits = 0;
        if (CF.Solid !== undefined) bits |= CF.Solid;
        if (CF.AirWall !== undefined) bits |= CF.AirWall;
        if (!bits) bits = 1;
        var lm = AD.CollisionFilterToLayerMask(bits);
        if (!lm && CF.Solid !== undefined) lm = AD.CollisionFilterToLayerMask(CF.Solid);
        __solidMaskCache = lm || 0;
      }
    } catch (eLm) { __solidMaskCache = 0; }
    return __solidMaskCache;
  }
  function checkTargetHittable(a) {
    if (!a) return { ok: false, reason: "no-actor" };
    try {
      if (a.RenderActiveState === false) return { ok: false, reason: "hidden" };
    } catch (eRa) { }
    try {
      if (typeof a.GetInvincipalLevel === "function") {
        var il = num(a.GetInvincipalLevel());
        if (il > 0) return { ok: false, reason: "invuln:" + il };
      }
    } catch (eIv) { }
    try {
      var bbm = a.BehitBoxMgr;
      if (bbm) {
        if (bbm.m_behitBoxEnabled === false) return { ok: false, reason: "no-behit" };
        var lst = bbm.BehitBoxList;
        if (lst) {
          var cnt = (lst.Count != null) ? num(lst.Count) : (lst.length || 0);
          if (cnt > 0) {
            var anyActive = false;
            for (var i = 0; i < cnt; i++) {
              var bx = (typeof lst.get_Item === "function") ? lst.get_Item(i) : lst[i];
              if (bx && bx.gameObject && bx.gameObject.activeInHierarchy) { anyActive = true; break; }
            }
            if (!anyActive) return { ok: false, reason: "behit-off" };
          }
        }
      }
    } catch (eBb) { }
    return { ok: true, reason: "ok" };
  }
  function checkTerrainBlocked(ps, target, pPos, tPos) {
    if (!ps || !pPos || !tPos) return false;
    var dx = tPos.x - pPos.x;
    var dy = tPos.y - pPos.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (!(dist > 1.0)) return false;
    try {
      var ap = ps.ActorPosition;
      var mask = resolveSolidLayerMask();
      if (!ap || typeof ap.CheckCollideWithNoMove !== "function" || !mask) return false;
      var nx = dx / dist, ny = dy / dist;
      var castLen = Math.max(0.2, dist - 0.65);
      var dirFp = v2ToFp2(nx, ny);
      if (!dirFp) return false;
      var hit = ap.CheckCollideWithNoMove(dirFp, f2(castLen), mask, false);
      if (!hit || !hit.collider) return false;
      var hd = fp(hit.distance);
      if (!isFinite(hd) || hd >= dist - 0.55) return false;
      /* Ignore floor-grazing hit immediately under PlayerSelf feet on nearly flat LOS */
      if (hd <= 0.18 && Math.abs(dy) < 0.35 && hit.normal) {
        var hny = Math.abs(fp(hit.normal.y));
        if (isFinite(hny) && hny > 0.75) return false;
      }
      return true;
    } catch (eObs) {
      return false;
    }
  }
  function evaluateLockState(battle) {
    var tgt = T.markedActor;
    var ps = null;
    try { ps = battle ? battle.PlayerSelf : null; } catch (ePs) { }
    if (!tgt || !ps || !isValidEnemy(tgt, ps)) {
      T.lockColor = "none";
      T.lockReason = "";
      T.lockState = null;
      return null;
    }
    var pPos = actorPos(ps);
    var tPos = actorPos(tgt);
    var dx = (pPos && tPos) ? (tPos.x - pPos.x) : 0;
    var dy = (pPos && tPos) ? (tPos.y - pPos.y) : 0;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var angleDeg = (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001)
      ? (Math.atan2(Math.abs(dy), Math.max(Math.abs(dx), 0.001)) * 180 / Math.PI)
      : 0;
    var maxDist = readLockRedDist();
    var maxAngle = 90;

    var hitRes = checkTargetHittable(tgt);
    var color = "red";
    var reason = "ok";
    var blocked = false;
    if (!hitRes.ok) {
      color = "yellow";
      reason = hitRes.reason;
    } else if (dist > maxDist) {
      color = "green";
      reason = "far";
    } else {
      blocked = checkTerrainBlocked(ps, tgt, pPos, tPos);
      if (blocked) {
        color = "yellow";
        reason = "wall";
      }
    }

    var prevColor = T.lockColor;
    var prevReason = T.lockReason;
    T.lockColor = color;
    T.lockReason = reason;
    T.lockState = {
      color: color,
      reason: reason,
      dist: dist,
      dx: dx,
      dy: dy,
      angleDeg: angleDeg,
      maxDist: maxDist,
      maxAngle: maxAngle,
      hittable: hitRes.ok,
      blocked: blocked
    };
    if (prevColor !== color || (prevColor === "yellow" && prevReason !== reason)) {
      if (prevColor !== color && prevColor !== "none") T.stateChangeMs = nowMs();
      log("state uid=" + T.markedUid + " " + color + " reason=" + reason +
          " dist=" + dist.toFixed(1) + "/" + maxDist +
          " ang=" + angleDeg.toFixed(0) + "/" + maxAngle);
    }
    return T.lockState;
  }

  function clear(reason) {
    var had = !!T.markedActor || T.markedUid > 0;
    var prevUid = T.markedUid;
    T.markedUid = 0;
    T.markedActor = null;
    T.lockColor = "none";
    T.lockReason = "";
    T.lockState = null;
    if (had) {
      T.lastClearReason = String(reason || "clear");
      T.lastClearMs = nowMs();
      if (reason === "e-hold" || reason === "manual") T.cancels++;
      log("unlock uid=" + prevUid + " reason=" + T.lastClearReason);
    }
    return had;
  }

  function setMark(entry, how) {
    if (!entry || !entry.actor) return false;
    var prevUid = T.markedUid;
    T.markedUid = entry.uid || 0;
    T.markedActor = entry.actor;
    T.snapMs = nowMs();
    T.lastClearReason = "";
    if (how === "lock" || how === "auto") T.locks++;
    else if (how === "cycle") T.cycles++;
    log(how + " uid=" + T.markedUid +
        (entry.baseId ? " id=" + entry.baseId : "") +
        (prevUid && prevUid !== T.markedUid ? " prev=" + prevUid : "") +
        " boss=" + (entry.boss ? 1 : 0) +
        " elite=" + (entry.elite ? 1 : 0) +
        " vis=" + (entry.onScreen ? 1 : 0) +
        (isFinite(entry.hp) ? " hp=" + entry.hp.toFixed(0) + (isFinite(entry.maxHp) ? "/" + entry.maxHp.toFixed(0) : "") : "") +
        (entry.pos ? " pos=" + entry.pos.x.toFixed(2) + "," + entry.pos.y.toFixed(2) : ""));
    return true;
  }

  function evalCandidateLockColor(ps, pPos, entry, maxDist) {
    if (!entry || !entry.actor) return "yellow";
    var hitRes = checkTargetHittable(entry.actor);
    if (!hitRes.ok) return "yellow";
    var tPos = entry.pos;
    if (!pPos || !tPos) return "red";
    var dx = tPos.x - pPos.x;
    var dy = tPos.y - pPos.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > maxDist) return "green";
    if (checkTerrainBlocked(ps, entry.actor, pPos, tPos)) return "yellow";
    return "red";
  }

  function colorRank(c) {
    if (c === "red") return 0;
    if (c === "green") return 1;
    return 2;
  }

  function actorBounds(a) {
    var vz = actorVisualZ(a);
    var hb = actorBehitBounds(a);
    if (hb && hb.center && hb.top && hb.bottom) {
      return {
        center: { x: hb.center.x, y: hb.center.y, z: vz },
        top: { x: hb.top.x, y: hb.top.y, z: vz },
        bottom: { x: hb.bottom.x, y: hb.bottom.y, z: vz }
      };
    }
    var center = actorPos(a);
    if (!center) return null;
    var ABP = CS.GamePlay && CS.GamePlay.ActorBindPos;
    var top = null, bottom = null;
    if (ABP) {
      if (ABP.BehitBoxTop !== undefined) top = actorBindPos(a, ABP.BehitBoxTop);
      if ((!top || top.y <= center.y + 0.05) && ABP.Top !== undefined) top = actorBindPos(a, ABP.Top);
      if (ABP.BehitBoxBottom !== undefined) bottom = actorBindPos(a, ABP.BehitBoxBottom);
      if ((!bottom || bottom.y >= center.y - 0.05) && ABP.Origin !== undefined) bottom = actorBindPos(a, ABP.Origin);
    }
    var halfH = 0.95;
    if (top && isFinite(top.y) && top.y > center.y + 0.15) {
      halfH = Math.max(halfH, Math.min(4.0, top.y - center.y));
    }
    var topPt = (!top || !isFinite(top.y) || top.y <= center.y + 0.1)
      ? { x: center.x, y: center.y + halfH, z: vz }
      : { x: center.x, y: top.y, z: vz };
    var botPt = (!bottom || !isFinite(bottom.y) || bottom.y >= center.y - 0.1)
      ? { x: center.x, y: center.y - halfH, z: vz }
      : { x: center.x, y: bottom.y, z: vz };
    return { center: { x: center.x, y: center.y, z: vz }, top: topPt, bottom: botPt };
  }

  function pickByPriority(cands, battle) {
    /* Unified priority chain: Boss > Elite > Red Lock > Nearest (tie-break by uid) */
    if (!cands || !cands.length) return null;
    var ps = null;
    try { ps = battle ? battle.PlayerSelf : null; } catch (ePs) { }
    var pPos = ps ? actorPos(ps) : null;
    var maxDist = readLockRedDist();
    var maxAngle = readLockRedAngle();
    var scored = cands.map(function (c) {
      var dist = (pPos && c.pos) ? Math.hypot(c.pos.x - pPos.x, c.pos.y - pPos.y) : 9999;
      var cr = colorRank(evalCandidateLockColor(ps, pPos, c, maxDist, maxAngle));
      return { c: c, dist: dist, cr: cr };
    });
    scored.sort(function (a, b) {
      if (a.c.boss !== b.c.boss) return a.c.boss ? -1 : 1;
      if (a.c.elite !== b.c.elite) return a.c.elite ? -1 : 1;
      if (a.cr !== b.cr) return a.cr - b.cr;
      if (Math.abs(a.dist - b.dist) > 0.15) return a.dist - b.dist;
      return (a.c.uid || 0) - (b.c.uid || 0);
    });
    return scored[0].c;
  }

  function pickBestInitial(cands, battle) {
    return pickByPriority(cands, battle);
  }

  function tryAutoLock(battle) {
    if (!battle || T.markedActor || T.autoSuppressed) return false;
    var cands = getSelectableCandidates(battle);
    if (!cands.length) return false;
    var best = pickByPriority(cands, battle);
    if (!best) return false;
    return setMark(best, "auto");
  }

  function cycle(battle) {
    if (!readLockEnabled()) return false;
    var bt = battle || getBattle();
    var cands = getSelectableCandidates(bt);
    if (!cands.length) {
      if (T.markedActor || T.markedUid > 0) clear("no-enemies");
      return false;
    }
    if (!T.markedActor) {
      return setMark(pickBestInitial(cands, bt), "lock");
    }
    /* Ordered left-to-right for predictable 2D cycling */
    var sorted = cands.slice().sort(function (a, b) {
      var ax = a.pos ? a.pos.x : 0;
      var bx = b.pos ? b.pos.x : 0;
      if (Math.abs(ax - bx) > 0.05) return ax - bx;
      return (a.uid || 0) - (b.uid || 0);
    });
    var curIdx = -1;
    for (var i = 0; i < sorted.length; i++) {
      if ((T.markedUid > 0 && sorted[i].uid === T.markedUid) || sameActor(sorted[i].actor, T.markedActor)) {
        curIdx = i;
        break;
      }
    }
    if (curIdx < 0) return setMark(pickBestInitial(cands, bt), "lock");
    var nextIdx = (curIdx + 1) % sorted.length;
    return setMark(sorted[nextIdx], sorted.length > 1 ? "cycle" : "lock");
  }

  function validateCurrent(battle) {
    var S = getSquad();
    var rk = S ? (S.roomKey || null) : null;
    if (rk !== T.roomKey) {
      if (T.markedActor || T.markedUid > 0) clear("room-change");
      T.roomKey = rk;
      T.autoSuppressed = false;
      T.tabDown = false;
      T.tabCancelFired = false;
    }
    if (!T.markedActor) return;
    var ps = null;
    try { ps = battle ? battle.PlayerSelf : null; } catch (eP) { }
    if (!isValidEnemy(T.markedActor, ps)) {
      /* Try refreshing actor handle by UniqueId once in case of wrapper refresh */
      if (T.markedUid > 0 && battle) {
        var cands = getCandidates(battle);
        for (var i = 0; i < cands.length; i++) {
          if (cands[i].uid === T.markedUid) {
            T.markedActor = cands[i].actor;
            return;
          }
        }
      }
      clear("target-dead");
    }
  }

  function pollLockKey(battle) {
    var I = null, K = null;
    try { I = CS.UnityEngine.Input; K = CS.UnityEngine.KeyCode; } catch (e0) { return; }
    if (!I || !K) return;

    var spec = readLockKeySpec();
    if (T.lastKeyRaw && T.lastKeyRaw !== spec.raw) {
      T.tabDown = false;
      T.tabCancelFired = false;
    }
    T.lastKeyRaw = spec.raw;

    var kc = K[spec.keyName];
    if (kc === undefined) return;
    var altHeld = !!(K.LeftAlt !== undefined && I.GetKey(K.LeftAlt)) || !!(K.RightAlt !== undefined && I.GetKey(K.RightAlt));
    var ctrlHeld = !!(K.LeftControl !== undefined && I.GetKey(K.LeftControl)) || !!(K.RightControl !== undefined && I.GetKey(K.RightControl));
    var shiftHeld = !!(K.LeftShift !== undefined && I.GetKey(K.LeftShift)) || !!(K.RightShift !== undefined && I.GetKey(K.RightShift));
    var modOk = (!!spec.alt === altHeld && !!spec.ctrl === ctrlHeld && !!spec.shift === shiftHeld);

    var keyHeld = false;
    try { keyHeld = !!I.GetKey(kc); } catch (e1) { keyHeld = false; }
    var downNow = T.tabDown ? keyHeld : (keyHeld && modOk);
    var clk = nowMs();

    if (downNow && !T.tabDown) {
      T.tabDown = true;
      T.tabDownMs = clk;
      T.tabCancelFired = false;
    } else if (downNow && T.tabDown) {
      if (!T.tabCancelFired && (clk - T.tabDownMs) >= HOLD_CANCEL_MS) {
        T.tabCancelFired = true;
        T.autoSuppressed = true;
        clear("e-hold");
      }
    } else if (!downNow && T.tabDown) {
      var wasCanceled = T.tabCancelFired;
      T.tabDown = false;
      T.tabCancelFired = false;
      if (!wasCanceled) {
        T.autoSuppressed = false;
        cycle(battle);
      }
    }
  }

  function pollLockVisKey() {
    var I = null, K = null;
    try { I = CS.UnityEngine.Input; K = CS.UnityEngine.KeyCode; } catch (e0) { return; }
    if (!I || !K) return;
    var spec = readLockVisKeySpec();
    T.lastVisKeyRaw = spec.raw;
    var kc = K[spec.keyName];
    if (kc === undefined) return;
    var altHeld = !!(K.LeftAlt !== undefined && I.GetKey(K.LeftAlt)) || !!(K.RightAlt !== undefined && I.GetKey(K.RightAlt));
    var ctrlHeld = !!(K.LeftControl !== undefined && I.GetKey(K.LeftControl)) || !!(K.RightControl !== undefined && I.GetKey(K.RightControl));
    var shiftHeld = !!(K.LeftShift !== undefined && I.GetKey(K.LeftShift)) || !!(K.RightShift !== undefined && I.GetKey(K.RightShift));
    if (!!spec.alt !== altHeld || !!spec.ctrl !== ctrlHeld || !!spec.shift !== shiftHeld) return;
    var pressed = false;
    try { pressed = !!I.GetKeyDown(kc); } catch (e1) { pressed = false; }
    if (pressed) {
      T.uiHidden = !T.uiHidden;
      log("reticle vis=" + (T.uiHidden ? "hidden" : "shown") + " key=" + spec.raw);
    }
  }

  function actorVelocity(a) {
    if (!a) return { vx: 0, vy: 0 };
    var best = { vx: 0, vy: 0 };
    var ap = a.ActorPosition;
    if (ap) {
      try {
        var rv = ap.RealVelocityByDeltaPos;
        if (rv) {
          var rvx = fp(rv.x), rvy = fp(rv.y);
          if (isFinite(rvx) && isFinite(rvy) && (Math.abs(rvx) > 0.05 || Math.abs(rvy) > 0.05)) {
            best = { vx: rvx, vy: rvy };
          }
        }
      } catch (e0) { }
      if (Math.abs(best.vx) <= 0.05) {
        try {
          var cv = ap.CurPhysicsVelocity;
          if (cv) {
            var cvx = fp(cv.x), cvy = fp(cv.y);
            if (isFinite(cvx) && isFinite(cvy) && (Math.abs(cvx) > 0.05 || Math.abs(cvy) > 0.05)) {
              best = { vx: cvx, vy: cvy };
            }
          }
        } catch (e1) { }
      }
    }
    if (Math.abs(best.vx) <= 0.05 && T.velTrack && T.velTrack.actor === a && (nowMs() - T.velTrack.ms) <= 180) {
      best = { vx: T.velTrack.vx, vy: T.velTrack.vy };
    }
    return best;
  }

  function updateTrackedVelocity(a) {
    if (!a || !a.Position) { T.velTrack = null; return; }
    var x = NaN, y = NaN;
    try { x = num(a.Position.x); y = num(a.Position.y); } catch (eP) { return; }
    if (!isFinite(x) || !isFinite(y)) return;
    var tNow = nowMs();
    var vt = T.velTrack;
    if (!vt || vt.actor !== a || !isFinite(vt.x) || tNow <= vt.ms) {
      T.velTrack = { actor: a, x: x, y: y, vx: 0, vy: 0, ms: tNow };
      return;
    }
    var dt = (tNow - vt.ms) / 1000;
    if (dt < 0.008) return;
    if (dt > 0.25) {
      T.velTrack = { actor: a, x: x, y: y, vx: 0, vy: 0, ms: tNow };
      return;
    }
    var ivx = (x - vt.x) / dt;
    var ivy = (y - vt.y) / dt;
    /* Ignore extreme teleport jumps while smoothly tracking walks/dashes/knockbacks */
    if (Math.abs(ivx) <= 60 && Math.abs(ivy) <= 60) {
      vt.vx = vt.vx * 0.45 + ivx * 0.55;
      vt.vy = vt.vy * 0.45 + ivy * 0.55;
    }
    vt.x = x;
    vt.y = y;
    vt.ms = tNow;
  }

  function tick() {
    var uf = -1;
    try { uf = CS.UnityEngine.Time.frameCount; } catch (eUf) { }
    if (uf >= 0 && T.tickFrame === uf) return;
    T.tickFrame = uf;

    var battle = getBattle();
    if (!battle || !isReadyState(battle)) {
      if (T.markedActor || T.markedUid > 0) clear("not-ready");
      T.autoSuppressed = false;
      T.tabDown = false;
      T.tabCancelFired = false;
      return;
    }
    if (!readLockEnabled()) {
      if (T.markedActor || T.markedUid > 0) clear("disabled");
      T.tabDown = false;
      T.tabCancelFired = false;
      T.velTrack = null;
      return;
    }
    var autoOn = readAutoLockEnabled();
    var autoKey = autoOn ? "on" : "off";
    if (T.lastAutoLock !== autoKey) {
      T.lastAutoLock = autoKey;
      T.autoSuppressed = false;
    }
    validateCurrent(battle);
    if (!T.markedActor && autoOn && !T.autoSuppressed && canAcceptInput(battle)) {
      tryAutoLock(battle);
    }
    if (T.markedActor) {
      updateTrackedVelocity(T.markedActor);
      evaluateLockState(battle);
    } else {
      T.velTrack = null;
    }
    if (!canAcceptInput(battle)) {
      T.tabDown = false;
      T.tabCancelFired = false;
      return;
    }
    pollLockKey(battle);
    pollLockVisKey();
  }

  /* Register tick on BattleJs.NotifyTimeTick and BB_HUD_TICKS */
  try {
    if (!BJ.prototype.__lsTargetTick) {
      var orig = BJ.prototype.NotifyTimeTick;
      BJ.prototype.NotifyTimeTick = function (dt) {
        try { tick(); } catch (e) { }
        if (typeof orig === "function") return orig.apply(this, arguments);
      };
      BJ.prototype.__lsTargetTick = 1;
      log("hook: NotifyTimeTick patched");
    }
  } catch (e) { log("hook NotifyTimeTick fail " + e); }

  try {
    var HT = G.BB_HUD_TICKS = G.BB_HUD_TICKS || {};
    if (!HT["cross-tag-target"]) {
      HT["cross-tag-target"] = function (ui, dt) { try { tick(); } catch (e) { } };
      log("hook: BB_HUD_TICKS[cross-tag-target] registered");
    }
  } catch (e) { log("hook BB_HUD_TICKS fail " + e); }

  function getTarget() {
    if (!readLockEnabled()) return null;
    if (!T.markedActor) return null;
    var bt = getBattle();
    if (!bt || !isValidEnemy(T.markedActor, bt.PlayerSelf)) return null;
    return T.markedActor;
  }

  var api = {
    version: "1.0.2-lockon.1",
    state: T,
    isEnabled: readLockEnabled,
    hasMark: function () { return !!getTarget(); },
    getTarget: getTarget,
    getUid: function () { return getTarget() ? T.markedUid : 0; },
    getPos: function () { var t = getTarget(); return t ? actorPos(t) : null; },
    getBounds: function () { var t = getTarget(); return t ? actorBounds(t) : null; },
    getVelocity: function () { var t = getTarget(); return t ? actorVelocity(t) : { vx: 0, vy: 0 }; },
    isUiHidden: function () { return !!T.uiHidden; },
    toggleUiHidden: function () { T.uiHidden = !T.uiHidden; return !T.uiHidden; },
    getLockColor: function () { return getTarget() ? (T.lockColor || "red") : "none"; },
    getLockState: function () { return getTarget() ? T.lockState : null; },
    getStateChangeAge: function () { return T.stateChangeMs > 0 ? Math.max(0, nowMs() - T.stateChangeMs) : 99999; },
    getSnapAge: function () { return T.snapMs > 0 ? Math.max(0, nowMs() - T.snapMs) : 99999; },
    getCancelProgress: function () {
      if (!T.tabDown || T.tabCancelFired || !T.markedActor) return 0;
      var held = nowMs() - T.tabDownMs;
      if (held <= HOLD_FEEDBACK_MS) return 0;
      return Math.max(0, Math.min(1, (held - HOLD_FEEDBACK_MS) / (HOLD_CANCEL_MS - HOLD_FEEDBACK_MS)));
    },
    wasRecentlyKilledMark: function (windowMs) {
      if (T.markedActor || T.lastClearReason !== "target-dead") return false;
      var w = (typeof windowMs === "number" && windowMs > 0) ? windowMs : 1500;
      return (nowMs() - T.lastClearMs) <= w;
    },
    hasAnyAliveMonster: function () { return getCandidates(getBattle()).length > 0; },
    getCandidates: getCandidates,
    cycle: cycle,
    clear: clear,
    log: log,
    __t: {
      tick: tick,
      cycle: cycle,
      clear: clear,
      validateCurrent: validateCurrent,
      isValidEnemy: isValidEnemy,
      pickBestInitial: pickBestInitial,
      actorPos: actorPos,
      getTarget: getTarget
    }
  };

  G.__lsTarget = api;
  log("attach target lock-on (E short=lock/cycle visible, long>=400ms=unlock)");
})();
