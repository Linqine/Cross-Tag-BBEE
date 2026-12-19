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
  function readLockKeySpec() {
    var raw = "";
    try {
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockKey !== undefined && String(cache.lockKey).trim()) {
        raw = String(cache.lockKey).trim();
      } else if (!__cfgHydrated) {
        __cfgHydrated = 1;
        var IO = CS && CS.System && CS.System.IO;
        if (IO && IO.File && IO.File.Exists && IO.File.Exists(CFG_PATH)) {
          var o = JSON.parse(String(IO.File.ReadAllText(CFG_PATH) || "{}"));
          if (o && o.lockKey !== undefined && String(o.lockKey).trim()) {
            raw = String(o.lockKey).trim();
            if (!G.__lsSquadOptsCache) G.__lsSquadOptsCache = {};
            G.__lsSquadOptsCache.lockKey = raw;
          }
        }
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
    tabDown: false,
    tabDownMs: 0,
    tabCancelFired: false,
    lastKeyRaw: "",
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

  function actorPos(a) {
    if (!a) return null;
    try {
      if (typeof a.GetGlobalPosByBindPosType === "function" && U && typeof U.Fp2ToVector2 === "function") {
        var bp = (CS.GamePlay && CS.GamePlay.ActorBindPos && CS.GamePlay.ActorBindPos.Center !== undefined)
          ? CS.GamePlay.ActorBindPos.Center : 1;
        var v = U.Fp2ToVector2(a.GetGlobalPosByBindPosType(bp));
        if (v && isFinite(num(v.x)) && isFinite(num(v.y))) {
          return { x: num(v.x), y: num(v.y) };
        }
      }
    } catch (e0) { }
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
    var meta = { skip: false, boss: false, name: "", tag: "" };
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
        var isBoss = /\bBoss\b|\bTaBoss\b/i.test(ext);
        meta.boss = isBoss;
        if (!isBoss) {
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

  function isMonsterBoss(a, baseId) {
    if (baseId > 0) {
      var meta = getMonsterMeta(baseId);
      if (meta && meta.boss) return true;
    }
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
      if (nm && /boss/i.test(nm)) return true;
    } catch (e2) { }
    return false;
  }

  function isValidEnemy(a, ps) {
    if (!a) return false;
    try { if (a.IsMonster !== true) return false; } catch (e0) { return false; }
    if (ps && sameActor(a, ps)) return false;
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
      var boss = isMonsterBoss(a, baseId);
      var hp = NaN, maxHp = NaN;
      try {
        if (a.Attr) {
          hp = fp(a.Attr.HP);
          if (a.Attr.MaxHP !== undefined) maxHp = fp(a.Attr.MaxHP);
          else if (a.Attr.HPMax !== undefined) maxHp = fp(a.Attr.HPMax);
        }
      } catch (eHp) { }
      out.push({ actor: a, uid: uid, baseId: baseId, pos: pos, onScreen: onScreen, boss: boss, hp: hp, maxHp: maxHp });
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

  function clear(reason) {
    var had = !!T.markedActor || T.markedUid > 0;
    var prevUid = T.markedUid;
    T.markedUid = 0;
    T.markedActor = null;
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
    if (how === "lock") T.locks++;
    else if (how === "cycle") T.cycles++;
    log(how + " uid=" + T.markedUid +
        (entry.baseId ? " id=" + entry.baseId : "") +
        (prevUid && prevUid !== T.markedUid ? " prev=" + prevUid : "") +
        " boss=" + (entry.boss ? 1 : 0) +
        " vis=" + (entry.onScreen ? 1 : 0) +
        (isFinite(entry.hp) ? " hp=" + entry.hp.toFixed(0) + (isFinite(entry.maxHp) ? "/" + entry.maxHp.toFixed(0) : "") : "") +
        (entry.pos ? " pos=" + entry.pos.x.toFixed(2) + "," + entry.pos.y.toFixed(2) : ""));
    return true;
  }

  function pickBestInitial(cands, battle) {
    if (!cands || !cands.length) return null;
    var pPos = null;
    try { pPos = actorPos(battle && battle.PlayerSelf); } catch (eP) { }
    var sorted = cands.slice().sort(function (a, b) {
      if (a.boss !== b.boss) return a.boss ? -1 : 1;
      if (pPos && a.pos && b.pos) {
        var da = Math.hypot(a.pos.x - pPos.x, a.pos.y - pPos.y);
        var db = Math.hypot(b.pos.x - pPos.x, b.pos.y - pPos.y);
        if (Math.abs(da - db) > 0.15) return da - db;
      }
      return (a.uid || 0) - (b.uid || 0);
    });
    return sorted[0];
  }

  function cycle(battle) {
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
        clear("e-hold");
      }
    } else if (!downNow && T.tabDown) {
      var wasCanceled = T.tabCancelFired;
      T.tabDown = false;
      T.tabCancelFired = false;
      if (!wasCanceled) {
        cycle(battle);
      }
    }
  }

  function tick() {
    var uf = -1;
    try { uf = CS.UnityEngine.Time.frameCount; } catch (eUf) { }
    if (uf >= 0 && T.tickFrame === uf) return;
    T.tickFrame = uf;

    var battle = getBattle();
    if (!battle || !isReadyState(battle)) {
      if (T.markedActor || T.markedUid > 0) clear("not-ready");
      T.tabDown = false;
      T.tabCancelFired = false;
      return;
    }
    validateCurrent(battle);
    if (!canAcceptInput(battle)) {
      T.tabDown = false;
      T.tabCancelFired = false;
      return;
    }
    pollLockKey(battle);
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
    if (!T.markedActor) return null;
    var bt = getBattle();
    if (!bt || !isValidEnemy(T.markedActor, bt.PlayerSelf)) return null;
    return T.markedActor;
  }

  var api = {
    version: "1.0.1-lockon.1",
    state: T,
    hasMark: function () { return !!getTarget(); },
    getTarget: getTarget,
    getUid: function () { return getTarget() ? T.markedUid : 0; },
    getPos: function () { var t = getTarget(); return t ? actorPos(t) : null; },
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
