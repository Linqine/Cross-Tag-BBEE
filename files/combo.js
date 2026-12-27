/* =====================================================================
 * local-squad / tag-assist (A -> B 连携切人) — appended to BattleJs
 * ---------------------------------------------------------------------
 * Replaces the legacy Alt+F dual-attack assist (retired by user request).
 * Behaviour on manual switch (A -> B):
 *   0. Hitstun guard: if active hero A is in Passive/hitstun/knockback/
 *      knockdown, block manual switching.
 *   1. Free state (Standby / Walk / Run / Drop / MoveAir / Squat / Dash):
 *      - A immediately dissolves at its current spot (vanish VFX + deactivate)
 *      - B enters from behind A's original position (wall-clamped) and dashes in.
 *   2. Non-free state (Attack / Ultimate):
 *      - Control, camera, projection, and HUD switch to B immediately while
 *        B dashes in from behind A's original position (pure dash takeover).
 *      - A remains invulnerable (BehitBox disabled), input-blocked, and finishes
 *        its current attack action on the field; the instant A returns to a
 *        non-attack state, A dissolves at its current position and deactivates.
 * ===================================================================== */
(function () {
  "use strict";

  var G = globalThis;
  var CS = csharp_1;
  var U = Util_1.U;

  function req(id) { try { return require(id); } catch (e) { return null; } }
  var __utilMod = null;
  try { __utilMod = req("Core/Util"); } catch (e) { }
  var __fpMiss = {};
  var __fpSrc = null;
  function fpFn(name) {
    var f = null, src = null;
    try { if (__utilMod && __utilMod[name]) { f = __utilMod[name]; src = "require"; } } catch (e) { }
    if (!f) { try { if (typeof Util_1 !== "undefined" && Util_1 && Util_1[name]) { f = Util_1[name]; src = "Util_1"; } } catch (e) { } }
    if (!f) {
      try {
        var BU = (CS.GamePlay && CS.GamePlay.BattleUtils) || null;
        if (BU) {
          if (name === "FpToFloat" && typeof BU.GetFloatForTS === "function") { f = function (v) { return BU.GetFloatForTS(v); }; src = "cs"; }
          else if (name === "Fp2ToVector2" && typeof BU.GetVector2ForTS === "function") { f = function (v) { return BU.GetVector2ForTS(v); }; src = "cs"; }
          else if (name === "FloatToFp" && typeof BU.GetFpForTS === "function") { f = function (v) { return BU.GetFpForTS(v); }; src = "cs"; }
          else if (name === "Vector2ToFp2" && typeof BU.GetFp2ForTS === "function") { f = function (v) { return BU.GetFp2ForTS(v); }; src = "cs"; }
        }
      } catch (e) { }
    }
    if (!f) { try { if (U && U[name]) { f = U[name]; src = "U"; } } catch (e) { } }
    if (f) {
      if (!__fpSrc) { __fpSrc = src; log("fp: resolved src=" + src + " first=" + name); }
      return f;
    }
    if (!__fpMiss[name]) { __fpMiss[name] = 1; log("fp: missing " + name); }
    return null;
  }

  var BJ = exports.default;
  if (!BJ || !BJ.prototype) return;

  var LOGP = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad.log"; } catch (e0) { }
    try { var pd = CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad.log"; } catch (e1) { }
    return "@ROOT@/local_only/squad.log";
  })();
  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " [tag] " + m + "\n"); } catch (e) { }
  }

  var S = G.__LS_SQUAD;
  if (!S) { log("attach skip reason=no-squad"); return; }

  /* ------------------------------------------------------------ tuning */
  var BEHIND_DIST = 1.8;        // world units behind A's original pos
  var WALL_MARGIN = 0.5;        // collider clearance when clamping to wall/airwall
  var LINGER_ALPHA = 0.78;      // subtle translucency on background finisher A
  var ASSIST_ALPHA = 0.86;      // subtle translucency on summoned assist teammate
  var MAX_LINGER_MS = 4500;     // wall-clock linger safety cap (~4.5s across 60/144/240fps)
  var MAX_OPT_LINGER_MS = 8500; // extended cap when tagOpt extends multi-stage ultimates/chains
  var MAX_ASSIST_MS = 4500;     // safety cap for assist dash+attack
  var MAX_OPT_ASSIST_MS = 7000; // extended cap when assistOpt completes full normal combo
  var MAX_LINGER_FRAMES = 600;  // frame-based safety fallback if clock unavailable
  var MAX_OPT_LINGER_FRAMES = 960;
  var MAX_OPT_ASSIST_FRAMES = 720;
  var FREE_DEBOUNCE_FRAMES = 2; // require 2 consecutive non-attack frames to bridge sub-action handoffs
  var MAX_DEAD_LINGER_MS = 5000; // safety cap for lingering death animation + WaitDestroy
  var MAX_DEAD_LINGER_FRAMES = 1500; // high-FPS fallback (~6s+ at 240fps, never cuts mid-anim at 120fps)
  var MAX_LINGER_COUNT = 3;     // max concurrent finishing teammates
  var RED_PREDICT_LEAD_S = 0.22; // velocity prediction window for red-lock entry
  var TAG_RED_LEAD_S = 0.12;     // tighter lead window for tag-in (avoid over-predicting transient knockback)
  var RED_BEHIND_OFFSET = 2.2;   // fallback spawn offset for red-lock tag intercept
  var RED_STOP_STANDOFF = 1.3;   // target-to-hero standoff when red-lock tag dash finishes
  var HERO_DASH_DIST = {         // calibrated from ActionLogicAnalysis (unconditional addMotions & decel integrals)
    100101: { g: 3.2, a: 2.1 },  // Ragna (A: am=2.1)
    100201: { g: 3.7, a: 3.0 },  // Jin (G: decel=3.68, A: am=3.0)
    100301: { g: 4.0, a: 2.5 },  // Noel (G: decel=4.00, A: am=2.5)
    100401: { g: 3.2, a: 2.8 },  // Rachel
    100501: { g: 4.7, a: 2.5 },  // Tao (A: am=2.5)
    101101: { g: 6.5, a: 3.0 },  // Hakumen (G: decel=6.61)
    101401: { g: 2.2, a: 2.1 },  // Hazama (A: am=2.1)
    101801: { g: 4.0, a: 3.0 },  // Platinum
    102201: { g: 3.0, a: 2.7 },  // Bullet (G: am=3.0, A: am=2.7)
    102501: { g: 2.0, a: 2.5 },  // Kokonoe (G: am=2.0, A: am=2.5)
    102801: { g: 2.4, a: 2.0 },  // Lambda
    102901: { g: 3.8, a: 2.0 },  // Hibiki (A: am=2.0)
    103101: { g: 3.6, a: 2.8 },  // Naoto
    103401: { g: 2.6, a: 3.6 },  // Es
    103501: { g: 3.4, a: 2.5 },  // Mai (A: am=2.5)
    103701: { g: 3.2, a: 2.1 },  // Icey (A: am=2.1)
    103801: { g: 3.4, a: 2.8 }   // Cells
  };
  var RED_ASSIST_OFFSET = 2.2;   // spawn distance for red-lock assist (leaves room for brief dash before Attack)
  var ASSIST_DASH_HOLD_MS = 100; // hold Dash ~100ms before pressing Attack for a true dash-attack
  var PLUNGE_HEAD_CLEARANCE = 1.6; // vertical clearance above target head on death-takeover plunge
  var PLUNGE_GREEN_LIFT = 2.2;   // elevation for green-lock plunge inside Red Lock circle
  var DEFAULT_SPAWN_PHASE_DUR = 0.15; // seconds (0 = disabled); Noel's no_Invincibility2 phase/dodge
  var SPAWN_PHASE_BUFF = "no_Invincibility2";
  var SPAWN_INVINC_BUFF = "no_Invincibility";
  var SPAWN_PHASE_BUFF_FALLBACK = "2208";
  var VANISH_VFX_PRIMARY = "Common/LSHeroOut_001";
  var VANISH_VFX_ALT = "Monster/Ph/ph_teleport_01";
  var TAG_SLOW_SCALE = 0.1;      // matches vanilla ShowSlow (extreme dodge): Fp = 0.1x; duration follows spawnPhaseDur
  var TAG_SLOW_COOLDOWN_MS = 250; // brief anti-spam guard on rapid switches

  var C = G.__LS_COMBO = {
    ver: 2,
    legacyDisabled: true,
    frames: 0,
    tickFrame: -1,
    lastSlowMs: 0,
    lingers: [],
    phaseRestore: [],
    switches: 0,
    blocks: 0,
    finishes: 0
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
    try { var f = fpFn("FpToFloat"); if (f) return Number(f(v)); } catch (e) { }
    try { if (v && typeof v.RawValue === "number") return v.RawValue / 65536; } catch (e2) { }
    var x = Number(v);
    return isFinite(x) ? x : NaN;
  }
  function f2(v) {
    try { var g = fpFn("FloatToFp"); if (g) return g(v); } catch (e) { }
    return v;
  }
  function v2ToFp2(x, y) {
    try {
      var fn = fpFn("Vector2ToFp2");
      if (fn && CS.UnityEngine && CS.UnityEngine.Vector2) {
        return fn(new CS.UnityEngine.Vector2(x, y));
      }
    } catch (e) { }
    return { x: f2(x), y: f2(y) };
  }
  function idOf(a) { try { return num(a && a.BaseID); } catch (e) { return -1; } }
  function scriptBlockSource() {
    try {
      if (CS.GamePlay && CS.GamePlay.InputCmdBlockSource && CS.GamePlay.InputCmdBlockSource.Script !== undefined) {
        return CS.GamePlay.InputCmdBlockSource.Script;
      }
    } catch (e) { }
    return 2;
  }
  function sqDeactivate(m, why) {
    try {
      if (S.__t && typeof S.__t.deactivate === "function") { S.__t.deactivate(m, why); return true; }
      if (G.__lsSquad && G.__lsSquad.__t && typeof G.__lsSquad.__t.deactivate === "function") {
        G.__lsSquad.__t.deactivate(m, why); return true;
      }
    } catch (e) { log("sqDeactivate EXC " + e); }
    return false;
  }
  function nowMs() {
    try { if (CS.UnityEngine && CS.UnityEngine.Time && typeof CS.UnityEngine.Time.realtimeSinceStartup === "number") return CS.UnityEngine.Time.realtimeSinceStartup * 1000; } catch (e) { }
    return Date.now();
  }
  function isReadyState(battle) {
    try {
      if (!battle) return false;
      var st = num(battle.BattleState);
      var t = (G.__lsSquad && G.__lsSquad.__t) || S.__t;
      if (t && typeof t.isBattleReadyState === "function") return !!t.isBattleReadyState(st);
      var r = (CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.Run !== undefined)
        ? num(CS.GamePlay.BattleState.Run) : 1;
      var e = (CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.End !== undefined)
        ? num(CS.GamePlay.BattleState.End) : 2;
      return st === r || st === e || st === 0 || st < 0;
    } catch (e) { return false; }
  }

  /* --------------------------------------------------- state classifier */
  var PASSIVE_NUM = { 7: 1, 14: 1, 15: 1, 17: 1 };
  var PASSIVE_STR = { Passive: 1, ProtectPassive: 1, PassiveFly: 1, PassiveLie: 1 };
  var ATTACK_NUM = { 1: 1, 6: 1 };
  var ATTACK_STR = { Attack: 1, Ultimate: 1 };
  var DASH_NUM = { 5: 1 };
  var DASH_STR = { Dash: 1 };
  var FREE_NUM = { 0: 1, 2: 1, 3: 1, 4: 1, 9: 1, 12: 1, 13: 1, 16: 1, 18: 1 };
  var FREE_STR = { None: 1, Standby: 1, Walk: 1, Run: 1, Drop: 1, ProtectStandby: 1, FallOffPassable: 1, MoveAir: 1, Squat: 1 };

  function actionTypeRaw(a) {
    try { return a && a.ActionMgr ? a.ActionMgr.CurrentActionType : null; } catch (e) { return null; }
  }
  function actionNameRaw(a) {
    try { return a && a.ActionMgr ? String(a.ActionMgr.CurrentActionName || "") : ""; } catch (e) { return ""; }
  }
  function isFallingFreeAction(a) {
    if (!a) return false;
    var t = actionTypeRaw(a);
    if (t === "Drop" || num(t) === 9) return true;
    var nm = actionNameRaw(a);
    return !!(nm && /^drop(?:2|_start|_down)?$/i.test(nm));
  }
  function isDashState(a) {
    if (!a) return false;
    var nm = actionNameRaw(a);
    if (nm && /^dashAtk/i.test(nm)) return false;
    if (nm && /^dash(?:Air|UD|D)?end(?:2|Hit)?$/i.test(nm)) {
      /* Only Mai (103501) chains dashend/dashAirend into atkHold; keep Platinum's dashUend (0.60s, am=6) as dash, while other end tails are free. */
      if (idOf(a) !== 103501) return false;
    }
    if (nm && (/^dash/i.test(nm) || /^(D66|D44)(Air)?$/.test(nm))) return true;
    var t = actionTypeRaw(a);
    if (t === null || t === undefined) return false;
    if (typeof t === "string") return !!DASH_STR[t];
    return !!DASH_NUM[num(t)];
  }
  function isPassiveState(a) {
    if (!a) return false;
    var t = actionTypeRaw(a);
    if (t === null || t === undefined) return false;
    try {
      if (CS.GamePlay && CS.GamePlay.ActorDefine && typeof CS.GamePlay.ActorDefine.IsPassiveState === "function") {
        if (CS.GamePlay.ActorDefine.IsPassiveState(t)) return true;
      }
    } catch (e) { }
    if (typeof t === "string") return !!PASSIVE_STR[t];
    return !!PASSIVE_NUM[num(t)];
  }
  function isKnownFreeType(t) {
    if (t === null || t === undefined) return false;
    try {
      if (CS.GamePlay && CS.GamePlay.ActorDefine) {
        if (typeof CS.GamePlay.ActorDefine.IsIdleState === "function" && CS.GamePlay.ActorDefine.IsIdleState(t)) return true;
        if (typeof CS.GamePlay.ActorDefine.IsMoveState === "function" && CS.GamePlay.ActorDefine.IsMoveState(t)) return true;
      }
    } catch (e) { }
    if (typeof t === "string") return !!FREE_STR[t];
    return !!FREE_NUM[num(t)];
  }
  function isAttackState(a) {
    if (!a) return false;
    var t = actionTypeRaw(a);
    if (t === null || t === undefined) return false;
    if (isKnownFreeType(t)) return false;
    try {
      if (CS.GamePlay && CS.GamePlay.ActorDefine && typeof CS.GamePlay.ActorDefine.IsAttackState === "function") {
        if (CS.GamePlay.ActorDefine.IsAttackState(t)) return true;
      }
    } catch (e) { }
    if (typeof t === "string") return !!ATTACK_STR[t];
    return !!ATTACK_NUM[num(t)];
  }
  function classifyActorState(a) {
    if (!a) return "free";
    try { if (a.Attr && a.Attr.IsHPZero) return "dead"; } catch (e) { }
    var t = actionTypeRaw(a);
    if (t === "Dead" || num(t) === 8) return "dead";
    if (isPassiveState(a)) return "passive";
    if (isDashState(a)) return "dash";
    if (isAttackState(a)) return "attack";
    return "free";
  }
  function isActorOffGround(a) {
    try { return !!(a && a.ActorPosition && a.ActorPosition.IsOffGround); } catch (e) { return false; }
  }
  function actorWorldPos(a) {
    try {
      if (a && a.Position) return { x: num(a.Position.x), y: num(a.Position.y) };
    } catch (e) { }
    return null;
  }

  /* --------------------------------------------------- visual / input */
  function setActorAlphaSafe(a, alpha) {
    try { if (a && typeof a.SetLogicAlpha === "function") a.SetLogicAlpha(alpha); } catch (e) { }
  }
  function setInputBlocked(a, blocked) {
    try {
      var inp = a && a.Input;
      if (!inp) return;
      var src = scriptBlockSource();
      if (blocked) {
        if (!a.__lsInpDetached && typeof inp.Release === "function") {
          try { inp.Release(); a.__lsInpDetached = true; } catch (eRel) { }
        }
        if (!isTagOptEnabled() && !isAssistOptEnabled()) {
          try { if (inp.ClearOnlyKeyPresss) inp.ClearOnlyKeyPresss(); } catch (e1) { }
          try { if (inp.ClearSafe) inp.ClearSafe(); } catch (e2) { }
        }
        try { if (inp.AddEveryInputCmdBlock) inp.AddEveryInputCmdBlock(src); } catch (e3) { }
      } else {
        try { if (inp.RemoveAllInputCmdBlock) inp.RemoveAllInputCmdBlock(src); } catch (e4) { }
        try { if (inp.ClearOnlyKeyPresss) inp.ClearOnlyKeyPresss(); } catch (e5) { }
        if (a.__lsInpDetached && typeof inp.Init === "function") {
          try { inp.Init(); a.__lsInpDetached = false; } catch (eIni) { }
        }
      }
    } catch (e) { }
  }
  function enableBehitSafe(a, m) {
    try {
      if (G.__lsSquad && typeof G.__lsSquad.behit === "function") {
        G.__lsSquad.behit(a, m, "linger");
      } else if (a && a.BehitBoxMgr && typeof a.BehitBoxMgr.SetEnableBoxs === "function") {
        a.BehitBoxMgr.SetEnableBoxs(true);
      }
      if (m) m.behitOn = 1;
    } catch (e) { }
  }
  function isSameActor(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    try { if (a.Pointer && b.Pointer && typeof a.Pointer.Equals === "function" && a.Pointer.Equals(b.Pointer)) return true; } catch (e) { }
    try { var ua = num(a.UniqueId), ub = num(b.UniqueId); if (ua > 0 && ua === ub) return true; } catch (e2) { }
    return false;
  }
  function isAssist(m) {
    var idx = findLingerIndex(m);
    if (idx < 0) return false;
    var L = C.lingers[idx];
    return !!(L && L.kind === "assist");
  }
  function isLingeringActor(actor) {
    if (!actor || !C.lingers.length) return false;
    for (var i = 0; i < C.lingers.length; i++) {
      var L = C.lingers[i];
      if (L && L.kind !== "dead" && isSameActor(L.actor || (L.member && L.member.actor), actor)) return true;
    }
    return false;
  }

  function playVanishVfx(battle, x, y, fallbackActor) {
    if (!isFinite(x) || !isFinite(y)) return false;
    var ok = false;
    try {
      var sc = battle && battle.BattleScene;
      var v2 = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(x, y) : { x: x, y: y };
      if (sc && typeof sc.StartSceneEffectSimple === "function") {
        var h1 = null;
        try { h1 = sc.StartSceneEffectSimple(VANISH_VFX_PRIMARY, v2); } catch (e1) { h1 = null; }
        if (h1) ok = true;
        if (!ok) {
          try { h1 = sc.StartSceneEffectSimple(VANISH_VFX_ALT, v2); } catch (e2) { h1 = null; }
          if (h1) ok = true;
        }
      }
    } catch (eSc) { }
    if (!ok && fallbackActor) {
      try {
        var em = fallbackActor.EffectMgr;
        var pos = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(x, y) : { x: x, y: y };
        if (em && typeof em.StartEffectSimple === "function") {
          var h2 = em.StartEffectSimple(VANISH_VFX_PRIMARY, pos);
          if (!h2) h2 = em.StartEffectSimple(VANISH_VFX_ALT, pos);
          if (h2) ok = true;
        }
      } catch (eEm) { }
    }
    return ok;
  }

  /* ---------------------------------------------- optMode (experimental) */
  var OPT_CMD_FALLBACK = { Attack: 1, Skill: 3, Summon: 5, Move: 15, Dash: 55, SpecialAction1: 31, SpecialAction2: 32, SpecialAction4: 34 };
  var RAW_CMD_ALIASES = {
    Attack: ["Attack", "SpecialAction1", "SpecialAction4"],
    Skill: ["Skill", "SpecialAction1", "SpecialAction2"],
    Summon: ["Summon", "SpecialAction4"]
  };
  function resolveInputCmd(cmdKey) {
    try {
      if (CS.GamePlay && CS.GamePlay.InputCmd && CS.GamePlay.InputCmd[cmdKey] !== undefined) {
        return CS.GamePlay.InputCmd[cmdKey];
      }
    } catch (e) { }
    return OPT_CMD_FALLBACK[cmdKey] !== undefined ? OPT_CMD_FALLBACK[cmdKey] : 0;
  }
  function getGameInputManager() {
    try {
      if (CS.GamePlay && CS.GamePlay.GameInputManager && CS.GamePlay.GameInputManager.Instance) {
        return CS.GamePlay.GameInputManager.Instance;
      }
    } catch (e0) { }
    try {
      if (U && typeof U.GetSingleton === "function" && CS.GamePlay && CS.GamePlay.GameInputManager) {
        return U.GetSingleton(CS.GamePlay.GameInputManager) || null;
      }
    } catch (e1) { }
    return null;
  }
  function readRawCmdHeld(cmdKey, pInp) {
    var gim = getGameInputManager();
    var pid = 0;
    try { if (pInp && pInp.PlayerId !== undefined) pid = num(pInp.PlayerId); } catch (ePid) { pid = 0; }
    if (gim && pid === 0 && typeof gim.GetCommandHoldTime === "function") {
      var aliases = RAW_CMD_ALIASES[cmdKey] || [cmdKey];
      var readAny = false;
      for (var i = 0; i < aliases.length; i++) {
        try {
          var ht = Number(gim.GetCommandHoldTime(resolveInputCmd(aliases[i])));
          if (isFinite(ht)) {
            readAny = true;
            if (ht > 0) return true;
          }
        } catch (eHt) { }
      }
      if (readAny) return false;
    }
    try {
      if (pInp && typeof pInp.GetCmdStatus === "function") {
        var st = pInp.GetCmdStatus(resolveInputCmd(cmdKey));
        if (st && st.Pressing) return true;
      }
    } catch (eSt) { }
    return false;
  }
  function isTagOptEnabled() {
    try {
      if (typeof G.__lsSquad_getOpt === "function") return String(G.__lsSquad_getOpt("tagOpt") || "off").toLowerCase() === "on";
    } catch (e) { }
    try { if (S && S.opts) return String(S.opts.tagOpt || "off").toLowerCase() === "on"; } catch (e2) { }
    return false;
  }
  function isAssistOptEnabled() {
    try {
      if (typeof G.__lsSquad_getOpt === "function") return String(G.__lsSquad_getOpt("assistOpt") || "off").toLowerCase() === "on";
    } catch (e) { }
    try { if (S && S.opts) return String(S.opts.assistOpt || "off").toLowerCase() === "on"; } catch (e2) { }
    return false;
  }
  function isOptModeEnabled() {
    return isTagOptEnabled();
  }
  function getLockColorSafe() {
    try {
      var T = G.__lsTarget;
      if (!T) return "none";
      if (typeof T.hasMark === "function" && !T.hasMark()) return "none";
      if (typeof T.getLockColor === "function") return String(T.getLockColor() || "none");
      return (typeof T.getTarget === "function" && T.getTarget()) ? "red" : "none";
    } catch (eLc) { return "none"; }
  }
  function isLockSystemEnabled() {
    try {
      var T = G.__lsTarget;
      if (T && typeof T.isEnabled === "function") return !!T.isEnabled();
    } catch (e0) { }
    try {
      var c = G.__lsSquadOptsCache;
      if (c && c.lockEnabled !== undefined) {
        var s = String(c.lockEnabled).trim().toLowerCase();
        return !(s === "off" || s === "false" || s === "0");
      }
    } catch (e1) { }
    return true;
  }
  function isLockAllowingOpt() {
    /* When Lock-On System is turned off, keep basic non-target continuations alive;
     * relTargetToActor().valid stays false so target tracking & smart branches are skipped.
     * When Lock-On System is on, unlocked ("none") and yellow lock still block auto-opt. */
    if (!isLockSystemEnabled()) return true;
    var lc = getLockColorSafe();
    return lc === "red" || lc === "green";
  }
  function getHazamaSpChainBullets(a) {
    var out = [];
    if (!a) return out;
    try {
      var bt = S && S.battle;
      var bm = bt && bt.BulletMgr;
      if (!bm || typeof bm.GetBulletsByCasterAndActionGroupAndTag !== "function") return out;
      var lst = bm.GetBulletsByCasterAndActionGroupAndTag(a, null, "hz_spchain");
      var n = lst && lst.Count != null ? lst.Count : (Array.isArray(lst) ? lst.length : 0);
      var wdEnum = null;
      try { wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy; } catch (eWd0) { }
      for (var i = 0; i < n; i++) {
        var b = lst.get_Item ? lst.get_Item(i) : lst[i];
        if (!b) continue;
        try { if (b.LogicActiveState === false) continue; } catch (eLa0) { }
        try { if (wdEnum !== null && wdEnum !== undefined && b.ActiveState === wdEnum) continue; } catch (eAs0) { }
        out.push(b);
      }
    } catch (eHc) { }
    return out;
  }
  function hasHazamaSpChain(a) {
    return getHazamaSpChainBullets(a).length > 0;
  }
  function hazamaChainSummary(a) {
    var list = getHazamaSpChainBullets(a);
    var parts = [], hasHit = false, hasNonHit = false, firstPos = null;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var bn = actionNameRaw(b) || "?";
      var bp = actorWorldPos(b);
      if (bp && !firstPos) firstPos = bp;
      if (/hit/i.test(bn)) hasHit = true;
      else hasNonHit = true;
      parts.push(bn + (bp ? ("@" + bp.x.toFixed(1) + "," + bp.y.toFixed(1)) : ""));
    }
    return { count: list.length, hasHit: hasHit, hasNonHit: hasNonHit, firstPos: firstPos, summary: parts.join("|") || "none" };
  }
  function hzPosTag(a) {
    var ap = actorWorldPos(a);
    var rel = relTargetToActor(a);
    return (ap ? (" a=" + ap.x.toFixed(2) + "," + ap.y.toFixed(2)) : "") +
      (rel && rel.valid ? (" d=" + rel.dx.toFixed(2) + "," + rel.dy.toFixed(2) + " dist=" + rel.dist.toFixed(2)) : " d=?");
  }
  function isHazamaPullingAct(act) {
    return /^SP(Air)?M/.test(String(act || ""));
  }
  function hasHzAd3HitOnTarget(a) {
    try {
      var T = G.__lsTarget;
      var tActor = (T && typeof T.hasMark === "function" && T.hasMark() && typeof T.getTarget === "function") ? T.getTarget() : null;
      if (tActor) {
        if (actorBuffStack(tActor, "hz_ad3hit") > 0) return true;
        try {
          if (tActor.BuffMgr && typeof tActor.BuffMgr.BuffExist === "function" && tActor.BuffMgr.BuffExist("hz_ad3hit")) return true;
        } catch (eBe) { }
      }
    } catch (eAd3H) { }
    return false;
  }
  function hasKokonoeBoomParts(a) {
    if (!a) return false;
    try {
      var bt = S && S.battle;
      var bm = bt && bt.BulletMgr;
      if (!bm || typeof bm.GetBulletsByCasterAndActionGroupAndTag !== "function") return false;
      var wdEnum = null;
      try { wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy; } catch (eWdK) { }
      var queries = [[null, "kkbullet_boom"], ["kkbulletlaser", "kkbulletlaser"]];
      for (var q = 0; q < queries.length; q++) {
        var lst = bm.GetBulletsByCasterAndActionGroupAndTag(a, queries[q][0], queries[q][1]);
        var n = lst && lst.Count != null ? lst.Count : (Array.isArray(lst) ? lst.length : 0);
        for (var i = 0; i < n; i++) {
          var b = lst.get_Item ? lst.get_Item(i) : lst[i];
          if (!b) continue;
          try { if (b.LogicActiveState === false) continue; } catch (eLaK) { }
          try { if (wdEnum !== null && wdEnum !== undefined && b.ActiveState === wdEnum) continue; } catch (eAsK) { }
          var bn = actionNameRaw(b);
          if (bn && /^(boom|laser_eq.*_end|daojudis)/i.test(bn)) continue;
          return true;
        }
      }
    } catch (eKkB) { }
    return false;
  }
  function hasTaokakaBalls(a) {
    if (!a) return false;
    try {
      var bt = S && S.battle;
      var bm = bt && bt.BulletMgr;
      if (!bm || typeof bm.GetBulletsByCasterAndActionGroupAndTag !== "function") return false;
      var wdEnum = null;
      try { wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy; } catch (eWdTk) { }
      var ap = actorWorldPos(a);
      var queries = [["tkbullet", "ball"], [null, "ball"]];
      for (var q = 0; q < queries.length; q++) {
        var lst = bm.GetBulletsByCasterAndActionGroupAndTag(a, queries[q][0], queries[q][1]);
        var n = lst && lst.Count != null ? lst.Count : (Array.isArray(lst) ? lst.length : 0);
        for (var i = 0; i < n; i++) {
          var b = lst.get_Item ? lst.get_Item(i) : lst[i];
          if (!b) continue;
          try { if (b.LogicActiveState === false) continue; } catch (eLaTk) { }
          try { if (wdEnum !== null && wdEnum !== undefined && b.ActiveState === wdEnum) continue; } catch (eAsTk) { }
          var bn = actionNameRaw(b);
          if (bn && /^(dead|dis)$/i.test(bn)) continue;
          var bp = actorWorldPos(b);
          if (ap && bp && (Math.abs(bp.x - ap.x) > 6.0 || (bp.y - ap.y) < -1.5 || (bp.y - ap.y) > 5.5)) continue;
          return true;
        }
      }
    } catch (eTkB) { }
    return false;
  }
  var RC_CHANT_CANDIDATES = [
    { id: 100405, pot: 6444, name: "shantao", seqs: ["wawds", "wdwas"] },
    { id: 100406, pot: 6445, name: "hongmenlan", seqs: ["wadsadw", "wdasdaw"] },
    { id: 100404, pot: 6444, name: "jili", seqs: ["sasdw", "sdsaw"] },
    { id: 100403, pot: 6442, name: "yuedu", seqs: ["wwssadad", "wwssdada"] }
  ];
  var RC_CHANT_DEFAULT_PACE_MS = 220;
  var RC_CHANT_MIN_PACE_MS = 80;
  var RC_CHANT_MAX_PACE_MS = 600;
  function readActorRawMoveDir(a) {
    try {
      var inp = a && a.Input;
      if (!inp) return null;
      var mv = null;
      if (typeof inp.GetMoveDirFromPureInputCache === "function") {
        try { mv = inp.GetMoveDirFromPureInputCache(); } catch (e0) { mv = null; }
      }
      if (!mv && typeof inp.GetMoveDirSimple === "function") {
        try { mv = inp.GetMoveDirSimple(); } catch (e1) { mv = null; }
      }
      if (!mv) return null;
      var dx = fp(mv.x), dy = fp(mv.y);
      if (!isFinite(dx)) dx = 0;
      if (!isFinite(dy)) dy = 0;
      return { x: dx, y: dy };
    } catch (eRd) { return null; }
  }
  function trackRachelLiveChant(battle) {
    try {
      var ps = battle && battle.PlayerSelf;
      if (!ps || idOf(ps) !== 100401) {
        if (C._rcLiveChant && (nowMs() - (C._rcLiveChant.atMs || 0)) > 600) C._rcLiveChant = null;
        return;
      }
      var act = actionNameRaw(ps);
      var now = nowMs();
      if (act !== "summonLoop") {
        if (act !== "summon" && C._rcLiveChant && (now - (C._rcLiveChant.atMs || 0)) > 600) C._rcLiveChant = null;
        if (C._rcLiveChant) C._rcLiveChant.active = false;
        return;
      }
      var mv = readActorRawMoveDir(ps);
      var sx = (mv && mv.x < -0.2) ? -1 : ((mv && mv.x > 0.2) ? 1 : 0);
      var sy = (mv && mv.y < -0.2) ? -1 : ((mv && mv.y > 0.2) ? 1 : 0);
      var lc = C._rcLiveChant;
      if (!lc || !lc.active || lc.actor !== ps) {
        C._rcLiveChant = {
          active: true,
          actor: ps,
          seq: "",
          cacheX: sx,
          cacheY: sy,
          firstMs: 0,
          lastMs: 0,
          count: 0,
          atMs: now
        };
        return;
      }
      lc.atMs = now;
      var ch = "";
      if (sx === -1 && lc.cacheX !== -1) ch = "a";
      else if (sx === 1 && lc.cacheX !== 1) ch = "d";
      else if (sy === -1 && lc.cacheY !== -1) ch = "s";
      else if (sy === 1 && lc.cacheY !== 1) ch = "w";
      lc.cacheX = sx;
      lc.cacheY = sy;
      if (ch) {
        lc.seq += ch;
        if (lc.seq.length > 32) lc.seq = lc.seq.slice(-32);
        if (!lc.count) lc.firstMs = now;
        lc.lastMs = now;
        lc.count++;
      }
    } catch (eTrkRc) { }
  }
  function computeRachelChantPaceMs(firstMs, lastMs, count) {
    if (count >= 2 && lastMs > firstMs) {
      var avg = (lastMs - firstMs) / (count - 1);
      if (isFinite(avg) && avg > 0) {
        return Math.max(RC_CHANT_MIN_PACE_MS, Math.min(RC_CHANT_MAX_PACE_MS, Math.round(avg)));
      }
    }
    return RC_CHANT_DEFAULT_PACE_MS;
  }
  function isRachelChantOnCd(a) {
    try {
      var tm = a && a.TriggerMgr;
      if (!tm || typeof tm.FindTrigger !== "function") return false;
      for (var lv = 1; lv <= 5; lv++) {
        var tr = tm.FindTrigger(64420 + lv, true);
        if (tr) {
          var cd = (tr.CDRemain !== undefined) ? fp(tr.CDRemain) : 0;
          return isFinite(cd) && cd > 0.01;
        }
      }
    } catch (eRcCd) { }
    return false;
  }
  function pickRachelChant(a, m, curStr) {
    var cur = String(curStr || "").toLowerCase();
    var best = null;
    for (var i = 0; i < RC_CHANT_CANDIDATES.length; i++) {
      var c = RC_CHANT_CANDIDATES[i];
      if (!hasPot(a, m, c.pot)) continue;
      for (var si = 0; si < c.seqs.length; si++) {
        var seq = c.seqs[si];
        var matchLen = 0;
        var maxCheck = Math.min(cur.length, seq.length);
        for (var len = maxCheck; len >= 1; len--) {
          if (cur.slice(cur.length - len) === seq.slice(0, len)) {
            matchLen = len;
            break;
          }
        }
        if (!best || matchLen > best.matchLen) {
          best = { id: c.id, name: c.name, seq: seq, matchLen: matchLen, done: matchLen >= seq.length };
        }
      }
    }
    return best;
  }
  function sendRachelChantDir(L, a, dx, dy) {
    if (!a) return false;
    var inp = a.Input;
    var moveCmd = resolveInputCmd("Move");
    var dir = v2ToFp2(dx || 0, dy || 0);
    var src = scriptBlockSource();
    var im = a.InstructionMatch;
    var prevLen = -1;
    try { if (im && im.m_inputInstructions !== undefined && im.m_inputInstructions !== null) prevLen = String(im.m_inputInstructions).length; } catch (ePl) { }
    var ok = false;
    if (inp) {
      var pid = 0;
      try { if (inp.PlayerId !== undefined) pid = num(inp.PlayerId); } catch (ePid) { }
      try { if (typeof inp.RemoveInputCmdBlock === "function") inp.RemoveInputCmdBlock(moveCmd, src); } catch (eRm) { }
      try {
        if (typeof inp.OnInputDirChange === "function") {
          inp.OnInputDirChange(pid, moveCmd, dir);
          ok = true;
        }
      } catch (eOdc) { }
      try { if (typeof inp.AddInputCmdBlock === "function") inp.AddInputCmdBlock(moveCmd, src); } catch (eAb) { }
    }
    if (im && typeof im.InstructionRead === "function") {
      var curLen = prevLen;
      try { if (im.m_inputInstructions !== undefined && im.m_inputInstructions !== null) curLen = String(im.m_inputInstructions).length; } catch (eCl) { }
      if (!ok || ((dx || dy) && prevLen >= 0 && curLen === prevLen)) {
        try { im.InstructionRead(moveCmd, dir); ok = true; } catch (eIr) { }
      } else if (!dx && !dy && !ok) {
        try { im.InstructionRead(moveCmd, dir); ok = true; } catch (eIr0) { }
      }
    }
    if (L) L._rcChantDirActive = !!(dx || dy);
    return ok;
  }
  var PT_CHANT_CANDIDATES = [
    { id: 101820, pot: 5226, name: "laser", seqs: ["wasdwasd", "wdsawdsa", "sawdsawd", "sdwasdwa"] },
    { id: 101819, pot: 5225, name: "angel", seqs: ["adadadad", "dadadada"] },
    { id: 101807, pot: 5224, name: "jeanne", permsOf: "wasd" }
  ];
  function trackPlatinumLiveState(battle) {
    try {
      var ps = battle && battle.PlayerSelf;
      var now = nowMs();
      if (!ps || idOf(ps) !== 101801) {
        if (C._ptLiveChant && (now - (C._ptLiveChant.atMs || 0)) > 600) C._ptLiveChant = null;
        if (C._ptMoonAtkMs && (now - C._ptMoonAtkMs) > 900) C._ptMoonAtkMs = 0;
        return;
      }
      var act = actionNameRaw(ps);
      if (act === "moonloop" || act === "moonloopEX") {
        var ptAtkLive = readRawCmdHeld("Attack", ps.Input);
        if (!ptAtkLive && ps.Input && typeof ps.Input.GetCmdStatus === "function" && ps.Time !== undefined) {
          try {
            var ptStA = ps.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (ptStA && ptStA.LastPressTimeStamp !== undefined) {
              var ptAtkAge = fp(ps.Time) - fp(ptStA.LastPressTimeStamp);
              if (isFinite(ptAtkAge) && ptAtkAge >= 0 && ptAtkAge <= 0.50) ptAtkLive = true;
            }
          } catch (ePtMa) { }
        }
        if (ptAtkLive) C._ptMoonAtkMs = now;
      } else if (C._ptMoonAtkMs && (now - C._ptMoonAtkMs) > 900) {
        C._ptMoonAtkMs = 0;
      }
      if (act !== "summonLoop") {
        if (act !== "summon" && C._ptLiveChant && (now - (C._ptLiveChant.atMs || 0)) > 600) C._ptLiveChant = null;
        if (C._ptLiveChant) C._ptLiveChant.active = false;
        return;
      }
      var mv = readActorRawMoveDir(ps);
      var sx = (mv && mv.x < -0.2) ? -1 : ((mv && mv.x > 0.2) ? 1 : 0);
      var sy = (mv && mv.y < -0.2) ? -1 : ((mv && mv.y > 0.2) ? 1 : 0);
      var lc = C._ptLiveChant;
      if (!lc || !lc.active || lc.actor !== ps) {
        C._ptLiveChant = {
          active: true,
          actor: ps,
          seq: "",
          cacheX: sx,
          cacheY: sy,
          firstMs: 0,
          lastMs: 0,
          count: 0,
          atMs: now
        };
        return;
      }
      lc.atMs = now;
      var ch = "";
      if (sx === -1 && lc.cacheX !== -1) ch = "a";
      else if (sx === 1 && lc.cacheX !== 1) ch = "d";
      else if (sy === -1 && lc.cacheY !== -1) ch = "s";
      else if (sy === 1 && lc.cacheY !== 1) ch = "w";
      lc.cacheX = sx;
      lc.cacheY = sy;
      if (ch) {
        lc.seq += ch;
        if (lc.seq.length > 32) lc.seq = lc.seq.slice(-32);
        if (!lc.count) lc.firstMs = now;
        lc.lastMs = now;
        lc.count++;
      }
    } catch (eTrkPt) { }
  }
  function isPlatinumChantEligible(a, m, c) {
    var ptSp = actorMp(a, 3);
    var allFour = hasPot(a, m, 5224) && hasPot(a, m, 5225) && hasPot(a, m, 5226) && hasPot(a, m, 5227);
    if (c.name === "laser") return hasPot(a, m, 5226) && (allFour || !isFinite(ptSp) || ptSp >= 100);
    if (c.name === "angel") return hasPot(a, m, 5225) && (allFour || !isFinite(ptSp) || ptSp >= 50);
    if (c.name === "jeanne") {
      return hasPot(a, m, 5224)
        && actorBuffStack(a, "skill_times5") === 0
        && !!getPtWeaponForm(a)
        && (allFour || !isFinite(ptSp) || ptSp >= 50);
    }
    return false;
  }
  function pickPlatinumChant(a, m, curStr) {
    var cur = String(curStr || "").toLowerCase();
    var best = null;
    for (var i = 0; i < PT_CHANT_CANDIDATES.length; i++) {
      var c = PT_CHANT_CANDIDATES[i];
      if (!isPlatinumChantEligible(a, m, c)) continue;
      if (c.permsOf) {
        var allowed = c.permsOf;
        var matchLenP = 0;
        var maxP = Math.min(cur.length, allowed.length);
        for (var lp = maxP; lp >= 1; lp--) {
          var sub = cur.slice(cur.length - lp);
          var seenP = {};
          var okP = true;
          for (var j = 0; j < sub.length; j++) {
            var chP = sub.charAt(j);
            if (allowed.indexOf(chP) < 0 || seenP[chP]) { okP = false; break; }
            seenP[chP] = 1;
          }
          if (okP) { matchLenP = lp; break; }
        }
        var prefixP = matchLenP > 0 ? cur.slice(cur.length - matchLenP) : "";
        var restP = "";
        for (var k = 0; k < allowed.length; k++) {
          var ak = allowed.charAt(k);
          if (prefixP.indexOf(ak) < 0) restP += ak;
        }
        var seqP = prefixP + restP;
        if (!best || matchLenP > best.matchLen) {
          best = { id: c.id, name: c.name, seq: seqP, matchLen: matchLenP, done: matchLenP >= allowed.length };
        }
      } else {
        for (var si = 0; si < c.seqs.length; si++) {
          var seq = c.seqs[si];
          var matchLen = 0;
          var maxCheck = Math.min(cur.length, seq.length);
          for (var len = maxCheck; len >= 1; len--) {
            if (cur.slice(cur.length - len) === seq.slice(0, len)) {
              matchLen = len;
              break;
            }
          }
          if (!best || matchLen > best.matchLen) {
            best = { id: c.id, name: c.name, seq: seq, matchLen: matchLen, done: matchLen >= seq.length };
          }
        }
      }
    }
    return best;
  }
  function isWallAhead(a, dirX, dist) {
    if (!a || !dirX) return false;
    try {
      var ap = a.ActorPosition;
      var mask = resolveSolidLayerMask();
      if (ap && typeof ap.CheckCollideWithNoMove === "function" && mask) {
        var hit = ap.CheckCollideWithNoMove(v2ToFp2(dirX >= 0 ? 1 : -1, 0), f2(dist || 0.85), mask, false);
        if (hit && hit.collider) return true;
      }
    } catch (eWa) { }
    return false;
  }
  function countRachelLightrods(a) {
    var res = { idle: 0, busy: 0, total: 0 };
    if (!a) return res;
    try {
      var bt = S && S.battle;
      var bm = bt && bt.BulletMgr;
      if (!bm || typeof bm.GetBulletsByCasterAndActionGroupAndTag !== "function") return res;
      var wdEnum = null;
      try { wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy; } catch (eWdRc) { }
      var seen = [];
      var queries = [["rcbullet", "rc_lightrod"], [null, "rc_lightrod"]];
      for (var q = 0; q < queries.length; q++) {
        var lst = bm.GetBulletsByCasterAndActionGroupAndTag(a, queries[q][0], queries[q][1]);
        var n = lst && lst.Count != null ? lst.Count : (Array.isArray(lst) ? lst.length : 0);
        for (var i = 0; i < n; i++) {
          var b = lst.get_Item ? lst.get_Item(i) : lst[i];
          if (!b) continue;
          var dup = false;
          for (var s = 0; s < seen.length; s++) { if (seen[s] === b) { dup = true; break; } }
          if (dup) continue;
          seen.push(b);
          try { if (b.LogicActiveState === false) continue; } catch (eLaRc) { }
          try { if (wdEnum !== null && wdEnum !== undefined && b.ActiveState === wdEnum) continue; } catch (eAsRc) { }
          var bn = actionNameRaw(b);
          if (bn && /^(lightrod_dis|rod_dis|dead|dis)$/i.test(bn)) continue;
          if (bn && /^lightrod_Atk/i.test(bn)) res.busy++;
          else res.idle++;
        }
      }
      res.total = res.idle + res.busy;
    } catch (eRcR) { }
    return res;
  }
  function tryKokonoePreExitDetonate(L, a, m, optOn) {
    if (!L || !a || L.id !== 102501 || L._kkDetonateTried) return false;
    if (!optOn || !isLockAllowingOpt()) return false;
    if (!hasPot(a, m, 5826) || !hasKokonoeBoomParts(a)) return false;
    var kkDetAir = isActorOffGround(a);
    var kkDetAct = kkDetAir ? "press_button_air" : "press_button";
    var kkDetGrp = kkDetAir ? 4 : 1;
    var kkDetDx = faceLockedTarget(a);
    L._kkDetonateTried = true;
    L.freeStreak = 0;
    releaseAllOptInputs(L, a);
    var kkDetVia = forceActionVia(a, kkDetAct, kkDetGrp);
    if (!kkDetVia && sendOptInput(L, a, "Attack", true, kkDetDx, -1, true, false)) kkDetVia = "input-down-atk";
    if (kkDetVia) {
      log("kk pre-exit detonate slot=" + L.slot + " kind=" + L.kind + " act=" + kkDetAct + " via=" + kkDetVia);
      return true;
    }
    return false;
  }
  function pickKokonoeAirDashDir(a, fallbackDir, has5825) {
    var fb = fallbackDir || 1;
    var rel = relTargetToActor(a);
    if (!rel || !rel.valid) return { dx: fb, dy: 0, face: fb, rel: rel };
    var adx = Math.abs(rel.dx);
    var face = adx > 0.15 ? (rel.dx >= 0 ? 1 : -1) : fb;
    if (adx > 0.15) {
      try { a.Dir = face; } catch (eKdF) { }
    }
    if (has5825 && ((rel.dy <= -1.2 && adx <= 2.6) || (rel.dy >= 1.5 && adx <= 2.4))) {
      return { dx: 0, dy: rel.dy >= 0 ? 1 : -1, face: face, rel: rel };
    }
    return { dx: face, dy: 0, face: face, rel: rel };
  }
  function hasIceyExcutionMarkOnTarget(a) {
    try {
      var rel = relTargetToActor(a);
      if (!rel || !rel.valid) return false;
      if (Math.abs(rel.dx) > 8.5 || Math.abs(rel.dy) > 8.5) return false;
      var T = G.__lsTarget;
      var tActor = (T && typeof T.getTarget === "function") ? T.getTarget() : null;
      if (!tActor) return false;
      return actorBuffStack(tActor, "icey_excution_ok") > 0;
    } catch (eIcM) { return false; }
  }
  function tryIceyPreExitExcution(L, a, m, optOn) {
    if (!L || !a || L.id !== 103701 || L.kind !== "attack" || L._icExcDetonateTried) return false;
    if (!optOn || !isLockAllowingOpt()) return false;
    if (!hasIceyExcutionMarkOnTarget(a)) return false;
    var icExcAir = isActorOffGround(a);
    var icExcAct = icExcAir ? "excution_prepare_air" : "excution_prepare";
    L._icExcDetonateTried = true;
    L.freeStreak = 0;
    releaseAllOptInputs(L, a);
    faceLockedTarget(a);
    try {
      var sInp = a.Input;
      var sSt = (sInp && typeof sInp.GetCmdStatus === "function") ? sInp.GetCmdStatus(resolveInputCmd("Summon")) : null;
      if (sSt && sSt.Pressing) sendOptInput(L, a, "Summon", false, 0, 0, false);
    } catch (eIcSR) { }
    L.maxMs = Math.max(L.maxMs || 0, Math.max(0, nowMs() - (L.startMs || 0)) + 1800);
    L.maxFrames = Math.max(L.maxFrames || 0, Math.max(0, C.frames - (L.startFrame || 0)) + 120);
    var icExcVia = forceActionVia(a, icExcAct, 11);
    if (!icExcVia && sendOptInput(L, a, "Summon", true, 0, 0, true, false)) icExcVia = "input-summon";
    if (icExcVia) {
      log("icey pre-exit excution slot=" + L.slot + " act=" + icExcAct + " via=" + icExcVia);
      return true;
    }
    return false;
  }
  var NT_HOLD_BUFF = {
    attack1hold: "nt_hold_Atk1", attack2_1hold: "nt_hold_Atk2_1", attack2hold: "nt_hold_Atk2", attack3hold: "nt_hold_Atk3",
    attackAir1hold: "nt_hold_AtkA1", attackAir2hold: "nt_hold_AtkA2", attackAir3hold: "nt_hold_AtkA3",
    attackD1hold: "nt_hold_AtkD1", attackD2_1hold: "nt_hold_AtkD2_1", attackD2hold: "nt_hold_AtkD2", attackD3hold: "nt_hold_AtkD3",
    attackDs1hold: "nt_hold_S1", attackDs2hold: "nt_hold_S2",
    attackF1Airhold: "nt_hold_AtkF1", attackF1hold: "nt_hold_AtkF1",
    attackF2Airhold: "nt_hold_AtkF2", attackF2hold: "nt_hold_AtkF2",
    attackF3Airhold: "nt_hold_AtkF3", attackF3hold: "nt_hold_AtkF3",
    attackFD2hold: "nt_hold_AtkFD2", attackFD3hold: "nt_hold_AtkFD3",
    attackUp1Airhold: "nt_hold_AtkUp1", attackUp1hold: "nt_hold_AtkUp1",
    attackUp2hold: "nt_hold_AtkUp2", attackUp3hold: "nt_hold_AtkUp3",
    attackUpD2hold: "nt_hold_AtkUpD2", attackUpD3hold: "nt_hold_AtkUpD3",
    fallhold: "nt_hold_fall",
    skill1AirEX_hold: "nt_hold_S1", skill1Air_hold: "nt_hold_S1", skill1EX_hold: "nt_hold_S1", skill1_hold: "nt_hold_S1",
    skill2AirEX_hold: "nt_hold_S2", skill2Air_hold: "nt_hold_S2", skill2EX_hold: "nt_hold_S2", skill2_hold: "nt_hold_S2",
    skill3AirEX_hold: "nt_hold_S3", skill3Air_hold: "nt_hold_S3", skill3EX_hold: "nt_hold_S3", skill3_hold: "nt_hold_S3",
    skillDA_hold: "nt_hold_SUD", skillU2_hold: "nt_hold_SUD", skillUA_hold: "nt_hold_SUD", skillUD_hold: "nt_hold_SUD"
  };
  var NT_HOLD_BRIDGE_SKILL_RE = /^(?:skill(?:1(?:Air)?(?:EX)?_0|1_2(?:Air)?(?:EX)?|2(?:Air)?(?:EX)?_00?|2_3(?:Air)?(?:EX)?|3(?:Air)?(?:EX)?_00?|(?:U|D|DA|UA)_00?|U2_00|U_D|U_U|D_U))$/;
  var NT_HOLD_BRIDGE_ATK_RE = /^(?:atkF1_(?:2(?:Air)?|D2)(?:EX)?|atkF2_(?:3(?:Air)?|D3)(?:EX)?|atkUp(?:1_2|1_D2|2_3|D2_D3)(?:EX)?|attack(?:[123]|2_1|3(?:EX)?_old|Air(?:1|2|22|3|33)|D(?:1|1z|2|2_1|3)|Ds[12]|F[123](?:Air)?|F1(?:Air)?D|FD[23]|Up(?:1(?:Air)?D?|D?[23]D?))(?:EX)?|fall(?:00)?(?:EX)?)$/;
  function releaseNtConflictCmd(L, a, holdCmd) {
    var other = (holdCmd === "Attack") ? "Summon" : ((holdCmd === "Summon") ? "Attack" : "");
    if (!other) return;
    try {
      var oInp = a && a.Input;
      var oSt = (oInp && typeof oInp.GetCmdStatus === "function") ? oInp.GetCmdStatus(resolveInputCmd(other)) : null;
      if (oSt && oSt.Pressing) {
        sendOptInput(L, a, other, false, 0, 0, false);
        if (L._optHeld) L._optHeld[other] = false;
      }
    } catch (eNtRel) { }
  }
  var NT_DASH_CHAIN_NEXT = {
    skill1: { pot: 6923, minEl: 0.75, next: "skill1_2", grp: 2 },
    skill1EX: { pot: 6923, minEl: 0.35, next: "skill1_2EX", grp: 2 },
    skill1Air: { pot: 6923, minEl: 0.75, next: "skill1_2Air", grp: 2 },
    skill1AirEX: { pot: 6923, minEl: 0.35, next: "skill1_2AirEX", grp: 2 },
    skill2: { pot: 6923, minEl: 0.45, next: "skill2_3", grp: 2 },
    skill2EX: { pot: 6923, minEl: 0.30, next: "skill2_3EX", grp: 2 },
    skill2Air: { pot: 6923, minEl: 0.45, next: "skill2_3Air", grp: 2 },
    skill2AirEX: { pot: 6923, minEl: 0.30, next: "skill2_3AirEX", grp: 2 },
    atk1: { pot: 6901, minEl: 0.25, next: "attack2", grp: 1 },
    atk2: { pot: 6901, minEl: 0.30, next: "attack3", grp: 1 },
    atkA1: { pot: 6923, minEl: 0.30, next: "attackAir2", grp: 4 },
    atkA2: { pot: 6923, minEl: 0.45, next: "attackAir3", grp: 4 },
    atkD1: { pot: 6901, minEl: 0.45, next: "attackD2", grp: 1 },
    atkD2: { pot: 6901, minEl: 0.45, next: "attackD3", grp: 1 }
  };
  function startNaotoDashWeave(L, a, m, nextAct, nextGrp, stKey) {
    if (!L || !a || !hasPot(a, m, 6920) || L._ntDashDoneKey === stKey) return false;
    releaseAllOptInputs(L, a);
    faceLockedTarget(a);
    var airD = isActorOffGround(a);
    var has6916 = hasPot(a, m, 6916);
    var dashAct = has6916 ? (airD ? "dodgeAir" : "dodge") : (airD ? "dashAir" : "dash");
    var altAct = airD ? "dashAir" : "dash";
    resetSkillChainGroup(a, 5);
    try {
      if (a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
        a.ActionCountDown.SetCountDown("dash", f2(0));
        a.ActionCountDown.SetCountDown("dashAir", f2(0));
        a.ActionCountDown.SetCountDown("dodge", f2(0));
        a.ActionCountDown.SetCountDown("dodgeAir", f2(0));
      }
    } catch (eNtCd2) { }
    var okD = forceActionVia(a, dashAct, 5, false) || (dashAct !== altAct ? forceActionVia(a, altAct, 5, false) : "");
    if (okD) {
      L._ntDashDoneKey = stKey;
      L._ntDashStage = 99;
      L._ntDashChainNext = { act: nextAct, grp: nextGrp };
      L.freeStreak = 0;
      logOptOnce(L, "ntWeave:" + nextAct, "nt weave " + dashAct + "->" + nextAct + " via=" + okD);
      return true;
    }
    L._ntDashStage = 0;
    L._ntDashChainNext = null;
    return false;
  }
  function tryNaotoDashEnhanceStep(L, a, m, act, el, stKey, isAssist) {
    if (!L || !a || !hasPot(a, m, 6920) || !hasPot(a, m, 6923)) return false;
    var stage = L._ntDashStage | 0;
    if ((act === "dash" || act === "dashAir" || act === "dodge" || act === "dodgeAir") && (stage === 2 || stage === 3 || (stage === 99 && L._ntDashChainNext))) {
      var ntHas6916 = hasPot(a, m, 6916);
      var ntHasChk = actorBuffStack(a, "nt_dash_check") > 0;
      var ntDashReady = (ntHasChk && el >= (isAssist ? 0.08 : 0.02))
        || el >= (ntHas6916 ? (isAssist ? 0.08 : 0.05) : 0.12);
      if (ntDashReady) {
        var ntAir = isActorOffGround(a);
        var tgtAct, tgtGrp;
        if (stage === 99 && L._ntDashChainNext) {
          tgtAct = L._ntDashChainNext.act;
          tgtGrp = L._ntDashChainNext.grp;
        } else {
          tgtAct = (stage === 2) ? (ntAir ? "attackF2Air" : "attackF2") : (ntAir ? "attackF3Air" : "attackF3");
          tgtGrp = ntAir ? 4 : 1;
        }
        var fDir = faceLockedTarget(a) || (isAssist ? (L.assistDir || 1) : 0);
        if (isAssist && fDir) L.assistDir = fDir;
        resetSkillChainGroup(a, 1);
        resetSkillChainGroup(a, 2);
        resetSkillChainGroup(a, 4);
        resetSkillChainGroup(a, 6);
        var okA = forceActionVia(a, tgtAct, tgtGrp, false);
        if (okA) {
          L._ntDashStage = 0;
          L._ntDashChainNext = null;
          L.freeStreak = 0;
          logOptOnce(L, "ntDashAtk:" + stage + ":" + tgtAct, "nt " + act + "->" + tgtAct + " via=" + okA + " chk=" + (ntHasChk ? 1 : 0) + " el=" + el.toFixed(2));
          return true;
        }
      }
      if (el >= 0.32) {
        L._ntDashStage = 0;
        L._ntDashChainNext = null;
        return false;
      }
      L.freeStreak = 0;
      return true;
    }
    var wantStage = 0, minEl = 0;
    if ((act === "atkF1" || act === "atkF1Air") && el >= 0.28) { wantStage = 2; minEl = 0.28; }
    else if ((act === "atkF2" || act === "atkF2Air") && el >= 0.24) { wantStage = 3; minEl = 0.24; }
    if (!wantStage || L._ntDashDoneKey === stKey) return false;
    L._ntDashDoneKey = stKey;
    releaseAllOptInputs(L, a);
    var dDir = faceLockedTarget(a) || (isAssist ? (L.assistDir || 1) : 0);
    if (isAssist && dDir) L.assistDir = dDir;
    var airD = isActorOffGround(a);
    var dashAct = airD ? "dashAir" : "dash";
    resetSkillChainGroup(a, 5);
    try {
      if (a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
        a.ActionCountDown.SetCountDown("dash", f2(0));
        a.ActionCountDown.SetCountDown("dashAir", f2(0));
      }
    } catch (eNtCd) { }
    var okD = forceActionVia(a, dashAct, 5, false);
    if (okD) {
      L._ntDashStage = wantStage;
      L.freeStreak = 0;
      logOptOnce(L, "ntDashGo:" + wantStage, "nt " + act + "->" + dashAct + " (stage=" + wantStage + ") via=" + okD + " el=" + el.toFixed(2));
      return true;
    }
    L._ntDashStage = 0;
    return false;
  }
  function shouldLinger(a) {
    if (!a || !isTagOptEnabled() || !isLockAllowingOpt()) return false;
    var hid = heroIdOf(a, null);
    if (hid === 101401) {
      var act = actionNameRaw(a);
      if (isHazamaPullingAct(act)) return true;
      if (hasHazamaSpChain(a)) return true;
    } else if (hid === 102501) {
      if (hasPot(a, null, 5826) && hasKokonoeBoomParts(a)) return true;
    } else if (hid === 100501) {
      if (/^(pa|padrop|pajump|paswitch)$/.test(actionNameRaw(a))) return true;
    } else if (hid === 103701) {
      if (hasIceyExcutionMarkOnTarget(a)) return true;
    } else if (hid === 101801) {
      var ptActSl = actionNameRaw(a);
      if ((ptActSl === "moonloop" || ptActSl === "moonloopEX") && hasPot(a, null, 5214)) {
        if (readRawCmdHeld("Attack", a.Input) || (C._ptMoonAtkMs && (nowMs() - C._ptMoonAtkMs) <= 900)) return true;
      }
    } else if (hid === 103801) {
      if (actorBuffStack(a, "cells_hover") > 0) return true;
    }
    return false;
  }
  function findNoelReticlePos(ownerActor) {
    try {
      var bt = S && S.battle;
      if (!bt) return null;
      var bm = bt.BulletMgr;
      if (bm && typeof bm.GetBulletsByBaseId === "function") {
        var lst = bm.GetBulletsByBaseId(10030101);
        var n = lst && lst.Count != null ? lst.Count : (Array.isArray(lst) ? lst.length : 0);
        for (var i = 0; i < n; i++) {
          var b = lst.get_Item ? lst.get_Item(i) : lst[i];
          if (!b) continue;
          try { if (b.LogicActiveState === false) continue; } catch (e0) { }
          var bn = actionNameRaw(b);
          if (bn && bn.indexOf("sD0") !== 0) continue;
          if (ownerActor && b.RootCaster && !isSameActor(b.RootCaster, ownerActor)) continue;
          var bp = actorWorldPos(b);
          if (bp) return { x: bp.x, y: bp.y, src: "bullet:" + bn };
        }
      }
      var pm = bt.PlayerObjMgr;
      if (pm && ownerActor && typeof pm.FindPlayersByRootCaster === "function") {
        var pl = pm.FindPlayersByRootCaster(ownerActor);
        var pn = pl && pl.Count != null ? pl.Count : (Array.isArray(pl) ? pl.length : 0);
        for (var j = 0; j < pn; j++) {
          var p = pl.get_Item ? pl.get_Item(j) : pl[j];
          if (!p) continue;
          var an = actionNameRaw(p);
          if (an && an.indexOf("sD0") === 0) {
            var pp = actorWorldPos(p);
            if (pp) return { x: pp.x, y: pp.y, src: "role:" + an };
          }
        }
      }
    } catch (eRet) { }
    return null;
  }
  function relTargetToActor(a) {
    var out = { valid: false, dx: 0, dy: 0, dist: Infinity, lockColor: "none" };
    try {
      var T = G.__lsTarget;
      if (!T || typeof T.hasMark !== "function" || !T.hasMark()) return out;
      var lc = (typeof T.getLockColor === "function") ? String(T.getLockColor() || "red") : "red";
      out.lockColor = lc;
      if (lc === "yellow") return out;
      var tActor = (typeof T.getTarget === "function") ? T.getTarget() : null;
      var tPos = tActor ? actorWorldPos(tActor) : null;
      if (!tPos && typeof T.getPos === "function") tPos = T.getPos();
      var aPos = actorWorldPos(a);
      if (!tPos || !aPos) return out;
      out.dx = tPos.x - aPos.x;
      out.dy = tPos.y - aPos.y;
      out.dist = Math.hypot(out.dx, out.dy);
      out.valid = true;
    } catch (eRelT) { }
    return out;
  }
  function faceLockedTarget(a) {
    try {
      var rel = relTargetToActor(a);
      if (rel && rel.valid && Math.abs(rel.dx) > 0.15) {
        var td = rel.dx >= 0 ? 1 : -1;
        try { a.Dir = td; } catch (eFd) { }
        return td;
      }
    } catch (eFt) { }
    return 0;
  }
  function heroIdOf(a, m) {
    var mid = num(m && m.id);
    if (mid > 0) return mid;
    return idOf(a);
  }
  function hasPot(a, m, potId) {
    if (!(potId > 0)) return false;
    try {
      var tm = a && a.TriggerMgr;
      if (tm && typeof tm.FindTrigger === "function") {
        var base = potId * 10;
        for (var lv = 1; lv <= 5; lv++) {
          if (tm.FindTrigger(base + lv, true)) return true;
        }
        return false;
      }
    } catch (e) { }
    try {
      var pots = m && m.fesActor && m.fesActor.potentials;
      if (!pots) return false;
      var n = typeof pots.Count === "number" ? pots.Count : (Array.isArray(pots) ? pots.length : 0);
      for (var i = 0; i < n; i++) {
        var p = typeof pots.At === "function" ? pots.At(i)
          : (typeof pots.get_Item === "function" ? pots.get_Item(i) : pots[i]);
        if (p && num(p.id) === potId && p.active !== false) return true;
      }
    } catch (e2) { }
    return false;
  }
  function actorMp(a, slot) {
    try {
      if (a && a.Attr && typeof a.Attr.GetMP === "function") return fp(a.Attr.GetMP(slot));
    } catch (e) { }
    return NaN;
  }
  function actorMpMax(a, slot) {
    try {
      if (a && a.Attr && typeof a.Attr.GetMPMax === "function") return fp(a.Attr.GetMPMax(slot));
    } catch (e) { }
    return NaN;
  }
  function isTriggerCdReady(a, potId) {
    if (!(potId > 0)) return false;
    try {
      var tm = a && a.TriggerMgr;
      if (!tm || typeof tm.FindTrigger !== "function") return false;
      var base = potId * 10;
      for (var lv = 1; lv <= 5; lv++) {
        var tr = tm.FindTrigger(base + lv, true);
        if (tr) {
          var cd = (tr.CDRemain !== undefined) ? fp(tr.CDRemain) : 0;
          return !isFinite(cd) || cd <= 0.01;
        }
      }
    } catch (e) { }
    return false;
  }
  function isTryoutBattle() {
    try {
      var t = (G.__lsSquad && G.__lsSquad.__t) || S.__t;
      if (t && typeof t.isTryoutSquad === "function") return !!t.isTryoutSquad();
    } catch (e) { }
    return false;
  }
  function actorBuffStack(a, buffId) {
    try {
      var bm = a && a.BuffMgr;
      if (!bm || typeof bm.Find !== "function") return 0;
      var b = bm.Find(buffId);
      if (!b) return 0;
      if (typeof b.Stack === "number" && isFinite(b.Stack)) return b.Stack;
      if (b.m_Layers && b.m_Layers.Count != null) return num(b.m_Layers.Count);
      return 1;
    } catch (e) { }
    return 0;
  }
  function trackOptSpSpent(L, a, sp, drainRatePerSec) {
    if (!L) return 0;
    var clk = nowMs();
    var prevMs = (typeof L._optSpLastMs === "number" && L._optSpLastMs > 0) ? L._optSpLastMs : clk;
    var dt = Math.max(0, Math.min(0.25, (clk - prevMs) / 1000));
    L._optSpLastMs = clk;
    if (L._optSpAccum === undefined) L._optSpAccum = 0;
    if (L._optTimeDrainAccum === undefined) L._optTimeDrainAccum = 0;
    if (isFinite(sp)) {
      if (isFinite(L._optPrevSp) && sp < L._optPrevSp) {
        L._optSpAccum += (L._optPrevSp - sp);
      }
      L._optPrevSp = sp;
    }
    if (drainRatePerSec > 0 && dt > 0) {
      L._optTimeDrainAccum += dt * drainRatePerSec;
    }
    if (isTryoutBattle() || (L._optTimeDrainAccum > 15 && L._optSpAccum < L._optTimeDrainAccum * 0.25 && (!isFinite(sp) || sp >= 95))) {
      return Math.max(L._optSpAccum, L._optTimeDrainAccum);
    }
    return L._optSpAccum;
  }
  function optActionState(L, a) {
    var am = a && a.ActionMgr;
    var act = "", autoId = 0, rawT = NaN;
    try { act = String((am && am.CurrentActionName) || ""); } catch (e1) { }
    try { autoId = num(am && am.ActionChangeAutoId); } catch (e2) { }
    try { if (am && am.Time !== undefined) rawT = fp(am.Time); } catch (e3) { }
    var key = act + "#" + autoId;
    var clk = nowMs();
    if (L._optActKey !== key) {
      L._optActKey = key;
      L._optActMs = clk;
    }
    var elapsed = (isFinite(rawT) && rawT >= 0) ? rawT : Math.max(0, (clk - (L._optActMs || clk)) / 1000);
    return { name: act, elapsed: elapsed, key: key };
  }
  function logOptOnce(L, key, msg) {
    if (!L) { log("[opt] " + msg); return; }
    var m = L._optLogs || (L._optLogs = {});
    if (m[key] || Object.keys(m).length >= 12) return;
    m[key] = 1;
    log("[opt] slot=" + L.slot + " id=" + L.id + " " + msg);
  }
  function sendOptInput(L, a, cmdKey, pressed, dirX, dirY, isEdge, keepUnblocked) {
    try {
      var inp = a && a.Input;
      if (!inp) return false;
      var cmd = resolveInputCmd(cmdKey);
      var src = scriptBlockSource();
      var pid = 0;
      try { pid = num(inp.PlayerId); } catch (e0) { }
      var dir = v2ToFp2(dirX || 0, dirY || 0);
      var hasDir = !!(dirX || dirY);
      if (pressed && hasDir && typeof inp.ForceSetMoveDir === "function") {
        try {
          inp.ForceSetMoveDir(dir);
          if (L) L._optDirSet = true;
        } catch (eMd) { }
      }
      var prevCombine = false;
      try { if (inp.RemoveInputCmdBlock) inp.RemoveInputCmdBlock(cmd, src); } catch (e1) { }
      try {
        if (inp.DelayTeacherSkillInputAndTryCombine !== undefined) {
          prevCombine = inp.DelayTeacherSkillInputAndTryCombine;
          inp.DelayTeacherSkillInputAndTryCombine = false;
        }
      } catch (e2) { }
      var stPre = null, wasPressingPre = false, prevRawTs = undefined, prevTsVal = NaN;
      try {
        if (typeof inp.GetCmdStatus === "function") {
          stPre = inp.GetCmdStatus(cmd);
          if (stPre) {
            wasPressingPre = !!stPre.Pressing;
            prevRawTs = stPre.LastPressTimeStamp;
            if (prevRawTs !== undefined) prevTsVal = fp(prevRawTs);
          }
        }
      } catch (ePre) { }
      var okCall = false;
      if (typeof inp.OnInputCmdChange === "function") {
        try {
          inp.OnInputCmdChange(pid, cmd, !!pressed, dir);
          okCall = true;
        } catch (e3) {
          logOptOnce(L, "oicErr:" + cmdKey, "OnInputCmdChange EXC cmd=" + cmdKey + " err=" + e3);
        }
      }
      var stCmd = null;
      try { if (typeof inp.GetCmdStatus === "function") stCmd = inp.GetCmdStatus(cmd); } catch (eGs) { }
      if (stCmd) {
        try {
          var curP = !!stCmd.Pressing;
          if (curP !== !!pressed) {
            stCmd.Pressing = !!pressed;
            logOptOnce(L, "sync:" + cmdKey + ":" + !!pressed, "syncCmd cmd=" + cmdKey + " pressing=" + !!pressed);
          }
          if (dir !== undefined && stCmd.CurDir !== undefined) stCmd.CurDir = dir;
          if (pressed) {
            if (stCmd.PressInputSatisfied !== undefined) stCmd.PressInputSatisfied = false;
            var tsBad = false;
            try { tsBad = stCmd.LastPressTimeStamp !== undefined && fp(stCmd.LastPressTimeStamp) < -10000; } catch (eTs) { }
            if (wasPressingPre && isFinite(prevTsVal) && prevTsVal >= -1000 && stCmd.LastPressTimeStamp !== undefined) {
              /* Preserve existing hold duration when taking over an already-held input */
              stCmd.LastPressTimeStamp = prevRawTs;
            } else if ((isEdge || tsBad) && a && a.Time !== undefined && stCmd.LastPressTimeStamp !== undefined) {
              stCmd.LastPressTimeStamp = a.Time;
            }
          } else if (a && a.Time !== undefined && stCmd.LastUnpressTimeStamp !== undefined) {
            stCmd.LastUnpressTimeStamp = a.Time;
          }
          okCall = true;
        } catch (eSync) {
          logOptOnce(L, "syncErr:" + cmdKey, "syncCmd EXC cmd=" + cmdKey + " err=" + eSync);
        }
      }
      try {
        if (inp.DelayTeacherSkillInputAndTryCombine !== undefined) {
          inp.DelayTeacherSkillInputAndTryCombine = prevCombine;
        }
      } catch (e4) { }
      if (!keepUnblocked) {
        try { if (inp.AddInputCmdBlock) inp.AddInputCmdBlock(cmd, src); } catch (e5) { }
      }
      if (!pressed && !hasDir && L && L._optDirSet && typeof inp.ForceSetMoveDir === "function") {
        var anyOtherHeld = false;
        var hMap = L._optHeld;
        if (hMap) {
          for (var hk in hMap) { if (hk !== cmdKey && hMap[hk]) { anyOtherHeld = true; break; } }
        }
        if (!anyOtherHeld) {
          try { inp.ForceSetMoveDir(v2ToFp2(0, 0)); } catch (eMd0) { }
          L._optDirSet = false;
        }
      }
      return okCall;
    } catch (e) {
      logOptOnce(L, "sendErr:" + cmdKey, "sendOptInput EXC " + e);
      return false;
    }
  }
  function setOptInputHold(L, a, cmdKey, wantHeld, dirX, dirY, noEdge, lpKeep) {
    if (!L) return false;
    var held = L._optHeld || (L._optHeld = {});
    var want = !!wantHeld;
    var wasHeld = !!held[cmdKey];
    if (want && noEdge) {
      /* Pure-hold continuation (e.g. Noel skill_Down* / Hazama skillup LongPressing):
       * keep Pressing=true and update moveDir without firing a fresh OnInputCmdChange press edge.
       * When lpKeep is true, keep PressInputSatisfied=false and pin LastPressTimeStamp inside [0.3..1.0]. */
      var inpNe = a && a.Input;
      if (!inpNe) return false;
      held[cmdKey] = true;
      var cmdNe = resolveInputCmd(cmdKey);
      var dirNe = v2ToFp2(dirX || 0, dirY || 0);
      if ((dirX || dirY || L._optDirSet) && typeof inpNe.ForceSetMoveDir === "function") {
        try {
          inpNe.ForceSetMoveDir(dirNe);
          L._optDirSet = !!(dirX || dirY);
        } catch (eNeMd) { }
      }
      try {
        if (lpKeep && inpNe.RemoveInputCmdBlock) inpNe.RemoveInputCmdBlock(cmdNe, scriptBlockSource());
        if (typeof inpNe.GetCmdStatus === "function") {
          var stNe = inpNe.GetCmdStatus(cmdNe);
          if (stNe) {
            stNe.Pressing = true;
            if (stNe.CurDir !== undefined) stNe.CurDir = dirNe;
            if (stNe.PressInputSatisfied !== undefined) stNe.PressInputSatisfied = lpKeep ? false : true;
            if (a.Time !== undefined && stNe.LastPressTimeStamp !== undefined) {
              var tNowNe = fp(a.Time);
              var tsNe = fp(stNe.LastPressTimeStamp);
              if (lpKeep) {
                var durNe = tNowNe - tsNe;
                if (!isFinite(durNe) || durNe < 0.32 || durNe > 0.90) {
                  stNe.LastPressTimeStamp = f2(Math.max(0, tNowNe - 0.5));
                }
              } else if (!isFinite(tsNe) || tsNe < -10000) {
                stNe.LastPressTimeStamp = f2(Math.max(0, tNowNe - 0.5));
              }
            }
          }
        }
      } catch (eNeSt) { }
      return true;
    }
    if (wasHeld === want) {
      if (want && a && a.Input) {
        if ((dirX || dirY || L._optDirSet) && typeof a.Input.ForceSetMoveDir === "function") {
          try {
            a.Input.ForceSetMoveDir(v2ToFp2(dirX || 0, dirY || 0));
            L._optDirSet = !!(dirX || dirY);
          } catch (eMdUpd) { }
        }
        if (typeof a.Input.GetCmdStatus === "function") {
          try {
            var st = a.Input.GetCmdStatus(resolveInputCmd(cmdKey));
            if (st && !st.Pressing) {
              return sendOptInput(L, a, cmdKey, true, dirX, dirY, false);
            }
          } catch (eRe) { }
        }
      }
      return false;
    }
    held[cmdKey] = want;
    return sendOptInput(L, a, cmdKey, want, dirX, dirY, want);
  }
  function releaseAllOptInputs(L, a) {
    if (!L) return;
    if (L._optHeld) {
      var keys = Object.keys(L._optHeld);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (L._optHeld[k]) {
          sendOptInput(L, a, k, false, 0, 0, false);
          L._optHeld[k] = false;
        }
      }
    }
    if (L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
      try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); } catch (eClrMd) { }
      L._optDirSet = false;
    }
    if (L._rcChantDirActive) {
      sendRachelChantDir(L, a, 0, 0);
    }
  }
  function tryChangeSkill(a, actName, skGroup, skCheck) {
    try {
      var am = a && a.ActionMgr;
      if (!am || typeof am.ChangeToSkillByActionName !== "function") return false;
      return !!am.ChangeToSkillByActionName(
        actName,
        skGroup === undefined ? 2 : skGroup,
        skCheck === undefined ? 13 : skCheck
      );
    } catch (e) { return false; }
  }
  function forceActionVia(a, actName, skGroup, preferCa) {
    if (!a || !actName) return "";
    try {
      var am0 = a.ActionMgr;
      if (am0 && am0.m_actionChangeLimit && typeof am0.m_actionChangeLimit.Remove === "function") {
        try { am0.m_actionChangeLimit.Remove(actName); } catch (eRmL) { }
      }
      if (a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
        try { a.ActionCountDown.SetCountDown(actName, f2(0)); } catch (eAcdFa) { }
      }
      if (skGroup > 0 && a.SkillMgr) {
        try {
          var chFa = (typeof a.SkillMgr.get_Item === "function") ? a.SkillMgr.get_Item(skGroup) : null;
          if (chFa) {
            try { if (typeof chFa.ClearMute === "function") chFa.ClearMute(); } catch (eCmFa) { }
            try { if (typeof chFa.SetCoolDown === "function") chFa.SetCoolDown(f2(0), true); } catch (eCdFa) { }
          }
        } catch (eChFa) { }
        if (typeof a.SkillMgr.SetMute === "function") {
          try { a.SkillMgr.SetMute(skGroup, f2(0)); } catch (eMu) { }
        }
      }
    } catch (ePreFa) { }
    if (preferCa) {
      try {
        var amP = a.ActionMgr;
        if (amP && typeof amP.ChangeAction === "function" && amP.ChangeAction(actName)) return "ca";
        if (amP && CS && CS.GamePlay && CS.GamePlay.ActionChangeParams && typeof amP.ChangeActionByParams === "function") {
          var acpP = new CS.GamePlay.ActionChangeParams();
          if (typeof acpP.SetZero === "function") acpP.SetZero();
          acpP.Name = actName;
          if (amP.ChangeActionByParams(acpP)) return "cap";
        }
      } catch (eFaP) { }
    }
    if (tryChangeSkill(a, actName, skGroup, 13)) return "sk13";
    if (tryChangeSkill(a, actName, skGroup, 0)) return "sk0";
    if (skGroup !== 0 && tryChangeSkill(a, actName, 0, 0)) return "sk00";
    if (!preferCa) {
      try {
        var am = a.ActionMgr;
        if (am && typeof am.ChangeAction === "function" && am.ChangeAction(actName)) return "ca";
        if (am && CS && CS.GamePlay && CS.GamePlay.ActionChangeParams && typeof am.ChangeActionByParams === "function") {
          var acp = new CS.GamePlay.ActionChangeParams();
          if (typeof acp.SetZero === "function") acp.SetZero();
          acp.Name = actName;
          if (am.ChangeActionByParams(acp)) return "cap";
        }
      } catch (eFa) { }
    }
    return "";
  }
  function initLingerOptState(L, a) {
    if (!L) return;
    L._optHeld = {};
    L._optPulse = {};
    L._optLogs = {};
    L._optOnceFired = {};
    L._optFlashCount = 0;
    L._optFlashKey = null;
    L._optDirSet = false;
    L._optSpStart = actorMp(a, 3);
    L._optPrevSp = L._optSpStart;
    L._optSpAccum = 0;
    L._optTimeDrainAccum = 0;
    L._optSpLastMs = nowMs();
    L._noelSkillPulseDone = false;
    L._noelReloadTried = false;
    L._noelUltraFired = false;
    L._noelUltraDone = false;
    L._noelUltraLoopSynced = false;
    L._kkDetonateTried = false;
    L._kkAirDashCount = 0;
    L._kkDashStartMs = 0;
    L._kkDashDirX = 0;
    L._kkDashDirY = 0;
    L._tkAtkUpKey = null;
    L._tkAtkUpBranch = "";
    L._tkHoldKey = null;
    L._tkHoldLoops = 0;
    L._tkHoldStartMs = 0;
    L._tkHoldDone = false;
    L._tkRollStage = 0;
    L._tkRollTries = 0;
    L._tkFromWall = false;
    L._tkWallFlyStartMs = 0;
    L._tkDashDirX = 0;
    L._tkDashDirY = 0;
    L._tkAtkDCount = 0;
    L._tkAtkDPrevEl = -1;
    L._tkRushKey = null;
    L._tkRushCount = 0;
    L._rcA3Key = null;
    L._rcA3Loops = 0;
    L._rcAtkDownStartMs = 0;
    L._rcSkCharging = false;
    L._rcSkHoldKey = null;
    L._rcSkHoldLoops = 0;
    L._rcSkHoldStartMs = 0;
    L._rcRodTapActive = false;
    L._rcRodCasts = 0;
    L._rcRodLastCastKey = null;
    L._rcRodWaitStartMs = 0;
    L._rcRodFreeTries = 0;
    L._rcChantPrimed = false;
    L._rcChantDirActive = false;
    L._rcChantDone = false;
    L._rcChantLastMs = 0;
    L._rcChantLastKeyMs = 0;
    L._rcChantNeutralAtMs = 0;
    L._rcChantPaceMs = RC_CHANT_DEFAULT_PACE_MS;
    L._rcChantInitSeq = "";
    L._rcChantLastChar = "";
    L._rcChantSent = "";
    L._jinUltraCapped = false;
    L._hzLoopCasts = 0;
    L._hzLoopTrigKey = null;
    L._hzFallbackKey = null;
    L._hzSpThrowLoops = 0;
    L._hzSpThrowKey = null;
    L._hzSkill3Loops = 0;
    L._hzSkill3Key = null;
    L._hzAtkU3Loops = 0;
    L._hzAtkU3Key = null;
    L._hzAtkU3StartMs = 0;
    L._hzAd3FiredMs = 0;
    L._hzAd3Pressed = false;
    L._hzEnemyPullMode = false;
    L._hzEnemyPullDone = false;
    L._hzEnemyPullStartPos = null;
    L._hzPullStartMs = 0;
    L._hzPullTriggerSelf = false;
    L._hzPullOrigin = "";
    L._hzPullForceMove = false;
    L._hzSelfPullTries = 0;
    L._hzAirUpTries = 0;
    L._hzSlideWaitUntil = 0;
    L._rmAtkHoldLoops = 0;
    L._rmAtkHoldKey = null;
    L._rmAtk1Key = null;
    L._rmAtk1Count = 0;
    L._rmAtk1ChainActive = false;
    L._rmAtk1Tries = 0;
    L._rmSkStage = 0;
    L._rmZHoldStartMs = 0;
    L._maHoldStartMs = 0;
    L._maHoldSLoops = 0;
    L._maHoldSKey = null;
    L._maHoldSStartMs = 0;
    L._maAtkHoldStartMs = 0;
    L._maRecallDone = 0;
    L._maRecallDy = 0;
    L._maZxStartMp = NaN;
    L._maZxLoops = 0;
    L._maZxKey = null;
    L._maDashBigFired = 0;
    L._maPoseStartMs = 0;
    L._esUltra2Done = false;
    L._esFallTgtId = null;
    L._esFallLost = false;
    L._esAh22Count = 0;
    L._esAh22Key = null;
    L._haSkillLoopCount = 0;
    L._haSkillLoopKey = null;
    L._haSkillLoopStartMs = 0;
    L._haAtkHoldLoops = 0;
    L._haAtkHoldKey = null;
    L._haAtk6HoldStartMs = 0;
    L._hbS300Count = 0;
    L._hbS300Key = null;
    L._hbUpCount = 0;
    L._hbUpKey = null;
    L._hbXuliStartMp = NaN;
    L._hbXuliActive = false;
    L._icChgStartMs = 0;
    L._icChgDoneAct = "";
    L._icChgStartByAct = {};
    L._icChgDoneActs = {};
    L._icExcDetonateTried = false;
    L._ntHoldStartByAct = {};
    L._ntHoldDoneActs = {};
    L._blAtk4PullTried = false;
    L._blRollStartMs = 0;
    L._blDragKey = null;
    L._blDragDir = 0;
    L._blS2ChainDone = false;
    L._blS2UpTried = false;
    L._noAirDownLpKey = null;
    L._noAirDownLpCount = 0;
    L._noZ31LpKey = null;
    L._noZ31LpCount = 0;
    L._ptMpStart = NaN;
    L._ptAtkLoopKey = null;
    L._ptAtkLoopCount = 0;
    L._ptSkHoldKey = null;
    L._ptSkHoldLoops = 0;
    L._ptSkHoldStartMs = 0;
    L._ptAtkHoldStartMs = 0;
    L._ptBubbleStartMs = 0;
    L._ptBubbleMpStart = NaN;
    L._ptPogoKey = null;
    L._ptPogoCount = 0;
    L._ptRushPulseDone = false;
    L._ptDashDownStartMs = 0;
    L._ptSdPulseKey = null;
    L._ptMoonBombsActive = false;
    L._ptMoonStartMs = 0;
    L._ptU2LastX = NaN;
    L._ptU2LastMs = 0;
    L._ptU2StuckMs = 0;
    L._ptU2TurnDir = 0;
    L._ptU2TurnUntilMs = 0;
    L._ptU2LastTurnAtMs = 0;
    L._ptChantDone = false;
    L._ptChantPrimed = false;
    L._ptChantPaceMs = RC_CHANT_DEFAULT_PACE_MS;
    L._ptChantLastMs = 0;
    L._ptChantLastKeyMs = 0;
    L._ptChantNeutralAtMs = 0;
    L._ptChantInitSeq = "";
    L._ptChantLastChar = "";
    L._ptChantSent = "";
    L._clHoldStartByAct = {};
    L._clShieldBashDone = false;
    L._clHoverActive = false;
    L._clHoverStartMs = 0;
    L._clAssistBag = "";
    L._clAssistDy = 0;
    L._clTapActive = false;
    L._clTapCount = 0;
    L._clTapKey = "";
    L._clTapDirY = 0;
    L._clHoldReleaseDir = 0;
    L._clHoldReleaseUntilMs = 0;
    L._ntChainDash = false;
    L._ntDashStage = 0;
    L._ntDashChainNext = null;
    L._ntDashDoneKey = null;
    L._ntSdKey = null;
    L._icRipKey = null;
    L._icGpFollowKey = null;
    L._icGpFollowCount = 0;
    L._icSlashKey = null;
    L._icSlashCount = 0;
    L._icSlashPrevEl = -1;
    L._asSteps = 0;
    L._asLastKey = null;
    L._asCurAct = "";
    L._asPrevAct = "";
    L._asBridgedFree = false;
    L._optActKey = null;
    L._optActMs = nowMs();
  }

  var ES_DOWN_WAVE_NEXT = {
    attackA: { tgt: "attackB", wait: 0.50, needMp: -35 },
    attackAEX: { tgt: "attackB", wait: 0.50, needMp: -35 },
    attackB: { tgt: "attackC", wait: 0.50, needMp: -69 },
    attackA_Air: { tgt: "attackB_Air", wait: 0.45, needMp: -35 },
    attackA_AirEX: { tgt: "attackB_Air", wait: 0.45, needMp: -35 },
    attackB_Air: { tgt: "attackC_Air", wait: 0.55, needMp: -69 }
  };
  var JIN_FLASH_ACTS = {
    skill3: 1, skill3loop: 1, attackD_skill3: 1, attackD_skill3EX: 1, attackD_skill3EX0: 1,
    holDown_skill3: 1, holDown_skill3EX: 1, holDown_skill3EX0: 1
  };
  var NOEL_SKILL_CONT_ACTS = {
    skill4s: 1, skill4loop: 1, skill4loopEX: 1,
    skillAir1: 1, skillAir1EX: 1, skillAir1loop: 1, skillAir1loopEX: 1
  };
  var NOEL_DOWN_CHARGE_ACTS = {
    s4_D: 1, skill_Down: 1, skill_DownEX: 1, skill_DownEX1: 1, skill_DownEX2: 1,
    skill_DownAir: 1, skill_DownAirEX: 1, skill_Down_loop: 1, skill_Down_loop2: 1
  };
  var NOEL_SP_SUMMON_ACTS = {
    s4HUltra: 1, skillU: 1, skillUEX: 1, summonUltra: 1, summonUltraHold: 1, summonUltraHoldEX: 1,
    skillEX: 1, skillEX2: 1, skillEXloop: 1, skillEX2loop: 1, skillEX_old: 1, skillEX2_old: 1
  };
  var NOEL_SP_SKILL_ACTS = {
    skill4_0: 1, skill4_0EX: 1, skillU_old: 1, skillUEX_old: 1
  };
  var RM_SWORD_FOLLOW_WINDOW = {
    skillA_2: 0.30, skillAAir_2: 0.30, skillB: 0.30, skillBAir: 0.30,
    skillD_2: 0.50, skillDAir_2: 0.50, skillZ1: 0.40, skillZEX1: 0.40, skillZEX2: 0.40,
    skillC: 0.45, skillCAir: 0.45, skillCdrop: 0.45
  };

  /* Data-driven direct derivation chains for tagOpt (lingering switched-out heroes).
   * Anchored to the lingering hero's own position when checking targetBelow/targetAbove. */
  var TAG_DERIVE_RULES = {
    100101: { // Ragna
      attackUp: [
        { pot: 5304, when: "targetBelow", dyMax: -1.0, minEl: 0.48, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true },
        { pot: 5304, minEl: 0.48, cmds: ["Attack"], dy: 1, turnToTarget: true }
      ],
      attackUpAir: [
        { pot: 5304, when: "targetBelow", dyMax: -1.0, minEl: 0.38, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true },
        { pot: 5304, minEl: 0.38, cmds: ["Attack"], dy: 1, turnToTarget: true }
      ],
      attackUp_s: [
        { pot: 5304, when: "targetBelow", dyMax: -1.0, minEl: 0.40, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true },
        { pot: 5304, minEl: 0.40, cmds: ["Attack"], dy: 1, turnToTarget: true }
      ],
      attackUp_s_a: [
        { pot: 5304, when: "targetBelow", dyMax: 0.8, minEl: 0.40, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true }
      ],
      attackUp_s_s: [
        { pot: 5330, buff: "skill_times3", when: "targetAbove", dyMin: 0.8, minEl: 0.39, cmds: ["Skill"], dy: 1, costMp: 0, turnToTarget: true },
        { pot: 5324, minEl: 0.39, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true }
      ],
      skillAirFall_end: [{ pot: 5333, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackHEX: [{ pot: 5333, minEl: 0.25, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackHoldEX: [{ pot: 5333, minEl: 0.47, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackHoldEXx: [{ pot: 5333, minEl: 0.58, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackHold: [{ pot: 5333, minEl: 0.58, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attack1: [{ pot: 5333, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attack2: [{ pot: 5333, minEl: 0.46, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attack3: [{ pot: 5333, minEl: 0.50, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attack4: [{ pot: 5333, minEl: 0.46, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      rush: [{ pot: 5330, minEl: 0.42, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      rush_s: [{ pot: 5330, minEl: 0.47, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      rushAir: [{ pot: 5330, minEl: 0.40, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      rushAir_s: [{ pot: 5330, minEl: 0.42, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackAir: [{ pot: 5324, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      AirEX: [{ pot: 5324, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      fallend: [{ pot: 5324, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      fallend_s: [{ pot: 5324, minEl: 0.37, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skillEXP: [{ pot: 5311, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skillP: [{ pot: 5311, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill_Hit: [{ pot: 5311, minEl: 0.28, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill_HitAir: [{ pot: 5311, minEl: 0.28, cmds: ["Skill"], costMp: 0, turnToTarget: true }]
    },
    100201: { // Jin: 5419/5420 5-segment flash chain (same plane & in front, no turn; sheath via stepLingerOpt when stopping) + 5427 + 5410
      skill3: [{ pot: 5419, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.45, maxEl: 0.57, cmds: ["Attack"] }],
      skill3Air: [{ pot: 5419, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.45, maxEl: 0.57, cmds: ["Attack"] }],
      skill3loop: [
        { pot: 5420, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.30, maxEl: 0.42, cmds: ["Attack"] },
        { pot: 5419, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.30, maxEl: 0.42, cmds: ["Attack"] }
      ],
      skill3Aloop: [
        { pot: 5420, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.30, maxEl: 0.42, cmds: ["Attack"] },
        { pot: 5419, notBuff: "skill_times2", when: "samePlaneInFront", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.30, maxEl: 0.42, cmds: ["Attack"] }
      ],
      dashAttack1: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      dashAttack2: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      dashAttack3: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      dashAAttack1: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      dashAAttack2: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      dashAAttack3: [{ pot: 5427, minEl: 0.22, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      holDown: [],
      attackDown: [
        { pot: 5400, when: "inBox", xBack: -1.4, xFront: 2.4, yMin: -0.6, yMax: 2.4, minEl: 0.50, cmds: ["Attack"], dy: 1 },
        { pot: 5417, minEl: 0.50, cmds: ["Skill"], costMp: 0 }
      ],
      attackDownS: [
        { pot: 5400, when: "inBox", xBack: -1.4, xFront: 2.4, yMin: -0.6, yMax: 2.4, minEl: 0.50, cmds: ["Attack"], dy: 1 },
        { pot: 5417, minEl: 0.50, cmds: ["Skill"], costMp: 0 }
      ],
      attackD_Loop: [
        { pot: 5400, when: "inBox", xBack: -1.4, xFront: 2.4, yMin: -0.6, yMax: 2.4, minEl: 0.40, cmds: ["Attack"], dy: 1 },
        { pot: 5417, minEl: 0.40, cmds: ["Skill"], costMp: 0 }
      ],
      attackDS_Loop: [
        { pot: 5400, when: "inBox", xBack: -1.4, xFront: 2.4, yMin: -0.6, yMax: 2.4, minEl: 0.40, cmds: ["Attack"], dy: 1 },
        { pot: 5417, minEl: 0.40, cmds: ["Skill"], costMp: 0 }
      ],
      attack1: [{ pot: 5410, minEl: 0.22, cmds: ["Skill", "Attack"], costMp: 0, turnToTarget: true }],
      attack2: [{ pot: 5410, minEl: 0.32, cmds: ["Skill", "Attack"], costMp: 0, turnToTarget: true }],
      attack3: [{ pot: 5410, minEl: 0.36, cmds: ["Skill", "Attack"], costMp: 0, turnToTarget: true }]
    },
    100301: { // Noel: 5525 skill loops + 5511 attack->skill (grenade/dive) + 5508/5530 gun-wheel & rocket follow-ups
      // Dash / Dash-Attack -> Skill (grenade: skill2 / skill2EX) -> Attack (rocket: skill3 / skill3EX)
      rush: [{ pot: 5511, minEl: 0.36, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_r" }],
      rushS: [{ pot: 5511, minEl: 0.78, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_rS" }],
      rushAir: [{ pot: 5511, minEl: 0.24, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_rA" }],
      rushSAir: [{ pot: 5511, minEl: 0.45, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_rSA" }],
      skill2: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.40, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s2" }],
      skill2EX: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.40, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s2E" }],
      s2drop1: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.02, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s2d" }],
      // Ground normal attack -> Skill (grenade launcher: attack7 / attack7EX)
      attack1: [{ pot: 5511, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a1" }],
      attack1_s: [{ pot: 5511, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a1s" }],
      attack2: [{ pot: 5511, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a2" }],
      attack2_s: [{ pot: 5511, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a2s" }],
      attack3: [{ pot: 5511, minEl: 0.45, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a3" }],
      attack3_s: [{ pot: 5511, minEl: 0.45, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_a3s" }],
      // Air normal attack -> Skill (dive blast: attackAirSkill / attackAirSkillEX)
      attackAir1: [{ pot: 5511, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aA1" }],
      attackAir12: [{ pot: 5511, minEl: 0.02, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aA12" }],
      attackAir2: [{ pot: 5511, minEl: 0.20, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aA2" }],
      attackAirEX: [{ pot: 5511, when: "diagBelowFar", dxAbsMin: 2.5, dxAbsMax: 8.5, dyMax: -2.0, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aAE" }],
      attackAirEX2: [{ pot: 5511, when: "diagBelowFar", dxAbsMin: 2.5, dxAbsMax: 8.5, dyMax: -2.0, minEl: 0.35, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aAE2" }],
      attackAirDown: [{ pot: 5511, minEl: 0.55, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aAD" }],
      attackAirDownLp: [{ pot: 5511, minEl: 0.45, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aADL" }],
      attackAirDownLpX: [{ pot: 5511, minEl: 0.40, cmds: ["Skill"], turnToTarget: true, onceKey: "no5511_aADLX" }],
      // Skill -> Attack (ground gun-wheel skill7/EX, air rocket skill3Air)
      skill4s: [
        { pot: 5525, minEl: 0.50, cmds: ["Skill"], costMp: -50, turnToTarget: true, onceKey: "no5525" },
        { pot: 5508, notPot: 5525, when: "targetClose", distMax: 6.5, minEl: 0.45, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s4s" }
      ],
      skill4loop: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.12, maxEl: 0.60, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s4l" }],
      skill4loopEX: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.12, maxEl: 0.60, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_s4lE" }],
      skillAir1: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.22, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sA1" }],
      skillAir1EX: [
        { pot: 5525, minEl: 0.45, cmds: ["Skill"], costMp: -50, turnToTarget: true, onceKey: "no5525a" },
        { pot: 5508, notPot: 5525, when: "targetClose", distMax: 6.5, minEl: 0.22, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sA1E" }
      ],
      skillAir1loop: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.12, maxEl: 0.60, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sA1l" }],
      skillAir1loopEX: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.12, maxEl: 0.60, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sA1lE" }],
      skill_Down_Boom: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.30, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sDB" }],
      skill_DownAir_Boom: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.35, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_sDAB" }],
      DendEX: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.45, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_dEX" }],
      DEXboom02: [{ pot: 5508, when: "targetClose", distMax: 6.5, minEl: 0.70, cmds: ["Attack"], turnToTarget: true, onceKey: "no5508_dB2" }],
      // 5530 second-shot / wheel-return re-throw (keep dash-attack missile skill3/skill3s single-shot)
      skill7end2: [{ pot: 5530, when: "targetClose", distMax: 6.5, minEl: 0.10, maxEl: 0.35, cmds: ["Attack"], turnToTarget: true, onceKey: "no5530_s7e2" }],
      skill3Air: [{ pot: 5530, notBuff: "no_skill_times", when: "targetClose", distMax: 6.5, minEl: 0.48, cmds: ["Attack"], turnToTarget: true, onceKey: "no5530_s3A" }],
      skill3AirEX: [{ pot: 5530, notBuff: "no_skill_times", when: "targetClose", distMax: 6.5, minEl: 0.48, cmds: ["Attack"], turnToTarget: true, onceKey: "no5530_s3AE" }],
      skill3sAir: [{ pot: 5530, notBuff: "no_skill_times", when: "targetClose", distMax: 6.5, minEl: 0.48, cmds: ["Attack"], turnToTarget: true, onceKey: "no5530_s3sA" }]
    },
    101101: { // Hakumen: 6008 5-segment flash + 6022 whiff palm + 6028 3-seg dash-down flash + 6000 landing wave + parry follow-ups
      skill3: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      skill3EX: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      skill3Air: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      skill3AirEX: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      skill3loop: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      skill3Aloop: [{ pot: 6008, notBuff: "skill_times2", when: "samePlane", dyAbsMax: 2.2, maxFlash: 5, minEl: 0.70, maxEl: 0.85, cmds: ["Attack"], turnToTarget: true }],
      grab: [{ pot: 6022, notGrabbing: true, minEl: 0.33, maxEl: 0.50, cmds: ["Attack"], turnToTarget: true, onceKey: "ha_grab_ng" }],
      attackAir3dropend: [{ pot: 6000, minEl: 0.40, cmds: ["Attack"], turnToTarget: true, onceKey: "ha_a3end" }],
      attackAir3dropendEX: [{ pot: 6000, minEl: 0.40, cmds: ["Attack"], turnToTarget: true, onceKey: "ha_a3endE" }],
      skillAir_nB: [{ pot: 6000, minEl: 0.28, cmds: ["Attack"], turnToTarget: true }],
      skillAir_nBEX: [{ pot: 6000, minEl: 0.28, cmds: ["Attack"], turnToTarget: true }]
    },
    101401: { // Hazama: 6608 chain (no skill5->skillup, no SP_throwSskill->skill2; SP_throwS/loop handled in stepLingerOpt)
      skill: [{ pot: 6608, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill2: [{ pot: 6608, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill3: [{ pot: 6608, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill3Air: [{ pot: 6608, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }]
    },
    101801: { // Platinum (handled in stepLingerOpt for anti-stun, weapon chains, grab bell, pogo & Ultra)
    },
    102201: { // Bullet (skillAir_ok and skill2Up/skill2Down handled in stepLingerOpt)
      skill_ok: [{ pot: 6706, minEl: 0.80, maxEl: 0.98, intervalMs: 70, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skillHold_throw: [{ pot: 6706, minEl: 0.28, maxEl: 0.58, intervalMs: 70, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skillUp_1_ok: [{ pot: 6715, minEl: 0.35, maxEl: 0.60, cmds: ["Skill"], dy: 1, costMp: 0, turnToTarget: true }],
      skillDAir_1_dend: [{ pot: 6718, minEl: 0.35, maxEl: 0.50, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true }],
      fallexend: [{ pot: 6709, minEl: 0.20, maxEl: 0.50, intervalMs: 70, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true }],
      skill_ng: [
        { pot: 6730, when: "targetAbove", dyMin: 1.0, minEl: 0.40, maxEl: 2.08, cmds: ["Skill"], dy: 1, costMp: 0, turnToTarget: true },
        { pot: 6730, when: "targetBelow", dyMax: -1.0, minEl: 0.40, maxEl: 2.08, cmds: ["Skill"], dy: -1, costMp: 0, turnToTarget: true },
        { pot: 6730, minEl: 0.40, maxEl: 2.08, cmds: ["Skill"], costMp: 0, turnToTarget: true }
      ],
      attackD1: [
        { pot: 6701, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.56, cmds: ["Attack"], dy: 1, turnToTarget: true },
        { pot: 6700, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.56, cmds: ["Attack"], dy: 1, turnToTarget: true }
      ],
      attackD2: [
        { pot: 6701, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.90, cmds: ["Attack"], dy: 1, turnToTarget: true },
        { pot: 6700, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.90, cmds: ["Attack"], dy: 1, turnToTarget: true }
      ],
      attackD3: [
        { pot: 6701, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.56, cmds: ["Attack"], dy: 1, turnToTarget: true },
        { pot: 6700, when: "targetAbove", dyMin: 1.2, minEl: 0.12, maxEl: 0.56, cmds: ["Attack"], dy: 1, turnToTarget: true },
        { pot: 6704, minEl: 0.35, maxEl: 0.58, intervalMs: 70, cmds: ["Skill"], costMp: 0, turnToTarget: true }
      ]
    },
    103101: { // Naoto: 6923 3-stage 神敕刈 (omit skill1_2* so it never hijacks into skill2_hold) + 6901/6923 attack chains
      skill1: [{ pot: 6923, minEl: 0.75, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill1EX: [{ pot: 6923, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill1Air: [{ pot: 6923, minEl: 0.75, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill1AirEX: [{ pot: 6923, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill2: [{ pot: 6923, minEl: 0.45, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill2EX: [{ pot: 6923, minEl: 0.30, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill2Air: [{ pot: 6923, minEl: 0.45, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      skill2AirEX: [{ pot: 6923, minEl: 0.30, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      atk1: [{ pot: 6901, minEl: 0.30, cmds: ["Attack"], costMp: 0, turnToTarget: true }],
      atk2: [{ pot: 6901, minEl: 0.30, cmds: ["Attack"], costMp: 0, turnToTarget: true }],
      atkA1: [{ pot: 6923, minEl: 0.30, cmds: ["Attack"], costMp: 0, turnToTarget: true }],
      atkA2: [{ pot: 6923, minEl: 0.45, cmds: ["Attack"], costMp: 0, turnToTarget: true }],
      atkD1: [{ pot: 6901, minEl: 0.45, cmds: ["Attack"], costMp: 0, turnToTarget: true }],
      atkD2: [{ pot: 6901, minEl: 0.50, cmds: ["Attack"], costMp: 0, turnToTarget: true }]
    },
    102901: { // Hibiki: 5929 flash (only from neutral ground/air normal startAction) + s31end wave (s6hA*, attackD*, attackUp* handled in stepLingerOpt via ChangeToSkill)
      attack1: [{ pot: 5929, sameAsStart: true, startActs: { attack1: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.24, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      attack2: [{ pot: 5929, sameAsStart: true, startActs: { attack2: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.26, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      attack3: [{ pot: 5929, sameAsStart: true, startActs: { attack3: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.30, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      attack4: [{ pot: 5929, sameAsStart: true, startActs: { attack4: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.02, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      attack4n: [{ pot: 5929, sameAsStart: true, startActs: { attack4n: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.35, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      s300: [{ pot: 5929, sameAsStart: true, startActs: { s300: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.24, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      s300s: [{ pot: 5929, sameAsStart: true, startActs: { s300s: 1 }, when: "inBox", xBack: -0.5, xFront: 4.0, yMin: -1.5, yMax: 1.8, minEl: 0.24, cmds: ["Dash"], turnToTarget: true, onceKey: "hb_flash" }],
      s31end: [{ pot: 5900, minEl: 0.08, cmds: ["Attack"], dy: -1, turnToTarget: true, onceKey: "hb_s31w" }],
      s31endEX: [{ pot: 5900, minEl: 0.08, cmds: ["Attack"], dy: -1, turnToTarget: true, onceKey: "hb_s31w" }]
    },
    103401: { // Es: 5606 up-atk follow + 5625/5622 down-dash 2nd flash
      AttackUp: [{ pot: 5606, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      AttackUp2: [{ pot: 5606, minEl: 0.32, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackholdDash: [{ pot: 5625, minEl: 0.70, cmds: ["Dash"], dy: -1, costMp: -50, turnToTarget: true, onceKey: "es_ahd2" }],
      attackholdDashEX: [{ pot: 5625, minEl: 0.35, cmds: ["Dash"], dy: -1, costMp: -50, turnToTarget: true, onceKey: "es_ahd2" }],
      attackhold_hit2: [{ pot: 5622, minEl: 0.35, cmds: ["Dash"], dy: -1, costMp: -50, turnToTarget: true, onceKey: "es_ahdQ" }],
      attackhold_hit2Air: [{ pot: 5622, minEl: 0.33, cmds: ["Dash"], dy: -1, costMp: -50, turnToTarget: true, onceKey: "es_ahdQ" }]
    },
    103501: { // Mai (attackZ chain naturally finishes to attackZend without hijacking into Skill/attackZX)
      attackD1: [{ pot: 6112, minEl: 0.28, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackD2: [{ pot: 6112, minEl: 0.28, cmds: ["Skill"], costMp: 0, turnToTarget: true }]
    },
    103701: { // Icey
      attack_combo_2i: [{ pot: 6507, minEl: 0.45, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attack_combo_3i: [{ pot: 6507, minEl: 0.50, cmds: ["Skill"], costMp: 0, when: "targetClose", distMax: 5.5, turnToTarget: true }],
      attackAir_combo_2i: [{ pot: 6507, minEl: 0.35, cmds: ["Skill"], costMp: 0, turnToTarget: true }],
      attackAir_combo_3i: [{ pot: 6507, minEl: 0.55, cmds: ["Skill"], costMp: 0, when: "inBox", xBack: -1.5, xFront: 7.0, yMin: -12, yMax: 2.0, turnToTarget: true }],
      rush: [{ pot: 1242, minEl: 0.42, cmds: ["Skill"], costMp: 0, turnToTarget: true }]
    }
  };

  /* Data-driven dash-attack -> full normal combo profiles for assistOpt. */
  var ASSIST_COMBO_PROFILES = {
    100101: { stopActs: { attack4: 1, attack4EX: 1, rushAir: 1 }, minElByAct: { rush: 0.50 }, maxSteps: 6 },
    100201: { stopActs: { attack4: 1, attack4S: 1, attackAir2S: 1, attackAir2S0: 0 }, minElByAct: { rush: 0.48, rushS: 0.48, attack1: 0.35, attack1S: 0.35, attack2: 0.45, attack2S: 0.45, attack2_3S: 9.9, attack3: 0.50, attack3S: 0.50, attack3_4S: 9.9, attackAir: 0.30, attackAirS: 0.30, attackAir2: 0.30, attackAir2S0: 9.9 }, sheathPot: 5410, maxSteps: 10 },
    100301: {
      stopActs: { attackE: 1, attackE_s: 1, attackAir2: 1 },
      bridgeFreeAfter: { rushAir: 1, rushSAir: 1, attackAir1: 1 },
      bridgeFreeMap: { rushAir: "attackAir1", rushSAir: "attackAir1", attackAir1: "attackAir2" },
      maxBridgeSteps: 3,
      minElByAct: { rush: 0.28, rushS: 0.28, rushAir: 9.9, rushSAir: 9.9, attackAir1: 9.9 },
      maxSteps: 6
    },
    100401: { stopActs: { attack3: 1, attackAir: 1 }, minElByAct: { rush: 0.52, rushAir: 0.50 }, maxSteps: 5 },
    100501: { stopActs: { attack3: 1, rush4: 1, attackAir: 1 }, potRushCap: { pot: 6304, stopAtAct: "rush4", maxSteps: 4, finishAct: "rush4", finishGrp: 6, finishMinEl: 0.15, finishForceEl: 0.22 }, minElByAct: { rush1: 0.30, rush2: 0.18, rush3: 0.18 }, maxSteps: 5 },
    101101: { stopActs: { attack6: 1, attack6hold1end: 1, attack6hold2end: 1, attack5hold1end: 1, attackAir3: 1, attackAir3dropend: 1, attackAir3dropendEX: 1 }, minElByAct: { dashRush: 0.35, dashAirRush: 0.35 }, maxSteps: 6 },
    101401: {
      stopActs: { attack4: 1, attackAir4: 1, AtkHoldAir: 1, AtkHoldAirEX: 1 },
      minElByAct: { rush: 0.50, attackAir1: 0.12, attackAir2: 0.08, attackAir3: 0.08, attackAir30: 9.9 },
      enhancePot: 6622,
      enhanceSkillAt: { rush: 0.19, attack1: 0.09, attack2: 0.14, attack3: 0.14, attack4: 0.19, attackAir1: 0.14, attackAir2: 0.05, attackAir3: 0.05, attackAir4: 0.05 },
      maxSteps: 6
    },
    101801: { stopActs: { rush2: 1, attackA2: 1, attackB2: 1, attackC2: 1, attackA2EX: 1, attackB2EX: 1, attackC2EX: 1, attackAir2: 1, attackAir20: 1, attackAirA2: 1, attackAirB2: 1, attackAirC2: 1, attackAirA2EX: 1, attackAirB2EX: 1, attackAirC2EX: 1 }, minElByAct: { rush: 0.50 }, maxSteps: 5 },
    102201: { stopActs: { attack4: 1, rush_drop: 1, rush_dropend: 1 }, bridgeFreeAfter: { rush: 1, rush_fire: 1 }, minElByAct: { rush: 0.32, rush_fire: 0.32 }, maxSteps: 6 },
    102501: { stopActs: { dashAtk2: 1, attack4: 1 }, minElByAct: { dashAtk: 0.45 }, maxSteps: 5 },
    102801: {
      stopActs: { attackHold: 1, attackHoldAir: 1, attackHoldend: 1, aHAirdrop: 1, attackC: 1, attackC2: 1, attackAir2: 1, attackD4: 1 },
      bridgeFreeAfter: { attackDash: 1, attackDash2: 1, attackDashEX: 1, attackAir: 1, attackAirD1: 1, attackAirD2: 1, attackAirD3: 1 },
      forceHeavyAt: { attackDash: 0.35, attackDash2: 0.35, attackDashEX: 0.35, attackAir: 0.16, attackAirD1: 0.16, attackAirD2: 0.16, attackAirD3: 0.16 },
      minElByAct: { attackDash: 9.9, attackDash2: 9.9, attackDashEX: 9.9, attackAir: 9.9, attackAirD1: 9.9, attackAirD2: 9.9, attackAirD3: 9.9, attackHold: 0.20, attackHoldAir: 0.20 },
      maxSteps: 4
    },
    102901: { stopActs: { attack4: 1 }, minElByAct: { rush: 0.48, dashAtk: 0.25, dashAtk2: 0.25, dashAtk3: 0.25 }, maxSteps: 6 },
    103101: { stopActs: { atkF3: 1, atkF3Air: 1, attack3: 1 }, dodgePot: 6923, minElByAct: { attackF1: 0.08, attackF2: 0.06, attackF3: 0.08, attackF1Air: 0.08, attackF2Air: 0.06, attackF3Air: 0.08, atkF1: 0.28, atkF2: 0.28, atkF1Air: 0.28, atkF2Air: 0.28 }, maxSteps: 8 },
    103401: { stopActs: { attack4: 1, atkAir3: 1 }, minElByAct: { rush: 0.50 }, maxSteps: 6 },
    103501: { stopActs: { attack4: 1, attackAir2: 1, attackAir2D: 1 }, minElByAct: { rush: 0.30, rushEX: 0.35, attackAir: 0.14 }, maxSteps: 6 },
    103701: { stopActs: { attack5: 1 }, potStop4: 6500, minElByAct: { rush: 0.42 }, maxSteps: 6 },
    103801: {
      stopActs: { atk5: 1, attack_RN_5: 1, attack_RN_5EX: 1, attack_RA_5: 1, attack_PA_5: 1, attack_GA_64: 1, attack_RB_60: 1, attack_PB_5: 1, attack_GB_53: 1, attack_SA_3: 1 },
      potStop3: 6800,
      minElByAct: {},
      maxSteps: 6
    }
  };

  function evalDeriveRule(L, a, m, act, el, mp) {
    var hid = heroIdOf(a, m);
    var heroRules = TAG_DERIVE_RULES[hid];
    if (!heroRules) return null;
    var list = heroRules[act];
    if (!list || !list.length) return null;
    var rel = null;
    var onceMap = L._optOnceFired || (L._optOnceFired = {});
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r) continue;
      if (r.onceKey && onceMap[r.onceKey]) continue;
      if (r.sameAsStart && (!L || act !== L.startAction)) continue;
      if (r.startActs && (!L || !r.startActs[L.startAction])) continue;
      if (r.pot && !hasPot(a, m, r.pot)) continue;
      if (r.notPot && hasPot(a, m, r.notPot)) continue;
      if (r.buff && !(actorBuffStack(a, r.buff) > 0)) continue;
      if (r.notBuff && actorBuffStack(a, r.notBuff) > 0) continue;
      if (r.maxFlash !== undefined && (L._optFlashCount || 0) >= r.maxFlash) continue;
      if (r.notGrabbing) {
        try {
          if (a && a.Grab && (a.Grab.IsGrabbing || (a.Grab.Grabbings && num(a.Grab.Grabbings.Count) > 0))) continue;
        } catch (eNg) { }
      }
      if (r.ground === "G" && isActorOffGround(a)) continue;
      if (r.ground === "A" && !isActorOffGround(a)) continue;
      if (r.costMp !== undefined && isFinite(mp) && mp < r.costMp) continue;
      if (r.minEl !== undefined && el < r.minEl) continue;
      if (r.maxEl !== undefined && el > r.maxEl) continue;
      if (r.when && r.when !== "always") {
        if (!rel) rel = relTargetToActor(a);
        if (!rel.valid) continue;
        if (r.when === "targetBelow" && !(rel.dy < (r.dyMax !== undefined ? r.dyMax : -1.0))) continue;
        if (r.when === "diagBelowFar") {
          var absDx = Math.abs(rel.dx);
          if (!(rel.dy <= (r.dyMax !== undefined ? r.dyMax : -2.0)
            && absDx >= (r.dxAbsMin !== undefined ? r.dxAbsMin : 2.5)
            && absDx <= (r.dxAbsMax !== undefined ? r.dxAbsMax : 8.5))) continue;
        }
        if (r.when === "targetAbove" && !(rel.dy > (r.dyMin !== undefined ? r.dyMin : 1.0))) continue;
        if (r.when === "targetClose" && !(rel.dist <= (r.distMax !== undefined ? r.distMax : 5.5))) continue;
        if (r.when === "samePlane" && !(Math.abs(rel.dy) <= (r.dyAbsMax !== undefined ? r.dyAbsMax : 2.2))) continue;
        if (r.when === "samePlaneInFront") {
          var fDir = (a && num(a.Dir) >= 0) ? 1 : -1;
          if (!(Math.abs(rel.dy) <= (r.dyAbsMax !== undefined ? r.dyAbsMax : 2.2) && (rel.dx * fDir) >= -0.3)) continue;
        }
        if (r.when === "inBox") {
          var fDirBox = (a && num(a.Dir) >= 0) ? 1 : -1;
          var dxFront = rel.dx * fDirBox;
          if (r.xBack !== undefined && dxFront < r.xBack) continue;
          if (r.xFront !== undefined && dxFront > r.xFront) continue;
          if (r.yMin !== undefined && rel.dy < r.yMin) continue;
          if (r.yMax !== undefined && rel.dy > r.yMax) continue;
        }
      }
      return { rule: r, idx: i };
    }
    return null;
  }

  function getCellsBag(a) {
    if (!a) return "N";
    if (actorBuffStack(a, "cells_bag1") > 0) return "A";
    if (actorBuffStack(a, "cells_bag2") > 0) return "B";
    return "N";
  }
  function pickCellsAssistDy(a, L) {
    var bag = getCellsBag(a);
    var rel = relTargetToActor(a);
    var dist = (rel && rel.valid) ? rel.dist : 0;
    var dy = (rel && rel.valid) ? rel.dy : 0;
    var dirY = 0;
    if (bag === "N") {
      if (dist > 5.5) dirY = 1; // Swift Bow
    } else if (bag === "A") {
      if (dist > 5.0) dirY = 1; // Magic Missiles (homing)
      else if (dy < -1.5) dirY = -1; // Broadsword smash below
    } else if (bag === "B") {
      if (dist > 4.2) dirY = 1; // Electric Whip (auto-aim far target)
      else if (L && L.offGround) dirY = -1; // Symmetrical Lance cleave in air
    }
    if (L) {
      L._clAssistBag = bag;
      L._clAssistDy = dirY;
    }
    return { bag: bag, dy: dirY };
  }
  var CELLS_HOLD_ACT_RE = /^(?:attack_(?:PN_1|PN_42|RA_1|RA_32d|RA_43d|RA_54d|GA_1|GA_32|GA_53|GA_64|GA_32u|GA_43u|GA_54u|GA_2n|GA_3n|GA_4n|GA_5n|PA_[1-5]|PA_[2-5]n|PA_42|GB_53)hold|skill_A_Hold|skill_DN_Hold)$/;
  var CELLS_OFF_LOOP_RE = /^(?:attack_RA_[234]loop|attack_RB_(?:59|78|87|12u|4d)loop|attack_PB_(?:EX|EXloop|6d_start|6d_loop)|attack_GB_nEX|attack_PN_2n(?:EX)?)$/;
  var CELLS_AUTO_EXTEND_RE = /^(?:attack_PB_(?:EX|EXloop|6d_start|6d_loop)|attack_GB_(?:53hold|nEX))$/;
  var CELLS_TAP_REPEAT_RE = /^attack_(?:RN|PN|RA|PA|GA|RB|PB|GB)_[A-Za-z0-9]+$/;
  var CELLS_TAP_EXCLUDE_RE = /(?:hold|loop|end|start|_GN_1EX|_52u|_conter)$|^attack_PA_42|^attack_RN_[1-5](?:EX)?$|^attack_RA_Urelease$|^attack_SA_|^attack_GB_|^attack_PB_(?:EX|6d_)|^attack_RB_(?:\d+|[2-5]d)$/i;
  function isCellsTapRepeatAct(act) {
    return !!(act && CELLS_TAP_REPEAT_RE.test(act) && !CELLS_TAP_EXCLUDE_RE.test(act));
  }
  function inferCellsTapDirY(act, fallbackDy) {
    if (/^attack_PN_1(?:EX)?$/.test(act)) return 1;
    if (/^attack_PN_2n/.test(act)) return 0;
    if (/(?:u\d*)$/.test(act)) return 1;
    if (/(?:d\d*)$/.test(act)) return -1;
    if (/n$/.test(act)) return 0;
    return fallbackDy || 0;
  }
  function trackCellsLiveState(battle) {
    try {
      var ps = battle && battle.PlayerSelf;
      var now = nowMs();
      if (!ps || idOf(ps) !== 103801) {
        if (C._clTapMs && (now - C._clTapMs) > 600) C._clTapMs = 0;
        return;
      }
      var act = actionNameRaw(ps);
      if (!isCellsTapRepeatAct(act)) {
        if (C._clTapMs && (now - C._clTapMs) > 600) C._clTapMs = 0;
        return;
      }
      var tapLive = readRawCmdHeld("Attack", ps.Input);
      if (!tapLive && ps.Input && typeof ps.Input.GetCmdStatus === "function" && ps.Time !== undefined) {
        try {
          var stA = ps.Input.GetCmdStatus(resolveInputCmd("Attack"));
          if (stA && stA.LastPressTimeStamp !== undefined) {
            var age = fp(ps.Time) - fp(stA.LastPressTimeStamp);
            if (isFinite(age) && age >= 0 && age <= 0.35) tapLive = true;
          }
        } catch (eClTa) { }
      }
      if (tapLive) {
        var dy = 0;
        try {
          if (ps.Input && typeof ps.Input.GetCmdStatus === "function") {
            var stD = ps.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (stD && stD.CurDir) dy = fp(stD.CurDir.y);
          }
          if (Math.abs(dy) < 0.01 && ps.Input && typeof ps.Input.GetMoveDirSimple === "function") {
            var mv = ps.Input.GetMoveDirSimple();
            if (mv) dy = fp(mv.y);
          }
        } catch (eClDy) { dy = 0; }
        C._clTapMs = now;
        C._clTapAct = act;
        C._clTapDirY = (Math.abs(dy) > 0.2) ? (dy > 0 ? 1 : -1) : 0;
      }
    } catch (eTrkCl) { }
  }
  var CELLS_HEAD_FX = "Role/DieCells/diecells_test_01";
  function restoreCellsHeadSafe(a, why) {
    if (!a || idOf(a) !== 103801) return false;
    var restored = false;
    try {
      var bm = a.BuffMgr;
      if (bm && typeof bm.Find === "function" && typeof bm.Remove === "function") {
        if (bm.Find("CellsHeadReplace")) {
          bm.Remove("CellsHeadReplace");
          log("cells head buff cleared why=" + (why || "-"));
          restored = true;
        }
      }
    } catch (eCh) { }
    try {
      var em = a.EffectMgr;
      if (em) {
        var alive = false;
        if (typeof em.FindEffectByName === "function") {
          try {
            var curFx = em.FindEffectByName(CELLS_HEAD_FX);
            if (curFx) {
              alive = true;
              try { if (typeof curFx.Equals === "function" && curFx.Equals(null)) alive = false; } catch (eEq) { }
              try { if (alive && curFx.gameObject && curFx.gameObject.activeInHierarchy === false) alive = false; } catch (eGo) { }
            }
          } catch (eFf) { alive = false; }
        }
        if (!alive) {
          /* SetRenderActive(false) calls ActorEffectMgr.StopAll(true), destroying diecells_test_01;
           * dash/dashAir never respawn it. Match End_HeadReplace (b__38_563) params exactly:
           * scale=Fp2.one, rotate=0, layer=ESortingLayer.MidActor(678496669), lockDir=0, autoOrder=true, hitEffCheck=All(7). */
          var wp = actorWorldPos(a);
          var gPos = null;
          if (wp && isFinite(wp.x) && isFinite(wp.y)) {
            gPos = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(wp.x, wp.y) : { x: wp.x, y: wp.y };
          } else {
            try { gPos = a.Position || null; } catch (eGp) { gPos = null; }
          }
          var scaleOne = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(1, 1) : { x: 1, y: 1 };
          var layerMid = (CS.LayerHelper && CS.LayerHelper.ESortingLayer && CS.LayerHelper.ESortingLayer.MidActor !== undefined)
            ? CS.LayerHelper.ESortingLayer.MidActor : 678496669;
          var hitAll = (CS.GamePlay && CS.GamePlay.ActorHitEffectCheck && CS.GamePlay.ActorHitEffectCheck.All !== undefined)
            ? CS.GamePlay.ActorHitEffectCheck.All : 7;
          var hub = null, via = "", errMsg = "";
          if (gPos && typeof em.StartEffect === "function") {
            try {
              hub = em.StartEffect(CELLS_HEAD_FX, gPos, scaleOne, 0, layerMid, 0, true, hitAll);
              if (hub) via = "se-v2";
            } catch (eSe2) { errMsg = String(eSe2); }
            if (!hub && a.PositionFp && CS.Unity && CS.Unity.Mathematics && CS.Unity.Mathematics.FixedPoint && CS.Unity.Mathematics.FixedPoint.Fp2) {
              try {
                hub = em.StartEffect(CELLS_HEAD_FX, a.PositionFp, CS.Unity.Mathematics.FixedPoint.Fp2.one, f2(0), layerMid, f2(0), true, hitAll);
                if (hub) via = "se-fp2";
              } catch (eSeFp) { if (!errMsg) errMsg = String(eSeFp); }
            }
          }
          if (!hub && gPos && typeof em.StartEffectSimple === "function") {
            try {
              hub = em.StartEffectSimple(CELLS_HEAD_FX, gPos);
              if (hub) via = "simple";
            } catch (eSes) { if (!errMsg) errMsg = String(eSes); }
          }
          if (hub) restored = true;
          log("cells head restored why=" + (why || "-") + " via=" + (via || "none") + " ok=" + (hub ? 1 : 0) +
              (wp ? " pos=" + wp.x.toFixed(2) + "," + wp.y.toFixed(2) : "") + (errMsg && !hub ? " err=" + errMsg : ""));
        }
      }
    } catch (eChFx) { log("cells head restore EXC " + eChFx); }
    return restored;
  }
  function getPtWeaponForm(a) {
    if (!a) return "";
    var order = ["pt_weapon_AEX", "pt_weapon_A", "pt_weapon_BEX", "pt_weapon_B", "pt_weapon_CEX", "pt_weapon_C"];
    for (var i = 0; i < order.length; i++) {
      if (actorBuffStack(a, order[i]) > 0) return order[i].slice(10);
    }
    return "";
  }
  function stepLingerOpt(L, a, m) {
    if (!L || !a || L.kind !== "attack" || !isTagOptEnabled() || !isLockAllowingOpt()) {
      if (L) releaseAllOptInputs(L, a);
      return;
    }
    var hid = heroIdOf(a, m);
    if (!(hid > 0)) {
      releaseAllOptInputs(L, a);
      return;
    }
    var st = optActionState(L, a);
    var act = st.name;
    var el = st.elapsed;
    var mp = actorMp(a, 2);
    var sp = actorMp(a, 3);
    var desiredHold = null; // { cmd, dx, dy }
    var desiredHold2 = null; // optional simultaneous secondary hold (e.g. Hazama attackU3loop Skill+Attack)
    var desiredPulse = null; // { cmd, cmds, intervalMs, dx, dy, onceFlag, onceKey }

    if ((hid === 100201 || hid === 101101)
      && (act === "skill3" || act === "skill3EX" || act === "skill3Air" || act === "skill3AirEX" || act === "skill3loop" || act === "skill3Aloop")) {
      if (L._optFlashKey !== st.key) {
        L._optFlashKey = st.key;
        L._optFlashCount = (L._optFlashCount | 0) + 1;
        logOptOnce(L, "flashSeg:" + L._optFlashCount + ":" + act, "flash seg=" + L._optFlashCount + " act=" + act);
      }
    }

    if (hid === 100201) { /* Jin: SP Ultra charge (<=200 SP cap), holDown P5407 pull + P5417 flash, Flash P5418 sheath (ground only) */
      if ((act === "Ultra" || act === "Ultra_Loop") && hasPot(a, m, 5421)) {
        var jinRate = (act === "Ultra_Loop") ? (50 / 0.3) : (25 / 1.1);
        var jinSpent = trackOptSpSpent(L, a, sp, jinRate);
        var jinSpOk = !isFinite(sp) || (act === "Ultra" ? sp >= 1 : sp >= 18);
        if (!L._jinUltraCapped && jinSpent < 200 && jinSpOk && el < 4.5) {
          desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
        } else {
          L._jinUltraCapped = true;
          logOptOnce(L, "jinSpCap", "jin ultra stop spSpent=" + jinSpent.toFixed(1) + " sp=" + sp);
        }
      } else if (act === "holDown") {
        var has5407 = hasPot(a, m, 5407);
        var has5417 = hasPot(a, m, 5417);
        if (has5407 && el < 1.36) {
          /* Hold Attack (noEdge) + Down to block premature holDown_skill3/attack switches,
           * and pulse Skill once in [0.60..0.89] so t=0.90 buff (54071 + Attack Pressing + Skill Pressed)
           * spawns sowrd_loop pull at t=0.95 and lets 5409 ice pillars spawn at t=1.35. */
          desiredHold = { cmd: "Attack", dx: 0, dy: -1, noEdge: true };
          if (el >= 0.60 && el <= 0.89 && !(L._optOnceFired && L._optOnceFired.jn_hd_pull)) {
            desiredPulse = { cmd: "Skill", cmds: ["Skill"], intervalMs: 90, dx: 0, dy: -1, onceKey: "jn_hd_pull" };
            logOptOnce(L, "jinHdPull", "jin holDown 5407 pull el=" + el.toFixed(2));
          }
        } else if (has5417 && el >= 1.36) {
          /* Release hold & clear forced Down direction before pulsing Skill -> holDown_skill3/EX0 */
          if (L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); } catch (eHdClr) { }
            L._optDirSet = false;
          }
          desiredPulse = { cmd: "Skill", cmds: ["Skill"], intervalMs: 90, dx: 0, dy: 0, onceKey: "jn_hd_s3" };
          logOptOnce(L, "jinHdFlash", "jin holDown 5417 flash el=" + el.toFixed(2));
        }
      } else if (JIN_FLASH_ACTS[act] && !isActorOffGround(a)
        && hasPot(a, m, 5417) && hasPot(a, m, 5418)) {
        var needJinMp = (hasPot(a, m, 5431) && hasPot(a, m, 5432)) ? -50 : 0;
        var sheathMinEl = (act === "skill3loop") ? 0.45 : 0.60;
        if ((!isFinite(mp) || mp >= needJinMp) && el >= sheathMinEl) {
          if (tryChangeSkill(a, "skill3plus", 2, 13) || tryChangeSkill(a, "skill3plus", 2, 2)) {
            logOptOnce(L, "jinFlash:" + act, "jin skill3plus from=" + act + " seg=" + (L._optFlashCount || 0));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 120, dx: 0, dy: 0 };
          }
        }
      }
    } else if (hid === 100301) { /* Noel: 1x Skill loop, <=100 SP seamless Ultra hold, Down+Skill charge */
      var isNoelUltraFire = (act === "skillEX" || act === "skillEX2" || act === "skillEX_old" || act === "skillEX2_old" || act === "skillEXloop" || act === "skillEX2loop");
      if (isNoelUltraFire) L._noelUltraFired = true;
      if (L._noelUltraFired && (act === "skillEXend" || act === "Dend" || act === "DendEX" || act === "SUHEX")) {
        L._noelUltraDone = true;
      }
      if ((NOEL_SP_SUMMON_ACTS[act] || NOEL_SP_SKILL_ACTS[act]) && hasPot(a, m, 5518)) {
        var noelDrain = (act === "skillEXloop" || act === "skillEX2loop") ? (50 / 0.3)
          : ((act === "skillEX" || act === "skillEX2") ? 50 : 0);
        var spSpent = trackOptSpSpent(L, a, sp, noelDrain);
        var minSpLim = hasPot(a, m, 5528) ? -90 : 10;
        var isPreFireNoel = !isNoelUltraFire;
        var canHoldNoel = !L._noelUltraDone && !(isPreFireNoel && L._noelUltraFired)
          && spSpent < 100 && (!isFinite(sp) || sp >= minSpLim);
        if (canHoldNoel) {
          desiredHold = { cmd: NOEL_SP_SKILL_ACTS[act] ? "Skill" : "Summon", dx: 0, dy: 0 };
          logOptOnce(L, "noSpHold:" + act, "noel ultra hold " + desiredHold.cmd + " act=" + act + " spSpent=" + spSpent.toFixed(1));
          if ((act === "skillEX" || act === "skillEX2") && el >= 0.80 && !L._noelUltraLoopSynced) {
            var noLoopTgt = hasPot(a, m, 5528) ? "skillEX2loop" : "skillEXloop";
            if (tryChangeSkill(a, noLoopTgt, 2, 2) || tryChangeSkill(a, noLoopTgt, 0, 0)
              || (noLoopTgt !== "skillEXloop" && (tryChangeSkill(a, "skillEXloop", 2, 2) || tryChangeSkill(a, "skillEXloop", 0, 0)))) {
              L._noelUltraLoopSynced = true;
              logOptOnce(L, "noLoopSync", "noel ultra loop=" + noLoopTgt + " from=" + act);
            }
          }
        } else {
          L._noelUltraDone = true;
          logOptOnce(L, "noSpCap", "noel ultra stop spSpent=" + spSpent.toFixed(1) + " sp=" + sp + " act=" + act);
        }
      } else if (NOEL_DOWN_CHARGE_ACTS[act] && hasPot(a, m, 5515) && hasPot(a, m, 5516)) {
        var tDx = 0, tDy = 0, tSrc = "none";
        try {
          var Tno = G.__lsTarget;
          if (Tno && typeof Tno.hasMark === "function" && Tno.hasMark()) {
            var lcNo = (typeof Tno.getLockColor === "function") ? String(Tno.getLockColor() || "red") : "red";
            if (lcNo !== "yellow") {
              var taNo = (typeof Tno.getTarget === "function") ? Tno.getTarget() : null;
              var tpNo = taNo ? actorWorldPos(taNo) : null;
              if (!tpNo && typeof Tno.getPos === "function") tpNo = Tno.getPos();
              if (tpNo) {
                var retNo = findNoelReticlePos(a);
                if (retNo) {
                  tSrc = retNo.src;
                  var ddx = tpNo.x - retNo.x;
                  var ddy = (tpNo.y + (taNo ? 0.8 : 0)) - retNo.y;
                  var dd = Math.hypot(ddx, ddy);
                  if (dd > 0.35) {
                    tDx = ddx / dd;
                    tDy = ddy / dd;
                  }
                }
              }
            }
          }
        } catch (eTrk) { }
        desiredHold = { cmd: "Skill", dx: tDx, dy: tDy, noEdge: true };
        logOptOnce(L, "noDownHold:" + act, "noel charge hold act=" + act + " el=" + el.toFixed(2) + " track=" + tSrc + " dir=" + tDx.toFixed(2) + "," + tDy.toFixed(2));
      } else if (NOEL_SKILL_CONT_ACTS[act] && !L._noelSkillPulseDone) {
        var isAirNoel = act.indexOf("Air") >= 0;
        var minElNoel = isAirNoel ? 0.60 : 0.75;
        if (el >= minElNoel) {
          var has5525 = hasPot(a, m, 5525);
          var canLoopMp = !isFinite(mp) || (has5525 ? mp >= -50 : mp >= 50);
          if (canLoopMp) {
            var tgtNoel = isAirNoel
              ? (has5525 ? "skillAir1loopEX" : "skillAir1loop")
              : (has5525 ? "skill4loopEX" : "skill4loop");
            var altNoel = isAirNoel ? "skillAir1loop" : "skill4loop";
            var noContDx = faceLockedTarget(a);
            if (tryChangeSkill(a, tgtNoel, 2, 2) || tryChangeSkill(a, tgtNoel, 0, 0)
              || (tgtNoel !== altNoel && (tryChangeSkill(a, altNoel, 2, 2) || tryChangeSkill(a, altNoel, 0, 0)))) {
              L._noelSkillPulseDone = true;
              logOptOnce(L, "noSkillCont", "noel skill cont=" + tgtNoel + " from=" + act + " dx=" + noContDx);
            } else {
              desiredPulse = { cmd: "Skill", intervalMs: 40, dx: noContDx, dy: 0, onceFlag: "_noelSkillPulseDone" };
            }
          }
        }
      } else if ((act === "attackAirDown" || act === "attackAirDownLp" || act === "attackAirDownLpX")
        && hasPot(a, m, 5519) && isActorOffGround(a)) {
        if (act === "attackAirDownLp" && L._noAirDownLpKey !== st.key) {
          L._noAirDownLpKey = st.key;
          L._noAirDownLpCount = (L._noAirDownLpCount | 0) + 1;
        }
        var noLpStk = actorBuffStack(a, "skill_times2");
        var noLpCan = (act === "attackAirDown")
          ? (el >= 0.45 && el <= 0.50)
          : (act === "attackAirDownLpX"
            ? (el >= 0.27 && el <= 0.40 && noLpStk <= 1)
            : (el >= 0.35 && el <= 0.40 && (L._noAirDownLpCount | 0) < 3 && noLpStk < 3));
        if (noLpCan) {
          desiredPulse = { cmd: "Attack", intervalMs: 65, dx: faceLockedTarget(a), dy: -1 };
          logOptOnce(L, "noAirDLp:" + act + ":" + (L._noAirDownLpCount | 0), "noel " + act + " loop Down+Attack n=" + (L._noAirDownLpCount | 0) + " stk=" + noLpStk + " el=" + el.toFixed(2));
        }
      } else if (act === "attackZ32" || act === "attackZ31Lp") {
        /* Noel ground Down+Attack chain: attackZ32 SW[1] (5519) & attackZ31Lp SW[1..2] (0.10..0.15s, InputStickyTime=0.15) loop Down+Attack. */
        var noHasZPot = (act === "attackZ32")
          ? hasPot(a, m, 5519)
          : (hasPot(a, m, 5519) || (hasPot(a, m, 5503) && hasPot(a, m, 5506)));
        if (noHasZPot && !isActorOffGround(a)) {
          if (act === "attackZ31Lp" && L._noZ31LpKey !== st.key) {
            L._noZ31LpKey = st.key;
            L._noZ31LpCount = (L._noZ31LpCount | 0) + 1;
          }
          var noZStk = actorBuffStack(a, "skill_times2");
          var noZCan = (act === "attackZ32")
            ? (el >= 0.02 && el <= 0.15)
            : (el >= 0.02 && el <= 0.15 && (L._noZ31LpCount | 0) < 5 && noZStk < 9);
          if (noZCan) {
            desiredPulse = { cmd: "Attack", intervalMs: 60, dx: faceLockedTarget(a), dy: -1 };
            logOptOnce(L, "noZ31Lp:" + act + ":" + (L._noZ31LpCount | 0), "noel " + act + " loop Down+Attack n=" + (L._noZ31LpCount | 0) + " stk=" + noZStk + " el=" + el.toFixed(2));
          }
        }
      }
    } else if (hid === 100401) { /* Rachel: P6436 SP/skill holds, lightrod skill tap-chain, chant auto-predict, attack3 full charge + attack32, AtkDown brief parry hold */
      if (act === "summon" || act === "summonLoop") {
        var rcChantOk = hasPot(a, m, 6442) && !isRachelChantOnCd(a);
        if (act === "summon") {
          if (rcChantOk && L._preSummonHeld) {
            L.maxMs = Math.max(L.maxMs || 0, 5000);
            L.maxFrames = Math.max(L.maxFrames || 0, 600);
            desiredHold = { cmd: "Summon", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
            logOptOnce(L, "rcChantEnter", "rc summon hold -> summonLoop");
          }
        } else if (rcChantOk && !L._rcChantDone) {
          L.maxMs = Math.max(L.maxMs || 0, 8000);
          L.maxFrames = Math.max(L.maxFrames || 0, 1000);
          var rcIm = a && a.InstructionMatch;
          var rcMatchedId = -1;
          try { if (rcIm && rcIm.m_activeMatchedId !== undefined) rcMatchedId = num(rcIm.m_activeMatchedId); } catch (eMid) { }
          var rcImStr = "";
          try {
            if (rcIm && rcIm.m_inputInstructions !== undefined && rcIm.m_inputInstructions !== null) rcImStr = String(rcIm.m_inputInstructions);
          } catch (eCs) { rcImStr = ""; }
          var rcCurStr = rcImStr || String(L._rcChantSent || "");
          var rcSrc = rcImStr ? "im" : (L._rcChantInitSeq ? "live" : "sent");
          var rcReading = true;
          try { if (rcIm && rcIm.m_instructionReading !== undefined) rcReading = !!rcIm.m_instructionReading; } catch (eRd) { }
          var rcPick = pickRachelChant(a, m, rcCurStr);
          if (rcMatchedId > 0 || (rcPick && rcPick.done)) {
            L._rcChantDone = true;
            if (L._rcChantDirActive) sendRachelChantDir(L, a, 0, 0);
            logOptOnce(L, "rcChantDone", "rc chant done id=" + (rcMatchedId > 0 ? rcMatchedId : (rcPick ? rcPick.id : 0)) + " cur=" + rcCurStr + " src=" + rcSrc + " pace=" + (L._rcChantPaceMs | 0) + "ms");
          } else if (rcPick) {
            desiredHold = { cmd: "Summon", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
            if (rcReading || el >= 0.06) {
              var rcNowMs = nowMs();
              var rcPace = L._rcChantPaceMs || RC_CHANT_DEFAULT_PACE_MS;
              var rcNeutralGap = Math.max(32, Math.min(80, Math.round(rcPace * 0.35)));
              var rcNextCh = rcPick.seq.charAt(rcPick.matchLen);
              if (!L._rcChantPrimed) {
                sendRachelChantDir(L, a, 0, 0);
                L._rcChantPrimed = true;
                L._rcChantLastChar = "";
                L._rcChantNeutralAtMs = rcNowMs;
                L._rcChantLastMs = rcNowMs;
                logOptOnce(L, "rcChantPick:" + rcPick.name, "rc chant pick=" + rcPick.name + " seq=" + rcPick.seq + " cur=" + rcCurStr + " src=" + rcSrc + " pace=" + rcPace + "ms");
              } else if (L._rcChantDirActive && L._rcChantLastChar === rcNextCh) {
                if ((rcNowMs - (L._rcChantLastKeyMs || 0)) >= rcNeutralGap) {
                  sendRachelChantDir(L, a, 0, 0);
                  L._rcChantLastChar = "";
                  L._rcChantNeutralAtMs = rcNowMs;
                  L._rcChantLastMs = rcNowMs;
                }
              } else {
                var rcKeyWait = !L._rcChantLastKeyMs || (rcNowMs - L._rcChantLastKeyMs) >= rcPace;
                var rcNeutWait = !L._rcChantNeutralAtMs || (rcNowMs - L._rcChantNeutralAtMs) >= 32;
                if (rcKeyWait && rcNeutWait) {
                  var rcDxC = (rcNextCh === "a") ? -1 : (rcNextCh === "d" ? 1 : 0);
                  var rcDyC = (rcNextCh === "s") ? -1 : (rcNextCh === "w" ? 1 : 0);
                  if (sendRachelChantDir(L, a, rcDxC, rcDyC)) {
                    L._rcChantLastChar = rcNextCh;
                    L._rcChantSent = String(L._rcChantSent || "") + rcNextCh;
                    L._rcChantLastKeyMs = rcNowMs;
                    L._rcChantLastMs = rcNowMs;
                    logOptOnce(L, "rcChantStep:" + rcCurStr.length + ":" + rcNextCh, "rc chant key=" + rcNextCh + " cur=" + rcCurStr + " -> " + rcPick.name + " pace=" + rcPace + "ms");
                  }
                }
              }
            }
          }
        }
      } else if ((act === "skillU0" || act === "skillU1" || act === "skillU1loopUp" || act === "skillU1loopAir" || act === "skillU1loop")
        && hasPot(a, m, 6436) && el < 3.5) {
        desiredHold = { cmd: "Skill", dx: 0, dy: 0, realHold: true };
        logOptOnce(L, "rcHold:" + act, "rc hold Skill act=" + act);
      } else if (act === "attack3Hold" || act === "attack3loop") {
        if (hasPot(a, m, 6402)) {
          L.maxMs = Math.max(L.maxMs || 0, 12000);
          L.maxFrames = Math.max(L.maxFrames || 0, 1400);
          if (act === "attack3loop" && L._rcA3Key !== st.key) {
            L._rcA3Key = st.key;
            L._rcA3Loops = (L._rcA3Loops | 0) + 1;
          }
          var rcA3Stk = actorBuffStack(a, "64021");
          if (act === "attack3Hold" || (rcA3Stk < 16 && (L._rcA3Loops | 0) < 16)) {
            var rcA3Dx = faceLockedTarget(a);
            desiredHold = { cmd: "Attack", dx: rcA3Dx, dy: 0, realHold: true, lpKeep: false };
            logOptOnce(L, "rcA3Hold:" + act, "rc hold Attack act=" + act + " stk=" + rcA3Stk + " n=" + (L._rcA3Loops | 0));
          } else {
            logOptOnce(L, "rcA3Full", "rc attack3loop full stk=" + rcA3Stk + " n=" + (L._rcA3Loops | 0));
          }
        }
      } else if (act === "attack3end") {
        if (hasPot(a, m, 6403) && el < 0.30) {
          var rcA32Dx = faceLockedTarget(a);
          var rcA32Ok = (el >= 0.25) ? (tryChangeSkill(a, "attack32", 8, 13) || tryChangeSkill(a, "attack32", 8, 2)) : false;
          if (!rcA32Ok) {
            desiredHold = { cmd: "Attack", dx: rcA32Dx, dy: 0, realHold: true, lpKeep: true };
          }
          logOptOnce(L, "rcA32", "rc attack3end -> attack32 ok=" + (rcA32Ok ? 1 : 0) + " el=" + el.toFixed(2));
        }
      } else if (act === "AtkDown" || act === "AtkDownLoop") {
        if (!L._rcAtkDownStartMs) L._rcAtkDownStartMs = nowMs();
        var rcAdParry = actorBuffStack(a, "64011_atk") > 0;
        var rcAdMs = nowMs() - L._rcAtkDownStartMs;
        if (hasPot(a, m, 6402) && !rcAdParry && rcAdMs < 1000) {
          var rcAdDx = faceLockedTarget(a);
          desiredHold = { cmd: "Attack", dx: rcAdDx, dy: 0, realHold: true, lpKeep: (act === "AtkDown") };
          logOptOnce(L, "rcAdHold:" + act, "rc parry hold act=" + act + " dx=" + rcAdDx);
        } else {
          logOptOnce(L, "rcAdEnd", "rc parry release parry=" + (rcAdParry ? 1 : 0) + " ms=" + Math.round(rcAdMs));
        }
      } else if (act === "skill" || act === "skillAir" || act === "skillEX" || act === "skillAirEX"
        || act === "skill_hold" || act === "skillAir_hold" || act === "skillEX_hold") {
        var rcIsSkHold = (act === "skill_hold" || act === "skillAir_hold" || act === "skillEX_hold");
        var rcRods = !rcIsSkHold ? countRachelLightrods(a) : null;
        var rcHas6436 = hasPot(a, m, 6436);
        var rcHas6408 = hasPot(a, m, 6408);
        var rcRodLive = rcRods ? (rcHas6408 ? rcRods.total : rcRods.idle) : 0;
        if (rcIsSkHold) {
          L._rcSkCharging = true;
          L._rcRodTapActive = false;
        } else if (!L._rcSkCharging && !L._rcRodTapActive) {
          if (L._preSkillHeld && el <= 0.16 && rcHas6436) {
            L._rcSkCharging = true;
          } else if (rcRodLive > 0) {
            L._rcRodTapActive = true;
          }
        }
        if (L._rcSkCharging && rcHas6436) {
          if (!rcIsSkHold) {
            if (el <= 0.16) {
              var rcS0Dx = faceLockedTarget(a);
              desiredHold = { cmd: "Skill", dx: rcS0Dx, dy: 0, realHold: true, lpKeep: true };
              logOptOnce(L, "rcSkChg:" + act, "rc skill charge enter act=" + act + " dx=" + rcS0Dx);
            }
          } else {
            if (!L._rcSkHoldStartMs) L._rcSkHoldStartMs = nowMs();
            if (L._rcSkHoldKey !== st.key) {
              L._rcSkHoldKey = st.key;
              L._rcSkHoldLoops = (L._rcSkHoldLoops | 0) + 1;
            }
            var rcSkStk = actorBuffStack(a, "skill_times");
            var rcSkMs = nowMs() - L._rcSkHoldStartMs;
            if (rcSkStk < 4 && (L._rcSkHoldLoops | 0) < 4 && rcSkMs < 1150) {
              var rcShDx = faceLockedTarget(a);
              desiredHold = { cmd: "Skill", dx: rcShDx, dy: 0, realHold: true, lpKeep: false };
              logOptOnce(L, "rcSkHold:" + act, "rc skill hold act=" + act + " stk=" + rcSkStk + " n=" + (L._rcSkHoldLoops | 0));
            } else {
              logOptOnce(L, "rcSkFull", "rc skill hold full act=" + act + " stk=" + rcSkStk + " n=" + (L._rcSkHoldLoops | 0));
            }
          }
        } else if (L._rcRodTapActive && !rcIsSkHold) {
          L.maxMs = Math.max(L.maxMs || 0, 12000);
          L.maxFrames = Math.max(L.maxFrames || 0, 1400);
          if (rcRodLive <= 0 || (isFinite(mp) && mp < 25) || (L._rcRodCasts | 0) >= 12) {
            L._rcRodTapActive = false;
            logOptOnce(L, "rcRodDone", "rc lightrod tap done casts=" + (L._rcRodCasts | 0) + " idle=" + rcRods.idle + " busy=" + rcRods.busy + " mp=" + (isFinite(mp) ? Math.round(mp) : "?"));
          } else {
            var rcCastMin = (act === "skill") ? 0.62 : (act === "skillEX" ? 0.66 : (act === "skillAir" ? 0.80 : 0.84));
            if (el >= rcCastMin && L._rcRodLastCastKey !== st.key) {
              if (L._optHeld && L._optHeld.Skill) setOptInputHold(L, a, "Skill", false, 0, 0);
              var rcAirNow = isActorOffGround(a);
              var rcHas6407 = hasPot(a, m, 6407);
              var rcNextAct = rcAirNow ? (rcHas6407 ? "skillAirEX" : "skillAir") : (rcHas6407 ? "skillEX" : "skill");
              if (tryChangeSkill(a, rcNextAct, 2, 13) || tryChangeSkill(a, rcNextAct, 2, 2)) {
                L._rcRodLastCastKey = st.key;
                L._rcRodCasts = (L._rcRodCasts | 0) + 1;
                L._rcRodWaitStartMs = 0;
                logOptOnce(L, "rcRodCast:" + L._rcRodCasts, "rc lightrod tap #" + L._rcRodCasts + " -> " + rcNextAct + " idle=" + rcRods.idle + " busy=" + rcRods.busy);
              } else {
                desiredPulse = { cmd: "Skill", intervalMs: 65, dx: 0, dy: 0 };
              }
            }
          }
        }
      }
    } else if (hid === 101401) { /* Hazama: P6615 hold Skill so vanilla TimeEnd transitions Ultra0 -> Ultra1Loop x4 -> Ultra2 without Interrupt StopEffect */
      if ((act === "Ultra0" || act === "Ultra1Loop") && hasPot(a, m, 6615) && el < 4.5) {
        var hzStacks = actorBuffStack(a, "skill_times2");
        if (act === "Ultra1Loop" && L._hzLoopTrigKey !== st.key) {
          L._hzLoopTrigKey = st.key;
          L._hzLoopCasts = (L._hzLoopCasts || 0) + 1;
        }
        if ((!isFinite(sp) || sp >= -90) && (act === "Ultra0" || (L._hzLoopCasts || 0) <= 4)) {
          desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
          logOptOnce(L, "hzHold:" + act, "hazama hold Skill act=" + act + " stacks=" + hzStacks + " pass=" + (L._hzLoopCasts || 0));
          /* Clear skill-chain MuteRemain if non-zero */
          if ((act === "Ultra0" && el >= 0.45) || (act === "Ultra1Loop" && el >= 0.35)) {
            try {
              var hzSkm = a && a.SkillMgr;
              var hzCh2 = (hzSkm && typeof hzSkm.get_Item === "function") ? hzSkm.get_Item(2) : null;
              if (hzCh2 && hzCh2.MuteRemain !== undefined && fp(hzCh2.MuteRemain) > 0) hzCh2.MuteRemain = f2(0);
            } catch (eHzMute) { }
          }
          /* Only force ChangeToSkill strictly AFTER TimeEnd (0.70s / 0.50s) as a safety net so Interrupt StopEffect never kills chain VFX */
          if (act === "Ultra0" && el >= 0.74 && L._hzFallbackKey !== st.key) {
            if (tryChangeSkill(a, "Ultra1Loop", 2, 2) || tryChangeSkill(a, "Ultra1Loop", 0, 0)) {
              L._hzFallbackKey = st.key;
              logOptOnce(L, "hzU0Fallback", "hazama fallback Ultra0 -> Ultra1Loop");
            }
          } else if (act === "Ultra1Loop" && el >= 0.54 && L._hzFallbackKey !== st.key
            && (L._hzLoopCasts || 0) < 4 && hzStacks <= 3) {
            if (tryChangeSkill(a, "Ultra1Loop", 2, 2) || tryChangeSkill(a, "Ultra1Loop", 2, 0) || tryChangeSkill(a, "Ultra1Loop", 0, 0)) {
              L._hzFallbackKey = st.key;
              logOptOnce(L, "hzLoopFallback:" + (L._hzLoopCasts || 0), "hazama fallback Ultra1Loop pass=" + (L._hzLoopCasts || 0));
            }
          }
        }
      } else if (act === "SP_throwS" && hasPot(a, m, 6627) && hasPot(a, m, 6608) && el >= 0.72 && (!isFinite(mp) || mp >= 40)) {
        var hzTsDx = faceLockedTarget(a);
        desiredPulse = { cmd: "Attack", intervalMs: 70, dx: hzTsDx, dy: 0 };
        logOptOnce(L, "hzSpTsLoopIn", "hz SP_throwS -> SP_throwSloop dx=" + hzTsDx);
      } else if (act === "SP_throwSloop" && hasPot(a, m, 6627)) {
        var hzTslDx = faceLockedTarget(a);
        if (L._hzSpThrowKey !== st.key) {
          L._hzSpThrowKey = st.key;
          L._hzSpThrowLoops = (L._hzSpThrowLoops | 0) + 1;
          logOptOnce(L, "hzTsl:" + L._hzSpThrowLoops, "hz SP_throwSloop n=" + L._hzSpThrowLoops);
        }
        /* Finish naturally via SP_throwSend (do NOT force SP_throwSskill). */
        if ((L._hzSpThrowLoops | 0) < 5 && (!isFinite(mp) || mp >= 40)) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: hzTslDx, dy: 0 };
        }
      } else if (act === "skill3loop" && hasPot(a, m, 6608)) {
        var hzS3Dx = faceLockedTarget(a);
        if (L._hzSkill3Key !== st.key) {
          L._hzSkill3Key = st.key;
          L._hzSkill3Loops = (L._hzSkill3Loops | 0) + 1;
        }
        if ((L._hzSkill3Loops | 0) < 5 && (!isFinite(mp) || mp >= 40)) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: hzS3Dx, dy: 0 };
        } else if (!tryChangeSkill(a, "skill3A4", 2, 13) && !tryChangeSkill(a, "skill3A4", 2, 2)) {
          desiredPulse = { cmd: "Skill", intervalMs: 70, dx: hzS3Dx, dy: 0 };
        }
      } else if (act === "Dpose" || act === "DposeAir" || act === "D66" || act === "D44" || act === "D66Air" || act === "D44Air") {
        var hzIsSlide = (act === "D66" || act === "D44" || act === "D66Air" || act === "D44Air");
        var hzDpAir = /Air$/.test(act);
        if (hzIsSlide) {
          var hzSlideTargetEl = hzDpAir ? 0.50 : 0.45;
          var hzSlideUntil = nowMs() + Math.max(0, Math.round((hzSlideTargetEl - el) * 1000));
          if (!L._hzSlideWaitUntil || hzSlideUntil > L._hzSlideWaitUntil) L._hzSlideWaitUntil = hzSlideUntil;
        }
        var hzSlideReady = hzIsSlide
          ? (el >= (hzDpAir ? 0.50 : 0.45))
          : (!L._hzSlideWaitUntil || nowMs() >= L._hzSlideWaitUntil);
        if (hzSlideReady && (hzIsSlide || el >= 0.10)) {
          L._hzSlideWaitUntil = 0;
          var hzDpDx = faceLockedTarget(a);
          var hzDpRel = relTargetToActor(a);
          var hzDpDy = 0, hzDpAct = hzDpAir ? "DaAir" : "Da";
          if (hzDpRel && hzDpRel.valid) {
            var hzAbsX = Math.abs(hzDpRel.dx);
            if (hzDpAir) {
              /* DaUpAir (+DaUs TrackTarget), DaDownAir (+DaDs TrackTarget), DaAir (+Daas horizontal 10m at y+1). */
              if (hzDpRel.dy > 1.0 || hzAbsX > 10.0) { hzDpDy = 1; hzDpAct = "DaUpAir"; }
              else if (hzDpRel.dy < -0.6 && hzAbsX <= 2.5) { hzDpDy = -1; hzDpAct = "DaDownAir"; }
              else { hzDpDy = 0; hzDpAct = "DaAir"; }
            } else {
              /* Da (+Das/DaEX shockwave x:0.3..10, y:-0.3..4.5), DaUp (+DaUs TrackTarget), DaDown (+DaDs TrackTarget). */
              if (hzDpRel.dy > 1.4 || hzAbsX > 10.0) { hzDpDy = 1; hzDpAct = "DaUp"; }
              else if (hzDpRel.dy < -0.5 && hzAbsX <= 4.0) { hzDpDy = -1; hzDpAct = "DaDown"; }
              else { hzDpDy = 0; hzDpAct = "Da"; }
            }
          }
          if (tryChangeSkill(a, hzDpAct, 1, 13) || tryChangeSkill(a, hzDpAct, 1, 2)) {
            logOptOnce(L, "hzDpose:" + act + ":" + hzDpAct, "hz " + act + " -> " + hzDpAct + " el=" + el.toFixed(2) + " dx=" + hzDpDx + " dy=" + hzDpDy + (hzDpRel && hzDpRel.valid ? (" rel=" + hzDpRel.dx.toFixed(1) + "," + hzDpRel.dy.toFixed(1)) : ""));
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 70, dx: hzDpDx, dy: hzDpDy };
          }
        }
      } else if ((act === "attackD23" || act === "attackD3") && hasPot(a, m, 6625) && !isActorOffGround(a) && el >= 0.25 && el <= 0.95) {
        var hzAd3Rel = relTargetToActor(a);
        if (hasHazamaSpChain(a)) {
          L._hzEnemyPullMode = true;
          if (!L._hzAd3FiredMs) L._hzAd3FiredMs = nowMs();
          desiredHold = { cmd: "Summon", dx: 0, dy: 0, noEdge: true, lpKeep: true };
        } else if (hzAd3Rel && hzAd3Rel.valid && Math.abs(hzAd3Rel.dx) <= 12.0) {
          var hzAd3Dx = faceLockedTarget(a);
          /* ActorJs_hz.aD3_CreateChain() strictly requires buff "hz_ad3hit" applied by bullet aD3/aD3s on hit!
           * Do NOT cancel attackD23/attackD3 into aD3_chain_SP before "hz_ad3hit" exists on the target,
           * and do NOT press raw Summon early (SW[3] would hijack it into plain SP). */
          var hzAd3Hit = hasHzAd3HitOnTarget(a);
          if (!hzAd3Hit) {
            logOptOnce(L, "hzAd3Wait:" + act, "hz " + act + " wait hz_ad3hit el=" + el.toFixed(2) + hzPosTag(a));
          } else {
            if (!L._hzAd3FiredMs) L._hzAd3FiredMs = nowMs();
            L._hzEnemyPullMode = true;
            var hzAd3Via = forceActionVia(a, "aD3_chain_SP", 11);
            if (hzAd3Via) {
              L._hzAd3Pressed = true;
              desiredHold = { cmd: "Summon", dx: 0, dy: 0, noEdge: false, lpKeep: true };
              logOptOnce(L, "hzAd3Sp:" + act, "hz " + act + " -> aD3_chain_SP via=" + hzAd3Via + " ad3Hit=1 after=" + actionNameRaw(a) + " dx=" + hzAd3Dx + " el=" + el.toFixed(2) + hzPosTag(a));
            } else if (L._hzAd3Pressed && (nowMs() - L._hzAd3FiredMs) >= 260) {
              L._hzAd3Pressed = false;
              L._hzAd3FiredMs = nowMs();
            } else {
              desiredHold = { cmd: "Summon", dx: hzAd3Dx, dy: 0, noEdge: !!L._hzAd3Pressed, lpKeep: true };
              L._hzAd3Pressed = true;
              logOptOnce(L, "hzAd3SpFb:" + act, "hz " + act + " -> aD3_chain_SP (hold Summon fallback) ad3Hit=1 dx=" + hzAd3Dx + " el=" + el.toFixed(2) + hzPosTag(a));
            }
          }
        }
      } else if (act === "aD3_chain_SP" && hasPot(a, m, 6625)) {
        L._hzEnemyPullMode = true;
        if (!L._hzAd3FiredMs) L._hzAd3FiredMs = nowMs();
        desiredHold = { cmd: "Summon", dx: 0, dy: 0, noEdge: true, lpKeep: true };
        logOptOnce(L, "hzAd3Hold", "hz aD3_chain_SP hold Summon bul=" + hazamaChainSummary(a).summary + hzPosTag(a));
      } else if (act === "SP_throw" && L._hzEnemyPullMode && !L._hzEnemyPullDone) {
        if (el < 0.28) {
          desiredHold = { cmd: "Summon", dx: 0, dy: 0, noEdge: true, lpKeep: true };
        } else {
          L._hzEnemyPullDone = true;
          logOptOnce(L, "hzAd3Done", "hz SP_throw enemy pull done el=" + el.toFixed(2) + hzPosTag(a));
        }
      } else if ((act === "skillup" || act === "skillupAir") && hasPot(a, m, 6611) && (!isFinite(mp) || mp >= 50) && el < 0.78) {
        var hzSuDx = faceLockedTarget(a);
        desiredHold = { cmd: "Skill", dx: hzSuDx, dy: 1, noEdge: true, lpKeep: true };
        logOptOnce(L, "hzSuHold:" + act, "hz " + act + " long-press Skill dx=" + hzSuDx);
      } else if ((act === "Da" || act === "DaUp" || act === "DaDown" || act === "DaAir" || act === "DaUpAir" || act === "DaDownAir" || act === "AtkHold" || act === "AtkHoldAir" || act === "AtkHoldAirEX") && hasPot(a, m, 6622) && (!isFinite(mp) || mp >= 25)) {
        var hzEnhEnd = (act === "DaDown" || act === "DaDownAir") ? 0.29
          : (act === "Da" || act === "DaAir") ? 0.24
            : (act === "DaUp" || act === "DaUpAir") ? 0.19 : 0.14;
        if (el < hzEnhEnd) {
          var hzEnhDx = faceLockedTarget(a);
          desiredPulse = { cmd: "Skill", intervalMs: 65, dx: hzEnhDx, dy: 0, onceKey: "hzEnh:" + st.key };
          logOptOnce(L, "hzEnh:" + act, "hz enhance " + act + " el=" + el.toFixed(2));
        }
      } else if (act === "attackU3" && L._preAtkHeld && el >= 0.16 && el <= 0.28) {
        var hzU3Dx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: hzU3Dx, dy: 0, noEdge: true };
        if (hasPot(a, m, 6622) && (L._preSkillHeld || actorBuffStack(a, "skill_times1") > 0)) {
          desiredHold2 = { cmd: "Skill", dx: hzU3Dx, dy: 0, noEdge: true };
        }
        logOptOnce(L, "hzU3In", "hz attackU3 hold -> attackU3loop dx=" + hzU3Dx + " enh=" + (desiredHold2 ? 1 : 0));
      } else if (act === "attackU3" && hasPot(a, m, 6625) && !isActorOffGround(a) && el >= 0.48 && el <= 0.62) {
        var hzU3dDx = faceLockedTarget(a);
        var hzU3Via = forceActionVia(a, "aU3_D3", 1);
        if (hzU3Via) {
          logOptOnce(L, "hzU3D3", "hz attackU3 -> aU3_D3 via=" + hzU3Via + " el=" + el.toFixed(2) + " dx=" + hzU3dDx);
        } else {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: hzU3dDx, dy: 0, onceKey: "hzU3D3p" };
        }
      } else if (act === "attackU3loop") {
        var hzU3LDx = faceLockedTarget(a);
        if (!L._hzAtkU3StartMs) L._hzAtkU3StartMs = nowMs();
        if (L._hzAtkU3Key !== st.key) {
          L._hzAtkU3Key = st.key;
          L._hzAtkU3Loops = (L._hzAtkU3Loops | 0) + 1;
        }
        if ((L._hzAtkU3Loops | 0) < 6 && (nowMs() - L._hzAtkU3StartMs) < 1300) {
          desiredHold = { cmd: "Attack", dx: hzU3LDx, dy: 0, noEdge: true };
          if (hasPot(a, m, 6622) && (L._preSkillHeld || actorBuffStack(a, "skill_times1") > 0)) {
            desiredHold2 = { cmd: "Skill", dx: hzU3LDx, dy: 0, noEdge: true };
          }
        }
      } else if (act === "attackU3end" && el < 0.35 && hasPot(a, m, 6622) && (L._preSkillHeld || actorBuffStack(a, "skill_times1") > 0)) {
        desiredHold = { cmd: "Skill", dx: faceLockedTarget(a), dy: 0, noEdge: true };
      }
    } else if (hid === 101801) { /* Platinum: chant auto-predict, moon bombs, Ultra2/3, skillDown track+anti-stun, grab bell, rush2, weapon holds, bubble, pogo, atkD3->Up */
      var ptCurDir = (a.Dir >= 0) ? 1 : -1;
      var ptFaceNow = function () { return faceLockedTarget(a) || ptCurDir; };
      var ptHasWpn = !!getPtWeaponForm(a);
      var ptRel = relTargetToActor(a);
      var ptNow = nowMs();
      var ptSteerDir = null;
      if (act === "summon" || act === "summonLoop") {
        var ptHasChantAny = hasPot(a, m, 5226) || hasPot(a, m, 5225) || hasPot(a, m, 5224);
        if (act === "summon") {
          if (ptHasChantAny && L._preSummonHeld) {
            L.maxMs = Math.max(L.maxMs || 0, 5000);
            L.maxFrames = Math.max(L.maxFrames || 0, 600);
            desiredHold = { cmd: "Summon", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
            logOptOnce(L, "ptChantEnter", "pt summon hold -> summonLoop");
          }
        } else if (ptHasChantAny && !L._ptChantDone) {
          var ptIm = a && a.InstructionMatch;
          var ptMatchedId = -1;
          try { if (ptIm && ptIm.m_activeMatchedId !== undefined) ptMatchedId = num(ptIm.m_activeMatchedId); } catch (ePtMid) { }
          var ptImStr = "";
          try {
            if (ptIm && ptIm.m_inputInstructions !== undefined && ptIm.m_inputInstructions !== null) ptImStr = String(ptIm.m_inputInstructions);
          } catch (ePtImS) { ptImStr = ""; }
          var ptCurStr = ptImStr || String(L._ptChantSent || "");
          var ptSrc = ptImStr ? "im" : (L._ptChantInitSeq ? "live" : "sent");
          var ptReading = true;
          try { if (ptIm && ptIm.m_instructionReading !== undefined) ptReading = !!ptIm.m_instructionReading; } catch (ePtRd) { }
          var ptPick = pickPlatinumChant(a, m, ptCurStr);
          if (ptMatchedId > 0 || (ptPick && ptPick.done)) {
            L._ptChantDone = true;
            if (L._rcChantDirActive) sendRachelChantDir(L, a, 0, 0);
            logOptOnce(L, "ptChantDone", "pt chant done id=" + (ptMatchedId > 0 ? ptMatchedId : (ptPick ? ptPick.id : 0)) + " cur=" + ptCurStr + " src=" + ptSrc + " pace=" + (L._ptChantPaceMs | 0) + "ms");
          } else if (ptPick) {
            L.maxMs = Math.max(L.maxMs || 0, 8000);
            L.maxFrames = Math.max(L.maxFrames || 0, 1000);
            desiredHold = { cmd: "Summon", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
            if (ptReading || el >= 0.06) {
              var ptPace = L._ptChantPaceMs || RC_CHANT_DEFAULT_PACE_MS;
              var ptNeutralGap = Math.max(32, Math.min(80, Math.round(ptPace * 0.35)));
              var ptNextCh = ptPick.seq.charAt(ptPick.matchLen);
              if (!L._ptChantPrimed) {
                sendRachelChantDir(L, a, 0, 0);
                L._ptChantPrimed = true;
                L._ptChantLastChar = "";
                L._ptChantNeutralAtMs = ptNow;
                L._ptChantLastMs = ptNow;
                logOptOnce(L, "ptChantPick:" + ptPick.name, "pt chant pick=" + ptPick.name + " seq=" + ptPick.seq + " cur=" + ptCurStr + " src=" + ptSrc + " pace=" + ptPace + "ms");
              } else if (L._rcChantDirActive && L._ptChantLastChar === ptNextCh) {
                if ((ptNow - (L._ptChantLastKeyMs || 0)) >= ptNeutralGap) {
                  sendRachelChantDir(L, a, 0, 0);
                  L._ptChantLastChar = "";
                  L._ptChantNeutralAtMs = ptNow;
                  L._ptChantLastMs = ptNow;
                }
              } else {
                var ptKeyWait = !L._ptChantLastKeyMs || (ptNow - L._ptChantLastKeyMs) >= ptPace;
                var ptNeutWait = !L._ptChantNeutralAtMs || (ptNow - L._ptChantNeutralAtMs) >= 32;
                if (ptKeyWait && ptNeutWait) {
                  var ptDxC = (ptNextCh === "a") ? -1 : (ptNextCh === "d" ? 1 : 0);
                  var ptDyC = (ptNextCh === "s") ? -1 : (ptNextCh === "w" ? 1 : 0);
                  if (sendRachelChantDir(L, a, ptDxC, ptDyC)) {
                    L._ptChantLastChar = ptNextCh;
                    L._ptChantSent = String(L._ptChantSent || "") + ptNextCh;
                    L._ptChantLastKeyMs = ptNow;
                    L._ptChantLastMs = ptNow;
                    logOptOnce(L, "ptChantStep:" + ptCurStr.length + ":" + ptNextCh, "pt chant key=" + ptNextCh + " cur=" + ptCurStr + " -> " + ptPick.name + " pace=" + ptPace + "ms");
                  }
                }
              }
            }
          }
        }
      } else if (act === "moonloop" || act === "moonloopEX") {
        if (L._ptMoonBombsActive && hasPot(a, m, 5214)) {
          if (!L._ptMoonStartMs) L._ptMoonStartMs = ptNow;
          if (ptRel && ptRel.valid && (ptNow - L._ptMoonStartMs) < 1600) {
            var ptMnDx = (Math.abs(ptRel.dx) > 1.2) ? (ptRel.dx >= 0 ? 1 : -1) : 0;
            var ptMnDy = (ptRel.dy > -0.8) ? 1 : ((ptRel.dy < -2.6) ? -1 : 0);
            ptSteerDir = { dx: ptMnDx, dy: ptMnDy };
            desiredPulse = { cmd: "Attack", intervalMs: 260, dx: ptMnDx, dy: ptMnDy };
            logOptOnce(L, "ptMoonBomb:" + act, "pt " + act + " track+bomb dx=" + ptMnDx + " dy=" + ptMnDy);
          } else {
            L._ptMoonBombsActive = false;
          }
        }
      } else if ((act === "Ultra3loop" || act === "Ultra3ok") && hasPot(a, m, 5226) && (!isFinite(sp) || sp > -99) && actorBuffStack(a, "pt_BigSuccess_Ultra3") > 0) {
        desiredHold = { cmd: "Attack", dx: 0, dy: 0, realHold: true, lpKeep: true };
      } else if (/^Ultra2turn/.test(act)) {
        L._ptU2TurnDir = 0;
        L._ptU2TurnUntilMs = 0;
        L._ptU2StuckMs = 0;
      } else if ((act === "Ultra2loop" || act === "Ultra2loopEX" || act === "Ultra2loopEXEX") && actorBuffStack(a, "pt_Fail_Ultra2") === 0) {
        if (L._ptU2TurnUntilMs && ptNow < L._ptU2TurnUntilMs && L._ptU2TurnDir) {
          ptSteerDir = { dx: L._ptU2TurnDir, dy: 0 };
        } else {
          var ptPosNow = actorWorldPos(a);
          if (ptPosNow && isFinite(L._ptU2LastX) && Math.abs(ptPosNow.x - L._ptU2LastX) < 0.03) {
            var ptDt = L._ptU2LastMs ? Math.max(0, Math.min(200, ptNow - L._ptU2LastMs)) : 0;
            L._ptU2StuckMs = (L._ptU2StuckMs || 0) + ptDt;
          } else {
            L._ptU2StuckMs = 0;
            L._ptU2LastX = ptPosNow ? ptPosNow.x : NaN;
          }
          L._ptU2LastMs = ptNow;
          var ptWallHit = isWallAhead(a, ptCurDir, 0.85);
          var ptStuckWall = (L._ptU2StuckMs || 0) >= 160;
          var ptTgtBehind = !!(ptRel && ptRel.valid && (ptRel.dx * ptCurDir) < -1.0);
          var ptTurnCdOk = !L._ptU2LastTurnAtMs || (ptNow - L._ptU2LastTurnAtMs) >= 450;
          if ((ptWallHit || ptStuckWall || ptTgtBehind) && ptTurnCdOk) {
            var ptU2Dx = (ptWallHit || ptStuckWall) ? -ptCurDir : (ptRel.dx >= 0 ? 1 : -1);
            L._ptU2TurnDir = ptU2Dx;
            L._ptU2TurnUntilMs = ptNow + 400;
            L._ptU2LastTurnAtMs = ptNow;
            L._ptU2StuckMs = 0;
            ptSteerDir = { dx: ptU2Dx, dy: 0 };
            logOptOnce(L, "ptU2Turn:" + st.key + ":" + (ptWallHit ? "w" : (ptStuckWall ? "s" : "b")), "pt " + act + " turn dir=" + ptU2Dx + " wall=" + (ptWallHit ? 1 : 0) + " stuck=" + (ptStuckWall ? 1 : 0));
          } else if (ptRel && ptRel.valid && Math.abs(ptRel.dy) > 0.6) {
            ptSteerDir = { dx: 0, dy: ptRel.dy >= 0 ? 1 : -1 };
          }
        }
      } else if (act === "skillDown") {
        if (el >= 0.35 && ptRel && ptRel.valid) {
          var ptSd0Dx = (Math.abs(ptRel.dx) > 0.6) ? (ptRel.dx >= 0 ? 1 : -1) : 0;
          ptSteerDir = { dx: ptSd0Dx, dy: 0 };
        }
      } else if (act === "skillDown_loop" || act === "skillDown_loop2") {
        ptFaceNow();
        if (ptRel && ptRel.valid) {
          var ptSdDx = (Math.abs(ptRel.dx) > 0.6) ? (ptRel.dx >= 0 ? 1 : -1) : 0;
          var ptSdDy = (hasPot(a, m, 5212) && hasPot(a, m, 5213) && Math.abs(ptRel.dy) > 0.6) ? (ptRel.dy >= 0 ? 1 : -1) : 0;
          ptSteerDir = { dx: ptSdDx, dy: ptSdDy };
        }
        var ptSdBig = actorBuffStack(a, "pt_BigSuccess_SkillDown") > 0;
        var ptSdStk = actorBuffStack(a, "pt_skill_times");
        /* Cap normal loops at stack < 4 with once-per-key pulse so 0.5s sticky Attack in 0.3s loop2 can never push stack to 6 (self-stun). */
        var ptSdCap = ptSdBig ? 8 : 4;
        var ptSdMin = (act === "skillDown_loop") ? 0.52 : 0.20;
        if (hasPot(a, m, 5210) && ptSdStk < ptSdCap && el >= ptSdMin && L._ptSdPulseKey !== st.key) {
          L._ptSdPulseKey = st.key;
          desiredPulse = { cmd: "Attack", intervalMs: 90, dx: ptSteerDir ? ptSteerDir.dx : ptFaceNow(), dy: ptSteerDir ? ptSteerDir.dy : 0 };
          logOptOnce(L, "ptSd:" + act + ":" + ptSdStk, "pt " + act + " extend (5210) stk=" + ptSdStk + " big=" + (ptSdBig ? 1 : 0) + " el=" + el.toFixed(2));
        }
      } else if (act === "rushSGrab" || act === "rushSEGrab" || act === "rushSGrabAir" || act === "rushSEGrabAir") {
        if (hasPot(a, m, 5221) && hasPot(a, m, 5203) && hasPot(a, m, 5209)) {
          desiredHold = { cmd: "Skill", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
          logOptOnce(L, "ptGrabBell:" + act, "pt " + act + " hold Skill bell (181211)");
        }
      } else if (act === "dashDown" || act === "dashDownAir" || act === "dashDLoop") {
        if (!L._ptDashDownStartMs) L._ptDashDownStartMs = ptNow;
        var ptDdOvershot = !!(ptRel && ptRel.valid && (ptRel.dx * ptCurDir) < -2.0);
        if (!ptDdOvershot && (ptNow - L._ptDashDownStartMs) < 1800) {
          desiredHold = { cmd: "Dash", dx: ptCurDir, dy: -1, realHold: true, lpKeep: true };
          logOptOnce(L, "ptDashDown:" + act, "pt " + act + " extend hold Dash until hit");
        }
      } else if (act === "rush") {
        if (actorBuffStack(a, "pt_Fail_Rush") === 0 && !L._ptRushPulseDone && el >= 0.45 && el <= 0.78) {
          desiredPulse = { cmd: "Attack", intervalMs: 80, dx: ptHasWpn ? ptFaceNow() : 0, dy: 0, onceFlag: "_ptRushPulseDone" };
          logOptOnce(L, "ptRush2", "pt rush -> rush2 wpn=" + (ptHasWpn ? 1 : 0) + " el=" + el.toFixed(2));
        }
      } else if ((act === "AtkHold0" || act === "AtkHold" || act === "AtkHoldLoop") && L._preAtkHeld && !ptHasWpn) {
        if (!L._ptAtkHoldStartMs) L._ptAtkHoldStartMs = ptNow;
        if ((ptNow - L._ptAtkHoldStartMs) < 900 && actorBuffStack(a, "skill_times1") < 10) {
          desiredHold = { cmd: "Attack", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
          logOptOnce(L, "ptAtkHold:" + act, "pt " + act + " charge hold");
        }
      } else if (/^attack(?:Air)?A[12](?:EX)?(?:loop)?$/.test(act)) {
        if (L._preAtkHeld && (!isFinite(mp) || mp > 25)) {
          if (isNaN(L._ptMpStart) && isFinite(mp)) L._ptMpStart = mp;
          if (/loop$/.test(act) && L._ptAtkLoopKey !== st.key) {
            L._ptAtkLoopKey = st.key;
            L._ptAtkLoopCount = (L._ptAtkLoopCount | 0) + 1;
          }
          var ptASpent = (isFinite(mp) && !isNaN(L._ptMpStart)) ? (L._ptMpStart - mp) : 0;
          if (ptASpent < 50 && (L._ptAtkLoopCount | 0) <= 3 && (!/loop$/.test(act) || (L._ptAtkLoopCount | 0) < 3)) {
            desiredHold = { cmd: "Attack", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
            logOptOnce(L, "ptALoop:" + act + ":" + (L._ptAtkLoopCount | 0), "pt " + act + " hold n=" + (L._ptAtkLoopCount | 0) + " mpSpent=" + ptASpent.toFixed(1));
          }
        }
      } else if (/^(?:attack(?:Air)?B2|atkHC)(?:EX)?$/.test(act)) {
        if (L._preAtkHeld && hasPot(a, m, 5203) && hasPot(a, m, 5201) && (!isFinite(mp) || mp > 25)) {
          if (isNaN(L._ptMpStart) && isFinite(mp)) L._ptMpStart = mp;
          if (L._ptAtkLoopKey !== st.key) {
            L._ptAtkLoopKey = st.key;
            L._ptAtkLoopCount = (L._ptAtkLoopCount | 0) + 1;
          }
          var ptBCSpent = (isFinite(mp) && !isNaN(L._ptMpStart)) ? (L._ptMpStart - mp) : 0;
          if (ptBCSpent < 50 && (L._ptAtkLoopCount | 0) < 3) {
            desiredHold = { cmd: "Attack", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
            logOptOnce(L, "ptBCLoop:" + act + ":" + (L._ptAtkLoopCount | 0), "pt " + act + " hold n=" + (L._ptAtkLoopCount | 0) + " mpSpent=" + ptBCSpent.toFixed(1));
          }
        }
      } else if (act === "skillHoldA" || act === "skillHoldAEX" || act === "skillHoldAloop" || act === "skillHoldAEXloop") {
        var ptIsSkLoop = /loop$/.test(act);
        if (L._preSkillHeld || ptIsSkLoop) {
          if (!L._ptSkHoldStartMs) L._ptSkHoldStartMs = ptNow;
          if (ptIsSkLoop && L._ptSkHoldKey !== st.key) {
            L._ptSkHoldKey = st.key;
            L._ptSkHoldLoops = (L._ptSkHoldLoops | 0) + 1;
          }
          if ((L._ptSkHoldLoops | 0) < 2 && (ptNow - L._ptSkHoldStartMs) < 850) {
            desiredHold = { cmd: "Skill", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
            logOptOnce(L, "ptSkHoldA:" + act + ":" + (L._ptSkHoldLoops | 0), "pt " + act + " hold n=" + (L._ptSkHoldLoops | 0));
          }
        }
      } else if (act === "skillUp" || act === "skillUp_loop") {
        if (L._preSkillHeld && (!isFinite(mp) || mp > 25)) {
          if (!L._ptBubbleStartMs) { L._ptBubbleStartMs = ptNow; L._ptBubbleMpStart = mp; }
          var ptBubSpent = (isFinite(mp) && !isNaN(L._ptBubbleMpStart)) ? (L._ptBubbleMpStart - mp) : 0;
          if (ptBubSpent < 50 && (ptNow - L._ptBubbleStartMs) < 1300) {
            desiredHold = { cmd: "Skill", dx: ptFaceNow(), dy: 0, realHold: true, lpKeep: true };
            logOptOnce(L, "ptBubble:" + act, "pt " + act + " hold mpSpent=" + ptBubSpent.toFixed(1));
          }
        }
      } else if (act === "rushUp" || act === "rushDown") {
        if (ptRel && ptRel.valid && Math.abs(ptRel.dx) <= 6.5 && el >= 0.22 && el <= 0.42) {
          var ptPogoDx = (Math.abs(ptRel.dx) <= 1.8) ? 0 : (ptRel.dx >= 0 ? 1 : -1);
          desiredPulse = { cmd: "Attack", intervalMs: 90, dx: ptPogoDx, dy: 0 };
          logOptOnce(L, "ptPogoStart:" + act, "pt " + act + " stomp dx=" + ptPogoDx + " rel=" + ptRel.dx.toFixed(2));
        }
      } else if (/^rushDUp[NFB](?:2|drop)$/.test(act)) {
        var ptIsPogoDrop = /drop$/.test(act);
        var ptPogoOk = ptIsPogoDrop ? (actorBuffStack(a, "pt_Success_Rush") > 0 && el >= 0.15) : (actorBuffStack(a, "pt_Fail_Rush") === 0 && el >= 0.05);
        if (ptPogoOk && ptRel && ptRel.valid && Math.abs(ptRel.dx) <= 5.0) {
          if (L._ptPogoKey !== st.key) {
            L._ptPogoKey = st.key;
            L._ptPogoCount = (L._ptPogoCount | 0) + 1;
          }
          if ((L._ptPogoCount | 0) <= 3) {
            var ptPogoDx2 = (Math.abs(ptRel.dx) <= 1.8) ? 0 : (ptRel.dx >= 0 ? 1 : -1);
            desiredPulse = { cmd: "Attack", intervalMs: 90, dx: ptPogoDx2, dy: 0 };
            logOptOnce(L, "ptPogo:" + act + ":" + (L._ptPogoCount | 0), "pt " + act + " bounce n=" + (L._ptPogoCount | 0) + " dx=" + ptPogoDx2);
          }
        }
      } else if (act === "atkD3") {
        if (ptRel && ptRel.valid && ptRel.dy >= 1.5 && el >= 0.35 && el <= 0.56) {
          desiredPulse = { cmd: "Attack", intervalMs: 90, dx: ptFaceNow(), dy: 1 };
          logOptOnce(L, "ptAtkD3Up", "pt atkD3 -> atkUp dy=" + ptRel.dy.toFixed(2));
        }
      }
    } else if (hid === 103801) { /* Cells (Prisoner): *hold/*loop continuation, shield bash, no active TP, no syringe AP burn, Crow's Wings track */
      var clCurDir = (a.Dir >= 0) ? 1 : -1;
      var clFaceNow = function () { return faceLockedTarget(a) || clCurDir; };
      var clRel = relTargetToActor(a);
      var clNow = nowMs();
      var clSteerDir = null;
      if (L._clHoverActive && actorBuffStack(a, "cells_hover") > 0) {
        if (!L._clHoverStartMs) L._clHoverStartMs = clNow;
        if ((clNow - L._clHoverStartMs) < 2200 && clRel && clRel.valid) {
          var clHvDx = (Math.abs(clRel.dx) > 0.8) ? (clRel.dx >= 0 ? 1 : -1) : 0;
          var clHvDy = (clRel.dy > -1.8) ? 1 : ((clRel.dy < -3.2) ? -1 : 0);
          clSteerDir = { dx: clHvDx, dy: clHvDy };
          logOptOnce(L, "clHoverTrack", "cells hover track dx=" + clHvDx + " dy=" + clHvDy);
        } else {
          L._clHoverActive = false;
        }
      } else if (L._clHoverActive) {
        L._clHoverActive = false;
      }
      if (act === "attack_GB_52u" || act === "skill_UB") {
        /* Never proactively trigger War Javelin teleport or Lightspeed recall during linger. */
        logOptOnce(L, "clNoTp:" + act, "cells " + act + " skip proactive teleport/recall");
      } else if (act === "attack_GN_1_loop") {
        var clSbInRange = !!(clRel && clRel.valid && Math.abs(clRel.dx) <= 6.5 && Math.abs(clRel.dy) <= 2.4);
        if (clSbInRange && !L._clShieldBashDone && hasPot(a, m, 6802) && hasPot(a, m, 6817)) {
          var clSbDx = clFaceNow();
          var clSbVia = forceActionVia(a, "attack_GN_1EX", 1);
          if (clSbVia) {
            L._clShieldBashDone = true;
            logOptOnce(L, "clShieldBash", "cells attack_GN_1_loop -> attack_GN_1EX via=" + clSbVia + " dx=" + clSbDx + " dist=" + clRel.dx.toFixed(2));
          } else {
            desiredPulse = { cmd: "Dash", intervalMs: 90, dx: clSbDx, dy: 0, onceFlag: "_clShieldBashDone" };
            logOptOnce(L, "clShieldBashP", "cells attack_GN_1_loop pulse Dash -> shield bash dx=" + clSbDx + " dist=" + clRel.dx.toFixed(2));
          }
        }
      } else if (act === "skill_B_loop" || act === "skill_B_start") {
        /* Do NOT spend AP extending Collector's Syringe; only steer horizontally toward target. */
        if (clRel && clRel.valid && Math.abs(clRel.dx) > 0.8) {
          clSteerDir = { dx: clRel.dx >= 0 ? 1 : -1, dy: 0 };
        }
      } else if (CELLS_HOLD_ACT_RE.test(act)) {
        var clIsSkHold = /^skill_/.test(act);
        var clHoldCmd = clIsSkHold ? "Skill" : "Attack";
        var clAutoHold = CELLS_AUTO_EXTEND_RE.test(act);
        var clPreHeld = clIsSkHold ? !!L._preSkillHeld : (!!L._preAtkHeld || clAutoHold);
        if (clPreHeld) {
          var clHMap = L._clHoldStartByAct || (L._clHoldStartByAct = {});
          if (!clHMap[act]) clHMap[act] = clNow;
          var clHoldDx = clFaceNow();
          var clHoldCapMs = clAutoHold ? 1600 : 1350;
          L._clHoldReleaseDir = clHoldDx;
          if ((clNow - clHMap[act]) < clHoldCapMs) {
            clSteerDir = { dx: clHoldDx, dy: 0 };
            desiredHold = { cmd: clHoldCmd, dx: clHoldDx, dy: 0, realHold: true, lpKeep: true };
            logOptOnce(L, "clHold:" + act, "cells hold " + clHoldCmd + " act=" + act + " dx=" + clHoldDx + " cap=" + clHoldCapMs);
          } else {
            /* Keep target direction on the exact release frame so *hold -> *end never fires backward. */
            L._clHoldReleaseUntilMs = clNow + 250;
            clSteerDir = { dx: clHoldDx, dy: 0 };
            logOptOnce(L, "clHoldRel:" + act, "cells release " + clHoldCmd + " act=" + act + " dx=" + clHoldDx);
          }
        }
      } else if (/^attack_.*end$/i.test(act)) {
        if (el < 0.14 || (L._clHoldReleaseUntilMs && clNow < L._clHoldReleaseUntilMs)) {
          var clEndDx = clFaceNow() || L._clHoldReleaseDir || clCurDir;
          clSteerDir = { dx: clEndDx, dy: 0 };
        }
      } else if (CELLS_OFF_LOOP_RE.test(act)) {
        var clAutoLoop = CELLS_AUTO_EXTEND_RE.test(act);
        if (L._preAtkHeld || clAutoLoop) {
          var clLMap = L._clHoldStartByAct || (L._clHoldStartByAct = {});
          var clLKey = /^attack_PB_6d_/.test(act) ? "PB_6d" : (/^attack_PB_EX/.test(act) ? "PB_EX" : act);
          if (!clLMap[clLKey]) clLMap[clLKey] = clNow;
          var clLoopDx = clFaceNow();
          var clLoopDy = /^attack_PB_6d_|^attack_RB_4dloop$/.test(act) ? -1 : (act === "attack_RB_12uloop" ? 1 : 0);
          var clLoopCapMs = clAutoLoop ? 2000 : 1200;
          L._clHoldReleaseDir = clLoopDx;
          if ((clNow - clLMap[clLKey]) < clLoopCapMs) {
            clSteerDir = { dx: clLoopDx, dy: clLoopDy };
            desiredHold = { cmd: "Attack", dx: clLoopDx, dy: clLoopDy, realHold: true, lpKeep: true };
            logOptOnce(L, "clLoop:" + act, "cells loop hold Attack act=" + act + " dx=" + clLoopDx + " dy=" + clLoopDy + " cap=" + clLoopCapMs);
          } else {
            L._clHoldReleaseUntilMs = clNow + 250;
            clSteerDir = { dx: clLoopDx, dy: clLoopDy };
            logOptOnce(L, "clLoopRel:" + act, "cells loop release Attack act=" + act + " dx=" + clLoopDx + " dy=" + clLoopDy);
          }
        }
      } else if (L._clTapActive && isCellsTapRepeatAct(act)) {
        if (L._clTapKey !== st.key) {
          L._clTapKey = st.key;
          L._clTapCount = (L._clTapCount | 0) + 1;
        }
        if ((L._clTapCount | 0) <= 3 && (!clRel || clRel.valid)) {
          var clTapDx = clFaceNow();
          var clTapDy = inferCellsTapDirY(act, L._clTapDirY);
          clSteerDir = { dx: clTapDx, dy: clTapDy };
          desiredPulse = { cmd: "Attack", intervalMs: 180, dx: clTapDx, dy: clTapDy };
          logOptOnce(L, "clTap:" + act + ":" + (L._clTapCount | 0), "cells tap repeat act=" + act + " n=" + (L._clTapCount | 0) + " dx=" + clTapDx + " dy=" + clTapDy);
        } else {
          L._clTapActive = false;
        }
      } else if (L._clTapActive) {
        L._clTapActive = false;
      }
    } else if (hid === 102201) { /* Bullet: Ultra pulse, attack4 charge/pull, roll hold, dashSkill, skill_ng_dend, dashSP0/hit, fall->fallex */
      if ((act === "Ultra_ok2" || act === "Ultra_ok2loop") && hasPot(a, m, 6722) && el >= 0.15) {
        desiredPulse = { cmd: "Attack", intervalMs: 120, dx: 0, dy: 0 };
      } else if (act === "skillAir_ok") {
        /* skillAir_ok mutes group 2 for 0.66s starting at 0.10s (until 0.76s, past dur=0.667s); clear mute & switch directly at >=0.60s. */
        if (hasPot(a, m, 6706) && !L._blS2UpTried && el >= 0.60 && (!isFinite(mp) || mp >= -75)) {
          var blAirDx = faceLockedTarget(a);
          try {
            var blSkm = a && a.SkillMgr;
            if (blSkm) {
              if (typeof blSkm.SetMute === "function") blSkm.SetMute(2, f2(0));
              var blCh2 = (typeof blSkm.get_Item === "function") ? blSkm.get_Item(2) : null;
              if (blCh2 && typeof blCh2.ClearMute === "function") blCh2.ClearMute();
            }
          } catch (eBlMu) { }
          if (tryChangeSkill(a, "skill2Up", 2, 13) || tryChangeSkill(a, "skill2Up", 2, 2)) {
            L._blS2UpTried = true;
            logOptOnce(L, "blAirS2", "bl skillAir_ok -> skill2Up el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 70, dx: blAirDx, dy: 0 };
            logOptOnce(L, "blAirS2Pulse", "bl skillAir_ok pulse Skill el=" + el.toFixed(2));
          }
        }
      } else if (act === "skill2Up" || act === "skill2Down") {
        /* 6722 follow-up: fires in BOTH states (bl_fire -> skill3*, non-fire -> opposite skill2* once; SW[1] NOT IsFromAction prevents loop). */
        if (hasPot(a, m, 6722) && !L._blS2ChainDone && el >= 0.94 && el <= 1.05) {
          desiredPulse = { cmd: "Skill", intervalMs: 70, dx: faceLockedTarget(a), dy: 0, onceFlag: "_blS2ChainDone" };
          logOptOnce(L, "blS2Follow:" + act, "bl " + act + " follow -> Skill (6722) fire=" + (actorBuffStack(a, "bl_fire") > 0 ? 1 : 0) + " el=" + el.toFixed(2));
        }
      } else if (act === "attack4" || act === "attackD4") {
        var blA4Dx = faceLockedTarget(a);
        var blA4Dy = (act === "attackD4") ? -1 : 0;
        /* Only pull into attack4S/attackD4S before charge buffs start (<=0.29s); mid-charge ChangeSkill resets Time to 0. */
        var blA4Rel = (hasPot(a, m, 6704) && !L._blAtk4PullTried && el <= 0.29) ? relTargetToActor(a) : null;
        var blA4TargetOk = !!(blA4Rel && blA4Rel.valid && Math.abs(blA4Rel.dx) <= 5.5 && blA4Rel.dy >= -1.2 && blA4Rel.dy <= 3.0);
        var blAtk4HoldForCharge = !!(L._preAtkHeld && hasPot(a, m, 6703) && el < 0.82);
        var blAtk4HoldForPull = blA4TargetOk && el < 0.32;
        var blAtk4PullOk = blA4TargetOk && el >= 0.25 && el <= 0.29;
        if (blAtk4HoldForCharge || blAtk4HoldForPull || (!L._preAtkHeld && L._blAtk4PullTried && el >= 0.25 && el < 0.32)) {
          desiredHold = { cmd: "Attack", dx: blA4Dx, dy: blA4Dy, realHold: true, lpKeep: false };
          if (blAtk4HoldForCharge) logOptOnce(L, "blA4Hold:" + act, "bl " + act + " charge hold (6703) dy=" + blA4Dy + " el=" + el.toFixed(2));
        }
        if (blAtk4PullOk) {
          desiredPulse = { cmd: "Skill", intervalMs: 90, dx: blA4Dx, dy: blA4Dy, onceFlag: "_blAtk4PullTried" };
          logOptOnce(L, "blA4Pull:" + act, "bl " + act + " pull -> S (6704) dy=" + blA4Dy + " el=" + el.toFixed(2));
        }
      } else if (act === "attack4S" || act === "attackD4S") {
        if (L._preAtkHeld && hasPot(a, m, 6703) && el < 0.82) {
          var blA4SDy = (act === "attackD4S") ? -1 : 0;
          desiredHold = { cmd: "Attack", dx: faceLockedTarget(a), dy: blA4SDy, realHold: true, lpKeep: false };
          logOptOnce(L, "blA4SHold:" + act, "bl " + act + " charge hold (6703) dy=" + blA4SDy + " el=" + el.toFixed(2));
        }
      } else if (act === "skillHold_ok") {
        if (L._preSkillHeld && hasPot(a, m, 6706) && hasPot(a, m, 6722)) {
          desiredHold = { cmd: "Skill", dx: faceLockedTarget(a), dy: 0, realHold: true, lpKeep: false };
          logOptOnce(L, "blShOkHold", "bl skillHold_ok keep Skill for dend");
        }
      } else if (act === "skillHold_dend") {
        if (!L._blRollStartMs) L._blRollStartMs = nowMs();
        if (L._preSkillHeld && hasPot(a, m, 6706) && hasPot(a, m, 6722) && el < 1.05 && (nowMs() - L._blRollStartMs) < 1200) {
          desiredHold = { cmd: "Skill", dx: faceLockedTarget(a), dy: 0, realHold: true, lpKeep: false };
          logOptOnce(L, "blRollHold", "bl skillHold_dend hold Skill (6706+6722) el=" + el.toFixed(2));
        }
      } else if (act === "dashSkill_ok" || act === "dashSkillAir_ok") {
        if (hasPot(a, m, 6712)) {
          var blDsDx = faceLockedTarget(a);
          if (L._preSkillHeld && el < 0.42) {
            desiredHold = { cmd: "Skill", dx: blDsDx, dy: 0, realHold: true, lpKeep: true, lpMax: 0.80 };
            logOptOnce(L, "blDsHold:" + act, "bl " + act + " hold Skill -> dashSkillHold_ok el=" + el.toFixed(2));
          } else if (el >= 0.70 && el <= 0.98) {
            desiredPulse = { cmd: "Skill", intervalMs: 90, dx: blDsDx, dy: 0 };
            logOptOnce(L, "blDs2:" + act, "bl " + act + " -> dashSkill2 el=" + el.toFixed(2));
          }
        }
      } else if (act === "dashSkillHold_dend") {
        if (hasPot(a, m, 6712) && el >= 0.35 && el <= 0.95) {
          desiredPulse = { cmd: "Skill", intervalMs: 90, dx: faceLockedTarget(a), dy: 0 };
          logOptOnce(L, "blDsHold2", "bl dashSkillHold_dend -> dashSkill2 el=" + el.toFixed(2));
        }
      } else if (act === "skill_ng_dend") {
        if (hasPot(a, m, 6730) && hasPot(a, m, 6706) && el >= 0.10 && el <= 0.30) {
          var blNgRel = relTargetToActor(a);
          var blNgDx = faceLockedTarget(a);
          var blNgDy = 0;
          if (blNgRel && blNgRel.valid) {
            if (blNgRel.dy > 1.0) blNgDy = 1;
            else if (blNgRel.dy < -1.0 && (!isFinite(sp) || sp >= 100)) blNgDy = -1;
          }
          desiredPulse = { cmd: "Skill", intervalMs: 90, dx: blNgDx, dy: blNgDy };
          logOptOnce(L, "blNgDend:" + blNgDy, "bl skill_ng_dend -> Skill dx=" + blNgDx + " dy=" + blNgDy + " el=" + el.toFixed(2));
        }
      } else if (act === "dashSP0" || act === "dashSP0Air") {
        if (L._preSummonHeld && hasPot(a, m, 6728) && el < 0.95) {
          var blSpRel = relTargetToActor(a);
          var blSpDx = 0, blSpDy = 0;
          if (blSpRel && blSpRel.valid && blSpRel.dist > 0.2) {
            blSpDx = blSpRel.dx / blSpRel.dist;
            blSpDy = blSpRel.dy / blSpRel.dist;
          }
          desiredHold = { cmd: "Summon", dx: blSpDx, dy: blSpDy, realHold: true, lpKeep: false };
          logOptOnce(L, "blSpHold:" + act, "bl " + act + " hold Summon (6728) el=" + el.toFixed(2));
        }
      } else if (act === "dashSP_hit") {
        if (hasPot(a, m, 6726) && actorBuffStack(a, "bl_fire_atk") > 0 && el >= 0.10 && el <= 0.38) {
          var blShRel = relTargetToActor(a);
          var blShDx = faceLockedTarget(a);
          var blShDy = 0;
          if (blShRel && blShRel.valid) {
            if (blShRel.dy > 1.2) blShDy = 1;
            else if (blShRel.dy < -1.0) blShDy = -1;
          }
          desiredPulse = { cmd: "Attack", intervalMs: 90, dx: blShDx, dy: blShDy };
          logOptOnce(L, "blSpHit:" + blShDy, "bl dashSP_hit -> Attack dx=" + blShDx + " dy=" + blShDy + " el=" + el.toFixed(2));
        }
      } else if (act === "fall") {
        if (L._preAtkHeld && hasPot(a, m, 6709) && el < 0.26) {
          desiredHold = { cmd: "Attack", dx: faceLockedTarget(a), dy: 0, realHold: true, lpKeep: true, lpMax: 0.80 };
          logOptOnce(L, "blFallEx", "bl fall hold Attack -> fallex (6709) el=" + el.toFixed(2));
        }
      } else if (act === "skillDAir_2") {
        /* FreeMoveData window 0.5..1.0 (requires T67221): drag grabbed enemy horizontally in a steady direction instead of standing in place. */
        if (hasPot(a, m, 6722) && el >= 0.48 && el <= 1.02) {
          if (L._blDragKey !== st.key) {
            L._blDragKey = st.key;
            L._blDragDir = (a && num(a.Dir) >= 0) ? 1 : -1;
          }
          if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(L._blDragDir || 1, 0)); L._optDirSet = true; } catch (eBlDrag) { }
          }
          logOptOnce(L, "blDrag:" + st.key, "bl skillDAir_2 drag dir=" + (L._blDragDir || 1) + " el=" + el.toFixed(2));
        } else if (L._optDirSet && L._blDragKey === st.key && el > 1.02) {
          if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); } catch (eBlDragClr) { }
          }
          L._optDirSet = false;
        }
      }
    } else if (hid === 102501) { /* Kokonoe: dashAtk grab-extend + situational dashAtk2, holdU->holdUltra, attack1* hold -> heavy finisher (no dash-cancel) */
      if (act === "dashAtk") {
        var kkDaDx = faceLockedTarget(a);
        if (hasPot(a, m, 5806) && el < 0.45) {
          desiredHold = { cmd: "Attack", dx: kkDaDx, dy: 0, noEdge: true };
          logOptOnce(L, "kkDashAtkGrab", "kk dashAtk hold Attack (5806 grab extend) dx=" + kkDaDx + " el=" + el.toFixed(2));
        } else if (el >= 0.70 && el <= 0.85) {
          var kkDaRel = relTargetToActor(a);
          var kkDaVel = (G.__lsTarget && typeof G.__lsTarget.getVelocity === "function")
            ? (G.__lsTarget.getVelocity() || { vx: 0, vy: 0 }) : { vx: 0, vy: 0 };
          var kkVx = num(kkDaVel.vx), kkVy = num(kkDaVel.vy);
          var kkLead = 0.38;
          var kkPredDx = kkDaRel && kkDaRel.valid ? (kkDaRel.dx + kkVx * kkLead) : NaN;
          var kkPredDy = kkDaRel && kkDaRel.valid
            ? ((kkDaRel.dy <= 0.15 && Math.abs(kkVy) <= 0.2)
              ? kkDaRel.dy
              : Math.max(0, kkDaRel.dy + kkVy * kkLead - 0.5 * 22 * kkLead * kkLead))
            : NaN;
          var kkDa2Ok = !!(kkDaRel && kkDaRel.valid
            && kkDaRel.dy >= -1.2 && kkDaRel.dy <= 2.1
            && Math.abs(kkDaRel.dx) <= 3.6
            && kkVy <= 4.0
            && Math.abs(kkPredDx) <= 3.4
            && kkPredDy >= -1.0 && kkPredDy <= 2.1);
          var kkTgtAct = "", kkTgtOffG = -1;
          try {
            var kkTA = (G.__lsTarget && typeof G.__lsTarget.getTarget === "function") ? G.__lsTarget.getTarget() : null;
            if (kkTA) {
              kkTgtAct = actionNameRaw(kkTA);
              kkTgtOffG = isActorOffGround(kkTA) ? 1 : 0;
            }
          } catch (eKkTa) { }
          var kkDaInfo = (kkDaRel && kkDaRel.valid)
            ? ("rel=" + kkDaRel.dx.toFixed(2) + "," + kkDaRel.dy.toFixed(2) + " vel=" + kkVx.toFixed(2) + "," + kkVy.toFixed(2) + " pred=" + kkPredDx.toFixed(2) + "," + kkPredDy.toFixed(2) + " tAct=" + kkTgtAct + " tOffG=" + kkTgtOffG)
            : "rel=invalid";
          if (kkDa2Ok) {
            if (tryChangeSkill(a, "dashAtk2", 1, 13) || tryChangeSkill(a, "dashAtk2", 1, 2)) {
              logOptOnce(L, "kkDashAtk2", "kk dashAtk -> dashAtk2 dx=" + kkDaDx + " " + kkDaInfo + " el=" + el.toFixed(2));
            } else {
              desiredPulse = { cmd: "Attack", intervalMs: 70, dx: kkDaDx, dy: 0, onceKey: "kk_dashAtk2:" + st.key };
              logOptOnce(L, "kkDashAtk2Fb", "kk dashAtk -> dashAtk2 (pulse fallback) dx=" + kkDaDx + " " + kkDaInfo + " el=" + el.toFixed(2));
            }
          } else {
            logOptOnce(L, "kkDashAtk2Skip", "kk dashAtk skip dashAtk2 " + kkDaInfo + " el=" + el.toFixed(2));
          }
        }
      } else if ((act === "holdU" || act === "holdloop") && hasPot(a, m, 5819)) {
        var kkHuDx = faceLockedTarget(a);
        desiredHold = { cmd: "Summon", dx: kkHuDx, dy: 0, noEdge: true, lpKeep: true };
        logOptOnce(L, "kkHoldU:" + act, "kk " + act + " hold Summon -> holdUltra dx=" + kkHuDx);
      } else if (act === "holdUltra") {
        if (el < 0.08) faceLockedTarget(a);
      } else if ((act === "attack1" || act === "attack1max") && L._preAtkHeld && !isActorOffGround(a)) {
        var kkA1Dx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: kkA1Dx, dy: 0, noEdge: true, lpKeep: true };
        logOptOnce(L, "kkA1Hold:" + act, "kk " + act + " keep Attack hold (preAtkHeld) dx=" + kkA1Dx);
        if (el >= 0.66 && el <= 0.945) {
          /* attack1 / attack1max mute group 8 for 1.5-1.6s, so skcheck=13 fails MuteRemain>0; fall back to skcheck=2. */
          if (act === "attack1max" && hasPot(a, m, 5801)) {
            if (tryChangeSkill(a, "attack1plusmax", 8, 13) || tryChangeSkill(a, "attack1plusmax", 8, 2)) {
              logOptOnce(L, "kkA1mFin", "kk attack1max -> attack1plusmax el=" + el.toFixed(2));
            }
          } else if (act === "attack1" && !hasPot(a, m, 5801)) {
            if (tryChangeSkill(a, "attack1plus", 8, 13) || tryChangeSkill(a, "attack1plus", 8, 2)) {
              logOptOnce(L, "kkA1Fin", "kk attack1 -> attack1plus el=" + el.toFixed(2));
            }
          }
        }
      } else if (act === "attack1plusmax" && hasPot(a, m, 5801) && !isActorOffGround(a) && el < 1.10) {
        /* attack1plusmax is only entered via LongPressing(Attack) during attack1max: always finish into attack1plus2/EX. */
        var kkApDx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: kkApDx, dy: 0, noEdge: true, lpKeep: true };
        logOptOnce(L, "kkA1Hold:attack1plusmax", "kk attack1plusmax hold Attack -> attack1plus2 pre=" + (L._preAtkHeld ? 1 : 0) + " dx=" + kkApDx + " el=" + el.toFixed(2));
        if (el >= 0.72 && el <= 1.05) {
          var kkExOk = hasPot(a, m, 5828);
          var kkFinVia = (kkExOk && (tryChangeSkill(a, "attack1plus2EX", 8, 13) || tryChangeSkill(a, "attack1plus2EX", 8, 2)))
            || tryChangeSkill(a, "attack1plus2", 8, 13)
            || tryChangeSkill(a, "attack1plus2", 8, 2);
          if (kkFinVia) logOptOnce(L, "kkAp2Fin", "kk attack1plusmax -> attack1plus2/EX el=" + el.toFixed(2));
        }
      }
    } else if (hid === 102801) { /* Lambda-No.11 RM: full 3-seg Skill + 5709 follow-ups (incl. attackDHold->B/C & C->DDHold), attack1 extra x2, dashT/skillDash heavy, Z charge, rapid-fire */
      var wMin = RM_SWORD_FOLLOW_WINDOW[act];
      if ((act === "skillA_2" || act === "skillB" || act === "skillC") && el >= (act === "skillC" ? 0.60 : 0.30)) {
        var rmSkDx = faceLockedTarget(a);
        L._rmSkStage = (act === "skillA_2") ? 1 : (act === "skillB" ? 2 : 3);
        if (hasPot(a, m, 5709)) {
          var rmFolAct = (act === "skillC") ? "attackDDHold" : "attackDHold";
          var rmFolVia = forceActionVia(a, rmFolAct, 1);
          if (rmFolVia) {
            logOptOnce(L, "rmSkFol:" + act, "rm " + act + " -> " + rmFolAct + " via=" + rmFolVia + " dx=" + rmSkDx);
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 70, dx: rmSkDx, dy: 0, onceKey: "rmFol:" + st.key };
          }
        } else if (act !== "skillC" && el >= 0.36) {
          var rmSkNext = (act === "skillA_2") ? "skillB" : "skillC";
          var rmSkVia = forceActionVia(a, rmSkNext, 2);
          if (rmSkVia) logOptOnce(L, "rmSk:" + act, "rm " + act + " -> " + rmSkNext + " via=" + rmSkVia + " dx=" + rmSkDx);
        }
      } else if ((act === "skillAAir_2" || act === "skillBAir" || act === "skillCAir") && el >= (act === "skillCAir" ? 0.45 : 0.30)) {
        var rmSaDx = faceLockedTarget(a);
        L._rmSkStage = (act === "skillAAir_2") ? 1 : (act === "skillBAir" ? 2 : 3);
        if (hasPot(a, m, 5709)) {
          var rmFaAct = (act === "skillCAir") ? "attackDDHoldAir" : "attackDHoldAir";
          var rmFaVia = forceActionVia(a, rmFaAct, 1);
          if (rmFaVia) {
            logOptOnce(L, "rmSaFol:" + act, "rm " + act + " -> " + rmFaAct + " via=" + rmFaVia + " dx=" + rmSaDx);
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 70, dx: rmSaDx, dy: 0, onceKey: "rmFolA:" + st.key };
          }
        } else if (act !== "skillCAir" && el >= 0.36) {
          var rmSaNext = (act === "skillAAir_2") ? "skillBAir" : "skillCAir";
          var rmSaVia = forceActionVia(a, rmSaNext, 2);
          if (rmSaVia) logOptOnce(L, "rmSa:" + act, "rm " + act + " -> " + rmSaNext + " via=" + rmSaVia + " dx=" + rmSaDx);
        }
      } else if ((act === "attackDHold" || act === "attackDHoldAir") && el >= 0.60 && (L._rmSkStage | 0) < 3) {
        var rmDhDx = faceLockedTarget(a);
        var rmDhAir = (act === "attackDHoldAir") || isActorOffGround(a);
        var rmDhNext = ((L._rmSkStage | 0) <= 1) ? (rmDhAir ? "skillBAir" : "skillB") : (rmDhAir ? "skillCAir" : "skillC");
        var rmDhVia = forceActionVia(a, rmDhNext, 2);
        if (rmDhVia) {
          logOptOnce(L, "rmDh:" + act + ":" + rmDhNext, "rm " + act + " -> " + rmDhNext + " via=" + rmDhVia + " dx=" + rmDhDx);
        }
      } else if (act === "attack1" && hasPot(a, m, 5701) && hasPot(a, m, 5702)) {
        if (L._rmAtk1Key !== st.key) {
          L._rmAtk1Key = st.key;
          L._rmAtk1Count = (L._rmAtk1Count | 0) + 1;
          L._rmAtk1ChainActive = (L._rmAtk1Count < 3);
          L._rmAtk1Tries = 0;
          var rm5cN = -1;
          try {
            var bm5c = S && S.battle && S.battle.BulletMgr;
            var l5c = (bm5c && typeof bm5c.GetBulletsByCasterAndActionGroupAndTag === "function") ? bm5c.GetBulletsByCasterAndActionGroupAndTag(a, null, "rm_5C") : null;
            rm5cN = l5c ? num(l5c.Count) : -1;
          } catch (e5c) { }
          logOptOnce(L, "rmA1c:" + L._rmAtk1Count, "rm attack1 count=" + L._rmAtk1Count + "/3 bul5C=" + rm5cN + " el=" + el.toFixed(2));
        }
        if ((L._rmAtk1Count | 0) < 3) {
          var rmA1Dx = faceLockedTarget(a);
          if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(rmA1Dx || 1, 0)); L._optDirSet = true; } catch (eRmDir) { }
          }
          if (el >= 0.40) {
            var rmA1RepVia = forceActionVia(a, "attack1", 1);
            logOptOnce(L, "rmA1rep:" + L._rmAtk1Count, "rm attack1 direct->" + (L._rmAtk1Count + 1) + "/3 via=" + (rmA1RepVia || "fail") + " el=" + el.toFixed(2));
          }
        } else if (L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); L._optDirSet = false; } catch (eRmDir0) { }
        }
      } else if ((act === "attackD1" || act === "attackD2" || act === "attackD3") && hasPot(a, m, 5703) && el >= 0.38) {
        var rmDDx = faceLockedTarget(a);
        var rmDNext = (act === "attackD1") ? "attackD2" : (act === "attackD2" ? "attackD3" : "attackD4");
        var rmDVia = forceActionVia(a, rmDNext, 1);
        if (rmDVia) {
          logOptOnce(L, "rmD:" + act, "rm " + act + " -> " + rmDNext + " via=" + rmDVia + " dx=" + rmDDx);
        } else {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: rmDDx, dy: 1 };
        }
      } else if ((act === "attackAirD1" || act === "attackAirD2") && hasPot(a, m, 5704) && el >= 0.38) {
        var rmAdDx = faceLockedTarget(a);
        var rmAdNext = (act === "attackAirD1") ? "attackAirD2" : "attackAirD3";
        var rmAdVia = forceActionVia(a, rmAdNext, 4);
        if (rmAdVia) {
          logOptOnce(L, "rmAD:" + act, "rm " + act + " -> " + rmAdNext + " via=" + rmAdVia + " dx=" + rmAdDx);
        } else {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: rmAdDx, dy: 1 };
        }
      } else if ((act === "attackDashT" || act === "attackDashT2") && el >= 0.36) {
        /* Lambda heavy attack (pot 5705/5706) is group 8: attackHold / attackHoldAir. Avoid raw Attack press before transition. */
        var rmDtDx = faceLockedTarget(a);
        var rmDtOffG = isActorOffGround(a);
        var rmDtHeavy = rmDtOffG ? "attackHoldAir" : "attackHold";
        var rmDtVia = forceActionVia(a, rmDtHeavy, 8);
        logOptOnce(L, "rmDt:" + act + ":" + (rmDtVia || "fail"), "rm " + act + " -> " + rmDtHeavy + " via=" + (rmDtVia || "fail") + " el=" + el.toFixed(2) + " dx=" + rmDtDx + " offG=" + (rmDtOffG ? 1 : 0));
      } else if ((act === "skillDash" || act === "skillDashEX" || act === "skillDashAir" || act === "skillDashAirEX") && el >= 0.81) {
        /* skillDash* unlocks group 8 at t=0.80s (0.92s with muteSkills). Avoid raw Attack press. */
        var rmSdDx = faceLockedTarget(a);
        var rmSdOffG = isActorOffGround(a);
        var rmSdHeavy = rmSdOffG ? "attackHoldAir" : "attackHold";
        var rmSdVia = forceActionVia(a, rmSdHeavy, 8);
        logOptOnce(L, "rmSd:" + act + ":" + (rmSdVia || "fail"), "rm " + act + " -> " + rmSdHeavy + " via=" + (rmSdVia || "fail") + " el=" + el.toFixed(2) + " dx=" + rmSdDx + " offG=" + (rmSdOffG ? 1 : 0));
      } else if ((act === "attackHold" || act === "attackHoldAir") && el < 0.08) {
        faceLockedTarget(a);
      } else if (wMin !== undefined && hasPot(a, m, 5709) && el >= wMin && el <= 0.85) {
        var rmDx = faceLockedTarget(a);
        desiredPulse = { cmd: "Attack", intervalMs: 140, dx: rmDx, dy: 0 };
        logOptOnce(L, "rmFollow:" + act, "rm " + act + " follow dx=" + rmDx);
      } else if ((act === "skillZ0" || act === "skillZ" || act === "skillZhold1") && hasPot(a, m, 5717)) {
        var rmZDx = faceLockedTarget(a);
        if (!L._rmZHoldStartMs) L._rmZHoldStartMs = nowMs();
        var rmZHeldMs = nowMs() - L._rmZHoldStartMs;
        if (isFinite(mp) && mp < 50) {
          if (act === "skillZhold1") tryChangeSkill(a, "skillZ1", 2, 2);
        } else if (isFinite(mp) && mp < 100) {
          if (act === "skillZhold1" && el >= 0.30 && rmZHeldMs >= 600) {
            tryChangeSkill(a, "skillZEX1", 2, 2);
            logOptOnce(L, "rmZRel1", "rm skillZhold1 -> skillZEX1 dx=" + rmZDx);
          } else {
            desiredHold = { cmd: "Skill", dx: rmZDx, dy: 0, noEdge: true };
          }
        } else {
          if (act === "skillZhold1" && rmZHeldMs >= 1600) {
            tryChangeSkill(a, "skillZEX2", 2, 2);
            logOptOnce(L, "rmZRel2", "rm skillZhold1 -> skillZEX2 dx=" + rmZDx);
          } else {
            desiredHold = { cmd: "Skill", dx: rmZDx, dy: 0, noEdge: true };
          }
        }
      } else if (act === "skillZhold2" && hasPot(a, m, 5717)) {
        var rmZ2Dx = faceLockedTarget(a);
        if (el < 0.50) {
          desiredHold = { cmd: "Skill", dx: rmZ2Dx, dy: 0, noEdge: true };
        } else {
          tryChangeSkill(a, "skillZEX2", 2, 2) || tryChangeSkill(a, "skillZEX1", 2, 2) || tryChangeSkill(a, "skillZ1", 2, 2);
          logOptOnce(L, "rmZ2Rel", "rm skillZhold2 release dx=" + rmZ2Dx);
        }
      } else if ((act === "attackHoldpass" || act === "attackHoldloop") && hasPot(a, m, 5702)) {
        var rmAhDx = faceLockedTarget(a);
        if (act === "attackHoldloop" && L._rmAtkHoldKey !== st.key) {
          L._rmAtkHoldKey = st.key;
          L._rmAtkHoldLoops = (L._rmAtkHoldLoops | 0) + 1;
        }
        if ((L._rmAtkHoldLoops | 0) < 6) {
          desiredHold = { cmd: "Attack", dx: rmAhDx, dy: 0, noEdge: true };
        }
      }
    } else if (hid === 103101) { /* Naoto: P6927+P6920 ultra_ok, P6924 *hold max-stage 2, P6923 atkUp/atkF(dash+6920)/skillU-D auto-dir */
      var ntHoldBuff = NT_HOLD_BUFF[act];
      var ntBrSkill = !ntHoldBuff && NT_HOLD_BRIDGE_SKILL_RE.test(act);
      var ntBrAtk = !ntHoldBuff && !ntBrSkill && NT_HOLD_BRIDGE_ATK_RE.test(act);
      if (!L._ntChainDash && (act === L.startAction) && hasPot(a, m, 6920)
        && (actorBuffStack(a, "nt_dash_power") > 0 || actorBuffStack(a, "nt_dash_check") > 0)) {
        L._ntChainDash = true;
      }
      var ntDashRule = (L._ntChainDash && hasPot(a, m, 6920)) ? NT_DASH_CHAIN_NEXT[act] : null;
      if ((act === "ultra_ok_loop1" || act === "ultra_ok_loop2" || act === "ultra_ok_loop3")
        && hasPot(a, m, 6927) && hasPot(a, m, 6920) && el >= 0.15) {
        desiredPulse = { cmd: "Attack", intervalMs: 140, dx: 0, dy: 0 };
      } else if (ntHoldBuff) {
        var ntIsSk = (act.indexOf("skill") === 0);
        var ntHoldCmd = ntIsSk ? (L._preSkillHeld ? "Skill" : "") : (L._preAtkHeld ? "Attack" : (L._preSummonHeld ? "Summon" : ""));
        if (ntHoldCmd && hasPot(a, m, 6924)) {
          var ntHoldKey = st.key || act;
          var ntStarts = L._ntHoldStartByAct || (L._ntHoldStartByAct = {});
          var ntDones = L._ntHoldDoneActs || (L._ntHoldDoneActs = {});
          if (!ntStarts[ntHoldKey]) ntStarts[ntHoldKey] = nowMs();
          var ntStk = actorBuffStack(a, ntHoldBuff);
          if (!ntDones[ntHoldKey] && ntStk < 2 && el < 0.27 && (nowMs() - ntStarts[ntHoldKey]) < 340) {
            releaseNtConflictCmd(L, a, ntHoldCmd);
            faceLockedTarget(a);
            desiredHold = { cmd: ntHoldCmd, dx: 0, dy: 0, realHold: true, lpKeep: false };
            logOptOnce(L, "ntHold:" + ntHoldKey, "nt hold " + act + " cmd=" + ntHoldCmd + " stk=" + ntStk + " el=" + el.toFixed(2));
          } else {
            ntDones[ntHoldKey] = 1;
            logOptOnce(L, "ntHoldRel:" + ntHoldKey, "nt release " + act + " stk=" + ntStk + " el=" + el.toFixed(2));
          }
        }
      } else if ((ntBrSkill || ntBrAtk) && hasPot(a, m, 6924)) {
        var ntIsEx = /EX(?:_|$)/.test(act);
        var ntBrCmd = ntBrSkill
          ? (L._preSkillHeld ? "Skill" : "")
          : (ntIsEx
            ? ((L._preSummonHeld || L._preAtkHeld) ? "Summon" : "")
            : (L._preAtkHeld ? "Attack" : ((L._preSummonHeld && hasPot(a, m, 6929)) ? "Summon" : "")));
        if (ntBrCmd) {
          releaseNtConflictCmd(L, a, ntBrCmd);
          faceLockedTarget(a);
          desiredHold = { cmd: ntBrCmd, dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.90 };
          logOptOnce(L, "ntBr:" + act, "nt bridge " + act + " cmd=" + ntBrCmd + " el=" + el.toFixed(2));
        }
      } else if ((act === "dash" || act === "dashAir" || act === "dodge" || act === "dodgeAir") && ((L._ntDashStage === 2 || L._ntDashStage === 3) || (L._ntDashStage === 99 && L._ntDashChainNext))) {
        if (tryNaotoDashEnhanceStep(L, a, m, act, el, st.key, false)) return;
      } else if (act === "atkF1" || act === "atkF1Air" || act === "atkF2" || act === "atkF2Air") {
        if (hasPot(a, m, 6923)) {
          if (hasPot(a, m, 6920)) {
            if (tryNaotoDashEnhanceStep(L, a, m, act, el, st.key, false)) return;
          } else {
            var ntFMin = (act === "atkF1" || act === "atkF1Air") ? 0.30 : 0.25;
            if (el >= ntFMin && el <= 0.42) {
              var ntFAir = (act === "atkF1Air" || act === "atkF2Air");
              var ntFNext = (act === "atkF1" || act === "atkF1Air")
                ? (ntFAir ? "atkF1_2Air" : "atkF1_2") : (ntFAir ? "atkF2_3Air" : "atkF2_3");
              faceLockedTarget(a);
              if (!(tryChangeSkill(a, ntFNext, 6, 13) || tryChangeSkill(a, ntFNext, 6, 2))) {
                desiredPulse = { cmd: "Attack", intervalMs: 60, dx: 0, dy: 0 };
              }
              logOptOnce(L, "ntFPlain:" + act, "nt " + act + " -> " + ntFNext + " el=" + el.toFixed(2));
            }
          }
        }
      } else if (act === "atkUp1" || act === "atkUp2" || act === "atkUpD2") {
        if (hasPot(a, m, 6923)) {
          var ntUMin = (act === "atkUp1") ? 0.28 : (act === "atkUp2" ? 0.23 : 0.33);
          var ntUMax = (act === "atkUp1") ? 0.36 : (act === "atkUp2" ? 0.31 : 0.41);
          if (el >= ntUMin && el <= ntUMax) {
            var ntURel = relTargetToActor(a);
            var ntUUseDown = !!(ntURel && ntURel.valid && ntURel.dy > 0.2);
            var ntUNext = (act === "atkUp1")
              ? (ntUUseDown ? "atkUp1_D2" : "atkUp1_2")
              : (ntUUseDown ? "atkUpD2_D3" : "atkUp2_3");
            if (L._ntChainDash && hasPot(a, m, 6920) && startNaotoDashWeave(L, a, m, ntUNext, 1, st.key)) return;
            var ntUDx = faceLockedTarget(a);
            if (!(tryChangeSkill(a, ntUNext, 1, 13) || tryChangeSkill(a, ntUNext, 1, 2))) {
              desiredPulse = { cmd: "Attack", intervalMs: 55, dx: ntUDx, dy: ntUUseDown ? -1 : 1 };
            }
            logOptOnce(L, "ntUp:" + act, "nt " + act + " -> " + ntUNext + " tdy=" + (ntURel && ntURel.valid ? ntURel.dy.toFixed(2) : "?") + " el=" + el.toFixed(2));
          }
        }
      } else if (act === "skillU" || act === "skillU2" || act === "skillUA" || act === "skillD" || act === "skillDA" || act === "skillDA_dend") {
        if (hasPot(a, m, 6923) && actorBuffStack(a, "nt_skillD_times") < 3 && L._ntSdKey !== st.key) {
          var ntSdWin = (act === "skillUA") ? [0.35, 0.41]
            : (act === "skillD") ? [0.40, 0.50]
              : (act === "skillDA") ? [0.55, 0.70]
                : (act === "skillDA_dend") ? [0.05, 0.20] : [0.40, 0.46];
          if (el >= ntSdWin[0] && el <= ntSdWin[1]) {
            var ntSdRel = relTargetToActor(a);
            if (ntSdRel && ntSdRel.valid) {
              var ntSdDy = hasPot(a, m, 6911) ? ((ntSdRel.dy > 1.0) ? 1 : -1) : ((act.indexOf("skillU") === 0) ? 1 : -1);
              if (L._ntChainDash && hasPot(a, m, 6920)) {
                var ntSdIsU = (act === "skillU" || act === "skillU2" || act === "skillUA");
                var ntSdNext = ntSdIsU ? (ntSdDy > 0 ? "skillU_U" : "skillU_D")
                  : (ntSdDy > 0 ? "skillD_U" : (isActorOffGround(a) ? "skillU_D" : "skillD_00"));
                if (startNaotoDashWeave(L, a, m, ntSdNext, 2, st.key)) {
                  L._ntSdKey = st.key;
                  return;
                }
              }
              var ntSdDx = faceLockedTarget(a);
              var ntSdP = L._optPulse && L._optPulse.Skill;
              if (!ntSdP || (nowMs() - ntSdP.ms) >= 60) {
                L._ntSdKey = st.key;
                desiredPulse = { cmd: "Skill", intervalMs: 60, dx: ntSdDx, dy: ntSdDy };
                logOptOnce(L, "ntSd:" + act, "nt " + act + " dy=" + ntSdDy + " tdy=" + ntSdRel.dy.toFixed(2) + " el=" + el.toFixed(2));
              }
            }
          }
        }
      } else if (ntDashRule && hasPot(a, m, ntDashRule.pot) && el >= ntDashRule.minEl) {
        if (startNaotoDashWeave(L, a, m, ntDashRule.next, ntDashRule.grp, st.key)) return;
      }
    } else if (hid === 101101) { /* Hakumen: pre-input dash charge + normal/down/skill_nA charge holds */
      if ((act === "dash" || act === "dashB" || act === "dashC") && L._preAtkHeld) {
        var haPreDx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: haPreDx, dy: (L._preDirY < -0.3) ? -1 : 0, noEdge: true };
        logOptOnce(L, "haDashPre:" + act, "ha dash pre-input Attack hold dx=" + haPreDx + " dy=" + desiredHold.dy);
      } else if ((act === "holdSkill31" || act === "holdSkill32" || act === "holdSkill31Air" || act === "holdSkill32Air") && hasPot(a, m, 6028)) {
        var haHsNext = (act === "holdSkill31") ? "holdSkill32"
          : (act === "holdSkill32") ? "holdSkill33"
            : (act === "holdSkill31Air") ? "holdSkill32Air" : "holdSkill33Air";
        var haHsMin = (act === "holdSkill31" || act === "holdSkill31Air") ? 0.50 : 0.45;
        if (el >= haHsMin) {
          /* Native ActionTurn(invert:true, CurFace) at t=0.01 flips holdSkill32/33 automatically;
           * calling faceLockedTarget here caused a double-flip that dashed away from the target. */
          if (tryChangeSkill(a, haHsNext, 5, 13) || tryChangeSkill(a, haHsNext, 5, 2)) {
            logOptOnce(L, "haHs:" + act, "ha " + act + " -> " + haHsNext + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Dash", intervalMs: 65, dx: 0, dy: -1 };
          }
        }
      } else if (act === "attack6holdin" || act === "attack6hold1" || act === "attackD1holdin") {
        var haDy = (act === "attackD1holdin" && hasPot(a, m, 6006)) ? -1 : 0;
        var haCDx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: haCDx, dy: haDy, noEdge: true };
        logOptOnce(L, "haChgHold:" + act, "ha charge hold act=" + act + " dx=" + haCDx + " dy=" + haDy);
      } else if (act === "attack6hold2") {
        var haC2Dx = faceLockedTarget(a);
        if (!L._haAtk6HoldStartMs) L._haAtk6HoldStartMs = nowMs();
        var haC2HeldMs = nowMs() - L._haAtk6HoldStartMs;
        if (haC2HeldMs < 2000) {
          desiredHold = { cmd: "Attack", dx: haC2Dx, dy: 0, noEdge: true };
          logOptOnce(L, "haChgHold:attack6hold2", "ha attack6hold2 full-charge hold dx=" + haC2Dx);
        } else if (haC2Dx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(haC2Dx, 0)); L._optDirSet = true; } catch (eHc2) { }
        }
      } else if (act === "atkholdin") {
        desiredHold = { cmd: "Attack", dx: 0, dy: -1, noEdge: true };
        logOptOnce(L, "haDownHold:in", "ha atkholdin hold");
      } else if (act === "atkholdLoop") {
        if (L._haAtkHoldKey !== st.key) {
          L._haAtkHoldKey = st.key;
          L._haAtkHoldLoops = (L._haAtkHoldLoops | 0) + 1;
          logOptOnce(L, "haDownHold:L" + L._haAtkHoldLoops, "ha atkholdLoop n=" + L._haAtkHoldLoops + " stk=" + actorBuffStack(a, "skill_times"));
        }
        /* Native atkholdLoop adds +1 skill_times/loop (starts at 3 from atkholdin) and
         * releases unconditionally to atkholdEnd once skill_times > 6 (~4 loops). */
        if (L._haAtkHoldLoops < 8) {
          desiredHold = { cmd: "Attack", dx: 0, dy: -1, noEdge: true };
        }
      } else if (act === "skill_nA" || act === "skillAir_nA") {
        var haSnDx = faceLockedTarget(a);
        if (el < (act === "skillAir_nA" ? 1.05 : 1.25)) {
          desiredHold = { cmd: "Skill", dx: haSnDx, dy: 1, noEdge: true };
          logOptOnce(L, "haSnAHold:" + act, "ha up+skill hold act=" + act + " dx=" + haSnDx);
        } else if (haSnDx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(haSnDx, 1)); L._optDirSet = true; } catch (eHsN) { }
        }
      } else if (act === "skill_nAEX" || act === "skillAir_nAEX") {
        desiredHold = { cmd: "Skill", dx: faceLockedTarget(a), dy: 1, noEdge: true };
      } else if (act === "skill_nAEXloop" || act === "skillAir_nAEXloop") {
        var haSlDx = faceLockedTarget(a);
        if (!L._haSkillLoopStartMs) L._haSkillLoopStartMs = nowMs();
        if (L._haSkillLoopKey !== st.key) {
          L._haSkillLoopKey = st.key;
          L._haSkillLoopCount = (L._haSkillLoopCount | 0) + 1;
          logOptOnce(L, "haSnALoop:L" + L._haSkillLoopCount, "ha " + act + " n=" + L._haSkillLoopCount + " stk=" + actorBuffStack(a, "skill_times") + " ms=" + Math.round(nowMs() - L._haSkillLoopStartMs));
        }
        /* Native loop adds skill_times (dur=1s) every 0.1s up to Stack 10, then auto-releases
         * into skill_nBEX / skillAir_nBEX. Hold through full charge with a 1.8s safety cap. */
        var haSlHeldMs = nowMs() - L._haSkillLoopStartMs;
        if (haSlHeldMs < 1800 && L._haSkillLoopCount < 12 && (!isFinite(mp) || mp >= 15)) {
          desiredHold = { cmd: "Skill", dx: haSlDx, dy: 1, noEdge: true };
        } else if (haSlDx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(haSlDx, 1)); L._optDirSet = true; } catch (eHsL) { }
        }
      }
    } else if (hid === 102901) { /* Hibiki: s6hA* direct chain, attackD1-4 direct chain, attackUp 2nd up+atk (5904), air shuriken 3-hit (s300s), xuli clone hold (<=50 MP) */
      if ((act === "s6hA1" || act === "s6hA2" || act === "s6hA3" || act === "s6hA4" || act === "s6hA51") && hasPot(a, m, 5907)) {
        var hbMin = (act === "s6hA1" || act === "s6hA2") ? 0.20 : (act === "s6hA4" ? 0.10 : 0.15);
        var hbNext = (act === "s6hA1") ? "s6hA2"
          : (act === "s6hA2") ? (hasPot(a, m, 5908) ? "s6hA3" : "s6hA51")
            : (act === "s6hA3") ? (hasPot(a, m, 5908) ? "s6hA4" : "")
              : (act === "s6hA4") ? (hasPot(a, m, 5908) ? "s6hA51" : "")
                : "s6hA52";
        if (hbNext && el >= hbMin) {
          /* Native ActionTurn(invert:true, CurFace) at t=0 flips s6hA2/3/4/51 automatically;
           * calling faceLockedTarget here caused a double-flip that dashed away from the target. */
          if (tryChangeSkill(a, hbNext, 5, 13) || tryChangeSkill(a, hbNext, 5, 2) || tryChangeSkill(a, hbNext, 0, 0)) {
            logOptOnce(L, "hbS6h:" + act, "hb " + act + " -> " + hbNext + " el=" + el.toFixed(2));
          }
        }
      } else if ((act === "attackD1" || act === "attackD2" || act === "attackD3") && hasPot(a, m, 5900)) {
        var hbDMin = (act === "attackD1") ? 0.35 : (act === "attackD2" ? 0.28 : 0.35);
        var hbDNext = (act === "attackD1") ? "attackD2" : (act === "attackD2" ? "attackD3" : "attackD4");
        if (el >= hbDMin) {
          var hbDDx = faceLockedTarget(a);
          if (tryChangeSkill(a, hbDNext, 1, 13) || tryChangeSkill(a, hbDNext, 1, 2) || tryChangeSkill(a, hbDNext, 0, 0)) {
            logOptOnce(L, "hbAtkD:" + act, "hb " + act + " -> " + hbDNext + " dx=" + hbDDx + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 65, dx: hbDDx, dy: -1 };
          }
        }
      } else if (act === "attackUp" || act === "attackUp0" || act === "attackUpBig") {
        if (L._hbUpKey !== st.key) {
          L._hbUpKey = st.key;
          L._hbUpCount = (L._hbUpCount | 0) + 1;
        }
        if (L._hbUpCount < 2 && hasPot(a, m, 5903) && hasPot(a, m, 5904) && el >= 0.30) {
          var hbUpDx = faceLockedTarget(a);
          if (tryChangeSkill(a, "attackUp", 1, 13) || tryChangeSkill(a, "attackUp", 1, 2)) {
            logOptOnce(L, "hbUp2:" + act, "hb " + act + " -> attackUp#2 dx=" + hbUpDx + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 65, dx: hbUpDx, dy: 1, onceKey: "hb_up2" };
          }
        }
      } else if (act === "s300s") {
        if (L._hbS300Key !== st.key) {
          L._hbS300Key = st.key;
          L._hbS300Count = (L._hbS300Count | 0) + 1;
        }
        if (el >= 0.24 && el < 0.30 && L.startAction === "s300s") {
          /* Let evalDeriveRule check neutral air normal -> attack4EX_air if close & same plane */
        } else if (el >= 0.30) {
          var hbSDx = faceLockedTarget(a);
          if (L._hbS300Count < 3 && hasPot(a, m, 5923)) {
            desiredPulse = { cmd: "Attack", intervalMs: 90, dx: hbSDx, dy: 0 };
            logOptOnce(L, "hbS300:" + L._hbS300Count, "hb s300s throw #" + (L._hbS300Count + 1) + " dx=" + hbSDx);
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 90, dx: hbSDx, dy: -1, onceKey: "hb_s300_dive" };
          }
        }
      } else if (act === "xuli" || act === "xuli_air") {
        if (!L._hbXuliActive) {
          L._hbXuliActive = true;
          L._hbXuliStartMp = isFinite(mp) ? mp : NaN;
        }
        var hbSpent = (isFinite(L._hbXuliStartMp) && isFinite(mp)) ? (L._hbXuliStartMp - mp) : 0;
        if (hbSpent < 50 && (!isFinite(mp) || mp >= 15) && el < 2.4) {
          desiredHold = { cmd: "Skill", dx: 0, dy: 0, noEdge: true };
          logOptOnce(L, "hbXuliHold", "hb xuli hold startMp=" + L._hbXuliStartMp);
        } else {
          logOptOnce(L, "hbXuliStop", "hb xuli stop spent=" + hbSpent.toFixed(1) + " mp=" + mp);
        }
      } else if (L._hbXuliActive) {
        L._hbXuliActive = false;
      }
    } else if (hid === 103401) { /* Es: SP Ultra 2nd slash (aimed), Tristan stomp chain, normal charge (aimed), Down+Skill 3-hit wave (aimed) */
      if ((act === "UltraDash" || act === "UltraDashEX") && !L._esUltra2Done && hasPot(a, m, 5608)) {
        var esUDx = faceLockedTarget(a);
        if (el >= 0.75) {
          if (tryChangeSkill(a, "UltraDashAirEX", 2, 13) || tryChangeSkill(a, "UltraDashAir", 2, 13)) {
            L._esUltra2Done = true;
            logOptOnce(L, "esUltra2:" + act, "es UltraDashAir from=" + act + " dx=" + esUDx + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 140, dx: esUDx, dy: 1 };
          }
        }
      } else if (act === "fall" || act === "fallup" || act === "fallup2" || act === "fallup3") {
        var esTgtNow = null, esTidNow = "";
        try {
          var Tes = G.__lsTarget;
          if (Tes && typeof Tes.hasMark === "function" && Tes.hasMark() && typeof Tes.getLockColor === "function" && String(Tes.getLockColor() || "") === "red") {
            esTgtNow = (typeof Tes.getTarget === "function") ? Tes.getTarget() : null;
            if (esTgtNow) esTidNow = String(num(esTgtNow.UniqueId) || esTgtNow.Pointer || "");
          }
        } catch (eEsT) { }
        if (L._esFallTgtId === null) {
          if (esTidNow) L._esFallTgtId = esTidNow;
          else L._esFallLost = true;
        } else if (!esTidNow || esTidNow !== L._esFallTgtId) {
          L._esFallLost = true;
        }
        var esUnder = false;
        if (!L._esFallLost) {
          var relF = relTargetToActor(a);
          if (relF && relF.valid && relF.lockColor === "red" && relF.dy < 0.3 && Math.abs(relF.dx) <= 2.2) esUnder = true;
        }
        var canFallM = hasPot(a, m, 5613) && hasPot(a, m, 5612) && hasPot(a, m, 5614) && hasPot(a, m, 5625);
        if (act === "fallup" || act === "fallup2" || act === "fallup3") {
          var minFEl = (act === "fallup2") ? 0.35 : 0.32;
          if (el >= minFEl) {
            if (L._esFallLost || !esUnder || act === "fallup3") {
              if (canFallM) {
                desiredPulse = { cmd: "Summon", intervalMs: 90, dx: 0, dy: -1, onceKey: "es_fm_" + act };
                logOptOnce(L, "esFallSlam:" + act, "es fall slam lost=" + L._esFallLost + " under=" + esUnder + " act=" + act);
              } else {
                desiredPulse = { cmd: "Attack", intervalMs: 90, dx: 0, dy: -1, onceKey: "es_fa_" + act };
              }
            } else {
              desiredPulse = { cmd: "Attack", intervalMs: 90, dx: 0, dy: -1, onceKey: "es_fb_" + act };
              logOptOnce(L, "esFallBounce:" + act, "es fall bounce act=" + act);
            }
          }
        }
      } else if (act === "attackhold21") {
        var esAh1Dx = faceLockedTarget(a);
        desiredHold = { cmd: "Attack", dx: esAh1Dx, dy: 0, noEdge: true };
        logOptOnce(L, "esAh21", "es attackhold21 hold dx=" + esAh1Dx);
      } else if (act === "attackhold22_loop") {
        var esAh2Dx = faceLockedTarget(a);
        if (L._esAh22Key !== st.key) {
          L._esAh22Key = st.key;
          L._esAh22Count = (L._esAh22Count | 0) + 1;
        }
        if (L._esAh22Count < 3) {
          desiredHold = { cmd: "Attack", dx: esAh2Dx, dy: 0, noEdge: true };
        } else {
          if (esAh2Dx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(esAh2Dx, 0)); L._optDirSet = true; } catch (eEsDir) { }
          }
          logOptOnce(L, "esAh23Rel", "es attackhold23 release dx=" + esAh2Dx);
        }
      } else {
        var wEs = ES_DOWN_WAVE_NEXT[act];
        if (wEs && hasPot(a, m, 5607) && el >= wEs.wait && (!isFinite(mp) || mp >= wEs.needMp)) {
          faceLockedTarget(a);
          tryChangeSkill(a, wEs.tgt, 2, 13);
        }
      }
    } else if (hid === 103501) { /* Mai: spear full-charge & recall flash re-throw, attackZ/attackZX (<=50MP), dashAtk big dash (tag-out), Holdpose->HoldposeRush, ultra full-charge, rush chains, air2->fall */
      if (act === "hold" || act === "holdloop" || act === "holdloop0" || act === "holdloop2" || act === "holdloopup" || act === "holdloopdown") {
        var maHDx = faceLockedTarget(a);
        var maHRel = relTargetToActor(a);
        var maHDy = 0;
        if (hasPot(a, m, 6106) && maHRel) {
          if (maHRel.dy > 2.2) maHDy = 1;
          else if (maHRel.dy < -2.2) maHDy = -1;
        }
        if (!L._maHoldStartMs) L._maHoldStartMs = nowMs();
        var maHCap = (act === "holdloopup" || act === "holdloopdown") ? 2500 : 1100;
        if ((nowMs() - L._maHoldStartMs) < maHCap) {
          desiredHold = { cmd: "Skill", dx: maHDx, dy: maHDy, noEdge: true };
          logOptOnce(L, "maHold:" + act, "ma charge hold act=" + act + " dx=" + maHDx + " dy=" + maHDy);
        } else if (maHDx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(maHDx, maHDy)); L._optDirSet = true; } catch (eMaDir) { }
        }
      } else if ((act === "holdback" || act === "holdbackq" || act === "holdbackSP" || act === "holdAirback" || act === "holdAirbackq" || act === "holdAirbackSP") && !L._maRecallDone) {
        if (hasPot(a, m, 6100) && hasPot(a, m, 6102) && hasPot(a, m, 6106) && actorBuffStack(a, "skill_times2") <= 0) {
          var maRcRel = relTargetToActor(a);
          if (maRcRel && maRcRel.valid && Math.abs(maRcRel.dx) <= 18.0) {
            var maRcIsSp = /SP$/.test(act);
            var maRcAir = /^holdAir/.test(act);
            var maRcMin = maRcIsSp ? 0.30 : 0.23;
            var maRcMax = (act === "holdbackq") ? 0.42 : 0.35;
            if (el >= maRcMin && el <= maRcMax) {
              var maRcDx = faceLockedTarget(a);
              var maRcDy = (maRcRel.dy > 2.2) ? 1 : (maRcRel.dy < -2.2 ? -1 : 0);
              var maRcTgt = maRcAir ? "holdAir12q" : "holdq";
              if (el >= (maRcIsSp ? 0.32 : 0.28)) {
                var maRcVia = forceActionVia(a, maRcTgt, 2);
                if (maRcVia) {
                  L._maRecallDone = 1;
                  L._maRecallDy = maRcDy;
                  logOptOnce(L, "maRecall:" + act, "maRecall " + act + " -> " + maRcTgt + " via=" + maRcVia + " dx=" + maRcDx + " dy=" + maRcDy + " el=" + el.toFixed(2));
                } else {
                  desiredPulse = { cmd: "Skill", intervalMs: 65, dx: maRcDx, dy: maRcDy };
                }
              } else {
                desiredPulse = { cmd: "Skill", intervalMs: 65, dx: maRcDx, dy: maRcDy };
                logOptOnce(L, "maRecallP:" + act, "maRecall pulse " + act + " dx=" + maRcDx + " dy=" + maRcDy + " el=" + el.toFixed(2));
              }
            }
          }
        }
      } else if (act === "holdq" || act === "holdAir12q") {
        L._maRecallDone = 1;
        if (el < 0.08) {
          var maQDx = faceLockedTarget(a);
          var maQRel = relTargetToActor(a);
          var maQDy = (maQRel && maQRel.valid) ? ((maQRel.dy > 2.2) ? 1 : (maQRel.dy < -2.2 ? -1 : 0)) : (L._maRecallDy || 0);
          if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(maQDx, maQDy)); L._optDirSet = true; } catch (eMaQd) { }
          }
        }
      } else if (act === "attackZX" || act === "attackZEX") {
        if (!isFinite(L._maZxStartMp) && isFinite(mp)) L._maZxStartMp = mp;
        var maZxDx = faceLockedTarget(a);
        if (el >= 0.48 && el <= 0.90 && (!isFinite(mp) || mp >= 5)) {
          desiredPulse = { cmd: "Skill", intervalMs: 70, dx: maZxDx, dy: 0 };
          logOptOnce(L, "maZxStart:" + act, "maZx " + act + " -> loop mp=" + (isFinite(mp) ? Math.round(mp) : "?") + " el=" + el.toFixed(2));
        }
      } else if (act === "attackZXloop" || act === "attackZEXloop") {
        if (L._maZxKey !== st.key) {
          L._maZxKey = st.key;
          L._maZxLoops = (L._maZxLoops | 0) + 1;
        }
        var maZxSpent = (isFinite(L._maZxStartMp) && isFinite(mp)) ? (L._maZxStartMp - mp) : 0;
        if (maZxSpent < 45 && (L._maZxLoops | 0) < 4 && (!isFinite(mp) || mp >= 5)) {
          if (el >= 0.32) {
            desiredPulse = { cmd: "Skill", intervalMs: 65, dx: faceLockedTarget(a), dy: 0 };
            logOptOnce(L, "maZxL:" + L._maZxLoops, "maZx loop=" + L._maZxLoops + " spent=" + maZxSpent.toFixed(1) + " mp=" + (isFinite(mp) ? Math.round(mp) : "?"));
          }
        } else {
          logOptOnce(L, "maZxStop", "maZx stop loops=" + L._maZxLoops + " spent=" + maZxSpent.toFixed(1) + " mp=" + (isFinite(mp) ? Math.round(mp) : "?"));
        }
      } else if ((act === "attackZ" || act === "HoldposeattackZ") && el >= 0.42 && el <= 0.76) {
        desiredPulse = { cmd: "Attack", intervalMs: 70, dx: faceLockedTarget(a), dy: -1 };
        logOptOnce(L, "maZLoop:" + act, "maZ " + act + " -> loop el=" + el.toFixed(2));
      } else if ((act === "attackZloop" || act === "HoldposeattackZloop")) {
        var maZlDx = faceLockedTarget(a);
        if (el >= 0.35 && el <= 0.46) {
          desiredPulse = { cmd: "Attack", intervalMs: 65, dx: maZlDx, dy: -1 };
          logOptOnce(L, "maZLoopCont:" + act, "maZ cont " + act + " el=" + el.toFixed(2));
        } else if (el >= 0.48 && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(maZlDx, -1)); L._optDirSet = true; } catch (eMaZl) { }
        }
      } else if ((act === "attackZend" || act === "HoldposeattackZend") && L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
        try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); L._optDirSet = false; } catch (eMaZe) { }
      } else if ((act === "dashAtk0" || act === "dashAtk" || act === "dashAtk2" || act === "dashAtkUp0" || act === "dashAtkUp"
        || act === "dashAtkDown0" || act === "dashAtkDown" || act === "dashAtkDownA" || act === "dashAtkDownD"
        || act === "dashAtkAir0" || act === "dashAtkAir" || act === "dashAtkAir2"
        || act === "dashAtkAirUp0" || act === "dashAtkAirUp" || act === "dashAtkAirUp2"
        || act === "dashAAend" || act === "dashARend" || act === "dashend" || act === "dashendAir" || act === "dashAirend"
        || act === "dash" || act === "dash2" || act === "dashAir" || act === "dashAir2")
        && !L._maDashBigFired && hasPot(a, m, 6108)) {
        var maDbPlainDash = /^dash(Air)?2?$/.test(act);
        var maDbFastEnd = (act === "dashARend" || act === "dashend" || act === "dashendAir" || act === "dashAirend");
        var maDbMin = maDbFastEnd ? 0.02 : (maDbPlainDash ? 0.06 : 0.16);
        var maDbForce = maDbFastEnd ? 0.06 : (maDbPlainDash ? 0.12 : 0.20);
        var maDbMax = maDbPlainDash ? 0.40 : 0.65;
        if (el >= maDbMin && el <= maDbMax) {
          var maDbAir = isActorOffGround(a);
          var maDbNeedMp = hasPot(a, m, 6124) ? 30 : 50;
          var maDbCan = maDbAir ? hasPot(a, m, 6126) : (!isFinite(mp) || mp >= maDbNeedMp);
          if (maDbCan) {
            var maDbRel = relTargetToActor(a);
            if (maDbRel && maDbRel.valid && Math.abs(maDbRel.dx) <= 12.0 && Math.abs(maDbRel.dy) <= 4.0) {
              var maDbDx = faceLockedTarget(a);
              if (L._optHeld && L._optHeld.Dash) setOptInputHold(L, a, "Dash", false, 0, 0);
              var maDbTgt = maDbAir ? "attackHold" : "atkHold";
              if (el >= maDbForce) {
                var maDbVia = forceActionVia(a, maDbTgt, 2);
                if (maDbVia) {
                  L._maDashBigFired = 1;
                  logOptOnce(L, "maDashBig:" + act, "maDashBig " + act + " -> " + maDbTgt + " via=" + maDbVia + " after=" + actionNameRaw(a) + " dx=" + maDbDx + " el=" + el.toFixed(2));
                } else {
                  desiredPulse = { cmd: "Skill", intervalMs: 65, dx: maDbDx, dy: 0 };
                  logOptOnce(L, "maDashBigFail:" + act, "maDashBig fail " + act + " -> " + maDbTgt + " el=" + el.toFixed(2));
                }
              } else {
                desiredPulse = { cmd: "Skill", intervalMs: 65, dx: maDbDx, dy: 0 };
                logOptOnce(L, "maDashBigP:" + act, "maDashBig pulse " + act + " air=" + (maDbAir ? 1 : 0) + " el=" + el.toFixed(2));
              }
            }
          }
        }
      } else if (act === "Holdpose") {
        if (!L._maPoseStartMs) L._maPoseStartMs = nowMs();
        var maPDx = faceLockedTarget(a);
        if (el < 0.56) {
          desiredHold = { cmd: "Attack", dx: maPDx, dy: 0, noEdge: true, lpKeep: true };
          logOptOnce(L, "maPoseHold", "ma Holdpose charge hold dx=" + maPDx);
        } else if (el <= 0.72) {
          if (L._optHeld && L._optHeld.Attack) setOptInputHold(L, a, "Attack", false, 0, 0);
          var maPrVia0 = forceActionVia(a, "HoldposeRush", 5);
          if (maPrVia0) {
            logOptOnce(L, "maPoseRush0", "maPoseRush Holdpose -> HoldposeRush via=" + maPrVia0 + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Dash", intervalMs: 65, dx: maPDx, dy: 0 };
          }
        }
      } else if (act === "HoldposeLoop") {
        if (!L._maPoseStartMs) L._maPoseStartMs = nowMs();
        var maPlDx = faceLockedTarget(a);
        if ((nowMs() - L._maPoseStartMs) < 850 && el < 0.30) {
          desiredHold = { cmd: "Attack", dx: maPlDx, dy: 0, noEdge: true, lpKeep: true };
        } else {
          if (L._optHeld && L._optHeld.Attack) setOptInputHold(L, a, "Attack", false, 0, 0);
          var maPrVia = forceActionVia(a, "HoldposeRush", 5);
          if (maPrVia) {
            logOptOnce(L, "maPoseRushL", "maPoseRush HoldposeLoop -> HoldposeRush via=" + maPrVia + " el=" + el.toFixed(2) + " ms=" + Math.round(nowMs() - L._maPoseStartMs));
          } else {
            desiredPulse = { cmd: "Dash", intervalMs: 65, dx: maPlDx, dy: 0 };
          }
        }
      } else if (act === "HoldposeS" && hasPot(a, m, 6147) && el >= 0.33) {
        var maPsDx = faceLockedTarget(a);
        if (!tryChangeSkill(a, "attackZX_HPS", 2, 13) && !tryChangeSkill(a, "attackZX_HPS", 2, 2)) {
          desiredPulse = { cmd: "Skill", intervalMs: 70, dx: maPsDx, dy: 0 };
        }
        logOptOnce(L, "maPoseSFin", "ma HoldposeS -> attackZX_HPS dx=" + maPsDx);
      } else if (act === "HoldposeSLoop" && hasPot(a, m, 6123)) {
        var maPslDx = faceLockedTarget(a);
        if (!L._maHoldSStartMs) L._maHoldSStartMs = nowMs();
        if (L._maHoldSKey !== st.key) {
          L._maHoldSKey = st.key;
          L._maHoldSLoops = (L._maHoldSLoops | 0) + 1;
        }
        if ((L._maHoldSLoops | 0) < 6 && (nowMs() - L._maHoldSStartMs) < 1400 && (!isFinite(mp) || mp >= 40)) {
          desiredHold = { cmd: "Skill", dx: maPslDx, dy: 0, noEdge: true };
        }
      } else if ((act === "atkHold" || act === "aHoldLoop") && hasPot(a, m, 6125)) {
        var maAhDx = faceLockedTarget(a);
        if (!L._maAtkHoldStartMs) L._maAtkHoldStartMs = nowMs();
        if ((nowMs() - L._maAtkHoldStartMs) < 1200) {
          desiredHold = { cmd: "Skill", dx: maAhDx, dy: 0, noEdge: true };
          logOptOnce(L, "maAtkHold:" + act, "ma ultra full-charge hold act=" + act + " dx=" + maAhDx);
        } else if (maAhDx && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          try { a.Input.ForceSetMoveDir(v2ToFp2(maAhDx, 0)); L._optDirSet = true; } catch (eMaAh) { }
        }
      } else if (act === "HoldposeRush" && hasPot(a, m, 6145) && el >= 0.50) {
        var maHrDx = faceLockedTarget(a);
        var maHrVia = forceActionVia(a, "HoldposeRush2", 5);
        if (!maHrVia) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: maHrDx, dy: 0 };
        }
        logOptOnce(L, "maHr2", "ma HoldposeRush -> HoldposeRush2 via=" + (maHrVia || "pulse") + " dx=" + maHrDx);
      } else if (act === "HoldposeRush2" && el >= 0.48) {
        var maHr2Dx = faceLockedTarget(a);
        var maHr2Via = forceActionVia(a, "attack4", 1);
        if (!maHr2Via) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: maHr2Dx, dy: 0 };
        }
        logOptOnce(L, "maHr2A4", "ma HoldposeRush2 -> attack4 via=" + (maHr2Via || "pulse") + " dx=" + maHr2Dx);
      } else if (act === "rush" && hasPot(a, m, 6111) && el >= 0.30) {
        var maRDx = faceLockedTarget(a);
        if (!tryChangeSkill(a, "rush2", 5, 13) && !tryChangeSkill(a, "rush2", 5, 2)) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: maRDx, dy: 0 };
        }
        logOptOnce(L, "maRush2", "ma rush -> rush2 dx=" + maRDx);
      } else if (act === "rush2" && hasPot(a, m, 6101) && el >= 0.42) {
        var maR2Dx = faceLockedTarget(a);
        if (!tryChangeSkill(a, "attackZX", 2, 13) && !tryChangeSkill(a, "attackZX", 2, 2)) {
          desiredPulse = { cmd: "Attack", intervalMs: 70, dx: maR2Dx, dy: 0 };
        }
      } else if (act === "attackAir2" && hasPot(a, m, 6111) && el >= 0.35) {
        var maA2Rel = relTargetToActor(a);
        if (maA2Rel && maA2Rel.valid && maA2Rel.dy < 0.8 && Math.abs(maA2Rel.dx) <= 6.0) {
          var maA2Dx = faceLockedTarget(a);
          if (!tryChangeSkill(a, "fall", 4, 13) && !tryChangeSkill(a, "fall", 4, 2)) {
            desiredPulse = { cmd: "Attack", intervalMs: 70, dx: maA2Dx, dy: -1 };
          }
          logOptOnce(L, "maAir2Fall", "ma attackAir2 -> fall dx=" + maA2Dx);
        }
      }
    } else if (hid === 100501) { /* Taokaka: attackUp situational branch, attackhold/attackDhold charge-or-range end, roll/rolla->dashs->skillend, rush1..3->rush4 */
      if (act === "attackUp" && el >= 0.50 && el <= 0.72) {
        if (L._tkAtkUpKey !== st.key) {
          L._tkAtkUpKey = st.key;
          L._tkAtkUpBranch = "";
          var tkHas6336 = hasPot(a, m, 6336);
          var tkHas6337 = hasPot(a, m, 6337) && (!isFinite(mp) || mp >= 25);
          if (L._preAtkHeld && tkHas6336) {
            L._tkAtkUpBranch = "atkUpThrow";
          } else if (L._preSkillHeld && tkHas6337) {
            L._tkAtkUpBranch = "atkUpThrowS";
          } else {
            var tkAuRel = relTargetToActor(a);
            var tkAuClose = !!(tkAuRel && tkAuRel.valid && Math.abs(tkAuRel.dx) <= 3.2 && tkAuRel.dy >= -1.0 && tkAuRel.dy <= 3.5);
            if (tkAuClose && tkHas6336) L._tkAtkUpBranch = "attackUp2";
            else if (hasTaokakaBalls(a) && tkHas6337) L._tkAtkUpBranch = "atkUpThrowS";
            else if (tkHas6336) L._tkAtkUpBranch = "atkUpThrow";
            else if (tkHas6337) L._tkAtkUpBranch = "atkUpThrowS";
          }
        }
        var tkBr = L._tkAtkUpBranch;
        if (tkBr) {
          var tkAuDx = faceLockedTarget(a);
          var tkBrGrp = (tkBr === "atkUpThrowS") ? 2 : 1;
          var tkBrOk = (el >= 0.56) ? (tryChangeSkill(a, tkBr, tkBrGrp, 13) || tryChangeSkill(a, tkBr, tkBrGrp, 2)) : false;
          if (!tkBrOk) {
            if (tkBr === "attackUp2") desiredPulse = { cmd: "Attack", intervalMs: 65, dx: tkAuDx, dy: 1 };
            else if (tkBr === "atkUpThrow") desiredHold = { cmd: "Attack", dx: tkAuDx, dy: 0, noEdge: true, lpKeep: true };
            else if (tkBr === "atkUpThrowS") desiredPulse = { cmd: "Skill", intervalMs: 65, dx: tkAuDx, dy: 0 };
          }
          logOptOnce(L, "tkAtkUp:" + tkBr, "tk attackUp -> " + tkBr + " ok=" + (tkBrOk ? 1 : 0) + " dx=" + tkAuDx + " el=" + el.toFixed(2));
        }
      } else if (act === "atkUpThrow") {
        if (el < 0.90) {
          var tkUtDx = faceLockedTarget(a);
          desiredHold = { cmd: "Attack", dx: tkUtDx, dy: 0, noEdge: true, lpKeep: true };
          logOptOnce(L, "tkUtHold", "tk atkUpThrow hold Attack dx=" + tkUtDx);
        }
      } else if (act === "atkUpThrowS") {
        if (hasPot(a, m, 6336) && el < 0.95 && (!isFinite(mp) || mp > 5)) {
          var tkUtsDx = faceLockedTarget(a);
          desiredHold = { cmd: "Skill", dx: tkUtsDx, dy: 0, noEdge: true, lpKeep: true };
          logOptOnce(L, "tkUtsHold", "tk atkUpThrowS hold Skill dx=" + tkUtsDx);
        }
      } else if (act === "attackhold" || act === "attackDhold") {
        var tkIsDownH = (act === "attackDhold");
        if (!L._tkHoldStartMs) L._tkHoldStartMs = nowMs();
        if (L._tkHoldKey !== st.key) {
          L._tkHoldKey = st.key;
          L._tkHoldLoops = (L._tkHoldLoops | 0) + 1;
        }
        var tkHoldRel = relTargetToActor(a);
        var tkHoldInRange = !!(tkHoldRel && tkHoldRel.valid && (tkIsDownH
          ? (Math.abs(tkHoldRel.dx) <= 5.4 && tkHoldRel.dy >= -0.8 && tkHoldRel.dy <= 1.5)
          : (Math.abs(tkHoldRel.dx) <= 3.1 && tkHoldRel.dy >= -0.8 && tkHoldRel.dy <= 2.9)));
        var tkHas6316 = hasPot(a, m, 6316);
        var tkHoldMs = nowMs() - L._tkHoldStartMs;
        var tkHoldFull = tkHas6316
          ? (actorBuffStack(a, "1204tk_10stack") >= 20 || (L._tkHoldLoops | 0) >= 20 || tkHoldMs >= 4500)
          : (actorBuffStack(a, "1204tk") >= 3 || (L._tkHoldLoops | 0) >= 3 || tkHoldMs >= 3200);
        if (!L._tkHoldDone && (!tkHoldInRange || tkHoldFull)) {
          L._tkHoldDone = true;
          logOptOnce(L, "tkHoldEnd:" + act, "tk " + act + " end inRange=" + (tkHoldInRange ? 1 : 0) + " full=" + (tkHoldFull ? 1 : 0) + " loops=" + (L._tkHoldLoops | 0) + " ms=" + Math.round(tkHoldMs));
        }
        if (!L._tkHoldDone) {
          var tkHDx = faceLockedTarget(a);
          desiredHold = { cmd: "Attack", dx: tkHDx, dy: tkIsDownH ? -1 : 0, noEdge: true, lpKeep: false };
        } else if (tkIsDownH && el >= 0.56 && hasPot(a, m, 6305)) {
          tryChangeSkill(a, "attackDholdend", 8, 13) || tryChangeSkill(a, "attackDholdend", 8, 2);
        } else if (!tkIsDownH && el >= 0.85) {
          tryChangeSkill(a, "attackholdend", 8, 13) || tryChangeSkill(a, "attackholdend", 8, 2);
        }
      } else if (act === "downToHold" || act === "holdToDown") {
        if (!L._tkHoldDone) {
          desiredHold = { cmd: "Attack", dx: faceLockedTarget(a), dy: (act === "holdToDown") ? -1 : 0, noEdge: true, lpKeep: false };
        }
      } else if (act === "pa" || act === "padrop" || act === "pajump" || act === "paswitch") {
        L._tkFromWall = true;
        if ((L._tkRollStage | 0) < 2) L._tkRollStage = 2;
        var tkWaDx = faceLockedTarget(a);
        if (act === "pajump") {
          var tkPjOk = tryChangeSkill(a, "skillAir", 2, 13) || tryChangeSkill(a, "skillAir", 2, 2);
          if (!tkPjOk) desiredPulse = { cmd: "Skill", intervalMs: 65, dx: tkWaDx, dy: 0 };
          logOptOnce(L, "tkWallPj", "tk pajump -> skillAir ok=" + (tkPjOk ? 1 : 0) + " dx=" + tkWaDx);
        } else if (act === "paswitch") {
          if (el >= 0.12) {
            var tkPsOk = (el >= 0.16) ? (tryChangeSkill(a, "skillAir", 2, 13) || tryChangeSkill(a, "skillAir", 2, 2)) : false;
            if (!tkPsOk) desiredPulse = { cmd: "Skill", intervalMs: 65, dx: tkWaDx, dy: 0 };
            logOptOnce(L, "tkWallPs", "tk paswitch -> skillAir ok=" + (tkPsOk ? 1 : 0) + " dx=" + tkWaDx + " el=" + el.toFixed(2));
          }
        } else if (act === "padrop" || el >= 0.15) {
          var tkPaFbAt = (act === "pa") ? 0.25 : 0.12;
          var tkPaOk = (el >= tkPaFbAt) ? (tryChangeSkill(a, "skillAir", 2, 13) || tryChangeSkill(a, "skillAir", 2, 2)) : false;
          if (!tkPaOk) desiredPulse = { cmd: "Skill", intervalMs: 65, dx: tkWaDx, dy: 0 };
          logOptOnce(L, "tkWall:" + act, "tk " + act + " -> skillAir ok=" + (tkPaOk ? 1 : 0) + " dx=" + tkWaDx + " el=" + el.toFixed(2));
        }
      } else if (act === "skillAir" && L._tkFromWall) {
        faceLockedTarget(a);
      } else if (act === "roll" || act === "rolla" || act === "dashs") {
        var tkCanSpin = !isFinite(mp) || mp > 20 || (hasPot(a, m, 6311) && hasPot(a, m, 6303) && hasPot(a, m, 6309));
        var tkHas6311 = hasPot(a, m, 6311);
        var tkRRel = relTargetToActor(a);
        var tkWantEnd = false;
        var tkWantRollaStage = -1;
        var tkWantDash = false;
        if (act === "rolla") {
          if ((L._tkRollStage | 0) === 0) L._tkRollStage = 1;
          else if ((L._tkRollStage | 0) === 2) L._tkRollStage = 3;
          if (L._tkRollStage === 1) {
            if (el >= 0.20) {
              if (!tkCanSpin || !tkRRel || !tkRRel.valid || tkRRel.dist <= 1.8) tkWantEnd = true;
              else tkWantDash = true;
            }
          } else if (L._tkRollStage === 3) {
            if (el >= 0.20) tkWantEnd = true;
          } else if (L._tkRollStage >= 4) {
            tkWantEnd = true;
          }
        } else if (act === "roll") {
          if ((L._tkRollStage | 0) === 0) {
            if (!tkCanSpin) tkWantEnd = true;
            else if (tkHas6311 && (L._tkRollTries | 0) < 6) tkWantRollaStage = 1;
            else { L._tkRollStage = 1; L._tkRollTries = 0; }
          } else if (L._tkRollStage === 1) {
            if (!tkCanSpin || !tkRRel || !tkRRel.valid || tkRRel.dist <= 1.8) tkWantEnd = true;
            else tkWantDash = true;
          } else if (L._tkRollStage === 2) {
            var tkReadyR2 = true;
            if (L._tkFromWall) {
              if (!L._tkWallFlyStartMs) L._tkWallFlyStartMs = nowMs();
              var tkWMs = nowMs() - L._tkWallFlyStartMs;
              if (tkRRel && tkRRel.valid && tkRRel.dist > 2.6 && tkWMs < 450) {
                tkReadyR2 = false;
                var tkWDx = Math.abs(tkRRel.dx) > 0.15 ? (tkRRel.dx >= 0 ? 1 : -1) : ((a && num(a.Dir) >= 0) ? 1 : -1);
                try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(tkWDx, 0)); L._optDirSet = true; } } catch (eTkWm) { }
              }
            }
            if (tkReadyR2) {
              if (tkHas6311 && tkCanSpin && (L._tkRollTries | 0) < 6) tkWantRollaStage = 3;
              else tkWantEnd = true;
            }
          } else if (L._tkRollStage >= 3) {
            tkWantEnd = true;
          }
        } else if (act === "dashs") {
          if ((L._tkRollStage | 0) < 2) L._tkRollStage = 2;
          if (!L._tkDashDirX && !L._tkDashDirY && tkRRel && tkRRel.valid) {
            L._tkDashDirX = Math.abs(tkRRel.dx) > 0.15 ? (tkRRel.dx >= 0 ? 1 : -1) : ((a && num(a.Dir) >= 0) ? 1 : -1);
            var tkHas6315d = hasPot(a, m, 6315);
            L._tkDashDirY = (tkHas6315d && tkRRel.dy > 1.5) ? 1 : ((tkHas6315d && tkRRel.dy < -1.5) ? -1 : 0);
          }
          if (el < 0.08 && (L._tkDashDirX || L._tkDashDirY)) {
            try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(L._tkDashDirX, L._tkDashDirY)); L._optDirSet = true; } } catch (eTkDm) { }
          }
          if (((!tkRRel || !tkRRel.valid || tkRRel.dist <= 2.2) && el >= 0.14) || el >= 0.34) {
            if (tkHas6311 && tkCanSpin && (L._tkRollTries | 0) < 6) tkWantRollaStage = 3;
            else tkWantEnd = true;
          }
        }
        if (tkWantRollaStage >= 0) {
          var tkRaDx = faceLockedTarget(a);
          L._tkRollTries = (L._tkRollTries | 0) + 1;
          var tkRaOk = tryChangeSkill(a, "rolla", 2, 13) || tryChangeSkill(a, "rolla", 2, 2);
          if (tkRaOk) {
            L._tkRollStage = tkWantRollaStage;
            L._tkRollTries = 0;
          } else if (act !== "dashs") {
            desiredPulse = { cmd: "Attack", intervalMs: 65, dx: tkRaDx, dy: 0 };
          } else if (el >= 0.38) {
            tkWantEnd = true;
          }
          logOptOnce(L, "tkRolla:" + act + ":" + tkWantRollaStage, "tk " + act + " -> rolla(s=" + tkWantRollaStage + ") ok=" + (tkRaOk ? 1 : 0) + " dx=" + tkRaDx);
        } else if (tkWantDash) {
          var tkRDx = Math.abs(tkRRel.dx) > 0.15 ? (tkRRel.dx >= 0 ? 1 : -1) : ((a && num(a.Dir) >= 0) ? 1 : -1);
          var tkHas6315 = hasPot(a, m, 6315);
          var tkRDy = (tkHas6315 && tkRRel.dy > 1.5) ? 1 : ((tkHas6315 && tkRRel.dy < -1.5) ? -1 : 0);
          try { a.Dir = tkRDx; } catch (eTkRd) { }
          try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(tkRDx, tkRDy)); L._optDirSet = true; } } catch (eTkRm) { }
          L._tkDashDirX = tkRDx;
          L._tkDashDirY = tkRDy;
          var tkDsOk = tryChangeSkill(a, "dashs", 2, 13) || tryChangeSkill(a, "dashs", 2, 2);
          if (tkDsOk) {
            L._tkRollStage = 2;
            L._tkRollTries = 0;
          } else {
            desiredPulse = { cmd: "Dash", intervalMs: 65, dx: tkRDx, dy: tkRDy };
          }
          logOptOnce(L, "tkRollDash:" + act, "tk " + act + " -> dashs ok=" + (tkDsOk ? 1 : 0) + " dir=" + tkRDx + "," + tkRDy + " dist=" + tkRRel.dist.toFixed(2));
        }
        if (tkWantEnd) {
          L._tkRollStage = 4;
          var tkSeOk = tryChangeSkill(a, "skillend", 2, 13) || tryChangeSkill(a, "skillend", 2, 2);
          if (!tkSeOk) desiredPulse = { cmd: "Skill", intervalMs: 65, dx: 0, dy: 0 };
          logOptOnce(L, "tkSkillEnd:" + act, "tk " + act + " -> skillend ok=" + (tkSeOk ? 1 : 0) + " el=" + el.toFixed(2));
        }
      } else if (act === "attackD" || act === "attackDEX") {
        if (L._tkAtkDPrevEl >= 0.44 && el < 0.43) {
          L._tkAtkDCount = (L._tkAtkDCount | 0) + 1;
        }
        L._tkAtkDPrevEl = el;
        var tkAdMin = (act === "attackDEX") ? 0.46 : 0.50;
        var tkAdRel = relTargetToActor(a);
        var tkAdInRange = !!(tkAdRel && tkAdRel.valid && Math.abs(tkAdRel.dx) <= 4.0 && tkAdRel.dy >= -1.5 && tkAdRel.dy <= 3.0);
        if ((L._tkAtkDCount | 0) < 3 && tkAdInRange && el >= tkAdMin && el <= 0.68) {
          var tkAdDx = faceLockedTarget(a);
          if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(tkAdDx || 0, -1)); L._optDirSet = true; } catch (eTkAdM) { }
          }
          if (el >= 0.58 && act === "attackDEX") {
            var tkAdFb = tryChangeSkill(a, "attackDEX", 1, 13) || tryChangeSkill(a, "attackDEX", 1, 2);
            if (tkAdFb) {
              L._tkAtkDCount = (L._tkAtkDCount | 0) + 1;
              L._tkAtkDPrevEl = 0;
              logOptOnce(L, "tkAtkDFb:" + L._tkAtkDCount, "tk attackDEX fb n=" + L._tkAtkDCount);
            } else {
              desiredPulse = { cmd: "Attack", intervalMs: 65, dx: tkAdDx, dy: -1 };
            }
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 65, dx: tkAdDx, dy: -1 };
            logOptOnce(L, "tkAtkD:" + (L._tkAtkDCount | 0), "tk " + act + " repeat n=" + ((L._tkAtkDCount | 0) + 1) + "/3 dx=" + tkAdDx + " el=" + el.toFixed(2));
          }
        } else if ((L._tkAtkDCount | 0) >= 3 || !tkAdInRange) {
          if (L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); L._optDirSet = false; } catch (eTkAd0) { }
          }
        }
      } else if (act === "rush1" || act === "rush2" || act === "rush3") {
        if (L._tkRushKey !== st.key) {
          L._tkRushKey = st.key;
          L._tkRushCount = (L._tkRushCount | 0) + 1;
        }
        var tkRuDx = faceLockedTarget(a);
        var tkHas6326 = hasPot(a, m, 6326);
        var tkRuMinEl = (act === "rush1") ? 0.25 : 0.15;
        var tkRuForceEl = (act === "rush1") ? 0.32 : 0.22;
        if (tkHas6326 && (L._tkRushCount | 0) >= 4) {
          if (el >= tkRuMinEl) {
            var tkR4Ok = (el >= tkRuForceEl && hasPot(a, m, 6304)) ? (tryChangeSkill(a, "rush4", 6, 13) || tryChangeSkill(a, "rush4", 6, 2)) : false;
            if (tkR4Ok) {
              if (L._optHeld && L._optHeld.Attack) setOptInputHold(L, a, "Attack", false, 0, 0);
            } else {
              desiredHold = { cmd: "Attack", dx: tkRuDx, dy: 0, noEdge: true, lpKeep: true };
            }
            logOptOnce(L, "tkRush4:" + act, "tk " + act + " -> rush4 n=" + (L._tkRushCount | 0) + " ok=" + (tkR4Ok ? 1 : 0));
          }
        } else if (el >= tkRuMinEl) {
          var tkR4Ok2 = (!tkHas6326 && act === "rush3" && el >= tkRuForceEl && hasPot(a, m, 6304))
            ? (tryChangeSkill(a, "rush4", 6, 13) || tryChangeSkill(a, "rush4", 6, 2)) : false;
          if (tkR4Ok2) {
            if (L._optHeld && L._optHeld.Attack) setOptInputHold(L, a, "Attack", false, 0, 0);
            logOptOnce(L, "tkRush4No6326", "tk rush3 -> rush4 ok=1");
          } else {
            desiredPulse = { cmd: "Attack", intervalMs: 65, dx: tkRuDx, dy: 0 };
          }
        }
      }
    } else if (hid === 103701) {
      /* Icey: 6508 charge release, 6503 摧钢 / 3-hit 荡漾, Sheathe position choice + GP parry follow,
       * Resonance 3-wave slash + prepare_end exit, 6523 shield hold, skill2 no-swap. */
      var IC_CHG = {
        attack_combo_1i: { minEl: 0.34, skipPast: 0.40, maxMs: 460 },
        attack_combo_2i: { minEl: 0.09, skipPast: 0.20, maxMs: 220 },
        attack_combo_2ii: { minEl: 0.635, skipPast: 0.80, maxMs: 760 },
        attack_combo_3i: { minEl: 0.23, skipPast: 0.30, maxMs: 360 },
        attack_combo_4i: { minEl: 0.20, skipPast: 0.25, maxMs: 340 },
        attackAir_combo_1i: { minEl: 0.16, skipPast: 0.20, maxMs: 280 },
        attackAir_combo_2i: { minEl: 0.15, skipPast: 0.20, maxMs: 280 },
        attackAir_combo_2ii: { minEl: 0.09, skipPast: 0.20, maxMs: 220 },
        attackAir_combo_3i: { minEl: 0.09, skipPast: 0.20, maxMs: 220 }
      };
      var icChg = IC_CHG[act];
      if (act !== "slash" && act !== "slashAir") L._icSlashPrevEl = -1;
      if (icChg) {
        if (L._preSkillHeld && hasPot(a, m, 6508) && (!isFinite(mp) || mp >= 25)) {
          var icStarts = L._icChgStartByAct || (L._icChgStartByAct = {});
          var icDones = L._icChgDoneActs || (L._icChgDoneActs = {});
          if (!icStarts[act]) icStarts[act] = nowMs();
          if (!icDones[act] && el < icChg.skipPast && el < icChg.minEl && (nowMs() - icStarts[act]) < icChg.maxMs) {
            faceLockedTarget(a);
            desiredHold = { cmd: "Skill", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
            logOptOnce(L, "icChg:" + act, "icey charge hold " + act + " el=" + el.toFixed(2));
          } else {
            icDones[act] = 1;
            logOptOnce(L, "icChgRel:" + act, "icey charge release " + act + " el=" + el.toFixed(2));
          }
        }
      } else if (act === "attack_i_1" || act === "attack_i_1Max") {
        if (L._preSkillHeld && act === L.startAction && hasPot(a, m, 6503) && el < 0.55) {
          faceLockedTarget(a);
          desiredHold = { cmd: "Skill", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
          logOptOnce(L, "icHoldCuigang:" + act, "icey " + act + " -> attack_i_hold");
        } else if (el >= 0.52 && el <= 0.85 && L._icRipKey !== st.key) {
          var icR2Max = hasPot(a, m, 6508) && (!isFinite(mp) || mp >= 25);
          var icR2 = icR2Max ? "attack_i_2Max" : "attack_i_2";
          var icR2Alt = icR2Max ? "attack_i_2" : "";
          faceLockedTarget(a);
          if (tryChangeSkill(a, icR2, 2, 13) || (icR2Alt && tryChangeSkill(a, icR2Alt, 2, 13)) ||
              tryChangeSkill(a, icR2, 2, 2) || (icR2Alt && tryChangeSkill(a, icR2Alt, 2, 2))) {
            L._icRipKey = st.key;
            logOptOnce(L, "icRip2:" + act, "icey " + act + " -> " + icR2 + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 75, dx: 0, dy: 0 };
          }
        }
      } else if (act === "attack_i_2" || act === "attack_i_2Max") {
        if (hasPot(a, m, 6510) && el >= 0.55 && el <= 1.05 && L._icRipKey !== st.key) {
          var icR3Max = hasPot(a, m, 6508) && (!isFinite(mp) || mp >= 25);
          var icR3 = icR3Max ? "attack_i_3Max" : "attack_i_3";
          var icR3Alt = icR3Max ? "attack_i_3" : "";
          faceLockedTarget(a);
          if (tryChangeSkill(a, icR3, 2, 13) || (icR3Alt && tryChangeSkill(a, icR3Alt, 2, 13)) ||
              tryChangeSkill(a, icR3, 2, 2) || (icR3Alt && tryChangeSkill(a, icR3Alt, 2, 2))) {
            L._icRipKey = st.key;
            logOptOnce(L, "icRip3:" + act, "icey " + act + " -> " + icR3 + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 75, dx: 0, dy: 0 };
          }
        }
      } else if (act === "attackAir_i_1" || act === "attackAir_i_1Max") {
        if (el >= 0.42 && el <= 0.72 && L._icRipKey !== st.key) {
          var icAr2Max = hasPot(a, m, 6508) && (!isFinite(mp) || mp >= 25);
          var icAr2 = icAr2Max ? "attackAir_i_2Max" : "attackAir_i_2";
          var icAr2Alt = icAr2Max ? "attackAir_i_2" : "";
          faceLockedTarget(a);
          if (tryChangeSkill(a, icAr2, 2, 13) || (icAr2Alt && tryChangeSkill(a, icAr2Alt, 2, 13)) ||
              tryChangeSkill(a, icAr2, 2, 2) || (icAr2Alt && tryChangeSkill(a, icAr2Alt, 2, 2))) {
            L._icRipKey = st.key;
            logOptOnce(L, "icAirRip2:" + act, "icey " + act + " -> " + icAr2 + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 75, dx: 0, dy: 0 };
          }
        }
      } else if (act === "attackAir_i_2" || act === "attackAir_i_2Max") {
        if (hasPot(a, m, 6510) && el >= 0.55 && el <= 0.90 && L._icRipKey !== st.key) {
          var icAr3Max = hasPot(a, m, 6508) && (!isFinite(mp) || mp >= 25);
          var icAr3 = icAr3Max ? "attackAir_i_3Max" : "attackAir_i_3";
          var icAr3Alt = icAr3Max ? "attackAir_i_3" : "";
          faceLockedTarget(a);
          if (tryChangeSkill(a, icAr3, 2, 13) || (icAr3Alt && tryChangeSkill(a, icAr3Alt, 2, 13)) ||
              tryChangeSkill(a, icAr3, 2, 2) || (icAr3Alt && tryChangeSkill(a, icAr3Alt, 2, 2))) {
            L._icRipKey = st.key;
            logOptOnce(L, "icAirRip3:" + act, "icey " + act + " -> " + icAr3 + " el=" + el.toFixed(2));
          } else {
            desiredPulse = { cmd: "Skill", intervalMs: 75, dx: 0, dy: 0 };
          }
        }
      } else if (act === "Sheathe_loop" || act === "Sheathe_loopAir") {
        var icRel = relTargetToActor(a);
        if (!icRel || !icRel.valid) {
          desiredPulse = { cmd: "Summon", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icSheatheExit:nolock", "icey " + act + " -> Summon (no target)");
        } else if (Math.abs(icRel.dx) <= 4.0 && icRel.dy >= -1.5 && icRel.dy <= 4.5) {
          faceLockedTarget(a);
          desiredPulse = { cmd: "Attack", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icSheathe:mpblade", "icey " + act + " -> mpblade dx=" + icRel.dx.toFixed(2) + " dy=" + icRel.dy.toFixed(2));
        } else if (Math.abs(icRel.dx) <= 10.5 && Math.abs(icRel.dy) <= 3.5) {
          faceLockedTarget(a);
          desiredPulse = { cmd: "Skill", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icSheathe:GP", "icey " + act + " -> GP dx=" + icRel.dx.toFixed(2) + " dy=" + icRel.dy.toFixed(2) + " mp=" + (isFinite(mp) ? mp.toFixed(0) : "NaN"));
        } else {
          desiredPulse = { cmd: "Summon", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icSheatheExit:far", "icey " + act + " -> Summon (far dx=" + icRel.dx.toFixed(2) + " dy=" + icRel.dy.toFixed(2) + ")");
        }
      } else if (act === "GP" || act === "GPAir" || act === "GP_weak" || act === "GPAir_weak") {
        var icGpEnd = (act === "GPAir_weak") ? 0.80 : 0.90;
        if (actorBuffStack(a, "skill_times2") > 0 &&
            hasPot(a, m, 6520) && hasPot(a, m, 6521) && hasPot(a, m, 6527) &&
            el >= 0.26 && el <= icGpEnd &&
            L._icGpFollowKey !== st.key && (L._icGpFollowCount | 0) < 3) {
          var icGpP = L._optPulse && L._optPulse.Skill;
          if (!icGpP || (nowMs() - icGpP.ms) >= 60) {
            faceLockedTarget(a);
            L._icGpFollowKey = st.key;
            L._icGpFollowCount = (L._icGpFollowCount | 0) + 1;
            desiredPulse = { cmd: "Skill", intervalMs: 60, dx: 0, dy: 0 };
            logOptOnce(L, "icGpFollow:" + L._icGpFollowCount, "icey " + act + " parry follow #" + L._icGpFollowCount);
          }
        }
      } else if (act === "slash" || act === "slashAir") {
        if (L._icSlashKey !== st.key || (L._icSlashPrevEl >= 0.35 && el < 0.25)) {
          L._icSlashKey = st.key;
          L._icSlashCount = (L._icSlashCount | 0) + 1;
        }
        L._icSlashPrevEl = el;
        L.maxMs = Math.max(L.maxMs || 0, 5000);
        L.maxFrames = Math.max(L.maxFrames || 0, 360);
        if ((L._icSlashCount | 0) < 3 && (!isFinite(mp) || mp >= 25) &&
            hasPot(a, m, 6510) && hasPot(a, m, 6521) && el >= 0.42) {
          faceLockedTarget(a);
          desiredPulse = { cmd: "Attack", intervalMs: 75, dx: 0, dy: 0 };
          logOptOnce(L, "icSlashChain:" + (L._icSlashCount | 0), "icey " + act + " chain after #" + (L._icSlashCount | 0));
        }
      } else if (act === "prepare" || act === "prepareAir") {
        L.maxMs = Math.max(L.maxMs || 0, 5000);
        L.maxFrames = Math.max(L.maxFrames || 0, 360);
      } else if (act === "prepare_loop" || act === "prepare_loopAir") {
        L.maxMs = Math.max(L.maxMs || 0, 5000);
        L.maxFrames = Math.max(L.maxFrames || 0, 360);
        if (actorBuffStack(a, "icey_cut_again") > 0) {
          logOptOnce(L, "icPrepCutAgain", "icey " + act + " skip (icey_cut_again)");
        } else if ((L._icSlashCount | 0) < 3 && (!isFinite(mp) || mp >= 25)) {
          faceLockedTarget(a);
          desiredPulse = { cmd: "Attack", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icPrepSlash:" + (L._icSlashCount | 0), "icey " + act + " -> slash next=#" + ((L._icSlashCount | 0) + 1));
        } else if (!L._icExcDetonateTried && hasIceyExcutionMarkOnTarget(a) && tryIceyPreExitExcution(L, a, m, true)) {
          return;
        } else {
          desiredPulse = { cmd: "Summon", intervalMs: 85, dx: 0, dy: 0 };
          logOptOnce(L, "icPrepEnd:" + (L._icSlashCount | 0), "icey " + act + " -> prepare_end count=" + (L._icSlashCount | 0) + " mp=" + (isFinite(mp) ? mp.toFixed(0) : "NaN"));
        }
      } else if (act === "excution_prepare" || act === "excution_prepare_air") {
        if (L._icExcDetonateTried) {
          /* Pre-exit mark detonation: ensure Summon is released so SW[1] (NotPressing) fires IceyCheckExcution(). */
          try {
            var icExInp = a && a.Input;
            var icExSt = (icExInp && typeof icExInp.GetCmdStatus === "function") ? icExInp.GetCmdStatus(resolveInputCmd("Summon")) : null;
            if (icExSt && icExSt.Pressing) {
              sendOptInput(L, a, "Summon", false, 0, 0, false);
              if (L._optHeld) L._optHeld.Summon = false;
              logOptOnce(L, "icExcRel:" + act, "icey " + act + " released Summon (detonate)");
            }
          } catch (eIcEx) { }
        } else if (L._preSummonHeld && act === L.startAction && hasPot(a, m, 6523) && el < 0.38) {
          faceLockedTarget(a);
          desiredHold = { cmd: "Summon", dx: 0, dy: 0, realHold: true, lpKeep: true, lpMax: 0.72 };
          logOptOnce(L, "icShieldHold:" + act, "icey " + act + " -> shield hold");
        }
      } else if (act === "skill2" || act === "skill2Air") {
        /* Actively ensure Skill is released so skill2_back* position swap never triggers. */
        try {
          var icSkInp = a && a.Input;
          var icSkSt = (icSkInp && typeof icSkInp.GetCmdStatus === "function") ? icSkInp.GetCmdStatus(resolveInputCmd("Skill")) : null;
          if (icSkSt && icSkSt.Pressing) {
            sendOptInput(L, a, "Skill", false, 0, 0, false);
            if (L._optHeld) L._optHeld.Skill = false;
            logOptOnce(L, "icSk2Rel:" + act, "icey " + act + " released Skill (no swap)");
          }
        } catch (eIcSk2) { }
      }
      if (!desiredHold && !desiredPulse && !L._icExcDetonateTried) {
        /* Cancel dead trailing recovery frames directly into excution_prepare* when target carries icey_excution_ok. */
        var IC_EXC_CANCEL_EL = {
          prepare_end: 0.20, prepare_endAir: 0.20,
          Sheathe_end: 0.12, Sheathe_endAir: 0.12,
          attack_combo_1i: 0.54, attack_combo_2ii: 0.88, attack_combo_3i: 0.56, attack_combo_4i: 0.45,
          attackAir_combo_1i: 0.46, attackAir_combo_2ii: 0.42, attackAir_combo_3i: 0.60,
          attack_i_3: 0.62, attack_i_3Max: 0.62, attackAir_i_3: 0.80, attackAir_i_3Max: 0.80,
          attack_i_hold: 0.52, attack_i_holdUltra: 0.52, attack_i_hold_x: 0.52,
          mpblade: 0.32, mpbladeAir: 0.36,
          GP: 0.34, GP_weak: 0.34, GPAir: 0.34, GPAir_weak: 0.34,
          cut: 0.72, cutAir: 0.72,
          shield: 0.38, shield_air: 0.38,
          skill1_end: 0.42, skill2: 0.42, skill2Air: 0.42,
          attack_down_1_end: 0.35, sp3Air: 0.18
        };
        var icExcMinEl = IC_EXC_CANCEL_EL[act];
        if (icExcMinEl === undefined && (act === "attack_combo_2i" || act === "attackAir_combo_2i") && !hasPot(a, m, 6507)) {
          icExcMinEl = 0.50;
        } else if (icExcMinEl === undefined && (act === "attack_i_2" || act === "attack_i_2Max" || act === "attackAir_i_2" || act === "attackAir_i_2Max") && !hasPot(a, m, 6510)) {
          icExcMinEl = 0.58;
        }
        var icGpPending = (act === "GP" || act === "GPAir" || act === "GP_weak" || act === "GPAir_weak")
          && actorBuffStack(a, "skill_times2") > 0 && hasPot(a, m, 6520) && hasPot(a, m, 6521) && hasPot(a, m, 6527)
          && (L._icGpFollowCount | 0) < 3 && L._icGpFollowKey !== st.key;
        if (icExcMinEl !== undefined && !icGpPending && el >= icExcMinEl && !evalDeriveRule(L, a, m, act, el, mp)) {
          if (tryIceyPreExitExcution(L, a, m, true)) return;
        }
      }
    }

    if (!desiredHold && !desiredPulse) {
      var dr = evalDeriveRule(L, a, m, act, el, mp);
      if (dr) {
        var rr = dr.rule;
        var pDx = rr.dx || 0;
        if (rr.turnToTarget) {
          var relDr = relTargetToActor(a);
          if (relDr && relDr.valid && Math.abs(relDr.dx) > 0.15) {
            var td = relDr.dx >= 0 ? 1 : -1;
            try { a.Dir = td; } catch (eTd) { }
            pDx = td;
          }
        }
        desiredPulse = {
          cmd: rr.cmds[0],
          cmds: rr.cmds,
          intervalMs: rr.intervalMs || 90,
          dx: pDx,
          dy: rr.dy || 0,
          onceKey: rr.onceKey || null
        };
        logOptOnce(L, "derive:" + act + ":" + dr.idx, "derive act=" + act + " cmds=" + rr.cmds.join("+") + " dx=" + pDx + " dy=" + (rr.dy || 0) + " pot=" + (rr.pot || 0) + " el=" + el.toFixed(2));
      }
    }

    var held = L._optHeld || (L._optHeld = {});
    var pulse = L._optPulse || (L._optPulse = {});
    var allCmds = ["Attack", "Skill", "Summon", "Dash", "Jump"];
    var clk = nowMs();
    var pCmdSet = {};
    if (desiredPulse) {
      var pArr = desiredPulse.cmds || [desiredPulse.cmd];
      for (var pi = 0; pi < pArr.length; pi++) pCmdSet[pArr[pi]] = 1;
    }
    var wantPulseFire = false;
    if (desiredPulse) {
      var pLead = (desiredPulse.cmds && desiredPulse.cmds.length > 1) ? desiredPulse.cmds.join("+") : desiredPulse.cmd;
      var pRec = pulse[pLead] || { ms: 0, f: -999 };
      var fStep = Math.max(2, Math.round((desiredPulse.intervalMs || 120) / 16));
      var anyHeldP = false;
      for (var pk in pCmdSet) { if (held[pk]) anyHeldP = true; }
      if (!anyHeldP && ((clk - pRec.ms) >= (desiredPulse.intervalMs || 120) || (C.frames - pRec.f) >= fStep)) {
        wantPulseFire = true;
        pulse[pLead] = { ms: clk, f: C.frames };
        if (desiredPulse.onceFlag) L[desiredPulse.onceFlag] = true;
        if (desiredPulse.onceKey) { (L._optOnceFired = L._optOnceFired || {})[desiredPulse.onceKey] = 1; }
      }
    }
    for (var ci = 0; ci < allCmds.length; ci++) {
      var k = allCmds[ci];
      if (desiredHold && desiredHold.cmd === k) {
        if (desiredHold.realHold) {
          var rhInp = a && a.Input;
          var rhNeed = !held[k];
          if (!rhNeed && rhInp && typeof rhInp.GetCmdStatus === "function") {
            try {
              var rhSt = rhInp.GetCmdStatus(resolveInputCmd(k));
              if (!rhSt || !rhSt.Pressing) rhNeed = true;
            } catch (eRh) { }
          }
          if (rhNeed) {
            held[k] = true;
            sendOptInput(L, a, k, true, desiredHold.dx, desiredHold.dy, true, true);
          } else if (rhInp && (desiredHold.dx || desiredHold.dy || L._optDirSet) && typeof rhInp.ForceSetMoveDir === "function") {
            try { rhInp.ForceSetMoveDir(v2ToFp2(desiredHold.dx || 0, desiredHold.dy || 0)); L._optDirSet = !!(desiredHold.dx || desiredHold.dy); } catch (eRhMd) { }
          }
          if (desiredHold.lpKeep && rhInp && typeof rhInp.GetCmdStatus === "function" && a && a.Time !== undefined) {
            try {
              var rhStLp = rhInp.GetCmdStatus(resolveInputCmd(k));
              if (rhStLp) {
                rhStLp.Pressing = true;
                if (rhStLp.PressInputSatisfied !== undefined) rhStLp.PressInputSatisfied = false;
                var rhNow = fp(a.Time), rhTs = fp(rhStLp.LastPressTimeStamp);
                var rhDur = rhNow - rhTs;
                var rhMax = desiredHold.lpMax || 0.90;
                if (!isFinite(rhDur) || rhDur < 0.32 || rhDur > rhMax) {
                  rhStLp.LastPressTimeStamp = f2(Math.max(0, rhNow - (rhMax < 0.80 ? 0.45 : 0.5)));
                }
              }
            } catch (eRhLp) { }
          }
        } else {
          setOptInputHold(L, a, k, true, desiredHold.dx, desiredHold.dy, !!desiredHold.noEdge, !!desiredHold.lpKeep);
        }
      } else if (desiredHold2 && desiredHold2.cmd === k) {
        setOptInputHold(L, a, k, true, desiredHold2.dx, desiredHold2.dy, !!desiredHold2.noEdge, !!desiredHold2.lpKeep);
      } else if (pCmdSet[k]) {
        if (held[k]) {
          setOptInputHold(L, a, k, false, 0, 0);
        } else if (wantPulseFire) {
          setOptInputHold(L, a, k, true, desiredPulse.dx, desiredPulse.dy);
        }
      } else if (held[k]) {
        setOptInputHold(L, a, k, false, 0, 0);
      }
    }
    /* Post-apply: keep Platinum / Cells steering direction alive even on pulse-release ticks. */
    if (hid === 101801 && ptSteerDir) {
      try {
        if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          a.Input.ForceSetMoveDir(v2ToFp2(ptSteerDir.dx || 0, ptSteerDir.dy || 0));
          L._optDirSet = !!(ptSteerDir.dx || ptSteerDir.dy);
        }
      } catch (ePtSd) { }
    } else if (hid === 103801 && clSteerDir) {
      try {
        if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
          a.Input.ForceSetMoveDir(v2ToFp2(clSteerDir.dx || 0, clSteerDir.dy || 0));
          L._optDirSet = !!(clSteerDir.dx || clSteerDir.dy);
        }
      } catch (eClSd) { }
    }
    /* Post-apply: ensure Hazama Ultra0 / skillup LongPressing window [0.3..1.0] holds true immediately */
    if (hid === 101401 && ((act === "Ultra0" && el >= 0.45) || act === "skillup" || act === "skillupAir") && desiredHold && desiredHold.cmd === "Skill") {
      try {
        var hzStPost = a && a.Input && typeof a.Input.GetCmdStatus === "function"
          ? a.Input.GetCmdStatus(resolveInputCmd("Skill")) : null;
        if (hzStPost && hzStPost.LastPressTimeStamp !== undefined && a.Time !== undefined) {
          var hzTNow = fp(a.Time);
          var hzDur = hzTNow - fp(hzStPost.LastPressTimeStamp);
          var hzIsSu = (act === "skillup" || act === "skillupAir");
          if (hzIsSu) {
            hzStPost.Pressing = true;
            if (hzStPost.PressInputSatisfied !== undefined) hzStPost.PressInputSatisfied = false;
          }
          if (!isFinite(hzDur) || hzDur < 0.35 || (hzIsSu && hzDur > 0.90)) {
            hzStPost.LastPressTimeStamp = f2(Math.max(0, hzTNow - 0.5));
            hzDur = hzTNow - fp(hzStPost.LastPressTimeStamp);
            logOptOnce(L, "hzPostLP:" + act, "hz post-LP " + act + " el=" + el.toFixed(2) + " dur=" + hzDur.toFixed(2));
          }
          if (hzIsSu && el >= 0.35) {
            logOptOnce(L, "hzSuDiag:" + act, "hz suDiag " + act + " el=" + el.toFixed(2)
              + " dur=" + hzDur.toFixed(2)
              + " p=" + (hzStPost.Pressing ? 1 : 0)
              + " sat=" + (hzStPost.PressInputSatisfied ? 1 : 0)
              + " mp=" + (isFinite(mp) ? Math.round(mp) : "?")
              + " pots=" + (hasPot(a, m, 6611) ? 1 : 0) + (hasPot(a, m, 6614) ? 1 : 0) + (hasPot(a, m, 6622) ? 1 : 0) + (hasPot(a, m, 6608) ? 1 : 0));
          }
        }
      } catch (eHzPost) { }
    }
  }

  /* --------------------------------------------------- linger lifecycle */
  function findLingerIndex(m) {
    if (!m) return -1;
    for (var i = 0; i < C.lingers.length; i++) {
      var L = C.lingers[i];
      if (L && (L.member === m || (L.slot === m.idx && L.actor === m.actor))) return i;
    }
    return -1;
  }

  function cleanupLingerVisualAndInput(a, L) {
    if (L && L.dashAttackSent) {
      try { sendOptInput(L, a, "Attack", false, 0, 0, false, false); } catch (eDa) { }
      L.dashAttackSent = false;
    }
    if (L && L.dashHeld) {
      try { sendOptInput(L, a, "Dash", false, 0, 0, false, false); } catch (eDh) { }
      L.dashHeld = false;
    }
    if (L) releaseAllOptInputs(L, a);
    /* Always reset virtual moveDir & clear any leftover forced pull velocity when handing actor back. */
    if (L && L._hzPullForceMove && a && a.ActorPosition && typeof a.ActorPosition.ForceSetCurrentPhysicsVelocity === "function") {
      try { a.ActorPosition.ForceSetCurrentPhysicsVelocity(v2ToFp2(0, 0)); } catch (eClrPv) { }
      L._hzPullForceMove = false;
    }
    try {
      if (a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
        a.Input.ForceSetMoveDir(v2ToFp2(0, 0));
      }
    } catch (eClrMdAll) { }
    if (L) L._optDirSet = false;
    try {
      if (a && a.ActorTimingCtrl && typeof a.ActorTimingCtrl.SetHurtFreeze === "function") {
        a.ActorTimingCtrl.SetHurtFreeze(f2(0), f2(0));
      }
    } catch (eHf) { }
    setActorAlphaSafe(a, 1);
    setInputBlocked(a, false);
  }

  function playDeadDissolveVfx(battle, a, pos) {
    try {
      var sc = battle && battle.BattleScene;
      if (!sc || typeof sc.StartSceneEffect !== "function") return false;
      var p2 = null;
      try {
        var bp = CS.GamePlay && CS.GamePlay.ActorBindPos ? CS.GamePlay.ActorBindPos.Center : 0;
        var fpPos = (a && typeof a.GetGlobalPosByBindPosType === "function") ? a.GetGlobalPosByBindPosType(bp) : null;
        var fp2Vec = fpFn("Fp2ToVector2");
        if (fpPos && fp2Vec) p2 = fp2Vec(fpPos);
      } catch (eBp) { p2 = null; }
      if (!p2 && pos && isFinite(pos.x) && isFinite(pos.y)) {
        p2 = (CS.UnityEngine && CS.UnityEngine.Vector2)
          ? new CS.UnityEngine.Vector2(pos.x, pos.y + 0.8)
          : { x: pos.x, y: pos.y + 0.8 };
      }
      if (!p2) return false;
      var one = (CS.UnityEngine && CS.UnityEngine.Vector2 && CS.UnityEngine.Vector2.one) ? CS.UnityEngine.Vector2.one : { x: 1, y: 1 };
      sc.StartSceneEffect("Common/dead_012", p2, one);
      return true;
    } catch (eDv) { return false; }
  }

  function endLingerAt(idx, reason) {
    var L = C.lingers[idx];
    if (!L) return;
    C.lingers.splice(idx, 1);
    var m = L.member, a = L.actor || (m && m.actor);
    var pos = actorWorldPos(a) || L.lastPos;
    cleanupLingerVisualAndInput(a, L);
    if (L.id === 102201 && a && a.Grab) {
      try {
        if (a.Grab.IsGrabbing || (a.Grab.Grabbings && num(a.Grab.Grabbings.Count) > 0)) {
          if (typeof a.Grab.Clear === "function") a.Grab.Clear();
          log("linger end clear grab slot=" + L.slot + " id=" + L.id + " reason=" + reason);
        }
      } catch (eEndGb) { }
    }
    try {
      var btEnd = S && S.battle;
      var tcEnd = (btEnd && btEnd.BattleTimeControl) || (CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur && CS.GamePlay.BattleBase.Cur.BattleTimeControl) || null;
      var tcCur = (tcEnd && typeof tcEnd.GetCurTimeScale === "function") ? fp(tcEnd.GetCurTimeScale()) : 1;
      var bTs = (btEnd && btEnd.TimeScale !== undefined) ? num(btEnd.TimeScale) : 1;
      var uTs = (CS.UnityEngine && CS.UnityEngine.Time && typeof CS.UnityEngine.Time.timeScale === "number") ? CS.UnityEngine.Time.timeScale : 1;
      if ((isFinite(tcCur) && tcCur < 0.99) || (isFinite(bTs) && bTs < 0.99) || (isFinite(uTs) && uTs < 0.99)) {
        var slowAgo = (C.lastSlowMs > 0) ? Math.round(nowMs() - C.lastSlowMs) : 99999;
        var didResetTc = false;
        if (L.id === 100201 && tcEnd && isFinite(tcCur) && tcCur < 0.99 && (!isTagSlowEnabled() || slowAgo > 600) && typeof tcEnd.Reset === "function") {
          tcEnd.Reset();
          didResetTc = true;
        }
        log("exit slowCheck slot=" + L.slot + " id=" + L.id + " tc=" + tcCur.toFixed(2) + " bTs=" + bTs.toFixed(2) + " uTs=" + uTs.toFixed(2) + " slowAgo=" + slowAgo + "ms reset=" + (didResetTc ? 1 : 0));
      }
    } catch (eTc) { }
    if (L.kind !== "dead" && pos && reason !== "room" && reason !== "external") {
      playVanishVfx(S.battle, pos.x, pos.y, a);
    }
    if (reason !== "reenter") {
      sqDeactivate(m, L.kind === "dead" ? "dead-end" : "deferred");
      if (L.kind === "assist" && reason !== "room") {
        try {
          var sqT = (G.__lsSquad && G.__lsSquad.__t) || S.__t;
          if (sqT && typeof sqT.startAssistCd === "function") sqT.startAssistCd(m, reason);
        } catch (eAcd) { }
      }
    }
    var endName = "", endType = "";
    try {
      if (a && a.ActionMgr) {
        endName = String(a.ActionMgr.CurrentActionName || "");
        endType = String(a.ActionMgr.CurrentActionType);
      }
    } catch (eEnd) { }
    C.finishes++;
    log("linger end slot=" + L.slot + " id=" + L.id + " reason=" + reason +
        " frames=" + (C.frames - L.startFrame) +
        " endAction=" + endName + "(" + endType + ")" +
        (pos ? " pos=" + pos.x.toFixed(2) + "," + pos.y.toFixed(2) : ""));
  }

  function reclaim(m, reason) {
    var idx = findLingerIndex(m);
    if (idx >= 0) {
      var L = C.lingers[idx];
      C.lingers.splice(idx, 1);
      cleanupLingerVisualAndInput(L.actor || (m && m.actor), L);
      log("linger reclaim slot=" + L.slot + " id=" + L.id + " reason=" + (reason || "reenter"));
      return true;
    }
    if (m && m.actor) cleanupLingerVisualAndInput(m.actor);
    return false;
  }

  function stopPhaseVfxEntry(pr) {
    if (!pr) return;
    if (pr.vfxHandle) {
      try {
        if (typeof pr.vfxHandle.StopEffect === "function") pr.vfxHandle.StopEffect(true, false);
        else if (typeof pr.vfxHandle.SetEffectState === "function") pr.vfxHandle.SetEffectState(false);
      } catch (eSh) { }
    }
    if (pr.vfxName && pr.actor && pr.actor.EffectMgr && typeof pr.actor.EffectMgr.StopEffect === "function") {
      try { pr.actor.EffectMgr.StopEffect(pr.vfxName, true); } catch (eSe) { }
    }
    pr.vfxHandle = null;
  }

  function flushPhaseRestore() {
    if (!C.phaseRestore || !C.phaseRestore.length) return;
    for (var i = 0; i < C.phaseRestore.length; i++) {
      var pr = C.phaseRestore[i];
      if (pr && pr.actor) setActorAlphaSafe(pr.actor, pr.targetAlpha !== undefined ? pr.targetAlpha : 1);
      stopPhaseVfxEntry(pr);
    }
    C.phaseRestore.length = 0;
  }

  function flushAll(reason) {
    flushPhaseRestore();
    if (!C.lingers.length) return 0;
    var n = C.lingers.length;
    for (var i = C.lingers.length - 1; i >= 0; i--) {
      endLingerAt(i, reason || "flush");
    }
    return n;
  }

  function beginLinger(pm, battle, ctx) {
    if (!pm || !pm.actor) return false;
    reclaim(pm, "replace-linger");
    while (C.lingers.length >= MAX_LINGER_COUNT) {
      endLingerAt(0, "cap");
    }
    var a = pm.actor;
    var actionName = "", actionAutoId = 0;
    try { actionName = String(a.ActionMgr.CurrentActionName || ""); } catch (e1) { }
    try { actionAutoId = num(a.ActionMgr.ActionChangeAutoId); } catch (e2) { }

    /* Option A: keep BehitBoxes enabled so parry/guard stances (e.g. Hakumen) still detect hits,
     * while Behit_2 trigger 980001 zeroes HP/Shield damage and passive hitstun */
    try { if (a.CinemaControl) a.CinemaControl = false; } catch (eCc) { }
    try {
      /* Preserve Bullet's active grab during linger throws so enemies never detach mid-throw; cleared safely in endLingerAt. */
      if (pm.id !== 102201 && a.Grab && (a.Grab.IsGrabbing || (a.Grab.Grabbings && num(a.Grab.Grabbings.Count) > 0))) {
        if (typeof a.Grab.Clear === "function") a.Grab.Clear();
        log("linger break grab slot=" + pm.idx + " id=" + pm.id + " action=" + actionName);
      }
    } catch (eGb) { }
    try { a.StopAI(true); } catch (eAi) { }
    var preAtkHeld = false, preSkillHeld = false, preSummonHeld = false, preDirY = 0;
    try {
      var pInp0 = a && a.Input;
      if (pInp0) {
        preAtkHeld = readRawCmdHeld("Attack", pInp0);
        preSkillHeld = readRawCmdHeld("Skill", pInp0);
        preSummonHeld = readRawCmdHeld("Summon", pInp0);
        if (typeof pInp0.GetCmdStatus === "function") {
          var pStAtk0 = pInp0.GetCmdStatus(resolveInputCmd("Attack"));
          if (pStAtk0 && pStAtk0.CurDir) preDirY = fp(pStAtk0.CurDir.y);
        }
        if (Math.abs(preDirY) < 0.01 && typeof pInp0.GetMoveDirSimple === "function") {
          var mv0 = pInp0.GetMoveDirSimple();
          if (mv0) preDirY = fp(mv0.y);
        }
      }
    } catch (ePre0) { }
    setInputBlocked(a, true);
    try { if (G.__lsSquad && G.__lsSquad.__t && typeof G.__lsSquad.__t.ensureTagTriggers === "function") G.__lsSquad.__t.ensureTagTriggers(pm, "linger"); } catch (eTt) { }
    /* Protect cursed Prisoner (cells_dead_buff) from Behit_cells_dead_buff instant-death while lingering. */
    if (pm.id === 103801 && actorBuffStack(a, "cells_dead_buff") > 0) {
      try { if (a.BehitBoxMgr && typeof a.BehitBoxMgr.SetEnableBoxs === "function") a.BehitBoxMgr.SetEnableBoxs(false); pm.behitOn = 0; } catch (eClCurse) { }
      log("cells cursed linger: behit disabled slot=" + pm.idx);
    } else {
      enableBehitSafe(a, pm);
    }
    setActorAlphaSafe(a, LINGER_ALPHA);

    var hzOptOn = (pm.id === 101401 && isTagOptEnabled() && isLockAllowingOpt());
    var hzPull0 = hzOptOn && isHazamaPullingAct(actionName);
    var hzUpDown0 = (actionName === "attackD23" || actionName === "attackD3" || actionName === "attackU3" || actionName === "aU3_D3" || actionName === "aD3_chain_SP");
    var hzChain0 = hzOptOn && !hzPull0 && !hzUpDown0 && (classifyActorState(a) === "free") && hasHazamaSpChain(a);
    var pos = (ctx && ctx.pos) ? ctx.pos : actorWorldPos(a);
    var entry = {
      kind: "attack",
      member: pm,
      slot: pm.idx,
      id: pm.id,
      actor: a,
      startFrame: C.frames,
      startMs: nowMs(),
      maxFrames: (hzPull0 || hzChain0) ? 360 : (isTagOptEnabled() ? MAX_OPT_LINGER_FRAMES : MAX_LINGER_FRAMES),
      maxMs: (hzPull0 || hzChain0) ? 4500 : (isTagOptEnabled() ? MAX_OPT_LINGER_MS : MAX_LINGER_MS),
      freeStreak: 0,
      startAction: actionName,
      startAutoId: actionAutoId,
      lastPos: pos,
      _preAtkHeld: preAtkHeld,
      _preSkillHeld: preSkillHeld,
      _preSummonHeld: preSummonHeld,
      _preDirY: preDirY,
      _hzPullMode: hzPull0 || hzChain0,
      _hzPullTriggerSelf: hzChain0,
      _hzPullOrigin: hzPull0 ? "manual-pull" : (hzChain0 ? "self-tagout" : ""),
      _hzPullForceMove: false,
      _hzPullArrived: false,
      _hzPullDone: false,
      _hzAirUpCount: 0,
      _hzAirUpKey: null
    };
    initLingerOptState(entry, a);
    if (pm.id === 103101 && isTagOptEnabled() && hasPot(a, pm, 6920)
      && (actorBuffStack(a, "nt_dash_power") > 0 || actorBuffStack(a, "nt_dash_check") > 0)) {
      entry._ntChainDash = true;
    }
    if (pm.id === 100401 && actionName === "summonLoop") {
      var lcSnap = C._rcLiveChant;
      if (lcSnap && (nowMs() - (lcSnap.atMs || 0)) <= 600) {
        entry._rcChantInitSeq = String(lcSnap.seq || "");
        entry._rcChantSent = entry._rcChantInitSeq;
        entry._rcChantPaceMs = computeRachelChantPaceMs(lcSnap.firstMs || 0, lcSnap.lastMs || 0, lcSnap.count | 0);
        entry._rcChantLastKeyMs = lcSnap.lastMs || 0;
        if (lcSnap.seq) {
          log("rc chant snap seq=" + lcSnap.seq + " count=" + (lcSnap.count | 0) + " pace=" + entry._rcChantPaceMs + "ms");
        }
      }
      C._rcLiveChant = null;
    }
    if (pm.id === 101801 && actionName === "summonLoop") {
      var ptLcSnap = C._ptLiveChant;
      if (ptLcSnap && (nowMs() - (ptLcSnap.atMs || 0)) <= 600) {
        entry._ptChantInitSeq = String(ptLcSnap.seq || "");
        entry._ptChantSent = entry._ptChantInitSeq;
        entry._ptChantPaceMs = computeRachelChantPaceMs(ptLcSnap.firstMs || 0, ptLcSnap.lastMs || 0, ptLcSnap.count | 0);
        entry._ptChantLastKeyMs = ptLcSnap.lastMs || 0;
        if (ptLcSnap.seq) {
          log("pt chant snap seq=" + ptLcSnap.seq + " count=" + (ptLcSnap.count | 0) + " pace=" + entry._ptChantPaceMs + "ms");
        }
      }
      C._ptLiveChant = null;
    }
    if (pm.id === 101801 && (actionName === "moonloop" || actionName === "moonloopEX")
      && hasPot(a, pm, 5214) && isTagOptEnabled() && isLockAllowingOpt()
      && (preAtkHeld || (C._ptMoonAtkMs && (nowMs() - C._ptMoonAtkMs) <= 900))) {
      entry._ptMoonBombsActive = true;
      entry._ptMoonStartMs = nowMs();
      C._ptMoonAtkMs = 0;
      log("pt moonloop bomb-linger start slot=" + pm.idx + " act=" + actionName);
    }
    if (pm.id === 103801 && actorBuffStack(a, "cells_hover") > 0 && isTagOptEnabled() && isLockAllowingOpt()) {
      entry._clHoverActive = true;
      entry._clHoverStartMs = nowMs();
      log("cells hover linger start slot=" + pm.idx + " act=" + actionName);
    }
    if (pm.id === 103801 && isCellsTapRepeatAct(actionName) && isTagOptEnabled() && isLockAllowingOpt()
      && (preAtkHeld || (C._clTapMs && (nowMs() - C._clTapMs) <= 600))) {
      entry._clTapActive = true;
      entry._clTapCount = 0;
      entry._clTapKey = "";
      entry._clTapDirY = (Math.abs(preDirY) > 0.2) ? (preDirY > 0 ? 1 : -1) : (C._clTapDirY || 0);
      C._clTapMs = 0;
      log("cells tap-repeat start slot=" + pm.idx + " act=" + actionName + " dy=" + entry._clTapDirY);
    }
    if (hzChain0) {
      entry._hzPullTriggerSelf = true;
      entry._hzPullOrigin = "self-tagout";
      entry._hzPullStartMs = nowMs();
    } else if (hzPull0) {
      entry._hzPullStartMs = nowMs();
    }
    C.lingers.push(entry);
    if (hzPull0) log("hz pull-linger begin slot=" + pm.idx + " act=" + actionName + hzPosTag(a));
    else if (hzChain0) log("hz self-pull begin slot=" + pm.idx + " act=" + actionName + " bul=" + hazamaChainSummary(a).summary + hzPosTag(a));
    try { stepLingerOpt(entry, a, pm); } catch (eOpt0) { logOptOnce(entry, "initStepErr", "stepLingerOpt0 EXC " + eOpt0); }
    log("linger begin slot=" + pm.idx + " id=" + pm.id + " action=" + actionName +
        " auto=" + actionAutoId + " preAtk=" + (preAtkHeld ? 1 : 0) + " preSk=" + (preSkillHeld ? 1 : 0) +
        " activeLingers=" + C.lingers.length);
    return true;
  }

  function forceDeadAction(a) {
    if (!a || !a.ActionMgr) return false;
    var mgr = a.ActionMgr;
    var deadAct = "";
    try { deadAct = String(mgr.CurrentDeadAction || ""); } catch (eDn) { deadAct = ""; }
    var cands = (deadAct && deadAct !== "dead") ? [deadAct, "dead"] : ["dead"];
    try {
      var lim = mgr.m_actionChangeLimit;
      if (lim && typeof lim.Remove === "function") {
        for (var li = 0; li < cands.length; li++) {
          try { lim.Remove(cands[li]); } catch (eLr) { }
        }
      }
    } catch (eLm) { }
    for (var i = 0; i < cands.length; i++) {
      var nm = cands[i];
      if (!nm) continue;
      if (typeof mgr.ChangeAction === "function") {
        try { if (mgr.ChangeAction(nm)) return true; } catch (eC0) { }
      }
      if (CS && CS.GamePlay && CS.GamePlay.ActionChangeParams) {
        try {
          var acp = new CS.GamePlay.ActionChangeParams();
          if (typeof acp.SetZero === "function") acp.SetZero();
          acp.Name = nm;
          if (typeof mgr.ChangeActionByParams === "function" && mgr.ChangeActionByParams(acp)) return true;
          if (typeof mgr.changeActionImp === "function" && mgr.changeActionImp(acp)) return true;
        } catch (eCp) { }
      }
    }
    return false;
  }

  function beginDeadLinger(pm, battle, ctx) {
    if (!pm || !pm.actor) return false;
    reclaim(pm, "dead-linger");
    while (C.lingers.length >= MAX_LINGER_COUNT) {
      endLingerAt(0, "cap");
    }
    var a = pm.actor;
    var actionName = "", actionAutoId = 0;
    try { actionName = String(a.ActionMgr.CurrentActionName || ""); } catch (e1) { }
    try { actionAutoId = num(a.ActionMgr.ActionChangeAutoId); } catch (e2) { }

    try { a.StopAI(true); } catch (eAi) { }
    setInputBlocked(a, true);
    try { if (a.BehitBoxMgr && typeof a.BehitBoxMgr.SetEnableBoxs === "function") a.BehitBoxMgr.SetEnableBoxs(false); pm.behitOn = 0; } catch (eBh) { }
    try { if (typeof a.SetLogicActive === "function") a.SetLogicActive(true, false); } catch (eLa) { }
    try { if (typeof a.SetRenderActive === "function") a.SetRenderActive(true); } catch (eRa) { }
    setActorAlphaSafe(a, 1);

    try {
      if (classifyActorState(a) !== "dead") {
        forceDeadAction(a);
        if (a.ActionMgr) actionName = String(a.ActionMgr.CurrentActionName || actionName || "dead");
      }
    } catch (eDa) { }

    try {
      var buMod = req("GamePlay/Battle/BattleUtils");
      var BU = buMod && (buMod.default || buMod);
      if (BU && typeof BU.PlayerSelfPlayDeadAudio === "function") {
        BU.PlayerSelfPlayDeadAudio(a);
      } else {
        var auMod = req("Core/AudioUtil");
        var AU = auMod && (auMod.default || auMod);
        if (AU && typeof AU.PlaySoundByActor === "function" && a && a.ActionGroupID) {
          AU.PlaySoundByActor(a, "vo_" + String(a.ActionGroupID) + "_dead");
        }
      }
    } catch (eVo) { }

    var pos = (ctx && ctx.pos) ? ctx.pos : actorWorldPos(a);
    var initDead = (classifyActorState(a) === "dead");
    var entry = {
      kind: "dead",
      member: pm,
      slot: pm.idx,
      id: pm.id,
      actor: a,
      startFrame: C.frames,
      startMs: nowMs(),
      maxFrames: MAX_DEAD_LINGER_FRAMES,
      maxMs: MAX_DEAD_LINGER_MS,
      freeStreak: 0,
      sawDeadAnim: initDead,
      deadForceTries: 0,
      startAction: actionName,
      startAutoId: actionAutoId,
      lastPos: pos
    };
    initLingerOptState(entry, a);
    C.lingers.push(entry);
    log("dead linger begin slot=" + pm.idx + " id=" + pm.id + " action=" + actionName +
        " activeLingers=" + C.lingers.length);
    return true;
  }

  /* --------------------------------------------------- behind dash-in */
  function resolveSolidLayerMask() {
    try {
      var AD = CS && CS.GamePlay && CS.GamePlay.ActorDefine;
      var CF = CS && CS.GamePlay && CS.GamePlay.CollisionFilter;
      if (AD && typeof AD.CollisionFilterToLayerMask === "function" && CF) {
        var bits = 0;
        if (CF.Solid !== undefined) bits |= CF.Solid;
        if (CF.AirWall !== undefined) bits |= CF.AirWall;
        if (!bits) bits = 1;
        var lm = AD.CollisionFilterToLayerMask(bits);
        if (lm) return lm;
        if (CF.Solid !== undefined) {
          lm = AD.CollisionFilterToLayerMask(CF.Solid);
          if (lm) return lm;
        }
      }
    } catch (eLm) { }
    return 0;
  }
  function computeSafeBehindPos(bActor, ax, ay, dir, wantDist, aActor) {
    var d = (dir >= 0) ? 1 : -1;
    var backX = -d;
    var safeDist = wantDist;
    try {
      /* Prefer the outgoing active actor's live ActorPosition (already inside the room)
       * so the wall check never casts from a stale/inactive position on the incoming actor. */
      var ap = (aActor && aActor.ActorPosition) || (bActor && bActor.ActorPosition);
      var layerMask = resolveSolidLayerMask();
      if (ap && typeof ap.CheckCollideWithNoMove === "function" && layerMask) {
        var dirFp = v2ToFp2(backX, 0);
        var lenFp = f2(wantDist + WALL_MARGIN);
        var hit = ap.CheckCollideWithNoMove(dirFp, lenFp, layerMask, false);
        if (hit && hit.collider) {
          var hd = fp(hit.distance);
          if (isFinite(hd)) safeDist = Math.max(0, Math.min(wantDist, hd - WALL_MARGIN));
        }
      } else if (!layerMask) {
        /* Safe fallback: if LayerMask could not be resolved, stay at A's position instead of risking a wall clip. */
        safeDist = 0;
      }
    } catch (eCol) { safeDist = 0; }
    return { x: ax + backX * safeDist, y: ay, dir: d, dist: safeDist };
  }

  function clampStepFromAnchor(refActor, fx, fy, tx, ty) {
    var dx = tx - fx, dy = ty - fy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (!(dist > 0.05)) return { x: fx, y: fy };
    try {
      var ap = refActor && refActor.ActorPosition;
      var mask = resolveSolidLayerMask();
      if (ap && typeof ap.CheckCollideWithNoMove === "function" && mask) {
        var hit = ap.CheckCollideWithNoMove(v2ToFp2(dx / dist, dy / dist), f2(dist + WALL_MARGIN), mask, false);
        if (hit && hit.collider) {
          var hd = fp(hit.distance);
          if (isFinite(hd)) {
            var safe = Math.max(0, Math.min(dist, hd - WALL_MARGIN));
            return { x: fx + (dx / dist) * safe, y: fy + (dy / dist) * safe };
          }
        }
      }
    } catch (eC) { }
    return { x: tx, y: ty };
  }

  function readSpawnPhaseDur() {
    var raw = undefined;
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.spawnPhaseDur !== undefined) raw = G.__lsSquadOptsCache.spawnPhaseDur;
      else if (typeof G.__lsSquad_getOpt === "function") raw = G.__lsSquad_getOpt("spawnPhaseDur");
    } catch (e0) { }
    if (raw === undefined || raw === null || raw === "") return DEFAULT_SPAWN_PHASE_DUR;
    var n = Number(raw);
    if (!isFinite(n)) return DEFAULT_SPAWN_PHASE_DUR;
    if (n < 0) return 0;
    if (n > 0.6) return 0.6;
    return Math.round(n * 20) / 20;
  }

  function playPhaseVfx(battle, a) {
    var pos = actorWorldPos(a);
    var vfxList = (idOf(a) === 103801)
      ? ["Common/buff_633a", "Common/dodge_01"]
      : ["Role/No/no_dodge_01", "Common/dodge_01"];
    if (a && a.EffectMgr && typeof a.EffectMgr.StartEffectSimple === "function") {
      var pLocal = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(0, 0.9) : { x: 0, y: 0.9 };
      for (var i = 0; i < vfxList.length; i++) {
        try {
          var h = a.EffectMgr.StartEffectSimple(vfxList[i], pLocal);
          if (h) return { ok: true, handle: h, name: vfxList[i] };
        } catch (e0) { }
      }
    }
    if (battle && battle.BattleScene && typeof battle.BattleScene.StartSceneEffectSimple === "function" && pos) {
      var pW = (CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(pos.x, pos.y + 0.9) : { x: pos.x, y: pos.y + 0.9 };
      for (var j = 0; j < vfxList.length; j++) {
        try {
          var h2 = battle.BattleScene.StartSceneEffectSimple(vfxList[j], pW);
          if (h2) return { ok: true, handle: h2, name: vfxList[j] };
        } catch (e1) { }
      }
    }
    return { ok: false, handle: null, name: "" };
  }

  function applySpawnPhase(a, m, why, targetAlpha) {
    var dur = readSpawnPhaseDur();
    if (!(dur > 0) || !a || !a.BuffMgr || typeof a.BuffMgr.AddBuff !== "function") return false;
    var applied = [];
    var isCells = (idOf(a) === 103801);
    if (isCells) {
      /* Cells's flaming head effect is clipped/replaced by no_Invincibility* (SkinReplaceEffect=true).
       * Use Cells's native dodge_cells buff (SkinReplaceEffect=false, same Behit_dodge + ArmorLowerBound=9). */
      try {
        a.BuffMgr.AddBuff("dodge_cells", f2(dur), f2(1), 1, a);
        applied.push("dodge_cells");
      } catch (eClD0) {
        try {
          a.BuffMgr.AddBuff(SPAWN_PHASE_BUFF_FALLBACK, f2(dur), f2(1), 1, a);
          applied.push(SPAWN_PHASE_BUFF_FALLBACK);
        } catch (eClD1) { }
      }
    } else {
      /* Keep no_Invincibility2 for phasing dodge tag, and add no_Invincibility for true invincible dodge */
      try {
        a.BuffMgr.AddBuff(SPAWN_PHASE_BUFF, f2(dur), f2(1), 1, a);
        applied.push(SPAWN_PHASE_BUFF);
      } catch (e0) { }
      try {
        a.BuffMgr.AddBuff(SPAWN_INVINC_BUFF, f2(dur), f2(1), 1, a);
        applied.push(SPAWN_INVINC_BUFF);
      } catch (e1) {
        try {
          a.BuffMgr.AddBuff(SPAWN_PHASE_BUFF_FALLBACK, f2(dur), f2(1), 1, a);
          applied.push(SPAWN_PHASE_BUFF_FALLBACK);
        } catch (e2) { }
      }
    }
    if (applied.length) {
      /* Skip StartEffectSimple spawn flash on Cells (103801) to isolate/prevent head flame clipping during dash. */
      var vfxRes = isCells ? { ok: false, handle: null, name: "" } : playPhaseVfx(S && S.battle, a);
      var restoreA = (targetAlpha !== undefined) ? targetAlpha : 1;
      /* Keep Dead Cells Prisoner (103801) at full alpha during spawn phase so head flame shader is never clipped invisible. */
      if (idOf(a) === 103801) {
        restoreCellsHeadSafe(a, why || "spawn");
        setActorAlphaSafe(a, 1);
      } else {
        setActorAlphaSafe(a, 0.35);
      }
      var list = C.phaseRestore || (C.phaseRestore = []);
      var replaced = false;
      var endMs = nowMs() + dur * 1000;
      for (var k = 0; k < list.length; k++) {
        if (list[k] && isSameActor(list[k].actor, a)) {
          stopPhaseVfxEntry(list[k]);
          list[k].endMs = endMs;
          list[k].targetAlpha = restoreA;
          list[k].vfxHandle = vfxRes.handle;
          list[k].vfxName = vfxRes.name;
          replaced = true;
          break;
        }
      }
      if (!replaced) list.push({ actor: a, endMs: endMs, targetAlpha: restoreA, vfxHandle: vfxRes.handle, vfxName: vfxRes.name });
      log("spawn phase slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : idOf(a)) +
          " buff=" + applied.join("+") + " dur=" + dur.toFixed(2) + "s vfx=" + (vfxRes.ok ? vfxRes.name : "0") + " why=" + (why || "spawn"));
      return true;
    }
    return false;
  }

  var HERO_PLUNGE_ACTS = {
    100101: ["fall"],
    100201: ["dashAAttack1S", "dashAAttack1"],
    100301: ["attackAirSkillEX", "attackAirSkill"],
    100401: ["fall"],
    100501: ["fall"],
    101101: ["attackAir3", "fall"],
    101401: ["dashDown"],
    101801: ["dashDownAir", "dashDown"],
    102201: ["fall"],
    102501: ["attackAirdash", "fall", "attackAir1"],
    102801: ["attackAir2", "fall"],
    102901: ["s301", "fall"],
    103101: ["fall"],
    103401: ["atkAirX", "fall"],
    103501: ["fall"],
    103701: ["attack_down_1", "fall"],
    103801: ["drop_down", "jump_down", "fall"]
  };

  function resetSkillChainGroup(b, grp) {
    try {
      var skm = b && b.SkillMgr;
      if (!skm) return;
      var ch = (typeof skm.get_Item === "function") ? skm.get_Item(grp) : null;
      if (ch) {
        try { if (typeof ch.ClearMute === "function") ch.ClearMute(); } catch (eC0) { }
        try { if (typeof ch.ClearCurSkill === "function") ch.ClearCurSkill(); } catch (eC1) { }
        try { if (typeof ch.Reset === "function") ch.Reset(); } catch (eC2) { }
        try { if (typeof ch.SetCoolDown === "function") ch.SetCoolDown(f2(0), true); } catch (eC3) { }
      }
      try { if (typeof skm.SetMute === "function") skm.SetMute(grp, f2(0)); } catch (eS0) { }
      try { if (typeof skm.ResetChain === "function") skm.ResetChain(grp, f2(0)); } catch (eS1) { }
    } catch (eSk) { }
  }

  function resetAssistSkillAndInput(a) {
    if (!a) return;
    try {
      var skm = a.SkillMgr;
      if (skm) {
        var cnt = (typeof skm.Count === "number" && skm.Count > 0) ? skm.Count : 8;
        for (var g = 0; g < cnt; g++) resetSkillChainGroup(a, g);
        try { skm.LastSkill = null; } catch (eLs) { }
        try { skm.LastSkillChain = null; } catch (eLc) { }
      }
    } catch (eSkAll) {
      resetSkillChainGroup(a, 1);
      resetSkillChainGroup(a, 5);
    }
    try {
      var acdClr = a.ActionCountDown;
      if (acdClr && typeof acdClr.SetCountDown === "function") {
        var clrActs = ["attackAir", "attackAirD1", "attackAirD2", "attackAirD3", "attackAir2", "attackHoldAir",
          "dashAir", "dashAir2", "dashAir3", "dashAtkAir", "dashAtkAir0", "dashAtkAir2", "dashAtkAirUp", "dashAtkAirUp0", "dashAtkAirUp2",
          "dash", "dash0", "dash2", "dash3", "dashAtk", "dashAtk0", "dashAtk2"];
        for (var aci = 0; aci < clrActs.length; aci++) {
          try { acdClr.SetCountDown(clrActs[aci], f2(0)); } catch (eClrCd) { }
        }
      }
      var inp = a.Input;
      if (inp) {
        if (typeof inp.ClearOnlyKeyPresss === "function") inp.ClearOnlyKeyPresss();
        if (typeof inp.ClearSafe === "function") inp.ClearSafe();
        if (inp.m_cmdState) {
          var csLen = inp.m_cmdState.Count != null ? inp.m_cmdState.Count : 0;
          for (var ci = 0; ci < csLen; ci++) {
            try {
              var stItem = inp.m_cmdState.get_Item(ci);
              if (stItem) {
                if (typeof stItem.Clear === "function") stItem.Clear();
                else {
                  stItem.Pressing = false;
                  if (stItem.PressInputSatisfied !== undefined) stItem.PressInputSatisfied = true;
                }
              }
            } catch (eCs) { }
          }
        }
        if (inp.m_histList && typeof inp.m_histList.Clear === "function") {
          try { inp.m_histList.Clear(); } catch (eHl) { }
        }
      }
    } catch (eI) { }
  }

  function computePlungePlacement(bActor, fromActor, ctx) {
    var ax = num(ctx.x), ay = num(ctx.y);
    var dir = (num(ctx.dir) >= 0) ? 1 : -1;
    if (num(ctx.dir) === 0) dir = 1;

    var T = G.__lsTarget;
    var hasMark = false, lockColor = "none", tActor = null, tPos = null, tBounds = null, tVel = { vx: 0, vy: 0 }, maxDist = 12;
    try {
      if (T && typeof T.hasMark === "function" && T.hasMark()) {
        hasMark = true;
        lockColor = (typeof T.getLockColor === "function") ? String(T.getLockColor() || "red") : "red";
        tActor = (typeof T.getTarget === "function") ? T.getTarget() : null;
        tPos = tActor ? actorWorldPos(tActor) : null;
        if (!tPos && typeof T.getPos === "function") tPos = T.getPos();
        if (typeof T.getBounds === "function") tBounds = T.getBounds();
        if (typeof T.getVelocity === "function") tVel = T.getVelocity() || { vx: 0, vy: 0 };
        var ls = (typeof T.getLockState === "function") ? T.getLockState() : null;
        if (ls && isFinite(ls.maxDist) && ls.maxDist > 0) maxDist = ls.maxDist;
      }
    } catch (eT) { hasMark = false; lockColor = "none"; }

    if (!hasMark || !tPos || lockColor === "yellow") return null;

    /* Platinum death-takeover uses dashDown/dashDownAir (horizontal charge dx=10, dy=0), so align at target Y with horizontal standoff. */
    if (idOf(bActor) === 101801) {
      var ptTOffG = tActor ? isActorOffGround(tActor) : false;
      if (lockColor === "red") {
        var ptPredDx = Math.max(-1.2, Math.min(1.2, num(tVel.vx) * TAG_RED_LEAD_S));
        var ptPx = tPos.x + ptPredDx;
        var ptSide = (Math.abs(num(tVel.vx)) > 0.2) ? (num(tVel.vx) > 0 ? 1 : -1) : ((ax <= ptPx) ? -1 : 1);
        var ptOff = 3.8;
        var ptWantX = ptPx + ptSide * ptOff;
        var ptClamped = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, ptWantX, tPos.y);
        if (Math.abs(ptClamped.x - ptWantX) > 0.35 && Math.abs(ptClamped.x - tPos.x) < 1.6) {
          var ptFlipX = ptPx - ptSide * ptOff;
          var ptAlt = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, ptFlipX, tPos.y);
          if (Math.abs(ptAlt.x - tPos.x) > Math.abs(ptClamped.x - tPos.x)) ptClamped = ptAlt;
        }
        var ptCircR = clampToRedCircle(ax, ay, ptClamped.x, tPos.y, maxDist);
        var ptFaceR = (ptPx >= ptCircR.x) ? 1 : -1;
        return {
          x: ptCircR.x,
          y: ptCircR.y,
          dir: (Math.abs(ptPx - ptCircR.x) > 0.05) ? ptFaceR : dir,
          offGround: ptTOffG,
          lock: "red",
          plunge: true,
          tOffG: ptTOffG,
          tx: tPos.x,
          ty: tPos.y,
          maxDist: maxDist,
          pDist: Math.hypot(ptCircR.x - ax, ptCircR.y - ay)
        };
      }
      var ptGx = tPos.x - ax, ptGy = tPos.y - ay;
      var ptGDist = Math.sqrt(ptGx * ptGx + ptGy * ptGy);
      if (!(ptGDist > 0.1)) { ptGx = dir; ptGy = 0; ptGDist = 1; }
      var ptCircleR = Math.max(0.5, maxDist - 0.1);
      var ptEntryR = Math.min(ptCircleR, ptGDist);
      var ptCircG = clampToRedCircle(ax, ay, ax + (ptGx / ptGDist) * ptEntryR, ay + (ptGy / ptGDist) * ptEntryR, maxDist);
      var ptClampedG = clampStepFromAnchor(fromActor, ax, ay, ptCircG.x, ptCircG.y);
      return {
        x: ptClampedG.x,
        y: ptClampedG.y,
        dir: (tPos.x >= ptClampedG.x) ? 1 : -1,
        offGround: ptTOffG,
        lock: "green",
        plunge: true,
        tOffG: ptTOffG,
        tx: tPos.x,
        ty: tPos.y,
        maxDist: maxDist,
        pDist: Math.hypot(ptClampedG.x - ax, ptClampedG.y - ay)
      };
    }

    /* Kokonoe death-takeover uses attackAirdash (startSpeed x=5, y=10, rolls down naturally into drop/attackAirdropend). */
    if (idOf(bActor) === 102501) {
      var kkWantY = tPos.y + 1.4;
      if (lockColor === "red") {
        var kkPredDx = Math.max(-1.2, Math.min(1.2, num(tVel.vx) * TAG_RED_LEAD_S));
        var kkPx = tPos.x + kkPredDx;
        var kkSide = (Math.abs(num(tVel.vx)) > 0.2) ? (num(tVel.vx) > 0 ? 1 : -1) : ((ax <= kkPx) ? -1 : 1);
        var kkOff = 2.0;
        var kkWantX = kkPx + kkSide * kkOff;
        var kkClamped = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, kkWantX, kkWantY);
        if (Math.abs(kkClamped.x - kkWantX) > 0.35 && Math.abs(kkClamped.x - tPos.x) < 1.2) {
          var kkAlt = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, kkPx - kkSide * kkOff, kkWantY);
          if (Math.abs(kkAlt.x - tPos.x) > Math.abs(kkClamped.x - tPos.x)) kkClamped = kkAlt;
        }
        var kkCircR = clampToRedCircle(ax, ay, kkClamped.x, kkWantY, maxDist);
        var kkFaceR = (kkPx >= kkCircR.x) ? 1 : -1;
        return {
          x: kkCircR.x,
          y: kkCircR.y,
          dir: (Math.abs(kkPx - kkCircR.x) > 0.05) ? kkFaceR : dir,
          offGround: true,
          lock: "red",
          plunge: true,
          tx: tPos.x,
          ty: tPos.y,
          maxDist: maxDist,
          pDist: Math.hypot(kkCircR.x - ax, kkCircR.y - ay)
        };
      }
      var kkGx = tPos.x - ax, kkGy = kkWantY - ay;
      var kkGDist = Math.sqrt(kkGx * kkGx + kkGy * kkGy);
      if (!(kkGDist > 0.1)) { kkGx = dir; kkGy = 1.4; kkGDist = Math.sqrt(kkGx * kkGx + kkGy * kkGy); }
      var kkCircleR = Math.max(0.5, maxDist - 0.1);
      var kkEntryR = Math.min(kkCircleR, kkGDist);
      var kkCircG = clampToRedCircle(ax, ay, ax + (kkGx / kkGDist) * kkEntryR, Math.max(kkWantY, ay + (kkGy / kkGDist) * kkEntryR), maxDist);
      var kkClampedG = clampStepFromAnchor(fromActor, ax, ay, kkCircG.x, kkCircG.y);
      return {
        x: kkClampedG.x,
        y: kkClampedG.y,
        dir: (tPos.x >= kkClampedG.x) ? 1 : -1,
        offGround: true,
        lock: "green",
        plunge: true,
        tx: tPos.x,
        ty: tPos.y,
        maxDist: maxDist,
        pDist: Math.hypot(kkClampedG.x - ax, kkClampedG.y - ay)
      };
    }

    var headY = (tBounds && isFinite(tBounds.maxY) && tBounds.maxY > tPos.y) ? tBounds.maxY : (tPos.y + 1.8);
    if (lockColor === "red") {
      var predDx = Math.max(-4.0, Math.min(4.0, num(tVel.vx) * RED_PREDICT_LEAD_S));
      var px = tPos.x + predDx;
      var wantY = headY + PLUNGE_HEAD_CLEARANCE;
      var clampedR = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, px, wantY);
      var circR = clampToRedCircle(ax, ay, clampedR.x, clampedR.y, maxDist);
      var faceR = (px >= circR.x) ? 1 : -1;
      return {
        x: circR.x,
        y: circR.y,
        dir: (Math.abs(px - circR.x) > 0.05) ? faceR : dir,
        offGround: true,
        lock: "red",
        plunge: true,
        maxDist: maxDist,
        pDist: Math.hypot(circR.x - ax, circR.y - ay)
      };
    }

    /* green: restrict strictly inside the player's Red Lock circle, lifted for plunge toward target */
    var gx = tPos.x - ax, gy = (headY + PLUNGE_HEAD_CLEARANCE) - ay;
    var gDist = Math.sqrt(gx * gx + gy * gy);
    if (!(gDist > 0.1)) { gx = dir; gy = PLUNGE_GREEN_LIFT; gDist = Math.sqrt(gx * gx + gy * gy); }
    var circleR = Math.max(0.5, maxDist - 0.1);
    var entryR = Math.min(circleR, gDist);
    var wantGX = ax + (gx / gDist) * entryR;
    var wantGY = Math.max(ay + Math.min(PLUNGE_GREEN_LIFT, circleR * 0.6), ay + (gy / gDist) * entryR);
    var circG = clampToRedCircle(ax, ay, wantGX, wantGY, maxDist);
    var clampedG = clampStepFromAnchor(fromActor, ax, ay, circG.x, circG.y);
    var faceG = (tPos.x >= clampedG.x) ? 1 : -1;
    return {
      x: clampedG.x,
      y: clampedG.y,
      dir: faceG,
      offGround: true,
      lock: "green",
      plunge: true,
      maxDist: maxDist,
      pDist: Math.hypot(clampedG.x - ax, clampedG.y - ay)
    };
  }

  function canHeroPlunge(a, m) {
    var hid = idOf(a);
    if (hid === 100201) return hasPot(a, m, 5426);
    if (hid === 100301) return hasPot(a, m, 5511);
    if (hid === 101401) return hasPot(a, m, 6619);
    if (hid === 101801) return hasPot(a, m, 5216);
    return true;
  }

  function triggerPlungeAttack(a, dir, m, offGroundHint) {
    if (!a) return { ok: false, actName: "none" };
    try { if (dir) a.Dir = (dir >= 0 ? 1 : -1); } catch (eD) { }
    resetSkillChainGroup(a, 1);
    resetSkillChainGroup(a, 4);
    var mgr = null;
    try { mgr = a.ActionMgr; } catch (eM) { }
    var hid = idOf(a);
    if (hid === 101401) resetSkillChainGroup(a, 5);
    var cands = HERO_PLUNGE_ACTS[hid] || ["fall", "attackAirDown", "attack_down_1", "attackAir1"];
    if (hid === 101801) {
      var ptPlungeAir = (offGroundHint !== undefined) ? !!offGroundHint : isActorOffGround(a);
      cands = ptPlungeAir ? ["dashDownAir", "dashDown"] : ["dashDown", "dashDownAir"];
    } else if (hid === 102501) {
      try {
        if (a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
          a.ActionCountDown.SetCountDown("attackAirdash", f2(0));
        }
      } catch (eKkPcd) { }
    } else if (hid === 103801) {
      resetSkillChainGroup(a, 7);
      var clPlungeAir = (offGroundHint !== undefined) ? !!offGroundHint : isActorOffGround(a);
      cands = clPlungeAir ? ["drop_down", "jump_down", "fall"] : ["jump_down", "drop_down", "fall"];
    }
    if (mgr) {
      for (var i = 0; i < cands.length; i++) {
        var nm = cands[i];
        if (hid === 100201 && nm === "dashAAttack1S" && !(hasPot(a, m, 5426) && hasPot(a, m, 5427))) continue;
        if (hid === 100201 && nm === "dashAAttack1" && !hasPot(a, m, 5426)) continue;
        if (hid === 100301 && nm === "attackAirSkillEX" && !(hasPot(a, m, 5511) && hasPot(a, m, 5525))) continue;
        if (hid === 100301 && nm === "attackAirSkill" && !hasPot(a, m, 5511)) continue;
        if (hid === 101401 && nm === "dashDown" && !hasPot(a, m, 6619)) continue;
        if (hid === 101801 && (nm === "dashDown" || nm === "dashDownAir") && !hasPot(a, m, 5216)) continue;
        if (hid === 102801 && nm === "attackAir2" && !hasPot(a, m, 5721)) continue;
        if (!actionExistsInGroup(mgr, nm)) continue;
        if (hid === 102501 && nm === "attackAirdash") {
          try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 4, 0)) return { ok: true, actName: nm }; } catch (eKk4) { }
          try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 6, 0)) return { ok: true, actName: nm }; } catch (eKk6) { }
        }
        if (hid === 103801 && (nm === "drop_down" || nm === "jump_down")) {
          try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 7, 0)) return { ok: true, actName: nm }; } catch (eC7) { }
        }
        try { if (typeof mgr.ChangeAction === "function" && mgr.ChangeAction(nm)) return { ok: true, actName: nm }; } catch (eC) { }
        try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 5, 0)) return { ok: true, actName: nm }; } catch (eC5) { }
        try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 2, 0)) return { ok: true, actName: nm }; } catch (eC2) { }
        try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 4, 0)) return { ok: true, actName: nm }; } catch (eC4) { }
        try { if (typeof mgr.ChangeToSkillByActionName === "function" && mgr.ChangeToSkillByActionName(nm, 1, 0)) return { ok: true, actName: nm }; } catch (eC1) { }
      }
    }
    var fbCmd = (hid === 103801) ? "Jump" : "Attack";
    var inpOk = sendOptInput(null, a, fbCmd, true, 0, -1, true, false);
    return { ok: inpOk, actName: inpOk ? (hid === 103801 ? "input-down-jump" : "input-down-atk") : "none" };
  }

  function clampToRedCircle(ax, ay, sx, sy, maxDist) {
    if (!(maxDist > 0)) return { x: sx, y: sy, clamped: false };
    var dx = sx - ax, dy = sy - ay;
    var d = Math.sqrt(dx * dx + dy * dy);
    var r = Math.max(0.5, maxDist - 0.1);
    if (d > r) {
      return { x: ax + (dx / d) * r, y: ay + (dy / d) * r, clamped: true };
    }
    return { x: sx, y: sy, clamped: false };
  }

  /* Modular lock-aware entry placement resolver ("tag" vs "assist"):
   *   - Uses target FEET position (tActor.Position), NOT hurtbox center.
   *   - Grounded target => grounded spawn & ground dash; airborne target => matching height & air dash.
   *   - ALWAYS clamps spawn coordinates inside the player's Red Lock circle (ax, ay, maxDist).
   *   none / yellow: tag -> behind A; assist -> in place at A
   *   red:           velocity-predicted intercept near target (clamped to Red Lock circle)
   *   green:         boundary point of player's Red Lock circle in direction of target */
  function computeEntryPlacement(bActor, fromActor, ctx, mode) {
    var ax = num(ctx.x), ay = num(ctx.y);
    var dir = (num(ctx.dir) >= 0) ? 1 : -1;
    if (num(ctx.dir) === 0) dir = 1;

    var T = G.__lsTarget;
    var hasMark = false, lockColor = "none", tActor = null, tPos = null, tVel = { vx: 0, vy: 0 }, maxDist = 12;
    try {
      if (T && typeof T.hasMark === "function" && T.hasMark()) {
        hasMark = true;
        lockColor = (typeof T.getLockColor === "function") ? String(T.getLockColor() || "red") : "red";
        tActor = (typeof T.getTarget === "function") ? T.getTarget() : null;
        tPos = tActor ? actorWorldPos(tActor) : null;
        if (!tPos && typeof T.getPos === "function") tPos = T.getPos();
        if (typeof T.getVelocity === "function") tVel = T.getVelocity() || { vx: 0, vy: 0 };
        var ls = (typeof T.getLockState === "function") ? T.getLockState() : null;
        if (ls && isFinite(ls.maxDist) && ls.maxDist > 0) maxDist = ls.maxDist;
      }
    } catch (eT) { hasMark = false; lockColor = "none"; }

    if (!hasMark || !tPos || lockColor === "yellow") {
      if (mode === "assist") {
        return { x: ax, y: ay, dir: dir, dist: 0, offGround: !!ctx.offGround, lock: lockColor, tOffG: false };
      }
      var sp0 = computeSafeBehindPos(bActor, ax, ay, dir, BEHIND_DIST, fromActor);
      sp0.offGround = !!ctx.offGround;
      sp0.lock = lockColor;
      sp0.tOffG = false;
      return sp0;
    }

    var tOffG = tActor ? isActorOffGround(tActor) : false;

    if (lockColor === "red") {
      var isBlAirAssist = (mode === "assist" && tOffG && idOf(bActor) === 102201);
      var tvx = num(tVel.vx), tvy = num(tVel.vy);
      var isBlAirChase = isBlAirAssist && Math.abs(tvx) > 1.5;
      var leadS = isBlAirAssist ? (isBlAirChase ? 0.05 : 0.08) : (mode === "tag" ? TAG_RED_LEAD_S : RED_PREDICT_LEAD_S);
      var predDxCap = (mode === "tag") ? 1.2 : 4.0;
      var predDx = Math.max(-predDxCap, Math.min(predDxCap, tvx * leadS));
      var rawPredDy = tvy * leadS - (tvy > 0 ? 0.5 * 22 * leadS * leadS : 0);
      var predDy = tOffG ? Math.max(-1.8, Math.min(0.65, rawPredDy)) : 0;
      var px = tPos.x + predDx;
      var py = tOffG ? (tPos.y + predDy) : tPos.y;
      var side;
      if (isBlAirChase) {
        /* Chase fast moving air targets from behind so dashAir+rush+attackAir stay aligned instead of head-on pass-through */
        side = tvx > 0 ? -1 : 1;
      } else if (Math.abs(tvx) > 0.2) {
        /* Target moving right (vx > 0) -> spawn to its RIGHT (+1) and dash LEFT (-1), and vice versa */
        side = tvx > 0 ? 1 : -1;
      } else {
        /* Stationary target: appear on player's side & dash straight toward target */
        side = (ax <= px) ? -1 : 1;
      }
      var offset;
      if (mode === "assist") {
        /* Live squad.log proved Bullet dashAir (2.7) + rush (1.9) travel ~4.60 units by t=0.58s (and ~4.95 total). */
        offset = isBlAirAssist ? (isBlAirChase ? 4.15 : 3.85) : RED_ASSIST_OFFSET;
      } else {
        var dInfo = HERO_DASH_DIST[idOf(bActor)] || null;
        var dDist = dInfo ? (tOffG ? dInfo.a : dInfo.g) : RED_BEHIND_OFFSET;
        offset = dDist + RED_STOP_STANDOFF;
      }
      var wantX = px + side * offset;
      var wantY = py;
      if (isBlAirAssist) {
        var blMinAirY = (ay < tPos.y - 0.25) ? (ay + 0.35) : (tPos.y - 0.55);
        wantY = Math.max(blMinAirY, py - 0.65);
      }
      /* Cast horizontally at target Y first so downward predDy near floor never truncates X on a diagonal floor hit */
      var hR = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, wantX, tPos.y);
      var vR = (tOffG && Math.abs(wantY - tPos.y) > 0.05)
        ? clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, tPos.x, wantY)
        : { x: tPos.x, y: tOffG ? wantY : tPos.y };
      var clampedR = { x: hR.x, y: vR.y };
      /* If a wall truncates our chosen side (or traps predicted px behind the wall), flip to the open side so we never spawn crushing/dashing into a wall */
      var hitWallR = Math.abs(clampedR.x - wantX) > 0.35;
      var availR = Math.abs(clampedR.x - tPos.x);
      var minClearR = isBlAirAssist ? 1.5 : Math.max(1.6, offset * 0.55);
      var pxPastWallR = ((px - clampedR.x) * side) > 0.05;
      var wallFlipped = false;
      if (hitWallR && (pxPastWallR || availR < minClearR)) {
        var altSide = -side;
        var altBaseX = pxPastWallR ? clampedR.x : px;
        var altOffset = offset;
        if (!isBlAirAssist && mode === "tag") {
          var dInfoW = HERO_DASH_DIST[idOf(bActor)] || null;
          var dDistW = dInfoW ? (tOffG ? dInfoW.a : dInfoW.g) : RED_BEHIND_OFFSET;
          var tgtIntoWall = (altSide * tvx) < -0.2;
          altOffset = dDistW + (tgtIntoWall ? 0.55 : 0.90);
        }
        var altWantX = altBaseX + altSide * altOffset;
        var altHR = clampStepFromAnchor(tActor || fromActor, tPos.x, tPos.y, altWantX, tPos.y);
        var altClamped = { x: altHR.x, y: vR.y };
        if (Math.abs(altClamped.x - tPos.x) > availR + 0.5) {
          side = altSide;
          clampedR = altClamped;
          px = altBaseX;
          wallFlipped = true;
        }
      }
      /* When summoning assist against a target already inside red lock, allow spawn beyond the red-lock circle */
      var circR = (mode === "assist")
        ? { x: clampedR.x, y: clampedR.y, clamped: false }
        : clampToRedCircle(ax, ay, clampedR.x, clampedR.y, maxDist);
      var finalRx = circR.x;
      var finalRy = (!tOffG && !circR.clamped) ? tPos.y : circR.y;
      var spawnOffR = tOffG || (Math.abs(finalRy - tPos.y) > 0.35 && !!ctx.offGround);
      var aimX = ((px - finalRx) * (tPos.x - finalRx) < 0) ? tPos.x : px;
      var faceR = (aimX >= finalRx) ? 1 : -1;
      return {
        x: finalRx,
        y: finalRy,
        dir: faceR,
        dist: Math.hypot(finalRx - px, finalRy - py),
        offGround: spawnOffR,
        lock: "red",
        tOffG: tOffG,
        tx: tPos.x,
        ty: tPos.y,
        tvx: tvx,
        tvy: tvy,
        side: side,
        wallFlip: wallFlipped,
        circClamped: circR.clamped,
        maxDist: maxDist,
        pDist: Math.hypot(finalRx - ax, finalRy - ay)
      };
    }

    /* green: restrict spawn STRICTLY inside the player's Red Lock circle (ax, ay, maxDist),
     * placed as close to the target as that circle allows along the player->target ray. */
    var gx = tPos.x - ax, gy = tPos.y - ay;
    var gDist = Math.sqrt(gx * gx + gy * gy);
    if (!(gDist > 0.1)) { gx = dir; gy = 0; gDist = 1; }
    var circleR = Math.max(0.5, maxDist - 0.1);
    var entryR = Math.min(circleR, gDist);
    var groundedLine = !tOffG && !ctx.offGround && Math.abs(gy) < 0.8;
    var wantGX = ax + (gx / gDist) * entryR;
    var wantGY = groundedLine ? ay : (ay + (gy / gDist) * entryR);
    if (!tOffG && wantGY < tPos.y) wantGY = tPos.y;
    var clampedG = clampStepFromAnchor(fromActor, ax, ay, wantGX, wantGY);
    var spawnOffG = !groundedLine && (tOffG || !!ctx.offGround || Math.abs(clampedG.y - ay) > 0.35);
    var faceG = (tPos.x >= clampedG.x) ? 1 : -1;
    return {
      x: clampedG.x,
      y: clampedG.y,
      dir: faceG,
      dist: entryR,
      offGround: spawnOffG,
      lock: "green",
      tOffG: tOffG,
      circClamped: gDist > circleR,
      maxDist: maxDist,
      pDist: Math.hypot(clampedG.x - ax, clampedG.y - ay)
    };
  }

  function triggerNormalAttack(a, dir) {
    if (!a) return false;
    try { if (dir) a.Dir = (dir >= 0 ? 1 : -1); } catch (eD) { }
    var mgr = a.ActionMgr;
    var cands = isActorOffGround(a)
      ? ["attack1_air", "attack_air1", "attackAir1", "attackAir", "attack1", "attackA"]
      : ["attack1", "attackA", "attack_1", "attack0"];
    if (mgr) {
      for (var i = 0; i < cands.length; i++) {
        var nm = cands[i];
        if (!actionExistsInGroup(mgr, nm)) continue;
        try { if (typeof mgr.ChangeAction === "function" && mgr.ChangeAction(nm)) return true; } catch (eC) { }
      }
    }
    return sendOptInput(null, a, "Attack", true, dir >= 0 ? 1 : -1, 0, true);
  }

  function actionExistsInGroup(mgr, name) {
    try {
      var grp = mgr && mgr.ActionGroup;
      var lst = grp && (grp.Actions || grp._actions);
      if (!lst) return false;
      var cnt = lst.Count != null ? lst.Count : lst.length;
      for (var i = 0; i < cnt; i++) {
        var act = lst.get_Item ? lst.get_Item(i) : lst[i];
        if (act && String(act.Name || "") === name) return true;
      }
    } catch (e) { }
    return false;
  }

  function pickDashAction(mgr, offGround, heroId) {
    if (!mgr) return null;
    /* Icey's legacy dash/dashAir have no VFX; atkdash6 is her real directional dash with icey_dash_01 trail & ribbon reset. */
    var cands = (heroId === 103701)
      ? ["atkdash6", "dash", "dashAir"]
      : (offGround
        ? ["dashAir", "dash_air_front", "dashAirEX", "dash", "dash2"]
        : ["dash", "dash2", "dashEX", "dashAir"]);
    for (var i = 0; i < cands.length; i++) {
      var nm = cands[i];
      if (actionExistsInGroup(mgr, nm)) return nm;
      try { if (mgr.CheckCanChangeToAction && mgr.CheckCanChangeToAction(nm)) return nm; } catch (e) { }
    }
    return cands[0];
  }

  function isTagSlowEnabled() {
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.tagSlow !== undefined) return G.__lsSquadOptsCache.tagSlow === "on";
      if (typeof G.__lsSquad_getOpt === "function") return G.__lsSquad_getOpt("tagSlow") === "on";
    } catch (e1) { }
    try {
      var B4 = G.BB4;
      if (B4 && typeof B4.opt === "function") return B4.opt("tagSlow") === "on";
    } catch (e0) { }
    return false;
  }

  function triggerTagSlowMotion(battle, ctx) {
    if (!battle || !ctx || ctx.isDeathTakeover) return false;
    if (!isTagSlowEnabled()) return false;
    var tNow = nowMs();
    if (tNow > 0 && C.lastSlowMs > 0 && (tNow - C.lastSlowMs) < TAG_SLOW_COOLDOWN_MS) return false;
    var dur = readSpawnPhaseDur();
    if (!(dur > 0)) return false;
    try {
      var tc = battle.BattleTimeControl || (CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur && CS.GamePlay.BattleBase.Cur.BattleTimeControl) || null;
      if (!tc || typeof tc.SetSlowMotion !== "function") return false;
      /* Duration follows spawnPhaseDur ("入场虚化时长"); ignoreSlowMotionSetting=true keeps the explicit toggle independent */
      tc.SetSlowMotion(f2(dur), f2(TAG_SLOW_SCALE), f2(TAG_SLOW_SCALE), true);
      C.lastSlowMs = tNow;
      log("tag slow motion dur=" + dur.toFixed(2) + " scale=" + TAG_SLOW_SCALE);
      return true;
    } catch (eSm) {
      log("tag slow motion EXC " + eSm);
      return false;
    }
  }

  function resetAndRunDash(b, dir, offGround, heroId) {
    var mgr = null;
    try { mgr = b.ActionMgr; } catch (eM) { }
    var dashName = pickDashAction(mgr, !!offGround, heroId);
    var ok = false, via = "";
    if (mgr && dashName) {
      /* Reset dash skill-group mute/CD & ActionCountDown dash timers so rapid <1s tag chains still dash cleanly. */
      try {
        var skm = b.SkillMgr;
        if (skm) {
          var ch5 = (typeof skm.get_Item === "function") ? skm.get_Item(5) : null;
          if (ch5) {
            try { if (typeof ch5.ClearMute === "function") ch5.ClearMute(); } catch (eC0) { }
            try { if (typeof ch5.ClearCurSkill === "function") ch5.ClearCurSkill(); } catch (eC1) { }
            try { if (typeof ch5.Reset === "function") ch5.Reset(); } catch (eC2) { }
            try { if (typeof ch5.SetCoolDown === "function") ch5.SetCoolDown(f2(0), true); } catch (eC3) { }
          }
          try { if (typeof skm.SetMute === "function") skm.SetMute(5, f2(0)); } catch (eS0) { }
          try { if (typeof skm.ResetChain === "function") skm.ResetChain(5, f2(0)); } catch (eS1) { }
        }
      } catch (eSk) { }
      try {
        var acd = b.ActionCountDown;
        if (acd && typeof acd.SetCountDown === "function") {
          var dashCds = ["dash", "dash0", "dash2", "dash3", "dashAir", "dashAir2", "dashAir3", "atkdash6"];
          for (var dci = 0; dci < dashCds.length; dci++) {
            try { acd.SetCountDown(dashCds[dci], f2(0)); } catch (eDc) { }
          }
        }
      } catch (eCd) { }
      try {
        var lim = mgr.m_actionChangeLimit;
        if (lim && typeof lim.Remove === "function") {
          try { lim.Remove(dashName); } catch (eL0) { }
          if (dashName !== "dash") { try { lim.Remove("dash"); } catch (eL1) { } }
        }
      } catch (eLm) { }
      if (heroId === 103801 && typeof mgr.ChangeToSkillByActionName === "function") {
        var clSkCands = (dashName !== "dash") ? [dashName, "dash"] : [dashName];
        for (var csi = 0; csi < clSkCands.length && !ok; csi++) {
          try {
            ok = !!mgr.ChangeToSkillByActionName(clSkCands[csi], 5, 0);
            if (ok) { dashName = clSkCands[csi]; via = "sk"; break; }
          } catch (eClSk) { }
        }
      }
      if (!ok && typeof mgr.ChangeAction === "function") {
        try { ok = !!mgr.ChangeAction(dashName); if (ok) via = "ca"; } catch (eCa) { ok = false; }
        if (!ok && dashName !== "dash") {
          try { ok = !!mgr.ChangeAction("dash"); if (ok) { dashName = "dash"; via = "ca"; } } catch (eCa2) { }
        }
      }
      if (!ok && typeof mgr.ChangeToSkillByActionName === "function") {
        var skCands = (dashName !== "dash") ? [dashName, "dash"] : [dashName];
        for (var si = 0; si < skCands.length && !ok; si++) {
          try {
            ok = !!mgr.ChangeToSkillByActionName(skCands[si], 5, 0);
            if (ok) { dashName = skCands[si]; via = "sk"; break; }
          } catch (eSkCa) { }
        }
      }
      if (!ok && CS && CS.GamePlay && CS.GamePlay.ActionChangeParams) {
        var cands = (dashName !== "dash") ? [dashName, "dash"] : [dashName];
        for (var ci = 0; ci < cands.length && !ok; ci++) {
          try {
            var acp = new CS.GamePlay.ActionChangeParams();
            if (typeof acp.SetZero === "function") acp.SetZero();
            acp.Name = cands[ci];
            if (typeof mgr.ChangeActionByParams === "function") {
              ok = !!mgr.ChangeActionByParams(acp);
              if (ok) { dashName = cands[ci]; via = "acp"; break; }
            }
            if (!ok && typeof mgr.changeActionImp === "function") {
              ok = !!mgr.changeActionImp(acp);
              if (ok) { dashName = cands[ci]; via = "imp"; break; }
            }
          } catch (eCp) { }
        }
      }
    }
    if (!ok) {
      try {
        if (b.ActorPosition && typeof b.ActorPosition.ForceSetCurrentPhysicsVelocity === "function") {
          b.ActorPosition.ForceSetCurrentPhysicsVelocity(v2ToFp2((dir >= 0 ? 1 : -1) * 12, 0));
          dashName = "vel-fallback";
          via = "vel";
          ok = true;
        }
      } catch (eVel) { }
    }
    return { ok: ok, dashName: dashName || "none", via: via || "none" };
  }

  function placeAndDash(bMember, battle, ctx) {
    if (!bMember || !bMember.actor || !ctx) return false;
    var b = bMember.actor;
    var ax = num(ctx.x), ay = num(ctx.y);

    try { b.SetPostionVector3(new CS.UnityEngine.Vector3(ax, ay, 0)); } catch (eP0) { }
    var sp = (ctx.isDeathTakeover && canHeroPlunge(b, bMember)) ? computePlungePlacement(b, ctx.fromActor || null, ctx) : null;
    if (!sp) sp = computeEntryPlacement(b, ctx.fromActor || null, ctx, "tag");
    try { b.SetPostionVector3(new CS.UnityEngine.Vector3(sp.x, sp.y, 0)); } catch (eP1) { }
    try { b.Dir = sp.dir; } catch (eD) { }
    setActorAlphaSafe(b, 1);
    setInputBlocked(b, false);
    applySpawnPhase(b, bMember, sp.plunge ? "die-plunge" : (ctx.isDeathTakeover ? "die" : "tag"), 1);

    var res;
    if (sp.plunge) {
      var pRes = triggerPlungeAttack(b, sp.dir, bMember, !!sp.offGround);
      res = { ok: pRes.ok, dashName: "plunge:" + pRes.actName };
    } else {
      res = resetAndRunDash(b, sp.dir, !!sp.offGround, bMember && bMember.id);
    }
    if (bMember && bMember.id === 103801) {
      restoreCellsHeadSafe(b, "tag-post");
      try {
        var clDurT = readSpawnPhaseDur();
        if (clDurT > 0 && b.BuffMgr && typeof b.BuffMgr.AddBuff === "function"
          && (!b.BuffMgr.Find || !b.BuffMgr.Find("dodge_cells"))) {
          b.BuffMgr.AddBuff("dodge_cells", f2(clDurT), f2(1), 1, b);
        }
      } catch (eClDgT) { }
    }
    C.switches++;
    triggerTagSlowMotion(battle, ctx);
    log((sp.plunge ? "die plunge" : "tag enter") + " slot=" + bMember.idx + " id=" + bMember.id +
        " lock=" + (sp.lock || "none") +
        " tOffG=" + (sp.tOffG ? 1 : 0) +
        " fromState=" + (ctx.state || "?") +
        (ctx.action ? " fromAction=" + ctx.action : "") +
        " offGround=" + (sp.offGround ? 1 : 0) +
        " spawn=" + sp.x.toFixed(2) + "," + sp.y.toFixed(2) +
        (sp.tx !== undefined ? " t=" + sp.tx.toFixed(2) + "," + sp.ty.toFixed(2) : "") +
        (sp.tvx !== undefined ? " tvx=" + sp.tvx.toFixed(2) + " tvy=" + (sp.tvy || 0).toFixed(2) + " side=" + sp.side + (sp.wallFlip ? " wf=1" : "") : "") +
        (sp.pDist !== undefined ? " pDist=" + sp.pDist.toFixed(2) + "/" + (sp.maxDist || 0) : "") +
        " dir=" + sp.dir +
        " dash=" + res.dashName +
        (res.via ? " via=" + res.via : "") +
        " ok=" + (res.ok ? 1 : 0));
    return res.ok;
  }

  /* Summon an assist hero (non-player controlled): full invincibility, MP regen active,
   * runs modular entry action ("dash_attack"), despawns once returning to free state. */
  function beginAssist(m, battle, ctx) {
    if (!m || !m.actor || !ctx) return false;
    reclaim(m, "replace-assist");
    while (C.lingers.length >= MAX_LINGER_COUNT) {
      endLingerAt(0, "cap");
    }
    var a = m.actor;
    var ax = num(ctx.x), ay = num(ctx.y);
    try { if (a.CinemaControl) a.CinemaControl = false; } catch (eCc) { }
    try { a.StopAI(true); } catch (eAi) { }
    try { if (typeof a.SetLogicActive === "function") a.SetLogicActive(true, false); } catch (eLa) { }
    try { if (typeof a.SetRenderActive === "function") a.SetRenderActive(true); } catch (eRa) { }
    try { a.SetPostionVector3(new CS.UnityEngine.Vector3(ax, ay, 0)); } catch (eP0) { }
    var sp = computeEntryPlacement(a, ctx.fromActor || null, ctx, "assist");
    try { a.SetPostionVector3(new CS.UnityEngine.Vector3(sp.x, sp.y, 0)); } catch (eP1) { }
    try { a.Dir = sp.dir; } catch (eD) { }

    resetAssistSkillAndInput(a);
    setInputBlocked(a, true);
    try { if (G.__lsSquad && G.__lsSquad.__t && typeof G.__lsSquad.__t.ensureTagTriggers === "function") G.__lsSquad.__t.ensureTagTriggers(m, "linger"); } catch (eTt) { }
    if (m.id === 103801 && actorBuffStack(a, "cells_dead_buff") > 0) {
      try { if (a.BehitBoxMgr && typeof a.BehitBoxMgr.SetEnableBoxs === "function") a.BehitBoxMgr.SetEnableBoxs(false); m.behitOn = 0; } catch (eClCurseAs) { }
    } else {
      enableBehitSafe(a, m);
    }
    setActorAlphaSafe(a, (m.id === 103801) ? 1 : ASSIST_ALPHA);
    applySpawnPhase(a, m, "assist", (m.id === 103801) ? 1 : ASSIST_ALPHA);

    var res = resetAndRunDash(a, sp.dir, !!sp.offGround, (m.id === 103801) ? 103801 : 0);
    if (m.id === 103801) {
      restoreCellsHeadSafe(a, "assist-post");
      try {
        var clDurA = readSpawnPhaseDur();
        if (clDurA > 0 && a.BuffMgr && typeof a.BuffMgr.AddBuff === "function"
          && (!a.BuffMgr.Find || !a.BuffMgr.Find("dodge_cells"))) {
          a.BuffMgr.AddBuff("dodge_cells", f2(clDurA), f2(1), 1, a);
        }
      } catch (eClDgA) { }
    }
    var maAirAssist = (m.id === 103501 && !!sp.offGround);
    /* Cells must NOT hold Dash into Attack, or Bag I jumps straight to attack_RN_5EX (突袭斩) instead of normal combo. */
    var noHoldDash = maAirAssist || (m.id === 103801);
    var entry = {
      kind: "assist",
      entryAction: ctx.entryAction || "dash_attack",
      assistPhase: "dash_attack",
      assistDir: sp.dir,
      offGround: !!sp.offGround,
      member: m,
      slot: m.idx,
      id: m.id,
      actor: a,
      startFrame: C.frames,
      startMs: nowMs(),
      maxFrames: isAssistOptEnabled() ? MAX_OPT_ASSIST_FRAMES : MAX_LINGER_FRAMES,
      maxMs: isAssistOptEnabled() ? MAX_OPT_ASSIST_MS : MAX_ASSIST_MS,
      freeStreak: 0,
      dashHeld: !noHoldDash,
      dashAttackSent: false,
      dashAttackSentMs: 0,
      reDashTries: 0,
      lastPos: { x: sp.x, y: sp.y }
    };
    initLingerOptState(entry, a);
    if (!noHoldDash) {
      try { sendOptInput(entry, a, "Dash", true, sp.dir, 0, true, true); } catch (eDh0) { }
    }
    C.lingers.push(entry);
    log("assist begin slot=" + m.idx + " id=" + m.id +
        " lock=" + (sp.lock || "none") +
        " tOffG=" + (sp.tOffG ? 1 : 0) +
        " offGround=" + (sp.offGround ? 1 : 0) +
        " spawn=" + sp.x.toFixed(2) + "," + sp.y.toFixed(2) +
        (sp.tx !== undefined ? " t=" + sp.tx.toFixed(2) + "," + sp.ty.toFixed(2) : "") +
        (sp.tvx !== undefined ? " tvx=" + sp.tvx.toFixed(2) + " tvy=" + (sp.tvy || 0).toFixed(2) + " side=" + sp.side + (sp.wallFlip ? " wf=1" : "") : "") +
        (sp.pDist !== undefined ? " pDist=" + sp.pDist.toFixed(2) + "/" + (sp.maxDist || 0) : "") +
        " dir=" + sp.dir +
        " dash=" + res.dashName +
        (res.via ? " via=" + res.via : "") +
        " action=" + entry.entryAction +
        " activeLingers=" + C.lingers.length);
    return true;
  }

  /* Isolated per-hero assist dash_attack handlers so edits to one hero/height
   * or to tag-out isDashState() never regress another hero's assist flow. */
  function transitionAssistToAttack(L, a, reason, logAct, elMsNow) {
    if (L.dashAttackSent) {
      sendOptInput(L, a, "Attack", false, 0, 0, false, false);
      L.dashAttackSent = false;
    }
    if (L.dashHeld) {
      sendOptInput(L, a, "Dash", false, 0, 0, false, false);
      L.dashHeld = false;
    }
    L.assistPhase = "attack";
    L.attackStartMs = nowMs();
    L.attackStartFrame = C.frames;
    L.freeStreak = 0;
    log("assist " + reason + " slot=" + L.slot + " id=" + L.id + " act=" + logAct + " el=" + Math.round(elMsNow) + "ms");
  }

  function tryAssistRedash(L, a, st, curDashAny, elMsNow) {
    if ((L.reDashTries | 0) >= 3) return false;
    L.reDashTries = (L.reDashTries | 0) + 1;
    resetAssistSkillAndInput(a);
    var rd = resetAndRunDash(a, L.assistDir || 1, !!L.offGround, L.id === 103801 ? L.id : 0);
    if (L.id !== 103801) {
      sendOptInput(L, a, "Dash", true, L.assistDir || 1, 0, true, true);
      L.dashHeld = true;
    } else {
      L.dashHeld = false;
    }
    log("assist redash slot=" + L.slot + " id=" + L.id + " was=" + st + ":" + curDashAny + " try=" + L.reDashTries + " dash=" + rd.dashName + " el=" + Math.round(elMsNow) + "ms");
    return true;
  }

  function keepAssistDashHeld(L, a) {
    if (!L.dashHeld || !a.Input || typeof a.Input.GetCmdStatus !== "function") return;
    try {
      var stDsh = a.Input.GetCmdStatus(resolveInputCmd("Dash"));
      if (stDsh && !stDsh.Pressing) sendOptInput(L, a, "Dash", true, L.assistDir || 1, 0, false, true);
    } catch (eDsh) { }
  }

  function stepAssistMaiAir(L, a, elMsNow, curDashAny) {
    if (L.dashHeld) {
      sendOptInput(L, a, "Dash", false, 0, 0, false, false);
      L.dashHeld = false;
    }
    var maDashSt = optActionState(L, a);
    var maReady = (curDashAny === "dashAir" && maDashSt.elapsed >= 0.19)
      || (/^dashAtk/i.test(curDashAny) && maDashSt.elapsed >= 0.08)
      || curDashAny === "dashAirend"
      || elMsNow >= 220;
    if (maReady) {
      L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
      sendOptInput(L, a, "Attack", false, 0, 0, false, false);
      sendOptInput(L, a, "Dash", false, 0, 0, false, false);
      L.dashAttackSent = false;
      L.dashHeld = false;
      try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(L.assistDir || 1, 0)); L._optDirSet = true; } } catch (eMaDir0) { }
      var maAirVia = forceActionVia(a, "attackAir", 4, true);
      var maAfter = actionNameRaw(a);
      if (maAirVia || elMsNow >= 500) {
        L.assistPhase = "attack";
        L.attackStartMs = nowMs();
        L.attackStartFrame = C.frames;
        L.freeStreak = 0;
        log("assist ma-air->attackAir slot=" + L.slot + " via=" + (maAirVia || "fail") + " after=" + maAfter + " from=" + curDashAny + " aEl=" + maDashSt.elapsed.toFixed(2) + " el=" + Math.round(elMsNow) + "ms");
      } else {
        logOptOnce(L, "maAirRetry", "assist ma-air retry slot=" + L.slot + " from=" + curDashAny + " aEl=" + maDashSt.elapsed.toFixed(2) + " el=" + Math.round(elMsNow) + "ms");
      }
    }
  }

  function stepAssistMaiGround(L, a, st, dashAge, elMsNow, curDashAny) {
    /* 6113+6104 converts ma.dash -> dashAtk0 at t=0 (ActionType=Attack).
     * Handle ground dash-attack here independently of global isDashState(). */
    var isMaGroundDash = /^dash(2|3|end)?$/i.test(curDashAny) || /^dashAtk(0|2)?$/i.test(curDashAny) || /^dashAtkDown/i.test(curDashAny);
    var isMaAirLeak = /^dashAtkAir/i.test(curDashAny) || /^dashAir/i.test(curDashAny);
    if (isMaAirLeak) {
      /* 1cm floor jitter (e.g. spawn.y=1.69) caused Unity OffGround during dash spawn: correct back to ground dash/rushEX. */
      var fixVia = (elMsNow < 80) ? forceActionVia(a, "dashAtk0", 5, true) : "";
      if (fixVia) {
        logOptOnce(L, "maGndFixAir", "assist ma-gnd fixed " + curDashAny + " -> dashAtk0 via=" + fixVia + " el=" + Math.round(elMsNow) + "ms");
        return;
      }
      var rVia = forceActionVia(a, "rushEX", 6, true);
      if (!rVia) triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "ma-gnd-fix->" + (rVia ? "rushEX" : "atk"), actionNameRaw(a), elMsNow);
      return;
    }
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && !isMaGroundDash && st !== "dash") {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (!isMaGroundDash && st === "attack") {
      /* Already past dashAtk0 (e.g. rushEX / attack1). */
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (isMaGroundDash || st === "dash") {
      var maGSt = optActionState(L, a);
      keepAssistDashHeld(L, a);
      /* ma::dashAtk0 SW[6]: 0.15-0.45 -> rushEX [Input(Attack, Pressed) AND OnGround].
       * Hold Dash at least ASSIST_DASH_HOLD_MS so Mai slides forward before striking. */
      var isDashAtk0 = /^dashAtk/i.test(curDashAny);
      var readyAtk = elMsNow >= ASSIST_DASH_HOLD_MS && (!isDashAtk0 || maGSt.elapsed >= 0.15);
      if (readyAtk) {
        var needSend = !L.dashAttackSent;
        if (!needSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
          try {
            var stAtk = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (stAtk && !stAtk.Pressing && (nowMs() - (L.dashAttackSentMs || 0)) >= 60) needSend = true;
          } catch (eAtkSt) { }
        }
        if (needSend) {
          L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
          L.dashAttackSent = true;
          L.dashAttackSentMs = nowMs();
          sendOptInput(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
        }
      }
      var stuckInDash = (isDashAtk0 && maGSt.elapsed >= 0.22 && elMsNow >= ASSIST_DASH_HOLD_MS) || elMsNow >= 280;
      if (stuckInDash) {
        L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
        sendOptInput(L, a, "Attack", false, 0, 0, false, false);
        sendOptInput(L, a, "Dash", false, 0, 0, false, false);
        L.dashAttackSent = false;
        L.dashHeld = false;
        var maRushVia = forceActionVia(a, "rushEX", 6, true);
        if (!maRushVia) triggerNormalAttack(a, L.assistDir || 1);
        transitionAssistToAttack(L, a, "ma-gnd->" + (maRushVia ? "rushEX" : "atk"), actionNameRaw(a), elMsNow);
      }
      return;
    }
    if (dashAge >= 2 || elMsNow >= 120) {
      var prevMaFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevMaFb, actionNameRaw(a), elMsNow);
    }
  }

  function stepAssistLambdaAir(L, a, st, elMsNow, curDashAny) {
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && st !== "dash" && !/^dashAtkAir/i.test(curDashAny) && !/^dashAir/i.test(curDashAny)) {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (st === "dash" || /^dashAtkAir/i.test(curDashAny) || /^dashAir/i.test(curDashAny)) {
      var rmDashSt = optActionState(L, a);
      if (elMsNow >= 150 || (curDashAny === "dashAir" && rmDashSt.elapsed >= 0.14) || (/^dashAtkAir/i.test(curDashAny) && rmDashSt.elapsed >= 0.10) || curDashAny === "dashAirend") {
        L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
        sendOptInput(L, a, "Attack", false, 0, 0, false, false);
        sendOptInput(L, a, "Dash", false, 0, 0, false, false);
        L.dashAttackSent = false;
        L.dashHeld = false;
        try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(L.assistDir || 1, 0)); L._optDirSet = true; } } catch (eRmDir0) { }
        var rmAirVia = forceActionVia(a, "attackAir", 4, true) || forceActionVia(a, "attackAirD1", 4, true);
        var rmAfter = actionNameRaw(a);
        if (rmAirVia || elMsNow >= 500) {
          L.assistPhase = "attack";
          L.attackStartMs = nowMs();
          L.attackStartFrame = C.frames;
          L.freeStreak = 0;
          log("assist rm-air->attackAir slot=" + L.slot + " via=" + (rmAirVia || "fail") + " after=" + rmAfter + " from=" + curDashAny + " el=" + Math.round(elMsNow) + "ms");
        } else {
          logOptOnce(L, "rmAirRetry", "assist rm-air retry slot=" + L.slot + " from=" + curDashAny + " el=" + Math.round(elMsNow) + "ms");
        }
        return;
      }
      keepAssistDashHeld(L, a);
      return;
    }
    if (st === "attack" && elMsNow >= ASSIST_DASH_HOLD_MS) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (st === "free" && (C.frames - L.startFrame >= 2 || elMsNow >= 120)) {
      L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
      sendOptInput(L, a, "Attack", false, 0, 0, false, false);
      sendOptInput(L, a, "Dash", false, 0, 0, false, false);
      L.dashAttackSent = false;
      L.dashHeld = false;
      var rmFbVia = forceActionVia(a, "attackAir", 4, true) || forceActionVia(a, "attackAirD1", 4, true);
      if (!rmFbVia) triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "rm-air-fb->" + (rmFbVia ? "attackAir" : "atk") + " from=" + curDashAny, actionNameRaw(a), elMsNow);
    }
  }

  function stepAssistLambdaGround(L, a, st, dashAge, elMsNow, curDashAny) {
    /* rm::dash SC calls ChangeSkill("dashAtk") at t=0, which immediately switches to dashAtkend (ActionType=Attack).
     * dashAtkend SW[8] allows attackDash ONLY during 0.00-0.12 (dashAtk SW[8]: 0.15-0.40), then SC 0.35 -> run.
     * Handle Lambda ground dash-attack independently of global isDashState()! */
    var isRmGroundDash = /^dash(2|3|end)?$/i.test(curDashAny) || /^dashAtk(end|2|3)?$/i.test(curDashAny);
    if (/^attackDash/i.test(curDashAny) || /^attackHold/i.test(curDashAny)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && !isRmGroundDash && st !== "dash") {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (!isRmGroundDash && st === "attack" && (L.dashAttackSent || elMsNow >= ASSIST_DASH_HOLD_MS)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (isRmGroundDash || st === "dash") {
      var rmGSt = optActionState(L, a);
      keepAssistDashHeld(L, a);
      var isEnd = /^dashAtkend$/i.test(curDashAny);
      var isAtkD = /^dashAtk[23]?$/i.test(curDashAny);
      var readyPress = (isEnd && rmGSt.elapsed >= 0.06)
        || (isAtkD && rmGSt.elapsed >= 0.15)
        || elMsNow >= ASSIST_DASH_HOLD_MS;
      if (readyPress) {
        L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
        if (!L.dashAttackSent) {
          L.dashAttackSent = true;
          L.dashAttackSentMs = nowMs();
          sendOptInput(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
        }
      }
      var needForce = (isEnd && rmGSt.elapsed >= 0.11)
        || (isAtkD && rmGSt.elapsed >= 0.22)
        || elMsNow >= 160;
      if (needForce) {
        L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
        sendOptInput(L, a, "Attack", false, 0, 0, false, false);
        sendOptInput(L, a, "Dash", false, 0, 0, false, false);
        L.dashAttackSent = false;
        L.dashHeld = false;
        var rmAdVia = forceActionVia(a, "attackDash", 6, true)
          || forceActionVia(a, "attackDash2", 6, true)
          || forceActionVia(a, "attackDashEX", 6, true);
        var rmAdAfter = actionNameRaw(a);
        if (rmAdVia || elMsNow >= 360) {
          if (!rmAdVia) triggerNormalAttack(a, L.assistDir || 1);
          L.assistPhase = "attack";
          L.attackStartMs = nowMs();
          L.attackStartFrame = C.frames;
          L.freeStreak = 0;
          log("assist rm-gnd->attackDash slot=" + L.slot + " via=" + (rmAdVia || "fallback") + " after=" + actionNameRaw(a) + " from=" + curDashAny + " el=" + Math.round(elMsNow) + "ms");
        } else {
          logOptOnce(L, "rmGndRetry", "assist rm-gnd retry slot=" + L.slot + " from=" + curDashAny + " aEl=" + rmGSt.elapsed.toFixed(2) + " after=" + rmAdAfter);
        }
      }
      return;
    }
    if (dashAge >= 2 || elMsNow >= 120) {
      var prevRmFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevRmFb, actionNameRaw(a), elMsNow);
    }
  }

  function stepAssistJinDashAttack(L, a, st, dashAge, elMsNow, curDashAny) {
    /* jn::dash -> dashAtk1 (0.05s, Attack) -> dashAttack1 (0.617s, None, SW 0.15-0.50 -> attack1)
     * jn::dashAir -> dashAirAtk1 (0.05s, Attack) -> dashAAttack1 (0.617s, None, SW 0.15-2.00 -> attackAir).
     * Isolate so frame stutter during dashAtk1 never skips pressing Attack for dashAttack1/dashAAttack1. */
    var isJnPreDash = /^dash(Air)?(2|3|end|Airend)?$/i.test(curDashAny) || /^dash(Air)?Atk[123]$/i.test(curDashAny);
    var isJnDashAtk = /^dash(A)?Attack[123]S?$/i.test(curDashAny);
    if (/^(attack1|attack2|attack3|attack4|attackAir|rush)/i.test(curDashAny)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && !isJnPreDash && !isJnDashAtk && st !== "dash") {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (isJnPreDash || isJnDashAtk || st === "dash") {
      var jnSt = optActionState(L, a);
      keepAssistDashHeld(L, a);
      var readyJnAtk = elMsNow >= ASSIST_DASH_HOLD_MS && (!isJnDashAtk || jnSt.elapsed >= 0.15) && !/^dash(Air)?Atk[123]$/i.test(curDashAny);
      if (readyJnAtk) {
        var needJnSend = !L.dashAttackSent;
        if (!needJnSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
          try {
            var stJnA = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (stJnA && !stJnA.Pressing && (nowMs() - (L.dashAttackSentMs || 0)) >= 60) needJnSend = true;
          } catch (eJnSt) { }
        }
        if (needJnSend) {
          L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
          L.dashAttackSent = true;
          L.dashAttackSentMs = nowMs();
          sendOptInput(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
        }
      }
      if (elMsNow >= 650) {
        var prevJn = curDashAny;
        triggerNormalAttack(a, L.assistDir || 1);
        transitionAssistToAttack(L, a, "jn-fallback->attack from=" + prevJn, actionNameRaw(a), elMsNow);
      }
      return;
    }
    if (st === "attack" && L.dashAttackSent) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (dashAge >= 2 || elMsNow >= 120) {
      var prevJnFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevJnFb, actionNameRaw(a), elMsNow);
    }
  }

  function stepAssistKokonoeDashAttack(L, a, st, dashAge, elMsNow, curDashAny) {
    /* kk::dash -> dash_Portal (SW 0.35-0.45 -> attackAirdash, Sticky=0.2)
     * kk::dashAir -> dash_Portal_Air (SW 0.25-0.55 -> attackAirdash, Sticky=0.2).
     * Pressing Attack at 100ms expires at 0.30s (< 0.35s on ground), so wait for the real SW window.
     * In air assist, run 2x air dash-attack with X/Y portal direction awareness (pot 5825 pure Up/Down dy=±2). */
    var kkDashElMs = L._kkDashStartMs ? (nowMs() - L._kkDashStartMs) : elMsNow;
    if (!(L._kkAirDashCount > 0)) L._kkAirDashCount = 1;
    var kkMember = L.member || null;
    var kkHas5825 = hasPot(a, kkMember, 5825);
    var isKkPortal = /^dash_Portal(_Air)?$/i.test(curDashAny);
    var isKkLoop = /^dashloop2?$/i.test(curDashAny);
    var isKkPreDash = isKkPortal || isKkLoop || /^dash(Air)?(2|end|Airend)?$/i.test(curDashAny);
    if (/^(attackAirdash|attackAirdropend|dashAtk|attackAir1|attack1)/i.test(curDashAny)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, kkDashElMs);
      return;
    }
    if (!L.dashAttackSent && kkDashElMs < ASSIST_DASH_HOLD_MS && !isKkPreDash && st !== "dash") {
      if (tryAssistRedash(L, a, st, curDashAny, kkDashElMs)) return;
    }
    if (isKkPreDash || st === "dash") {
      var kkSt = optActionState(L, a);
      if (curDashAny === "dash_Portal_Air" && kkSt.elapsed < 0.06) {
        var kd = pickKokonoeAirDashDir(a, L.assistDir || 1, kkHas5825);
        L._kkDashDirX = kd.dx;
        L._kkDashDirY = kd.dy;
        L.assistDir = kd.face;
        try {
          if (a.Input && typeof a.Input.ForceSetMoveDir === "function") {
            a.Input.ForceSetMoveDir(v2ToFp2(kd.dx, kd.dy));
            L._optDirSet = !!(kd.dx || kd.dy);
          }
        } catch (eKdMd) { }
        logOptOnce(L, "kkAirDir:" + L._kkAirDashCount, "kk dash_Portal_Air #" + L._kkAirDashCount + " dir=" + kd.dx + "," + kd.dy + " face=" + kd.face +
          (kd.rel && kd.rel.valid ? (" rel=" + kd.rel.dx.toFixed(2) + "," + kd.rel.dy.toFixed(2)) : " rel=invalid"));
      }
      if (L.dashHeld && a.Input && typeof a.Input.GetCmdStatus === "function") {
        try {
          var stKkD = a.Input.GetCmdStatus(resolveInputCmd("Dash"));
          if (stKkD && !stKkD.Pressing) {
            var hdX = (curDashAny === "dash_Portal_Air" && kkSt.elapsed < 0.06) ? L._kkDashDirX : (L.assistDir || 1);
            var hdY = (curDashAny === "dash_Portal_Air" && kkSt.elapsed < 0.06) ? L._kkDashDirY : 0;
            sendOptInput(L, a, "Dash", true, hdX, hdY, false, true);
          }
        } catch (eKkD) { }
      }
      var kkWinAt = (curDashAny === "dash_Portal") ? 0.35
        : (curDashAny === "dash_Portal_Air") ? 0.25
          : (isKkLoop ? 0.0 : 0.10);
      var readyKkAtk = isKkPortal ? (kkSt.elapsed >= kkWinAt) : (isKkLoop || kkDashElMs >= ASSIST_DASH_HOLD_MS);
      if (readyKkAtk) {
        var needKkSend = !L.dashAttackSent;
        if (!needKkSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
          try {
            var stKkA = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (stKkA && !stKkA.Pressing && (nowMs() - (L.dashAttackSentMs || 0)) >= 60) needKkSend = true;
          } catch (eKkSt) { }
        }
        if (needKkSend) {
          L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
          if (L.offGround && L._kkAirDashCount >= 2 && a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
            try { a.ActionCountDown.SetCountDown("attackAirdash", f2(0)); } catch (eKkAcd) { }
          }
          L.dashAttackSent = true;
          L.dashAttackSentMs = nowMs();
          sendOptInput(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
        }
      }
      if (kkDashElMs >= 650) {
        var prevKk = curDashAny;
        if (L.offGround && L._kkAirDashCount >= 2 && a.ActionCountDown && typeof a.ActionCountDown.SetCountDown === "function") {
          try { a.ActionCountDown.SetCountDown("attackAirdash", f2(0)); } catch (eKkAcdF) { }
        }
        triggerNormalAttack(a, L.assistDir || 1);
        transitionAssistToAttack(L, a, "kk-fallback->attack from=" + prevKk, actionNameRaw(a), kkDashElMs);
      }
      return;
    }
    if (st === "attack" && (L.dashAttackSent || kkDashElMs >= ASSIST_DASH_HOLD_MS)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, kkDashElMs);
      return;
    }
    if ((L._kkAirDashCount === 1 && dashAge >= 2) || kkDashElMs >= 120) {
      var prevKkFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevKkFb, actionNameRaw(a), kkDashElMs);
    }
  }

  function stepAssistHakumenAir(L, a, st, dashAge, elMsNow, curDashAny) {
    /* ha::dashAir (0.35s) performs AddMotion(1.5m) during 0.15-0.35s, then chains to dashAir2 (0.15s).
     * Pressing Attack at 100ms cancels dashAir early via SkillActivate g=4 (attackAir1 -> attack7s)
     * BEFORE the dash moves. Hold Dash until dashAir2 (el>=0.08) or elMsNow>=360ms. */
    var isHaAirDash = /^dashAir(2|3|B|C)?$/i.test(curDashAny);
    if (!isHaAirDash && st === "attack") {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && !isHaAirDash && st !== "dash") {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (isHaAirDash || st === "dash") {
      var haSt = optActionState(L, a);
      var haReady = (curDashAny === "dashAir2" && haSt.elapsed >= 0.08) || elMsNow >= 360;
      if (!haReady) {
        keepAssistDashHeld(L, a);
        return;
      }
      var needHaSend = !L.dashAttackSent;
      if (!needHaSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
        try {
          var stHaA = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
          if (stHaA && !stHaA.Pressing && (nowMs() - (L.dashAttackSentMs || 0)) >= 60) needHaSend = true;
        } catch (eHaSt) { }
      }
      if (needHaSend) {
        L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
        L.dashAttackSent = true;
        L.dashAttackSentMs = nowMs();
        sendOptInput(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
      }
      if (elMsNow >= 650) {
        var prevHa = curDashAny;
        triggerNormalAttack(a, L.assistDir || 1);
        transitionAssistToAttack(L, a, "ha-air-fallback->attack from=" + prevHa, actionNameRaw(a), elMsNow);
      }
      return;
    }
    if (dashAge >= 2 || elMsNow >= 120) {
      var prevHaFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevHaFb, actionNameRaw(a), elMsNow);
    }
  }

  function stepAssistGenericDashAttack(L, a, st, dashAge, elMsNow, curDashAny) {
    /* Guard against stale pre-swap ground/attack state leaking in BEFORE we actually send Attack */
    if (!L.dashAttackSent && elMsNow < ASSIST_DASH_HOLD_MS && st !== "dash" && !/^dashAtk/i.test(curDashAny)) {
      if (tryAssistRedash(L, a, st, curDashAny, elMsNow)) return;
    }
    if (st === "attack" && (L.dashAttackSent || elMsNow >= ASSIST_DASH_HOLD_MS)) {
      transitionAssistToAttack(L, a, "dash->attack", curDashAny, elMsNow);
      return;
    }
    if (st === "dash") {
      if (!(L.id === 103801 && elMsNow >= ASSIST_DASH_HOLD_MS)) keepAssistDashHeld(L, a);
      if (elMsNow >= ASSIST_DASH_HOLD_MS) {
        var needSend = !L.dashAttackSent;
        if (!needSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
          try {
            var stAtk = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
            if (stAtk && !stAtk.Pressing && (nowMs() - (L.dashAttackSentMs || 0)) >= 60) needSend = true;
          } catch (eAtkSt) { }
        }
        if (needSend) {
          L.dashAttackSent = true;
          L.dashAttackSentMs = nowMs();
          var ptWpnAs = (L.id === 101801) ? getPtWeaponForm(a) : "";
          var clAsPick = (L.id === 103801) ? pickCellsAssistDy(a, L) : null;
          if (clAsPick && L.dashHeld) {
            sendOptInput(L, a, "Dash", false, 0, 0, false, false);
            L.dashHeld = false;
          }
          if (ptWpnAs) {
            try {
              if (a.Input && typeof a.Input.ForceSetMoveDir === "function") a.Input.ForceSetMoveDir(v2ToFp2(0, 0));
            } catch (ePtMd) { }
            logOptOnce(L, "ptAsWpn:" + ptWpnAs, "pt assist weapon=" + ptWpnAs + " neutral Attack");
          } else if (clAsPick) {
            logOptOnce(L, "clAsBag:" + clAsPick.bag + ":" + clAsPick.dy, "cells assist bag=" + clAsPick.bag + " dy=" + clAsPick.dy);
          }
          sendOptInput(L, a, "Attack", true, ptWpnAs ? 0 : (L.assistDir || 1), clAsPick ? clAsPick.dy : 0, true, true);
        }
      }
      if (elMsNow >= 520) {
        var prevDt = actionNameRaw(a);
        triggerNormalAttack(a, L.assistDir || 1);
        transitionAssistToAttack(L, a, "fallback->attack why=dash-timeout from=" + prevDt, actionNameRaw(a), elMsNow);
      }
      return;
    }
    /* st === "free" (dash ended or vel-fallback finished without entering attack) */
    if (dashAge >= 2 || elMsNow >= 120) {
      var prevFb = curDashAny;
      triggerNormalAttack(a, L.assistDir || 1);
      transitionAssistToAttack(L, a, "fallback->attack why=st-" + st + " from=" + prevFb, actionNameRaw(a), elMsNow);
    }
  }
  /* --------------------------------------------------- per-frame tick */
  function tick() {
    var uf = -1; try { uf = CS.UnityEngine.Time.frameCount; } catch (eUf) { }
    if (uf >= 0 && C.tickFrame === uf) return;
    C.tickFrame = uf;
    C.frames++;
    if (C.phaseRestore && C.phaseRestore.length) {
      var prNow = nowMs();
      for (var pi = C.phaseRestore.length - 1; pi >= 0; pi--) {
        var pr = C.phaseRestore[pi];
        if (!pr || !pr.actor || prNow >= pr.endMs) {
          if (pr && pr.actor) setActorAlphaSafe(pr.actor, pr.targetAlpha !== undefined ? pr.targetAlpha : 1);
          stopPhaseVfxEntry(pr);
          C.phaseRestore.splice(pi, 1);
        }
      }
    }
    if (S.battle && !S.roomTx && isReadyState(S.battle)) {
      trackRachelLiveChant(S.battle);
      trackPlatinumLiveState(S.battle);
      trackCellsLiveState(S.battle);
    }
    if (!C.lingers.length) return;

    var battle = S.battle;
    if (!battle || !S.members || !S.members.length || S.roomTx || !isReadyState(battle)) {
      flushAll("room");
      return;
    }

    for (var i = C.lingers.length - 1; i >= 0; i--) {
      var L = C.lingers[i];
      if (!L) { C.lingers.splice(i, 1); continue; }
      var m = L.member, a = L.actor || (m && m.actor);
      if (!m || !a) { C.lingers.splice(i, 1); continue; }
      if (S.active === m.idx) { reclaim(m, "active-reclaimed"); continue; }
      if (L.kind === "dead") {
        var aliveNow = true;
        try { aliveNow = !!a.LogicActiveState; } catch (eLaD) { aliveNow = false; }
        if (!aliveNow) { endLingerAt(i, "dead-anim-end"); continue; }
        var pDead = actorWorldPos(a);
        if (pDead) L.lastPos = pDead;
        var deadAge = C.frames - (L.startFrame | 0);
        var waitDestroy = false;
        try {
          var wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy;
          if (wdEnum !== undefined && a.ActiveState === wdEnum) waitDestroy = true;
        } catch (eWd) { }
        if (waitDestroy && deadAge >= 4) {
          endLingerAt(i, "dead-anim-end");
          continue;
        }
        var actT2 = null;
        try { actT2 = a.ActionMgr ? a.ActionMgr.CurrentActionType : null; } catch (eAt) { }
        var inDeadAct = (actT2 === "Dead" || num(actT2) === 8);
        var dieEff = false;
        try { dieEff = !!a.CurrentDieEffect; } catch (eDe) { dieEff = false; }
        if (inDeadAct || dieEff) {
          L.sawDeadAnim = true;
        } else if (deadAge < 12 && (L.deadForceTries | 0) < 6) {
          L.deadForceTries = (L.deadForceTries | 0) + 1;
          try { forceDeadAction(a); } catch (eFd) { }
        }
        if ((L.sawDeadAnim && deadAge >= 8) || deadAge >= 120) {
          if (!inDeadAct && !dieEff) {
            endLingerAt(i, "dead-anim-end");
            continue;
          }
        }
        var elDead = nowMs() - (L.startMs || 0);
        if ((isFinite(elDead) && elDead >= (L.maxMs || MAX_DEAD_LINGER_MS)) || deadAge >= (L.maxFrames || MAX_DEAD_LINGER_FRAMES)) {
          endLingerAt(i, "dead-timeout");
        }
        continue;
      }
      if (m.dead) { endLingerAt(i, "dead"); continue; }
      try { if (a.Attr && a.Attr.IsHPZero) { endLingerAt(i, "dead"); continue; } } catch (eD) { }
      try { if (!a.LogicActiveState) { endLingerAt(i, "external"); continue; } } catch (eLa) { }

      /* Update latest pos so vanish VFX tracks A's lunge end spot */
      var pNow = actorWorldPos(a);
      if (pNow) L.lastPos = pNow;

      var st = classifyActorState(a);
      var elMsNow = nowMs() - (L.startMs || 0);
      if (L.kind === "assist") {
        if (st === "dead" || st === "passive") {
          endLingerAt(i, "return-" + st);
          continue;
        }
        /* Assist entry action state machine ("dash_attack"):
         * 1. Hold Dash while dashing forward for ASSIST_DASH_HOLD_MS (~100ms) like a human player.
         * 2. While still holding Dash, press native InputCmd.Attack (keepUnblocked, keyboard detached)
         *    so BBEE executes the hero's true dash-attack.
         * 3. Once in "attack", release Attack & Dash and wait until returning to "free" -> despawn. */
        if (L.assistPhase === "dash_attack") {
          var dashAge = C.frames - L.startFrame;
          var curDashAny = actionNameRaw(a);
          if (L.id === 103501 && L.offGround) { stepAssistMaiAir(L, a, elMsNow, curDashAny); continue; }
          if (L.id === 103501 && !L.offGround) { stepAssistMaiGround(L, a, st, dashAge, elMsNow, curDashAny); continue; }
          if (L.id === 102801 && L.offGround) { stepAssistLambdaAir(L, a, st, elMsNow, curDashAny); continue; }
          if (L.id === 102801 && !L.offGround) { stepAssistLambdaGround(L, a, st, dashAge, elMsNow, curDashAny); continue; }
          if (L.id === 100201) { stepAssistJinDashAttack(L, a, st, dashAge, elMsNow, curDashAny); continue; }
          if (L.id === 102501) { stepAssistKokonoeDashAttack(L, a, st, dashAge, elMsNow, curDashAny); continue; }
          if (L.id === 101101 && L.offGround) { stepAssistHakumenAir(L, a, st, dashAge, elMsNow, curDashAny); continue; }
          stepAssistGenericDashAttack(L, a, st, dashAge, elMsNow, curDashAny);
          continue;
        }
        if (L.assistPhase === "attack") {
          var atkAge = nowMs() - (L.attackStartMs || 0);
          var useAOpt = isAssistOptEnabled() && isLockAllowingOpt();
          if (useAOpt && !(L.id === 102501 && L._kkDetonateTried)) {
            var aHid = heroIdOf(a, m);
            if (aHid === 102501 && L.offGround) {
              /* Kokonoe air assist: 2x air dash-attack only (no ground combo followup), aware of direction & Y-axis. */
              var kkASt = optActionState(L, a);
              var kkAAct = kkASt.name || "";
              if (st === "attack" && kkAAct === "attackAirdash" && (L._kkAirDashCount | 0) < 2 && isActorOffGround(a)) {
                var kkHas5825A = hasPot(a, m, 5825);
                var kkRelA = relTargetToActor(a);
                var kkEarly2 = kkHas5825A && kkRelA && kkRelA.valid && kkRelA.dy <= -1.2 && kkASt.elapsed >= 0.22;
                var kkNorm2 = kkASt.elapsed >= 0.32;
                if (kkEarly2 || kkNorm2) {
                  if (!kkHas5825A && kkRelA && kkRelA.valid && kkRelA.dy < -2.6) {
                    L._kkAirDashCount = 2;
                    logOptOnce(L, "kkAir2SkipY", "kk air assist skip 2nd dash-attack (target below without 5825) rel=" + kkRelA.dx.toFixed(2) + "," + kkRelA.dy.toFixed(2));
                  } else {
                    var kd2 = pickKokonoeAirDashDir(a, L.assistDir || 1, kkHas5825A);
                    releaseAllOptInputs(L, a);
                    try {
                      if (a.Input && typeof a.Input.ForceSetMoveDir === "function") {
                        a.Input.ForceSetMoveDir(v2ToFp2(kd2.dx, kd2.dy));
                        L._optDirSet = !!(kd2.dx || kd2.dy);
                      }
                    } catch (eKd2M) { }
                    var kkDash2Act = hasPot(a, m, 5823) ? "dash_Portal_Air" : "dashAir2";
                    var kkDash2Via = forceActionVia(a, kkDash2Act, 5);
                    if (!kkDash2Via && kkDash2Act !== "dashAir2") kkDash2Via = forceActionVia(a, "dashAir2", 5);
                    if (kkDash2Via) {
                      L._kkAirDashCount = 2;
                      L.assistPhase = "dash_attack";
                      L.dashAttackSent = false;
                      L.dashAttackSentMs = 0;
                      L._kkDashStartMs = nowMs();
                      L._kkDashDirX = kd2.dx;
                      L._kkDashDirY = kd2.dy;
                      L.assistDir = kd2.face;
                      L.dashHeld = true;
                      L.freeStreak = 0;
                      try { sendOptInput(L, a, "Dash", true, kd2.dx, kd2.dy, true, true); } catch (eKd2D) { }
                      log("kk air assist #2 slot=" + L.slot + " act=" + kkDash2Act + " via=" + kkDash2Via + " dir=" + kd2.dx + "," + kd2.dy + " face=" + kd2.face +
                        (kd2.rel && kd2.rel.valid ? (" rel=" + kd2.rel.dx.toFixed(2) + "," + kd2.rel.dy.toFixed(2)) : ""));
                      continue;
                    }
                    L._kkAirDashCount = 2;
                    logOptOnce(L, "kkAir2Fail", "kk air assist #2 start fail act=" + kkDash2Act);
                  }
                }
              }
              useAOpt = false;
            } else if (aHid === 100501 && L.offGround) {
              /* Taokaka air assist: attackAir -> single full hover segment of attackAirhold ("猫魂TWO!")
               * releasing at el>=0.76 before nogravity_change (0.8s) expires.
               * Use real OnInputCmdChange (keepUnblocked=true) so SW[0] NotPressing never cuts off at el=0.30.
               * Update ForceSetMoveDir every frame because attackAir/attackAirhold read moveDir (InputDirSpeed.x=0.5). */
              var tkASt = optActionState(L, a);
              var tkAAct = tkASt.name || "";
              var tkRelAir = relTargetToActor(a);
              var tkMoveDx = (tkRelAir && tkRelAir.valid && Math.abs(tkRelAir.dx) > 0.8) ? (tkRelAir.dx > 0 ? 1 : -1) : 0;
              if (st === "attack" && tkAAct === "attackAir" && hasPot(a, m, 6312) && isActorOffGround(a)) {
                L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
                if (tkASt.elapsed >= 0.16) {
                  var tkAahOk = (tkASt.elapsed >= 0.32)
                    ? (tryChangeSkill(a, "attackAirhold", 8, 13) || tryChangeSkill(a, "attackAirhold", 8, 2)) : false;
                  if (tkAahOk) {
                    (L._optHeld || (L._optHeld = {})).Attack = true;
                    sendOptInput(L, a, "Attack", true, tkMoveDx, 0, true, true);
                    logOptOnce(L, "tkAirHoldStart", "tk air assist attackAir -> attackAirhold el=" + tkASt.elapsed.toFixed(2));
                  } else {
                    setOptInputHold(L, a, "Attack", true, tkMoveDx, 0, false, false);
                    logOptOnce(L, "tkAirHoldLp", "tk air assist attackAir hold Attack -> attackAirhold el=" + tkASt.elapsed.toFixed(2));
                  }
                }
              } else if (st === "attack" && tkAAct === "attackAirhold") {
                L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
                if (tkASt.elapsed < 0.76 && isActorOffGround(a)) {
                  try {
                    if (a.Input && typeof a.Input.ForceSetMoveDir === "function") {
                      a.Input.ForceSetMoveDir(v2ToFp2(tkMoveDx, 0));
                      L._optDirSet = !!tkMoveDx;
                    }
                  } catch (eTkMd) { }
                  var tkNeedSend = !(L._optHeld && L._optHeld.Attack);
                  if (!tkNeedSend && a.Input && typeof a.Input.GetCmdStatus === "function") {
                    try {
                      var tkStA = a.Input.GetCmdStatus(resolveInputCmd("Attack"));
                      if (tkStA && !tkStA.Pressing) tkNeedSend = true;
                    } catch (eTkAs) { }
                  }
                  if (tkNeedSend) {
                    (L._optHeld || (L._optHeld = {})).Attack = true;
                    sendOptInput(L, a, "Attack", true, tkMoveDx, 0, true, true);
                    logOptOnce(L, "tkAirHoldKeep", "tk air assist hold attackAirhold moveDx=" + tkMoveDx);
                  }
                } else {
                  releaseAllOptInputs(L, a);
                  logOptOnce(L, "tkAirHoldEnd", "tk air assist release attackAirhold el=" + tkASt.elapsed.toFixed(2));
                }
              } else {
                releaseAllOptInputs(L, a);
              }
              useAOpt = false;
            } else if (aHid === 103101 && hasPot(a, m, 6920) && hasPot(a, m, 6923)) {
              /* Naoto ground/air assist: weave dash/dashAir before hits 2 & 3 so all 3 hits receive nt_dash_power. */
              var ntASt = optActionState(L, a);
              var ntAAct = ntASt.name || "";
              if ((L._ntDashStage === 2 || L._ntDashStage === 3) && (st === "dash" || ntAAct === "dash" || ntAAct === "dashAir")) {
                if (tryNaotoDashEnhanceStep(L, a, m, ntAAct, ntASt.elapsed, ntASt.key, true)) { useAOpt = false; }
              } else if (st === "attack" && (ntAAct === "atkF1" || ntAAct === "atkF1Air" || ntAAct === "atkF2" || ntAAct === "atkF2Air")) {
                var ntAMin = (ntAAct === "atkF1" || ntAAct === "atkF1Air") ? 0.28 : 0.24;
                if (ntASt.elapsed >= ntAMin) {
                  if (tryNaotoDashEnhanceStep(L, a, m, ntAAct, ntASt.elapsed, ntASt.key, true)) { useAOpt = false; }
                } else {
                  if (L._optHeld && (L._optHeld.Attack || L._optHeld.Skill)) releaseAllOptInputs(L, a);
                  useAOpt = false;
                }
              }
            }
            var aProf = useAOpt ? (ASSIST_COMBO_PROFILES[aHid] || { stopActs: { attack4: 1 }, minElByAct: {}, maxSteps: 5 }) : null;
            var aSt = useAOpt ? optActionState(L, a) : null;
            var aAct = aSt ? (aSt.name || "") : "";
            if (useAOpt && st === "attack" && aAct) {
              if (L._asLastKey !== aSt.key) {
                L._asLastKey = aSt.key;
                L._asPrevAct = L._asCurAct || "";
                L._asCurAct = aAct;
                L._asSteps = (L._asSteps | 0) + 1;
                L._asBridgedFree = false;
                /* Release any leftover Attack hold on action change so Pressing never becomes LongPressing (e.g. Hazama AtkHoldAirEX). */
                if (L._optHeld && L._optHeld.Attack) setOptInputHold(L, a, "Attack", false, 0, 0);
                var turnTag = "";
                try {
                  var relAs = relTargetToActor(a);
                  if (relAs && relAs.valid && Math.abs(relAs.dx) > 0.15) {
                    var wantAsDir = relAs.dx >= 0 ? 1 : -1;
                    if (wantAsDir !== L.assistDir) {
                      L.assistDir = wantAsDir;
                      try { a.Dir = wantAsDir; } catch (eTurn) { }
                      turnTag = " turn=" + wantAsDir;
                    }
                  }
                } catch (eAsTurn) { }
                logOptOnce(L, "asStep:" + L._asSteps + ":" + aAct, "assist combo step=" + L._asSteps + " act=" + aAct + turnTag);
              }
              var maxStepsUse = aProf.maxSteps || 5;
              var doneCombo = !!aProf.stopActs[aAct];
              if (aProf.potRushCap && hasPot(a, m, aProf.potRushCap.pot)) {
                maxStepsUse = aProf.potRushCap.maxSteps;
                if (aAct === aProf.potRushCap.stopAtAct) doneCombo = true;
              }
              if (aProf.potStop4 && !hasPot(a, m, aProf.potStop4) && aAct === "attack4") doneCombo = true;
              if (aProf.potStop3 && !hasPot(a, m, aProf.potStop3) && aAct === "atk3") doneCombo = true;
              if (L._asSteps >= maxStepsUse) doneCombo = true;
              if (aHid === 102201 && L.offGround && (aAct === "rush" || aAct === "rush_fire" || aAct === "rush_drop" || aAct === "attackAir")) {
                var blAsFace = faceLockedTarget(a);
                if (blAsFace) L.assistDir = blAsFace;
                if (!doneCombo && aAct !== "rush_drop") {
                  var blAsRel = relTargetToActor(a);
                  var blMaxDx = (aAct === "attackAir") ? 3.5 : 3.6;
                  var blMinDy = (aAct === "attackAir") ? -1.8 : -2.2;
                  if (blAsRel && blAsRel.valid && (Math.abs(blAsRel.dx) > blMaxDx || blAsRel.dy < blMinDy || blAsRel.dy > 2.6)) {
                    doneCombo = true;
                    if (aAct === "rush" || aAct === "rush_fire") L._asBridgedFree = true;
                    logOptOnce(L, "blAirSkip:" + aAct, "bl air assist skip after " + aAct + " rel=" + blAsRel.dx.toFixed(2) + "," + blAsRel.dy.toFixed(2));
                  }
                }
              }
              /* Per-step Skill enhance (e.g. Hazama P6622 before hitbox window) runs even on final hit. */
              var enhEnd = (aProf.enhancePot && aProf.enhanceSkillAt && hasPot(a, m, aProf.enhancePot))
                ? aProf.enhanceSkillAt[aAct] : undefined;
              var enhActive = false;
              if (enhEnd !== undefined && aSt.elapsed <= enhEnd) {
                var asMp = actorMp(a, 2);
                if (!isFinite(asMp) || asMp >= 25) {
                  var enhKey = "asEnh:" + aSt.key;
                  enhActive = true;
                  if (!(L._optOnceFired && L._optOnceFired[enhKey])) {
                    (L._optOnceFired = L._optOnceFired || {})[enhKey] = 1;
                    setOptInputHold(L, a, "Skill", true, L.assistDir || 1, 0);
                    logOptOnce(L, "asEnh:" + aAct, "assist enhance Skill act=" + aAct + " el=" + aSt.elapsed.toFixed(2));
                  } else if (L._optHeld && L._optHeld.Skill) {
                    setOptInputHold(L, a, "Skill", false, 0, 0);
                  }
                }
              } else if (enhEnd !== undefined && L._optHeld && L._optHeld.Skill) {
                setOptInputHold(L, a, "Skill", false, 0, 0);
              }
              if (doneCombo) {
                var rc = aProf.potRushCap;
                if (rc && rc.finishAct && hasPot(a, m, rc.pot) && L._asSteps >= rc.maxSteps
                  && aAct !== rc.finishAct && aAct !== rc.stopAtAct && /^rush[123]$/.test(aAct)) {
                  var finMin = (aAct === "rush1") ? 0.25 : (rc.finishMinEl || 0.15);
                  var finForce = (aAct === "rush1") ? 0.32 : (rc.finishForceEl || 0.22);
                  if (aSt.elapsed >= finMin) {
                    var finGrp = rc.finishGrp || 6;
                    var finSwitched = (aSt.elapsed >= finForce)
                      ? (tryChangeSkill(a, rc.finishAct, finGrp, 13) || tryChangeSkill(a, rc.finishAct, finGrp, 2)) : false;
                    if (finSwitched) {
                      releaseAllOptInputs(L, a);
                      logOptOnce(L, "asFin:" + aAct, "assist finisher " + aAct + " -> " + rc.finishAct);
                    } else {
                      setOptInputHold(L, a, "Attack", true, L.assistDir || 1, 0, true, true);
                      logOptOnce(L, "asFinHold:" + aAct, "assist finisher hold " + aAct + " -> " + rc.finishAct);
                    }
                  } else if (!enhActive) {
                    releaseAllOptInputs(L, a);
                  }
                } else if (!enhActive) {
                  releaseAllOptInputs(L, a);
                }
              } else {
                var forceHvyAt = aProf.forceHeavyAt ? aProf.forceHeavyAt[aAct] : undefined;
                var minAEl = (aProf.minElByAct && aProf.minElByAct[aAct] !== undefined) ? aProf.minElByAct[aAct] : 0.16;
                if (forceHvyAt !== undefined) {
                  if (aSt.elapsed >= forceHvyAt) {
                    L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
                    var hvyOffG = isActorOffGround(a);
                    var hvyName = hvyOffG ? "attackHoldAir" : "attackHold";
                    var hvyVia = forceActionVia(a, hvyName, 8);
                    logOptOnce(L, "asHvy:" + aAct + ":" + (hvyVia || "fail"), "assist heavy " + aAct + " -> " + hvyName + " via=" + (hvyVia || "fail") + " el=" + aSt.elapsed.toFixed(2));
                  }
                } else if (minAEl >= 9.0) {
                  /* Auto-transition frames (e.g. Jin attack2_3S -> attack3S, attack3_4S -> attack4S, attackAir2S0 -> attackAir2S):
                   * immediately release held Attack/Skill so LongPressing does not hijack into loopS ("小次元"). */
                  releaseAllOptInputs(L, a);
                } else {
                  var sheathStartOk = !!(aProf.sheathPot && hasPot(a, m, aProf.sheathPot) && (aAct === "rush" || aAct === "attack1" || aAct === "attackAir" || aAct === "attackAir2") && aSt.elapsed < 0.09);
                  var s0Key = "as:" + aAct + ":S0";
                  if (sheathStartOk && !(L._optOnceFired && L._optOnceFired[s0Key])) {
                    (L._optOnceFired = L._optOnceFired || {})[s0Key] = 1;
                    setOptInputHold(L, a, "Skill", true, L.assistDir || 1, 0);
                    setOptInputHold(L, a, "Attack", true, L.assistDir || 1, 0);
                  } else if (aSt.elapsed >= minAEl) {
                    var cmdsUse = ["Attack"];
                    if (aProf.sheathPot && hasPot(a, m, aProf.sheathPot) && (aAct === "rush" || aAct === "rushS" || aAct === "attack1" || aAct === "attack1S" || aAct === "attack2" || aAct === "attack2S" || aAct === "attack3" || aAct === "attack3S")) {
                      cmdsUse = ["Skill", "Attack"];
                    }
                    var heldA = L._optHeld || (L._optHeld = {});
                    var anyHeldA = false;
                    for (var hai = 0; hai < cmdsUse.length; hai++) { if (heldA[cmdsUse[hai]]) anyHeldA = true; }
                    if (anyHeldA) {
                      for (var hri = 0; hri < cmdsUse.length; hri++) setOptInputHold(L, a, cmdsUse[hri], false, 0, 0);
                    } else {
                      var pA = L._optPulse || (L._optPulse = {});
                      var pAK = "as:" + aAct;
                      var recA = pA[pAK] || { ms: 0, f: -999 };
                      var clkA = nowMs();
                      if ((clkA - recA.ms) >= 65 || (C.frames - recA.f) >= 4) {
                        var asCmdDx = (aHid === 101801 && getPtWeaponForm(a)) ? 0 : (L.assistDir || 1);
                        var asCmdDy = (aHid === 103801) ? (L._clAssistDy || 0) : 0;
                        for (var hfi = 0; hfi < cmdsUse.length; hfi++) setOptInputHold(L, a, cmdsUse[hfi], true, asCmdDx, asCmdDy);
                        pA[pAK] = { ms: clkA, f: C.frames };
                      }
                    }
                  } else if (aSt.elapsed >= 0.10 && L._optHeld && (L._optHeld.Attack || L._optHeld.Skill)) {
                    releaseAllOptInputs(L, a);
                  }
                }
              }
            } else if (useAOpt && st === "free" && aProf && aProf.bridgeFreeAfter && aProf.bridgeFreeAfter[L._asCurAct] && !L._asBridgedFree && (L._asSteps | 0) <= (aProf.maxBridgeSteps || 1) && atkAge < 1600) {
              if (aHid === 100301 && !isActorOffGround(a)) {
                /* Noel already landed during rAdrop/rASdrop/a1drop1: do not float-attack from floor. */
              } else if (aHid === 102201 && L.offGround && (function () { var r = relTargetToActor(a); return r && r.valid && (Math.abs(r.dx) > 3.6 || r.dy < -2.2 || r.dy > 2.6); })()) {
                L._asBridgedFree = true;
                logOptOnce(L, "blAirBridgeSkip", "bl air assist bridge skip (out of range)");
              } else {
                L._asBridgedFree = true;
                L.freeStreak = 0;
                releaseAllOptInputs(L, a);
                L.assistDir = faceLockedTarget(a) || L.assistDir || 1;
                if (aHid === 102801) {
                  var rmBrHvy = isActorOffGround(a) ? "attackHoldAir" : "attackHold";
                  var rmBrVia = forceActionVia(a, rmBrHvy, 8);
                  if (!rmBrVia) triggerNormalAttack(a, L.assistDir || 1);
                  logOptOnce(L, "asBridge:" + L._asCurAct, "assist bridge->" + rmBrHvy + " via=" + (rmBrVia || "atk") + " from=" + L._asCurAct);
                } else if (aProf.bridgeFreeMap && aProf.bridgeFreeMap[L._asCurAct]) {
                  var brTgt = aProf.bridgeFreeMap[L._asCurAct];
                  var brVia = forceActionVia(a, brTgt, 4, true);
                  if (!brVia) triggerNormalAttack(a, L.assistDir || 1);
                  logOptOnce(L, "asBridge:" + L._asCurAct, "assist bridge->" + brTgt + " via=" + (brVia || "atk") + " from=" + L._asCurAct);
                } else {
                  triggerNormalAttack(a, L.assistDir || 1);
                  logOptOnce(L, "asBridge:" + L._asCurAct, "assist bridge->attack1 from=" + L._asCurAct);
                }
                continue;
              }
            }
          }
          if (st === "free" && atkAge >= 90) {
            releaseAllOptInputs(L, a);
            if (L.dashAttackSent) {
              sendOptInput(L, a, "Attack", false, 0, 0, false, false);
              L.dashAttackSent = false;
            }
            L.freeStreak = (L.freeStreak | 0) + 1;
            var asDeb = (isFallingFreeAction(a) && !(useAOpt && aProf && aProf.bridgeFreeAfter && aProf.bridgeFreeAfter[L._asCurAct])) ? 1 : FREE_DEBOUNCE_FRAMES;
            if (L.freeStreak >= asDeb) {
              if (tryKokonoePreExitDetonate(L, a, m, isAssistOptEnabled())) continue;
              endLingerAt(i, "assist-end");
              continue;
            }
          } else if (st === "attack" || st === "dash") {
            L.freeStreak = 0;
          }
          if (elMsNow >= (L.maxMs || MAX_ASSIST_MS) || (C.frames - L.startFrame) >= (L.maxFrames || MAX_LINGER_FRAMES)) {
            endLingerAt(i, "assist-timeout");
          }
          continue;
        }
      }
      if (st === "dead" || st === "passive") {
        endLingerAt(i, "return-" + st);
        continue;
      }
      /* Hazama special linger states:
       * 1. Enemy pull (aD3_chain_SP -> SP_throw, from attackU3/attackD23/attackD3): hold Summon until DragMonsterToCaster() runs.
       * 2. Self pull (SPM* -> arrive -> 3x attackAirUp): when chain exists & not already pulling/enemy-pulling. */
      if (L.id === 101401 && L.kind === "attack" && isTagOptEnabled() && isLockAllowingOpt()) {
        var hzAct = actionNameRaw(a);
        var hzSt = optActionState(L, a);
        if (L._hzEnemyPullMode && !L._hzEnemyPullDone) {
          var hzEpAge = nowMs() - (L._hzAd3FiredMs || nowMs());
          if (hzAct === "SP_throw") {
            if (!L._hzEnemyPullStartPos) {
              L._hzEnemyPullStartPos = hzPosTag(a);
              logOptOnce(L, "hzEpStart", "hz enemy-pull SP_throw start slot=" + L.slot + " bul=" + hazamaChainSummary(a).summary + L._hzEnemyPullStartPos);
            }
            if (hzSt.elapsed < 0.28) {
              setOptInputHold(L, a, "Summon", true, 0, 0, true, true);
              L.freeStreak = 0;
              continue;
            }
            L._hzEnemyPullDone = true;
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            logOptOnce(L, "hzEpDone", "hz enemy-pull SP_throw done slot=" + L.slot + " el=" + hzSt.elapsed.toFixed(2) + hzPosTag(a));
          } else if (hzEpAge >= 1400 || (st === "free" && hzEpAge >= 700 && !hazamaChainSummary(a).hasHit)) {
            L._hzEnemyPullDone = true;
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            logOptOnce(L, "hzEpTimeout", "hz enemy-pull timeout slot=" + L.slot + " act=" + hzAct + " bul=" + hazamaChainSummary(a).summary + " age=" + Math.round(hzEpAge) + "ms" + hzPosTag(a));
          } else if (hzAct === "aD3_chain_SP" || (st === "free" && hasHazamaSpChain(a))) {
            /* Hold Summon with zero moveDir so Hazama never sprints across the room in run. */
            setOptInputHold(L, a, "Summon", true, 0, 0, true, true);
            L.freeStreak = 0;
            continue;
          }
        }
        if (L._hzPullMode && !L._hzPullDone) {
          if (/^SP_throw/i.test(hzAct)) {
            if (L._hzPullOrigin === "self-tagout" || L._hzPullOrigin === "self-preexit") {
              /* SPM_start converted to SP_throw (e.g. bullet was spchainHit) instead of self-pulling.
               * Per user spec, tag-out from non-up/down attack with chain MUST pull Hazama himself -> 3x attackAirUp! */
              var hzChainSnap = hazamaChainSummary(a);
              var hzSelfSp1Via = forceActionVia(a, "SPM1", 11, true);
              L._hzPullForceMove = true;
              L._hzPullStartMs = nowMs();
              L._hzPullLastPos = actorWorldPos(a);
              if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
              log("hz self-pull override SP_throw->SPM1 slot=" + L.slot + " via=" + (hzSelfSp1Via || "fail") + " after=" + actionNameRaw(a) + " bul=" + hzChainSnap.summary + hzPosTag(a));
              if (!hzSelfSp1Via) {
                L._hzPullArrived = true;
              }
              L.freeStreak = 0;
              continue;
            }
            /* Enemy pull (蛇咬) triggered natively by aD3_chain_SP / manual SP_throw: NEVER cancel into attackAirUp! */
            L._hzPullDone = true;
            L._hzEnemyPullMode = true;
            if (!L._hzAd3FiredMs) L._hzAd3FiredMs = nowMs();
            if (!L._hzEnemyPullStartPos) L._hzEnemyPullStartPos = hzPosTag(a);
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            log("hz pull->enemy SP_throw slot=" + L.slot + " act=" + hzAct + " el=" + hzSt.elapsed.toFixed(2) + " bul=" + hazamaChainSummary(a).summary + L._hzEnemyPullStartPos);
            L.freeStreak = 0;
            continue;
          }
          var hzIsPullNow = isHazamaPullingAct(hzAct);
          var hzIsPullEnd = /^SP(Air)?M.*end$/i.test(hzAct);
          if (L._hzPullTriggerSelf && !hzIsPullNow && !L._hzPullArrived) {
            var hzCs = hazamaChainSummary(a);
            if (hzCs.count <= 0) {
              L._hzPullDone = true;
              releaseAllOptInputs(L, a);
            } else {
              var hzSpDx = faceLockedTarget(a);
              var hzSpPos0 = actorWorldPos(a);
              /* If chain bullet is already stuck on an enemy (spchainHit), SPM_start would convert to SP_throw at t=0.10s.
               * Launch SPM1 directly toward the target instead, with velocity assist fallback if TrackWithMomentum has no target. */
              var hzDirectSpm1 = hzCs.hasHit && !hzCs.hasNonHit;
              var hzSpStart = hzDirectSpm1 ? "SPM1" : (isActorOffGround(a) ? "SPAirM_start" : "SPM_start");
              try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(hzSpDx, 0)); L._optDirSet = true; } } catch (eHzSpD) { }
              var hzSpVia = forceActionVia(a, hzSpStart, 11, hzDirectSpm1);
              L._hzSelfPullTries = (L._hzSelfPullTries | 0) + 1;
              if (hzSpVia) {
                L._hzPullTriggerSelf = false;
                L._hzPullForceMove = hzDirectSpm1;
                L._hzPullStartMs = nowMs();
                L._hzPullLastPos = hzSpPos0;
                log("hz self-pull start slot=" + L.slot + " act=" + hzSpStart + " direct=" + (hzDirectSpm1 ? 1 : 0) + " via=" + hzSpVia + " after=" + actionNameRaw(a) + " bul=" + hzCs.summary + hzPosTag(a) + " dx=" + hzSpDx);
              } else if (L._hzSelfPullTries >= 12) {
                L._hzPullDone = true;
                releaseAllOptInputs(L, a);
                log("hz self-pull fail slot=" + L.slot + " act=" + hzSpStart + " bul=" + hzCs.summary);
              }
              L.freeStreak = 0;
              continue;
            }
          }
          var hzPullRel = relTargetToActor(a);
          var hzPullDist = (hzPullRel && hzPullRel.valid) ? hzPullRel.dist : 999;
          var hzPullAge = nowMs() - (L._hzPullStartMs || L.startMs || 0);
          var hzCurPos = actorWorldPos(a);
          var hzMoved = (hzCurPos && L._hzPullLastPos) ? Math.hypot(hzCurPos.x - L._hzPullLastPos.x, hzCurPos.y - L._hzPullLastPos.y) : 999;
          if (hzCurPos) L._hzPullLastPos = hzCurPos;
          var hzZeroPullVel = function () {
            if (L._optDirSet && a && a.Input && typeof a.Input.ForceSetMoveDir === "function") {
              try { a.Input.ForceSetMoveDir(v2ToFp2(0, 0)); } catch (eHzMd0) { }
              L._optDirSet = false;
            }
            if (!L._hzPullForceMove) return;
            try {
              if (a.ActorPosition && typeof a.ActorPosition.ForceSetCurrentPhysicsVelocity === "function") {
                a.ActorPosition.ForceSetCurrentPhysicsVelocity(v2ToFp2(0, 0));
              }
            } catch (eHzZv) { }
          };
          var hzDrivePullVel = function () {
            if (!L._hzPullForceMove || !hzPullRel || !hzPullRel.valid || hzPullDist <= 2.4) return false;
            try {
              var apVel = a.ActorPosition;
              if (apVel && typeof apVel.ForceSetCurrentPhysicsVelocity === "function") {
                var vxP = (hzPullRel.dx / hzPullDist) * 22;
                var vyP = (hzPullRel.dy / hzPullDist) * 22;
                apVel.ForceSetCurrentPhysicsVelocity(v2ToFp2(vxP, vyP));
                logOptOnce(L, "hzForceVel", "hz self-pull vel assist vx=" + vxP.toFixed(1) + " vy=" + vyP.toFixed(1) + " dist=" + hzPullDist.toFixed(1));
                return true;
              }
            } catch (eHzPv) { }
            return false;
          };
          var hzForceStillFlying = !!(L._hzPullForceMove && hzPullRel && hzPullRel.valid && hzPullDist > 2.4 && hzPullAge < 600 && !(hzPullAge >= 180 && hzMoved < 0.04));
          if (hzForceStillFlying && !L._hzPullArrived) {
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            hzDrivePullVel();
            L.freeStreak = 0;
            continue;
          }
          if (hzIsPullEnd && !L._hzPullArrived) {
            L._hzPullArrived = true;
            hzZeroPullVel();
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            log("hz pull ended->arrived slot=" + L.slot + " act=" + hzAct + " dist=" + (hzPullDist < 900 ? hzPullDist.toFixed(1) : "?") + " age=" + Math.round(hzPullAge) + "ms" + hzPosTag(a));
          } else if (hzIsPullNow && !L._hzPullArrived) {
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            var hzArriveDist = L._hzPullForceMove ? 2.4 : 2.8;
            if ((L._hzPullForceMove && hzPullDist <= hzArriveDist) || (hzPullAge >= 100 && hzPullDist <= hzArriveDist) || (hzPullAge >= 300 && hzMoved < 0.04) || hzPullAge >= 800) {
              L._hzPullArrived = true;
              hzZeroPullVel();
              log("hz pull arrived slot=" + L.slot + " act=" + hzAct + " dist=" + (hzPullDist < 900 ? hzPullDist.toFixed(1) : "?") + " age=" + Math.round(hzPullAge) + "ms moved=" + (hzMoved < 900 ? hzMoved.toFixed(2) : "?") + hzPosTag(a));
            } else {
              hzDrivePullVel();
              L.freeStreak = 0;
              continue;
            }
          } else if (!hzIsPullNow && !L._hzPullTriggerSelf && !L._hzPullArrived && !L._hzPullDone) {
            /* Left SPM* (e.g., SPM1_6end -> stand) before arrival check fired: never sit frozen in stand! */
            L._hzPullArrived = true;
            hzZeroPullVel();
            if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
            log("hz pull left-pull->arrived slot=" + L.slot + " act=" + hzAct + " dist=" + (hzPullDist < 900 ? hzPullDist.toFixed(1) : "?") + " age=" + Math.round(hzPullAge) + "ms" + hzPosTag(a));
          }
          if (L._hzPullArrived) {
            if (!hasPot(a, m, 6604)) {
              L._hzPullDone = true;
              releaseAllOptInputs(L, a);
            } else if (hzAct === "attackAirUp") {
              if (L._hzAirUpKey !== hzSt.key) {
                L._hzAirUpKey = hzSt.key;
                L._hzAirUpCount = (L._hzAirUpCount | 0) + 1;
                log("hz pull attackAirUp slot=" + L.slot + " n=" + L._hzAirUpCount + "/3");
              }
              if ((L._hzAirUpCount | 0) >= 3) {
                if (hzSt.elapsed >= 0.30) {
                  L._hzPullDone = true;
                  releaseAllOptInputs(L, a);
                }
              } else if (hzSt.elapsed >= 0.22) {
                var hzAuDx = faceLockedTarget(a);
                if (!forceActionVia(a, "attackAirUp", 4)) {
                  setOptInputHold(L, a, "Attack", true, hzAuDx, 1);
                }
              } else if (L._optHeld && L._optHeld.Attack) {
                setOptInputHold(L, a, "Attack", false, 0, 0);
              }
              L.freeStreak = 0;
              continue;
            } else if ((L._hzAirUpCount | 0) >= 3) {
              L._hzPullDone = true;
              releaseAllOptInputs(L, a);
            } else {
              var hzAuDx0 = faceLockedTarget(a);
              if (L._optHeld && L._optHeld.Summon) setOptInputHold(L, a, "Summon", false, 0, 0);
              var hzAuVia = forceActionVia(a, "attackAirUp", 4);
              if (!hzAuVia) {
                L._hzAirUpTries = (L._hzAirUpTries | 0) + 1;
                setOptInputHold(L, a, "Attack", true, hzAuDx0, 1);
                if (L._hzAirUpTries > 20) {
                  L._hzPullDone = true;
                  releaseAllOptInputs(L, a);
                }
              }
              L.freeStreak = 0;
              continue;
            }
          }
          if (!L._hzPullDone) {
            if (elMsNow >= (L.maxMs || 4500) || (C.frames - L.startFrame) >= (L.maxFrames || 360)) {
              L._hzPullDone = true;
              releaseAllOptInputs(L, a);
            } else {
              L.freeStreak = 0;
              continue;
            }
          }
        }
      }
      /* Lambda attack1 (5701+5702) repeat x2: after attack1 cancels into run, immediately re-fire attack1 (up to 3 total 5C0 blades). */
      if (L.id === 102801 && L.kind === "attack" && L._rmAtk1ChainActive && (L._rmAtk1Count | 0) < 3 && st === "free" && isTagOptEnabled() && isLockAllowingOpt()) {
        var rmNxDx = faceLockedTarget(a);
        try { if (a.Input && typeof a.Input.ForceSetMoveDir === "function") { a.Input.ForceSetMoveDir(v2ToFp2(rmNxDx || 1, 0)); L._optDirSet = true; } } catch (eRmNxD) { }
        var rmNxVia = forceActionVia(a, "attack1", 1);
        L._rmAtk1Tries = (L._rmAtk1Tries | 0) + 1;
        if (rmNxVia) {
          log("rm attack1 repeat->" + ((L._rmAtk1Count | 0) + 1) + "/3 via=" + rmNxVia + " after=" + actionNameRaw(a) + " dx=" + rmNxDx);
          L.freeStreak = 0;
          continue;
        }
        if (L._rmAtk1Tries >= 12) {
          L._rmAtk1ChainActive = false;
        } else {
          L.freeStreak = 0;
          continue;
        }
      }
      /* Rachel lightrod tap-chain: keep re-casting skill/skillAir/skillEX/skillAirEX between free frames until all rc_lightrod are depleted (or MP < 25). */
      if (L.id === 100401 && L.kind === "attack" && L._rcRodTapActive && st === "free" && isTagOptEnabled() && isLockAllowingOpt()) {
        var rcRods2 = countRachelLightrods(a);
        var rcMp2 = actorMp(a, 2);
        var rcHas6408b = hasPot(a, m, 6408);
        var rcLive2 = rcHas6408b ? rcRods2.total : rcRods2.idle;
        if ((L._rcRodCasts | 0) >= 12 || (isFinite(rcMp2) && rcMp2 < 25) || rcLive2 <= 0) {
          L._rcRodTapActive = false;
        } else {
          var rcAir2 = isActorOffGround(a);
          var rcHas6407b = hasPot(a, m, 6407);
          var rcNext2 = rcAir2 ? (rcHas6407b ? "skillAirEX" : "skillAir") : (rcHas6407b ? "skillEX" : "skill");
          if (tryChangeSkill(a, rcNext2, 2, 13) || tryChangeSkill(a, rcNext2, 2, 2)) {
            L._rcRodCasts = (L._rcRodCasts | 0) + 1;
            L._rcRodWaitStartMs = 0;
            L._rcRodFreeTries = 0;
            logOptOnce(L, "rcRodFreeCast:" + L._rcRodCasts, "rc lightrod free-cast #" + L._rcRodCasts + " -> " + rcNext2 + " idle=" + rcRods2.idle + " busy=" + rcRods2.busy);
            L.freeStreak = 0;
            continue;
          }
          L._rcRodFreeTries = (L._rcRodFreeTries | 0) + 1;
          if (L._rcRodFreeTries >= 12) L._rcRodTapActive = false;
          else { L.freeStreak = 0; continue; }
        }
      }
      if (L.id === 100501 && L.kind === "attack" && st === "free" && isTagOptEnabled() && isLockAllowingOpt()
        && /^(pa|padrop|pajump|paswitch)$/.test(actionNameRaw(a))) {
        st = "attack";
      }
      if (L.id === 103101 && L.kind === "attack" && st === "free" && (L._ntDashStage | 0) > 0
        && /^(dodge|dodgeAir)$/i.test(actionNameRaw(a))) {
        st = "dash";
      }
      if (L.id === 101801 && L.kind === "attack" && st === "free" && L._ptMoonBombsActive && isTagOptEnabled() && isLockAllowingOpt()
        && (actionNameRaw(a) === "moonloop" || actionNameRaw(a) === "moonloopEX")) {
        st = "attack";
      }
      if (L.id === 103801 && L.kind === "attack" && st === "free" && L._clHoverActive && actorBuffStack(a, "cells_hover") > 0
        && (nowMs() - (L._clHoverStartMs || 0)) < 2200 && isTagOptEnabled() && isLockAllowingOpt()) {
        st = "attack";
      }
      /* Dash is NOT free state: only despawn lingering teammates once truly free/idle */
      if (st === "free") {
        L.freeStreak = (L.freeStreak | 0) + 1;
        var rfDeb = isFallingFreeAction(a) ? 1 : FREE_DEBOUNCE_FRAMES;
        if (L.freeStreak >= rfDeb) {
          /* Hazama pre-exit self-pull: if a chain bullet still exists after finishing a non-up/down attack, pull self in & 3x attackAirUp. */
          if (L.id === 101401 && L.kind === "attack" && !L._hzPullTriedOnExit && !L._hzPullMode && !L._hzEnemyPullMode && !L._hzAd3FiredMs && isTagOptEnabled() && isLockAllowingOpt()) {
            L._hzPullTriedOnExit = true;
            if (hasHazamaSpChain(a)) {
              L._hzPullMode = true;
              L._hzPullTriggerSelf = true;
              L._hzPullOrigin = "self-preexit";
              L._hzPullForceMove = false;
              L._hzPullArrived = false;
              L._hzPullDone = false;
              L._hzPullStartMs = nowMs();
              L._hzSelfPullTries = 0;
              L.maxFrames = 360;
              L.maxMs = 4500;
              L.freeStreak = 0;
              log("hz pre-exit self-pull slot=" + L.slot);
              continue;
            }
          }
          /* Noel pre-exit MP reload: if MP < 50% and Up+Skill (5512) CD is ready, reload before despawning */
          if (L.id === 100301 && L.kind === "attack" && !L._noelReloadTried && isTagOptEnabled()) {
            var noCurMp = actorMp(a, 2);
            var noMaxMp = actorMpMax(a, 2);
            if (isFinite(noCurMp) && isFinite(noMaxMp) && noMaxMp > 0 && (noCurMp / noMaxMp) < 0.5
              && hasPot(a, m, 5512) && isTriggerCdReady(a, 5512)) {
              var noRelAct = isActorOffGround(a) ? "DendEXAir" : "DendEX";
              L._noelReloadTried = true;
              L.freeStreak = 0;
              var relOk = tryChangeSkill(a, noRelAct, 2, 13) || tryChangeSkill(a, noRelAct, 2, 0);
              if (!relOk) relOk = sendOptInput(L, a, "Skill", true, 0, 1, true, false);
              if (relOk) {
                log("noel pre-exit reload slot=" + L.slot + " act=" + noRelAct + " mp=" + noCurMp.toFixed(1) + "/" + noMaxMp.toFixed(1));
                continue;
              }
            }
          }
          /* Kokonoe pre-exit detonation: if Down+Attack (5826) is learned and active kkbullet_boom/kkbulletlaser parts remain, detonate before despawning */
          if (L.id === 102501 && L.kind === "attack" && tryKokonoePreExitDetonate(L, a, m, isTagOptEnabled())) {
            continue;
          }
          /* Icey pre-exit mark detonation: if target carries icey_excution_ok within range, trigger excution_prepare* once before despawning */
          if (L.id === 103701 && L.kind === "attack" && tryIceyPreExitExcution(L, a, m, isTagOptEnabled())) {
            continue;
          }
          endLingerAt(i, "return-" + st);
          continue;
        }
      } else {
        L.freeStreak = 0;
        if (st === "attack"
          || (L.id === 101101 && st === "dash" && /^(dash|dashB|dashC)$/i.test(actionNameRaw(a)))
          || (L.id === 103101 && st === "dash" && /^(dash|dashAir|dodge|dodgeAir)$/i.test(actionNameRaw(a)) && (L._ntDashStage | 0) > 0)
          || (L.id === 101801 && st === "dash" && /^(dashDown|dashDownAir|dashDLoop)$/.test(actionNameRaw(a)))
          || (L.id === 102201 && st === "dash" && /^(dashSkill_ok|dashSkillAir_ok|dashSkillHold_ok|dashSkillAirHold_ok|dashSkillHold_dend|dashSP0|dashSP0Air|dashSP_hit)$/.test(actionNameRaw(a)))
          || (L.id === 101401 && /^(D66|D44)(Air)?$/.test(actionNameRaw(a)))
          || (L.id === 103501 && st === "dash" && /^dash(2|3|end|endAir|Air|Air2|Air3|Airend|ARend|AAend)?$/i.test(actionNameRaw(a)))) {
          try { stepLingerOpt(L, a, m); } catch (eOpt) { logOptOnce(L, "tickStepErr", "stepLingerOpt EXC " + eOpt); }
        }
      }
      var elMs = elMsNow;
      var capMs = L.maxMs || MAX_LINGER_MS;
      var capFr = L.maxFrames || MAX_LINGER_FRAMES;
      if ((isFinite(elMs) && elMs >= capMs) || (C.frames - L.startFrame) >= capFr) {
        endLingerAt(i, "timeout");
      }
    }
  }

  /* --------------------------------------------------- register channels */
  try {
    if (!BJ.prototype.__lsComboTick) {
      var orig = BJ.prototype.NotifyTimeTick;
      BJ.prototype.NotifyTimeTick = function (dt) {
        try { tick(); } catch (e) { if (!C._tickExcLogged) { C._tickExcLogged = 1; log("tick EXC " + e); } }
        if (typeof orig === "function") return orig.apply(this, arguments);
      };
      BJ.prototype.__lsComboTick = 1;
      log("hook: NotifyTimeTick patched (tag)");
    }
  } catch (e) { log("hook NotifyTimeTick fail " + e); }

  try {
    var T = G.BB_HUD_TICKS = G.BB_HUD_TICKS || {};
    if (!T["squad-combo"]) {
      T["squad-combo"] = function (ui, dt) { try { tick(); } catch (e) { if (!C._tickExcLogged) { C._tickExcLogged = 1; log("tick EXC " + e); } } };
      log("hook: BB_HUD_TICKS[squad-combo] registered (tag)");
    }
  } catch (e) { log("hook BB_HUD_TICKS fail " + e); }

  var tagApi = {
    version: 2,
    state: C,
    classify: classifyActorState,
    isPassive: isPassiveState,
    isAttack: isAttackState,
    isDash: isDashState,
    isOffGround: isActorOffGround,
    shouldLinger: shouldLinger,
    isLingering: function (m) { return findLingerIndex(m) >= 0; },
    isAssist: isAssist,
    isLingeringActor: isLingeringActor,
    playVanishVfx: playVanishVfx,
    beginLinger: beginLinger,
    beginAssist: beginAssist,
    beginDeadLinger: beginDeadLinger,
    applySpawnPhase: applySpawnPhase,
    restoreCellsHeadSafe: restoreCellsHeadSafe,
    reclaim: reclaim,
    placeAndDash: placeAndDash,
    computeEntryPlacement: computeEntryPlacement,
    computePlungePlacement: computePlungePlacement,
    flushAll: flushAll,
    busy: function () { return C.lingers.length > 0; },
    finish: function (reason) {
      /* "a-swap" comes from squad.js's own switchTo/activate entry: never wipe existing lingers mid-swap */
      if (reason === "a-swap") return false;
      return flushAll(reason || "api") > 0;
    },
    __t: {
      tick: tick,
      classify: classifyActorState,
      isPassive: isPassiveState,
      isAttack: isAttackState,
      computeSafeBehindPos: computeSafeBehindPos,
      pickDashAction: pickDashAction,
      beginLinger: beginLinger,
      beginDeadLinger: beginDeadLinger,
      forceDeadAction: forceDeadAction,
      reclaim: reclaim,
      flushAll: flushAll,
      placeAndDash: placeAndDash,
      triggerTagSlowMotion: triggerTagSlowMotion,
      isOptModeEnabled: isOptModeEnabled,
      isTagOptEnabled: isTagOptEnabled,
      isAssistOptEnabled: isAssistOptEnabled,
      stepLingerOpt: stepLingerOpt,
      relTargetToActor: relTargetToActor,
      hasPot: hasPot
    }
  };

  G.__lsTag = tagApi;
  G.__lsCombo = tagApi;
  log("attach ver=2 tag-assist active (legacy Alt+F disabled)");
})();
