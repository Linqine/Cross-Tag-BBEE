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
  var MAX_LINGER_MS = 4500;     // wall-clock linger safety cap (~4.5s across 60/144/240fps)
  var MAX_OPT_LINGER_MS = 8500; // extended cap when optMode extends multi-stage ultimates
  var MAX_LINGER_FRAMES = 600;  // frame-based safety fallback if clock unavailable
  var MAX_OPT_LINGER_FRAMES = 960;
  var FREE_DEBOUNCE_FRAMES = 2; // require 2 consecutive non-attack frames to bridge sub-action handoffs
  var MAX_DEAD_LINGER_MS = 5000; // safety cap for lingering death animation + WaitDestroy
  var MAX_DEAD_LINGER_FRAMES = 1500; // high-FPS fallback (~6s+ at 240fps, never cuts mid-anim at 120fps)
  var MAX_LINGER_COUNT = 3;     // max concurrent finishing teammates
  var VANISH_VFX_PRIMARY = "Common/LSHeroOut_001";
  var VANISH_VFX_ALT = "Monster/Ph/ph_teleport_01";
  var TAG_SLOW_DURATION = 0.3;   // matches vanilla ShowSlow (extreme dodge): Fp = 0.3s
  var TAG_SLOW_SCALE = 0.1;      // matches vanilla ShowSlow (extreme dodge): Fp = 0.1x
  var TAG_SLOW_COOLDOWN_MS = 250; // brief anti-spam guard on rapid switches

  var C = G.__LS_COMBO = {
    ver: 2,
    legacyDisabled: true,
    frames: 0,
    tickFrame: -1,
    lastSlowMs: 0,
    lingers: [],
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
  var FREE_NUM = { 0: 1, 2: 1, 3: 1, 4: 1, 9: 1, 12: 1, 13: 1, 16: 1, 18: 1 };
  var FREE_STR = { None: 1, Standby: 1, Walk: 1, Run: 1, Drop: 1, ProtectStandby: 1, FallOffPassable: 1, MoveAir: 1, Squat: 1 };

  function actionTypeRaw(a) {
    try { return a && a.ActionMgr ? a.ActionMgr.CurrentActionType : null; } catch (e) { return null; }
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
        if (!isOptModeEnabled()) {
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
  var OPT_CMD_FALLBACK = { Attack: 1, Skill: 3, Summon: 5, Dash: 55 };
  function resolveInputCmd(cmdKey) {
    try {
      if (CS.GamePlay && CS.GamePlay.InputCmd && CS.GamePlay.InputCmd[cmdKey] !== undefined) {
        return CS.GamePlay.InputCmd[cmdKey];
      }
    } catch (e) { }
    return OPT_CMD_FALLBACK[cmdKey] !== undefined ? OPT_CMD_FALLBACK[cmdKey] : 0;
  }
  function isOptModeEnabled() {
    try {
      if (typeof G.__lsSquad_getOpt === "function") return String(G.__lsSquad_getOpt("optMode") || "off").toLowerCase() === "on";
    } catch (e) { }
    try { if (S && S.opts) return String(S.opts.optMode || "off").toLowerCase() === "on"; } catch (e2) { }
    return false;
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
  function sendOptInput(L, a, cmdKey, pressed, dirX, dirY, isEdge) {
    try {
      var inp = a && a.Input;
      if (!inp) return false;
      var cmd = resolveInputCmd(cmdKey);
      var src = scriptBlockSource();
      var pid = 0;
      try { pid = num(inp.PlayerId); } catch (e0) { }
      var dir = v2ToFp2(dirX || 0, dirY || 0);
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
      try { if (inp.AddInputCmdBlock) inp.AddInputCmdBlock(cmd, src); } catch (e5) { }
      return okCall;
    } catch (e) {
      logOptOnce(L, "sendErr:" + cmdKey, "sendOptInput EXC " + e);
      return false;
    }
  }
  function setOptInputHold(L, a, cmdKey, wantHeld, dirX, dirY) {
    if (!L) return false;
    var held = L._optHeld || (L._optHeld = {});
    var want = !!wantHeld;
    var wasHeld = !!held[cmdKey];
    if (wasHeld === want) {
      if (want && a && a.Input && typeof a.Input.GetCmdStatus === "function") {
        try {
          var st = a.Input.GetCmdStatus(resolveInputCmd(cmdKey));
          if (st && !st.Pressing) {
            return sendOptInput(L, a, cmdKey, true, dirX, dirY, false);
          }
        } catch (eRe) { }
      }
      return false;
    }
    held[cmdKey] = want;
    return sendOptInput(L, a, cmdKey, want, dirX, dirY, want);
  }
  function releaseAllOptInputs(L, a) {
    if (!L || !L._optHeld) return;
    var keys = Object.keys(L._optHeld);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (L._optHeld[k]) {
        sendOptInput(L, a, k, false, 0, 0, false);
        L._optHeld[k] = false;
      }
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
  function initLingerOptState(L, a) {
    if (!L) return;
    L._optHeld = {};
    L._optPulse = {};
    L._optLogs = {};
    L._optSpStart = actorMp(a, 3);
    L._optPrevSp = L._optSpStart;
    L._optSpAccum = 0;
    L._optTimeDrainAccum = 0;
    L._optSpLastMs = nowMs();
    L._noelSkillPulseDone = false;
    L._noelUltraFired = false;
    L._noelUltraDone = false;
    L._noelUltraLoopSynced = false;
    L._jinUltraCapped = false;
    L._hzLoopCasts = 0;
    L._hzLoopTrigKey = null;
    L._hzFallbackKey = null;
    L._esUltra2Done = false;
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
    skill3: 1, skill3loop: 1, attackD_skill3: 1, attackD_skill3EX: 1, attackD_skill3EX0: 1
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
    skillD_2: 0.30, skillDAir_2: 0.30, skillZ1: 0.30, skillZEX1: 0.30, skillZEX2: 0.30,
    skillC: 0.45, skillCAir: 0.45, skillCdrop: 0.45
  };

  function stepLingerOpt(L, a, m) {
    if (!L || !a || L.kind !== "attack") {
      if (L) releaseAllOptInputs(L, a);
      return;
    }
    var st = optActionState(L, a);
    var act = st.name;
    var el = st.elapsed;

    /* Manual hard-mark integration (branch: feat/lock-on). Never touches active player B. */
    var TGT = G.__lsTarget;
    if (TGT && typeof TGT.hasMark === "function" && TGT.hasMark() && typeof TGT.getPos === "function") {
      try {
        var tPos = TGT.getPos();
        var aPos = actorWorldPos(a);
        if (tPos && aPos && Math.abs(tPos.x - aPos.x) > 0.6 && el < 0.12 && L._lastFaceKey !== st.key) {
          L._lastFaceKey = st.key;
          var wantDir = (tPos.x > aPos.x) ? 1 : -1;
          if (num(a.Dir) !== wantDir) {
            a.Dir = wantDir;
            logOptOnce(L, "face:" + st.key, "linger face target dir=" + wantDir + " act=" + act);
          }
        }
      } catch (eFace) { }
    }

    if (!isOptModeEnabled()) {
      releaseAllOptInputs(L, a);
      return;
    }
    /* Stop-loss: stop burning SP/MP when the room is cleared or the marked target died during this linger */
    if (TGT && typeof TGT.hasAnyAliveMonster === "function") {
      try {
        var markDead = (typeof TGT.wasRecentlyKilledMark === "function") &&
          TGT.wasRecentlyKilledMark(1500) &&
          TGT.state && TGT.state.lastClearMs >= (L.startMs || 0);
        if (markDead || !TGT.hasAnyAliveMonster()) {
          releaseAllOptInputs(L, a);
          logOptOnce(L, "tgtStop", "linger opt stop-loss reason=" + (markDead ? "mark-dead" : "room-clear"));
          return;
        }
      } catch (eSl) { }
    }

    var hid = heroIdOf(a, m);
    if (!(hid > 0) || hid === 101101) { /* Hakumen 101101 intentionally excluded */
      releaseAllOptInputs(L, a);
      return;
    }
    var mp = actorMp(a, 2);
    var sp = actorMp(a, 3);
    var desiredHold = null; // { cmd, dx, dy }
    var desiredPulse = null; // { cmd, intervalMs, dx, dy }

    if (hid === 100201) { /* Jin: SP Ultra charge (<=200 SP cap) + Flash P5418 sheath (ground only) */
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
      } else if (JIN_FLASH_ACTS[act] && !isActorOffGround(a)
        && hasPot(a, m, 5417) && hasPot(a, m, 5418)) {
        var needJinMp = (hasPot(a, m, 5431) && hasPot(a, m, 5432)) ? -50 : 0;
        if ((!isFinite(mp) || mp >= needJinMp) && el >= 0.35) {
          if (tryChangeSkill(a, "skill3plus", 2, 13) || tryChangeSkill(a, "skill3plus", 2, 2)) {
            logOptOnce(L, "jinFlash:" + act, "jin skill3plus from=" + act);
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
        var canBoom = !isFinite(mp) || (hasPot(a, m, 5525) ? mp >= -1 : mp >= 0);
        if (canBoom) {
          if (el < 0.85) {
            desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
          } else {
            var boomAct = (act.indexOf("Air") >= 0) ? "skill_DownAir_Boom" : "skill_Down_Boom";
            tryChangeSkill(a, boomAct, 2, 2);
            logOptOnce(L, "noDownBoom", "noel boom=" + boomAct);
          }
        }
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
            if (tryChangeSkill(a, tgtNoel, 2, 2) || tryChangeSkill(a, tgtNoel, 0, 0)
              || (tgtNoel !== altNoel && (tryChangeSkill(a, altNoel, 2, 2) || tryChangeSkill(a, altNoel, 0, 0)))) {
              L._noelSkillPulseDone = true;
              logOptOnce(L, "noSkillCont", "noel skill cont=" + tgtNoel + " from=" + act);
            } else {
              desiredPulse = { cmd: "Skill", intervalMs: 40, dx: 0, dy: 0, onceFlag: "_noelSkillPulseDone" };
            }
          }
        }
      }
    } else if (hid === 100401) { /* Rachel: P6436 hold Skill */
      if ((act === "skillU0" || act === "skillU1" || act === "skillU1loopUp" || act === "skillU1loopAir" || act === "skillU1loop")
        && hasPot(a, m, 6436) && el < 3.5) {
        desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
        logOptOnce(L, "rcHold:" + act, "rc hold Skill act=" + act);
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
      }
    } else if (hid === 101801) { /* Platinum: P5226 hold Attack */
      if ((act === "Ultra3loop" || act === "Ultra3ok") && hasPot(a, m, 5226) && (!isFinite(sp) || sp > -99)) {
        desiredHold = { cmd: "Attack", dx: 0, dy: 0 };
      }
    } else if (hid === 102201) { /* Bullet: P6722 pulse Attack */
      if ((act === "Ultra_ok2" || act === "Ultra_ok2loop") && hasPot(a, m, 6722) && el >= 0.15) {
        desiredPulse = { cmd: "Attack", intervalMs: 120, dx: 0, dy: 0 };
      }
    } else if (hid === 102801) { /* Lambda-No.11 RM: P5709 neutral Attack follow-up + P5717 MP charge */
      var wMin = RM_SWORD_FOLLOW_WINDOW[act];
      if (wMin !== undefined && hasPot(a, m, 5709) && el >= wMin && el <= 0.85) {
        desiredPulse = { cmd: "Attack", intervalMs: 140, dx: 0, dy: 0 };
      } else if ((act === "skillZ0" || act === "skillZ" || act === "skillZhold1") && hasPot(a, m, 5717)) {
        if (isFinite(mp) && mp < 50) {
          if (act === "skillZhold1") tryChangeSkill(a, "skillZ1", 2, 2);
        } else if (isFinite(mp) && mp < 100) {
          if (act === "skillZhold1" && el >= 0.65) tryChangeSkill(a, "skillZEX1", 2, 2);
          else desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
        } else {
          if (act === "skillZhold1" && el >= 1.50) tryChangeSkill(a, "skillZEX2", 2, 2);
          else desiredHold = { cmd: "Skill", dx: 0, dy: 0 };
        }
      } else if (act === "skillZhold2" && hasPot(a, m, 5717)) {
        tryChangeSkill(a, "skillZEX2", 2, 2) || tryChangeSkill(a, "skillZEX1", 2, 2) || tryChangeSkill(a, "skillZ1", 2, 2);
      }
    } else if (hid === 103101) { /* Naoto: P6927+P6920 pulse Attack */
      if ((act === "ultra_ok_loop1" || act === "ultra_ok_loop2" || act === "ultra_ok_loop3")
        && hasPot(a, m, 6927) && hasPot(a, m, 6920) && el >= 0.15) {
        desiredPulse = { cmd: "Attack", intervalMs: 140, dx: 0, dy: 0 };
      }
    } else if (hid === 103401) { /* Es: SP Ultra 2nd slash (wait >=0.75s so 1st slash finishes) + Down+Skill 3-hit blade wave */
      if ((act === "UltraDash" || act === "UltraDashEX") && !L._esUltra2Done && hasPot(a, m, 5608) && el >= 0.75) {
        if (tryChangeSkill(a, "UltraDashAirEX", 2, 13) || tryChangeSkill(a, "UltraDashAir", 2, 13)) {
          L._esUltra2Done = true;
          logOptOnce(L, "esUltra2:" + act, "es UltraDashAir from=" + act + " el=" + el.toFixed(2));
        } else {
          desiredPulse = { cmd: "Skill", intervalMs: 140, dx: 0, dy: 1 };
        }
      } else {
        var wEs = ES_DOWN_WAVE_NEXT[act];
        if (wEs && hasPot(a, m, 5607) && el >= wEs.wait && (!isFinite(mp) || mp >= wEs.needMp)) {
          tryChangeSkill(a, wEs.tgt, 2, 13);
        }
      }
    }

    var held = L._optHeld || (L._optHeld = {});
    var pulse = L._optPulse || (L._optPulse = {});
    var allCmds = ["Attack", "Skill", "Summon"];
    var clk = nowMs();
    for (var ci = 0; ci < allCmds.length; ci++) {
      var k = allCmds[ci];
      if (desiredHold && desiredHold.cmd === k) {
        setOptInputHold(L, a, k, true, desiredHold.dx, desiredHold.dy);
      } else if (desiredPulse && desiredPulse.cmd === k) {
        if (held[k]) {
          setOptInputHold(L, a, k, false, 0, 0);
        } else {
          var pRec = pulse[k] || { ms: 0, f: -999 };
          var fStep = Math.max(2, Math.round((desiredPulse.intervalMs || 120) / 16));
          if ((clk - pRec.ms) >= (desiredPulse.intervalMs || 120) || (C.frames - pRec.f) >= fStep) {
            if (setOptInputHold(L, a, k, true, desiredPulse.dx, desiredPulse.dy)) {
              pulse[k] = { ms: clk, f: C.frames };
              if (desiredPulse.onceFlag) L[desiredPulse.onceFlag] = true;
            }
          }
        }
      } else if (held[k]) {
        setOptInputHold(L, a, k, false, 0, 0);
      }
    }
    /* Post-apply: ensure Hazama Ultra0 LongPressing (>=0.35s) holds true before TimeEnd even on late takeover */
    if (hid === 101401 && act === "Ultra0" && el >= 0.45 && desiredHold && desiredHold.cmd === "Skill") {
      try {
        var hzStPost = a && a.Input && typeof a.Input.GetCmdStatus === "function"
          ? a.Input.GetCmdStatus(resolveInputCmd("Skill")) : null;
        if (hzStPost && hzStPost.LastPressTimeStamp !== undefined && a.Time !== undefined) {
          var hzDur = fp(a.Time) - fp(hzStPost.LastPressTimeStamp);
          if (!isFinite(hzDur) || hzDur < 0.35) {
            hzStPost.LastPressTimeStamp = f2(Math.max(0, fp(a.Time) - 0.35));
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
    if (L) releaseAllOptInputs(L, a);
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
    if (L.kind !== "dead" && pos && reason !== "room" && reason !== "external") {
      playVanishVfx(S.battle, pos.x, pos.y, a);
    }
    if (reason !== "reenter") {
      sqDeactivate(m, L.kind === "dead" ? "dead-end" : "deferred");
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

  function flushAll(reason) {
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
      if (a.Grab && (a.Grab.IsGrabbing || (a.Grab.Grabbings && num(a.Grab.Grabbings.Count) > 0))) {
        if (typeof a.Grab.Clear === "function") a.Grab.Clear();
        log("linger break grab slot=" + pm.idx + " id=" + pm.id + " action=" + actionName);
      }
    } catch (eGb) { }
    try { a.StopAI(true); } catch (eAi) { }
    setInputBlocked(a, true);
    try { if (G.__lsSquad && G.__lsSquad.__t && typeof G.__lsSquad.__t.ensureTagTriggers === "function") G.__lsSquad.__t.ensureTagTriggers(pm, "linger"); } catch (eTt) { }
    enableBehitSafe(a, pm);
    setActorAlphaSafe(a, LINGER_ALPHA);

    var pos = (ctx && ctx.pos) ? ctx.pos : actorWorldPos(a);
    var entry = {
      kind: "attack",
      member: pm,
      slot: pm.idx,
      id: pm.id,
      actor: a,
      startFrame: C.frames,
      startMs: nowMs(),
      maxFrames: isOptModeEnabled() ? MAX_OPT_LINGER_FRAMES : MAX_LINGER_FRAMES,
      maxMs: isOptModeEnabled() ? MAX_OPT_LINGER_MS : MAX_LINGER_MS,
      freeStreak: 0,
      startAction: actionName,
      startAutoId: actionAutoId,
      lastPos: pos
    };
    initLingerOptState(entry, a);
    C.lingers.push(entry);
    try { stepLingerOpt(entry, a, pm); } catch (eOpt0) { logOptOnce(entry, "initStepErr", "stepLingerOpt0 EXC " + eOpt0); }
    log("linger begin slot=" + pm.idx + " id=" + pm.id + " action=" + actionName +
        " auto=" + actionAutoId + " activeLingers=" + C.lingers.length);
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

  function pickDashAction(mgr, offGround) {
    if (!mgr) return null;
    var cands = offGround
      ? ["dashAir", "dash_air_front", "dashAirEX", "dash", "dash2"]
      : ["dash", "dash2", "dashEX", "dashAir"];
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
    try {
      var tc = battle.BattleTimeControl || (CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur && CS.GamePlay.BattleBase.Cur.BattleTimeControl) || null;
      if (!tc || typeof tc.SetSlowMotion !== "function") return false;
      /* Pass ignoreSlowMotionSetting=true so the explicit Redux "慢动作切人" toggle works independently */
      tc.SetSlowMotion(f2(TAG_SLOW_DURATION), f2(TAG_SLOW_SCALE), f2(TAG_SLOW_SCALE), true);
      C.lastSlowMs = tNow;
      log("tag slow motion dur=" + TAG_SLOW_DURATION + " scale=" + TAG_SLOW_SCALE);
      return true;
    } catch (eSm) {
      log("tag slow motion EXC " + eSm);
      return false;
    }
  }

  function placeAndDash(bMember, battle, ctx) {
    if (!bMember || !bMember.actor || !ctx) return false;
    var b = bMember.actor;
    var ax = num(ctx.x), ay = num(ctx.y);
    var dir = (num(ctx.dir) >= 0) ? 1 : -1;
    if (num(ctx.dir) === 0) dir = 1;

    /* Put B at A's valid position first, and cast from A's live ActorPosition when available */
    try { b.SetPostionVector3(new CS.UnityEngine.Vector3(ax, ay, 0)); } catch (eP0) { }
    var sp = computeSafeBehindPos(b, ax, ay, dir, BEHIND_DIST, ctx.fromActor || null);
    try { b.SetPostionVector3(new CS.UnityEngine.Vector3(sp.x, sp.y, 0)); } catch (eP1) { }
    try { b.Dir = sp.dir; } catch (eD) { }
    setActorAlphaSafe(b, 1);
    setInputBlocked(b, false);

    var mgr = null;
    try { mgr = b.ActionMgr; } catch (eM) { }
    var dashName = pickDashAction(mgr, !!ctx.offGround);
    var ok = false, via = dashName || "none";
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
          var dashCds = ["dash", "dash0", "dash2", "dash3", "dashAir", "dashAir2", "dashAir3"];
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
      if (typeof mgr.ChangeAction === "function") {
        try { ok = !!mgr.ChangeAction(dashName); } catch (eCa) { ok = false; }
        if (!ok && dashName !== "dash") {
          try { ok = !!mgr.ChangeAction("dash"); if (ok) { dashName = "dash"; via = "dash"; } } catch (eCa2) { }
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
              if (ok) { dashName = cands[ci]; via = cands[ci] + "(params)"; break; }
            }
            if (!ok && typeof mgr.changeActionImp === "function") {
              ok = !!mgr.changeActionImp(acp);
              if (ok) { dashName = cands[ci]; via = cands[ci] + "(imp)"; break; }
            }
          } catch (eCp) { }
        }
      }
    }
    if (!ok) {
      try {
        if (b.ActorPosition && typeof b.ActorPosition.ForceSetCurrentPhysicsVelocity === "function") {
          b.ActorPosition.ForceSetCurrentPhysicsVelocity(v2ToFp2(sp.dir * 12, 0));
          dashName = "vel-fallback";
          via = "vel-fallback";
          ok = true;
        }
      } catch (eVel) { }
    }

    C.switches++;
    triggerTagSlowMotion(battle, ctx);
    log("tag enter slot=" + bMember.idx + " id=" + bMember.id +
        " fromState=" + (ctx.state || "?") +
        (ctx.action ? " fromAction=" + ctx.action : "") +
        " offGround=" + (ctx.offGround ? 1 : 0) +
        " spawn=" + sp.x.toFixed(2) + "," + sp.y.toFixed(2) +
        " behindDist=" + sp.dist.toFixed(2) +
        " dir=" + sp.dir +
        " dash=" + (dashName || "none") +
        " ok=" + (ok ? 1 : 0));
    return ok;
  }

  /* --------------------------------------------------- per-frame tick */
  function tick() {
    var uf = -1; try { uf = CS.UnityEngine.Time.frameCount; } catch (eUf) { }
    if (uf >= 0 && C.tickFrame === uf) return;
    C.tickFrame = uf;
    C.frames++;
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
      if (st === "dead" || st === "passive") {
        endLingerAt(i, "return-" + st);
        continue;
      }
      if (st !== "attack") {
        L.freeStreak = (L.freeStreak | 0) + 1;
        if (L.freeStreak >= FREE_DEBOUNCE_FRAMES) {
          endLingerAt(i, "return-" + st);
          continue;
        }
      } else {
        L.freeStreak = 0;
        try { stepLingerOpt(L, a, m); } catch (eOpt) { logOptOnce(L, "tickStepErr", "stepLingerOpt EXC " + eOpt); }
      }
      var elMs = nowMs() - (L.startMs || 0);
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
        try { tick(); } catch (e) { }
        if (typeof orig === "function") return orig.apply(this, arguments);
      };
      BJ.prototype.__lsComboTick = 1;
      log("hook: NotifyTimeTick patched (tag)");
    }
  } catch (e) { log("hook NotifyTimeTick fail " + e); }

  try {
    var T = G.BB_HUD_TICKS = G.BB_HUD_TICKS || {};
    if (!T["squad-combo"]) {
      T["squad-combo"] = function (ui, dt) { try { tick(); } catch (e) { } };
      log("hook: BB_HUD_TICKS[squad-combo] registered (tag)");
    }
  } catch (e) { log("hook BB_HUD_TICKS fail " + e); }

  var tagApi = {
    version: 2,
    state: C,
    classify: classifyActorState,
    isPassive: isPassiveState,
    isAttack: isAttackState,
    isOffGround: isActorOffGround,
    isLingering: function (m) { return findLingerIndex(m) >= 0; },
    isLingeringActor: isLingeringActor,
    playVanishVfx: playVanishVfx,
    beginLinger: beginLinger,
    beginDeadLinger: beginDeadLinger,
    reclaim: reclaim,
    placeAndDash: placeAndDash,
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
      stepLingerOpt: stepLingerOpt,
      hasPot: hasPot
    }
  };

  G.__lsTag = tagApi;
  G.__lsCombo = tagApi;
  log("attach ver=2 tag-assist active (legacy Alt+F disabled)");
})();
