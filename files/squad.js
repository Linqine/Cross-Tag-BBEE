/* =====================================================================
 * cross-tag v0.12.0  (appended to data/js/gameplay/battle/BattleJs)
 * ---------------------------------------------------------------------
 * 0.6.1: pot offer filter (owned-exclusion + same-pool refill)
 * 闂備礁鎼粔鍫曞箠閹捐秮鍝勵煥閸繄锛涢梺鎼炲労娴滃爼宕?/ WHY THIS FILE IS APPENDED TO BattleJs AND NOT BattleUI:
 *   t23 (architecture-map.md 闂?.9) proved that in BattleUI's scope
 *   require("GamePlay/Battle/BattleJs") returns a half-initialised module
 *   (modKeys = BindFuncs, BattleTimeTipState only), because BattleJs is
 *   still being evaluated (circular).  Prototype patches installed there
 *   therefore land *after* the first battle frame and the first battle
 *   runs unpatched.  Appending at the end of BattleJs.js itself means the
 *   patch runs at module-eval time, before BindFuncs() is ever called.
 *
 *   The per-frame driver however stays on bbee-sdk's BB_HUD_TICKS channel
 *   (shared/bbee-sdk BattleUI.LateUpdateWindow), which is proven good in
 *   switch.log.  Both channels are wired below and selectable with
 *   S.TICK_MODE = "both" | "hud" | "frame".
 *
 * PROJECTION MODEL (captain, t23): getFesActor() is a SINGLE global
 * projection, not per-actor:
 *   BattleJs.prototype.GetFesActor()            -> null            (base)
 *   BattleJs.prototype.GetFesActorByIndex(i)    -> this.GetFesActor()  (forwards)
 *   BattleBreed.prototype.GetFesActor()         -> BattleBreedRun.SilentInstance
 *                                                  .enterData.dungeon.actorInfo.fesActor
 * So a 4-member squad must swap THREE things on activate():
 *   1) Battle.PlayerSelf                       = Member[i].actor
 *   2) enterData.dungeon.actorInfo.fesActor    = Member[i].fesActor   (deep copy!)
 *   3) re-bind skill chain / HUD from the new projection
 * Never build per-member UI: the UI and the skill chain both read the same
 * projection.  Member[i].fesActor must be a DeepCopy, otherwise every member
 * shares the same object and switching pollutes the others (t23 闂?.9 L1-L4).
 *
 * Everything is idempotent: hot-reload appends this block again, so state
 * lives on globalThis.__LS_SQUAD and every prototype patch carries a flag.
 *
 * Expected log lines (Launcher/local_only/squad.log):
 *   [squad] attach ver=1 tick=both projection=1
 *   [squad] projection model active path=enterData.dungeon.actorInfo.fesActor
 *   [squad] projection init base=0x... id=100101 members=4
 *   [squad] tick alive frames=300 battle=... members=0/4
 *   [squad] roster add id=100101 actor=0x... uniqueId=... reuse=true
 *   [squad] roster add id=100201 actor=0x... uniqueId=... logicRes=jin
 *   [squad] roster ready n=4
 *   [squad] deactivate id=100201 reason=roster logic=false render=false behit=false
 *   [squad] activate id=100201 reason=key2 logic=true render=true behit=true
 * ===================================================================== */
(function () {
  "use strict";

  var G = globalThis;
  var CS = csharp_1;
  var U = Util_1.U;
  var BJ = exports.default;                       // BattleJs class (local binding of this module)
  if (!BJ || !BJ.prototype) return;

  /* ---- F4 fp resolver -------------------------------------------------------
   * Core/Util exposes the fixed-point helpers as MODULE exports
   * (`c.Vector2ToFp2 = function (e) { return csharp_1.GamePlay.BattleUtils.GetFp2ForTS(e) }`,
   * `c.FloatToFp`, `c.FpToFloat`, `c.Fp2ToVector2`), NOT as members of `exports.U`.
   * Resolve by name once; if a helper is missing, say so out loud and let the caller
   * abort instead of silently producing NaN (that was the 17:36 hp=NaN/NaN bug). */
  var __utilMod = null;
  try { __utilMod = req("Core/Util"); } catch (e) { }
  var __fpMiss = {};
  var __fpSrc = null;
  var __fpDiag = 0;
  function fpFn(name) {
    var f = null;
    /* 1) this module's own util import (BattleJs already does require("../../Core/Util"),
     *    so the exported helpers are reachable as Util_1[name]);
     * 2) a fresh require("Core/Util");  3) the legacy exports.U bag. */
    var src = null;
    try { if (__utilMod && __utilMod[name]) { f = __utilMod[name]; src = "require"; } } catch (e) { }
    if (!f) { try { if (typeof Util_1 !== "undefined" && Util_1 && Util_1[name]) { f = Util_1[name]; src = "Util_1"; } } catch (e) { } }
    /* Ground truth: GamePlay.BattleUtils.Get{Float,Vector2,Fp,Fp2}ForTS are the actual C#
     * functions the JS helpers wrap (Assembly-CSharp: GetFloatForTS(Fp)->float,
     * GetVector2ForTS(Fp2)->Vector2, GetFpForTS(float)->Fp, GetFp2ForTS(Vector2)->Fp2),
     * so we can always build the wrapper ourselves instead of trusting the JS module shape. */
    if (!f) {
      try {
        var BU = (CS.GamePlay && CS.GamePlay.BattleUtils) || null;
        /* verify the method really exists before wrapping it: capturing a missing member in a
         * closure would "resolve" successfully and only explode at call time (NaN again). */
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
    if (!__fpMiss[name]) {
      __fpMiss[name] = 1;
      log("fp: missing " + name);
      if (!__fpDiag) {
        __fpDiag = 1;
        var shape = "type=" + (typeof Util_1);
        try { shape += " keys=" + Object.keys(Util_1 || {}).slice(0, 12).join(","); } catch (e) { }
        try { shape += " Ukeys=" + Object.keys((Util_1 && Util_1.U) || {}).slice(0, 8).join(","); } catch (e) { }
        log("fp: util shape " + shape);
      }
    }
    return null;
  }

  function resolveLocalFile(rootRel, persistName) {
    try {
      var r = "@ROOT@";
      if (r && r.indexOf("@ROOT") !== 0) {
        return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/" + rootRel;
      }
    } catch (eR) { }
    try {
      var pd = (typeof CS !== "undefined" && CS && CS.UnityEngine && CS.UnityEngine.Application && CS.UnityEngine.Application.persistentDataPath)
        ? String(CS.UnityEngine.Application.persistentDataPath) : "";
      if (pd) return pd.replace(/\\/g, "/").replace(/\/+$/, "") + "/" + persistName;
    } catch (eP) { }
    return "@ROOT@/" + rootRel;
  }
  function ensureParentDir(filePath) {
    try {
      var IO = (typeof CS !== "undefined" && CS && CS.System && CS.System.IO) ? CS.System.IO : null;
      if (!IO || !IO.Directory || typeof IO.Directory.CreateDirectory !== "function") return;
      var s = String(filePath || "").replace(/\\/g, "/");
      var idx = s.lastIndexOf("/");
      if (idx > 0) IO.Directory.CreateDirectory(s.slice(0, idx));
    } catch (eD) { }
  }
  var LOGP = resolveLocalFile("local_only/squad.log", "local_squad.log");
  var PROBE_LOG = resolveLocalFile("local_only/member_fa_probe.log", "local_squad_probe.log");
  try {
    ensureParentDir(LOGP);
    if (CS && CS.System && CS.System.IO && CS.System.IO.File && typeof CS.System.IO.FileInfo === "function" && CS.System.IO.File.Exists(LOGP)) {
      var _fi = new CS.System.IO.FileInfo(LOGP);
      if (_fi && Number(_fi.Length) > 16 * 1024 * 1024) CS.System.IO.File.WriteAllText(LOGP, "");
    }
  } catch (eLogCap) { }
  var __squadSeq = 0;                              /* one-roster-per-battle key */
  var ROSTER = [
    { id: 100101, name: "ragna" },
    { id: 100201, name: "jin" },
    { id: 100301, name: "noel" },
    { id: 101101, name: "hakumen" }
  ];
  /* 0.6.5: roster comes from a file the squad-select UI writes; hardcoded ROSTER is the fallback
   * and the padding pool.  Read once per battle (roster build) and cached in S.cfgIds. */
  var CFG_PATH = resolveLocalFile("local_only/squad_select.json", "local_squad_select.json");
  var MIN_SQUAD_SIZE = 2, MAX_SQUAD_SIZE = 10, DEFAULT_SQUAD_SIZE = 4;
  var DEFAULT_IDS = [100101, 100201, 100301, 101101, 100401, 100501, 101401, 101801, 102201, 102501];
  function normalizeSquadSize(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < MIN_SQUAD_SIZE) return DEFAULT_SQUAD_SIZE;
    if (n > MAX_SQUAD_SIZE) return MAX_SQUAD_SIZE;
    return n;
  }
  function isValidSquadLen(n) {
    return n >= MIN_SQUAD_SIZE && n <= MAX_SQUAD_SIZE;
  }
  function configuredSquadSize() {
    try {
      var cache = loadOptsCache();
      var sk = activeSlotKey(activeArchiveSlot());
      if (cache.slotSquadSizes && cache.slotSquadSizes[sk] != null) {
        return normalizeSquadSize(cache.slotSquadSizes[sk]);
      }
      return DEFAULT_SQUAD_SIZE;
    } catch (e) { return DEFAULT_SQUAD_SIZE; }
  }
  function targetSquadSize() {
    var extSq = activeExternalSquad();
    if (extSq && Array.isArray(extSq.ids) && isValidSquadLen(extSq.ids.length)) return extSq.ids.length;
    if (typeof S.runSquadSize === "number" && isValidSquadLen(S.runSquadSize)) return S.runSquadSize;
    if (S.slRestoredIds && S.cfgIds && isValidSquadLen(S.cfgIds.length)) return S.cfgIds.length;
    return configuredSquadSize();
  }

  /* OPTION A (captain, t10): this mod is mutually exclusive with local-switch, so it must not
   * depend on it.  We announce ownership through a global that local-switch >= 0.62.2 reads
   * before it binds its own switch keys, and we tag our own state for the runbook. */
  G.__lsSquadOwns = false;   /* 0.7.0: set by gateVals() — true only while squad really takes over (rogue && (blue||azure)) */

  var __roomKeyCandAt = 0;
  var S = G.__LS_SQUAD = G.__LS_SQUAD || {
    ver: 1,
    SWITCH_OWNER: "squad",
    TICK_MODE: "both",        // both | hud | frame
    battle: null,
    members: [],
    creating: false,
    dieHook: false,
    roomHook: false,
    txGuard: 1,
    roomTx: 0,
    roomCalls: 0,
    roomKey: null,
    projSteals: 0,
    projGive: {},
    projFail: {},
    projLastAct: -999,
    projGive: {},
    projFail: {},
    projLastAct: -999,
    frames: 0,
    hudFrames: 0,
    frameFrames: 0,
    skills: [],
    ui: null,
    hud: null,
    hudFail: 0,
    disabled: null,
    lastLog: 0,
    runTicket: 0,           // P1: per-run potential bag identity
    pendingSwitch: -1,   // 0.3.12 (C1): switch requested during an enter-stage transition
    pendingDeact: -1,    // 0.3.12 (C2): parked-body deactivation deferred to the same point
  };
  if (!S.members) S.members = []; S.stBase = {}; S.stBaseTry = {}; S.rosterEpoch = (S.rosterEpoch | 0) + 1;

  /* t32 搂3.1: one second after the spawn the born action must be visible on the actor */
  function runBornChecks() {
    var q = S.bornChecks || [];
    for (var i = q.length - 1; i >= 0; i--) {
      var it = q[i];
      if (--it.wait > 0) continue;
      q.splice(i, 1);
      var nm = null;
      try { nm = String(it.actor.ActionMgr.CurrentActionName); } catch (e) { }
      if (nm && nm !== "" && nm !== "undefined" && nm !== "null") log("create bornAction-check id=" + it.id + " action=" + nm + " ok=1");
      else log("create bornAction-missing id=" + it.id + " after=1000ms");
    }
  }
  function rosterKey() {
    try { var rk0 = (S.cfgIds && isValidSquadLen(S.cfgIds.length)) ? S.cfgIds : ROSTER.map(function (x) { return x.id; }); return rk0.join(","); } catch (e) { return "?"; }
  }
  /* 0.4.28: combo lifecycle bridge.  combo.js is a sibling module that may not be enabled, so
   * every call is optional and never throws into the squad's own path. */
  function comboApi() { try { return G.__lsCombo || null; } catch (eCb) { return null; } }
  function comboFinish(reason) {
    var c = comboApi();
    if (!c || !c.state || !c.state.active || typeof c.finish !== "function") return false;
    try { c.finish(reason); return true; } catch (eCf) { log("combo finish EXC " + reason + " " + eCf); return false; }
  }

  var __LOG_BUF = [];
  var __LOG_LAST_FLUSH = 0;
  var __LOG_ROT_DONE = 0;
  var __LOG_URGENT_RE = /(EXC|VIOLATION|fail|err=|die |die2:|battle changed|room=|revive|perf spike|boot|fatal|crash|EXCEPTION|throw|same-run keep)/;
  function flushLog(force) {
    if (!__LOG_BUF.length) return;
    var now = 0;
    try { now = nowMs(); } catch (eN) { now = 0; }
    if (!force && __LOG_BUF.length < 64 && now > 0 && __LOG_LAST_FLUSH > 0 && (now - __LOG_LAST_FLUSH) < 250) return;
    var chunk = __LOG_BUF.join("");
    __LOG_BUF.length = 0;
    __LOG_LAST_FLUSH = now;
    try {
      if (!__LOG_ROT_DONE) {
        __LOG_ROT_DONE = 1;
        try {
          var fi = new CS.System.IO.FileInfo(LOGP);
          if (fi && fi.Exists && fi.Length > 2097152) {
            var prev = LOGP + ".prev";
            try { if (CS.System.IO.File.Exists(prev)) CS.System.IO.File.Delete(prev); } catch (eDel) { }
            CS.System.IO.File.Move(LOGP, prev);
          }
        } catch (eRot) { }
      }
      CS.System.IO.File.AppendAllText(LOGP, chunk);
    } catch (e) { }
  }
  function log(m) {
    try { S.__logWrites = (S.__logWrites || 0) + 1; } catch (eC) { }
    var s = String(m);
    __LOG_BUF.push(new Date().toISOString() + " squad: " + s + "\n");
    if (__LOG_BUF.length >= 64 || __LOG_URGENT_RE.test(s)) flushLog(true);
  }
  G.__lsSquadLog = log;
  function ptr(o) { try { return "0x" + o.Pointer.ToString("X"); } catch (e) { return "?"; } }
  function num(v) { try { return Number(v); } catch (e) { return -1; } }
  function idOf(o) { try { return o ? num(o.BaseID) : 0; } catch (e) { return 0; } }
  function fmtHp(a) { var h = NaN, m2 = NaN; try { h = fp(a.Attr.HP); m2 = fp(a.Attr.MaxHp); } catch (e) { } return (isFinite(h) ? h.toFixed(0) : "?") + "/" + (isFinite(m2) ? m2.toFixed(0) : "?"); }
  function fp(v) { try { var f = fpFn("FpToFloat"); return f ? f(v) : NaN; } catch (e) { return NaN; } }
/* 0.3.18: SetHP/SetDeadHP take RAW fixed-point; fp() is FpToFloat.  Module scope on purpose
 * (0.3.17 put f2 inside restoreHpLater, so hpPendRun threw ReferenceError). */
  /* 0.3.21 (MP regen stage 1): MP is a resource that must keep ticking for BENCHED members too.
   * We only *record* and *probe* here -- writing MP waits for re-lifecycle's formula (mp-regen.md).
   * Reading/writing MP has the same fixed-point trap as HP: GetMP returns Fp, SetMP wants raw. */
  function nowMs() {
    var v = 0;
    try { v = CS.UnityEngine.Time.realtimeSinceStartup * 1000; } catch (e) { v = 0; }
    if (!(v > 0)) { try { v = (new Date()).getTime(); } catch (e2) { v = 0; } }
    return v;
  }
  /* 0.3.23 (mp-regen.md): the HUD main MP is slot 0. MaxMpAdd2 (EAttrType 19) only feeds
   * m_MaxMp[0] -- that is why we read 100 while the HUD showed 1000.
   * Every MP getter returns RAW fixed-point and every setter takes RAW: fp() to read, f2() to write. */
  var MP_SLOT = 2;   /* 0.3.26: measured -- the HUD bar is slot 2 (757/757 @ maxMp 1000 = 100 + MaxMpAdd2 900) */
  /* Vanilla action logic hardcodes MP(Slot=2, Min=25, Max=9999) on Hazama (116x), Icey (20x), Pt (6x).
   * BattleTryout's 10000 MP bar fails those checks at full MP; capping filled MP to 9990 keeps them working. */
  var TRYOUT_MP_CAP = 9990;
  var MP_FALLBACK_RATE = 15;   /* native slot0 rate is 0; slot2 is 15/s -> configurable floor */
  /* 0.3.28 (captain, isolation experiment): native regen runs for every actor, so our dt*rate write
   * lands ON TOP of the engine's own tick -> the bar jumps to full.  Keep every probe, stop writing. */
  /* 0.3.29: user spec ("leave at 500, come back 20s later at 800" = rec.mp + dt*15, cap 1000) matches
   * this formula exactly, so the write is back on. Native regen still runs underneath; we only top up
   * to the same target, never above it. */
  var MP_WRITE = 1;
  function mpOf(a) {
    var cur = 0, mx = 0, rate = 0;
    try { cur = fp(a.Attr.GetMP(MP_SLOT)); } catch (e) { cur = 0; }
    try { mx = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e2) { mx = 0; }
    try { rate = fp(a.Attr.GetMpRecover(MP_SLOT)); } catch (e3) { rate = 0; }
    return { mp: cur, max: mx, rate: rate };
  }
  function sameAttrOf(m) {
    try {
      var b = S.battle, self = b ? b.PlayerSelf : null;
      if (!m || !m.actor || !self || !self.Attr) return -1;
      return m.actor.Attr.Pointer === self.Attr.Pointer ? 1 : 0;
    } catch (e) { return -1; }
  }
  function mpRecord(m) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var v = mpOf(a), at = nowMs();
      S.mpRec = S.mpRec || {};
      S.mpRec[m.idx] = { mp: v.mp, max: v.max, atMs: at };
      S.memberPtr = S.memberPtr || {};
      try { S.memberPtr[m.idx] = a.Pointer; } catch (ePtr) { }
      log("mp record slot=" + m.idx + " id=" + m.id + " mp=" + v.mp + " max=" + v.max + " atMs=" + Math.round(at));
      try { spRecord(m); } catch (eSR) { }
      return 1;
    } catch (e3) { log("mp record EXC " + e3); return 0; }
  }
  /* 0.3.32: four-member MP cross-section. sameAttr=1 means the member's Attr is the very
   * object battle.PlayerSelf uses -> a shared buffer would explain "B already lost MP". */
  function mpAllProbe(tag, why) {
    try {
      var b = S.battle, self = b ? b.PlayerSelf : null;
      var selfAttr = null;
      try { selfAttr = self && self.Attr ? self.Attr.Pointer : null; } catch (eSa) { selfAttr = null; }
      var rows = [];
      for (var i = 0; i < (S.members || []).length; i++) {
        var mm = S.members[i]; if (!mm || !mm.actor) { rows.push(i + ":-"); continue; }
        var vv = mpOf(mm.actor);
        rows.push(i + ":" + mm.id + "=" + vv.mp + "/" + vv.max);
      }
      var same = 0;
      try { same = (selfAttr != null && selfAttr === self.Attr.Pointer) ? 1 : 0; } catch (eSm) { same = 0; }
      try {
        var curA = self ? self.Attr : null;
        same = (curA && selfAttr) ? (curA.Pointer === selfAttr ? 1 : 0) : 0;
      } catch (eSm2) { }
      var si = -1; try { si = idOf(self); } catch (eSi) { si = -1; }
      var idxs = []; for (var q9 = 0; q9 < (S.members || []).length; q9++) { if (S.members[q9]) idxs.push(S.members[q9].idx); }
      log("mp all tag=" + tag + " why=" + (why || "-") + " list=[" + rows.join(", ") + "] self=" + si + " sameAttr=" + same + " active=" + S.active + " idx=[" + idxs.join(",") + "]");
      return rows.length;
    } catch (e) { log("mp all EXC " + e); return 0; }
  }
  function mpRateProbe(m) {
    try {
      var fa = memberFa(m);
      /* 0.3.22: EAttrType.MpRecover does not exist -> scan every *mp* name instead of guessing. */
      var names = eattrCandidates();
      var e = fa ? eattrWalk(fa, names) : { vals: "none", names: "none" };
      log("mp rate probe slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " hasFa=" + (fa ? 1 : 0)
          + " found=[" + e.vals + "] eAttrNames=" + e.names);
      return 1;
    } catch (e2) { log("mp rate probe EXC " + e2); return 0; }
  }
  /* 0.3.23: the only place that writes MP. Writes raw fixed-point through f2(). */
  function mpApply(m, why) {
    try {
      var rec = S.mpRec ? S.mpRec[m.idx] : null;
      if (!rec) { log("mp regen skip slot=" + m.idx + " reason=no-record"); return 0; }
      var a = m && m.actor; if (!a) { log("mp regen skip slot=" + m.idx + " reason=no-actor"); return 0; }
      var v = mpOf(a);
      var dt = Math.max(0, (nowMs() - rec.atMs) / 1000);
      var rateSrc = (v.rate > 0 ? "native" : "fallback");
      var rate = (v.rate > 0 ? v.rate : MP_FALLBACK_RATE);
      var want = Math.min(rec.mp + dt * rate, v.max);
      if (!(v.mp > 0) && rec.mp > 0) want = Math.min(rec.mp + dt * rate, v.max);
      if (!(v.max > 0)) want = rec.mp + dt * rate;
      var capped = (v.max > 0 && want >= v.max - 0.01) ? 1 : 0;
      if (!MP_WRITE) {
        log("mp apply skip write=0 want=" + want + " cur=" + v.mp + " max=" + v.max
            + " dt=" + dt.toFixed(2) + "s rate=" + rate + " rateSrc=" + rateSrc + " capped=" + capped + " reason=flag");
        return 0;
      }
      var via = "none";
      var delta = want - v.mp;
      try {
        a.Attr.ChangeMPBy(f2(delta), MP_SLOT); via = "change";
      } catch (eC) {
        try { a.Attr.SetMP(f2(want), MP_SLOT); via = "set"; }
        catch (eS) {
          try { a.Attr.MP = f2(want); via = "field"; }
          catch (eF) { log("mp apply EXC " + eF); via = "fail"; }
        }
      }
      var fin = v.mp; try { fin = fp(a.Attr.GetMP(MP_SLOT)); } catch (eR) { }
      var expect = rec.mp + dt * rate;
      log("mp regen slot=" + m.idx + " id=" + m.id + " why=" + why + " from=" + rec.mp + " to=" + want
          + " expect=" + expect + " gain=" + (want - rec.mp)
          + " dt=" + dt.toFixed(2) + "s rate=" + rate + " rateSrc=" + rateSrc + " capped=" + capped + " write=1 via=" + via
          + " final=" + fin + " max=" + v.max);
      /* 0.4.22: mpApply only writes the member it was given.  Scheduling a team-wide pend here
     * (no tag) made the retired pend-queue top up all four members two frames after every switch --
     * the device's "infinite MP".  Team refills belong to roster / sl / room only. */
      return via === "fail" ? 0 : 1;
    } catch (eX) { log("mp apply EXC " + eX); return 0; }
  }
  function mpApplyProbe(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var rec = S.mpRec ? S.mpRec[m.idx] : null;
      var v = mpOf(a), now = nowMs();
      var from = rec ? Number(rec.mp) || 0 : v.mp;
      var dt = rec ? Math.max(0, (now - (Number(rec.atMs) || now)) / 1000) : 0;
      var rate = 0;   /* stage 1: no confirmed per-second rate yet -> no growth, no write */
      var raw = from + dt * rate;
      var cap = v.max > 0 ? v.max : 0;
      var capped = (cap > 0 && raw > cap) ? 1 : 0;
      if (capped) raw = cap;
      log("mp regen slot=" + m.idx + " id=" + m.id + " why=" + why + " from=" + from + " to=" + raw
          + " dt=" + (Math.round(dt * 100) / 100) + "s rate=" + rate + " capped=" + capped
          + " final=" + v.mp + " max=" + v.max + " write=0");
      return 1;
    } catch (e3) { log("mp regen EXC " + e3); return 0; }
  }
  /* 0.3.28: "cannot use SP" -- either the slot has no pool (GetMPMax==0) or the pool is empty.
   * Print raw AND float for slots 3/4 plus the recover rates, so one line decides. */
  /* 0.3.34: one row about the SP ultimate (5317 by default) so "is the icon even there" is answered. */
  function potDetailOne(m, id) {
    try {
      var fa = memberFa(m); if (!fa) { log("pot detail0 slot=" + (m && m.idx) + " id=" + id + " fa=null"); return; }
      var arr = fa.potentials || [], n = 0, act = 0, idx = [];
      for (var i = 0; i < arr.length; i++) {
        var p = arr[i]; if (!p) continue;
        if (num(p.id) === num(id)) { n++; if (p.active === true) act++; idx.push(i); }
      }
      log("pot detail0 slot=" + (m && m.idx) + " id=" + id + " copies=" + n + " active=" + act + " idx=[" + idx.slice(0, 6).join(",") + "]");
    } catch (eD1) { }
  }
  function spProbe(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var parts = [], rates = [], slots = [3, 4];
      for (var i = 0; i < slots.length; i++) {
        var sl = slots[i], cur = -1, mx = -1, rt = -1;
        try { cur = a.Attr.GetMP(sl); } catch (e1) { cur = -1; }
        try { mx = a.Attr.GetMPMax(sl); } catch (e2) { mx = -1; }
        try { rt = a.Attr.GetMpRecover(sl); } catch (e3) { rt = -1; }
        parts.push("s" + sl + "=" + cur + "/" + (cur < 0 ? "?" : fp(cur)) + "@" + mx + "/" + (mx < 0 ? "?" : fp(mx)));
        rates.push("[" + sl + "]=" + (rt < 0 ? "none" : rt + "/" + fp(rt)));
      }
      var needS = "";
      try { var cur3 = a.Attr.GetMP(3), mx3 = a.Attr.GetMPMax(3); needS = " need=100 gain=" + Math.max(0, (mx3 > 0 && cur3 > 0) ? Math.round(fp(mx3) - fp(cur3)) : 0); } catch (eNeed) { needS = " need=100 gain=?"; }
      log("sp probe slot=" + m.idx + " id=" + m.id + " " + parts.join(" ") + needS + " chain3=" + ultraChainCount(a) + " trig5317=" + hasTrig5317(a) + " why=" + why);
      log("sp meta MpRecover" + rates.join(" ") + " why=" + why);
      return 1;
    } catch (eSp) { log("sp probe EXC " + eSp); return 0; }
  }
  function mpTrace(m, at) {
    try {
      var a = m && m.actor; if (!a) return;
      var v = mpOf(a);
      log("mp trace slot=" + m.idx + " id=" + m.id + " at=" + at + " mp=" + v.mp + " max=" + v.max);
    } catch (e) { }
  }
function f2(v) { try { var g = fpFn("FloatToFp"); if (g) return g(v); } catch (eF2) { } return v; }
  function b(v) { try { return v ? "true" : "false"; } catch (e) { return "?"; } }
  function req(id) { try { return require(id); } catch (e) { return null; } }
  function BUJS() { try { var m = req("GamePlay/Battle/BattleUtils"); return (m && (m.default || m)) || null; } catch (e) { return null; } }
  /* 0.3.1 (user bug A): `Xx` used to be a `var` inside heroConf(), so applyBlue/applyAzure -- same
   * IIFE, different function scope -- threw `ReferenceError: Xx is not defined` on every
   * activation (26x in one run).  One resolver, and every caller logs which branch it came from. */
  function xlsx() {
    try {
      var m = req("Gen/Xlsx");
      if (!m) return null;
      if (m.Xlsx) return m.Xlsx;
      if (m.default && m.default.Xlsx) return m.default.Xlsx;
      return m.XlsxUtils ? m : null;
    } catch (e) { log("xlsx EXC " + e); return null; }
  }
  function xlsxSrc() {
    try {
      var m = req("Gen/Xlsx");
      if (!m) return "none";
      if (m.Xlsx) return "Gen/Xlsx.Xlsx";
      if (m.default && m.default.Xlsx) return "Gen/Xlsx.default.Xlsx";
      return m.XlsxUtils ? "Gen/Xlsx(module)" : "none";
    } catch (e) { return "exc"; }
  }
  function heroConf(id) {
    try {
      var Xx = xlsx();
      var hc = Xx && Xx.HeroConfig && Xx.HeroConfig.Get(id);
      return hc || null;
    } catch (e) { log("heroConf fail id=" + id + " " + e); return null; }
  }
  function heroNameOf(id) {
    try {
      var U = req("Core/Util");
      var UU = U && U.U;
      if (UU && typeof UU.GetLocale === "function") {
        var nm = UU.GetLocale("BaseActor_chs_" + id);
        if (nm && String(nm).indexOf("BaseActor_chs_") < 0) return String(nm);
      }
    } catch (eL) { }
    try { var hc = heroConf(id); if (!hc) return null; return hc.name || hc.Name || hc.heroName || hc.HeroName || hc.cnName || null; } catch (e) { return null; }
  }
  function logicResOf(hc) {
    try { return hc.logicRes || hc.LogicRes || null; } catch (e) { return null; }
  }
  /* 0.6.5 squad config (file -> S.cfgIds once per battle).  Data side only: the UI writes the
   * file through G.__lsSquad_setRoster and the change applies on the next run. */
  function cfgFileText() {
    try {
      if (typeof CS === "undefined" || !CS || !CS.System || !CS.System.IO || !CS.System.IO.File) return null;
      return CS.System.IO.File.ReadAllText(CFG_PATH);
    } catch (eCF) { log("squad cfg read EXC " + eCF); return null; }
  }
  function cfgHeroOk(id) {
    try { var hc = heroConf(id); if (!hc) return 0; if (!logicResOf(hc)) return 0; return 1; } catch (eHO) { return 0; }
  }
  function squadCfg() {
    var wantN = targetSquadSize();
    if (S.cfgIds && S.cfgIds.length === wantN) return S.cfgIds;
    var ids = null, src = "default", why = "no-file";
    var txt = cfgFileText();
    if (txt) {
      try {
        var o = JSON.parse(String(txt));
        var arr = o && o.members;
        if (arr && isValidSquadLen(arr.length)) {
          ids = [];
          for (var i0 = 0; i0 < arr.length; i0++) ids.push(num(arr[i0]));
          src = "file"; why = "ok";
        } else why = "bad-shape";
      } catch (eP) { why = "parse-exc"; }
    }
    if (!ids) ids = DEFAULT_IDS.slice(0, wantN);
    else {
      var picked = [], seen = {};
      for (var k0 = 0; k0 < ids.length && picked.length < wantN; k0++) {
        var id0 = ids[k0];
        if (!id0 || seen[id0]) continue;
        if (!cfgHeroOk(id0)) { log("squad cfg skip id=" + id0 + " reason=no-hero"); continue; }
        seen[id0] = 1; picked.push(id0);
      }
      for (var d0 = 0; picked.length < wantN && d0 < DEFAULT_IDS.length; d0++) {
        var pd = DEFAULT_IDS[d0];
        if (seen[pd]) continue;
        seen[pd] = 1; picked.push(pd); log("squad cfg pad id=" + pd);
      }
      if (picked.length !== wantN) { log("squad cfg fallback ids=" + ids.join(",") + " reason=pad-short"); picked = DEFAULT_IDS.slice(0, wantN); src = "default"; why = "pad-short"; }
      ids = picked;
    }
    S.cfgIds = ids;
    log("squad cfg src=" + src + " n=" + wantN + " ids=" + ids.join(",") + " reason=" + why);
    return ids;
  }
  function cfgDefs() {
    var ids = squadCfg(), out = [];
    for (var i1 = 0; i1 < ids.length; i1++) {
      var id = ids[i1], nm = null;
      try { nm = heroNameOf(id); } catch (eN) { nm = null; }
      if (!nm) { for (var j1 = 0; j1 < ROSTER.length; j1++) { if (ROSTER[j1].id === id) { nm = ROSTER[j1].name; break; } } }
      out.push({ id: id, name: nm || String(id) });
    }
    return out;
  }
  /* 0.8.0 flow: whichever hero the VANILLA select screen hands us becomes slot 1. */
  function gameHeroId() {
    var id = 0;
    try { id = fesId(getProjection()); } catch (eG0) { id = 0; }
    if (!(id > 0)) { try { var ps0 = (S.battle && S.battle.PlayerSelf) || null; if (ps0) { var fa0 = ps0.FesActor || ps0.fesActor || null; if (fa0) id = fesId(fa0); } } catch (eG1) { id = 0; } }
    return (id > 0) ? id : 0;
  }
  function tryoutRunInst() {
    try {
      var M = req("GamePlay/BattleTryout/BattleTryoutRun");
      var C = M && (M.default || M.BattleTryoutRun || M);
      if (!C) return null;
      return (C.s_instance !== undefined ? C.s_instance : C.Instance) || null;
    } catch (e) { return null; }
  }
  function challengeRunInst() {
    try {
      var M = req("GamePlay/BattleChanlenge/BattleChallengeRun");
      var C = M && (M.default || M.BattleChallengeRun || M);
      if (!C) return null;
      return (C.s_instance !== undefined ? C.s_instance : C.Instance) || null;
    } catch (e) { return null; }
  }
  function bossRushRunInst() {
    try {
      var M = req("GamePlay/BattleTeamBossRush/BattleTeamBossRushRun");
      var C = M && (M.default || M.BattleTeamBossRushRun || M);
      if (!C) return null;
      return (C.SilentInstance || C.s_instance || C.Instance) || null;
    } catch (e) { return null; }
  }
  function isTryoutSquad() {
    try {
      return !!(G.__lsTryoutSquad && G.__lsTryoutSquad.active && battleCls() === "BattleTryout");
    } catch (e) { return false; }
  }
  function isChallengeSquad() {
    try {
      return !!(G.__lsChallengeSquad && G.__lsChallengeSquad.active && battleCls() === "BattleChallenge");
    } catch (e) { return false; }
  }
  function isBossRushSquad() {
    try {
      return !!(G.__lsBossRushSquad && G.__lsBossRushSquad.active && battleCls() === "BattleTeamBossRush");
    } catch (e) { return false; }
  }
  function activeExternalSquad() {
    if (isTryoutSquad()) return G.__lsTryoutSquad;
    if (isChallengeSquad()) return G.__lsChallengeSquad;
    if (isBossRushSquad()) return G.__lsBossRushSquad;
    return null;
  }
  /* preset order = [gameHero] + cfg-dedup (gameHero wins slot 1; kept unless SL restored exact order). */
  function presetIds() {
    var extSq = activeExternalSquad();
    if (extSq && Array.isArray(extSq.ids) && isValidSquadLen(extSq.ids.length)) {
      var tsOut = extSq.ids.slice(0, MAX_SQUAD_SIZE).map(num);
      var extTag = isBossRushSquad() ? "bossrush" : (isChallengeSquad() ? "challenge" : "tryout");
      S.runSquadSize = tsOut.length;
      log("squad flow " + extTag + " preset n=" + tsOut.length + " order=" + tsOut.join(","));
      S.presetIds = tsOut;
      return tsOut;
    }
    var ids = squadCfg() || [], gid = gameHeroId(), src = "cfg", dedup = 0, out = [], i5;
    if (!(gid > 0)) gid = 0;                          /* the battle itself vouches for it */
    var srKeep = null;
    try {
      var curDunP = currentRunDungeon();
      if (S.sameRunKeep && curDunP && S.sameRunKeep.dun === curDunP && Array.isArray(S.sameRunKeep.ids) && isValidSquadLen(S.sameRunKeep.ids.length)) {
        srKeep = S.sameRunKeep;
        ids = srKeep.ids.slice();
      }
    } catch (eSrK) { }
    var wantN = (srKeep && isValidSquadLen(srKeep.ids.length))
      ? srKeep.ids.length
      : (S.slRestoredIds && isValidSquadLen(ids.length) ? ids.length : targetSquadSize());
    var keepOrder = !!((srKeep || S.slRestoredIds) && isValidSquadLen(ids.length) && gid > 0 && ids.indexOf(gid) >= 0);
    if (gid > 0 && !keepOrder) {
      src = "game";
      for (i5 = 0; i5 < ids.length; i5++) { if (num(ids[i5]) === gid) { dedup = 1; break; } }
      out.push(gid);
      for (i5 = 0; i5 < ids.length && out.length < wantN; i5++) { if (num(ids[i5]) !== gid) out.push(num(ids[i5])); }
    } else {
      if (srKeep && keepOrder) src = "same-run-keep";
      else if (keepOrder) src = "sl-keep";
      for (i5 = 0; i5 < ids.length && out.length < wantN; i5++) { out.push(num(ids[i5])); }
    }
    for (i5 = 0; i5 < DEFAULT_IDS.length && out.length < wantN; i5++) { if (out.indexOf(DEFAULT_IDS[i5]) < 0) out.push(DEFAULT_IDS[i5]); }
    S.runSquadSize = out.length;
    log("squad flow preset slot1=" + (out[0] | 0) + " n=" + out.length + " src=" + src + " dedup=" + dedup + " order=" + out.join(","));
    S.presetIds = out;
    return out;
  }
  function idsToDefs(ids) {
    var out = [], i6, id6, nm6;
    for (i6 = 0; i6 < ids.length; i6++) {
      id6 = ids[i6]; nm6 = null;
      try { nm6 = heroNameOf(id6); } catch (eN6) { nm6 = null; }
      if (!nm6) { for (var j6 = 0; j6 < ROSTER.length; j6++) { if (ROSTER[j6].id === id6) { nm6 = ROSTER[j6].name; break; } } }
      out.push({ id: id6, name: nm6 || String(id6) });
    }
    return out;
  }
  function cfgFileObj() {
    var txt = cfgFileText();
    if (!txt) return null;
    try { return JSON.parse(String(txt)); } catch (e) { return null; }
  }
  function cfgWriteObj(o) {
    try {
      if (typeof CS === "undefined" || !CS || !CS.System || !CS.System.IO || !CS.System.IO.File) return 0;
      ensureParentDir(CFG_PATH);
      var txt = JSON.stringify(o);
      var enc2 = (CS.System.Text && CS.System.Text.UTF8Encoding) ? new CS.System.Text.UTF8Encoding(false) : null;
      if (enc2) CS.System.IO.File.WriteAllText(CFG_PATH, txt, enc2);
      else CS.System.IO.File.WriteAllText(CFG_PATH, txt);
      return 1;
    } catch (e) { log("squad cfg writeObj EXC " + e); return 0; }
  }
  function dungeonSigParts(d) {
    if (!d) return null;
    try {
      var bi = d.baseInfo || {};
      var fa = d.actorInfo && d.actorInfo.fesActor;
      var ts = num(bi.beginTimestamp) || 0;
      var sd = num(bi.seed) || 0;
      var did = num(bi.id) || 0;
      var aid = num(bi.actorId) || (fa ? num(fa.id) : 0) || 0;
      var fuid = (fa && num(fa.uid)) || 0;
      var sig = ts + ":" + sd + ":" + fuid + ":" + did + ":" + aid;
      return { ts: ts, sd: sd, fuid: fuid, did: did, aid: aid, sig: sig };
    } catch (e) { return null; }
  }
  function normalizeFactorsArr(arr) {
    var len = (arr && arr.length > 0) ? Math.min(MAX_SQUAD_SIZE, Math.max(4, arr.length)) : 4;
    var out = [];
    for (var fi = 0; fi < len; fi++) out.push([]);
    if (!arr) return out;
    for (var i = 0; i < arr.length && i < len; i++) {
      var row = arr[i];
      if (!row || !row.length) continue;
      for (var j = 0; j < row.length && out[i].length < 2; j++) {
        var u = row[j];
        var uid = (u && typeof u === "object") ? String(u.uid || "") : String(u || "");
        if (uid && out[i].indexOf(uid) < 0) out[i].push(uid);
      }
    }
    return out;
  }
  function activeArchiveSlot() {
    try {
      var AE = req("Archive/ArchiveEnv");
      var A = AE && (AE.default || AE.ArchiveEnv || AE);
      if (A && A.ActiveSlot != null) {
        var sl = num(A.ActiveSlot);
        if (sl > 0) return sl;
      }
    } catch (e) { }
    return 0;
  }
  function activeSlotKey(slotNum) {
    var s = num(slotNum);
    return (s > 0) ? ("slot:" + s) : "default";
  }
  function resolveCurrentSlotActiveRun(o) {
    if (!o || typeof o !== "object") return null;
    var curSlot = activeArchiveSlot();
    var slotKey = activeSlotKey(curSlot);
    if (o.activeRuns && typeof o.activeRuns === "object" && o.activeRuns[slotKey] && o.activeRuns[slotKey].active === 1) {
      return o.activeRuns[slotKey];
    }
    if (curSlot <= 0 && o.activeRun && o.activeRun.active === 1) return o.activeRun;
    if (curSlot > 0 && o.activeRun && o.activeRun.active === 1 && num(o.activeRun.saveSlot || 0) === curSlot) return o.activeRun;
    return null;
  }
  function hasTsInRun(ar, ts) {
    if (!ar || !(ts > 0)) return false;
    if (num(ar.ts) === ts) return true;
    if (ar.checkpoints && typeof ar.checkpoints === "object") {
      var ks = Object.keys(ar.checkpoints);
      for (var i = 0; i < ks.length; i++) {
        var cp = ar.checkpoints[ks[i]];
        if (cp && num(cp.ts) === ts) return true;
      }
    }
    return false;
  }
  function hasRkInRun(ar, rk) {
    if (!ar || !rk || rk === "none" || rk === "obj") return false;
    if (ar.rk === rk) return true;
    if (ar.checkpoints && typeof ar.checkpoints === "object") {
      var ks = Object.keys(ar.checkpoints);
      for (var i = 0; i < ks.length; i++) {
        var cp = ar.checkpoints[ks[i]];
        if (cp && cp.rk === rk) return true;
      }
    }
    return false;
  }
  function runHistoryKey(ar) {
    if (!ar) return "";
    var did = num(ar.did) || 0;
    var rts = num(ar.rootTs) || num(ar.ts) || 0;
    if (rts > 0) return did + ":" + rts;
    var fuid = num(ar.fuid) || 0;
    return fuid > 0 ? (did + ":u" + fuid) : "";
  }
  function cpMatchScore(ar, p, rkCur) {
    if (!ar || !p) return 0;
    var hasRk = !!(rkCur && rkCur !== "none" && rkCur !== "obj");
    var cps = (ar.checkpoints && typeof ar.checkpoints === "object") ? ar.checkpoints : null;
    if (cps) {
      if (hasRk && p.ts > 0 && cps[String(p.ts) + "|" + rkCur]) return 4000;
      if (hasRk && cps["0|" + rkCur]) return 3500;
      if (hasRk && hasRkInRun(ar, rkCur)) return (p.ts > 0 && hasTsInRun(ar, p.ts)) ? 3200 : 2800;
      if (p.ts > 0 && hasTsInRun(ar, p.ts)) return 2000;
    }
    if (p.ts > 0 && num(ar.ts) === p.ts) return (hasRk && ar.rk === rkCur) ? 3800 : 1500;
    if (hasRk && ar.rk === rkCur) return 1000;
    return 0;
  }
  function matchActiveRunCandidate(ar, p, mode) {
    if (!ar || ar.active !== 1 || !ar.ids || !isValidSquadLen(ar.ids.length) || !p) return false;
    var aidInIds = (p.aid > 0 && ar.ids.indexOf(p.aid) >= 0);
    var sdOk = (num(ar.sd) === 0 || p.sd === 0 || p.sd === num(ar.sd));
    var arUids = [];
    if (num(ar.fuid) > 0) arUids.push(num(ar.fuid));
    if (Array.isArray(ar.memberUids)) {
      for (var ui0 = 0; ui0 < ar.memberUids.length; ui0++) {
        var uv0 = num(ar.memberUids[ui0]);
        if (uv0 > 0 && arUids.indexOf(uv0) < 0) arUids.push(uv0);
      }
    }
    var hasBothFuid = (arUids.length > 0 && p.fuid > 0);
    var isHistory = (mode === "history");
    var isCrossSlot = (mode === true || isHistory);
    if (isCrossSlot) {
      var tsKnown = (p.ts > 0 && (num(ar.ts) > 0 || (ar.checkpoints && Object.keys(ar.checkpoints).length > 0)));
      if (isHistory || tsKnown) {
        if (!(p.ts > 0 && hasTsInRun(ar, p.ts) && num(ar.did) === p.did && sdOk)) return false;
        if (hasBothFuid && arUids.indexOf(p.fuid) >= 0) return true;
        return !!(aidInIds || (p.aid > 0 && p.aid === num(ar.aid)));
      }
      if (hasBothFuid) return (arUids.indexOf(p.fuid) >= 0 && num(ar.did) === p.did && sdOk);
      return false;
    }
    if (hasBothFuid) {
      return (arUids.indexOf(p.fuid) >= 0 && num(ar.did) === p.did);
    }
    return (p.did === num(ar.did) && sdOk && (aidInIds || (p.aid > 0 && p.aid === num(ar.aid))));
  }
  function pickActiveRunForDungeon(o, p, rkCur) {
    if (!o || typeof o !== "object" || !p) return null;
    var curSlot = activeArchiveSlot();
    var slotKey = activeSlotKey(curSlot);
    var matches = [];
    var seen = [];
    function pushCand(ar, isCurSlot, slotBonus, mode) {
      if (!ar || seen.indexOf(ar) >= 0) return;
      if (!matchActiveRunCandidate(ar, p, mode)) return;
      seen.push(ar);
      matches.push({
        ar: ar,
        fromCrossSlot: !isCurSlot,
        score: cpMatchScore(ar, p, rkCur) + slotBonus,
        at: ar.at ? String(ar.at) : ""
      });
    }
    var slotAr = (o.activeRuns && typeof o.activeRuns === "object") ? o.activeRuns[slotKey] : null;
    if (slotAr) pushCand(slotAr, true, 100, false);
    if (o.activeRun) {
      var legacyIsCur = (curSlot <= 0 || num(o.activeRun.saveSlot || 0) === curSlot);
      pushCand(o.activeRun, legacyIsCur, legacyIsCur ? 90 : 20, legacyIsCur ? false : true);
    }
    if (o.activeRuns && typeof o.activeRuns === "object") {
      var ks = Object.keys(o.activeRuns);
      for (var i = 0; i < ks.length; i++) {
        if (ks[i] !== slotKey && o.activeRuns[ks[i]]) {
          pushCand(o.activeRuns[ks[i]], false, 20, true);
        }
      }
    }
    if (o.runHistory && typeof o.runHistory === "object") {
      var hks = Object.keys(o.runHistory);
      for (var hi = 0; hi < hks.length; hi++) {
        if (o.runHistory[hks[hi]]) {
          pushCand(o.runHistory[hks[hi]], false, 10, "history");
        }
      }
    }
    if (!matches.length) return null;
    matches.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.at.localeCompare(a.at);
    });
    return { ar: matches[0].ar, fromCrossSlot: matches[0].fromCrossSlot };
  }
  function getSquadFactors() {
    if (G.__lsSquadFactors && isValidSquadLen(G.__lsSquadFactors.length)) return normalizeFactorsArr(G.__lsSquadFactors);
    try {
      var o = cfgFileObj();
      var ar = resolveCurrentSlotActiveRun(o);
      if (ar && ar.factors && isValidSquadLen(ar.factors.length)) {
        return normalizeFactorsArr(ar.factors);
      }
      if (o && o.factors && isValidSquadLen(o.factors.length)) return normalizeFactorsArr(o.factors);
    } catch (eF) { }
    return normalizeFactorsArr(null);
  }
  function memberFactorUids(slot) {
    var all = getSquadFactors();
    return (slot >= 0 && slot < all.length && all[slot]) ? all[slot] : [];
  }
  G.__lsSquad_getFactors = getSquadFactors;
  var DEFAULT_CUSTOM_KEYS = [
    "Alpha1", "Alpha2", "Alpha3", "Alpha4", "Alpha5",
    "Alpha6", "Alpha7", "Alpha8", "Alpha9", "Alpha0"
  ];
  var DEFAULT_TAG_PREFIX = "none";
  var DEFAULT_ASSIST_PREFIX = "Alt";
  var DEFAULT_SPAWN_PHASE_DUR = "0.15";
  var DEFAULT_TAG_CD = "1";
  var DEFAULT_ASSIST_CD = "1";
  function normalizeSpawnPhaseDur(v) {
    if (v === undefined || v === null || v === "") return DEFAULT_SPAWN_PHASE_DUR;
    var n = Number(v);
    if (!isFinite(n)) return DEFAULT_SPAWN_PHASE_DUR;
    if (n < 0) n = 0;
    if (n > 0.6) n = 0.6;
    return (Math.round(n * 20) / 20).toFixed(2);
  }
  function normalizeCdSec(v, fb) {
    var d = (fb !== undefined) ? String(fb) : "1";
    if (v === undefined || v === null || v === "") return d;
    var n = Number(v);
    if (!isFinite(n)) return d;
    if (n < 0) n = 0;
    if (n > 5) n = 5;
    n = Math.round(n * 4) / 4;
    if (Math.round(n * 100) % 100 === 0) return String(Math.round(n));
    return n.toFixed(2).replace(/0$/, "");
  }
  function readTagCdSec() {
    var o = loadOptsCache();
    var n = Number(normalizeCdSec(o.tagCd, DEFAULT_TAG_CD));
    return (isFinite(n) && n >= 0) ? n : 1;
  }
  function readAssistCdSec() {
    var o = loadOptsCache();
    var n = Number(normalizeCdSec(o.assistCd, DEFAULT_ASSIST_CD));
    return (isFinite(n) && n >= 0) ? n : 1;
  }
  function startTagCd(why) {
    var dur = readTagCdSec();
    S.tagCdMaxMs = dur * 1000;
    if (dur > 0) {
      S.tagCdEndMs = nowMs() + dur * 1000;
      log("tag cd start dur=" + dur.toFixed(1) + "s why=" + (why || "tag"));
    } else {
      S.tagCdEndMs = 0;
    }
  }
  function tagCdRemSec() {
    if (!S.tagCdEndMs) return 0;
    var rem = (S.tagCdEndMs - nowMs()) / 1000;
    return rem > 0 ? rem : 0;
  }
  function startAssistCd(m, why) {
    if (!m) return;
    var dur = readAssistCdSec();
    S.assistCdEndMs = S.assistCdEndMs || {};
    S.assistCdMaxMs = dur * 1000;
    if (dur > 0) {
      S.assistCdEndMs[m.idx] = nowMs() + dur * 1000;
      log("assist cd start slot=" + m.idx + " id=" + m.id + " dur=" + dur.toFixed(1) + "s why=" + (why || "assist-end"));
    } else {
      delete S.assistCdEndMs[m.idx];
    }
  }
  function assistCdRemSec(m) {
    if (!m || !S.assistCdEndMs) return 0;
    var end = S.assistCdEndMs[m.idx] || 0;
    if (!end) return 0;
    var rem = (end - nowMs()) / 1000;
    return rem > 0 ? rem : 0;
  }
  function effectiveMpRate(m) {
    var r = MP_FALLBACK_RATE;
    try {
      if (m && m.actor) {
        var vm = mpOf(m.actor);
        if (isFinite(vm.rate) && vm.rate > 0) r = Math.max(r, vm.rate);
      }
    } catch (eR) { }
    try {
      if (isTryoutSquad() && isTrainingAutoRecover()) r = Math.max(r, 100);
    } catch (eTr) { }
    return r;
  }
  var LEGACY_SCHEME_KEYS = {
    alt1234: ["Alpha1", "Alpha2", "Alpha3", "Alpha4"],
    num14: ["Keypad1", "Keypad2", "Keypad3", "Keypad4"],
    f14: ["F1", "F2", "F3", "F4"],
    zxcv: ["Z", "X", "C", "V"]
  };
  function normalizePrefixKey(v, fallback) {
    var fb = fallback !== undefined ? fallback : DEFAULT_TAG_PREFIX;
    if (v === undefined || v === null) return fb;
    var s = String(v).trim();
    if (!s) return fb;
    var low = s.toLowerCase();
    if (low === "none") return "none";
    if (low === "disabled" || low === "off") return "disabled";
    if (low === "alt" || low === "leftalt" || low === "rightalt") return "Alt";
    if (low === "ctrl" || low === "control" || low === "leftcontrol" || low === "rightcontrol") return "Ctrl";
    if (low === "shift" || low === "leftshift" || low === "rightshift") return "Shift";
    return s;
  }
  function resolvePrefixPair(tagRaw, assistRaw) {
    var tp = normalizePrefixKey(tagRaw, DEFAULT_TAG_PREFIX);
    var ap = normalizePrefixKey(assistRaw, DEFAULT_ASSIST_PREFIX);
    if (tp !== "disabled" && ap !== "disabled" && tp.toLowerCase() === ap.toLowerCase()) {
      ap = (tp === "Alt") ? "Ctrl" : (tp === "none" ? "Alt" : "none");
    }
    return { tag: tp, assist: ap };
  }
  function stripKeyModifiers(spec) {
    if (!spec) return "";
    var parts = String(spec).split("+");
    var base = "";
    for (var i = 0; i < parts.length; i++) {
      var tk = parts[i].trim();
      if (!tk) continue;
      var low = tk.toLowerCase();
      if (low === "alt" || low === "ctrl" || low === "control" || low === "shift") continue;
      if (/^[0-9]$/.test(tk)) tk = "Alpha" + tk;
      base = tk;
    }
    return base;
  }
  var DEFAULT_COMBO_OPT_MODE = "classic";
  var COMBO_OPT_MODE_VALUES = ["classic", "smart", "free"];
  function normalizeComboOptMode(v) {
    var s = String(v === undefined || v === null ? DEFAULT_COMBO_OPT_MODE : v).trim().toLowerCase();
    return COMBO_OPT_MODE_VALUES.indexOf(s) >= 0 ? s : DEFAULT_COMBO_OPT_MODE;
  }
  function normalizeJointMult(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 4;
    if (n < 1) n = 1;
    if (n > 10) n = 10;
    return Math.round(n * 4) / 4;
  }
  function normalizeCustomKeys(arr, legacyScheme) {
    if (typeof arr === "string") {
      try { arr = JSON.parse(arr); } catch (eJk) { arr = null; }
    }
    var base = DEFAULT_CUSTOM_KEYS.slice();
    var leg = LEGACY_SCHEME_KEYS[legacyScheme];
    if (Array.isArray(leg)) {
      for (var li = 0; li < leg.length && li < MAX_SQUAD_SIZE; li++) base[li] = leg[li];
    }
    if (!Array.isArray(arr) || arr.length < 4) return base;
    var out = [];
    for (var i = 0; i < MAX_SQUAD_SIZE; i++) {
      var s = (i < arr.length && arr[i] != null) ? String(arr[i]).trim() : "";
      out.push(s || base[i]);
    }
    return out;
  }
  function loadOptsCache() {
    var cache = G.__lsSquadOptsCache;
    if (cache && G.__lsSquadOptsHydrated) {
      S.cfgOpts = cache;
      if (cache.jointMult == null) cache.jointMult = 4;
      else cache.jointMult = normalizeJointMult(cache.jointMult);
      if (cache.squadSize == null) cache.squadSize = DEFAULT_SQUAD_SIZE;
      else cache.squadSize = normalizeSquadSize(cache.squadSize);
      if (!cache.slotSquadSizes || typeof cache.slotSquadSizes !== "object") cache.slotSquadSizes = {};
      if (!cache.slotJointMults || typeof cache.slotJointMults !== "object") cache.slotJointMults = {};
      if (!cache.squadHud) cache.squadHud = "on";
      if (!cache.tagOpt) cache.tagOpt = "off";
      if (!cache.assistOpt) cache.assistOpt = "off";
      cache.comboOptMode = normalizeComboOptMode(cache.comboOptMode);
      if (!cache.quickSell) cache.quickSell = "off";
      if (!cache.autoSellFullPot) cache.autoSellFullPot = "off";
      if (!cache.autoSellStrategy) cache.autoSellStrategy = "off";
      if (!cache.masterMode) cache.masterMode = "off";
      if (!cache.skipHold) cache.skipHold = "off";
      if (!cache.tagSlow) cache.tagSlow = "off";
      if (!Array.isArray(cache.customKeys) || cache.customKeys.length < MAX_SQUAD_SIZE) {
        cache.customKeys = normalizeCustomKeys(cache.customKeys, cache.squadKeys);
      }
      var ppCached = resolvePrefixPair(cache.tagPrefixKey, cache.assistPrefixKey);
      cache.tagPrefixKey = ppCached.tag;
      cache.assistPrefixKey = ppCached.assist;
      cache.spawnPhaseDur = normalizeSpawnPhaseDur(cache.spawnPhaseDur);
      cache.tagCd = normalizeCdSec(cache.tagCd, DEFAULT_TAG_CD);
      cache.assistCd = normalizeCdSec(cache.assistCd, DEFAULT_ASSIST_CD);
      return cache;
    }
    var base = (cache && typeof cache === "object") ? cache : (S.cfgOpts || {});
    S.cfgOpts = base;
    if (base.squadKeys === undefined) base.squadKeys = "alt1234";
    if (!Array.isArray(base.customKeys) || base.customKeys.length < MAX_SQUAD_SIZE) base.customKeys = DEFAULT_CUSTOM_KEYS.slice();
    if (base.customKeysExplicit === undefined) base.customKeysExplicit = false;
    if (base.tagPrefixKey === undefined) base.tagPrefixKey = DEFAULT_TAG_PREFIX;
    if (base.assistPrefixKey === undefined) base.assistPrefixKey = DEFAULT_ASSIST_PREFIX;
    if (base.spawnPhaseDur === undefined) base.spawnPhaseDur = DEFAULT_SPAWN_PHASE_DUR;
    if (base.tagCd === undefined) base.tagCd = DEFAULT_TAG_CD;
    if (base.assistCd === undefined) base.assistCd = DEFAULT_ASSIST_CD;
    if (base.tagSlow === undefined) base.tagSlow = "off";
    if (base.tagOpt === undefined) base.tagOpt = "off";
    if (base.assistOpt === undefined) base.assistOpt = "off";
    if (base.comboOptMode === undefined) base.comboOptMode = DEFAULT_COMBO_OPT_MODE;
    if (base.quickSell === undefined) base.quickSell = "off";
    if (base.autoSellFullPot === undefined) base.autoSellFullPot = "off";
    if (base.autoSellStrategy === undefined) base.autoSellStrategy = "off";
    if (base.masterMode === undefined) base.masterMode = "off";
    if (base.skipHold === undefined) base.skipHold = "off";
    if (base.jointMult == null) base.jointMult = 4;
    if (base.squadSize == null) base.squadSize = DEFAULT_SQUAD_SIZE;
    if (!base.slotSquadSizes || typeof base.slotSquadSizes !== "object") base.slotSquadSizes = {};
    if (!base.slotJointMults || typeof base.slotJointMults !== "object") base.slotJointMults = {};
    if (!base.squadHud) base.squadHud = "on";
    try {
      var o = cfgFileObj();
      if (o && o.squadKeys) base.squadKeys = String(o.squadKeys);
      if (o && Array.isArray(o.customKeys) && o.customKeys.length >= 4) {
        base.customKeys = normalizeCustomKeys(o.customKeys, base.squadKeys);
        base.customKeysExplicit = true;
      } else {
        base.customKeys = normalizeCustomKeys(null, base.squadKeys);
      }
      var ppLoad = resolvePrefixPair(o && o.tagPrefixKey, o && o.assistPrefixKey);
      base.tagPrefixKey = ppLoad.tag;
      base.assistPrefixKey = ppLoad.assist;
      if (o && o.spawnPhaseDur !== undefined) base.spawnPhaseDur = normalizeSpawnPhaseDur(o.spawnPhaseDur);
      if (o && o.tagCd !== undefined) base.tagCd = normalizeCdSec(o.tagCd, DEFAULT_TAG_CD);
      if (o && o.assistCd !== undefined) base.assistCd = normalizeCdSec(o.assistCd, DEFAULT_ASSIST_CD);
      if (o && o.tagSlow !== undefined) base.tagSlow = (String(o.tagSlow) === "on") ? "on" : "off";
      if (o && o.tagOpt !== undefined) base.tagOpt = (String(o.tagOpt) === "on") ? "on" : "off";
      if (o && o.assistOpt !== undefined) base.assistOpt = (String(o.assistOpt) === "on") ? "on" : "off";
      if (o && o.comboOptMode !== undefined) base.comboOptMode = normalizeComboOptMode(o.comboOptMode);
      if (o && o.quickSell !== undefined) base.quickSell = (String(o.quickSell) === "on") ? "on" : "off";
      if (o && o.autoSellFullPot !== undefined) base.autoSellFullPot = (String(o.autoSellFullPot) === "on") ? "on" : "off";
      if (o && o.autoSellStrategy !== undefined) base.autoSellStrategy = (String(o.autoSellStrategy) === "on") ? "on" : "off";
      if (o && o.masterMode !== undefined) base.masterMode = (String(o.masterMode) === "on") ? "on" : "off";
      if (o && o.skipHold !== undefined) base.skipHold = (String(o.skipHold) === "on") ? "on" : "off";
      if (o && o.jointMult != null) base.jointMult = normalizeJointMult(o.jointMult);
      if (o && o.squadSize != null) base.squadSize = normalizeSquadSize(o.squadSize);
      if (o && o.slotSquadSizes && typeof o.slotSquadSizes === "object") {
        var ssk = Object.keys(o.slotSquadSizes);
        for (var si = 0; si < ssk.length; si++) {
          base.slotSquadSizes[ssk[si]] = normalizeSquadSize(o.slotSquadSizes[ssk[si]]);
        }
      }
      if (o && o.slotJointMults && typeof o.slotJointMults === "object") {
        var smk = Object.keys(o.slotJointMults);
        for (var mi = 0; mi < smk.length; mi++) {
          base.slotJointMults[smk[mi]] = normalizeJointMult(o.slotJointMults[smk[mi]]);
        }
      }
      if (o && o.squadHud !== undefined) base.squadHud = (String(o.squadHud) === "off") ? "off" : "on";
    } catch (eO) { }
    G.__lsSquadOptsCache = base;
    G.__lsSquadOptsHydrated = 1;
    return base;
  }
  function jointMult() {
    var cache = loadOptsCache();
    var sk = activeSlotKey(activeArchiveSlot());
    if (cache.slotJointMults && cache.slotJointMults[sk] != null) {
      return normalizeJointMult(cache.slotJointMults[sk]);
    }
    return normalizeJointMult(cache.jointMult);
  }
  G.__lsSquad_getActiveSlot = function () { return activeArchiveSlot(); };
  G.__lsSquad_getRunInfo = function () {
    return {
      slot: activeArchiveSlot(),
      inRun: !!(S.members && S.members.length > 0),
      runSquadSize: (typeof S.runSquadSize === "number" && isValidSquadLen(S.runSquadSize)) ? S.runSquadSize : 0,
      runJointMult: (typeof S.runJointMult === "number" && isFinite(S.runJointMult) && S.runJointMult >= 1 && S.runJointMult <= 10) ? S.runJointMult : 0,
      squadSize: configuredSquadSize(),
      jointMult: jointMult()
    };
  };
  function effectiveJointMult() {
    if (typeof S.runJointMult === "number" && isFinite(S.runJointMult) && S.runJointMult >= 1 && S.runJointMult <= 10) {
      return S.runJointMult;
    }
    return jointMult();
  }
  function scaleIntByMult(val, mult) {
    var v = Number(val) || 0;
    if (!(v > 0)) return v;
    var m = (typeof mult === "number" && isFinite(mult) && mult > 0) ? mult : effectiveJointMult();
    return Math.max(1, Math.round(v * m));
  }
  function scaleFloatByMult(val, mult) {
    var v = Number(val) || 0;
    var m = (typeof mult === "number" && isFinite(mult) && mult > 0) ? mult : effectiveJointMult();
    return v * m;
  }
  function quarterSkipPointCount(val) {
    var v = Number(val) || 0;
    if (!(v > 0)) return v;
    var n = (S.members && isValidSquadLen(S.members.length)) ? S.members.length : targetSquadSize();
    n = normalizeSquadSize(n);
    return Math.max(1, Math.ceil(v / n));
  }
  G.__lsSquad_getOpt = function (key) {
    if (key === "squadSize") return configuredSquadSize();
    if (key === "jointMult") return jointMult();
    var cache = loadOptsCache();
    return key ? cache[key] : cache;
  };
  G.__lsSquad_setOpt = function (key, val, by) {
    if (!key) return 0;
    try {
      var cache = loadOptsCache();
      var cur = cfgFileObj() || {};
      var curSlot = activeArchiveSlot();
      var sk = activeSlotKey(curSlot);
      var stored;
      if (key === "jointMult") {
        stored = normalizeJointMult(val);
        if (curSlot > 0) {
          cache.slotJointMults[sk] = stored;
          if (!cur.slotJointMults || typeof cur.slotJointMults !== "object") cur.slotJointMults = {};
          cur.slotJointMults[sk] = stored;
        } else {
          cache.jointMult = stored;
          cur.jointMult = stored;
        }
      } else if (key === "squadSize") {
        stored = normalizeSquadSize(val);
        if (curSlot > 0) {
          cache.slotSquadSizes[sk] = stored;
          if (!cur.slotSquadSizes || typeof cur.slotSquadSizes !== "object") cur.slotSquadSizes = {};
          cur.slotSquadSizes[sk] = stored;
        } else {
          cache.squadSize = stored;
          cur.squadSize = stored;
        }
      } else if (key === "customKeys") {
        stored = normalizeCustomKeys(val, cache.squadKeys);
        cache.customKeys = stored;
        cache.customKeysExplicit = true;
        cur.customKeys = stored;
      } else if (key === "tagPrefixKey" || key === "assistPrefixKey") {
        var fbPref = (key === "tagPrefixKey") ? DEFAULT_TAG_PREFIX : DEFAULT_ASSIST_PREFIX;
        var otherKey = (key === "tagPrefixKey") ? "assistPrefixKey" : "tagPrefixKey";
        var otherFb = (key === "tagPrefixKey") ? DEFAULT_ASSIST_PREFIX : DEFAULT_TAG_PREFIX;
        stored = normalizePrefixKey(val, fbPref);
        var otherVal = normalizePrefixKey(cache[otherKey], otherFb);
        if (stored !== "disabled" && otherVal !== "disabled" && stored.toLowerCase() === otherVal.toLowerCase()) {
          log("squad opt reject conflict " + key + "=" + stored + " == " + otherKey);
          return 0;
        }
        cache[key] = stored;
        cur[key] = stored;
      } else if (key === "spawnPhaseDur") {
        stored = normalizeSpawnPhaseDur(val);
        cache.spawnPhaseDur = stored;
        cur.spawnPhaseDur = stored;
      } else if (key === "tagCd") {
        stored = normalizeCdSec(val, DEFAULT_TAG_CD);
        cache.tagCd = stored;
        cur.tagCd = stored;
      } else if (key === "assistCd") {
        stored = normalizeCdSec(val, DEFAULT_ASSIST_CD);
        cache.assistCd = stored;
        cur.assistCd = stored;
      } else if (key === "squadHud") {
        stored = (val === "off" || val === false || val === "0") ? "off" : "on";
        cache.squadHud = stored;
        cur.squadHud = stored;
      } else if (key === "tagSlow") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.tagSlow = stored;
        cur.tagSlow = stored;
      } else if (key === "tagOpt") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.tagOpt = stored;
        cur.tagOpt = stored;
      } else if (key === "assistOpt") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.assistOpt = stored;
        cur.assistOpt = stored;
      } else if (key === "comboOptMode") {
        stored = normalizeComboOptMode(val);
        cache.comboOptMode = stored;
        cur.comboOptMode = stored;
      } else if (key === "quickSell") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.quickSell = stored;
        cur.quickSell = stored;
      } else if (key === "autoSellFullPot") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.autoSellFullPot = stored;
        cur.autoSellFullPot = stored;
      } else if (key === "autoSellStrategy") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.autoSellStrategy = stored;
        cur.autoSellStrategy = stored;
      } else if (key === "masterMode") {
        if (rogueNow() || (S.members && S.members.length > 0)) {
          log("squad opt masterMode rejected reason=in-battle");
          return 0;
        }
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.masterMode = stored;
        cur.masterMode = stored;
        G.__lsMasterModeOn = (stored === "on");
        _gateAt = 0;
      } else if (key === "skipHold") {
        stored = (val === "on" || val === true || val === "1") ? "on" : "off";
        cache.skipHold = stored;
        cur.skipHold = stored;
      } else {
        stored = String(val);
        cache[key] = stored;
        cur[key] = stored;
        if (key === "squadKeys" && !cache.customKeysExplicit) {
          cache.customKeys = normalizeCustomKeys(null, stored);
        }
      }
      G.__lsSquadOptsCache = cache;
      cur.updatedAt = new Date().toISOString();
      cfgWriteObj(cur);
      log("squad opt set " + key + "=" + (Array.isArray(stored) ? JSON.stringify(stored) : stored) + ((key === "squadSize" || key === "jointMult") ? (" slot=" + curSlot) : "") + " by=" + (by || "ui"));
      return 1;
    } catch (eWo) { log("squad opt write EXC " + eWo); return 0; }
  };
  G.__lsSquad_setFactors = function (factorsBySlot, by) {
    var who = by || "ui";
    try {
      var norm = normalizeFactorsArr(factorsBySlot);
      G.__lsSquadFactors = norm;
      var cur = cfgFileObj() || {};
      cur.factors = norm;
      cur.updatedAt = new Date().toISOString();
      cfgWriteObj(cur);
      log("squad cfg write factors=" + JSON.stringify(norm) + " by=" + who);
      return 1;
    } catch (eWf) { log("squad cfg write factors EXC by=" + who + " " + eWf); return 0; }
  };
  function collectMemberDataMap() {
    var out = {};
    try {
      if (!S.members || !S.members.length) return (!(isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && S.slMemberData && Object.keys(S.slMemberData).length) ? S.slMemberData : null;
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i]; if (!m || !(m.id > 0)) continue;
        var fa = memberFa(m);
        var md = {
          id: m.id,
          idx: m.idx,
          dead: m.dead ? 1 : 0,
          hp: (m.record && isFinite(m.record.hp)) ? Math.round(m.record.hp) : (isFinite(m.hp) ? Math.round(m.hp) : -1),
          mp11: -1,
          mp1: -1,
          mp9: -1,
          mp10: -1,
          sp: -1,
          mp: -1,
          pots: [],
          skills: [],
          talents: [],
          blesses: []
        };
        try {
          if (m.actor && m.actor.Attr) md.hp = m.dead ? 0 : Math.round(fp(m.actor.Attr.HP));
        } catch (eH) { }
        try {
          var srM = (S.spRec && S.spRec[m.idx]) || null;
          var isAct = (m.idx === S.active);
          if (m.dead) {
            md.mp11 = 0;
            md.mp1 = 0;
          } else if (isAct && m.actor && m.actor.Attr && m.actor.Attr.GetMP) {
            md.mp11 = Math.round(fp(m.actor.Attr.GetMP(11)) * 100) / 100;
            md.mp1 = Math.round(fp(m.actor.Attr.GetMP(1)) * 100) / 100;
          } else {
            if (srM && isFinite(srM.mp11) && srM.mp11 >= 0) md.mp11 = Math.round(srM.mp11 * 100) / 100;
            else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) md.mp11 = Math.round(fp(m.actor.Attr.GetMP(11)) * 100) / 100;
            if (srM && isFinite(srM.mp1) && srM.mp1 >= 0) md.mp1 = Math.round(srM.mp1 * 100) / 100;
            else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) md.mp1 = Math.round(fp(m.actor.Attr.GetMP(1)) * 100) / 100;
          }
          if (isAct && m.actor && m.actor.Attr && m.actor.Attr.GetMP) {
            md.mp9 = Math.round(fp(m.actor.Attr.GetMP(9)) * 100) / 100;
            md.mp10 = Math.round(fp(m.actor.Attr.GetMP(10)) * 100) / 100;
          } else {
            if (srM && isFinite(srM.mp9) && srM.mp9 >= 0) md.mp9 = Math.round(srM.mp9 * 100) / 100;
            else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) md.mp9 = Math.round(fp(m.actor.Attr.GetMP(9)) * 100) / 100;
            if (srM && isFinite(srM.mp10) && srM.mp10 >= 0) md.mp10 = Math.round(srM.mp10 * 100) / 100;
            else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) md.mp10 = Math.round(fp(m.actor.Attr.GetMP(10)) * 100) / 100;
          }
          if (isAct && m.actor && m.actor.Attr && m.actor.Attr.GetMP) {
            md.sp = Math.round(fp(m.actor.Attr.GetMP(3)) * 100) / 100;
            md.mp = Math.round(fp(m.actor.Attr.GetMP(MP_SLOT)) * 100) / 100;
          } else {
            if (srM && isFinite(srM.sp) && srM.sp >= 0) md.sp = Math.round(srM.sp * 100) / 100;
            else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) md.sp = Math.round(fp(m.actor.Attr.GetMP(3)) * 100) / 100;
            var capSn = 1000;
            try { var cs0 = fp(m.actor.Attr.GetMPMax(MP_SLOT)); if (cs0 > 0) capSn = cs0; } catch (eCs) { }
            var snM = (S.mpSnap && S.mpSnap[mpKeyOf(m)]) || null;
            if (snM && isFinite(snM.mp) && snM.mp >= 0) {
              var dtSn = (isFinite(snM.at) && snM.at > 0) ? Math.max(0, (nowMs() - snM.at) / 1000) : 0;
              var estM = Math.min(snM.max || capSn, snM.mp + dtSn * MP_FALLBACK_RATE);
              try {
                if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) {
                  var liveM = fp(m.actor.Attr.GetMP(MP_SLOT));
                  if (isFinite(liveM) && liveM > estM) estM = Math.min(capSn, liveM);
                }
              } catch (eLm) { }
              md.mp = Math.round(estM * 100) / 100;
            } else if (m.actor && m.actor.Attr && m.actor.Attr.GetMP) {
              md.mp = Math.round(fp(m.actor.Attr.GetMP(MP_SLOT)) * 100) / 100;
            } else if (m.record && isFinite(m.record.mp) && m.record.mp >= 0) {
              md.mp = Math.round(m.record.mp * 100) / 100;
            }
          }
        } catch (eRes) { }
        try {
          if (fa && fa.potentials) {
            for (var pi = 0; pi < fa.potentials.length; pi++) {
              var pt = fa.potentials[pi]; if (!pt || !(num(pt.id) > 0)) continue;
              md.pots.push({ id: num(pt.id), level: num(pt.level || 1), str: num(pt.strengthenLevel || 0) });
            }
          }
        } catch (eP) { }
        try {
          if (fa && fa.skills) {
            for (var si = 0; si < fa.skills.length; si++) {
              var sk = fa.skills[si]; if (!sk || !(num(sk.id) > 0)) continue;
              md.skills.push({ id: num(sk.id), fromActorId: num(sk.fromActorId || 0), level: num(sk.level || 1) });
            }
          }
        } catch (eS) { }
        try {
          if (fa && fa.talents) {
            for (var ti = 0; ti < fa.talents.length; ti++) {
              var tl = fa.talents[ti]; if (!tl || !(num(tl.id) > 0)) continue;
              md.talents.push({ id: num(tl.id), level: num(tl.level || 1), quality: num(tl.quality || 0), fromActorId: num(tl.fromActorId || 0) });
            }
          }
        } catch (eT) { }
        try {
          if (fa && fa.blesses) {
            for (var bi = 0; bi < fa.blesses.length; bi++) {
              var bl = fa.blesses[bi]; if (!bl || !(num(bl.id) > 0)) continue;
              md.blesses.push({
                id: num(bl.id),
                quality: num(bl.quality || bl.level || 1),
                source: bl.source != null ? num(bl.source) : 0,
                active: !!bl.active,
                timestamp: bl.timestamp != null ? num(bl.timestamp) : 0
              });
            }
          }
        } catch (eB) { }
        try {
          md.attrs = [];
          if (fa && fa.baseAttrs) {
            var TRACK_SL_ATTRS = { 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, 7: 1, 8: 1, 9: 1, 18: 1, 19: 1, 92: 1, 97: 1, 98: 1, 99: 1, 113: 1, 116: 1, 117: 1, 118: 1, 121: 1, 122: 1 };
            for (var ai = 0; ai < fa.baseAttrs.length; ai++) {
              var ba = fa.baseAttrs[ai]; if (!ba || !TRACK_SL_ATTRS[num(ba.type)]) continue;
              md.attrs.push({ type: num(ba.type), value: Number(ba.value) || 0 });
            }
          }
          if (fa && fa.activeAttrs) {
            md.activeAttrs = [];
            for (var aai = 0; aai < fa.activeAttrs.length; aai++) {
              var aa = fa.activeAttrs[aai]; if (!aa || (num(aa.type) !== 97 && num(aa.type) !== 99 && num(aa.type) !== 114)) continue;
              md.activeAttrs.push({ type: num(aa.type), value: Number(aa.value) || 0 });
            }
          }
          var k0Saved = (S.blueK0 && (S.blueK0[blueKeyOf(m)] || S.blueK0[memberKeyOf(m)])) || 0;
          if (k0Saved > 0) md.blueK0 = k0Saved;
        } catch (eBa) { }
        out[m.id] = md;
      }
    } catch (eAll) { }
    return out;
  }
  function clearTransientSlState() {
    S.slRestoredIds = 0;
    S.slMemberData = null;
    S.slSharedRes = null;
    S.slSelfAttrDiff = null;
    S.slSkipNextPersist = 0;
    S.slMp11Lock = {};
  }
  function cloneFesJsonSafe(fa) {
    if (!fa) return null;
    try {
      var U = req("Core/Util");
      if (U && U.U && typeof U.U.DeepCopy === "function") return U.U.DeepCopy(fa);
    } catch (e0) { }
    try { return JSON.parse(JSON.stringify(fa)); } catch (e1) { }
    return fa;
  }
  function countSnapBlesses(rows) {
    var total = 0;
    if (!rows || !rows.length) return 0;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (r && r.fesActor && r.fesActor.blesses) total += r.fesActor.blesses.length;
    }
    return total;
  }
  function saveSettlementSnapshot(why) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad() || !S.members || S.members.length <= 1) return 0;
      var dun = currentRunDungeon();
      var sdun = currentServerBreedDungeon();
      if (!dun && !sdun) return 0;
      if (!S.intentRunDungeon && !isJointBreedSquad() && !G.__lsSquadOwns) return 0;
      var isSettlementWhy = (why === "send-breed-end" || why === "set-dead-status" || why === "show-breed-result" || why === "breed-quit");
      var prevSnap = S.__lsSettlementSnap || (sdun && sdun.__lsSettlementSnap) || (dun && dun.__lsSettlementSnap) || null;
      var targetDun = dun || sdun;
      if (prevSnap && prevSnap.locked && !isSettlementWhy && (prevSnap.dungeon === targetDun || (sdun && prevSnap.serverDungeon === sdun) || countSnapBlesses(prevSnap.members) > 0)) {
        return 0;
      }
      var sr = S.sharedRes ? {
        baseFlaskMax: Math.max(0, Math.min(1000, num(S.sharedRes.baseFlaskMax) || 0)),
        extraFlask: Math.max(0, Math.min(1000, num(S.sharedRes.extraFlask) || 0)),
        flaskUsed: Math.max(0, Math.min(1000, num(S.sharedRes.flaskUsed) || 0)),
        baseRebornMax: Math.max(0, Math.min(1000, num(S.sharedRes.baseRebornMax) || 0)),
        extraReborn: Math.max(0, Math.min(1000, num(S.sharedRes.extraReborn) || 0)),
        rebornUsed: Math.max(0, Math.min(1000, num(S.sharedRes.rebornUsed) || 0))
      } : null;
      var rows = [];
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m || !m.fesActor) continue;
        try { syncMemberLiveHpRatioToFes(m); } catch (eHr) { }
        var ratio = 1;
        if (m.dead) ratio = 0;
        else if (m.st && m.st.maxHp > 0 && isFinite(m.st.hp)) ratio = Math.max(0, Math.min(1, m.st.hp / m.st.maxHp));
        else if (m.maxHp > 0 && isFinite(m.hp)) ratio = Math.max(0, Math.min(1, m.hp / m.maxHp));
        rows.push({
          idx: m.idx,
          id: num(m.id || m.fesActor.id),
          fesActor: cloneFesJsonSafe(m.fesActor),
          hpRatio: ratio,
          dead: m.dead ? 1 : 0
        });
      }
      if (rows.length > 1) {
        var newBlessCnt = countSnapBlesses(rows);
        var prevBlessCnt = prevSnap ? countSnapBlesses(prevSnap.members) : 0;
        if (!isSettlementWhy && prevSnap && prevBlessCnt > 0 && newBlessCnt === 0) {
          return 0;
        }
        var snap = {
          dungeon: targetDun,
          serverDungeon: sdun || null,
          activeSlot: S.active,
          members: rows,
          sharedRes: sr,
          why: why || "-",
          locked: !!(isSettlementWhy || (prevSnap && prevSnap.locked))
        };
        if (sdun) sdun.__lsSettlementSnap = snap;
        if (dun) dun.__lsSettlementSnap = snap;
        S.__lsSettlementSnap = snap;
        try {
          log("settlement snap saved why=" + (why || "-") + " members=[" + rows.map(function (r0) {
            return r0.id + ":bl=" + (r0.fesActor && r0.fesActor.blesses ? r0.fesActor.blesses.length : -1);
          }).join(",") + "]");
        } catch (eSl0) { }
        return rows.length;
      }
    } catch (eSs) { }
    return 0;
  }
  function syncSharedResToMembersFes(sr) {
    if (!sr || !S.members || !S.members.length) return;
    var FA = FAUtil();
    if (!FA || typeof FA.SetFesActorAttrByType !== "function") return;
    var bMax = Math.max(0, Math.min(1000, num(sr.baseFlaskMax) || 0));
    var fUsed = Math.max(0, Math.min(1000, num(sr.flaskUsed) || 0));
    var fExtra = Math.max(0, Math.min(1000, num(sr.extraFlask) || 0));
    var rMax = Math.max(0, Math.min(1000, num(sr.baseRebornMax) || 0));
    var rUsed = Math.max(0, Math.min(1000, num(sr.rebornUsed) || 0));
    var rExtra = Math.max(0, Math.min(1000, num(sr.extraReborn) || 0));
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || !m.fesActor) continue;
      try {
        var cur92 = Number(FA.GetFesActorAttrByType ? FA.GetFesActorAttrByType(m.fesActor, 92) : 0) || 0;
        if ((bMax > 0 || S.__dun92Observed) && cur92 !== bMax) FA.SetFesActorAttrByType(m.fesActor, 92, bMax);
        FA.SetFesActorAttrByType(m.fesActor, 97, fUsed, true);
        FA.SetFesActorAttrByType(m.fesActor, 99, fExtra, true);
        var cur113 = Number(FA.GetFesActorAttrByType ? FA.GetFesActorAttrByType(m.fesActor, 113) : 0) || 0;
        if ((rMax > 0 || S.__dun113Observed) && cur113 !== rMax) FA.SetFesActorAttrByType(m.fesActor, 113, rMax);
        FA.SetFesActorAttrByType(m.fesActor, 114, rUsed, true);
        FA.SetFesActorAttrByType(m.fesActor, 121, rExtra, true);
      } catch (eMf) { }
    }
  }
  function isSaneFlaskVal(v, minV, maxV) {
    return typeof v === "number" && isFinite(v) && v >= minV && v <= maxV;
  }
  function dunResSnapFor(fa) {
    if (!fa || typeof fa !== "object" || typeof WeakMap !== "function") return null;
    if (!S.__dunResSnapMap) S.__dunResSnapMap = new WeakMap();
    return S.__dunResSnapMap.get(fa) || null;
  }
  function setDunResSnap(fa, snap) {
    if (!fa || typeof fa !== "object" || typeof WeakMap !== "function") return;
    if (!S.__dunResSnapMap) S.__dunResSnapMap = new WeakMap();
    S.__dunResSnapMap.set(fa, snap);
  }
  function seedDunResSnap(fa, FA) {
    if (!fa || !FA || typeof FA.GetFesActorAttrByType !== "function") return null;
    var existing = dunResSnapFor(fa);
    if (existing) return existing;
    var snap = {};
    var specs = [["n92", 92, false], ["n97", 97, true], ["n99", 99, true], ["n113", 113, false], ["n114", 114, true], ["n121", 121, true]];
    for (var i = 0; i < specs.length; i++) {
      try {
        var v = Number(FA.GetFesActorAttrByType(fa, specs[i][1], specs[i][2]));
        if (isSaneFlaskVal(v, 0, 1000)) snap[specs[i][0]] = Math.round(v);
      } catch (eR) { }
    }
    setDunResSnap(fa, snap);
    return snap;
  }
  function applyDunResDelta(sr, fa, FA) {
    if (!sr || !fa || !FA || typeof FA.GetFesActorAttrByType !== "function") return 0;
    var snap = dunResSnapFor(fa);
    var firstSeen = !snap;
    if (!snap) snap = {};
    var ch = 0;
    try {
      var d92 = Number(FA.GetFesActorAttrByType(fa, 92, false));
      if (isSaneFlaskVal(d92, 0, 1000)) {
        var rd92 = Math.round(d92);
        S.__dun92Observed = true;
        if (snap.n92 == null) {
          if (sr.baseFlaskMax <= 0 && rd92 > 0) { sr.baseFlaskMax = rd92; ch = 1; }
          else if (rd92 > sr.baseFlaskMax) { sr.baseFlaskMax = rd92; ch = 1; }
          snap.n92 = rd92;
        } else if (rd92 !== snap.n92) {
          var delta92 = rd92 - snap.n92;
          var next92 = sr.baseFlaskMax + delta92;
          if (next92 < 0) {
            if (sr.extraFlask > 0) sr.extraFlask = Math.max(0, sr.extraFlask + next92);
            sr.baseFlaskMax = 0;
          } else {
            sr.baseFlaskMax = Math.min(1000, next92);
          }
          snap.n92 = rd92;
          ch = 1;
        }
      }
    } catch (e92) { }
    try {
      var d99 = Number(FA.GetFesActorAttrByType(fa, 99, true));
      if (isSaneFlaskVal(d99, 0, 1000)) {
        var rd99 = Math.round(d99);
        if (snap.n99 == null) {
          if (rd99 > sr.extraFlask) { sr.extraFlask = rd99; ch = 1; }
          snap.n99 = rd99;
        } else if (rd99 !== snap.n99) {
          sr.extraFlask = Math.max(0, Math.min(1000, sr.extraFlask + (rd99 - snap.n99)));
          snap.n99 = rd99;
          ch = 1;
        }
      }
    } catch (e99) { }
    try {
      var d113 = Number(FA.GetFesActorAttrByType(fa, 113, false));
      if (isSaneFlaskVal(d113, 0, 1000)) {
        var rd113 = Math.round(d113);
        S.__dun113Observed = true;
        if (snap.n113 == null) {
          if (rd113 > sr.baseRebornMax) { sr.baseRebornMax = rd113; ch = 1; }
          snap.n113 = rd113;
        } else if (rd113 !== snap.n113) {
          sr.baseRebornMax = Math.max(0, Math.min(1000, sr.baseRebornMax + (rd113 - snap.n113)));
          snap.n113 = rd113;
          ch = 1;
        }
      }
    } catch (e113) { }
    try {
      var d121 = Number(FA.GetFesActorAttrByType(fa, 121, true));
      if (isSaneFlaskVal(d121, 0, 1000)) {
        var rd121 = Math.round(d121);
        if (snap.n121 == null) {
          if (rd121 > sr.extraReborn) { sr.extraReborn = rd121; ch = 1; }
          snap.n121 = rd121;
        } else if (rd121 !== snap.n121) {
          sr.extraReborn = Math.max(0, Math.min(1000, sr.extraReborn + (rd121 - snap.n121)));
          snap.n121 = rd121;
          ch = 1;
        }
      }
    } catch (e121) { }
    try {
      var d114 = Number(FA.GetFesActorAttrByType(fa, 114, true));
      if (isSaneFlaskVal(d114, 0, 1000)) {
        var rd114 = Math.round(d114);
        if (S.__forceRebornUsedZero && rd114 === 0) {
          sr.rebornUsed = 0;
          S.__forceRebornUsedZero = false;
          snap.n114 = 0;
          ch = 1;
        } else if (snap.n114 != null && rd114 < snap.n114) {
          sr.rebornUsed = Math.max(0, sr.rebornUsed + (rd114 - snap.n114));
          snap.n114 = rd114;
          ch = 1;
        } else if (snap.n114 == null) {
          snap.n114 = rd114;
        }
      }
    } catch (e114) { }
    if (firstSeen) setDunResSnap(fa, snap);
    return ch;
  }
  function syncSharedResFromDungeonFloor(sr) {
    try {
      if (!sr || isBossRushSquad()) return;
      var dun = currentRunDungeon();
      var fa = dun && dun.FesActor;
      var FA = FAUtil();
      if (fa && FA) applyDunResDelta(sr, fa, FA);
    } catch (eDf) { }
  }
  var SL_SELF_ALIGN_TYPES = [2, 3, 4, 7, 8, 9, 19];
  function cpRoomKeyOf(d) {
    try {
      var BR = breedRunInst();
      var cp = BR && BR.curPhaseInfo;
      if (cp && (cp.phaseIndex || cp.currentStageIndex)) {
        return (num(cp.phaseIndex) || 0) + "|" + (num(cp.currentStageIndex) || 0);
      }
      if (BR && BR.enterData && BR.enterData.phaseInfo) {
        var ep = BR.enterData.phaseInfo;
        if (ep.phaseIndex || ep.currentStageIndex) {
          return (num(ep.phaseIndex) || 0) + "|" + (num(ep.currentStageIndex) || 0);
        }
      }
    } catch (e0) { }
    try {
      if (d) {
        var ph = num(d.currentPhaseIndex) || 0;
        var st = num(d.currentStageIndex) || 0;
        if (ph || st) return ph + "|" + st;
        if (d.baseInfo && d.baseInfo.currentPhase) {
          var bph = num(d.baseInfo.currentPhase) || 0;
          var bst = 0;
          var phs = d.baseInfo.phases;
          if (phs && bph >= 1 && phs[bph - 1]) bst = num(phs[bph - 1].currentStageIndex) || 0;
          if (bph || bst) return bph + "|" + bst;
        }
      }
    } catch (e1) { }
    if (S.roomKey && S.roomKey.indexOf("|") > 0) return S.roomKey;
    return runKeyOf(d);
  }
  function computeSlSelfAttrDiff(d, mdMap) {
    try {
      if (!d || !mdMap) return null;
      var FA = FAUtil();
      if (!FA || typeof FA.GetFesActorAttrByType !== "function") return null;
      var p = dungeonSigParts(d);
      var selfFa = (d.FesActor || (d.actorInfo && d.actorInfo.fesActor)) || null;
      var selfAid = (selfFa ? fesId(selfFa) : 0) || (p && p.aid > 0 ? p.aid : 0);
      if (!(selfAid > 0) || !selfFa || !mdMap[selfAid] || !mdMap[selfAid].attrs) return null;
      var mdSelfAttrs = {};
      var arr = mdMap[selfAid].attrs;
      for (var i = 0; i < arr.length; i++) {
        if (arr[i]) mdSelfAttrs[num(arr[i].type)] = Number(arr[i].value) || 0;
      }
      var gv = null; try { gv = gateVals(); } catch (eGv) { gv = null; }
      var blueOrAzure = !!(gv && (gv.big || gv.azure));
      var diff = null;
      for (var ti = 0; ti < SL_SELF_ALIGN_TYPES.length; ti++) {
        var t = SL_SELF_ALIGN_TYPES[ti];
        var mdV = (t in mdSelfAttrs) ? mdSelfAttrs[t] : 0;
        var curV = Number(FA.GetFesActorAttrByType(selfFa, t, false));
        if (!isFinite(curV)) curV = 0;
        if (t === 19 && blueOrAzure && curV >= 900 && mdV >= 900) continue;
        if (t === 3 && blueOrAzure && (curV > 1000 || mdV > 1000)) continue;
        if ((t === 2 || t === 7) && curV > 0 && mdV < curV - 0.5) {
          var bgAlreadyAtCur = false;
          var mdKeys = Object.keys(mdMap);
          for (var omi = 0; omi < mdKeys.length; omi++) {
            var omId = num(mdKeys[omi]);
            if (omId === selfAid || !mdMap[omId] || !mdMap[omId].attrs) continue;
            var oArr = mdMap[omId].attrs;
            for (var oai = 0; oai < oArr.length; oai++) {
              if (oArr[oai] && num(oArr[oai].type) === t && Number(oArr[oai].value) >= curV - 1e-4) {
                bgAlreadyAtCur = true;
                break;
              }
            }
            if (bgAlreadyAtCur) break;
          }
          if (bgAlreadyAtCur) continue;
        }
        var dVal = curV - mdV;
        if (Math.abs(dVal) > 1e-4) {
          if (!diff) diff = {};
          diff[t] = dVal;
        }
      }
      return diff;
    } catch (eSd) { return null; }
  }
  function isRunPersistBlocked(d) {
    if (!d) return true;
    if (S.persistBlockedDungeon && S.persistBlockedDungeon === d) return true;
    if (S.__lsSettlementSnap && S.__lsSettlementSnap.locked && (!S.__lsSettlementSnap.dungeon || S.__lsSettlementSnap.dungeon === d)) return true;
    return false;
  }
  function persistActiveRun(d, ids) {
    if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
    if (isRunPersistBlocked(d)) return 0;
    try { saveSettlementSnapshot("persist"); } catch (eSsp) { }
    var p = dungeonSigParts(d);
    if (!p) return 0;
    var rk = cpRoomKeyOf(d);
    var mdMap = collectMemberDataMap();
    var mdSig = "";
    try {
      if (mdMap) {
        var ks = Object.keys(mdMap);
        for (var mi = 0; mi < ks.length; mi++) {
          var xm = mdMap[ks[mi]];
          var bQual = 0;
          if (xm.blesses) for (var bqi = 0; bqi < xm.blesses.length; bqi++) bQual += num(xm.blesses[bqi].quality || 1);
          var attrSig = "";
          if (xm.attrs) for (var ati = 0; ati < xm.attrs.length; ati++) attrSig += xm.attrs[ati].type + "=" + (Math.round(xm.attrs[ati].value * 1000) / 1000) + ",";
          mdSig += ks[mi] + ":" + (xm.pots ? xm.pots.length : 0) + ":" + (xm.skills ? xm.skills.length : 0) + ":" + (xm.blesses ? xm.blesses.length : 0) + ":" + bQual + ":" + attrSig + ":" + (xm.dead ? 1 : 0) + ":" + (isFinite(xm.mp11) ? Math.round(xm.mp11) : -1) + ":" + (isFinite(xm.mp1) ? Math.round(xm.mp1) : -1) + ":" + (isFinite(xm.hp) ? Math.round(xm.hp) : -1) + "|";
        }
      }
    } catch (eMs) { mdSig = ""; }
    var srSnap = null;
    try {
      if (S.sharedRes) {
        srSnap = {
          flaskUsed: Math.max(0, num(S.sharedRes.flaskUsed) || 0),
          extraFlask: Math.max(0, num(S.sharedRes.extraFlask) || 0),
          baseFlaskMax: Math.max(0, num(S.sharedRes.baseFlaskMax) || 0),
          rebornUsed: Math.max(0, num(S.sharedRes.rebornUsed) || 0),
          extraReborn: Math.max(0, num(S.sharedRes.extraReborn) || 0),
          baseRebornMax: Math.max(0, num(S.sharedRes.baseRebornMax) || 0)
        };
      } else {
        var cSr = null;
        try {
          var mSr = curMember() || (S.members && S.members[0]);
          if (mSr && mSr.actor) cSr = readResCounters(mSr.actor);
        } catch (eCs) { }
        if (cSr) {
          srSnap = {
            flaskUsed: Math.max(0, cSr.flaskUsed),
            extraFlask: Math.max(0, cSr.extraFlask),
            baseFlaskMax: Math.max(0, cSr.flaskMax - cSr.extraFlask),
            rebornUsed: Math.max(0, cSr.rebornUsed),
            extraReborn: Math.max(0, cSr.extraReborn),
            baseRebornMax: Math.max(0, cSr.rebornMax - cSr.extraReborn)
          };
        } else {
          var faSr = (d && d.actorInfo && d.actorInfo.fesActor) || (d && d.FesActor) || null;
          var FASr = FAUtil();
          if (faSr && FASr && typeof FASr.GetFesActorAttrByType === "function") {
            var r92 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 92, false)) || 0));
            var r97 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 97, true)) || 0));
            var r99 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 99, true)) || 0));
            var r113 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 113, false)) || 0));
            var r114 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 114, true)) || 0));
            var r121 = Math.max(0, Math.round(Number(FASr.GetFesActorAttrByType(faSr, 121, true)) || 0));
            srSnap = { flaskUsed: r97, extraFlask: r99, baseFlaskMax: r92, rebornUsed: r114, extraReborn: r121, baseRebornMax: r113 };
          }
        }
      }
    } catch (eSrP) { srSnap = null; }
    var srSig = srSnap ? (srSnap.flaskUsed + ":" + srSnap.extraFlask + ":" + srSnap.baseFlaskMax + ":" + srSnap.rebornUsed + ":" + srSnap.extraReborn + ":" + srSnap.baseRebornMax) : "";
    var curMasterMode = (S.runMasterMode === 0 || S.runMasterMode === 1) ? S.runMasterMode : (isMasterModeOn() ? 1 : 0);
    if (S.runMasterMode !== 0 && S.runMasterMode !== 1) S.runMasterMode = curMasterMode;
    var mbdSnap = {};
    var mbdSig = "";
    try {
      if (S.masterBlueDone && typeof S.masterBlueDone === "object") {
        var mbdKeys = Object.keys(S.masterBlueDone).sort();
        for (var mbi = 0; mbi < mbdKeys.length; mbi++) {
          if (S.masterBlueDone[mbdKeys[mbi]]) {
            mbdSnap[mbdKeys[mbi]] = 1;
            mbdSig += (mbdSig ? "," : "") + mbdKeys[mbi];
          }
        }
      }
    } catch (eMbd) { }
    var masterSig = curMasterMode + "|" + mbdSig;
    var useFactors = getSquadFactors();
    var facSig = "";
    try { facSig = JSON.stringify(useFactors); } catch (eFs) { facSig = ""; }
    var cpKey = (p.ts > 0 ? String(p.ts) : "0") + "|" + rk;
    var curUids = [];
    if (S.members && S.members.length) {
      for (var mui = 0; mui < S.members.length; mui++) {
        var mu = S.members[mui] ? faUid(memberFa(S.members[mui])) : 0;
        if (mu > 0 && curUids.indexOf(mu) < 0) curUids.push(mu);
      }
    }
    if (p.fuid > 0 && curUids.indexOf(p.fuid) < 0) curUids.push(p.fuid);
    var slot0Uid = (S.members && S.members[0]) ? faUid(memberFa(S.members[0])) : 0;
    if (S.savedRunSig === p.sig && S.savedRunKey === rk && S.savedRunIdsKey === (ids ? ids.join(",") : "") && S.savedMdSig === mdSig && S.savedFacSig === facSig && S.savedSrSig === srSig && S.savedMasterSig === masterSig) return 1;
    var o = cfgFileObj() || {};
    var curSlot = activeArchiveSlot();
    var slotKey = activeSlotKey(curSlot);
    if (!o.activeRuns || typeof o.activeRuns !== "object") o.activeRuns = {};
    var useIds = (ids && isValidSquadLen(ids.length)) ? ids.slice() : ((o.members && isValidSquadLen(o.members.length)) ? o.members.slice() : DEFAULT_IDS.slice(0, targetSquadSize()));
    o.members = useIds;
    var prevAr = (o.activeRuns[slotKey] && o.activeRuns[slotKey].active === 1)
      ? o.activeRuns[slotKey]
      : ((curSlot <= 0 && o.activeRun && o.activeRun.active === 1) ? o.activeRun : null);
    var prevUids = [];
    if (prevAr) {
      if (num(prevAr.fuid) > 0) prevUids.push(num(prevAr.fuid));
      if (Array.isArray(prevAr.memberUids)) {
        for (var pui = 0; pui < prevAr.memberUids.length; pui++) {
          var puv = num(prevAr.memberUids[pui]);
          if (puv > 0 && prevUids.indexOf(puv) < 0) prevUids.push(puv);
        }
      }
    }
    var uidOverlap = (!prevUids.length || !curUids.length)
      ? !(prevAr && num(prevAr.fuid) > 0 && p.fuid > 0 && num(prevAr.fuid) !== p.fuid)
      : curUids.some(function (u) { return prevUids.indexOf(u) >= 0; });
    var sameRunCp = !!(prevAr && uidOverlap && num(prevAr.did) === p.did);
    var allMemberUids = curUids.slice();
    if (sameRunCp) {
      for (var pmi = 0; pmi < prevUids.length; pmi++) {
        if (allMemberUids.indexOf(prevUids[pmi]) < 0) allMemberUids.push(prevUids[pmi]);
      }
    }
    var stableFuid = (sameRunCp && num(prevAr.fuid) > 0) ? num(prevAr.fuid) : (slot0Uid > 0 ? slot0Uid : p.fuid);
    var cps = (sameRunCp && prevAr.checkpoints && typeof prevAr.checkpoints === "object") ? prevAr.checkpoints : {};
    var cpOrder = (sameRunCp && Array.isArray(prevAr.cpOrder)) ? prevAr.cpOrder.filter(function (k) { return !!cps[k] && k !== cpKey; }) : [];
    var nowIso = new Date().toISOString();
    var srFinal = srSnap || (prevAr && prevAr.sharedRes) || null;
    var mdFinal = mdMap || (prevAr && prevAr.memberData) || null;
    cps[cpKey] = {
      sig: p.sig, ts: p.ts, sd: p.sd, fuid: stableFuid, memberUids: allMemberUids, did: p.did, aid: p.aid, rk: rk,
      jointMult: effectiveJointMult(),
      masterMode: curMasterMode, masterBlueDone: mbdSnap,
      factors: useFactors, sharedRes: srFinal, memberData: mdFinal, at: nowIso
    };
    cpOrder.push(cpKey);
    while (cpOrder.length > 16) {
      var dropKey = cpOrder.shift();
      if (dropKey && dropKey !== cpKey) delete cps[dropKey];
    }
    var rootTs = (sameRunCp && prevAr && num(prevAr.rootTs) > 0)
      ? num(prevAr.rootTs)
      : ((sameRunCp && prevAr && num(prevAr.ts) > 0) ? num(prevAr.ts) : num(p.ts));
    var nextAr = {
      active: 1, saveSlot: curSlot, rootTs: rootTs, sig: p.sig, ts: p.ts, sd: p.sd, fuid: stableFuid, memberUids: allMemberUids, did: p.did, aid: p.aid, rk: rk,
      ids: useIds, jointMult: effectiveJointMult(), masterMode: curMasterMode, masterBlueDone: mbdSnap, factors: useFactors,
      sharedRes: srFinal, memberData: mdFinal,
      checkpoints: cps, cpOrder: cpOrder, at: nowIso
    };
    o.activeRuns[slotKey] = nextAr;
    o.activeRun = nextAr;
    if (!o.runHistory || typeof o.runHistory !== "object") o.runHistory = {};
    var hKey = runHistoryKey(nextAr);
    if (hKey) {
      o.runHistory[hKey] = nextAr;
      var hKeys = Object.keys(o.runHistory);
      if (hKeys.length > 24) {
        hKeys.sort(function (ka, kb) {
          var va = o.runHistory[ka], vb = o.runHistory[kb];
          var ta = (va && va.at) ? String(va.at) : "";
          var tb = (vb && vb.at) ? String(vb.at) : "";
          return ta.localeCompare(tb);
        });
        while (hKeys.length > 24) {
          var dropH = hKeys.shift();
          if (dropH && dropH !== hKey) delete o.runHistory[dropH];
        }
      }
    }
    if (cfgWriteObj(o)) {
      S.savedRunSig = p.sig;
      S.savedRunKey = rk;
      S.savedRunIdsKey = useIds.join(",");
      S.savedMdSig = mdSig;
      S.savedFacSig = facSig;
      S.savedSrSig = srSig;
      S.savedMasterSig = masterSig;
      log("squad run persist slot=" + curSlot + " sig=" + p.sig + " rk=" + rk + " ids=" + S.savedRunIdsKey + (srSig ? (" sr=" + srSig) : ""));
      return 1;
    }
    return 0;
  }
  function clearActiveRun(why) {
    var isQuitOrSolo = !!(why && (String(why).indexOf("breed-quit") === 0 || why === "solo-enter"));
    if (isQuitOrSolo) {
      var blkDun = currentRunDungeon() || S.intentRunDungeon;
      if (blkDun) S.persistBlockedDungeon = blkDun;
    } else if (why === "clear-all") {
      S.persistBlockedDungeon = null;
    }
    S.savedRunSig = null; S.savedRunKey = null; S.savedRunIdsKey = null; S.savedMdSig = null; S.savedFacSig = null; S.savedSrSig = null; S.savedMasterSig = null; S.slCheckedDungeon = null; S.slCheckedSig = null;
    S.slRestoredIds = 0; S.slMemberData = null; S.slSharedRes = null; S.slSelfAttrDiff = null; S.sameRunKeep = null;
    S.blueK0 = {}; S.blueCnt = {}; S.blueById = {}; S.blueDone = {};
    G.__lsBlueK = {}; G.__lsBlueDone = {}; S.masterBlueDone = {}; S.runMasterMode = null; _gateAt = 0; S.masterLogSeen = {}; G.__lsMasterHitLogSeen = {};
    var keepSettlementSnap = !!(S.__lsSettlementSnap && S.__lsSettlementSnap.locked && (!why || String(why).indexOf("breed-quit") === 0 || why === "not-rogue"));
    S.__dunResSnapMap = typeof WeakMap === "function" ? new WeakMap() : null; S.__dun92Observed = false; S.__dun113Observed = false; S.__forceRebornUsedZero = false;
    if (!keepSettlementSnap) S.__lsSettlementSnap = null;
    S.dpFailSafe = {}; S.dpLiftTracker = {};
    S.sharedRes = null;
    S.runJointMult = 0;
    S.runSquadSize = 0;
    S.scaledMonsters = {};
    S.potRunBid = null; S.runTicket = (S.runTicket | 0) + 1;
    G.__lsPotOwnById = {}; G.__lsPotOwn = {};
    try {
      var o = cfgFileObj();
      var curSlot = activeArchiveSlot();
      var slotKey = activeSlotKey(curSlot);
      var changed = false;
      var soloAbortHistKey = "";
      if (why === "solo-enter" && o && o.activeRuns && o.activeRuns[slotKey]) {
        soloAbortHistKey = runHistoryKey(o.activeRuns[slotKey]);
      }
      if (o && o.activeRuns && typeof o.activeRuns === "object") {
        if (why === "clear-all") {
          delete o.activeRuns;
          changed = true;
        } else if (o.activeRuns[slotKey]) {
          delete o.activeRuns[slotKey];
          changed = true;
        }
      }
      if (o && o.runHistory && typeof o.runHistory === "object") {
        if (why === "clear-all") {
          delete o.runHistory;
          changed = true;
        } else if (soloAbortHistKey && o.runHistory[soloAbortHistKey]) {
          delete o.runHistory[soloAbortHistKey];
          changed = true;
        }
      }
      if (o && o.activeRun) {
        var arSlot = num(o.activeRun.saveSlot || 0);
        if (why === "clear-all" || curSlot <= 0 || arSlot === curSlot) {
          delete o.activeRun;
          changed = true;
        }
      }
      if (changed) {
        cfgWriteObj(o);
        log("squad run persist cleared slot=" + curSlot + " why=" + (why || "-"));
      }
    } catch (e) { }
    return 1;
  }
  function syncActiveRunMemberUids(d) {
    if (!d || isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
    if (isRunPersistBlocked(d)) return 0;
    try {
      var p = dungeonSigParts(d);
      if (!p || !(p.did > 0)) return 0;
      var uids = [];
      if (S.members && S.members.length) {
        for (var i = 0; i < S.members.length; i++) {
          var mu = S.members[i] ? faUid(memberFa(S.members[i])) : 0;
          if (mu > 0 && uids.indexOf(mu) < 0) uids.push(mu);
        }
      }
      if (p.fuid > 0 && uids.indexOf(p.fuid) < 0) uids.push(p.fuid);
      if (!uids.length) return 0;
      var o = cfgFileObj();
      if (!o) return 0;
      var curSlot = activeArchiveSlot();
      var slotKey = activeSlotKey(curSlot);
      var ar = (o.activeRuns && typeof o.activeRuns === "object" && o.activeRuns[slotKey] && o.activeRuns[slotKey].active === 1)
        ? o.activeRuns[slotKey]
        : ((curSlot <= 0 && o.activeRun && o.activeRun.active === 1) ? o.activeRun : null);
      if (!ar || !matchActiveRunCandidate(ar, p, false)) return 0;
      var curArr = Array.isArray(ar.memberUids) ? ar.memberUids.slice() : [];
      if (num(ar.fuid) > 0 && curArr.indexOf(num(ar.fuid)) < 0) curArr.push(num(ar.fuid));
      var added = [];
      for (var ui = 0; ui < uids.length; ui++) {
        if (curArr.indexOf(uids[ui]) < 0) {
          curArr.push(uids[ui]);
          added.push(uids[ui]);
        }
      }
      if (!added.length) return 0;
      ar.memberUids = curArr;
      if (ar.checkpoints && typeof ar.checkpoints === "object") {
        var rk = cpRoomKeyOf(d);
        var cpKey = (p.ts > 0 ? String(p.ts) : "0") + "|" + rk;
        if (ar.checkpoints[cpKey]) ar.checkpoints[cpKey].memberUids = curArr.slice();
      }
      if (o.activeRuns && o.activeRuns[slotKey]) o.activeRuns[slotKey] = ar;
      if (curSlot <= 0 || (o.activeRun && num(o.activeRun.saveSlot || 0) === curSlot)) o.activeRun = ar;
      var hKeyU = runHistoryKey(ar);
      if (hKeyU && o.runHistory && o.runHistory[hKeyU]) o.runHistory[hKeyU] = ar;
      if (cfgWriteObj(o)) {
        log("squad run uids synced slot=" + curSlot + " added=[" + added.join(",") + "] all=[" + curArr.join(",") + "]");
        return added.length;
      }
    } catch (eU) { }
    return 0;
  }
  function isEnterStageInFlight() {
    try {
      if ((S.inEnterStage | 0) > 0) return true;
      var bj = BJ.Instance;
      var procs = bj && bj.BattleProcs;
      if (!procs) return false;
      var n = num(procs.Count != null ? procs.Count : procs.length) || 0;
      for (var i = 0; i < n; i++) {
        var pr = procs.get_Item ? procs.get_Item(i) : procs[i];
        var nm = pr && pr.constructor ? pr.constructor.name : "";
        if (nm === "BattleProcess_EnterStage") return true;
      }
    } catch (e) { }
    return false;
  }
  function restoreMemberDataOnBuild(m, md, reuseSrc) {
    if (!m || !md) return 0;
    if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
    var fa = memberFa(m);
    if (!fa) return 0;
    var P = null, FA = null;
    try { P = req("Gen/pbdef"); } catch (eP) { }
    try { FA = FAUtil(); } catch (eF) { }
    var potsAdd = 0, skAdd = 0, blAdd = 0, tlAdd = 0;
    if (md.pots && md.pots.length && P && FA && FA.AddPotential) {
      if (!fa.potentials) fa.potentials = [];
      var haveP = {}, havePCount = {}, seenMdPCount = {};
      for (var i0 = 0; i0 < fa.potentials.length; i0++) {
        var x0 = fa.potentials[i0]; if (!x0) continue;
        var hid0 = num(x0.id);
        haveP[hid0] = x0;
        havePCount[hid0] = (havePCount[hid0] || 0) + 1;
      }
      for (var i = 0; i < md.pots.length; i++) {
        var ep = md.pots[i]; if (!ep || !(num(ep.id) > 0)) continue;
        var epid = num(ep.id);
        seenMdPCount[epid] = (seenMdPCount[epid] || 0) + 1;
        if (haveP[epid] && seenMdPCount[epid] <= (havePCount[epid] || 0)) {
          try { if (num(ep.level) > num(haveP[epid].level)) haveP[epid].level = num(ep.level); } catch (eLv) { }
          try { if (num(ep.str) > num(haveP[epid].strengthenLevel || 0)) haveP[epid].strengthenLevel = num(ep.str); } catch (eSt) { }
          try { potSetActive(fa, epid); } catch (eAc) { }
          continue;
        }
        try {
          var pObj = P.STPotential ? new P.STPotential({ id: epid, level: num(ep.level || 1), strengthenLevel: num(ep.str || 0) }) : null;
          if (pObj) {
            FA.AddPotential(fa, pObj);
            potSetActive(fa, epid);
            haveP[epid] = haveP[epid] || pObj;
            havePCount[epid] = (havePCount[epid] || 0) + 1;
            potsAdd++;
          }
        } catch (eAp) { }
      }
    }
    if (md.skills && md.skills.length && P) {
      if (!fa.skills) fa.skills = [];
      var haveS = {};
      for (var s0 = 0; s0 < fa.skills.length; s0++) { if (fa.skills[s0]) haveS[num(fa.skills[s0].id)] = fa.skills[s0]; }
      for (var s1 = 0; s1 < md.skills.length; s1++) {
        var es = md.skills[s1]; if (!es || !(num(es.id) > 0)) continue;
        var esid = num(es.id);
        if (haveS[esid]) {
          try { if (num(es.level || 1) > num(haveS[esid].level || 1)) haveS[esid].level = num(es.level || 1); } catch (eSlv) { }
          continue;
        }
        try {
          if (FA && FA.AddSkill) FA.AddSkill(fa, esid, num(es.fromActorId || 0), num(es.level || 1));
          else fa.skills.push({ id: esid, fromActorId: num(es.fromActorId || 0), level: num(es.level || 1) });
          skAdd++;
        } catch (eAs) {
          try { fa.skills.push({ id: esid, fromActorId: num(es.fromActorId || 0), level: num(es.level || 1) }); skAdd++; } catch (eAs2) { }
        }
      }
      try { m.skills = cloneSkills(fa.skills); } catch (eCs) { }
    }
    if (md.blesses && md.blesses.length) {
      if (!fa.blesses) fa.blesses = [];
      var haveB = {};
      for (var b0 = 0; b0 < fa.blesses.length; b0++) { if (fa.blesses[b0]) haveB[num(fa.blesses[b0].id)] = fa.blesses[b0]; }
      for (var b1 = 0; b1 < md.blesses.length; b1++) {
        var eb = md.blesses[b1]; if (!eb || !(num(eb.id) > 0)) continue;
        var bq = num(eb.quality || eb.level || 1);
        var bSrc = eb.source != null ? num(eb.source) : 0;
        var bAct = !!eb.active;
        var bTs = eb.timestamp != null ? num(eb.timestamp) : 0;
        if (haveB[num(eb.id)]) {
          try { if (bq > num(haveB[num(eb.id)].quality || 0)) haveB[num(eb.id)].quality = bq; } catch (eBq) { }
          try { if (bAct) haveB[num(eb.id)].active = true; } catch (eBa) { }
          continue;
        }
        try {
          var bObj = (P && P.STBless && P.STBless.create)
            ? P.STBless.create({ id: num(eb.id), quality: bq, source: bSrc, active: bAct, timestamp: bTs })
            : { id: num(eb.id), quality: bq, source: bSrc, active: bAct, timestamp: bTs };
          if (FA && FA.AddBless && P && P.STBless) FA.AddBless(fa, bObj);
          else fa.blesses.push(bObj);
          blAdd++;
        } catch (eAb) {
          try { fa.blesses.push({ id: num(eb.id), quality: bq, source: bSrc, active: bAct, timestamp: bTs }); blAdd++; } catch (eAb2) { }
        }
      }
      try { if (FA && FA.RefreshBlessActive) FA.RefreshBlessActive(fa.blesses); } catch (eRba) { }
    }
    if (md.talents && md.talents.length) {
      if (!fa.talents) fa.talents = [];
      var haveT = {};
      for (var t0 = 0; t0 < fa.talents.length; t0++) { if (fa.talents[t0]) haveT[num(fa.talents[t0].id)] = 1; }
      for (var t1 = 0; t1 < md.talents.length; t1++) {
        var et = md.talents[t1]; if (!et || !(num(et.id) > 0) || haveT[num(et.id)]) continue;
        try {
          fa.talents.push({
            id: num(et.id), level: num(et.level || 1),
            quality: num(et.quality || 0), fromActorId: num(et.fromActorId || 0)
          });
          tlAdd++;
        } catch (eAt) { }
      }
    }
    if (md.attrs && md.attrs.length && FA && FA.GetFesActorAttrByType && FA.SetFesActorAttrByType) {
      var hasScaleOrAddAttr = false;
      for (var raChk = 0; raChk < md.attrs.length; raChk++) {
        var rChkT = md.attrs[raChk] ? num(md.attrs[raChk].type) : 0;
        if (rChkT === 2 || rChkT === 3 || rChkT === 4 || rChkT === 117) { hasScaleOrAddAttr = true; break; }
      }
      var selfDiff = (reuseSrc !== "self" && S.slSelfAttrDiff && typeof S.slSelfAttrDiff === "object") ? S.slSelfAttrDiff : null;
      var seenAligned = {};
      for (var rai = 0; rai < md.attrs.length; rai++) {
        var rAt = md.attrs[rai]; if (!rAt) continue;
        try {
          var rType = num(rAt.type), rVal = Number(rAt.value) || 0;
          seenAligned[rType] = 1;
          if (selfDiff && isFinite(selfDiff[rType])) {
            rVal = rVal + selfDiff[rType];
            if (rType === 2 || rType === 7) rVal = Math.max(-0.99, rVal);
            else if (rType === 19) rVal = Math.max(0, rVal);
          }
          var curAtVal = Number(FA.GetFesActorAttrByType(fa, rType)) || 0;
          if (reuseSrc === "self") {
            /* On self SL reuse, only repair flattened MaxHp base stacking or missing additive/lock attrs. */
            if (rType === 1 && hasScaleOrAddAttr && rVal > 0 && curAtVal > rVal * 1.5) {
              FA.SetFesActorAttrByType(fa, rType, rVal);
            } else if ((rType === 3 || rType === 4 || rType === 116 || rType === 117 || rType === 122) && curAtVal === 0 && rVal !== 0) {
              FA.SetFesActorAttrByType(fa, rType, rVal);
            }
          } else {
            if (rType === 1 || rType === 6) {
              if (rVal > 0 && rVal !== curAtVal) FA.SetFesActorAttrByType(fa, rType, rVal);
            } else if (rType === 2 || rType === 7) {
              if (rVal > -0.99 && rVal !== curAtVal) FA.SetFesActorAttrByType(fa, rType, rVal);
            } else if (rType === 3 || rType === 4 || rType === 8 || rType === 9 || rType === 116 || rType === 117 || rType === 122) {
              if (isFinite(rVal) && rVal !== curAtVal) FA.SetFesActorAttrByType(fa, rType, rVal);
            } else if (rType === 19) {
              if (rVal >= 0 && rVal !== curAtVal && (rVal > curAtVal || (selfDiff && isFinite(selfDiff[19])))) {
                FA.SetFesActorAttrByType(fa, rType, rVal);
              }
            } else if (rVal > curAtVal) {
              FA.SetFesActorAttrByType(fa, rType, rVal);
            }
          }
        } catch (eRa) { }
      }
      if (selfDiff) {
        for (var sdk in selfDiff) {
          if (!Object.prototype.hasOwnProperty.call(selfDiff, sdk)) continue;
          var sdt = num(sdk);
          if (seenAligned[sdt] || !(selfDiff[sdk] > 0)) continue;
          try {
            var curSdv = Number(FA.GetFesActorAttrByType(fa, sdt)) || 0;
            var nextSdv = curSdv + Number(selfDiff[sdk]);
            if (sdt === 2 || sdt === 7) nextSdv = Math.max(-0.99, nextSdv);
            else if (sdt === 19) nextSdv = Math.max(0, nextSdv);
            FA.SetFesActorAttrByType(fa, sdt, nextSdv);
          } catch (eSda) { }
        }
      }
    }
    if (reuseSrc !== "self" && md.activeAttrs && md.activeAttrs.length && FA && FA.SetFesActorAttrByType) {
      for (var raai = 0; raai < md.activeAttrs.length; raai++) {
        var rAa = md.activeAttrs[raai]; if (!rAa) continue;
        try { FA.SetFesActorAttrByType(fa, num(rAa.type), Number(rAa.value) || 0, true); } catch (eRaa) { }
      }
    }
    try { if (Number(md.blueK0) > 0) { S.blueK0 = S.blueK0 || {}; S.blueK0[blueKeyOf(m)] = Number(md.blueK0); } } catch (eBk0) { }
    try {
      var bjsm = BUJS();
      if (bjsm && bjsm.PlayerRefreshAttrFromFesActor && m.actor) bjsm.PlayerRefreshAttrFromFesActor(m.actor, fa);
      var bj = BJ.Instance;
      if (bj && bj.AddPlayerTriggersFromFesActor && m.actor) bj.AddPlayerTriggersFromFesActor(m.actor, fa);
    } catch (eRf) { }
    if (reuseSrc !== "self" && m.actor && m.actor.Attr) {
      if (md.dead) {
        m.dead = true; m.alive = false; m.hp = 0;
        m.seatFullDone = 1; m.normOnce = 1; m.hpInitialized = 1;
        m.record = { hp: 0, maxHp: fp(m.actor.Attr.MaxHp), mp: 0 };
        try { m.actor.Attr.SetDeadHP(f2(0)); m.actor.Attr.SetHP(f2(0)); } catch (eD0) { }
        try { deactivate(m, "sl-dead"); } catch (eDd) { }
      } else if (isFinite(md.hp) && md.hp > 0) {
        var mxNow = fp(m.actor.Attr.MaxHp);
        var wantHp = mxNow > 0 ? Math.min(num(md.hp), mxNow) : num(md.hp);
        try { m.actor.Attr.SetDeadHP(f2(0)); m.actor.Attr.SetHP(f2(wantHp)); } catch (eSh) { }
        m.hp = wantHp;
        m.seatFullDone = 1; m.normOnce = 1; m.hpInitialized = 1;
        m.record = { hp: wantHp, maxHp: mxNow, mp: fp(m.actor.Attr.GetMP(MP_SLOT)) };
      }
    }
    restoreMemberSlResources(m, md, reuseSrc, "restore-build");
    log("sl member restore slot=" + m.idx + " id=" + m.id + " pots=+" + potsAdd + " sk=+" + skAdd + " bl=+" + blAdd + " tl=+" + tlAdd +
        " hp=" + (m.dead ? "dead" : Math.round(md.hp)) + " mp11=" + (isFinite(md.mp11) ? Math.round(md.mp11) : -1) +
        " mp1=" + (isFinite(md.mp1) ? Math.round(md.mp1) : -1));
    return 1;
  }
  function restoreMemberSlResources(m, md, reuseSrc, tag) {
    if (!m || !md || !m.actor || !m.actor.Attr) return 0;
    if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
    var a = m.actor, at = a.Attr;
    try {
      if (isFinite(md.mp11) && md.mp11 >= 0) {
        var cap11 = 100;
        try { var c11 = fp(at.GetMPMax(11)); if (c11 > 0) cap11 = c11; } catch (eM11) { }
        var want11 = m.dead ? 0 : Math.max(0, Math.min(num(md.mp11), cap11));
        try { at.SetMP(f2(want11), 11); } catch (eS11) {
          try { var cur11 = fp(at.GetMP(11)); at.ChangeMPBy(f2(want11 - cur11), 11); } catch (eC11) { }
        }
        S.spRec = S.spRec || {};
        S.spRec[m.idx] = S.spRec[m.idx] || { sp: -1, max: 100, mp11: want11, max11: cap11, atMs: nowMs() };
        S.spRec[m.idx].mp11 = want11;
        S.spRec[m.idx].max11 = cap11;
        S.spRec[m.idx].atMs = nowMs();
        if (want11 < cap11 - 1) {
          S.slMp11Lock = S.slMp11Lock || {};
          S.slMp11Lock[m.idx] = { id: m.id, val: want11, cap: cap11, untilFrame: (S.frames | 0) + 120 };
        }
        log("sl mp11 restore slot=" + m.idx + " id=" + m.id + " want=" + want11.toFixed(1) + " tag=" + (tag || "-"));
      }
      if (isFinite(md.mp1) && md.mp1 >= 0) {
        var cap1 = 100;
        try { var c1 = fp(at.GetMPMax(1)); if (c1 > 0) cap1 = c1; } catch (eM1) { }
        var want1 = m.dead ? 0 : Math.max(0, Math.min(num(md.mp1), cap1));
        try { at.SetMP(f2(want1), 1); } catch (eS1) {
          try { var cur1 = fp(at.GetMP(1)); at.ChangeMPBy(f2(want1 - cur1), 1); } catch (eC1) { }
        }
        S.spRec = S.spRec || {};
        S.spRec[m.idx] = S.spRec[m.idx] || { sp: -1, max: 100, mp11: -1, max11: 100, mp1: want1, max1: cap1, mp9: -1, max9: 100, mp10: -1, max10: 100, atMs: nowMs() };
        S.spRec[m.idx].mp1 = want1;
        S.spRec[m.idx].max1 = cap1;
        S.spRec[m.idx].atMs = nowMs();
        if (want1 < cap1 - 1) {
          S.slMp1Lock = S.slMp1Lock || {};
          S.slMp1Lock[m.idx] = { id: m.id, val: want1, cap: cap1, untilFrame: (S.frames | 0) + 120 };
        }
        log("sl mp1 restore slot=" + m.idx + " id=" + m.id + " want=" + want1.toFixed(1) + " tag=" + (tag || "-"));
      }
      if (isFinite(md.sp) && md.sp >= 0) {
        var cap3 = 100;
        try { var c3 = fp(at.GetMPMax(3)); if (c3 > 0) cap3 = c3; } catch (eM3) { }
        var want3 = m.dead ? 0 : Math.max(0, Math.min(num(md.sp), cap3));
        try { at.SetMP(f2(want3), 3); } catch (eS3) { }
        S.spRec = S.spRec || {};
        S.spRec[m.idx] = S.spRec[m.idx] || { sp: want3, max: cap3, mp11: -1, max11: 100, mp9: -1, max9: 100, mp10: -1, max10: 100, atMs: nowMs() };
        S.spRec[m.idx].sp = want3;
        S.spRec[m.idx].max = cap3;
        S.spRec[m.idx].atMs = nowMs();
      }
      var tsSlots = [[9, "mp9", "max9"], [10, "mp10", "max10"]];
      for (var tsi = 0; tsi < tsSlots.length; tsi++) {
        var tsId = tsSlots[tsi][0], tsKey = tsSlots[tsi][1], tsMaxKey = tsSlots[tsi][2];
        var tsCap = 100;
        try { var cTs = fp(at.GetMPMax(tsId)); if (cTs > 0) tsCap = cTs; } catch (eMTs) { }
        /* On SL reload / room entry, Inherit Skill cooldowns start full (ready), matching vanilla BBEE;
         * never restore stale mid-spawn values like 0.07 from squad_select.json. */
        var wantTs = tsCap;
        try { at.SetMP(f2(wantTs), tsId); } catch (eSTs) {
          try { var curTs = fp(at.GetMP(tsId)); at.ChangeMPBy(f2(wantTs - curTs), tsId); } catch (eCTs) { }
        }
        S.spRec = S.spRec || {};
        S.spRec[m.idx] = S.spRec[m.idx] || { sp: -1, max: 100, mp11: -1, max11: 100, mp9: -1, max9: 100, mp10: -1, max10: 100, atMs: nowMs() };
        S.spRec[m.idx][tsKey] = wantTs;
        S.spRec[m.idx][tsMaxKey] = tsCap;
        S.spRec[m.idx].atMs = nowMs();
      }
      if (reuseSrc !== "self" && tag !== "restore-build") {
        var capM = 1000;
        try { var cm0 = fp(at.GetMPMax(MP_SLOT)); if (cm0 > 0) capM = cm0; } catch (eMm) { }
        /* On SL reload, live standby characters initialize energy bar (MP_SLOT=2) to full like PlayerSelf. */
        var wantM = m.dead ? 0 : (tag === "roster-standby" ? capM : (isFinite(md.mp) && md.mp >= 0 ? Math.max(0, Math.min(num(md.mp), capM)) : capM));
        try { at.SetMP(f2(wantM), MP_SLOT); } catch (eSm) {
          try { var curM2 = fp(at.GetMP(MP_SLOT)); at.ChangeMPBy(f2(wantM - curM2), MP_SLOT); } catch (eCm) { }
        }
        var atM = nowMs();
        S.mpSnap = S.mpSnap || {};
        S.mpSnap[mpKeyOf(m)] = { mp: wantM, max: capM, at: atM };
        S.mpRec = S.mpRec || {};
        S.mpRec[m.idx] = { mp: wantM, max: capM, atMs: atM };
        if (m.record) m.record.mp = wantM;
      }
      return 1;
    } catch (eSlR) { return 0; }
  }
  G.__lsSquad_clearActiveRun = clearActiveRun;
  G.__lsSquad_setRoster = function (ids, by) {
    var who = by || "ui";
    try {
      if (!ids || !isValidSquadLen(ids.length)) { log("squad cfg write skip by=" + who + " reason=bad-len"); return 0; }
      var out = [], seen = {};
      for (var i2 = 0; i2 < ids.length; i2++) {
        var id = num(ids[i2]);
        if (!id || seen[id]) { log("squad cfg write skip by=" + who + " reason=dup-or-empty id=" + id); return 0; }
        if (!cfgHeroOk(id)) { log("squad cfg write skip by=" + who + " reason=no-hero id=" + id); return 0; }
        seen[id] = 1; out.push(id);
      }
      var cur = cfgFileObj() || {};
      cur.members = out;
      cur.updatedAt = new Date().toISOString();
      if (!cfgWriteObj(cur)) { log("squad cfg write skip by=" + who + " reason=no-io"); return 0; }
      if (!S.members || !S.members.length) {
        S.cfgIds = out.slice();
        S.slRestoredIds = 0;
        S.slMemberData = null;
      }
      log("squad cfg write ids=" + out.join(",") + " by=" + who + " applied=next-run");
      return 1;
    } catch (eW) { log("squad cfg write EXC by=" + who + " " + eW); return 0; }
  };
  function samePtr(a, c) { try { return a && c && a.Pointer.Equals(c.Pointer); } catch (e) { return a === c; } }
  /* 0.3.0 (Bug3 搂5.2): death-time identity must NOT rely on Pointer -- `dead.Pointer` goes stale the
   * moment the actor dies (that is exactly why 14 deaths read as "not-squad" and fell through to the
   * native battle-lost path).  Compare the stable pair the engine itself uses in
   * BattleTeamBreed.procMainPlayerDead: PlayerObjType + RootCaster, plus BaseID as a tiebreaker. */
  function samePlayer(a, c) {
    if (!a || !c) return false;
  /* 0.3.11: two wrappers of the same FesActor also count as the same player. */
  try { var uu1 = faUid(a), uu2 = faUid(c); if (uu1 > 0 && uu1 === uu2) return true; } catch (eU) { }
    if (samePtr(a, c)) return true;
    try {
      if (num(a.BaseID) !== num(c.BaseID)) return false;
      if (num(a.PlayerObjType) !== num(c.PlayerObjType)) return false;
      /* RootCaster is the actor itself for a hero, so its wrapper can be replaced at the
       * same instant Pointer is: prefer the stable int UniqueId over pointer identity. */
      var ra = a.RootCaster, rc = c.RootCaster;
      if (!ra || !rc) return false;
      if (samePtr(ra, rc)) return true;
      var ua = num(ra.UniqueId), uv = num(rc.UniqueId);
      return ua > 0 && uv > 0 && ua === uv;
    } catch (e) { return false; }
  }
  /* The engine's own "is this a living main hero" predicate (Bug3 搂5.1). */
  function isLiveHero(x) {
    try {
      return !!x && num(x.PlayerObjType) === num(CS.GamePlay.PlayerObjType.MainHero)
        && samePtr(x.RootCaster, x) && !x.Attr.IsHPZero;
    } catch (e) { return false; }
  }
  function countAliveHeroes() {
    var n = 0, list = null;
    try { list = S.battle && S.battle.PlayerObjMgr && S.battle.PlayerObjMgr.ActorList; } catch (e) { }
    if (!list) { for (var i = 0; i < S.members.length; i++) if (S.members[i] && !S.members[i].dead) n++; return n; }
    for (var j = 0; j < list.Count; j++) {
      try {
        var a1 = list.get_Item(j);
        if (!isLiveHero(a1)) continue;
        var m1 = byActor(a1);
        if (m1 && m1.dead) continue;   /* flagged dead by us, engine flag may lag a frame */
        n++;
      } catch (e1) { }
    }
    return n;
  }

  /* ------------------------------------------------------- projection (R7) */
  /* Single global projection: BattleBreedRun.SilentInstance.enterData.dungeon.actorInfo.fesActor.
   * Members own the AUTHORITATIVE copy (members[i].fesActor); the projection is the
   * SAME object, zero copy, reference swap only. */
  function fesPath() {
    try {
      var R = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var Rr = R && (R.default || R);
      var inst = Rr && Rr.SilentInstance;
      var ED = inst && inst.enterData;
      if (ED && ED.dungeon && ED.dungeon.actorInfo) return ED.dungeon.actorInfo;
    } catch (e) { }
    return null;
  }
  /* The engine keeps TWO actorInfo objects at different times (t38 projection-writer.md):
   *   A  = ModelBreedDungeon.Instance.data.actorInfo              (authoritative save model)
   *   A' = BattleBreedRun.SilentInstance.enterData.dungeon.actorInfo (what the battle reads)
   * Depending on which request produced them A' may BE A or a DeepCopy of it, so writing only A'
   * gets overwritten by the next Enter/Load reply (DeepCopy(A)). Correct order: write A, then mirror
   * a copy into A'. (D1: never clear A/A' in place -- when A'===A that mutates the save model.) */
  function modelPath() {
    try {
      var M = req("Server/Model/BreedDungeon");
      var MD = M && (M.ModelBreedDungeon || (M.default && M.default.ModelBreedDungeon));
      var inst = MD && MD.Instance;
      var d = inst && inst.data;
      if (d && d.actorInfo) return d.actorInfo;
    } catch (e) { }
    return null;
  }
  function battleCls() {
    try {
      return (BJ.Instance && BJ.Instance.BattleClassName)
        || (CS.GamePlay && CS.GamePlay.BattleBase && BJ.Battle && BJ.Battle.BattleClassName)
        || "";
    } catch (e) { return ""; }
  }
  function getProjection() {
    if (isTryoutSquad()) {
      var tr = tryoutRunInst();
      if (tr && tr.SelectFesActor) return tr.SelectFesActor;
    }
    if (isChallengeSquad()) {
      var cr = challengeRunInst();
      if (cr && cr.SelectFesActor) return cr.SelectFesActor;
    }
    if (isBossRushSquad()) {
      var brr = bossRushRunInst();
      if (brr && brr.PlayerNetSt && brr.PlayerNetSt.MyStatus && brr.PlayerNetSt.MyStatus.FesActor) return brr.PlayerNetSt.MyStatus.FesActor;
    }
    var mh = modelPath();
    if (mh) { try { var fa = mh.fesActor; if (fa) return fa; } catch (e) { } }   /* A first */
    var h = fesPath(); if (!h) return null; try { return h.fesActor; } catch (e) { return null; }
  }
  function blessSigOf(fa) {
    if (!fa || !fa.blesses) return "";
    var out = [];
    for (var i = 0; i < fa.blesses.length; i++) {
      var b0 = fa.blesses[i];
      if (!b0) continue;
      out.push(num(b0.id) + ":" + num(b0.quality || b0.level || 1) + ":" + (b0.active ? 1 : 0));
    }
    return out.join(",");
  }
  function cloneBlessObj(src, P) {
    if (!src) return null;
    try {
      if (P && P.STBless && P.STBless.create) {
        return P.STBless.create({
          id: num(src.id),
          quality: num(src.quality || src.level || 1),
          source: src.source != null ? num(src.source) : 0,
          active: !!src.active,
          timestamp: src.timestamp != null ? num(src.timestamp) : 0,
          history: Array.isArray(src.history) ? src.history.slice() : []
        });
      }
    } catch (eP) { }
    return {
      id: num(src.id),
      quality: num(src.quality || src.level || 1),
      source: src.source != null ? num(src.source) : 0,
      active: !!src.active,
      timestamp: src.timestamp != null ? num(src.timestamp) : 0,
      history: Array.isArray(src.history) ? src.history.slice() : []
    };
  }
  function hasValidBreedDun(dun) {
    try { return !!(dun && dun.baseInfo && num(dun.baseInfo.id) > 0); } catch (e) { return false; }
  }
  function buildBlessGenFor(dun, fa) {
    try {
      var Bless = req("Server/Module/Bless");
      var BU = Bless && Bless.BlessUtils;
      var P = req("Gen/pbdef");
      if (!BU) return null;
      var validDun = hasValidBreedDun(dun);
      var isSwitch = false;
      try {
        isSwitch = !!(validDun && dun.dungeonFunctions && P && P.EBreedDungeonFunction &&
          P.EBreedDungeonFunction.BlessSwitch !== undefined &&
          dun.dungeonFunctions(P.EBreedDungeonFunction.BlessSwitch).length > 0);
      } catch (eSw) { isSwitch = false; }
      var hasFactor = false;
      try {
        hasFactor = !!(fa && fa.skills && fa.skills.length > 0) ||
          !!(dun && dun.baseInfo && dun.baseInfo.factorActorUid && dun.baseInfo.factorActorUid.length > 0);
      } catch (eHf) { hasFactor = false; }
      var maxQ = (validDun && dun.conf && dun.conf.blessLimit && dun.conf.blessLimit.maxQuality != null) ? dun.conf.blessLimit.maxQuality : 4;
      var maxG = (validDun && dun.conf && dun.conf.blessLimit && dun.conf.blessLimit.maxGradation != null) ? dun.conf.blessLimit.maxGradation : 4;
      var Ctor = isSwitch ? BU.ExpertFactionBlessRandomGenerator : BU.FactionBlessRandomGenerator;
      if (!Ctor) return null;
      return new Ctor((fa && fa.blesses) ? fa.blesses : [], hasFactor, true, maxQ, maxG);
    } catch (eBg) { return null; }
  }
  function syncDungeonBlessStateForSwitch(dun, oldAid, newAid, newFa) {
    if (!dun || !(S.members && S.members.length > 1)) return 0;
    try {
      S.dunBlessStates = S.dunBlessStates || {};
      var bj = BJ.Instance;
      var h = fesPath();
      var hd = h && h.dungeon;
      if (oldAid > 0 && oldAid !== newAid) {
        var oldUse = {};
        try { if (dun.actorInfo && dun.actorInfo.blessUseCount) oldUse = Object.assign({}, dun.actorInfo.blessUseCount); } catch (eU1) { }
        var oldW = {};
        try { if (dun.rewardInfo && dun.rewardInfo.lastBlessWeight) oldW = Object.assign({}, dun.rewardInfo.lastBlessWeight); } catch (eW1) { }
        var oldUp = {};
        try { if (dun.rewardInfo && dun.rewardInfo.blessUpgradeCount && typeof dun.rewardInfo.blessUpgradeCount === "object") oldUp = Object.assign({}, dun.rewardInfo.blessUpgradeCount); } catch (eUp1) { }
        S.dunBlessStates[oldAid] = {
          rewardedIteratedBlesses: (dun.rewardInfo && dun.rewardInfo.rewardedIteratedBlesses) ? dun.rewardInfo.rewardedIteratedBlesses.slice() : [],
          blessRefreshRecord: (dun.rewardInfo && dun.rewardInfo.blessRefreshRecord) ? dun.rewardInfo.blessRefreshRecord.slice() : [],
          lastBlessWeight: oldW,
          blessUpgradeCount: oldUp,
          blessUseCount: oldUse,
          usedBlesses: (bj && Array.isArray(bj.UsedBlesses)) ? bj.UsedBlesses.slice() : []
        };
      }
      if (newAid > 0 && newAid !== oldAid) {
        var st = S.dunBlessStates[newAid] || {
          rewardedIteratedBlesses: [],
          blessRefreshRecord: [],
          lastBlessWeight: {},
          blessUpgradeCount: {},
          blessUseCount: {},
          usedBlesses: []
        };
        if (dun.rewardInfo) {
          dun.rewardInfo.rewardedIteratedBlesses = st.rewardedIteratedBlesses.slice();
          dun.rewardInfo.blessRefreshRecord = st.blessRefreshRecord.slice();
          dun.rewardInfo.lastBlessWeight = Object.assign({}, st.lastBlessWeight || {});
          dun.rewardInfo.blessUpgradeCount = Object.assign({}, (st.blessUpgradeCount && typeof st.blessUpgradeCount === "object") ? st.blessUpgradeCount : {});
        }
        if (dun.actorInfo) dun.actorInfo.blessUseCount = Object.assign({}, st.blessUseCount || {});
        if (hd) {
          if (hd.rewardInfo) hd.rewardInfo.rewardedIteratedBlesses = st.rewardedIteratedBlesses.slice();
          if (hd.actorInfo) hd.actorInfo.blessUseCount = Object.assign({}, st.blessUseCount || {});
        }
        if (bj && Array.isArray(bj.UsedBlesses)) bj.UsedBlesses = st.usedBlesses.slice();
      }
      if (newAid > 0 && newFa) {
        var bsig = newAid + "|" + blessSigOf(newFa);
        dun.__lsBlessGenMap = dun.__lsBlessGenMap || {};
        var entry = dun.__lsBlessGenMap[newAid];
        if (!entry || entry.sig !== bsig) {
          var gNew = buildBlessGenFor(dun, newFa);
          if (gNew) {
            entry = { sig: bsig, gen: gNew };
            dun.__lsBlessGenMap[newAid] = entry;
          }
        }
        if (entry && entry.gen) {
          dun._blessRandomGenerator = entry.gen;
          dun.__lsBlessActorId = newAid;
          dun.__lsBlessGenSig = entry.sig;
        }
      }
      return 1;
    } catch (eDb) { log("dun bless switch EXC " + eDb); return 0; }
  }
  function syncServerResFesActor(m, resFa, why) {
    if (!m || !resFa || fesId(resFa) !== m.id) return 0;
    try {
      if (!m.fesActor) {
        m.fesActor = deepCopy(resFa) || resFa;
      } else if (resFa !== m.fesActor) {
        /* Note: ModelBreedDungeon.FesActor may be a DataSave ProxyDirtyChecker wrapping m.fesActor!
         * Snapshot blesses/activeBlesses/score BEFORE mutating m.fesActor, otherwise clearing
         * m.fesActor.blesses = [] clears resFa.blesses simultaneously when resFa proxies m.fesActor. */
        var P = null; try { P = req("Gen/pbdef"); } catch (eP) { }
        var hasResBlesses = Array.isArray(resFa.blesses) || (resFa.blesses && typeof resFa.blesses.length === "number");
        var snapBlesses = [];
        if (hasResBlesses) {
          for (var bi = 0; bi < resFa.blesses.length; bi++) {
            var cb = cloneBlessObj(resFa.blesses[bi], P);
            if (cb) snapBlesses.push(cb);
          }
        }
        var snapActive = null;
        try { if (resFa.activeBlesses) snapActive = Object.assign({}, resFa.activeBlesses); } catch (eAb0) { }
        var snapScore = (resFa.score != null) ? resFa.score : null;
        var snapSkills = [];
        try {
          if (Array.isArray(resFa.skills) || (resFa.skills && typeof resFa.skills.length === "number")) {
            for (var ski = 0; ski < resFa.skills.length; ski++) {
              var sk0 = resFa.skills[ski];
              if (sk0) snapSkills.push({ id: num(sk0.id), fromActorId: num(sk0.fromActorId || 0), level: num(sk0.level || 1) });
            }
          }
        } catch (eSk0) { snapSkills = []; }
        var adP = adoptServerPushes(m, resFa);
        if (adP && adP.pot > 0) {
          m.potNormDone = 0;
          try { potNormalize(m.fesActor, why || "res"); } catch (ePnR) { }
          try { rememberPotM(m, why || "res"); } catch (eRpR) { }
          m.trigBuilt = "";
        }
        if (snapSkills.length && m.fesActor.skills) {
          try {
            var skById = {};
            for (var si0 = 0; si0 < snapSkills.length; si0++) skById[snapSkills[si0].id] = snapSkills[si0];
            for (var si1 = 0; si1 < m.fesActor.skills.length; si1++) {
              var dstSk = m.fesActor.skills[si1];
              if (dstSk && skById[num(dstSk.id)]) dstSk.level = skById[num(dstSk.id)].level;
            }
            m.skills = cloneSkills(m.fesActor.skills);
          } catch (eSk1) { }
        }
        if (hasResBlesses && (snapBlesses.length > 0 || !m.fesActor.blesses || m.fesActor.blesses.length === 0 || why !== "proj-mirror")) {
          m.fesActor.blesses = snapBlesses;
        }
        if (snapActive) {
          try { m.fesActor.activeBlesses = snapActive; } catch (eAb) { }
        }
        if (snapScore != null) { try { m.fesActor.score = snapScore; } catch (eSc) { } }
      }
      setProjection(m.fesActor);
      try { syncMemberBlessTriggers(m, why || "res"); } catch (eSb) { }
      try { if (m.idx === S.active && m.actor) buildTriggers(m, why || "res", why || "res"); } catch (eBtR) { }
      try { if (m.idx === S.active && m.actor) ensureBurstTrigger(m, why || "res"); } catch (eEbR) { }
      try {
        var uim = BJ.Instance && BJ.Instance.UIMain;
        if (uim && uim.RefreshBlessStatusUI) uim.RefreshBlessStatusUI(true);
        refreshBlessHudList(uim, m);
      } catch (eRb) { }
      try { var dP = currentRunDungeon(); if (dP) persistActiveRun(dP, S.cfgIds || squadCfg()); } catch (ePs) { }
      return 1;
    } catch (eSr) { log("syncServerResFesActor EXC " + eSr); return 0; }
  }
  function installBreedBlessHook() {
    try {
      var BD = req("Server/Model/BreedDungeon");
      var MB = BD && (BD.ModelBreedDungeon || (BD.default && BD.default.ModelBreedDungeon));
      var bp = MB && MB.prototype;
      if (bp && !bp.__lsBlessHook) {
        var desc = Object.getOwnPropertyDescriptor(bp, "blessRandomGenerator");
        if (desc && typeof desc.get === "function") {
          var origGet = desc.get;
          Object.defineProperty(bp, "blessRandomGenerator", {
            configurable: true,
            enumerable: desc.enumerable,
            get: function () {
              try {
                if (S.members && S.members.length > 1 && this.FesActor) {
                  var aid = num(this.FesActor.id);
                  var sig = aid + "|" + blessSigOf(this.FesActor);
                  if (this.__lsBlessActorId !== aid || this.__lsBlessGenSig !== sig || !this._blessRandomGenerator) {
                    this.__lsBlessGenMap = this.__lsBlessGenMap || {};
                    var ent = this.__lsBlessGenMap[aid];
                    if (!ent || ent.sig !== sig) {
                      var g0 = buildBlessGenFor(this, this.FesActor);
                      if (g0) { ent = { sig: sig, gen: g0 }; this.__lsBlessGenMap[aid] = ent; }
                    }
                    if (ent && ent.gen) {
                      this._blessRandomGenerator = ent.gen;
                      this.__lsBlessActorId = aid;
                      this.__lsBlessGenSig = sig;
                    }
                  }
                }
              } catch (eBg) { }
              return origGet.call(this);
            }
          });
        }
        if (typeof bp.clear === "function") {
          var origClr = bp.clear;
          bp.clear = function () {
            try { this.__lsBlessGenMap = {}; this.__lsBlessActorId = 0; this.__lsBlessGenSig = ""; S.dunBlessStates = {}; } catch (eCl) { }
            return origClr.apply(this, arguments);
          };
        }
        bp.__lsBlessHook = 1;
        log("hook: ModelBreedDungeon bless isolation patched");
      }
    } catch (eBd) { }
    try {
      var BRU = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
      var BU2 = BRU && (BRU.BattleBreedRunUtil || (BRU.default && BRU.default.BattleBreedRunUtil) || BRU.default);
      if (BU2 && typeof BU2.RequestSelectBlessReward === "function" && !BU2.__lsBlessSelHook) {
        var origSel = BU2.RequestSelectBlessReward;
        BU2.RequestSelectBlessReward = async function () {
          var r = await origSel.apply(this, arguments);
          try {
            if (!r && S.members && S.members.length > 1) {
              var pickSlotR = (typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) ? S.rewardPickSlot : -1;
              var cm = (pickSlotR >= 0 && S.members[pickSlotR]) ? S.members[pickSlotR] : curMember();
              var hp2 = fesPath();
              if (cm && hp2 && hp2.fesActor && fesId(hp2.fesActor) === cm.id) {
                syncServerResFesActor(cm, hp2.fesActor, "select-bless");
              }
            }
          } catch (eSl) { }
          return r;
        };
        BU2.__lsBlessSelHook = 1;
        log("hook: RequestSelectBlessReward bless sync patched");
      }
    } catch (eBr) { }
    try {
      var RRM = req("GamePlay/Battle/BattleBreedRestRoom");
      var RR = RRM && (RRM.default || RRM.BattleBreedRestRoom || RRM);
      if (RR && RR.prototype && typeof RR.prototype.deviceUse_DataSync === "function" && !RR.prototype.__lsDeviceSyncHook) {
        var origDs = RR.prototype.deviceUse_DataSync;
        RR.prototype.deviceUse_DataSync = async function (e) {
          try {
            if (S.members && S.members.length > 1 && e && e.fesActor) {
              syncSharedFlasksFromDungeon({ FesActor: e.fesActor }, "open-device-pre");
            }
          } catch (eDs0) { }
          var r = await origDs.apply(this, arguments);
          try {
            if (S.members && S.members.length > 1 && e && e.fesActor) {
              var cm = curMember();
              if (cm && fesId(e.fesActor) === cm.id) syncServerResFesActor(cm, e.fesActor, "open-device");
              applySharedResAll("open-device");
              refreshResHud();
            }
          } catch (eDs) { }
          return r;
        };
        RR.prototype.__lsDeviceSyncHook = 1;
      }
      if (RR && RR.prototype && !RR.prototype.__lsSpShopExitHook) {
        if (typeof RR.prototype.SpShopRoomExitProc === "function") {
          var origSpExitProc = RR.prototype.SpShopRoomExitProc;
          RR.prototype.SpShopRoomExitProc = function () {
            S.spShopExitCutscene = 1;
            return origSpExitProc.apply(this, arguments);
          };
        }
        if (typeof RR.prototype.SpShopRoomExitEnd === "function") {
          var origSpExitEnd = RR.prototype.SpShopRoomExitEnd;
          RR.prototype.SpShopRoomExitEnd = async function () {
            try { return await origSpExitEnd.apply(this, arguments); }
            finally { S.spShopExitCutscene = 0; }
          };
        }
        if (typeof RR.prototype.OnBattleExit === "function") {
          var origRestExit = RR.prototype.OnBattleExit;
          RR.prototype.OnBattleExit = function () {
            try { if (!this || !this.m_spRoomExitSucc) S.spShopExitCutscene = 0; } catch (eSe) { S.spShopExitCutscene = 0; }
            return origRestExit.apply(this, arguments);
          };
        }
        RR.prototype.__lsSpShopExitHook = 1;
      }
    } catch (eRr) { }
    installBreedSquadHooks();
  }

  /* ===================== 0.11.5: Hibiki/vanilla tethered bullets + Joint Breed balance + Sequential 4-member Pot/Bless ===================== */
  function isModHeroId(id) { return (Number(id) || 0) >= 190000; }
  function breedRunInst() {
    try {
      var m = req("GamePlay/BattleBreedRun/BattleBreedRunBase") || req("GamePlay/BattleBreedRun/BattleBreedRun");
      var C = m && (m.default || m.BattleBreedRunBase || m.BattleBreedRun || m);
      if (C && C.SilentInstance) return C.SilentInstance;
      var m2 = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var C2 = m2 && (m2.default || m2.BattleBreedRun || m2);
      return (C2 && C2.SilentInstance) || null;
    } catch (e) { return null; }
  }
  function isJointBreedSquad() {
    try { return !isTryoutSquad() && !!rogueNow() && !!hasSquadIntentForRun(); } catch (e) { return false; }
  }
  var EVENT_ROOMS = { 16: 1, 22: 1 };
  var SHOP_ROOMS = { 12: 1, 13: 1, 17: 1 };
  var REST_ROOMS = { 2: 1, 8: 1 };
  var GAMBLE_ROOMS = { 15: 1, 18: 1 };
  var EVENT_OR_SHOP_ROOMS = { 12: 1, 13: 1, 16: 1, 17: 1, 22: 1 };
  var FIGHT_ROOMS = { 1: 1, 6: 1, 9: 1, 21: 1, 23: 1 };
  var BOSS_ROOMS = { 6: 1, 21: 1 };
  var BG_MAX_ATTR_TYPES = { 1: 1, 2: 1, 3: 1, 4: 1, 18: 1, 19: 1 };
  var BG_SKIP_ATTR_TYPES = { 5: 1, 92: 1, 97: 1, 98: 1, 99: 1, 113: 1, 114: 1, 121: 1 };
  var FLASK_ATTR_TYPES = { 92: 1, 99: 1 };
  function isEventRoom(rt) { return !!EVENT_ROOMS[num(rt)]; }
  function isShopRoom(rt) { return !!SHOP_ROOMS[num(rt)]; }
  function isRestRoom(rt) { return !!REST_ROOMS[num(rt)]; }
  function isGambleRoom(rt) { return !!GAMBLE_ROOMS[num(rt)]; }
  function isEventOrShopRoom(rt) { return !!EVENT_OR_SHOP_ROOMS[num(rt)]; }
  function isFightRoomType(rt) { return !!FIGHT_ROOMS[num(rt)]; }
  function isSyncableCharAttr(type) {
    var t = num(type);
    return t > 0 && !BG_SKIP_ATTR_TYPES[t];
  }
  function toFp(v) {
    try { var U = req("Core/Util"); if (U && U.U && typeof U.U.FloatToFp === "function") return U.U.FloatToFp(v); } catch (e0) { }
    try { if (CS && CS.FixedPoint && CS.FixedPoint.Fp && typeof CS.FixedPoint.Fp.FromFloat === "function") return CS.FixedPoint.Fp.FromFloat(v); } catch (e1) { }
    return v;
  }
  function sameCasterActor(c, a) {
    if (!c || !a) return false;
    if (c === a) return true;
    try { if (samePlayer(c, a)) return true; } catch (e0) { }
    try {
      var cu = num(c.UniqueId), au = num(a.UniqueId);
      if (cu >= 0 && au >= 0 && cu === au) return true;
    } catch (e1) { }
    return false;
  }
  var TETHERED_BULLET_TAGS = ["feibiao", "feibiaod", "hb_sA", "HB_skill_loop", "pt_follow", "pt_follow1", "followPtDoll", "rc_follow", "rc_bats", "CircleFollow", "MpFollow", "nt_follow", "nt_atkF1", "nt_atkF2", "nt_atkF3"];
  function isTetheredLoopingVanillaBullet(b, hid) {
    if (!b) return false;
    var act = "";
    try { act = String((b.ActionMgr && b.ActionMgr.CurrentActionName) || ""); } catch (eA) { act = ""; }
    if (act && /^(?:dead|destroy|end|finish)/i.test(act)) return false;
    try {
      var tm = b.TagMgr;
      if (tm && typeof tm.HasTag === "function") {
        for (var i = 0; i < TETHERED_BULLET_TAGS.length; i++) {
          if (tm.HasTag(TETHERED_BULLET_TAGS[i])) return true;
        }
      }
    } catch (eT) { }
    var ag = 0;
    try { ag = num(b.ActionGroupID); } catch (eAg) { ag = 0; }
    if ((ag === 10290101 || num(hid) === 102901) && act && /^(?:d?stops?\d*|.*_loop.*)$/i.test(act)) return true;
    if ((ag === 10040101 || ag === 10040102 || num(hid) === 100401) && act && /^(?:bats(?:_stay|_Air|_AirEX|_dash|_dashEX|EX)?|frog_attackHold|pumpfollow\d*)$/i.test(act)) return true;
    if ((ag === 10310101 || num(hid) === 103101) && act && /^(?:aF[123](?:EX|Atk(?:D)?(?:EX)?)?|F(?:EX|Atk(?:D)?(?:EX)?)?)$/i.test(act)) return true;
    if (act && /(?:follow|moonloop|pumpfollow|pump_loop|sowrd_loop|sword_loop|jn_attack3_loop|pt_SkillD_loop|CircleFollow|MpFollow)/i.test(act)) return true;
    return false;
  }
  function syncRachelCompanions(a, m, active, why) {
    if (!a) return 0;
    var hid = (m && m.id) ? num(m.id) : idOf(a);
    if (hid !== 100401) return 0;
    var changed = 0;
    try {
      var list = S.battle && S.battle.PlayerObjMgr && S.battle.PlayerObjMgr.ActorList;
      if (!list) return 0;
      var n = (list.Count != null) ? num(list.Count) : (list.length || 0);
      for (var i = 0; i < n; i++) {
        var x = null;
        try { x = (typeof list.get_Item === "function") ? list.get_Item(i) : list[i]; } catch (eG) { x = null; }
        if (!x || x === a || (byActor && byActor(x))) continue;
        try { if (x.IsDead === true) continue; } catch (eD) { }
        var isGi = false, isFrog = false;
        try {
          var tm = x.TagMgr;
          if (tm && typeof tm.HasTag === "function") {
            isGi = !!tm.HasTag("rc_gi");
            isFrog = !!tm.HasTag("rc_frog");
          }
        } catch (eT) { }
        if (!isGi && !isFrog) continue;
        /* Deployed frogs (rc_frog) stay active across normal tag-out; only hide on room/roster/dead/park. */
        if (isFrog && (active || (why !== "dead" && why !== "dead-end" && why !== "room" && why !== "roster" && why !== "park"))) continue;
        var own = false;
        try { own = !!(sameCasterActor(x.RootCaster, a) || sameCasterActor(x.Caster, a)); } catch (eO) { own = false; }
        if (!own) continue;
        try {
          if (typeof x.SetLogicActive === "function") x.SetLogicActive(!!active, !!active);
          if (typeof x.SetRenderActive === "function") x.SetRenderActive(!!active);
          if (active && x.ActorPosition && typeof x.ActorPosition.SetPosition === "function") {
            try {
              if (a.PositionFp) x.ActorPosition.SetPosition(a.PositionFp);
              else if (a.Position) x.ActorPosition.SetPosition(a.Position);
            } catch (ePos) { }
          }
          changed++;
        } catch (eAct) { }
      }
    } catch (eL) { }
    if (changed > 0) log("rachel companions " + (active ? "show" : "hide") + " slot=" + (m ? m.idx : -1) + " n=" + changed + " why=" + (why || "-"));
    return changed;
  }
  function syncCellsCompanions(a, m, active, why) {
    if (!a) return 0;
    var hid = (m && m.id) ? num(m.id) : idOf(a);
    if (hid !== 103801) return 0;
    /* Deployed ArrowTower/GinTrap/SkillA_blade/SkillA_falcon stay active across normal tag-out; only hide on room/roster/dead/park. */
    if (!active && why !== "dead" && why !== "dead-end" && why !== "room" && why !== "roster" && why !== "park") return 0;
    var changed = 0;
    try {
      var bt = S && S.battle;
      if (!bt) return 0;
      var seen = [];
      var collect = function (lst) {
        if (!lst) return;
        var n = (lst.Count != null) ? num(lst.Count) : (Array.isArray(lst) ? lst.length : 0);
        for (var i = 0; i < n; i++) {
          var x = null;
          try { x = (typeof lst.get_Item === "function") ? lst.get_Item(i) : lst[i]; } catch (eG) { x = null; }
          if (!x || x === a || (byActor && byActor(x))) continue;
          var dup = false;
          for (var j = 0; j < seen.length; j++) { if (seen[j] === x) { dup = true; break; } }
          if (!dup) seen.push(x);
        }
      };
      var bm = bt.BulletMgr;
      if (bm) {
        if (typeof bm.GetBulletsByBaseId === "function") {
          try { collect(bm.GetBulletsByBaseId(10380101)); } catch (eBb) { }
        }
        if (typeof bm.GetBulletsByCasterAndActionGroupAndTag === "function") {
          try { collect(bm.GetBulletsByCasterAndActionGroupAndTag(a, "cellsbullet", null)); } catch (eBg) { }
        }
      }
      var pm = bt.PlayerObjMgr;
      if (pm && pm.ActorList) collect(pm.ActorList);
      var wdEnum = null;
      try { wdEnum = CS.GamePlay && CS.GamePlay.ActorActivity && CS.GamePlay.ActorActivity.WaitDestroy; } catch (eWdC) { }
      for (var k = 0; k < seen.length; k++) {
        var o = seen[k];
        if (!o) continue;
        try { if (o.IsDead === true) continue; } catch (eDd) { }
        if (wdEnum !== null && wdEnum !== undefined) {
          try { if (o.ActiveState === wdEnum) continue; } catch (eWs) { }
        }
        var own = false;
        try { own = !!(sameCasterActor(o.RootCaster, a) || sameCasterActor(o.Caster, a)); } catch (eOwn) { own = false; }
        if (!own) continue;
        var nm = "";
        try { nm = o.ActionMgr ? String(o.ActionMgr.CurrentActionName || "") : ""; } catch (eNm) { nm = ""; }
        if (!/^(ArrowTower|GinTrap|SkillA_blade|SkillA_falcon)/.test(nm)) continue;
        try {
          if (typeof o.SetLogicActive === "function") o.SetLogicActive(!!active, !!active);
          if (typeof o.SetRenderActive === "function") o.SetRenderActive(!!active);
          changed++;
        } catch (eAct) { }
      }
    } catch (eCells) { }
    if (changed > 0) log("cells companions " + (active ? "show" : "hide") + " slot=" + (m ? m.idx : -1) + " n=" + changed + " why=" + (why || "-"));
    return changed;
  }
  function syncTaokakaClones(a, m, active, why) {
    if (!a) return 0;
    var hid = (m && m.id) ? num(m.id) : idOf(a);
    if (hid !== 100501) return 0;
    var changed = 0;
    var kill = (!active && (why === "dead" || why === "dead-end" || why === "room" || why === "roster"));
    try {
      var pm = S.battle && S.battle.PlayerObjMgr;
      if (!pm) return 0;
      var seen = [];
      var collect = function (lst) {
        if (!lst) return;
        var n = (lst.Count != null) ? num(lst.Count) : (lst.length || 0);
        for (var i = 0; i < n; i++) {
          var x = null;
          try { x = (typeof lst.get_Item === "function") ? lst.get_Item(i) : lst[i]; } catch (eG) { x = null; }
          if (!x || x === a || (byActor && byActor(x))) continue;
          var dup = false;
          for (var j = 0; j < seen.length; j++) { if (seen[j] === x) { dup = true; break; } }
          if (!dup) seen.push(x);
        }
      };
      if (pm.ActorList) collect(pm.ActorList);
      if (typeof pm.FindPlayersByRootCaster === "function") {
        try { collect(pm.FindPlayersByRootCaster(a)); } catch (eFp) { }
      }
      for (var k = 0; k < seen.length; k++) {
        var c = seen[k];
        try { if (c.IsDead === true) continue; } catch (eD) { }
        var isClone = false;
        try {
          var bm = c.BuffMgr;
          if (bm && ((typeof bm.BuffExist === "function" && bm.BuffExist("shadow_player_tk"))
            || (typeof bm.Find === "function" && bm.Find("shadow_player_tk")))) isClone = true;
        } catch (eBf) { }
        if (!isClone) continue;
        var own = false;
        try { own = !!(sameCasterActor(c.RootCaster, a) || sameCasterActor(c.Caster, a)); } catch (eO) { }
        if (!own) continue;
        try {
          if (kill) {
            try {
              if (c.BuffMgr && typeof c.BuffMgr.Remove === "function") c.BuffMgr.Remove("shadow_player_tk");
            } catch (eRm) { }
            if (typeof c.SetLogicActive === "function") c.SetLogicActive(false, false);
            if (typeof c.SetRenderActive === "function") c.SetRenderActive(false);
          } else {
            if (typeof c.SetLogicActive === "function") c.SetLogicActive(!!active, !!active);
            if (typeof c.SetRenderActive === "function") c.SetRenderActive(!!active);
            if (active && c.ActorPosition && typeof c.ActorPosition.SetPosition === "function") {
              try {
                if (a.PositionFp) c.ActorPosition.SetPosition(a.PositionFp);
                else if (a.Position) c.ActorPosition.SetPosition(a.Position);
              } catch (ePos) { }
            }
          }
          changed++;
        } catch (eAct) { }
      }
    } catch (eL) { }
    if (changed > 0) log("taokaka clones " + (kill ? "kill" : (active ? "show" : "hide")) + " slot=" + (m ? m.idx : -1) + " n=" + changed + " why=" + (why || "-"));
    return changed;
  }
  function cleanupTetheredBulletsOnDeactivate(a, m, why) {
    if (!a) return 0;
    var hid = (m && m.id) ? num(m.id) : idOf(a);
    if (isModHeroId(hid)) return 0;
    var killed = 0;
    try {
      var mgr = (S.battle && S.battle.BulletMgr) || a.BulletMgr;
      var list = mgr && mgr.BulletList;
      if (list) {
        var n = (list.Count != null) ? num(list.Count) : (list.length || 0);
        for (var i = n - 1; i >= 0; i--) {
          var b = null;
          try { b = (typeof list.get_Item === "function") ? list.get_Item(i) : list[i]; } catch (eG) { b = null; }
          if (!b) continue;
          try { if (b.LogicActiveState === false || b.IsDestroyed === true) continue; } catch (eS) { }
          var own = false;
          try {
            own = !!(sameCasterActor(b.Caster, a) || sameCasterActor(b.RootCaster, a));
          } catch (eC) { own = false; }
          if (!own || !isTetheredLoopingVanillaBullet(b, hid)) continue;
          /* Keep Rachel's deployed/chant bats (e.g. 山桃 bats_full -> 30+ rc_bats/bats_stay) alive across normal tag-out;
           * still clean them up on dead / dead-end / room / roster / park. */
          if (hid === 100401 && (why === "swap-out" || why === "deferred")) {
            var isRcBat = false;
            try {
              var btm = b.TagMgr;
              if (btm && typeof btm.HasTag === "function" && btm.HasTag("rc_bats")) isRcBat = true;
            } catch (eRbt) { }
            if (!isRcBat) {
              try {
                var bact = String((b.ActionMgr && b.ActionMgr.CurrentActionName) || "");
                if (bact && /^bats(?:_stay|_Air|_AirEX|_dash|_dashEX|EX)?$/i.test(bact)) isRcBat = true;
              } catch (eRba) { }
            }
            if (isRcBat) continue;
          }
          try {
            if (typeof b.DeactivateOnDeadEnd === "function") b.DeactivateOnDeadEnd();
            else {
              try { b.SetLogicActive(false, false); } catch (eL) { }
              try { b.SetRenderActive(false); } catch (eR) { }
            }
            killed++;
          } catch (eK) { }
        }
      }
    } catch (eL0) { }
    if (hid === 102901 && a.BuffMgr && typeof a.BuffMgr.Remove === "function") {
      var hbBuffs = ["1112_mpSpeed", "hb_ActionReplace", "hb_ActionReplace2"];
      for (var bi = 0; bi < hbBuffs.length; bi++) {
        try { a.BuffMgr.Remove(hbBuffs[bi]); } catch (eBr) { }
      }
    }
    if (killed > 0) log("deactivate cleanup-bullets slot=" + (m ? m.idx : -1) + " id=" + hid + " killed=" + killed + " why=" + (why || "-"));
    return killed;
  }

  function scaleMonsterHp4x(player, battle, opts) {
    try {
      if (!(isJointBreedSquad() || isChallengeSquad() || isBossRushSquad()) || !player || player.IsMonster !== true || player.__lsHpScaled4x) return false;
      S.scaledMonsters = S.scaledMonsters || {};
      var pKey = ""; try { pKey = ptr(player); } catch (ePk) { pKey = ""; }
      var mUid = 0; try { mUid = num(player.UniqueId); } catch (eUk) { mUid = 0; }
      if (pKey && pKey !== "?" && S.scaledMonsters[pKey]) return false;
      if (mUid > 0 && S.scaledMonsters["u:" + mUid]) return false;
      try { if (player.RootCaster && !player.RootCaster.IsMonster) return false; } catch (eRc) { }
      var ps = (battle && battle.PlayerSelf) || (S.battle && S.battle.PlayerSelf);
      try { if (ps && ps.Faction !== undefined && player.Faction === ps.Faction) return false; } catch (eFac) { }
      var attr = player.Attr;
      if (!attr || !attr.OriAttr || typeof attr.OriAttr.get_Item !== "function" || typeof attr.OriAttr.set_Item !== "function") return false;
      var curMax = fp(attr.OriAttr.get_Item(1));
      if (!(curMax > 10)) return false;
      var jm = effectiveJointMult();
      if (!(jm > 1)) return false;
      var preserve = !!(opts && opts.preserveRatio);
      var oldHp = 0, oldMaxHp = 0;
      if (preserve) {
        try { oldHp = fp(attr.HP); oldMaxHp = fp(attr.MaxHp); } catch (eOh) { oldHp = 0; oldMaxHp = 0; }
        if (oldMaxHp > 0 && oldHp <= 0) return false;
      }
      attr.OriAttr.set_Item(1, toFp(curMax * jm));
      var curAdd = 0, scaledAdd = 0;
      try {
        curAdd = fp(attr.OriAttr.get_Item(3));
        if (curAdd) {
          scaledAdd = curAdd * jm;
          attr.OriAttr.set_Item(3, toFp(scaledAdd));
        }
      } catch (eAdd) { }
      try { if (typeof attr.UpdateCachedAttr === "function") attr.UpdateCachedAttr(); } catch (eU) { }
      try { if (player.BuffMgr && typeof player.BuffMgr.RefreshBuffAttrForce === "function") player.BuffMgr.RefreshBuffAttrForce(); } catch (eB) { }
      if (preserve && oldMaxHp > 0 && oldHp > 0 && typeof attr.SetHP === "function") {
        var newMaxHp = 0;
        try { newMaxHp = fp(attr.MaxHp); } catch (eNm) { newMaxHp = 0; }
        if (newMaxHp > 0) {
          var ratio = Math.max(0, Math.min(1, oldHp / oldMaxHp));
          try { attr.SetHP(f2(Math.max(1, Math.min(newMaxHp, ratio * newMaxHp)))); } catch (eSh) { }
        }
      } else {
        try { if (typeof attr.SetHPToMax === "function") attr.SetHPToMax(); } catch (eH) { }
      }
      player.__lsHpScaled4x = 1;
      if (pKey && pKey !== "?") S.scaledMonsters[pKey] = 1;
      if (mUid > 0) S.scaledMonsters["u:" + mUid] = 1;
      log("monster hp scaled id=" + idOf(player) + " uid=" + mUid + " ptr=" + (pKey || "?") + " max=" + curMax.toFixed(0) + "->" + (curMax * jm).toFixed(0) + " mult=" + jm + (opts && opts.why ? (" why=" + opts.why) : ""));
      return true;
    } catch (e) { return false; }
  }
  function scaleExistingMonstersIfNeeded(battle) {
    try {
      if (!battle || !(isJointBreedSquad() || isChallengeSquad() || isBossRushSquad())) return 0;
      if (!(effectiveJointMult() > 1)) return 0;
      var mgr = battle.PlayerObjMgr;
      var list = mgr && mgr.ActorList;
      if (!list || !(num(list.Count) > 0)) return 0;
      var nScaled = 0;
      for (var i = 0; i < num(list.Count); i++) {
        var en = list.get_Item(i);
        if (!en || en.IsMonster !== true || en.__lsHpScaled4x) continue;
        if (scaleMonsterHp4x(en, battle, { preserveRatio: true, why: "rescue-scan" })) nScaled++;
      }
      return nScaled;
    } catch (eSc) { return 0; }
  }

  function syncMemberLiveHpRatioToFes(m) {
    if (!m || !m.fesActor) return;
    var FA = FAUtil();
    if (!FA) return;
    var ratio = 1;
    if (m.dead) ratio = 0;
    else if (m.idx === S.active && m.actor && m.actor.Attr) {
      try {
        var lHp = fp(m.actor.Attr.HP), lMax = fp(m.actor.Attr.MaxHp) || fp(m.actor.Attr.MaxHP);
        if (lMax > 0 && isFinite(lHp)) ratio = Math.max(0, Math.min(1, lHp / lMax));
      } catch (eL) { }
    } else if (m.st && m.st.seeded && m.st.maxHp > 0 && isFinite(m.st.hp)) ratio = Math.max(0, Math.min(1, m.st.hp / m.st.maxHp));
    else if (m.maxHp > 0 && isFinite(m.hp)) ratio = Math.max(0, Math.min(1, m.hp / m.maxHp));
    else if (m.actor && m.actor.Attr) {
      try {
        var bHp = fp(m.actor.Attr.HP), bMax = fp(m.actor.Attr.MaxHp) || fp(m.actor.Attr.MaxHP);
        if (bMax > 0 && isFinite(bHp)) ratio = Math.max(0, Math.min(1, bHp / bMax));
      } catch (eB) { }
    }
    try {
      if (typeof FA.SetFesActorAttrByType === "function") FA.SetFesActorAttrByType(m.fesActor, 5, ratio, true);
      else if (typeof FA.FillActiveAttrsWithReq === "function") FA.FillActiveAttrsWithReq(m.fesActor, { type: 5, value: ratio });
    } catch (e) { }
  }
  function setActorHpExact(a, targetHp) {
    if (!a || !a.Attr) return;
    var fpHp = toFp(targetHp);
    try { if (typeof a.Attr.SetHP === "function") { a.Attr.SetHP(fpHp); return; } } catch (e0) { }
    try { a.Attr.HP = fpHp; } catch (e1) { }
  }
  function refreshMemberLiveAttrsFromFes(m, why, opts) {
    if (!m || !m.fesActor) return false;
    var FA = FAUtil(), a = m.actor, fa = m.fesActor;
    var allowDeath = !!(opts && opts.allowDeath);
    var forceDead = !!(opts && opts.forceDead);
    var targetRatio = 1;
    try { targetRatio = (m.dead || forceDead) ? 0 : Math.max(0, Math.min(1, Number(FA && FA.GetFesActorAttrByType ? FA.GetFesActorAttrByType(fa, 5, true) : 1))); } catch (eR) { targetRatio = (m.dead || forceDead) ? 0 : 1; }
    if (allowDeath && targetRatio <= 0.0001) forceDead = true;
    if (a) {
      var liveMpBefore = -1;
      if (m.idx === S.active && a.Attr && typeof a.Attr.GetMP === "function") {
        try { liveMpBefore = fp(a.Attr.GetMP(MP_SLOT)); } catch (eM0) { liveMpBefore = -1; }
      }
      try { refreshGuarded(m, a, fa, why); } catch (eRg) { }
      try {
        if (m.idx === S.active && isFinite(liveMpBefore) && liveMpBefore >= 0) writeMp(m, liveMpBefore, "live-" + why);
        else mpApply(m, why);
      } catch (eMp) { }
    }
    var actorMax = 0, faMax = 0, curMax = 0, actorMpCap = 0, curMpCap = 0;
    try { actorMax = a && a.Attr ? (fp(a.Attr.MaxHp) || fp(a.Attr.MaxHP) || 0) : 0; } catch (eMx) { actorMax = 0; }
    try { if (FA && typeof FA.GetFesActorAttrRealValue === "function") faMax = Number(FA.GetFesActorAttrRealValue(fa, 1)) || 0; } catch (eF0) { faMax = 0; }
    var liveMpAfter = -1;
    try { if (a && a.Attr && typeof a.Attr.GetMP === "function") liveMpAfter = fp(a.Attr.GetMP(MP_SLOT)); } catch (eMa) { liveMpAfter = -1; }
    var curMax = faMax > 0 ? Math.max(actorMax, faMax) : (actorMax || num(m.maxHp) || 0);
    try { actorMpCap = a && a.Attr && a.Attr.GetMPMax ? Math.round(fp(a.Attr.GetMPMax(MP_SLOT))) : 0; } catch (eMc) { actorMpCap = 0; }
    curMpCap = actorMpCap > 0 ? actorMpCap : ((m.st && m.st.mpCap) || 0);
    var becameDead = false;
    var rawHp = curMax > 0 ? Math.round(targetRatio * curMax * 100) / 100 : (num(m.hp) || 0);
    if ((m.dead || forceDead || (allowDeath && rawHp <= 0)) && m.idx !== S.active) {
      becameDead = !m.dead;
      m.dead = true; m.alive = false;
      rawHp = 0;
      try { if (FA && typeof FA.SetFesActorAttrByType === "function") FA.SetFesActorAttrByType(fa, 5, 0, true); } catch (eD0) { }
    } else if (!m.dead && curMax > 0) {
      rawHp = Math.max(1, Math.min(curMax, rawHp));
    } else if (m.dead) {
      rawHp = 0;
    }
    var newHp = rawHp;
    if (a && (curMax > 0 || newHp === 0)) setActorHpExact(a, newHp);
    m.hp = newHp;
    if (curMax > 0) m.maxHp = curMax;
    if (m.record) { m.record.hp = newHp; m.record.alive = !m.dead; if (curMax > 0) m.record.maxHp = curMax; }
    if (curMax > 0) {
      var prevSt = m.st || {};
      var seqNow = refreshBump("sync-" + (why || "attr"));
      var nextMp = (isFinite(liveMpAfter) && liveMpAfter >= 0)
        ? (curMpCap > 0 ? Math.min(curMpCap, liveMpAfter) : liveMpAfter)
        : (isFinite(prevSt.mp) ? (curMpCap > 0 ? Math.min(curMpCap, prevSt.mp) : prevSt.mp) : curMpCap);
      var nextMp1 = (isFinite(prevSt.mp1) && curMpCap > 0 && prevSt.mp1 < nextMp && String(why || "").indexOf("shop-dev") >= 0)
        ? nextMp
        : (isFinite(prevSt.mp1) ? (curMpCap > 0 ? Math.min(curMpCap, prevSt.mp1) : prevSt.mp1) : nextMp);
      m.st = {
        hp: newHp,
        maxHp: curMax,
        mp: nextMp,
        mp1: nextMp1,
        mpCap: curMpCap,
        mp11: isFinite(prevSt.mp11) ? prevSt.mp11 : 0,
        sp: isFinite(prevSt.sp) ? prevSt.sp : 0,
        seeded: 1,
        seq: seqNow,
        at: nowMs()
      };
      stBaseSync(m, curMax, curMpCap, "sync-" + (why || "attr"));
    }
    if (becameDead) {
      try { if (typeof S.alive === "number" && S.alive > 0) S.alive = countAliveHeroes(); } catch (eAl) { }
      try { deactivate(m, why || "bg-hp-zero"); } catch (eDa) { }
      log("bg member died from event/shop hp loss slot=" + m.idx + " id=" + m.id + " why=" + (why || "-"));
    }
    return true;
  }
  function makeStAttr(P, type, value) {
    try { if (P && P.STAttr && typeof P.STAttr.create === "function") return P.STAttr.create({ type: type, value: value }); } catch (e0) { }
    try { if (P && typeof P.STAttr === "function") return new P.STAttr({ type: type, value: value }); } catch (e1) { }
    return { type: type, value: value };
  }
  function syncSharedFlasksFromDungeon(dun, why) {
    try {
      var curM = curMember();
      var srcFa = (dun && dun.FesActor) ? dun.FesActor
        : ((dun && dun.actorInfo && dun.actorInfo.fesActor) ? dun.actorInfo.fesActor : (curM && curM.fesActor));
      if (!srcFa || !curM || !curM.fesActor) return 0;
      var FA = FAUtil();
      if (!FA || !FA.GetFesActorAttrByType || !FA.SetFesActorAttrByType) return 0;
      if (!S.sharedRes && curM.actor) {
        try { initSharedRes(curM.actor, false); } catch (eIn) { }
      }
      var changed = 0;
      var sr = S.sharedRes;
      if (sr) {
        if (applyDunResDelta(sr, srcFa, FA)) changed = 1;
        try {
          syncSharedResToMembersFes(sr);
          if (srcFa !== curM.fesActor) {
            var srcSnap = dunResSnapFor(srcFa);
            if (sr.baseFlaskMax >= 0 && (sr.baseFlaskMax > 0 || (srcSnap && srcSnap.n92 != null))) {
              var curSrc92 = Number(FA.GetFesActorAttrByType(srcFa, 92, false));
              if (isFinite(curSrc92) && curSrc92 !== sr.baseFlaskMax) FA.SetFesActorAttrByType(srcFa, 92, sr.baseFlaskMax, false);
              if (srcSnap) srcSnap.n92 = sr.baseFlaskMax;
            }
            if (sr.baseRebornMax > 0 || (srcSnap && srcSnap.n113 != null)) {
              var curSrc113 = Number(FA.GetFesActorAttrByType(srcFa, 113, false));
              if (isFinite(curSrc113) && curSrc113 !== sr.baseRebornMax) FA.SetFesActorAttrByType(srcFa, 113, sr.baseRebornMax, false);
              if (srcSnap) srcSnap.n113 = sr.baseRebornMax;
            }
            if (srcSnap) {
              srcSnap.n99 = sr.extraFlask;
              srcSnap.n121 = sr.extraReborn;
              srcSnap.n114 = sr.rebornUsed;
            }
          }
        } catch (eMf) { }
      }
      if (srcFa !== curM.fesActor && fesId(srcFa) === curM.id) {
        var syncPairs = [[92, false, sr ? sr.baseFlaskMax : null], [97, true, sr ? sr.flaskUsed : null], [99, true, sr ? sr.extraFlask : null], [113, false, sr ? sr.baseRebornMax : null], [114, true, sr ? sr.rebornUsed : null], [121, true, sr ? sr.extraReborn : null]];
        for (var pi = 0; pi < syncPairs.length; pi++) {
          var ft = syncPairs[pi][0], isAct = syncPairs[pi][1], srVal = syncPairs[pi][2];
          try {
            var sv = FA.GetFesActorAttrByType(srcFa, ft, isAct);
            if (sv != null && isFinite(Number(sv))) {
              var curSnap = dunResSnapFor(srcFa);
              if (sr && srVal != null && isFinite(srVal) && (srVal > 0 || ft !== 92 || (curSnap && curSnap.n92 != null))) sv = srVal;
              var cv = FA.GetFesActorAttrByType(curM.fesActor, ft, isAct);
              if (Number(sv) !== Number(cv)) { FA.SetFesActorAttrByType(curM.fesActor, ft, Number(sv), isAct); changed = 1; }
            }
          } catch (eFt) { }
        }
      } else {
        changed = 1;
      }
      if (curM.actor) {
        try { refreshGuarded(curM, curM.actor, curM.fesActor, "flask-" + (why || "")); } catch (eRf) { }
        try { applySharedResAll("flask-" + (why || "")); } catch (eAp) { }
        try { refreshResHud(); } catch (eHd) { }
      }
      return changed;
    } catch (e) { return 0; }
  }
  function applyBgStaticAttrsAndSync(staticList, why, opts) {
    if (!staticList || !staticList.length || !S.members || S.members.length <= 1) return 0;
    var FA = FAUtil();
    if (!FA || typeof FA.SetFesActorAttrByType !== "function") return 0;
    var count = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || m.idx === S.active || !m.fesActor) continue;
      syncMemberLiveHpRatioToFes(m);
      var appliedAny = false;
      for (var k = 0; k < staticList.length; k++) {
        var st = staticList[k];
        if (!st || !isSyncableCharAttr(st.type)) continue;
        try { FA.SetFesActorAttrByType(m.fesActor, num(st.type), Number(st.value) || 0, !!st.isActive); appliedAny = true; } catch (eSet) { }
      }
      if (appliedAny && refreshMemberLiveAttrsFromFes(m, why, opts)) count++;
    }
    if (count > 0) {
      try { var bbr = breedRunInst(); if (bbr && bbr.dungeon) persistActiveRun(bbr.dungeon, S.members.map(function (x) { return x.id; })); } catch (ePr) { }
    }
    return count;
  }
  function applyBgAttrBonusAndSync(attrsList, why, opts) {
    if (!attrsList || !attrsList.length || !S.members || S.members.length <= 1) return 0;
    var FA = FAUtil();
    if (!FA || typeof FA.AddAttr !== "function") return 0;
    var P = null; try { P = req("Gen/pbdef"); } catch (eP) { P = null; }
    var count = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || m.idx === S.active || !m.fesActor) continue;
      syncMemberLiveHpRatioToFes(m);
      var appliedAny = false;
      for (var k = 0; k < attrsList.length; k++) {
        var at = attrsList[k];
        if (!at || !isSyncableCharAttr(at.type)) continue;
        try { FA.AddAttr(m.fesActor, makeStAttr(P, num(at.type), Number(at.value) || 0)); appliedAny = true; } catch (eAdd) { }
      }
      if (appliedAny && refreshMemberLiveAttrsFromFes(m, why, opts)) count++;
    }
    if (count > 0) {
      try { var bbr = breedRunInst(); if (bbr && bbr.dungeon) persistActiveRun(bbr.dungeon, S.members.map(function (x) { return x.id; })); } catch (ePr) { }
    }
    return count;
  }
  function syncFgAttrsFromServerAndLive(dun, attrsList, why, opts) {
    var curM = curMember();
    if (!curM || !curM.fesActor) return 0;
    var FA = FAUtil();
    var P = null; try { P = req("Gen/pbdef"); } catch (eP) { P = null; }
    var srcFa = (dun && dun.FesActor && fesId(dun.FesActor) === curM.id) ? dun.FesActor : null;
    if (srcFa && srcFa !== curM.fesActor && FA && FA.GetFesActorAttrByType && FA.SetFesActorAttrByType) {
      /* Copy authoritative server attr totals into curM.fesActor (guards against detached Proxy vs curM.fesActor). */
      for (var k = 0; k < (attrsList ? attrsList.length : 0); k++) {
        var at = attrsList[k];
        var atT = at ? num(at.type) : 0;
        if (!at || (!isSyncableCharAttr(atT) && !FLASK_ATTR_TYPES[atT])) continue;
        try {
          var isAct = atT === 99;
          var sv = Number(FA.GetFesActorAttrByType(srcFa, atT, isAct));
          if (isFinite(sv)) FA.SetFesActorAttrByType(curM.fesActor, atT, sv, isAct);
        } catch (eCp) { }
      }
      try {
        var sHpR = Number(FA.GetFesActorAttrByType(srcFa, 5, true));
        if (isFinite(sHpR)) FA.SetFesActorAttrByType(curM.fesActor, 5, sHpR, true);
      } catch (eHpR) { }
    } else if (!srcFa && attrsList && attrsList.length && FA && typeof FA.AddAttr === "function") {
      for (var k2 = 0; k2 < attrsList.length; k2++) {
        var at2 = attrsList[k2];
        var at2T = at2 ? num(at2.type) : 0;
        if (!at2 || (!isSyncableCharAttr(at2T) && !FLASK_ATTR_TYPES[at2T])) continue;
        try { FA.AddAttr(curM.fesActor, makeStAttr(P, at2T, Number(at2.value) || 0)); } catch (eAdd0) { }
      }
    }
    var hasFlaskOrRebornDelta = false;
    for (var kf = 0; kf < (attrsList ? attrsList.length : 0); kf++) {
      var atk = attrsList[kf] ? num(attrsList[kf].type) : 0;
      if (FLASK_ATTR_TYPES[atk] || atk === 114) hasFlaskOrRebornDelta = true;
      if (S.sharedRes && (atk === 113 || atk === 121)) {
        var rdv = Math.round(Number(attrsList[kf].value) || 0);
        if (rdv > 0) {
          if (atk === 113) S.sharedRes.baseRebornMax = Math.min(1000, Math.max(0, S.sharedRes.baseRebornMax) + rdv);
          else S.sharedRes.extraReborn = Math.min(1000, Math.max(0, S.sharedRes.extraReborn) + rdv);
        }
      }
    }
    if (hasFlaskOrRebornDelta) {
      try { syncSharedFlasksFromDungeon(dun, why); } catch (eFl0) { }
    }
    refreshMemberLiveAttrsFromFes(curM, why, opts);
    if (!hasFlaskOrRebornDelta) {
      try { syncSharedFlasksFromDungeon(dun, why); } catch (eFl) { }
    }
    try { setProjection(curM.fesActor); } catch (ePr) { }
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain;
      if (uim && uim.ShowPlayerStatus && curM.actor) uim.ShowPlayerStatus(curM.actor);
    } catch (eUim) { }
    return 1;
  }
  function applyBgHpRecoveryAndSync(heals, why, opts) {
    if (!heals || !heals.length || !S.members || S.members.length <= 1) return 0;
    var FA = FAUtil();
    if (!FA || typeof FA.RecoverySpecifyAttr !== "function") return 0;
    var allowDeath = !!(opts && opts.allowDeath);
    var reviveDead = !!(opts && opts.reviveDead);
    var hasPosHeal = false;
    for (var hi = 0; hi < heals.length; hi++) {
      if ((Number(heals[hi].val) || 0) > 0) { hasPosHeal = true; break; }
    }
    var count = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || m.idx === S.active || !m.fesActor) continue;
      if (m.dead) {
        if (!reviveDead || !hasPosHeal) continue;
        try {
          if (!reviveAtOneHp(m)) continue;
          log("rest heal revived slot=" + m.idx + " id=" + m.id + " why=" + (why || "-"));
        } catch (eRvR) { continue; }
      }
      syncMemberLiveHpRatioToFes(m);
      var preRatio = 1;
      try { if (FA.GetFesActorAttrByType) preRatio = Math.max(0, Math.min(1, Number(FA.GetFesActorAttrByType(m.fesActor, 5, true)))); } catch (ePr0) { preRatio = 1; }
      var rawRatio = preRatio;
      for (var k = 0; k < heals.length; k++) {
        var h = heals[k];
        var hv = Number(h.val) || 0;
        if (h.isRatio) {
          rawRatio = rawRatio * (1 + hv);
        } else {
          var rMax = 0, bMax = 0;
          try { if (FA.GetFesActorAttrRealValue) rMax = Number(FA.GetFesActorAttrRealValue(m.fesActor, 1)) || 0; } catch (eRm) { }
          try { if (FA.GetFesActorAttrByType) bMax = Number(FA.GetFesActorAttrByType(m.fesActor, 1)) || 0; } catch (eBm) { }
          rawRatio += (rMax > 0 && bMax > 0) ? ((bMax * hv) / rMax) : hv;
        }
        try { FA.RecoverySpecifyAttr(m.fesActor, 5, hv, !!h.isRatio); } catch (eRc) { }
      }
      var diedByLoss = allowDeath && rawRatio <= 0.0001;
      if (refreshMemberLiveAttrsFromFes(m, why, { allowDeath: allowDeath, forceDead: diedByLoss })) count++;
    }
    if (count > 0) {
      try { var bbr = breedRunInst(); if (bbr && bbr.dungeon) persistActiveRun(bbr.dungeon, S.members.map(function (x) { return x.id; })); } catch (ePr) { }
    }
    return count;
  }

  function currentServerBreedDungeon() {
    try {
      var BD = req("Server/Model/BreedDungeon");
      var d = BD && BD.ModelBreedDungeon && BD.ModelBreedDungeon.Instance;
      return (d && d.initialized) ? d : null;
    } catch (e) { return null; }
  }
  function heroDisplayNameOf(id) {
    try {
      var U = req("Core/Util");
      var UU = U && U.U;
      if (UU && typeof UU.GetLocale === "function") {
        var nm = UU.GetLocale("BaseActor_chs_" + id);
        if (nm && String(nm).indexOf("BaseActor_chs_") < 0) return String(nm);
      }
      var X = req("Gen/Xlsx");
      var conf = X && X.Xlsx && X.Xlsx.BaseActorConf ? X.Xlsx.BaseActorConf.Get(id) : null;
      if (conf && conf.name && UU && typeof UU.GetLocale === "function") {
        var ln = UU.GetLocale(conf.name);
        if (ln && String(ln) !== String(conf.name)) return String(ln);
      }
    } catch (e0) { }
    return heroNameOf(id) || String(id);
  }
  function detectLang() {
    try {
      var U = req("Core/Util");
      var UU = U && U.U;
      var fn = (UU && typeof UU.GetLocale === "function") ? function (k) { return UU.GetLocale(k); } : null;
      if (!fn) {
        var LM = CS && CS.Localization && CS.Localization.LocalizationManager && CS.Localization.LocalizationManager.Instance;
        if (LM && typeof LM.GetString === "function") fn = function (k) { return LM.GetString(k); };
      }
      var s0 = fn ? String(fn("BaseActor_chs_100101") || "") : "";
      if (s0.indexOf("\u7d0d") >= 0) return "cht";
      if (/[\u4e00-\u9fff]/.test(s0)) return "chs";
      if (/[\u3040-\u30ff]/.test(s0)) return "jpn";
      if (/[\uac00-\ud7af]/.test(s0)) return "kor";
      if (s0) return "enu";
    } catch (e) { }
    return "enu";
  }
  function pickTitleLabel(slot, stepIdx, total, rewardType) {
    var m = S.members && S.members[slot];
    var disp = m ? heroDisplayNameOf(m.id) : "";
    var rawName = m && m.name ? String(m.name) : "";
    var name = (disp && !/^\d{4,}$/.test(disp)) ? disp : ((rawName && !/^\d{4,}$/.test(rawName)) ? rawName : ("#" + (slot + 1)));
    var rt = num(rewardType);
    var lg = detectLang();
    var step = (stepIdx + 1) + "/" + total;
    if (lg === "chs") {
      var kindC = (rt === 3) ? "\u6f5c\u80fd" : ((rt === 6) ? "\u7b56\u7565\u5347\u7ea7" : ((rt === 7) ? "\u4f20\u627f\u6280\u5347\u7ea7" : "\u7b56\u7565"));
      return "\u6b63\u5728\u4e3a\u3010" + name + "\u3011\u9009\u62e9" + kindC + " (" + step + ")";
    }
    if (lg === "cht") {
      var kindT = (rt === 3) ? "\u6f5b\u80fd" : ((rt === 6) ? "\u7b56\u7565\u5347\u7d1a" : ((rt === 7) ? "\u50b3\u627f\u6280\u5347\u7d1a" : "\u7b56\u7565"));
      return "\u6b63\u5728\u70ba\u3010" + name + "\u3011\u9078\u64c7" + kindT + " (" + step + ")";
    }
    if (lg === "jpn") {
      var kindJ = (rt === 3) ? "\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb" : ((rt === 6) ? "\u6226\u8853\u5f37\u5316" : ((rt === 7) ? "\u7d99\u627f\u30b9\u30ad\u30eb\u5f37\u5316" : "\u6226\u8853"));
      return name + " \u306e" + kindJ + "\u3092\u9078\u629e\u4e2d (" + step + ")";
    }
    if (lg === "kor") {
      var kindK = (rt === 3) ? "\uc7a0\uc7ac\ub825" : ((rt === 6) ? "\uc804\uc220 \uac15\ud654" : ((rt === 7) ? "\uacc4\uc2b9 \uc2a4\ud0ac \uac15\ud654" : "\uc804\uc220"));
      return name + " " + kindK + " \uc120\ud0dd \uc911 (" + step + ")";
    }
    var kindE = (rt === 3) ? "Potential" : ((rt === 6) ? "Tactic Upgrade" : ((rt === 7) ? "Legacy Skill Upgrade" : "Tactic"));
    return "Selecting " + kindE + " for [" + name + "] (" + step + ")";
  }
  function puertsTypeof(csType) {
    if (!csType) return null;
    try {
      var pu = (typeof puerts !== "undefined" && puerts && puerts.$typeof) ? puerts : req("puerts");
      if (pu && typeof pu.$typeof === "function") return pu.$typeof(csType);
    } catch (ePu) { }
    return csType;
  }
  function findWindowTmpFont(hostObj) {
    try {
      if (typeof CS === "undefined" || !CS.TMPro) return null;
      var types = [];
      if (CS.TMPro.TextMeshProUGUI) types.push(puertsTypeof(CS.TMPro.TextMeshProUGUI));
      if (CS.TMPro.TMP_Text && CS.TMPro.TMP_Text !== CS.TMPro.TextMeshProUGUI) types.push(puertsTypeof(CS.TMPro.TMP_Text));
      if (hostObj && typeof hostObj.GetComponentsInChildren === "function") {
        for (var ti = 0; ti < types.length; ti++) {
          if (!types[ti]) continue;
          var arr = null;
          try { arr = hostObj.GetComponentsInChildren(types[ti], true); } catch (eG) { arr = null; }
          if (arr && arr.Length > 0) {
            for (var i = 0; i < arr.Length; i++) {
              var t = arr.get_Item ? arr.get_Item(i) : arr[i];
              if (t && t.font) return t;
            }
          }
        }
      }
      var UE = CS.UnityEngine;
      if (UE && UE.Object && typeof UE.Object.FindObjectsOfType === "function") {
        for (var ti2 = 0; ti2 < types.length; ti2++) {
          if (!types[ti2]) continue;
          var allT = null;
          try { allT = UE.Object.FindObjectsOfType(types[ti2]); } catch (eF) { allT = null; }
          if (allT && allT.Length > 0) {
            for (var j = 0; j < allT.Length; j++) {
              var t2 = allT.get_Item ? allT.get_Item(j) : allT[j];
              if (t2 && t2.font) return t2;
            }
          }
        }
      }
    } catch (e) { }
    return null;
  }
  function updateSeqPickBanner(win, labelText) {
    try {
      var hostObj = win && (win.CsObj || win.gameObject || win);
      var rootTr = hostObj && (hostObj.transform || hostObj);
      if (!rootTr || typeof CS === "undefined" || !CS.UnityEngine) return false;
      var UE = CS.UnityEngine;
      var existing = typeof rootTr.Find === "function" ? rootTr.Find("__LsSeqPickBanner") : null;
      var go = existing ? existing.gameObject : null;
      if (!labelText) {
        if (go) go.SetActive(false);
        return true;
      }
      var tmpRaw = (CS.TMPro && (CS.TMPro.TextMeshProUGUI || CS.TMPro.TMP_Text)) || null;
      var tmpTy = puertsTypeof(tmpRaw);
      if (!go) {
        go = new UE.GameObject("__LsSeqPickBanner");
        go.transform.SetParent(rootTr, false);
        var rt = go.AddComponent(puertsTypeof(UE.RectTransform));
        rt.anchorMin = new UE.Vector2(0.5, 1);
        rt.anchorMax = new UE.Vector2(0.5, 1);
        rt.pivot = new UE.Vector2(0.5, 1);
        rt.sizeDelta = new UE.Vector2(620, 50);
        rt.anchoredPosition = new UE.Vector2(0, -32);
        rt.localScale = new UE.Vector3(1, 1, 1);
        if (UE.CanvasGroup) {
          var cg = go.AddComponent(puertsTypeof(UE.CanvasGroup));
          cg.blocksRaycasts = false;
          cg.interactable = false;
        }
        if (UE.UI && UE.UI.RawImage) {
          var bg = go.AddComponent(puertsTypeof(UE.UI.RawImage));
          bg.color = new UE.Color(0.05, 0.06, 0.12, 0.92);
          bg.raycastTarget = false;
        }
        var txtGo = new UE.GameObject("Text");
        txtGo.transform.SetParent(go.transform, false);
        var txtRt = txtGo.AddComponent(puertsTypeof(UE.RectTransform));
        txtRt.anchorMin = new UE.Vector2(0, 0);
        txtRt.anchorMax = new UE.Vector2(1, 1);
        txtRt.offsetMin = new UE.Vector2(16, 2);
        txtRt.offsetMax = new UE.Vector2(-16, -2);
        txtRt.localScale = new UE.Vector3(1, 1, 1);
        if (tmpTy) {
          var tx = txtGo.AddComponent(tmpTy);
          var refTx = findWindowTmpFont(hostObj);
          if (refTx && refTx.font) {
            tx.font = refTx.font;
            try { if (refTx.fontSharedMaterial) tx.fontSharedMaterial = refTx.fontSharedMaterial; } catch (eM) { }
          } else {
            try { if (CS.TMPro.TMP_Settings && CS.TMPro.TMP_Settings.defaultFontAsset) tx.font = CS.TMPro.TMP_Settings.defaultFontAsset; } catch (eDf) { }
          }
          tx.fontSize = 26;
          tx.color = new UE.Color(1.0, 0.90, 0.56, 1.0);
          tx.raycastTarget = false;
          try { tx.enableWordWrapping = false; } catch (eWw) { }
          try { tx.alignment = CS.TMPro.TextAlignmentOptions.Center; } catch (eAl) { tx.alignment = 514; }
        }
      }
      var child = go.transform.Find("Text");
      var tmp = (child && tmpTy) ? child.GetComponent(tmpTy) : null;
      if (tmp) {
        if (!tmp.font) {
          var refTx2 = findWindowTmpFont(hostObj);
          if (refTx2 && refTx2.font) {
            tmp.font = refTx2.font;
            try { if (refTx2.fontSharedMaterial) tmp.fontSharedMaterial = refTx2.fontSharedMaterial; } catch (eM2) { }
          }
        }
        tmp.text = String(labelText);
      }
      go.SetActive(true);
      try { go.transform.SetAsLastSibling(); } catch (eS) { }
      log("seq banner show label=" + labelText + " hasTmp=" + (tmp ? 1 : 0));
      return true;
    } catch (e) { log("seq banner EXC " + e); return false; }
  }
  function cloneRewardCounts(rc) {
    var out = {};
    if (!rc) return out;
    try {
      var ks = Object.keys(rc);
      for (var i = 0; i < ks.length; i++) out[ks[i]] = num(rc[ks[i]]);
    } catch (e) { }
    return out;
  }
  function restoreRewardCounts(dun, saved) {
    if (!dun || !dun.rewardInfo || !dun.rewardInfo.rewardCount || !saved) return;
    try {
      var ks = Object.keys(saved);
      for (var i = 0; i < ks.length; i++) dun.rewardInfo.rewardCount[ks[i]] = num(saved[ks[i]]);
    } catch (e) { }
  }
  function syncSeqPickedMember(m, resFa, rewardType) {
    if (!m || !m.fesActor || !resFa) return false;
    if (fesId(resFa) !== m.id) return false;
    if (rewardType === 3) {
      try {
        var hasResPots = Array.isArray(resFa.potentials) || (resFa.potentials && typeof resFa.potentials.length === "number");
        if (hasResPots) {
          var P = null; try { P = req("Gen/pbdef"); } catch (eP) { }
          var snapPots = [];
          for (var pi = 0; pi < resFa.potentials.length; pi++) {
            var sp = resFa.potentials[pi]; if (!sp) continue;
            if (P && P.STPotential && P.STPotential.create) {
              try {
                snapPots.push(P.STPotential.create({
                  id: num(sp.id), level: num(sp.level || 1),
                  strengthenLevel: num(sp.strengthenLevel || 0), active: !!sp.active
                }));
                continue;
              } catch (eCr) { }
            }
            snapPots.push(sp);
          }
          m.fesActor.potentials = snapPots;
          m.potNormDone = 0;
          m.trigBuilt = "";
          potNormalize(m.fesActor, "seq-pot");
          rememberPotM(m, "seq-pot");
          if (m.idx === S.active && m.actor) {
            try { setProjection(m.fesActor); } catch (ePj) { }
            try { buildTriggers(m, "seq-pot", "seq-pot"); } catch (eBt) { }
            try { ensureBurstTrigger(m, "seq-pot"); } catch (eEbP) { }
            try { spPaint(m, "seq-pot"); } catch (eSp) { }
          }
        }
      } catch (ePot) { log("seq pot sync EXC " + ePot); }
      return true;
    }
    if (rewardType === 7) {
      try {
        var hasResSk = Array.isArray(resFa.skills) || (resFa.skills && typeof resFa.skills.length === "number");
        if (hasResSk) {
          var snapSk = [];
          for (var si = 0; si < resFa.skills.length; si++) {
            var ss = resFa.skills[si]; if (!ss) continue;
            snapSk.push({ id: num(ss.id), fromActorId: num(ss.fromActorId || 0), level: num(ss.level || 1) });
          }
          if (snapSk.length) {
            if (!m.fesActor.skills) m.fesActor.skills = snapSk;
            else {
              var lvMap = {};
              for (var s2 = 0; s2 < snapSk.length; s2++) lvMap[snapSk[s2].id] = snapSk[s2].level;
              for (var s3 = 0; s3 < m.fesActor.skills.length; s3++) {
                var dst = m.fesActor.skills[s3];
                if (dst && lvMap[num(dst.id)] != null) dst.level = lvMap[num(dst.id)];
              }
            }
            m.skills = cloneSkills(m.fesActor.skills);
          }
          if (m.idx === S.active) {
            try { setProjection(m.fesActor); } catch (ePj2) { }
            try { if (BJ.Instance && BJ.Instance.RefreshTeacherSkills) BJ.Instance.RefreshTeacherSkills(true); } catch (eRt) { }
            try { if (BJ.Instance && BJ.Instance.RefreshSummonSkills) BJ.Instance.RefreshSummonSkills(true); } catch (eRs) { }
          }
        }
      } catch (eInh) { log("seq inh sync EXC " + eInh); }
      return true;
    }
    syncServerResFesActor(m, resFa, "seq-bless");
    return true;
  }
  function grantSeqSkipFallback(dun, rewardType) {
    try {
      var M = req("Misc"), W = req("Core/WindowUtil"), U = req("Core/Util");
      var Misc = M && M.Misc;
      var skipArr = (rewardType === 3)
        ? (Misc && Misc.breedDungeonMisc && Misc.breedDungeonMisc.potentialNotSelectReward)
        : (Misc && Misc.breedDungeonMisc && Misc.breedDungeonMisc.blessNotSelectReward);
      var skipFunc = (rewardType === 3) ? 10 : 9;
      var c = 0, r = 0;
      if (skipArr && typeof skipArr.find === "function") {
        var row = skipArr.find(function (x) { return x && num(x.type) === 5; });
        if (row) c = num(row.count);
      }
      if (typeof dun.dungeonFunctions === "function") {
        var fns = dun.dungeonFunctions(skipFunc) || [];
        for (var i = 0; i < fns.length; i++) {
          var resList = fns[i] && fns[i].skipRewardAdd && fns[i].skipRewardAdd.resources;
          if (!resList) continue;
          for (var j = 0; j < resList.length; j++) {
            var it = resList[j];
            if (num(it.type) === 5) c += num(it.value);
            else if (num(it.type) === 14) r += num(it.value);
          }
        }
      }
      if (c > 0 && typeof dun.addResource === "function") dun.addResource(5, c, false);
      if (r > 0 && typeof dun.addRefreshCount === "function") dun.addRefreshCount(r);
      var key = (rewardType === 3) ? "TipPotentialFull" : "TipBlessFull";
      if (W && W.default && U && U.U) W.default.QueueMessages(U.U.GetLocale(key, c));
    } catch (e) { }
  }
  function resolveSeqPickSeries(room, bbr, ss, dun) {
    var ser = num(room && room.series);
    if (!ser && ss && ss.fromDeviceId && bbr && bbr.currentStageDevices && bbr.currentStageDevices.info) {
      var di = bbr.currentStageDevices.info[ss.fromDeviceId];
      if (di && di.series) ser = num(di.series);
    }
    if (!ser && ss && ss.fromDeviceId && dun && typeof dun.getDeviceInfo === "function") {
      try { var di2 = dun.getDeviceInfo(ss.fromDeviceId); if (di2 && di2.series) ser = num(di2.series); } catch (eD) { }
    }
    return ser;
  }

  function collectSurvivingSquad(battle) {
    var out = { activeMember: null, others: [] };
    if (!S.members || !S.members.length) return out;
    var selfAct = battle ? battle.PlayerSelf : null;
    var cur = curMember() || (selfAct ? byActor(selfAct) : null);
    out.activeMember = cur;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || m.dead || m.alive === false || !m.actor) continue;
      var isHp0 = false;
      try { isHp0 = !!(m.actor.Attr && m.actor.Attr.IsHPZero); } catch (eZ) { isHp0 = false; }
      if (!isHp0) { try { var hv = fp(m.actor.Attr && m.actor.Attr.HP); if (isFinite(hv) && hv <= 0) isHp0 = true; } catch (eZ2) { } }
      if (isHp0) continue;
      if (cur && m === cur) continue;
      out.others.push(m);
    }
    out.others.sort(function (a, b) { return num(a.idx) - num(b.idx); });
    return out;
  }
  function computeVictoryPositions(battle, selfActor, others) {
    var cx = 0, cy = 0;
    try {
      if (selfActor && selfActor.Position) {
        cx = Number(selfActor.Position.x) || 0;
        cy = Number(selfActor.Position.y) || 0;
      }
    } catch (eP) { }
    var dir = 1;
    try { if (selfActor && num(selfActor.Dir) < 0) dir = -1; } catch (eD) { }
    var minX = cx - 8, maxX = cx + 8;
    try {
      var reg = (battle && typeof battle.GetCamAndPlayerBoundsRegion === "function" && battle.GetCamAndPlayerBoundsRegion()) ||
        (battle && battle.MapMgr && typeof battle.MapMgr.FindLogicRegionByName === "function" && battle.MapMgr.FindLogicRegionByName("BoundsBase"));
      var rect = reg && typeof reg.GetGlobalRectFp === "function" ? reg.GetGlobalRectFp() : null;
      if (rect) {
        var rMin = fp(rect.xMin !== undefined ? rect.xMin : rect.x);
        var rMax = fp(rect.xMax !== undefined ? rect.xMax : (Number(rect.x || 0) + Number(rect.width || 0)));
        if (isFinite(rMin) && isFinite(rMax) && rMax - rMin > 2) {
          minX = rMin + 0.8;
          maxX = rMax - 0.8;
        }
      }
    } catch (eBnd) { }

    var k = others ? others.length : 0;
    var step = 1.6;
    var offsets = [];
    if (k === 1) {
      offsets = (cx - step >= minX) ? [-step] : [step];
    } else if (k === 2) {
      if (cx - step >= minX && cx + step <= maxX) offsets = [-step, step];
      else if (cx + step * 2 <= maxX) offsets = [step, step * 2];
      else offsets = [-step, -step * 2];
    } else if (k >= 3) {
      if (cx - step >= minX && cx + step * 2 <= maxX) offsets = [-step, step, step * 2];
      else if (cx - step * 2 >= minX && cx + step <= maxX) offsets = [-step * 2, -step, step];
      else if (cx + step * 3 <= maxX) offsets = [step, step * 2, step * 3];
      else offsets = [-step, -step * 2, -step * 3];
      for (var extra = 3; extra < k; extra++) offsets.push((extra + 1) * ((extra % 2 === 0) ? 1 : -1) * step);
    }

    var placed = [];
    for (var i = 0; i < k; i++) {
      var tx = cx + offsets[i];
      if (tx < minX) tx = minX;
      if (tx > maxX) tx = maxX;
      placed.push({ m: others[i], x: Number(tx.toFixed(3)), y: cy, dir: dir });
    }
    return placed;
  }
  function summonBenchedMemberForVictory(battle, item) {
    var m = item.m, tx = item.x, ty = item.y, dir = item.dir;
    var a = m && m.actor;
    if (!a) return;
    try {
      var tag = comboApi();
      if (tag && typeof tag.reclaim === "function") tag.reclaim(m, "victory");
    } catch (eRc) { }
    try { if (typeof a.StopAI === "function") a.StopAI(true); } catch (eAi) { }
    try { if (a.MotionMgr && typeof a.MotionMgr.Clear === "function") a.MotionMgr.Clear(); } catch (eMo) { }
    try { if (a.BehitBoxMgr && typeof a.BehitBoxMgr.SetEnableBoxs === "function") a.BehitBoxMgr.SetEnableBoxs(false); } catch (eHb) { }
    try {
      if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") {
        a.BuffMgr.AddBuff("2207", f2(30), f2(9), 1, a);
        a.BuffMgr.AddBuff("BattleWinProtect", f2(30), f2(9), 1, a);
      }
    } catch (eBf) { }
    try {
      if (a.Input && typeof a.Input.AddEveryInputCmdBlock === "function") {
        var src = CS && CS.GamePlay && CS.GamePlay.InputCmdBlockSource ? CS.GamePlay.InputCmdBlockSource.Script : 1;
        a.Input.AddEveryInputCmdBlock(src);
      }
    } catch (eIn) { }
    try { if (typeof a.SetLogicActive === "function") a.SetLogicActive(true); else a.LogicActiveState = true; } catch (eLa) { }
    try { if (typeof a.SetRenderActive === "function") a.SetRenderActive(true); else a.RenderActiveState = true; } catch (eRa) { }
    try { if (a.ActorModel && a.ActorModel.gameObject && typeof a.ActorModel.gameObject.SetActive === "function") a.ActorModel.gameObject.SetActive(true); } catch (eGo) { }
    try { if (typeof a.SetLogicAlpha === "function") a.SetLogicAlpha(1); } catch (eAl) { }
    var snapped = false;
    try {
      var UtilU = (req("Core/Util") || {}).U || (typeof Util_1 !== "undefined" && Util_1 && Util_1.U ? Util_1.U : null);
      if (CS && CS.GamePlay && CS.GamePlay.BattleUtils && typeof CS.GamePlay.BattleUtils.SnapToGroundSimple === "function" &&
          UtilU && typeof UtilU.Vector2ToFp2 === "function" && CS.UnityEngine && CS.UnityEngine.Vector2) {
        var fpPos = CS.GamePlay.BattleUtils.SnapToGroundSimple(UtilU.Vector2ToFp2(new CS.UnityEngine.Vector2(tx, ty)));
        if (fpPos && a.PositionFp !== undefined) { a.PositionFp = fpPos; snapped = true; }
      }
    } catch (eSn) { }
    if (!snapped) {
      try {
        if (typeof a.SetPostionVector3 === "function" && CS && CS.UnityEngine && CS.UnityEngine.Vector3) {
          a.SetPostionVector3(new CS.UnityEngine.Vector3(tx, ty, 0));
        } else if (a.Position !== undefined) {
          a.Position = (CS && CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(tx, ty) : { x: tx, y: ty };
        }
      } catch (ePos) { }
    }
    try { if (typeof a.SetDirFp === "function") a.SetDirFp(dir); } catch (eDf) { }
    try { a.Dir = dir; } catch (eDr) { }
    try {
      if (battle && battle.BattleScene && typeof battle.BattleScene.StartSceneEffectSimple === "function") {
        var vPos = a.Position || ((CS && CS.UnityEngine && CS.UnityEngine.Vector2) ? new CS.UnityEngine.Vector2(tx, ty) : { x: tx, y: ty });
        battle.BattleScene.StartSceneEffectSimple("Common/camerafocus_bornflash", vPos);
      }
    } catch (eVfx) { }
    try { if (a.ActionMgr && typeof a.ActionMgr.ChangeAction === "function") a.ActionMgr.ChangeAction("born"); } catch (eAc) { }
    try {
      if (typeof a.UpdateVisual === "function" && CS && CS.GamePlay && CS.GamePlay.DeltaTimeAndScale) {
        a.UpdateVisual(new CS.GamePlay.DeltaTimeAndScale());
      }
    } catch (eUv) { }
  }
  async function runFinalVictoryLineupSequence(opts) {
    var o = opts || {};
    var bj = o.bj || (BJ && BJ.Instance);
    var battle = o.battle || (bj && bj.Battle) || S.battle;
    if (!battle || !battle.PlayerSelf || !S.members || S.members.length <= 1) return false;
    var delayFn = (bj && typeof bj.Delay === "function")
      ? function (ms) { return bj.Delay(ms, "BattleBreedRun"); }
      : function (ms) {
          var UtilU = (req("Core/Util") || {}).U;
          return (UtilU && typeof UtilU.Delay === "function") ? UtilU.Delay(ms, "BattleBreedRun") : Promise.resolve(true);
        };
    var AUmod = req("Core/AudioUtil");
    var AU = AUmod && (AUmod.default || AUmod);
    var UtilU2 = (req("Core/Util") || {}).U || (typeof Util_1 !== "undefined" && Util_1 && Util_1.U ? Util_1.U : null);
    var surv = collectSurvivingSquad(battle);
    var selfAct = (surv.activeMember && surv.activeMember.actor) || battle.PlayerSelf;
    var placed = computeVictoryPositions(battle, selfAct, surv.others);
    var allActors = [];
    if (selfAct) allActors.push(selfAct);
    for (var pi = 0; pi < placed.length; pi++) {
      if (placed[pi].m && placed[pi].m.actor) allActors.push(placed[pi].m.actor);
    }

    S.victoryLineup = 1;
    var addedUltraActors = [];
    try {
      var ultraKill = captureUltraKillBuff(allActors) || S.ultraKillVictory || null;
      if (placed.length > 0) {
        for (var si = 0; si < placed.length; si++) {
          summonBenchedMemberForVictory(battle, placed[si]);
        }
        log("victory lineup summoned count=" + placed.length + " slots=" + placed.map(function (p) { return p.m.idx + "@" + p.x; }).join(","));
        var bornOk = await delayFn(o.bornMs !== undefined ? o.bornMs : 550);
        if (bornOk === false) return false;
      }

      if (!ultraKill) ultraKill = captureUltraKillBuff(allActors) || S.ultraKillVictory || null;
      if (ultraKill && ultraKill.str > 0) {
        for (var ui = 0; ui < allActors.length; ui++) {
          var ua = allActors[ui];
          try {
            if (ua && ua.BuffMgr && typeof ua.BuffMgr.Find === "function" && typeof ua.BuffMgr.AddBuff === "function") {
              var existingUk = ua.BuffMgr.Find(ULTRA_KILL_BUFF_ID);
              if (!existingUk || !isBuffAlive(existingUk)) {
                var addStr = (ua === selfAct) ? ultraKill.str : ((ultraKill.str >= 1) ? ultraKill.str : 1);
                ua.BuffMgr.AddBuff(ULTRA_KILL_BUFF_ID, f2(30), f2(addStr), 1, ua);
                addedUltraActors.push(ua);
              }
            }
          } catch (eUk) { }
        }
        log("victory lineup ultra kill pose propagated str=" + ultraKill.str + " added=" + addedUltraActors.length);
      }

      for (var wi = 0; wi < allActors.length; wi++) {
        var wa = allActors[wi];
        try { if (wa.EffectMgr && typeof wa.EffectMgr.StopEffect === "function") wa.EffectMgr.StopEffect("Common/dead_009"); } catch (eS9) { }
        try { if (wa.ActionMgr && typeof wa.ActionMgr.ChangeAction === "function") wa.ActionMgr.ChangeAction("winpose"); } catch (eWp) { }
      }
      var poseOk = await delayFn(o.poseMs !== undefined ? o.poseMs : 2500);
      if (poseOk === false) return false;

      try { if (AU && typeof AU.PlaySoundUI === "function") AU.PlaySoundUI("sfx_ui_34"); } catch (eAu) { }
      var useDead12 = (o.disappearEffect === "dead_012");
      var sceneRef = battle.BattleScene || (CS && CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur && CS.GamePlay.BattleBase.Cur.BattleScene);
      var bindCenter = (CS && CS.GamePlay && CS.GamePlay.ActorBindPos && CS.GamePlay.ActorBindPos.Center !== undefined) ? CS.GamePlay.ActorBindPos.Center : 0;
      var oneVecFp2 = null;
      try {
        if (UtilU2 && typeof UtilU2.Vector2ToFp2 === "function" && CS && CS.UnityEngine && CS.UnityEngine.Vector2) {
          oneVecFp2 = UtilU2.Vector2ToFp2(CS.UnityEngine.Vector2.one);
        }
      } catch (eOv) { oneVecFp2 = null; }

      for (var di = 0; di < allActors.length; di++) {
        var da = allActors[di];
        try {
          if (da.EffectMgr && typeof da.EffectMgr.StartEffectSimple === "function") {
            da.EffectMgr.StartEffectSimple("Common/HeroOut_001", da.Position);
          }
        } catch (eHo) { }
        if (useDead12 && sceneRef && typeof sceneRef.StartSceneEffect === "function") {
          try {
            var cPos = (typeof da.GetGlobalPosByBindPosType === "function") ? da.GetGlobalPosByBindPosType(bindCenter) : da.Position;
            sceneRef.StartSceneEffect("Common/dead_012", cPos, oneVecFp2 || { x: 1, y: 1 });
          } catch (eD12) { }
        }
      }

      var disMs = o.disappearMs !== undefined ? o.disappearMs : 500;
      if (disMs > 350) {
        var d1 = await delayFn(350);
        if (d1 === false) return false;
        for (var hi = 0; hi < allActors.length; hi++) {
          var ha = allActors[hi];
          if (ha === selfAct && !o.hideSelfOnDisappear) continue;
          try { if (typeof ha.SetRenderActive === "function") ha.SetRenderActive(false); else ha.RenderActiveState = false; } catch (eHr) { }
          try { if (typeof ha.SetLogicAlpha === "function") ha.SetLogicAlpha(0); } catch (eHa) { }
        }
        var d2 = await delayFn(disMs - 350);
        if (d2 === false) return false;
      } else {
        var d0 = await delayFn(disMs);
        if (d0 === false) return false;
      }
      log("victory lineup finished mode=" + (o.mode || "breed") + " actors=" + allActors.length);
      return true;
    } finally {
      for (var ri = 0; ri < addedUltraActors.length; ri++) {
        try {
          var ra = addedUltraActors[ri];
          if (ra && ra.BuffMgr && typeof ra.BuffMgr.Remove === "function") ra.BuffMgr.Remove(ULTRA_KILL_BUFF_ID);
        } catch (eRmUk) { }
      }
      S.ultraKillVictory = null;
      S.victoryLineup = 0;
    }
  }
  function isBreedFinalLeaveBattle() {
    try {
      if (!isJointBreedSquad() || !S.members || S.members.length <= 1) return false;
      var bbr = breedRunInst();
      if (!bbr) return false;
      if (typeof bbr.IsLastRoomInBreed === "function" && bbr.IsLastRoomInBreed()) return true;
      var X = xlsx();
      var dunId = num(bbr.dungeonId || (bbr.dungeon && bbr.dungeon.baseInfo && bbr.dungeon.baseInfo.id));
      var conf = (X && X.BreedDungeonConf && dunId > 0) ? X.BreedDungeonConf.Get(dunId) : null;
      var phIdx = bbr.curPhaseInfo ? num(bbr.curPhaseInfo.phaseIndex) : 0;
      if (conf && num(conf.maxPhase) > 0 && phIdx >= num(conf.maxPhase)) return true;
    } catch (eLb) { }
    return false;
  }
  function installBreedVictoryHooks() {
    try {
      var ruMod = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
      var BRU = ruMod && (ruMod.BattleBreedRunUtil || ruMod.default || ruMod);
      if (!BRU || BRU.__lsBreedVictoryHook) return;

      if (typeof BRU.FinalBossKillSpecialFX === "function") {
        var origFinalFx = BRU.FinalBossKillSpecialFX;
        BRU.FinalBossKillSpecialFX = async function () {
          if (!isJointBreedSquad() || !S.members || S.members.length <= 1) {
            return await origFinalFx.apply(this, arguments);
          }
          var bj = BJ && BJ.Instance;
          if (!bj || !bj.Battle) return await origFinalFx.apply(this, arguments);
          try { captureUltraKillBuff(bj.Battle.PlayerSelf ? [bj.Battle.PlayerSelf] : null); } catch (eUkPre) { }
          var AUmod = req("Core/AudioUtil");
          var AU = AUmod && (AUmod.default || AUmod);
          var P0 = req("Gen/pbdef");
          var UtilU = (req("Core/Util") || {}).U;
          var chg = null;
          try { chg = typeof bj.CheckPlotFragNumberChanged === "function" ? bj.CheckPlotFragNumberChanged() : null; } catch (eCp) { chg = null; }
          var hasGain = !!(chg && ((chg.conciousFrag && chg.conciousFrag.gain) || (chg.plotFrag && chg.plotFrag.gain) || (chg.plot && chg.plot.gain)));
          try { if (AU && typeof AU.PlayFuncCue === "function") AU.PlayFuncCue(hasGain ? "ace_bgm_stop_sudead_3st_yhc_slow" : "ace_bgm_stop_sudead_3st_yhc_fast"); } catch (eCue) { }
          await bj.Delay(2800);
          if (hasGain && bj.UIMain && bj.UIMain.BattleUIInfo && typeof bj.UIMain.BattleUIInfo.TipPlotGain === "function") {
            var okTip = await bj.UIMain.BattleUIInfo.TipPlotGain(chg.plotFrag.res, chg.conciousFrag.res, chg.plot.res);
            if (!okTip) return;
          }
          try {
            var ebm = P0 && P0.EBreedDungeonMode;
            if (ebm && (bj.ModeId === ebm.Master || bj.ModeId === ebm.Expert) && AU && typeof AU.PlayFuncCue === "function") {
              AU.PlayFuncCue("ace_boss_finish");
            }
          } catch (eBm) { }
          try { if (typeof bj.Battle.KillAllEnemyPlayersQuiet === "function") bj.Battle.KillAllEnemyPlayersQuiet(true); } catch (eKe) { }
          try {
            var ftg = CS && CS.GamePlay && CS.GamePlay.BLLInstruction_GetVarUtil && CS.GamePlay.BLLInstruction_GetVarUtil.GetMapElementByNameParam("FTGCenter", null);
            if (ftg && bj.Battle.BattleScene && typeof bj.Battle.BattleScene.StartSceneEffectSimple === "function") {
              var fp0 = (UtilU && typeof UtilU.Vector3ToVector2 === "function") ? UtilU.Vector3ToVector2(ftg.transform.position) : ftg.transform.position;
              bj.Battle.BattleScene.StartSceneEffectSimple("Monster/Suboss/FTGStart_001", fp0);
            }
          } catch (eFtg) { }
          await bj.Delay(450);
          await runFinalVictoryLineupSequence({
            bj: bj,
            battle: bj.Battle,
            mode: "breed-final-boss-fx",
            bornMs: 550,
            poseMs: 2800,
            disappearEffect: "dead_012",
            disappearMs: 2000,
            hideSelfOnDisappear: true
          });
        };
      }

      if (typeof BRU.ShowHeroLeaveEffect === "function") {
        var origLeave = BRU.ShowHeroLeaveEffect;
        BRU.ShowHeroLeaveEffect = async function () {
          try {
            if (!(CS && CS.PvpDefine && typeof CS.PvpDefine.IsOnlineMode === "function" && CS.PvpDefine.IsOnlineMode()) &&
                isBreedFinalLeaveBattle()) {
              var okL = await runFinalVictoryLineupSequence({
                bj: BJ && BJ.Instance,
                battle: BJ && BJ.Instance && BJ.Instance.Battle,
                mode: "breed-final-leave",
                bornMs: 550,
                poseMs: 2000,
                disappearEffect: "HeroOut_001",
                disappearMs: 500,
                hideSelfOnDisappear: false
              });
              return !!okL;
            }
          } catch (eShl) { log("ShowHeroLeaveEffect victory lineup EXC " + eShl); }
          return await origLeave.apply(this, arguments);
        };
      }

      BRU.__lsBreedVictoryHook = 1;
      log("breed final victory lineup hooks installed");
    } catch (eBv) { log("installBreedVictoryHooks EXC " + eBv); }
  }
  function installBreedSquadHooks() {
    if (S.breedSquadHooksDone) return;
    S.breedSquadHooksDone = 1;
    try {
      if (BJ && BJ.prototype) {
        if (typeof BJ.prototype.NotifyPlayerSpawn === "function" && !BJ.prototype.__lsSpawn4xHook) {
          var origSpawn = BJ.prototype.NotifyPlayerSpawn;
          BJ.prototype.NotifyPlayerSpawn = function (player) {
            var r = origSpawn.apply(this, arguments);
            scaleMonsterHp4x(player, this.Battle || S.battle);
            return r;
          };
          BJ.prototype.__lsSpawn4xHook = 1;
        }
        if (typeof BJ.prototype.NotifyPlayerBornOK === "function" && !BJ.prototype.__lsBorn4xHook) {
          var origBorn = BJ.prototype.NotifyPlayerBornOK;
          BJ.prototype.NotifyPlayerBornOK = function (player) {
            scaleMonsterHp4x(player, this.Battle || S.battle);
            return origBorn.apply(this, arguments);
          };
          BJ.prototype.__lsBorn4xHook = 1;
        }
      }
    } catch (eBj) { log("squad hook BJ fail " + eBj); }

    try {
      var bbbm = req("GamePlay/Battle/BattleBreedBase");
      var BBB = bbbm && (bbbm.default || bbbm.BattleBreedBase || bbbm);
      if (BBB && BBB.prototype && typeof BBB.prototype.RefreshPhaseTimeOut === "function" && !BBB.prototype.__lsTime4xHook) {
        var origPhaseTo = BBB.prototype.RefreshPhaseTimeOut;
        BBB.prototype.RefreshPhaseTimeOut = function (e) {
          var r = origPhaseTo.apply(this, arguments);
          try {
            if (isJointBreedSquad() && this.Battle && num(this.Battle.PhaseTimeOut) > 0 && e) {
              var has91191 = !!(e.dungeon && e.dungeon.buffInfo && e.dungeon.buffInfo.specialEffectInfo && e.dungeon.buffInfo.specialEffectInfo.Any && e.dungeon.buffInfo.specialEffectInfo.Any(function (x) { return num(x.conditionId) === 91191; }));
              var baseA = 0;
              if (has91191) {
                var X = xlsx();
                var row = X && X.PlayerBattleTriggerDetail && X.PlayerBattleTriggerDetail.Get(91191, 1);
                baseA = row && row.value ? 60 * Math.round(Number(row.value[0]) || 0) : 0;
              } else {
                baseA = this.HeatStatus ? (Number(this.HeatStatus.PhaseTimeLimit) || 0) : 0;
              }
              if (baseA > 0) {
                var aM = baseA * effectiveJointMult();
                var curP = (e.currentPhase != null) ? Number(e.currentPhase) : 1;
                var tM = has91191 ? aM : aM * curP;
                this.Battle.PhaseTimeOut = Math.max(tM, (Number(e.finishedPhasesTotalTime) || 0) + aM);
              }
            }
          } catch (ePt) { log("squad time4x EXC " + ePt); }
          return r;
        };
        BBB.prototype.__lsTime4xHook = 1;
      }
    } catch (eBbb) { log("squad hook BattleBreedBase fail " + eBbb); }

    try {
      var bbm = req("GamePlay/Battle/BattleBreed");
      var BB = bbm && (bbm.default || bbm.BattleBreed || bbm);
      if (BB && BB.prototype) {
        if (typeof BB.prototype.GetFesActor === "function" && !BB.prototype.__lsGetFaHook) {
          var origGetFa = BB.prototype.GetFesActor;
          BB.prototype.GetFesActor = function () {
            if (typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) {
              var pm = S.members && S.members[S.rewardPickSlot];
              if (pm && pm.fesActor) return pm.fesActor;
            }
            return origGetFa.apply(this, arguments);
          };
          BB.prototype.__lsGetFaHook = 1;
        }
      }
    } catch (eBb) { log("squad hook BattleBreed fail " + eBb); }

    try {
      if (BJ && BJ.prototype && typeof BJ.prototype.AddPlayerTriggersFromFesActor === "function" && !BJ.prototype.__lsDmgTrigHook) {
        var origAddTrigs = BJ.prototype.AddPlayerTriggersFromFesActor;
        BJ.prototype.AddPlayerTriggersFromFesActor = function (t, a) {
          var list = origAddTrigs.apply(this, arguments);
          try {
            if (isJointBreedSquad() || G.__lsSquadOwns) attachDamagePotentialIconTrigger(t, a, list);
          } catch (eDt) { }
          return list;
        };
        BJ.prototype.__lsDmgTrigHook = 1;
      }
    } catch (eBjTr) { log("squad hook AddPlayerTriggers fail " + eBjTr); }

    try {
      var bdMod = req("Server/Model/BreedDungeon");
      var MBD = bdMod && bdMod.ModelBreedDungeon;
      var actMod = req("Server/Module/Actor");
      var FA = actMod && actMod.FesActorUtils;
      var ruMod = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
      var BRU = ruMod && ruMod.BattleBreedRunUtil;
      var blMod = req("Server/Module/Bless");
      var BU = blMod && blMod.BlessUtils;

      function applyBgDelBlessQuality(dunRef, quality, count) {
        if (!S.members || S.members.length <= 1 || !(count > 0)) return 0;
        var done = 0;
        for (var i = 0; i < S.members.length; i++) {
          var m = S.members[i];
          if (!m || m.idx === S.active || !m.fesActor || !m.fesActor.blesses) continue;
          try {
            var gen = (dunRef && dunRef.__lsBlessGenMap && dunRef.__lsBlessGenMap[m.id] && dunRef.__lsBlessGenMap[m.id].gen) || buildBlessGenFor(dunRef, m.fesActor);
            for (var c = 0; c < count; c++) {
              var endList = (BU && typeof BU.GetEndOfBlessTree === "function") ? BU.GetEndOfBlessTree(m.fesActor.blesses) : m.fesActor.blesses;
              var cands = (endList || []).filter(function (b) { return b && num(b.quality) === num(quality); });
              if (!cands.length) break;
              var pick = cands[Math.floor(Math.random() * cands.length)];
              if (FA && typeof FA.DelBless === "function") FA.DelBless(m.fesActor, pick);
              else {
                var idxB = m.fesActor.blesses.indexOf(pick);
                if (idxB >= 0) m.fesActor.blesses.splice(idxB, 1);
              }
            }
            if (FA && typeof FA.NewRefreshBlessActive === "function") {
              FA.NewRefreshBlessActive(m.fesActor, (gen && gen.GetCurrentAllBless) ? gen.GetCurrentAllBless() : []);
            }
            if (dunRef && dunRef.__lsBlessGenMap && gen) dunRef.__lsBlessGenMap[m.id] = { sig: m.id + "|" + blessSigOf(m.fesActor), gen: gen };
            done++;
          } catch (eDb) { }
        }
        return done;
      }

      function applyBgSpecialBlessCount(dunRef, specialCount) {
        if (!S.members || S.members.length <= 1 || !(specialCount > 0)) return 0;
        var done = 0;
        for (var i = 0; i < S.members.length; i++) {
          var m = S.members[i];
          if (!m || m.idx === S.active || !m.fesActor) continue;
          try {
            var gen = (dunRef && dunRef.__lsBlessGenMap && dunRef.__lsBlessGenMap[m.id] && dunRef.__lsBlessGenMap[m.id].gen) || buildBlessGenFor(dunRef, m.fesActor);
            if (!gen || typeof gen.RandomSpecialBless !== "function") continue;
            for (var k = 0; k < specialCount; k++) {
              var b = gen.RandomSpecialBless();
              if (!b) continue;
              if (typeof gen.UpdateBless === "function") gen.UpdateBless(b);
              if (FA && typeof FA.AddBless === "function") FA.AddBless(m.fesActor, b);
            }
            if (FA && typeof FA.NewRefreshBlessActive === "function" && typeof gen.GetCurrentAllBless === "function") {
              FA.NewRefreshBlessActive(m.fesActor, gen.GetCurrentAllBless());
            }
            if (dunRef && dunRef.__lsBlessGenMap) dunRef.__lsBlessGenMap[m.id] = { sig: m.id + "|" + blessSigOf(m.fesActor), gen: gen };
            done++;
          } catch (eSb) { }
        }
        return done;
      }

      /* Re-entrant stack-safe wrapper sharing resource scaling, attr/heal capture, and fg/bg sync across room hooks. */
      var deltaStack = [];
      function topScopeForDun(dunObj) {
        for (var di = deltaStack.length - 1; di >= 0; di--) {
          if (deltaStack[di].dun === dunObj) return deltaStack[di];
        }
        return null;
      }
      function topScopeAny() { return deltaStack.length ? deltaStack[deltaStack.length - 1] : null; }
      function ensureDunDeltaHooks(dun) {
        if (dun && !dun.__lsDeltaDunHook) {
          dun.__lsDeltaDunHook = 1;
          var rAddRes = dun.addResource;
          if (typeof rAddRes === "function") {
            dun.addResource = function (type, val) {
              var sc = topScopeForDun(this);
              if (sc && !sc.nested) {
                var args = Array.prototype.slice.call(arguments);
                var rt = num(type), nv = Number(val);
                if (nv > 0) {
                  var jmRes = effectiveJointMult();
                  if (sc.cfg.scaleAllPosRes && rt !== 5) args[1] = scaleIntByMult(nv, jmRes);
                  else if (sc.cfg.resPosMultByType && sc.cfg.resPosMultByType[rt]) args[1] = scaleIntByMult(nv, sc.cfg.resPosMultByType[rt]);
                }
                return rAddRes.apply(this, args);
              }
              return rAddRes.apply(this, arguments);
            };
          }
          var rAddRef = dun.addRefreshCount;
          if (typeof rAddRef === "function") {
            dun.addRefreshCount = function (cnt) {
              var sc = topScopeForDun(this);
              if (sc && !sc.nested && !this.__lsBypassRefScale && sc.cfg.scaleAllPosRes && Number(cnt) > 0) {
                var args = Array.prototype.slice.call(arguments);
                args[0] = scaleIntByMult(cnt);
                return rAddRef.apply(this, args);
              }
              return rAddRef.apply(this, arguments);
            };
          }
          var rRefBlessUp = dun.refreshBlessUpReward;
          if (typeof rRefBlessUp === "function") {
            dun.refreshBlessUpReward = function (cnt) {
              var sc = topScopeForDun(this);
              if (sc && !sc.nested && !this.__lsBypassRefScale && sc.cfg.scaleAllPosRes && Number(cnt) > 0) {
                var args = Array.prototype.slice.call(arguments);
                args[0] = scaleIntByMult(cnt);
                return rRefBlessUp.apply(this, args);
              }
              return rRefBlessUp.apply(this, arguments);
            };
          }
          var rChkEvtB = dun.checkEventBlessReward;
          if (typeof rChkEvtB === "function") {
            dun.checkEventBlessReward = function (resT, quality, count) {
              var sc = topScopeForDun(this);
              var rv = rChkEvtB.apply(this, arguments);
              if (sc && sc.cfg.syncNegBless && Number(count) < 0) {
                applyBgDelBlessQuality(this, num(quality), Math.abs(Number(count)));
              }
              return rv;
            };
          }
        }
        if (FA && !FA.__lsDeltaFaHook) {
          FA.__lsDeltaFaHook = 1;
          var inAddAttrDepth = 0;
          var rAddAttr = FA.AddAttr;
          if (typeof rAddAttr === "function") {
            FA.AddAttr = function (fa) {
              var sc = topScopeAny();
              if (sc && (fa === sc.selfFa || (sc.selfFaId > 0 && fesId(fa) === sc.selfFaId))) {
                var args = Array.prototype.slice.call(arguments);
                for (var ai = 1; ai < args.length; ai++) {
                  var at = args[ai];
                  if (!at) continue;
                  var atT = num(at.type), atV = Number(at.value) || 0;
                  if (!sc.nested && atV > 0) {
                    var jmAttr = effectiveJointMult();
                    var mult = sc.cfg.scaleAllPosAttrs ? jmAttr : (sc.cfg.attrPosMultByType ? (sc.cfg.attrPosMultByType[atT] || 1) : 1);
                    if (mult !== 1) {
                      var Pd0 = null; try { Pd0 = req("Gen/pbdef"); } catch (ePd) { }
                      var scaledAtV = FLASK_ATTR_TYPES[atT] ? scaleIntByMult(atV, mult) : (atV * mult);
                      args[ai] = makeStAttr(Pd0, atT, scaledAtV);
                      atV = scaledAtV;
                    }
                  }
                  if (FLASK_ATTR_TYPES[atT]) {
                    seedDunResSnap(fa, FA);
                    sc.flaskTouched = true;
                  }
                  if (isSyncableCharAttr(atT) || FLASK_ATTR_TYPES[atT]) sc.capturedAttrs.push({ type: atT, value: atV });
                }
                inAddAttrDepth++;
                try { return rAddAttr.apply(this, args); }
                finally { inAddAttrDepth--; }
              }
              inAddAttrDepth++;
              try { return rAddAttr.apply(this, arguments); }
              finally { inAddAttrDepth--; }
            };
          }
          var rRec = FA.RecoverySpecifyAttr;
          if (typeof rRec === "function") {
            FA.RecoverySpecifyAttr = function (fa, attrType, val, isRatio) {
              var sc = topScopeAny();
              if (sc && (fa === sc.selfFa || (sc.selfFaId > 0 && fesId(fa) === sc.selfFaId))) {
                var args = Array.prototype.slice.call(arguments);
                var nv = Number(val) || 0;
                if (!sc.nested && sc.cfg.scaleAllPosHeals && nv > 0) {
                  nv = scaleFloatByMult(nv);
                  args[2] = nv;
                }
                if (num(attrType) === 5 && nv !== 0) {
                  sc.capturedHeals.push({ val: nv, isRatio: !!isRatio });
                } else if (isSyncableCharAttr(attrType)) {
                  sc.capturedAttrs.push({ type: num(attrType), value: nv });
                }
                return rRec.apply(this, args);
              }
              return rRec.apply(this, arguments);
            };
          }
          var rSetAttr = FA.SetFesActorAttrByType;
          if (typeof rSetAttr === "function") {
            FA.SetFesActorAttrByType = function (fa, attrType, val) {
              var sc = topScopeAny();
              if (sc && (fa === sc.selfFa || (sc.selfFaId > 0 && fesId(fa) === sc.selfFaId))) {
                var atT = num(attrType);
                if (FLASK_ATTR_TYPES[atT] || atT === 97 || atT === 113 || atT === 114 || atT === 121) {
                  seedDunResSnap(fa, FA);
                  sc.flaskTouched = true;
                  if (atT === 114 && num(val) === 0) S.__forceRebornUsedZero = true;
                } else if (!inAddAttrDepth && !sc.nested && isSyncableCharAttr(atT)) {
                  sc.capturedStaticAttrs.push({ type: atT, value: Number(val) || 0, isActive: !!arguments[3] });
                }
              }
              return rSetAttr.apply(this, arguments);
            };
          }
        }
      }
      function beginDunDeltaScope(dun, cfg) {
        ensureDunDeltaHooks(dun);
        var nested = deltaStack.some(function (x) { return x.dun === dun; });
        var selfFa = dun.FesActor;
        var selfFaId = selfFa ? fesId(selfFa) : 0;
        if (selfFa) seedDunResSnap(selfFa, FAUtil());
        var cmPre = curMember();
        if (cmPre && selfFaId > 0 && cmPre.id === selfFaId) syncMemberLiveHpRatioToFes(cmPre);
        var prevRewLen = (!nested && cfg.scaleAllPosPlayerRes && dun.rewardInfo && dun.rewardInfo.rewards) ? dun.rewardInfo.rewards.length : -1;
        var preSanBuffLen = (dun && dun.buffInfo && Array.isArray(dun.buffInfo.sanBuffsRound)) ? dun.buffInfo.sanBuffsRound.length : -1;
        var scope = {
          dun: dun,
          cfg: cfg,
          nested: nested,
          selfFa: selfFa,
          selfFaId: selfFaId,
          capturedAttrs: [],
          capturedStaticAttrs: [],
          capturedHeals: [],
          flaskTouched: false,
          prevRewLen: prevRewLen,
          preSanBuffLen: preSanBuffLen,
          finished: false
        };
        deltaStack.push(scope);

        return function finishScope() {
          if (scope.finished) return;
          scope.finished = true;
          var ix = deltaStack.indexOf(scope);
          if (ix >= 0) deltaStack.splice(ix, 1);

          if (!scope.nested && scope.prevRewLen >= 0 && dun.rewardInfo && dun.rewardInfo.rewards) {
            for (var ri = scope.prevRewLen; ri < dun.rewardInfo.rewards.length; ri++) {
              var pr = dun.rewardInfo.rewards[ri];
              if (pr && Number(pr.count) > 0 && num(pr.type) !== 5) pr.count = scaleIntByMult(pr.count);
            }
          }
          if (cfg.syncSpecialBless && cfg.specialBlessCount > 0) {
            applyBgSpecialBlessCount(dun, cfg.specialBlessCount);
          }
          var syncOpts = { allowDeath: !!cfg.allowDeath, reviveDead: !!cfg.reviveDead };
          if (scope.capturedAttrs.length) {
            syncFgAttrsFromServerAndLive(dun, scope.capturedAttrs, cfg.tag + "-attr", syncOpts);
            applyBgAttrBonusAndSync(scope.capturedAttrs, cfg.tag + "-attr", syncOpts);
          }
          if (scope.capturedStaticAttrs.length) {
            syncFgAttrsFromServerAndLive(dun, [], cfg.tag + "-stattr", syncOpts);
            applyBgStaticAttrsAndSync(scope.capturedStaticAttrs, cfg.tag + "-stattr", syncOpts);
          }
          if (scope.capturedHeals.length) {
            syncFgAttrsFromServerAndLive(dun, [], cfg.tag + "-heal", syncOpts);
            applyBgHpRecoveryAndSync(scope.capturedHeals, cfg.tag + "-heal", syncOpts);
          }
          if (scope.flaskTouched) {
            syncSharedFlasksFromDungeon(dun, cfg.tag + "-flask");
          }
          if (scope.preSanBuffLen >= 0 && dun && dun.buffInfo && Array.isArray(dun.buffInfo.sanBuffsRound) && dun.buffInfo.sanBuffsRound.length !== scope.preSanBuffLen) {
            try {
              var cdunB = currentRunDungeon();
              if (cdunB && cdunB !== dun && cdunB.buffInfo) cdunB.buffInfo.sanBuffsRound = cloneFesJsonSafe(dun.buffInfo.sanBuffsRound);
              syncAllMembersSanBuffs(cfg.tag + "-buff");
            } catch (eSbSc) { }
          }
          if (cfg.syncServerFesAfter) {
            try {
              var cmA = curMember();
              if (cmA && dun.FesActor && fesId(dun.FesActor) === cmA.id) {
                syncServerResFesActor(cmA, dun.FesActor, cfg.tag);
              }
            } catch (eSf) { }
          }
        };
      }

      if (MBD && MBD.prototype) {
        if (typeof MBD.prototype.refreshBlessUpReward === "function" && !MBD.prototype.__lsUpCountHook) {
          var origRbu = MBD.prototype.refreshBlessUpReward;
          MBD.prototype.refreshBlessUpReward = function (t) {
            var nUp = Math.max(1, num(t));
            this.__lsLastBlessUpCount = nUp;
            if (S.__seqCaptureActive && S.__seqCapturedMeta) S.__seqCapturedMeta.upCount = nUp;
            return origRbu.apply(this, arguments);
          };
          MBD.prototype.__lsUpCountHook = 1;
        }

        function wrapRoomOrFuncReward(methodName) {
          if (typeof MBD.prototype[methodName] !== "function" || MBD.prototype["__lsHook_" + methodName]) return;
          var orig = MBD.prototype[methodName];
          MBD.prototype[methodName] = function () {
            if (!isJointBreedSquad()) return orig.apply(this, arguments);
            var room = this.currentRoom;
            var curRt = room ? room.roomType : 0;
            if (isEventOrShopRoom(curRt)) return orig.apply(this, arguments);
            var endScope = beginDunDeltaScope(this, {
              tag: "room-" + methodName,
              allowDeath: false
            });
            try {
              var ret = orig.apply(this, arguments);
              if (ret && typeof ret.then === "function") {
                return ret.then(function (v) { endScope(); return v; }, function (err) { endScope(); throw err; });
              }
              endScope();
              return ret;
            } catch (eWr) { endScope(); throw eWr; }
          };
          MBD.prototype["__lsHook_" + methodName] = 1;
        }
        wrapRoomOrFuncReward("checkRoomReward");
        wrapRoomOrFuncReward("checkEliteReward");
        wrapRoomOrFuncReward("checkFuncRewardType");

        if (typeof MBD.prototype.randomGambleEffect === "function" && !MBD.prototype.__lsGambleBgHook) {
          var origGamble = MBD.prototype.randomGambleEffect;
          MBD.prototype.randomGambleEffect = function () {
            if (!isJointBreedSquad()) return origGamble.apply(this, arguments);
            var endGamble = beginDunDeltaScope(this, {
              tag: "gamble",
              scaleAllPosRes: true,
              scaleAllPosHeals: true,
              scaleAllPosAttrs: true,
              scaleAllPosPlayerRes: true,
              allowDeath: true
            });
            try { return origGamble.apply(this, arguments); }
            finally { endGamble(); }
          };
          MBD.prototype.__lsGambleBgHook = 1;
        }

        if (typeof MBD.prototype.BreedDungeonSelectEvent === "function" && !MBD.prototype.__lsEventBgHook) {
          var origSelEvt = MBD.prototype.BreedDungeonSelectEvent;
          MBD.prototype.BreedDungeonSelectEvent = function () {
            if (!isJointBreedSquad()) return origSelEvt.apply(this, arguments);
            var dunRefE = this;
            var P0 = req("Gen/pbdef");
            var evtFlaskDelta = 0;
            var origCheckEvtRew = dunRefE.checkEventReward;
            if (typeof origCheckEvtRew === "function") {
              dunRefE.checkEventReward = function (rewType, rewVal) {
                var nt = num(rewType), nv = Number(rewVal) || 0;
                var scaledEvtFlask = (nt === 9 && nv > 0) ? scaleIntByMult(nv) : 0;
                if (scaledEvtFlask > 0) evtFlaskDelta += scaledEvtFlask;
                if (nt === 9 && nv > 0 && FA && FA.GetFesActorAttrByType && FA.SetFesActorAttrByType && dunRefE.FesActor) {
                  var before92 = Number(FA.GetFesActorAttrByType(dunRefE.FesActor, 92)) || 0;
                  var rCe = origCheckEvtRew.apply(this, arguments);
                  try { FA.SetFesActorAttrByType(dunRefE.FesActor, 92, before92 + scaledEvtFlask); } catch (eF92) { }
                  return rCe;
                }
                return origCheckEvtRew.apply(this, arguments);
              };
            }
            var endEvt = beginDunDeltaScope(dunRefE, {
              tag: "event",
              syncNegBless: true,
              allowDeath: true,
              syncServerFesAfter: true
            });
            var cleanupEvt = function () {
              if (origCheckEvtRew) dunRefE.checkEventReward = origCheckEvtRew;
              endEvt();
              if (evtFlaskDelta > 0) syncSharedFlasksFromDungeon(dunRefE, "event-flask");
              try {
                var bbrE = breedRunInst();
                if (bbrE && bbrE.dungeon) persistActiveRun(bbrE.dungeon, S.members.map(function (x) { return x.id; }));
              } catch (ePe) { }
            };
            var resE;
            try { resE = origSelEvt.apply(this, arguments); }
            catch (errEv) { cleanupEvt(); throw errEv; }
            if (resE && typeof resE.then === "function") {
              return resE.then(function (r) {
                cleanupEvt();
                if (r && r.res && dunRefE.FesActor && r.res.fesActor) {
                  try {
                    var U0 = req("Core/Util");
                    if (U0 && U0.U && typeof U0.U.DeepCopy === "function") r.res.fesActor = U0.U.DeepCopy(dunRefE.FesActor);
                  } catch (eDcR) { }
                }
                return r;
              }, function (errEvA) { cleanupEvt(); throw errEvA; });
            }
            cleanupEvt();
            return resE;
          };
          MBD.prototype.__lsEventBgHook = 1;
        }

        if (typeof MBD.prototype.BreedDungeonOpenDevice === "function" && !MBD.prototype.__lsOpenDevBgHook) {
          var origOpenDev = MBD.prototype.BreedDungeonOpenDevice;
          MBD.prototype.BreedDungeonOpenDevice = function (e, n) {
            if (!isJointBreedSquad()) return origOpenDev.apply(this, arguments);
            var room = this.currentRoom;
            var curRt = room ? room.roomType : 0;
            var conf = null;
            try { conf = this.getDeviceConf ? this.getDeviceConf(e && e.deviceId) : null; } catch (eDc) { conf = null; }
            var devType = conf ? num(conf.type) : 0;
            var inRest = isRestRoom(curRt) || devType === 17;
            var inShopOrEvent = isEventOrShopRoom(curRt);
            var jmOpen = effectiveJointMult();
            var resMultByType = inRest ? { 13: jmOpen } : null;
            var attrMultByType = (inRest || inShopOrEvent) ? { 92: jmOpen, 99: jmOpen } : null;
            var specialCount = (devType === 20 && conf && num(conf.getSpecialBlessCount) > 0) ? num(conf.getSpecialBlessCount) : 0;
            var endOpen = beginDunDeltaScope(this, {
              tag: inShopOrEvent ? "shop-dev" : (inRest ? "rest-dev" : "device"),
              resPosMultByType: resMultByType,
              attrPosMultByType: attrMultByType,
              allowDeath: inShopOrEvent,
              reviveDead: inRest,
              syncSpecialBless: specialCount > 0,
              specialBlessCount: specialCount,
              syncServerFesAfter: inShopOrEvent || devType === 20
            });
            var res;
            try { res = origOpenDev.apply(this, arguments); }
            catch (errOd) { endOpen(); throw errOd; }
            if (res && typeof res.then === "function") {
              return res.then(function (r) { endOpen(); return r; }, function (errA) { endOpen(); throw errA; });
            }
            endOpen();
            return res;
          };
          MBD.prototype.__lsOpenDevBgHook = 1;
        }

        if (typeof MBD.prototype.checkRewardAsync === "function" && !MBD.prototype.__lsSeqHoldHook) {
          var origCheckReward = MBD.prototype.checkRewardAsync;
          MBD.prototype.checkRewardAsync = async function () {
            if (S.__seqHoldReward) return;
            return await origCheckReward.apply(this, arguments);
          };
          MBD.prototype.__lsSeqHoldHook = 1;
        }

        if (typeof MBD.prototype.BreedDungeonRefreshReward === "function" && !MBD.prototype.__lsSeqRefHook) {
          var origRefReward = MBD.prototype.BreedDungeonRefreshReward;
          MBD.prototype.BreedDungeonRefreshReward = function () {
            var room = this.currentRoom;
            var ss = this.rewardInfo && this.rewardInfo.stageSelectRewards;
            var swapSeries = !!(room && ss && num(ss.rewardType) === 1 && S.rewardPickSlot >= 0 && num(S.__seqPickSeries) > 0 && num(room.series) !== num(S.__seqPickSeries));
            var oldSeries = room ? room.series : 0;
            if (swapSeries) room.series = num(S.__seqPickSeries);
            try { return origRefReward.apply(this, arguments); }
            finally { if (swapSeries) room.series = oldSeries; }
          };
          MBD.prototype.__lsSeqRefHook = 1;
        }

        if (typeof MBD.prototype.BreedDungeonGetReward === "function" && !MBD.prototype.__lsSeqGetHook) {
          var origGetReward = MBD.prototype.BreedDungeonGetReward;
          MBD.prototype.BreedDungeonGetReward = async function (o, e) {
            if (S.__seqCaptureActive) {
              try {
                var ss = this.rewardInfo && this.rewardInfo.stageSelectRewards;
                if (ss) {
                  S.__seqCapturedMeta = {
                    rewardType: num(ss.rewardType),
                    isBoss: !!(this.currentRoom && BOSS_ROOMS[num(this.currentRoom.roomType)]),
                    series: resolveSeqPickSeries(this.currentRoom, breedRunInst(), ss, this),
                    fromDeviceId: num(ss.fromDeviceId)
                  };
                }
              } catch (eCap) { }
            }
            return await origGetReward.apply(this, arguments);
          };
          MBD.prototype.__lsSeqGetHook = 1;
        }

        if (typeof MBD.prototype.BuildDungeonBlessReward === "function" && !MBD.prototype.__lsQuarterBlessHook) {
          var origBuildBless = MBD.prototype.BuildDungeonBlessReward;
          MBD.prototype.BuildDungeonBlessReward = function () {
            var r = origBuildBless.apply(this, arguments);
            try {
              if (isJointBreedSquad() && this.rewardInfo && this.rewardInfo.stageSelectRewards &&
                  num(this.rewardInfo.stageSelectRewards.notSelectPointCount) > 0) {
                this.rewardInfo.stageSelectRewards.notSelectPointCount = quarterSkipPointCount(this.rewardInfo.stageSelectRewards.notSelectPointCount);
              }
            } catch (eQb) { }
            return r;
          };
          MBD.prototype.__lsQuarterBlessHook = 1;
        }

        if (typeof MBD.prototype.refreshPotentialReward === "function" && !MBD.prototype.__lsQuarterPotHook) {
          var origRefPot = MBD.prototype.refreshPotentialReward;
          MBD.prototype.refreshPotentialReward = function () {
            var r = origRefPot.apply(this, arguments);
            try {
              if (r && isJointBreedSquad() && this.rewardInfo && this.rewardInfo.stageSelectRewards &&
                  num(this.rewardInfo.stageSelectRewards.notSelectPointCount) > 0) {
                this.rewardInfo.stageSelectRewards.notSelectPointCount = quarterSkipPointCount(this.rewardInfo.stageSelectRewards.notSelectPointCount);
              }
            } catch (eQp) { }
            return r;
          };
          MBD.prototype.__lsQuarterPotHook = 1;
        }

        if (typeof MBD.prototype.BreedDungeonEnter === "function" && !MBD.prototype.__lsInitRefHook) {
          var origEnter = MBD.prototype.BreedDungeonEnter;
          MBD.prototype.BreedDungeonEnter = function (t, e) {
            var ret = origEnter.apply(this, arguments);
            try {
              if (ret && ret.success !== false && !(t && t.otherActorId) &&
                  (G.__lsSquadIntent === 1 || isJointBreedSquad())) {
                var nInit = normalizeSquadSize(configuredSquadSize());
                if (nInit > 1) {
                  var oldRef = num(typeof this.getRefreshCount === "function"
                    ? this.getRefreshCount()
                    : (this.resourceInfo && this.resourceInfo.count ? this.resourceInfo.count[14] : 0)) || 0;
                  if (oldRef > 0) {
                    var addRef = oldRef * (nInit - 1);
                    if (typeof this.addRefreshCount === "function") {
                      try { this.__lsBypassRefScale = 1; this.addRefreshCount(addRef); }
                      finally { this.__lsBypassRefScale = 0; }
                    } else if (this.resourceInfo && this.resourceInfo.count) {
                      this.resourceInfo.count[14] = oldRef + addRef;
                    }
                    if (e && e.resourceCount && e.resourceCount !== (this.resourceInfo && this.resourceInfo.count)) {
                      e.resourceCount[14] = oldRef + addRef;
                    }
                    var actualRef = oldRef + addRef;
                    try {
                      if (typeof this.getRefreshCount === "function") actualRef = num(this.getRefreshCount());
                      else if (this.resourceInfo && this.resourceInfo.count) actualRef = num(this.resourceInfo.count[14]);
                    } catch (eAr) { }
                    log("squad init refresh scaled n=" + nInit + " refresh=" + oldRef + "->" + actualRef + " want=" + (oldRef + addRef));
                  }
                }
              }
            } catch (eIr) { log("squad init refresh scale EXC " + eIr); }
            return ret;
          };
          MBD.prototype.__lsInitRefHook = 1;
        }
      }
    } catch (eMbd) { log("squad hook ModelBreedDungeon fail " + eMbd); }

    try {
      var bcpMod = req("Window/Battle/BattleChoosePotential");
      var BCP = bcpMod && (bcpMod.default || bcpMod.BattleChoosePotential || bcpMod);
      if (BCP && BCP.prototype && typeof BCP.prototype.SetContent === "function" && !BCP.prototype.__lsSeqBannerHook) {
        var origBcpSet = BCP.prototype.SetContent;
        BCP.prototype.SetContent = async function (strategy) {
          var rtPre = strategy ? num(strategy.rewardType) : 0;
          var lblPre = (S.__seqPickInFlight && rtPre === 3 && typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0)
            ? pickTitleLabel(S.rewardPickSlot, num(S.rewardPickStep) || 0, num(S.rewardPickTotal) || S.members.length, 3) : "";
          if (lblPre) { S.rewardPickLabel = lblPre; updateSeqPickBanner(this, lblPre); }
          var r = await origBcpSet.apply(this, arguments);
          var rt = strategy ? num(strategy.rewardType) : 0;
          var lbl = "";
          if (S.__seqPickInFlight && rt === 3 && typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) {
            lbl = pickTitleLabel(S.rewardPickSlot, num(S.rewardPickStep) || 0, num(S.rewardPickTotal) || S.members.length, 3);
            S.rewardPickLabel = lbl;
          }
          updateSeqPickBanner(this, lbl);
          return r;
        };
        BCP.prototype.__lsSeqBannerHook = 1;
      }
      var bcsMod = req("Window/Battle/BattleChooseStrategy");
      var BCS = bcsMod && (bcsMod.default || bcsMod.BattleChooseStrategy || bcsMod);
      if (BCS && BCS.prototype && typeof BCS.prototype.SetContent === "function" && !BCS.prototype.__lsSeqBannerHook) {
        var origBcsSet = BCS.prototype.SetContent;
        BCS.prototype.SetContent = function (strategy) {
          var selfWin = this;
          var rtPre = strategy ? num(strategy.rewardType) : 0;
          var lbl = "";
          if (S.__seqPickInFlight && (rtPre === 1 || rtPre === 2 || rtPre === 6) && typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) {
            lbl = pickTitleLabel(S.rewardPickSlot, num(S.rewardPickStep) || 0, num(S.rewardPickTotal) || S.members.length, rtPre);
            S.rewardPickLabel = lbl;
          }
          updateSeqPickBanner(selfWin, lbl);
          var r = origBcsSet.apply(this, arguments);
          if (r && typeof r.then === "function") {
            return r.then(function (rv) {
              updateSeqPickBanner(selfWin, lbl);
              return rv;
            });
          }
          updateSeqPickBanner(selfWin, lbl);
          return r;
        };
        BCS.prototype.__lsSeqBannerHook = 1;
      }
      var biuMod = req("Window/Battle/BattleInheritSkillUpgrade");
      var BIU = biuMod && (biuMod.default || biuMod.BattleInheritSkillUpgrade || biuMod);
      if (BIU && BIU.prototype && typeof BIU.prototype.ShowSkillUpgrade === "function" && !BIU.prototype.__lsSeqBannerHook) {
        var origBiuShow = BIU.prototype.ShowSkillUpgrade;
        BIU.prototype.ShowSkillUpgrade = function () {
          var selfWinI = this;
          var lblI = "";
          if (S.__seqPickInFlight && typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) {
            lblI = pickTitleLabel(S.rewardPickSlot, num(S.rewardPickStep) || 0, num(S.rewardPickTotal) || S.members.length, 7);
            S.rewardPickLabel = lblI;
          }
          updateSeqPickBanner(selfWinI, lblI);
          var rI = origBiuShow.apply(this, arguments);
          if (rI && typeof rI.then === "function") {
            return rI.then(function (rv) {
              updateSeqPickBanner(selfWinI, lblI);
              return rv;
            });
          }
          updateSeqPickBanner(selfWinI, lblI);
          return rI;
        };
        BIU.prototype.__lsSeqBannerHook = 1;
      }
    } catch (eWin) { log("squad hook choose windows fail " + eWin); }

    try {
      var bsMod = req("GamePlay/BattleBreedRun/BattleBreedRunBlessShopUtil") || req("Gameplay/BattleBreedRun/BattleBreedRunBlessShopUtil");
      var BSU = bsMod && bsMod.BattleBreedRunBlessShopUtil;
      var DSP = bsMod && bsMod.BattleChooseStrategyDataProvider;
      var SEQ_REWARD_TYPES = { 1: 1, 2: 1, 3: 1, 6: 1, 7: 1 };
      if (BSU && typeof BSU.InteractStrategyShopDevice === "function" && !BSU.__lsSeqInteractHook) {
        var origInteract = BSU.InteractStrategyShopDevice;
        BSU.InteractStrategyShopDevice = async function (needOpenDevice, deviceId) {
          if (!isJointBreedSquad() || !S.members || S.members.length <= 1 || S.__seqPickInFlight) {
            return await origInteract.apply(this, arguments);
          }
          var bbr = breedRunInst();
          var dun = currentServerBreedDungeon();
          var curM = curMember();
          if (!bbr || !dun || !curM || !bbr.dungeon || !dun.rewardInfo) {
            return await origInteract.apply(this, arguments);
          }
          var curSlot = S.active;
          var preSs = bbr.dungeon.rewardInfo && bbr.dungeon.rewardInfo.stageSelectRewards;
          var preRt = preSs ? num(preSs.rewardType) : 0;
          if (!needOpenDevice && preRt && !SEQ_REWARD_TYPES[preRt]) {
            return await origInteract.apply(this, arguments);
          }
          /* Cyclic pick order starting from the currently active slot (e.g. slot 1 -> 2>3>4>1). */
          var order = [];
          for (var si = 0; si < S.members.length; si++) {
            var cycSlot = (curSlot + si) % S.members.length;
            if (S.members[cycSlot] && S.members[cycSlot].fesActor) order.push(cycSlot);
          }
          if (order.length <= 1) return await origInteract.apply(this, arguments);

          var savedCounts = cloneRewardCounts(dun.rewardInfo.rewardCount);
          var P = req("Gen/pbdef");
          S.__seqPickInFlight = true;
          S.__seqHoldReward = true;
          S.__seqCaptureActive = true;
          S.__seqCapturedMeta = null;
          S.rewardPickSlot = curSlot;
          S.rewardPickStep = 0;
          S.rewardPickTotal = order.length;
          S.rewardPickLabel = pickTitleLabel(curSlot, 0, order.length, preRt || 1);
          S.__seqPickSeries = preSs ? resolveSeqPickSeries(bbr.currentRoom, bbr, preSs, dun) : 0;
          try {
            var res0 = await origInteract.apply(this, arguments);
            var meta = S.__seqCapturedMeta;
            S.__seqCaptureActive = false;
            if (!meta || !SEQ_REWARD_TYPES[meta.rewardType]) {
              return res0;
            }
            var rType = meta.rewardType;
            var resFa0 = (bbr.dungeon && bbr.dungeon.actorInfo && bbr.dungeon.actorInfo.fesActor && fesId(bbr.dungeon.actorInfo.fesActor) === curM.id)
              ? bbr.dungeon.actorInfo.fesActor
              : dun.FesActor;
            syncSeqPickedMember(curM, resFa0, rType);

            var ps0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf);
            var U = req("Core/Util");
            try { if (ps0 && ps0.BuffMgr && U && U.U) ps0.BuffMgr.AddBuff("BattleWinProtect", U.U.StringToFp("9999"), U.U.StringToFp("9"), 1); } catch (eBp0) { }

            var UIU = req("Core/UIUtil");
            var RU = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
            var BRD = req("GamePlay/BattleBreedRun/BattleBreedRunDefine");
            var bcpMod2 = req("Window/Battle/BattleChoosePotential");
            var BCP2 = bcpMod2 && (bcpMod2.default || bcpMod2.BattleChoosePotential || bcpMod2);
            var bcsMod2 = req("Window/Battle/BattleChooseStrategy");
            var BCS2 = bcsMod2 && (bcsMod2.default || bcsMod2.BattleChooseStrategy || bcsMod2);
            var biuMod2 = req("Window/Battle/BattleInheritSkillUpgrade");
            var BIU2 = biuMod2 && (biuMod2.default || biuMod2.BattleInheritSkillUpgrade || biuMod2);
            var chooseMode = BRD && BRD.EChooseStragetyMode ? BRD.EChooseStragetyMode.Breed : 1;
            var upCountUse = Math.max(1, num(meta.upCount || dun.__lsLastBlessUpCount || 1));

            for (var k = 1; k < order.length; k++) {
              var slot = order[k];
              var m = S.members[slot];
              if (!m || !m.fesActor) continue;
              S.rewardPickSlot = slot;
              S.rewardPickStep = k;
              S.rewardPickTotal = order.length;
              S.rewardPickLabel = pickTitleLabel(slot, k, order.length, rType);
              S.__seqPickSeries = meta.series || 0;
              dun.actorInfo.fesActor = m.fesActor;
              bbr.dungeon.actorInfo.fesActor = m.fesActor;
              try { setProjection(m.fesActor); } catch (ePjK) { }
              try { dun.ClearRecord(); } catch (eCl) { }
              try {
                if (P && P.STBreedDungeonStageSelectRewards) dun.rewardInfo.stageSelectRewards = P.STBreedDungeonStageSelectRewards.create();
              } catch (eCr) { }

              var ok = false;
              if (rType === 3) {
                ok = !!dun.refreshPotentialReward(false);
              } else if (rType === 6) {
                ok = typeof dun.refreshBlessUpReward === "function" ? !!dun.refreshBlessUpReward(upCountUse, false) : false;
              } else if (rType === 7) {
                ok = typeof dun.refreshInheritSkillReward === "function" ? !!dun.refreshInheritSkillReward() : false;
              } else {
                try {
                  var M2 = req("Misc");
                  if (!dun.rewardInfo.lastBlessWeight || Object.keys(dun.rewardInfo.lastBlessWeight).length === 0) {
                    dun.rewardInfo.lastBlessWeight = (M2 && M2.Misc && M2.Misc.blessRandomMisc && M2.Misc.blessRandomMisc.blessQualityWeight) || {};
                  }
                } catch (eLw) { }
                ok = !!(await dun.refreshBlessRewardAsync(meta.series || 0, false, !!meta.isBoss));
              }
              if (!ok) {
                if (rType === 3 || rType === 1 || rType === 2) grantSeqSkipFallback(dun, rType);
                continue;
              }
              if (dun.rewardInfo.stageSelectRewards) dun.rewardInfo.stageSelectRewards.fromDeviceId = meta.fromDeviceId || 0;
              bbr.dungeon.rewardInfo.stageSelectRewards = (U && U.U && typeof U.U.DeepCopy === "function")
                ? U.U.DeepCopy(dun.rewardInfo.stageSelectRewards)
                : dun.rewardInfo.stageSelectRewards;

              var prov = DSP ? new DSP() : {};
              prov.FuncGetShopStatus = function (w) { return BSU.GetBlessShopStatus(w.interactDeviceId); };
              prov.FuncRequestConfirmSelect = async function (_w, idx, skip) {
                return !(await RU.BattleBreedRunUtil.RequestSelectBlessReward(idx, bbr.dungeon.rewardInfo.stageSelectRewards.rewardType, skip));
              };
              if (rType === 3 && BCP2 && UIU && UIU.default) {
                var wPot = UIU.default.AcquireWindow(BCP2);
                wPot.ShopDataSrc = prov;
                wPot.OnPlayerPotentialGainFx = BSU.PlayerPotentialGainFxDefault;
                await wPot.SetContent(bbr.dungeon.rewardInfo.stageSelectRewards, m.fesActor, chooseMode);
                await wPot.WaitSelectConfirm();
                wPot.ExitShop();
              } else if (rType === 7 && BIU2 && UIU && UIU.default) {
                var wInh = UIU.default.AcquireWindow(BIU2);
                wInh.ShopDataSrc = prov;
                wInh.ShowSkillUpgrade(bbr.dungeon.rewardInfo.stageSelectRewards, m.fesActor);
                await wInh.WaitSelectConfirm();
                wInh.ExitShop();
              } else if ((rType === 1 || rType === 2 || rType === 6) && BCS2 && UIU && UIU.default) {
                var wStr = UIU.default.AcquireWindow(BCS2);
                wStr.ShopDataSrc = prov;
                wStr.SetContent(bbr.dungeon.rewardInfo.stageSelectRewards, m.fesActor, chooseMode);
                await wStr.WaitSelectConfirm();
                wStr.ExitShop();
              } else {
                log("seq pick skip: UIUtil or choose window missing slot=" + slot + " rt=" + rType);
                try { if (P && P.STBreedDungeonStageSelectRewards) dun.rewardInfo.stageSelectRewards = P.STBreedDungeonStageSelectRewards.create(); } catch (eC0) { }
                continue;
              }
              var resFaK = (bbr.dungeon && bbr.dungeon.actorInfo && bbr.dungeon.actorInfo.fesActor && fesId(bbr.dungeon.actorInfo.fesActor) === m.id)
                ? bbr.dungeon.actorInfo.fesActor
                : dun.FesActor;
              syncSeqPickedMember(m, resFaK, rType);
            }
            return res0;
          } finally {
            S.__seqHoldReward = false;
            S.__seqCaptureActive = false;
            S.__seqCapturedMeta = null;
            S.rewardPickSlot = -1;
            S.rewardPickStep = 0;
            S.rewardPickTotal = 0;
            S.rewardPickLabel = "";
            S.__seqPickSeries = 0;
            try {
              dun.actorInfo.fesActor = curM.fesActor;
              bbr.dungeon.actorInfo.fesActor = curM.fesActor;
              setProjection(curM.fesActor);
            } catch (eRs0) { }
            try {
              var rem = dun.rewardInfo && dun.rewardInfo.stageSelectRewards && dun.rewardInfo.stageSelectRewards.rewards;
              if (rem && rem.length > 0 && P && P.STBreedDungeonStageSelectRewards) {
                dun.rewardInfo.stageSelectRewards = P.STBreedDungeonStageSelectRewards.create();
              }
            } catch (eClr) { }
            try {
              await dun.checkRewardAsync();
              var U2 = req("Core/Util");
              bbr.dungeon.rewardInfo.stageSelectRewards = (U2 && U2.U && typeof U2.U.DeepCopy === "function")
                ? U2.U.DeepCopy(dun.rewardInfo.stageSelectRewards)
                : dun.rewardInfo.stageSelectRewards;
            } catch (eCk) {
              restoreRewardCounts(dun, savedCounts);
            }
            try {
              if (curM.idx === S.active && curM.actor) {
                potFixAll(curM.fesActor, "seq-done");
                curM.trigBuilt = "";
                buildTriggers(curM, "seq-done", "seq-done");
                try { ensureBurstTrigger(curM, "seq-done"); } catch (eEbD) { }
                syncMemberBlessTriggers(curM, "seq-done");
                spPaint(curM, "seq-done");
                try {
                  var uimSeq = BJ.Instance && BJ.Instance.UIMain;
                  if (uimSeq && uimSeq.ShowPlayerStatus) uimSeq.ShowPlayerStatus(curM.actor);
                } catch (eUim) { }
              }
            } catch (eTr) { log("seq-done refresh EXC " + eTr); }
            try { refreshBlessHudList(); } catch (eBh) { }
            try { if (BJ.Instance && BJ.Instance.BreedUI && typeof BJ.Instance.BreedUI.TotalUpdate === "function") BJ.Instance.BreedUI.TotalUpdate(true); } catch (eTu) { }
            try {
              var psEnd = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf);
              if (psEnd && psEnd.BuffMgr) psEnd.BuffMgr.Remove("BattleWinProtect");
              if (curM.actor && curM.actor.BuffMgr) curM.actor.BuffMgr.Remove("BattleWinProtect");
            } catch (eBp1) { }
            try { persistActiveRun(bbr.dungeon, S.members.map(function (x) { return x.id; })); } catch (ePs) { }
            S.__seqPickInFlight = false;
          }
        };
        BSU.__lsSeqInteractHook = 1;
      }
      try {
        var BD2 = req("Server/Model/BreedDungeon");
        var MB2 = BD2 && (BD2.ModelBreedDungeon || (BD2.default && BD2.default.ModelBreedDungeon));
        var bp2 = MB2 && MB2.prototype;
        if (bp2 && typeof bp2.BreedDungeonBalance === "function" && !bp2.__lsAll4BalanceHook) {
          var origBalance = bp2.BreedDungeonBalance;
          bp2.BreedDungeonBalance = function (sReq, rRes) {
            var snap = null, preDevices = [], hasInhSw = false, isMultiPre = false;
            try { isMultiPre = !!this.IsMulti; } catch (eIm) { isMultiPre = false; }
            try {
              if (!sReq || !sReq.manualQuit) {
                var cSnap = this.__lsSettlementSnap || S.__lsSettlementSnap;
                if (cSnap && (cSnap.serverDungeon === this || cSnap.dungeon === this || !cSnap.serverDungeon)) snap = cSnap;
                if (this.randomInfo && this.randomInfo.usedAttrToResDevices) {
                  preDevices = cloneFesJsonSafe(this.randomInfo.usedAttrToResDevices) || [];
                }
                var P0 = req("Gen/pbdef");
                var inhFn = P0 && P0.EBreedDungeonFunction ? P0.EBreedDungeonFunction.InheritSwitch : 0;
                if (inhFn && typeof this.dungeonFunctions === "function") {
                  hasInhSw = (this.dungeonFunctions(inhFn) || []).length > 0;
                }
              }
            } catch (ePreB) { }
            var ret = origBalance.apply(this, arguments);
            try {
              ensureBattleFinishHook();
              if (snap && (!sReq || !sReq.manualQuit) && !isMultiPre && ret && ret.success !== false &&
                  rRes && rRes.fesActor && snap.members && snap.members.length > 1) {
                var saved = finalizeAllSquadFesActors(rRes, snap, preDevices, hasInhSw);
                if (saved && saved.length) log("breed balance saved extra fesActors: " + saved.join(","));
                var blkDoneDun = (snap && snap.dungeon) || currentRunDungeon() || S.intentRunDungeon;
                if (blkDoneDun) S.persistBlockedDungeon = blkDoneDun;
                this.__lsSettlementSnap = null;
                S.__lsSettlementSnap = null;
              } else if (sReq && sReq.manualQuit) {
                var blkQuitDun = (snap && snap.dungeon) || currentRunDungeon() || S.intentRunDungeon;
                if (blkQuitDun) S.persistBlockedDungeon = blkQuitDun;
                this.__lsSettlementSnap = null;
                S.__lsSettlementSnap = null;
              }
            } catch (ePostB) { log("breed balance extra fesActors EXC " + ePostB); }
            return ret;
          };
          bp2.__lsAll4BalanceHook = 1;
        }
        if (bp2 && typeof bp2.SetDeadStatus === "function" && !bp2.__lsSnapDeadHook) {
          var origSetDead = bp2.SetDeadStatus;
          bp2.SetDeadStatus = function () {
            try { saveSettlementSnapshot("set-dead-status"); } catch (eSd) { }
            return origSetDead.apply(this, arguments);
          };
          bp2.__lsSnapDeadHook = 1;
        }
      } catch (eBalH) { log("squad hook BreedDungeonBalance fail " + eBalH); }

      try {
        var bnrMod = req("GamePlay/BattleResult/BattleResultNetWorkHandler");
        var BNR = bnrMod && (bnrMod.default || bnrMod);
        if (BNR && typeof BNR.SendBreedEnd === "function" && !BNR.__lsSnapSendHook) {
          var origSendEnd = BNR.SendBreedEnd;
          BNR.SendBreedEnd = function () {
            try { saveSettlementSnapshot("send-breed-end"); } catch (eSe) { }
            return origSendEnd.apply(this, arguments);
          };
          BNR.__lsSnapSendHook = 1;
        }
      } catch (eBnr) { }

        try {
          var bBreedMod = req("GamePlay/Battle/BattleBreed");
          var BBCls = bBreedMod && (bBreedMod.default || bBreedMod.BattleBreed || bBreedMod);
          if (BBCls && BBCls.prototype && typeof BBCls.prototype.applySanBuffs === "function" && !BBCls.prototype.__lsSanSyncHook) {
            var origApplySan = BBCls.prototype.applySanBuffs;
            BBCls.prototype.applySanBuffs = function () {
              var r = origApplySan.apply(this, arguments);
              try { syncAllMembersSanBuffs("apply-san"); } catch (eSa) { }
              return r;
            };
            BBCls.prototype.__lsSanSyncHook = 1;
          }
        } catch (eBbSan) { }

        try { ensurePdAssistantScoreHook(); } catch (ePdaSc) { }
        try { ensureBattleFinishHook(); } catch (eBfh0) { }
      } catch (eBsu) { log("squad hook BlessShopUtil fail " + eBsu); }
      try { installBreedVictoryHooks(); } catch (eBvh0) { }
  }
  function getAllDbFesActorsList(DBF) {
    var out = [];
    if (!DBF || typeof DBF.Values !== "function") return out;
    try {
      var vals = DBF.Values();
      if (Array.isArray(vals)) return vals.slice();
      if (vals && typeof vals.forEach === "function") { vals.forEach(function (v) { if (v) out.push(v); }); return out; }
      if (vals && typeof vals.Count === "number" && typeof vals.get_Item === "function") {
        for (var i = 0; i < vals.Count; i++) { var it = vals.get_Item(i); if (it) out.push(it); }
        return out;
      }
      if (vals && typeof vals[Symbol.iterator] === "function") {
        for (var x of vals) { if (x) out.push(x); }
      }
    } catch (eV) { }
    return out;
  }
  function deleteFesActorEverywhere(uid) {
    return new Promise(function (resolve) {
      var u = num(uid);
      if (!(u > 0)) { resolve(false); return; }
      try {
        if (Array.isArray(S.__lsPendingNewFesUids)) {
          S.__lsPendingNewFesUids = S.__lsPendingNewFesUids.filter(function (x) { return num(x) !== u; });
        }
      } catch (ePn) { }
      try {
        var AU = (req("Core/ActorUtil") || {}).default;
        var RCmod = req("Core/ResourceChange");
        var RCU = RCmod && RCmod.RC;
        var RUmod = req("Core/ResourceUtil");
        var RU = RUmod && RUmod.ResourceUtil;
        var WUM = req("Core/WindowUtil");
        var WU = WUM && (WUM.default || WUM);
        var UtilU = (req("Core/Util") || {}).U;
        if (AU && typeof AU.DeleteFesActorAsync === "function") {
          Promise.resolve(AU.DeleteFesActorAsync([u], function (res) {
            try {
              if (res && res.resChange && res.resChange.list && RCU && RU && WU && UtilU) {
                var r0 = RCU.UpdateChanges(res.resChange.list)[0].real[0];
                if (r0) {
                  var rs = RU.GetResourceString(r0);
                  WU.QueueMessages(UtilU.GetLocale("BattleFinish_DelFactorReturn", rs + " x " + r0.count));
                }
              }
            } catch (eMsg) { }
          })).then(function () { resolve(true); }, function () { resolve(false); });
          return;
        }
        if (AU && typeof AU.DeleteFesActor === "function") {
          var done = false;
          AU.DeleteFesActor([u], function (res) {
            done = true;
            try {
              if (res && res.resChange && res.resChange.list && RCU && RU && WU && UtilU) {
                var r0 = RCU.UpdateChanges(res.resChange.list)[0].real[0];
                if (r0) {
                  var rs = RU.GetResourceString(r0);
                  WU.QueueMessages(UtilU.GetLocale("BattleFinish_DelFactorReturn", rs + " x " + r0.count));
                }
              }
            } catch (eMsg2) { }
            resolve(true);
          }, function () { if (!done) { done = true; resolve(false); } });
          return;
        }
      } catch (eDelA) { }
      try {
        var MP = req("Server/Model/Player")?.ModelPlayer?.Instance;
        if (MP && typeof MP.DelFesActor === "function") MP.DelFesActor(u);
      } catch (eMpD) { }
      try {
        var DBF = req("DataBinding")?.DB?.FesActor;
        if (DBF && typeof DBF.DeleteData === "function") DBF.DeleteData(u);
      } catch (eDbD) { }
      resolve(true);
    });
  }
  function buildCappedGridOrder(gridActors, cap) {
    var order = [];
    var haveMap = {};
    for (var i = 0; i < gridActors.length; i++) {
      var ga = gridActors[i];
      var gu = ga && ga.server ? num(ga.server.uid) : 0;
      if (gu > 0) haveMap[gu] = 1;
    }
    var curList = null;
    try {
      var DBM = req("DataBinding");
      curList = DBM && DBM.DB && DBM.DB.ClientCustomData && DBM.DB.ClientCustomData.Value &&
        DBM.DB.ClientCustomData.Value.fesActorOrderList;
    } catch (eCl) { curList = null; }
    var lim = cap > 0 ? cap : gridActors.length;
    var used = {};
    for (var j = 0; j < lim; j++) {
      var oldU = (curList && j < curList.length) ? num(curList[j]) : 0;
      if (oldU > 0 && haveMap[oldU] && !used[oldU]) {
        order.push(oldU);
        used[oldU] = 1;
      } else {
        order.push(0);
      }
    }
    for (var k = 0; k < gridActors.length; k++) {
      var gu2 = gridActors[k] && gridActors[k].server ? num(gridActors[k].server.uid) : 0;
      if (!(gu2 > 0) || used[gu2]) continue;
      used[gu2] = 1;
      var zIdx = order.indexOf(0);
      if (zIdx >= 0) order[zIdx] = gu2;
      else order.push(gu2);
    }
    return order;
  }
  function syncOrderSlotAfterReplace(oldUid, newActor) {
    try {
      var DBM = req("DataBinding");
      var DB = DBM && DBM.DB;
      var UtilU = (req("Core/Util") || {}).U;
      var newUid = newActor && newActor.server ? num(newActor.server.uid) : 0;
      var oldU = num(oldUid);
      if (DB && DB.FesSelection && DB.FesSelection.FesActorOrderMap) {
        var map = DB.FesSelection.FesActorOrderMap;
        var keys = typeof map.Keys === "function" ? map.Keys() : [];
        for (var k of keys) {
          var d = map.GetData(k);
          if (d && d.server && num(d.server.uid) === oldU) {
            var cp = (UtilU && typeof UtilU.DeepCopyObj === "function") ? UtilU.DeepCopyObj(newActor) : newActor;
            map.SetData(k, cp);
            break;
          }
        }
      }
      if (UtilU && typeof UtilU.SetClientData === "function" && DB && DB.ClientCustomData && DB.ClientCustomData.Value) {
        UtilU.SetClientData(function (cd) {
          if (!cd || !Array.isArray(cd.fesActorOrderList)) return;
          var pos = cd.fesActorOrderList.indexOf(oldU);
          if (pos >= 0 && newUid > 0) cd.fesActorOrderList[pos] = newUid;
        });
      }
    } catch (eSo) { }
  }
  function queueOverflowTip(ctx, incoming) {
    try {
      var WUM = req("Core/WindowUtil");
      var WU = WUM && (WUM.default || WUM);
      if (!WU || typeof WU.QueueMessages !== "function") return;
      var hid = incoming && incoming.server ? num(incoming.server.id) : 0;
      var hName = hid > 0 ? heroDisplayNameOf(hid) : "?";
      var tot = Math.max(1, num(ctx && ctx.initialExcess) || 1);
      var stp = Math.min(tot, Math.max(1, num(ctx && ctx.step) || 1));
      var lg = detectLang();
      var msg = "";
      if (lg === "chs") msg = "\u6570\u636e\u4f53\u4ed3\u5e93\u5df2\u6ee1\uff0c\u8bf7\u9009\u62e9\u66ff\u6362\u6216\u653e\u5f03\u3010" + hName + "\u3011 (" + stp + "/" + tot + ")";
      else if (lg === "cht") msg = "\u6578\u64da\u9ad4\u5009\u5eab\u5df2\u6eff\uff0c\u8acb\u9078\u64c7\u66ff\u63db\u6216\u653e\u68c4\u3010" + hName + "\u3011 (" + stp + "/" + tot + ")";
      else if (lg === "jpn") msg = "\u30c7\u30fc\u30bf\u4f53\u4fdd\u7ba1\u67a0\u304c\u4e0a\u9650\u3067\u3059\u3002\u3010" + hName + "\u3011\u306e\u5165\u308c\u66ff\u3048/\u7834\u68c4\u3092\u9078\u629e (" + stp + "/" + tot + ")";
      else if (lg === "kor") msg = "\uc774\ubcf4\ud0c0\uc785 \uc800\uc7a5 \uacf5\uac04\uc774 \uac00\ub4dd \ucc3c\uc2b5\ub2c8\ub2e4. [" + hName + "] \uad50\uccb4 \ub610\ub294 \ud3d0\uae30 (" + stp + "/" + tot + ")";
      else msg = "Evotype storage full: choose a slot to replace or discard [" + hName + "] (" + stp + "/" + tot + ")";
      WU.QueueMessages(msg);
    } catch (eQt) { }
  }
  function ensurePdAssistantScoreHook() {
    try {
      var pdaMod = req("Window/PDAssistant");
      var BIS = pdaMod && pdaMod.BattleInfoStatistics;
      if (BIS && BIS.prototype && typeof BIS.prototype.showSingleBreed === "function" && !BIS.prototype.__lsAvgScoreHook) {
        var origShowSingleBreed = BIS.prototype.showSingleBreed;
        BIS.prototype.showSingleBreed = function () {
          var r = origShowSingleBreed.apply(this, arguments);
          try {
            if (isJointBreedSquad() && S.members && S.members.length > 0 && this.R && this.R.CurScore && typeof this.R.CurScore.TextAuto === "function") {
              var avgScore = calcJointSquadAvgScore();
              this.R.CurScore.TextAuto(typeof this.safeNumberStr === "function" ? this.safeNumberStr(avgScore) : String(avgScore).padStart(2, "0"));
              log("pda showSingleBreed avg=" + avgScore + " members=" + S.members.length);
            }
          } catch (eSc) { log("pda showSingleBreed EXC " + eSc); }
          return r;
        };
        BIS.prototype.__lsAvgScoreHook = 1;
        log("hook: PDAssistant.BattleInfoStatistics.showSingleBreed patched");
      }
    } catch (ePdaSc) { log("hook PDAssistant fail " + ePdaSc); }
  }
  function ensureBattleFinishHook() {
    try {
      var bruFinMod = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
      var BRUFin = bruFinMod && (bruFinMod.BattleBreedRunUtil || bruFinMod.default || bruFinMod);
      if (BRUFin && typeof BRUFin.ShowBreedResult === "function" && !BRUFin.__lsPreFinishHook) {
        var origShowBreedRes = BRUFin.ShowBreedResult;
        BRUFin.ShowBreedResult = async function () {
          try { if (!S.__lsSettlementSnap) saveSettlementSnapshot("show-breed-result"); } catch (eSsPre) { }
          try { ensureBattleFinishHook(); } catch (eBfPre) { }
          return await origShowBreedRes.apply(this, arguments);
        };
        BRUFin.__lsPreFinishHook = 1;
      }
      var resUtilMod = req("GamePlay/BattleResult/BattleResultUtil");
      var RUFin = resUtilMod && (resUtilMod.default || resUtilMod.BattleResultUtil || resUtilMod);
      if (RUFin && typeof RUFin.OnBreedQuitNormal === "function" && !RUFin.__lsPreFinishHook) {
        var origBreedQuitNorm = RUFin.OnBreedQuitNormal;
        RUFin.OnBreedQuitNormal = async function () {
          try { ensureBattleFinishHook(); } catch (eBfQn) { }
          return await origBreedQuitNorm.apply(this, arguments);
        };
        RUFin.__lsPreFinishHook = 1;
      }
    } catch (ePreFinH) { }
    try {
      var bcibMod = req("Window/Battle/BattleChooseInheritBless") || req("Window/Battle/BattleChooseInheritBless_mobile");
      var BCIB = bcibMod && (bcibMod.default || bcibMod);
      if (BCIB && BCIB.prototype && typeof BCIB.prototype.SetData === "function" && !BCIB.prototype.__lsInheritBannerHook) {
        var origBcibSet = BCIB.prototype.SetData;
        BCIB.prototype.SetData = function () {
          var r = origBcibSet.apply(this, arguments);
          try {
            if (S.__lsInheritPickLabel) updateSeqPickBanner(this, S.__lsInheritPickLabel);
            else updateSeqPickBanner(this, "");
          } catch (eUb) { }
          return r;
        };
        BCIB.prototype.__lsInheritBannerHook = 1;
      }
      var bcibMobMod = req("Window/Battle/BattleChooseInheritBless_mobile");
      var BCIBM = bcibMobMod && (bcibMobMod.default || bcibMobMod);
      if (BCIBM && BCIBM.prototype && typeof BCIBM.prototype.SetData === "function" && !BCIBM.prototype.__lsInheritBannerHook) {
        var origBcibMobSet = BCIBM.prototype.SetData;
        BCIBM.prototype.SetData = function () {
          var r = origBcibMobSet.apply(this, arguments);
          try {
            if (S.__lsInheritPickLabel) updateSeqPickBanner(this, S.__lsInheritPickLabel);
            else updateSeqPickBanner(this, "");
          } catch (eUbm) { }
          return r;
        };
        BCIBM.prototype.__lsInheritBannerHook = 1;
      }
    } catch (eBcib) { }
    try {
      var buiMod = req("Window/Battle/BattleUIFinish");
      var BUIF = buiMod && (buiMod.default || buiMod);
      if (BUIF && BUIF.prototype && typeof BUIF.prototype.inheritBlessSkill === "function" && !BUIF.prototype.__lsInheritAll4Hook) {
        var origInherit = BUIF.prototype.inheritBlessSkill;
        BUIF.prototype.inheritBlessSkill = async function (bDataArg, mainFesArg) {
          var res0 = await origInherit.apply(this, arguments);
          try {
            var dun = currentServerBreedDungeon();
            var snap = (dun && dun.__lsSettlementSnap) || S.__lsSettlementSnap;
            if (!dun || !dun.actorInfo || !snap || !snap.members || snap.members.length <= 1) {
              log("inheritBlessSkill all4 skip reason=" + (!dun ? "no-dun" : (!dun.actorInfo ? "no-actorInfo" : (!snap ? "no-snap" : "members<=1"))));
              return res0;
            }
            var mainAid = num((mainFesArg && mainFesArg.id) || (dun.FesActor && dun.FesActor.id));
            var FA = FAUtil();
            var P0 = req("Gen/pbdef");
            var MP = null;
            try { MP = req("Server/Model/Player")?.ModelPlayer?.Instance; } catch (eMp0) { MP = null; }
            var XU = null;
            try {
              var xuMod = req("Server/Module/XlsxUtils") || req("Gen/XlsxUtils");
              XU = xuMod && (xuMod.XlsxUtils || xuMod.default || xuMod);
            } catch (eXu0) { XU = null; }
            var bnrMod = req("GamePlay/BattleResult/BattleResultNetWorkHandler");
            var BNR = bnrMod && (bnrMod.default || bnrMod);
            var bruMod = req("GamePlay/BattleResult/BattleResultUtil");
            var BRU = bruMod && (bruMod.BattleResultUtil || bruMod.default || bruMod);
            if (!BRU || typeof BRU.OpenBattleChooseInheritBless !== "function") {
              var bruAlt = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
              var altObj = bruAlt && (bruAlt.BattleBreedRunUtil || bruAlt.default || bruAlt);
              if (altObj && typeof altObj.OpenBattleChooseInheritBless === "function") BRU = altObj;
            }
            var dbMod = req("DataBinding");
            var DBF = dbMod && dbMod.DB && dbMod.DB.FesActor;
            var uiMod = req("Core/UIUtil");
            var UIU2 = uiMod && uiMod.default;
            var bbr = breedRunInst();
            if (!FA || !MP || !BNR || !BRU || typeof BNR.GetInheritBlessInBreed !== "function" ||
                typeof BNR.SelectInheritBless !== "function" || typeof BRU.OpenBattleChooseInheritBless !== "function") {
              log("inheritBlessSkill all4 skip reason=missing-dep FA=" + !!FA + " MP=" + !!MP + " BNR=" + !!BNR + " BRU=" + !!BRU +
                  " openFn=" + !!(BRU && typeof BRU.OpenBattleChooseInheritBless === "function"));
              return res0;
            }
            var startPos = 0;
            for (var si = 0; si < snap.members.length; si++) {
              if (snap.members[si] && num(snap.members[si].id) === mainAid) { startPos = si; break; }
            }
            if (res0 && res0.delActor && snap.members[startPos]) {
              snap.members[startPos].discarded = true;
              try {
                var mainDu = num((mainFesArg && mainFesArg.uid) || (dun.FesActor && dun.FesActor.uid));
                if (mainDu > 0 && Array.isArray(S.__lsPendingNewFesUids)) {
                  S.__lsPendingNewFesUids = S.__lsPendingNewFesUids.filter(function (x) { return num(x) !== mainDu; });
                }
              } catch (eMd) { }
            }
            var queue = [];
            for (var off = 1; off < snap.members.length; off++) {
              var sm = snap.members[(startPos + off) % snap.members.length];
              if (!sm || !sm.fesActor || num(sm.id) === mainAid || sm.discarded) continue;
              if (!sm.fesActor.blesses || !sm.fesActor.blesses.length) continue;
              queue.push(sm);
            }
            if (!queue.length) {
              try {
                log("inheritBlessSkill all4 skip reason=no-member-blesses main=" + mainAid + " members=[" + snap.members.map(function (m0) {
                  return (m0 ? m0.id : "?") + ":bl=" + (m0 && m0.fesActor && m0.fesActor.blesses ? m0.fesActor.blesses.length : -1) + (m0 && m0.discarded ? "(disc)" : "");
                }).join(",") + "]");
              } catch (eQl) { }
              return res0;
            }

            var baseRefreshCnt = 0;
            try {
              var refFnType = P0 && P0.EBreedDungeonFunction ? P0.EBreedDungeonFunction.RefreshInheritBless : 0;
              if (refFnType && typeof dun.dungeonFunctions === "function") {
                var heatNow = (dun.baseInfo && num(dun.baseInfo.heat)) || 0;
                (dun.dungeonFunctions(refFnType) || []).forEach(function (rf) {
                  if (!rf || !rf.inheritBlessAdd) return;
                  baseRefreshCnt += num(rf.inheritBlessAdd.value) || 0;
                  var hd = num(rf.inheritBlessAdd.heatDynamicDenominator) || 0;
                  if (hd !== 0) baseRefreshCnt += Math.floor(heatNow / hd);
                });
              }
            } catch (eRfc) { baseRefreshCnt = 0; }

            var origDunFa = dun.actorInfo.fesActor;
            var origBbrFa = (bbr && bbr.dungeon && bbr.dungeon.actorInfo) ? bbr.dungeon.actorInfo.fesActor : null;
            var totalSteps = queue.length + 1;
            log("inheritBlessSkill all4 start main=" + mainAid + " queue=" + queue.map(function (q) { return q.id; }).join(",") + " xu=" + !!XU);
            try {
              if (UIU2 && typeof UIU2.SetUIActionLock === "function") UIU2.SetUIActionLock(false);
            } catch (eUl0) { }
            try {
              for (var qi = 0; qi < queue.length; qi++) {
                var tm = queue[qi];
                var tfa = tm.fesActor;
                if (!tfa.blesses) tfa.blesses = [];
                if (!tfa.potentials) tfa.potentials = [];
                if (!tfa.talents) tfa.talents = [];
                if (!tfa.skills) tfa.skills = [];
                try {
                  var srInh = snap.sharedRes || S.sharedRes;
                  if (srInh && typeof FA.SetFesActorAttrByType === "function") {
                    if (srInh.baseFlaskMax > 0) FA.SetFesActorAttrByType(tfa, 92, srInh.baseFlaskMax);
                    FA.SetFesActorAttrByType(tfa, 97, srInh.flaskUsed || 0, true);
                    FA.SetFesActorAttrByType(tfa, 99, srInh.extraFlask || 0, true);
                  }
                } catch (eSrI) { }
                tfa.inheritBlesses = tfa.inheritBlesses || [];
                var prevInherit = tfa.inheritBlesses.length || 0;
                var sc = 0;
                try {
                  sc = typeof FA.CalcFesActorScore === "function" ? FA.CalcFesActorScore(tfa) : (num(tfa.score) || 0);
                } catch (eSc0) { sc = num(tfa.score) || 0; }
                var maxInh = (XU && typeof XU.GetInheritBlessCountByBreedScore === "function")
                  ? Math.min(num(XU.GetInheritBlessCountByBreedScore(sc)) || 0, (tfa.blesses || []).length)
                  : ((tfa.blesses && tfa.blesses.length) ? 1 : 0);
                log("inheritBlessSkill all4 check slot=" + tm.idx + " id=" + tm.id + " sc=" + sc + " blesses=" + tfa.blesses.length + " prev=" + prevInherit + " maxInh=" + maxInh);
                if (prevInherit >= maxInh) continue;

                if (!tm.__assignedUid && typeof MP.NextFesUid === "function") {
                  tm.__assignedUid = MP.NextFesUid();
                }
                if (tm.__assignedUid) tfa.uid = tm.__assignedUid;
                tfa.inheritBlessRandomList = tfa.inheritBlessRandomList || [];
                if (typeof tfa.inheritBlessCanRefreshCount !== "number") {
                  tfa.inheritBlessCanRefreshCount = baseRefreshCnt;
                }

                dun.actorInfo.fesActor = tfa;
                if (bbr && bbr.dungeon && bbr.dungeon.actorInfo) bbr.dungeon.actorInfo.fesActor = tfa;

                var hName = heroDisplayNameOf(num(tm.id));
                var lgInh = detectLang();
                var stInh = (qi + 2) + "/" + totalSteps;
                if (lgInh === "chs") S.__lsInheritPickLabel = "\u6b63\u5728\u4e3a\u3010" + hName + "\u3011\u9009\u62e9\u4f20\u627f\u6280 (" + stInh + ")";
                else if (lgInh === "cht") S.__lsInheritPickLabel = "\u6b63\u5728\u70ba\u3010" + hName + "\u3011\u9078\u64c7\u50b3\u627f\u6280 (" + stInh + ")";
                else if (lgInh === "jpn") S.__lsInheritPickLabel = hName + " \u306e\u7d99\u627f\u30b9\u30ad\u30eb\u3092\u9078\u629e\u4e2d (" + stInh + ")";
                else if (lgInh === "kor") S.__lsInheritPickLabel = hName + " \uacc4\uc2b9 \uc2a4\ud0ac \uc120\ud0dd \uc911 (" + stInh + ")";
                else S.__lsInheritPickLabel = "Selecting Legacy Skill for [" + hName + "] (" + stInh + ")";
                var dataK = await BNR.GetInheritBlessInBreed(0, false);
                while (((tfa.inheritBlesses && tfa.inheritBlesses.length) || 0) < maxInh &&
                       dataK && dataK.Blesses && dataK.Blesses.length > 0) {
                  try {
                    if (UIU2 && typeof UIU2.SetUIActionLock === "function") UIU2.SetUIActionLock(false);
                  } catch (eUl1) { }
                  var selK = await BRU.OpenBattleChooseInheritBless(dataK);
                  if (selK && selK.shouldExit) {
                    tm.discarded = true;
                    await deleteFesActorEverywhere(tfa.uid);
                    break;
                  }
                  var nextOpts = await BNR.SelectInheritBless(dataK.BattleMode, selK ? selK.selIndex : 0);
                  dataK.Blesses = nextOpts;
                  dataK.refreshCount = (selK && selK.resData) ? selK.resData.refreshCount : 0;
                }
                log("inheritBlessSkill all4 slot=" + tm.idx + " id=" + tm.id + " picked=" + ((tfa.inheritBlesses && tfa.inheritBlesses.length) || 0) + "/" + maxInh + " disc=" + (tm.discarded ? 1 : 0));
              }
            } finally {
              S.__lsInheritPickLabel = "";
              try { dun.actorInfo.fesActor = origDunFa; } catch (eRf1) { }
              try { if (bbr && bbr.dungeon && bbr.dungeon.actorInfo && origBbrFa) bbr.dungeon.actorInfo.fesActor = origBbrFa; } catch (eRf2) { }
            }
          } catch (eInhAll) { log("inheritBlessSkill all4 EXC " + eInhAll); }
          return res0;
        };
        BUIF.prototype.__lsInheritAll4Hook = 1;
        log("hook: BattleUIFinish.inheritBlessSkill patched");
      }
      if (BUIF && BUIF.prototype && typeof BUIF.prototype.trySaveFesActorAndQuit === "function" && !BUIF.prototype.__lsSaveAllLoopHook) {
        var RplMod = req("Window/ReplaceOrDeleteOutLimitFesActor");
        var RplCls = RplMod && (RplMod.default || RplMod);
        if (RplCls && RplCls.prototype && !RplCls.prototype.__lsOverflowSafeHook) {
          var origRplInit = RplCls.prototype.InitShow;
          var origRplConfirm = RplCls.prototype.OnBtnConfirm;
          var origRplDelete = RplCls.prototype.OnBtnDelete;
          var origRplTouchConfirm = RplCls.prototype.OnTouchConfirm;
          var origRplTouchDelete = RplCls.prototype.OnTouchDelete;
          var origRplFesDel = RplCls.prototype.OnFesActorDelete;

          RplCls.prototype.InitShow = function () {
            try {
              var DBM = req("DataBinding");
              var DB = DBM && DBM.DB;
              var DBF = DB && DB.FesActor;
              var AU = (req("Core/ActorUtil") || {}).default;
              var UIU = (req("Core/UIUtil") || {}).default;
              var all = getAllDbFesActorsList(DBF);
              var cap = (AU && num(AU.UnlockedFesActorCount) > 0) ? num(AU.UnlockedFesActorCount) : all.length;
              var ctx = S.__lsOverflowCtx;
              if (ctx && all.length > cap && AU && DB && DB.FesSelection) {
                var excess = all.length - cap;
                var byUid = {};
                for (var ai = 0; ai < all.length; ai++) {
                  var au0 = all[ai] && all[ai].server ? num(all[ai].server.uid) : 0;
                  if (au0 > 0) byUid[au0] = all[ai];
                }
                var cands = [];
                var candSeen = {};
                for (var pi = 0; pi < (ctx.newUids ? ctx.newUids.length : 0); pi++) {
                  var pu0 = num(ctx.newUids[pi]);
                  if (pu0 > 0 && byUid[pu0] && !ctx.handled[pu0] && !candSeen[pu0]) {
                    candSeen[pu0] = 1;
                    cands.push(byUid[pu0]);
                  }
                }
                if (!cands.length) {
                  var descAll = all.slice().sort(function (a, b) {
                    return num(b && b.server && b.server.uid) - num(a && a.server && a.server.uid);
                  });
                  for (var di = 0; di < descAll.length; di++) {
                    var du0 = descAll[di] && descAll[di].server ? num(descAll[di].server.uid) : 0;
                    if (du0 > 0 && !ctx.handled[du0] && !candSeen[du0]) {
                      candSeen[du0] = 1;
                      cands.push(descAll[di]);
                    }
                  }
                }
                if (!cands.length && all.length > 0) {
                  var hi = all.reduce(function (best, cur) {
                    return (!best || num(cur && cur.server && cur.server.uid) > num(best && best.server && best.server.uid)) ? cur : best;
                  }, null);
                  if (hi) cands.push(hi);
                }
                var heldCount = Math.min(cands.length, Math.max(1, excess));
                var heldList = (cands.length > heldCount) ? cands.slice(cands.length - heldCount) : cands.slice(0, heldCount);
                var heldSet = {};
                for (var hi2 = 0; hi2 < heldList.length; hi2++) {
                  var hu = heldList[hi2] && heldList[hi2].server ? num(heldList[hi2].server.uid) : 0;
                  if (hu > 0) heldSet[hu] = 1;
                }
                var gridActors = all.filter(function (x) {
                  var xu = x && x.server ? num(x.server.uid) : 0;
                  return !heldSet[xu];
                });
                var incoming = heldList[0] || cands[0];
                if (incoming && gridActors.length > 0) {
                  if (!ctx.initialExcess) ctx.initialExcess = excess;
                  ctx.step = (ctx.step | 0) + 1;
                  this.m_incomingFesActor = incoming;
                  DB.FesSelection.LockedActorUids.Value = new Set();
                  DB.FesSelection.LockedActorIds.Value = new Set();
                  var gridOrder = buildCappedGridOrder(gridActors, cap);
                  var defUid = (gridOrder.find(function (u) { return u > 0; })) || num(gridActors[0].server.uid);
                  var origVal = AU.ValidateFesActorOrderList;
                  try {
                    if (typeof origVal === "function") AU.ValidateFesActorOrderList = function () { };
                    if (this.m_fesActorSelect && typeof this.m_fesActorSelect.ShowAsync === "function") {
                      this.m_fesActorSelect.ShowAsync(gridActors, defUid, gridOrder);
                    }
                  } finally {
                    if (typeof origVal === "function") AU.ValidateFesActorOrderList = origVal;
                  }
                  if (this.m_incomingFesActorSlot && typeof this.showIncomingFesActorSlot === "function") {
                    this.showIncomingFesActorSlot(incoming);
                    if (typeof this.repositionIncomingFesActorSlot === "function") this.repositionIncomingFesActorSlot();
                  }
                  queueOverflowTip(ctx, incoming);
                  log("overflow prompt step=" + ctx.step + "/" + ctx.initialExcess + " incoming=" + num(incoming.server.id) + "#" + num(incoming.server.uid) + " grid=" + gridActors.length + "/" + cap);
                  return;
                }
              }
            } catch (eInitOv) { log("ReplaceOrDelete InitShow EXC " + eInitOv); }
            return origRplInit ? origRplInit.apply(this, arguments) : undefined;
          };

          if (typeof origRplDelete === "function") {
            RplCls.prototype.OnBtnDelete = function () {
              var ctx = S.__lsOverflowCtx;
              if (!ctx || !this.m_incomingFesActor || !this.m_incomingFesActor.server) {
                return origRplDelete.apply(this, arguments);
              }
              var selfWin = this;
              var inc = this.m_incomingFesActor;
              var incUid = num(inc.server.uid);
              try {
                var WUM = req("Core/WindowUtil");
                var WU = WUM && (WUM.default || WUM);
                var UtilU = (req("Core/Util") || {}).U;
                var UIU = (req("Core/UIUtil") || {}).default;
                if (WU && UtilU && UIU) {
                  WU.ShowDialogYesNo(UtilU.GetLocale("BattleResult_QuitTip"), async function (choice) {
                    if (choice === "NO") { selfWin.m_ignoreTouch = false; return; }
                    ctx.handled[incUid] = 1;
                    await deleteFesActorEverywhere(incUid);
                    UIU.RecycleWindow(selfWin);
                  }, null, null, null, "sfx_ui_61", "sfx_ui_36");
                  return;
                }
              } catch (eDelOv) { }
              return origRplDelete.apply(this, arguments);
            };
          }
          if (typeof origRplTouchDelete === "function") {
            RplCls.prototype.OnTouchDelete = function () {
              if (this.m_ignoreTouch) return;
              this.m_ignoreTouch = true;
              return this.OnBtnDelete();
            };
          }

          if (typeof origRplConfirm === "function") {
            RplCls.prototype.OnBtnConfirm = function () {
              var ctx = S.__lsOverflowCtx;
              if (!ctx || !this.m_incomingFesActor || !this.m_incomingFesActor.server) {
                if (!this.m_curFesActor || !this.m_curFesActor.server) { this.m_ignoreTouch = false; return; }
                return origRplConfirm.apply(this, arguments);
              }
              if (!this.m_curFesActor || !this.m_curFesActor.server) {
                this.m_ignoreTouch = false;
                log("overflow confirm skip reason=no-selected-slot");
                return;
              }
              var selfWin = this;
              var curFes = this.m_curFesActor;
              var inc = this.m_incomingFesActor;
              var oldUid = num(curFes.server.uid);
              var incUid = num(inc.server.uid);
              try {
                var WUM = req("Core/WindowUtil");
                var WU = WUM && (WUM.default || WUM);
                var UtilU = (req("Core/Util") || {}).U;
                var UIU = (req("Core/UIUtil") || {}).default;
                if (WU && UtilU && UIU) {
                  WU.ShowDialogYesNo(UtilU.GetLocale("BattleBreed_FesReplaceWarn"), async function (choice) {
                    if (choice === "NO") { selfWin.m_ignoreTouch = false; return; }
                    ctx.handled[incUid] = 1;
                    await deleteFesActorEverywhere(oldUid);
                    syncOrderSlotAfterReplace(oldUid, inc);
                    UIU.RecycleWindow(selfWin);
                  }, null, null, null, "sfx_ui_61", "sfx_ui_36");
                  return;
                }
              } catch (eCfOv) { }
              return origRplConfirm.apply(this, arguments);
            };
          }
          if (typeof origRplTouchConfirm === "function") {
            RplCls.prototype.OnTouchConfirm = function () {
              if (this.m_ignoreTouch) return;
              this.m_ignoreTouch = true;
              return this.OnBtnConfirm();
            };
          }
          if (typeof origRplFesDel === "function") {
            RplCls.prototype.OnFesActorDelete = async function () {
              var ctx = S.__lsOverflowCtx;
              if (ctx && this.m_incomingFesActor && this.m_incomingFesActor.server) {
                var u = num(this.m_incomingFesActor.server.uid);
                ctx.handled[u] = 1;
                await deleteFesActorEverywhere(u);
                try {
                  var AU = (req("Core/ActorUtil") || {}).default;
                  if (AU && typeof AU.ValidateFesActorOrderList === "function") AU.ValidateFesActorOrderList();
                } catch (eVd) { }
                return;
              }
              return origRplFesDel.apply(this, arguments);
            };
          }
          RplCls.prototype.__lsOverflowSafeHook = 1;
        }

        if (typeof BUIF.prototype.OnQuitAndReturnClick === "function" && !BUIF.prototype.__lsQuitDelOvHook) {
          var origQuitRet = BUIF.prototype.OnQuitAndReturnClick;
          BUIF.prototype.OnQuitAndReturnClick = function () {
            var selfUi = this;
            if (!this.m_resultFesActorData || !Array.isArray(S.__lsPendingNewFesUids) || S.__lsPendingNewFesUids.length <= 1) {
              return origQuitRet.apply(this, arguments);
            }
            try {
              var WUM = req("Core/WindowUtil");
              var WU = WUM && (WUM.default || WUM);
              var UtilU = (req("Core/Util") || {}).U;
              var AU = (req("Core/ActorUtil") || {}).default;
              if (WU && UtilU && AU && typeof AU.CheckExcceededEmptySlot === "function") {
                WU.ShowDialogYesNo(UtilU.GetLocale("BattleResult_QuitTip"), async function (choice) {
                  if (choice === "NO") return;
                  await deleteFesActorEverywhere(selfUi.m_resultFesActorData.uid);
                  if (AU.CheckExcceededEmptySlot()) {
                    await selfUi.trySaveFesActorAndQuit(selfUi.m_resultFesActorData);
                  } else {
                    selfUi.returnToLobbyShow();
                  }
                });
                return;
              }
            } catch (eQr) { }
            return origQuitRet.apply(this, arguments);
          };
          BUIF.prototype.__lsQuitDelOvHook = 1;
        }

        BUIF.prototype.trySaveFesActorAndQuit = async function () {
          var AU = null, UtilU = null;
          try {
            AU = (req("Core/ActorUtil") || {}).default;
            UtilU = (req("Core/Util") || {}).U;
            var UIU = (req("Core/UIUtil") || {}).default;
            var Rpl = (req("Window/ReplaceOrDeleteOutLimitFesActor") || {}).default;
            if (AU && UIU && Rpl && typeof AU.CheckExcceededEmptySlot === "function") {
              S.__lsOverflowCtx = {
                newUids: Array.isArray(S.__lsPendingNewFesUids) ? S.__lsPendingNewFesUids.slice() : [],
                handled: {},
                step: 0,
                initialExcess: 0
              };
              var guard = 0;
              while (AU.CheckExcceededEmptySlot() && guard < 16) {
                guard++;
                var w = UIU.AcquireWindow(Rpl);
                w.InitShow();
                await w.CloseAsync();
                if (UtilU && typeof UtilU.Delay === "function" && AU.CheckExcceededEmptySlot()) {
                  try { await UtilU.Delay(50, "LS_OverflowSave"); } catch (eDly) { }
                }
              }
            }
          } catch (eLoop) { log("trySaveFesActorAndQuit loop EXC " + eLoop); }
          finally {
            S.__lsOverflowCtx = null;
            S.__lsPendingNewFesUids = null;
            try { if (AU && typeof AU.ValidateFesActorOrderList === "function") AU.ValidateFesActorOrderList(); } catch (eVal) { }
          }
          return this.returnToLobbyShow();
        };
        BUIF.prototype.__lsSaveAllLoopHook = 1;
      }
    } catch (eBuif) { log("squad hook BattleUIFinish fail " + eBuif); }
  }
  function finalizeAllSquadFesActors(rRes, snap, usedDevices, hasInheritSwitch) {
    var saved = [];
    if (!rRes || !rRes.fesActor || !snap || !snap.members || snap.members.length <= 1) return saved;
    var FA = FAUtil();
    var MP = null;
    try { MP = req("Server/Model/Player")?.ModelPlayer?.Instance; } catch (eMp) { MP = null; }
    var P = req("Gen/pbdef");
    var X = xlsx();
    var XU = null;
    try {
      var xuMod2 = req("Server/Module/XlsxUtils") || req("Gen/XlsxUtils");
      XU = xuMod2 && (xuMod2.XlsxUtils || xuMod2.default || xuMod2);
    } catch (eXu) { XU = null; }
    if (!FA || !MP || !P || typeof MP.NextFesUid !== "function" || typeof MP.AddFesActor !== "function") return saved;
    var mainAid = num(rRes.fesActor.id);
    var devs = Array.isArray(usedDevices) ? usedDevices : [];
    var hpRateLockTotalType = (P.EAttrType && P.EAttrType.HpRateLockTotal) ? P.EAttrType.HpRateLockTotal : 0;
    var seenIds = {};
    var usedUids = {};
    seenIds[mainAid] = 1;
    usedUids[num(rRes.fesActor.uid)] = 1;
    var pendingNewUids = [];
    if (num(rRes.fesActor.uid) > 0) pendingNewUids.push(num(rRes.fesActor.uid));
    for (var i = 0; i < snap.members.length; i++) {
      var sm = snap.members[i];
      if (!sm || !sm.fesActor || sm.discarded) continue;
      var sid = num(sm.id || sm.fesActor.id);
      if (sid <= 0 || seenIds[sid]) continue;
      seenIds[sid] = 1;
      var faCopy = cloneFesJsonSafe(sm.fesActor);
      if (!faCopy) continue;
      try { if (typeof MP.UpdatePotentialRecord === "function") MP.UpdatePotentialRecord((faCopy.potentials || []).map(function (p) { return p.id; }), sid); } catch (ePr) { }
      try { if (typeof MP.UpdateBlessRecord === "function") MP.UpdateBlessRecord(faCopy.blesses || [], sid); } catch (eBr) { }
      try {
        var sr = snap.sharedRes;
        if (sr && typeof FA.SetFesActorAttrByType === "function") {
          if (sr.baseFlaskMax > 0) FA.SetFesActorAttrByType(faCopy, 92, sr.baseFlaskMax);
          FA.SetFesActorAttrByType(faCopy, 97, sr.flaskUsed || 0, true);
          FA.SetFesActorAttrByType(faCopy, 99, sr.extraFlask || 0, true);
        }
        if (typeof FA.SetFesActorAttrByType === "function") {
          FA.SetFesActorAttrByType(faCopy, 5, isFinite(sm.hpRatio) ? sm.hpRatio : 1, true);
        }
      } catch (eAt) { }
      try {
        if (devs.length && X && X.BreedDungeonDeviceConf && X.BaseActorAttrConf && typeof FA.GetFesActorAttrByType === "function") {
          var bConf = X.BaseActorAttrConf.Get(sid);
          var baseHpEntry = (bConf && bConf.attr && typeof bConf.attr.find === "function") ? bConf.attr.find(function (e) { return e && e.type === P.EAttrType.MaxHp; }) : null;
          var baseHpVal = baseHpEntry ? Number(baseHpEntry.value) : 0;
          if (baseHpVal > 0) {
            for (var di = 0; di < devs.length; di++) {
              var dc = X.BreedDungeonDeviceConf.Get(devs[di], 3);
              if (dc && dc.attrs && dc.attrs[0] && dc.attrs[0].value < 0) {
                var curMaxHp = Number(FA.GetFesActorAttrByType(faCopy, P.EAttrType.MaxHp)) || 0;
                FA.SetFesActorAttrByType(faCopy, P.EAttrType.MaxHp, curMaxHp + baseHpVal * (-dc.attrs[0].value));
              }
            }
          }
        }
      } catch (eDev) { }
      try { if (hpRateLockTotalType && typeof FA.SetFesActorAttrByType === "function") FA.SetFesActorAttrByType(faCopy, hpRateLockTotalType, 0); } catch (eHl) { }
      try { if (typeof FA.FesActorAttrBalance === "function") FA.FesActorAttrBalance(faCopy); } catch (eBal) { }
      faCopy.activeAttrs = [];
      try {
        if (typeof FA.CalcFesActorScoreNoAttrModify === "function") FA.CalcFesActorScoreNoAttrModify(faCopy);
        else if (typeof FA.CalcFesActorScore === "function") FA.CalcFesActorScore(faCopy, true);
      } catch (eSc) { }
      try {
        faCopy.inheritBlesses = faCopy.inheritBlesses || [];
        var blLen = (faCopy.blesses || []).length;
        var maxInh = (XU && typeof XU.GetInheritBlessCountByBreedScore === "function")
          ? Math.min(num(XU.GetInheritBlessCountByBreedScore(faCopy.score)) || 0, blLen)
          : (blLen > 0 ? 1 : 0);
        if (faCopy.inheritBlesses.length < maxInh && typeof FA.GenerateFesActorLegacyBless === "function") {
          var inhCands = FA.GenerateFesActorLegacyBless(faCopy, Math.max(3, maxInh), !!hasInheritSwitch) || [];
          for (var ici = 0; ici < inhCands.length && faCopy.inheritBlesses.length < maxInh; ici++) {
            var cb = cloneFesJsonSafe(inhCands[ici]);
            if (cb && !faCopy.inheritBlesses.some(function (x) { return x && num(x.id) === num(cb.id); })) {
              faCopy.inheritBlesses.push(cb);
            }
          }
        }
      } catch (eInh) { }
      var wantUid = num(sm.__assignedUid || faCopy.uid || 0);
      if (!wantUid || usedUids[wantUid]) wantUid = MP.NextFesUid();
      usedUids[wantUid] = 1;
      faCopy.uid = wantUid;
      MP.AddFesActor(faCopy);
      try {
        if (typeof MP.MakeChange === "function" && P.STResource && P.EResourceType && P.STResourcePayload) {
          MP.MakeChange(
            P.STResource.create({ type: P.EResourceType.FesActor, id: faCopy.uid }),
            0,
            P.STResourcePayload.create({ fesActor: faCopy })
          );
        }
      } catch (eMc) { }
      saved.push(sid + "#" + faCopy.uid);
      pendingNewUids.push(num(faCopy.uid));
    }
    try { S.__lsPendingNewFesUids = pendingNewUids.slice(); } catch (ePnu) { }
    try {
      if (saved.length && typeof MP.GetChangePack === "function") {
        var extraPack = MP.GetChangePack();
        if (extraPack && extraPack.list && extraPack.list.length) {
          rRes.resChange = rRes.resChange || { list: [] };
          rRes.resChange.list = rRes.resChange.list || [];
          for (var epi = 0; epi < extraPack.list.length; epi++) {
            rRes.resChange.list.push(extraPack.list[epi]);
          }
        }
      }
    } catch (eGp) { }
    return saved;
  }
  function setProjection(fa) {
    var cls = battleCls();
    if (isTryoutSquad()) {
      var tr = tryoutRunInst();
      if (!tr) return false;
      try { tr.SelectFesActor = fa; S.projMirror = fa; return true; } catch (eTr) { return false; }
    }
    if (isChallengeSquad()) {
      var cr = challengeRunInst();
      if (!cr) return false;
      try { cr.SelectFesActor = fa; S.projMirror = fa; return true; } catch (eCr) { return false; }
    }
    if (isBossRushSquad()) {
      var okBr = false;
      var brrS = bossRushRunInst();
      try { if (brrS && brrS.PlayerNetSt && brrS.PlayerNetSt.MyStatus) { brrS.PlayerNetSt.MyStatus.FesActor = fa; okBr = true; } } catch (eBr0) { }
      try { if (BJ.Instance && typeof BJ.Instance.SetFesActor === "function") { BJ.Instance.SetFesActor(fa); okBr = true; } } catch (eBr1) { }
      try { if (BJ.Instance) { BJ.Instance.fesActor = fa; } } catch (eBr2) { }
      try { S.projMirror = fa; } catch (eBr3) { }
      return okBr || !!S.projMirror;
    }
    if (cls && cls !== "BattleBreed" && cls !== "BattleBreedRun") { log("projection guard cls=" + cls + " skip"); return false; }
    var ok = false, wrote = "none";
    var prevDun = null, oldAid = 0;
    try {
      var BD0 = req("Server/Model/BreedDungeon");
      prevDun = BD0 && BD0.ModelBreedDungeon && BD0.ModelBreedDungeon.Instance;
      oldAid = (prevDun && prevDun.FesActor) ? num(prevDun.FesActor.id) : 0;
    } catch (ePd) { prevDun = null; oldAid = 0; }
    var mh = modelPath();
    if (mh) {
      try { mh.fesActor = fa; S.projModel = mh; ok = true; wrote = "A"; } catch (e) { log("projection model write fail " + e); }
    }
    var h = fesPath();
    if (h) {
      var mirror = fa;
      try { mirror = deepCopy(fa); S.projMirror = mirror; } catch (e) { S.projMirror = fa; }
      try { h.fesActor = mirror; S.projOwner = h.dungeon; ok = true; wrote += "+A1"; } catch (e) { log("projection set fail " + e); }
    }
    try {
      var newAid = fa ? num(fa.id) : 0;
      if (prevDun && newAid > 0) syncDungeonBlessStateForSwitch(prevDun, oldAid, newAid, fa);
    } catch (eDbS) { }
    if (!ok) log("projection path missing cls=" + (cls || "?"));
    else if (!S.projWrote) { S.projWrote = wrote; log("projection write path=" + wrote + " cls=" + (cls || "?")); }
    return ok;
  }

  /* Identity probe (captain's order: log only, do NOT change the steal strategy yet).
   * Distinguishes "someone wrote the projection back" from "we wrote into an enterData.dungeon
   * object that the engine has since replaced" -- the latter would also read back fine. */
  function projIdProbe(expectFa) {
    var gA = null, ed = null, edSame = "?", modelId = "?";
    try { gA = BJ.GetFesActor(); } catch (e) { }
    try {
      var BBR = req("GamePlay/Battle/BattleBreedRun");
      var run = BBR && (BBR.default || BBR) && (BBR.default || BBR).SilentInstance;
      ed = run && run.enterData;
    } catch (e) { }
    try {
      var fa2 = ed && ed.dungeon && ed.dungeon.actorInfo && ed.dungeon.actorInfo.fesActor;
      edSame = (ed && ed.dungeon && S.projOwner) ? (ed.dungeon === S.projOwner ? 1 : 0) : "?";
      modelId = fa2 ? fa2.id : "none";
    } catch (e) { }
    log("proj id: gate=" + (gA ? gA.id : "none") + " ed=" + modelId + " edSame=" + edSame +
        " expect=" + (expectFa ? expectFa.id : "none") + " ownerSet=" + (S.projOwner ? 1 : 0));
  }
  function deepCopy(x) {
    if (!x) return null;
    try {
      var CU = req("Core/Util");
      var U2 = CU && (CU.U || (CU.default && CU.default.U) || CU);
      if (U2 && U2.DeepCopy) return U2.DeepCopy(x);
    } catch (e) { log("DeepCopy fail " + e); }
    return null;
  }
  function fesId(fa) { try { return num(fa.id); } catch (e) { return -1; } }
  function resolveBurstOn() {
    try {
      var pr = getProjection();
      if (pr && pr.isBurstOn) return true;
    } catch (e0) { }
    try {
      var f = fesPath();
      if (f && f.fesActor && f.fesActor.isBurstOn) return true;
    } catch (e1) { }
    try {
      var PB = req("Gen/pbdef");
      var EFunc = PB && PB.EBreedDungeonFunction;
      var BD = req("Server/Model/BreedDungeon");
      var dun = BD && BD.ModelBreedDungeon && BD.ModelBreedDungeon.Instance;
      if (hasValidBreedDun(dun) && dun.dungeonFunctions && EFunc && EFunc.ComboSwitch !== undefined) {
        var fns = dun.dungeonFunctions(EFunc.ComboSwitch);
        if (fns && fns.length > 0) return true;
      }
    } catch (e2) { }
    return false;
  }
  function initProjections() {
    var base = getProjection();
    if (!base) { log("projection init skip reason=no-projection"); return; }
    var burstOn = !!(base.isBurstOn || resolveBurstOn());
    log("projection model active path=enterData.dungeon.actorInfo.fesActor base=0x" + (function () { try { return base.Pointer.ToString("X"); } catch (e) { return "?"; } })() + " id=" + fesId(base));
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i]; if (!m) continue;
      if (!m.fesActor) {
        if (m.isSelf) {
          var cp = deepCopy(base);             // the self member IS the current projection
          if (!cp) { log("projection copy fail id=" + m.id); continue; }
          var cpId = 0; try { cpId = fesId(cp); } catch (e) { }
          if (cpId !== m.id) log("projection copy mismatch id=" + m.id + " got=" + cpId);
          if (burstOn) { try { cp.isBurstOn = true; } catch (eB1) { } }
          m.fesActor = cp;
        } else {
          m.fesActor = genMemberFesActor(m.id, m.idx);   // never borrow another hero's arrays
          if (!m.fesActor) {
            /* generator unavailable (offline/sim): fall back to a private copy, but say so --
             * the id is re-stamped so nothing can be confused with the original again. */
            var fp2 = deepCopy(base);
            if (fp2) { try { fp2.id = m.id; if (burstOn) fp2.isBurstOn = true; } catch (e) { } }
            m.fesActor = fp2;
            log("projection gen fallback slot=" + m.idx + " id=" + m.id + " copy=" + (fp2 ? 1 : 0));
            if (!fp2) continue;
          }
        }
      }
      if (burstOn && m.fesActor && !m.fesActor.isBurstOn) {
        try { m.fesActor.isBurstOn = true; } catch (eB2) { }
      }
    }
    var bad = [];
    for (var qi = 0; qi < S.members.length; qi++) {
      var qm = S.members[qi]; if (!qm) continue;
      var qid = -1; try { qid = qm.fesActor ? fesId(qm.fesActor) : -1; } catch (e) { }
      if (qid !== qm.id) bad.push(qm.id + "->" + qid);
    }
    log("projection init members=" + S.members.filter(function (x) { return x && x.fesActor; }).length + " ids=" +
        S.members.map(function (x) { return x ? (x.id + ":" + (x.fesActor ? fesId(x.fesActor) : "-")) : "-"; }).join(",") +
        " consistent=" + (bad.length === 0 ? 1 : 0) + (bad.length ? " bad=" + bad.join(",") : ""));
    /* the active member's projection must be its own copy from now on */
    var cm = curMember();
    if (cm && cm.fesActor) setProjection(cm.fesActor);
  }
  function consistency(tag) {
    var bj = BJ.Instance, self = null, proj = null;
    try { self = S.battle.PlayerSelf; } catch (e) { }
    proj = getProjection();
    log("proj=" + (proj ? fesId(proj) : "none") + " self=" + (self ? num(self.BaseID) : "none") + " chain=" + (S.skills ? S.skills.length : 0) + " tag=" + tag);
  }

  /* ---------------------------------------------------- G13 / steal gate */
  /* The projection (enterData.dungeon.actorInfo.fesActor) is written by the server
   * packet path (T3 enter-room), EnterPhaseStage and ensureDungeonData.  Any of them can
   * replace the whole object at any frame, silently giving the player another hero's
   * talents/skills.  G13: every frame, if the projection is no longer OUR object, take it
   * back and log who probably did it. */
  function guessProjSource(cur) {
    var id = cur ? fesId(cur) : -1;
    if (id < 0) return "null";
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.fesActor && fesId(m.fesActor) === id) return "member:" + m.id;
    }
    if (S.roomKey) return "server-or-room(" + S.roomKey + ")";
    return "unknown";
  }
  /* 0.3.1 (user bug B): the old gate self-multiplied after a room change -- `was === expected`
   * still counted as a steal, `ed=none` (enterData.dungeon missing) still grabbed, and every grab
   * ran a full activate() -> ~1000 lines/min, killing input.  Rules now:
   *   1. only steal when was !== expected;
   *   2. no ed/dungeon -> wait only (one line per 60 frames), never activate;
   *   3. steal-triggered activate is throttled to one per 30 frames;
   *   4. same expected failing 3x in a row -> give up for this room. */
  function projGateEdOk() {
    if (isTryoutSquad()) return !!tryoutRunInst();
    if (isBossRushSquad()) return !!bossRushRunInst();
    try {
      var BBR = req("GamePlay/Battle/BattleBreedRun");
      var run = BBR && (BBR.default || BBR) && (BBR.default || BBR).SilentInstance;
      return !!(run && run.enterData && run.enterData.dungeon && run.enterData.dungeon.actorInfo);
    } catch (e) { return false; }
  }
  function projectionGate() {
    var cm = curMember();
    if (!cm || !cm.fesActor) return;
    var expectId = fesId(cm.fesActor);
    /* 0.3.2 perf: only inspect when the expected id changed, or once every 60 frames. */
    var fN = S.frames || 0;
    if (S.projSeenId === expectId && (fN - (S.projSeenFrame || -999)) < 60) return;
    S.projSeenId = expectId; S.projSeenFrame = fN;
    var cur = getProjection();
    try {
      var hpEd = fesPath();
      var edFa = hpEd ? hpEd.fesActor : null;
      if (edFa && S.projMirror && edFa !== S.projMirror && edFa !== cm.fesActor && fesId(edFa) === expectId) {
        syncServerResFesActor(cm, edFa, "proj-mirror");
        cur = getProjection();
      }
    } catch (ePm) { }
    if (samePtr(cur, cm.fesActor)) return;          /* identity check, not value equality */
    if (cur && fesId(cur) === expectId) return;      /* same hero, different wrapper: not a steal */
    /* 0.8.0 flow: a hero outside our preset roster means the vanilla flow swapped it behind us.
     * kept semantics: remember it once, then pull the projection back to slot 0. */
    try {
      var _did = cur ? fesId(cur) : 0;
      if (_did > 0 && !S.inActivate && !S.inRoomTx && !(typeof S.pendingSwitch === "number" && S.pendingSwitch >= 0) && !(typeof S.pendingDeact === "number" && S.pendingDeact >= 0)) {
        var _in = 0, _mi;
        for (_mi = 0; _mi < S.members.length; _mi++) { if (num(S.members[_mi] && S.members[_mi].id) === _did) { _in = 1; break; } }
        if (!_in) {
          var _s1 = S.members[0] || null, _s1id = _s1 ? num(_s1.id) : 0;
          if (S.driftSeenId !== _did) {
            S.driftSeenId = _did;
            log("squad flow drift from=" + _s1id + " to=" + _did + " action=kept win=" + ((S.active === 0) ? "act" : "bg"));
          }
          if (_s1 && _s1.fesActor) setProjection(_s1.fesActor);
        }
      }
    } catch (eDr) { log("squad flow drift EXC " + eDr); }
    if (!projGateEdOk()) {
      if (((S.frames || 0) % 60) === 0) log("proj wait reason=no-ed expect=" + expectId);
      return;
    }
    if (S.projGive[expectId]) return;
    var guess = guessProjSource(cur);
    if (guess.indexOf("member:") !== 0) adoptServerPushes(cm, cur); /* F2: union the server push in first */
    if (!setProjection(cm.fesActor)) { log("proj stolen by=" + guess + " expect=" + expectId + " rebind=FAIL"); return; }
    var back = getProjection();
    if (back && fesId(back) !== expectId) {
      S.projFail[expectId] = (S.projFail[expectId] || 0) + 1;
      if (S.projFail[expectId] >= 3) { S.projGive[expectId] = 1; log("proj gate giveup expect=" + expectId + " was=" + fesId(back) + " fails=" + S.projFail[expectId]); }
      return;
    }
    S.projFail[expectId] = 0;
    S.projSteals = (S.projSteals || 0) + 1;
    log("proj stolen by=" + guess + " was=" + (cur ? fesId(cur) : "none") + " expected=" + expectId + " steals=" + S.projSteals);
    if (((S.frames || 0) - (S.projLastAct || -999)) < 30) { log("proj gate throttle expect=" + expectId + " frames=" + (S.frames || 0)); return; }
    S.projLastAct = S.frames || 0;
    try { projIdProbe(cm.fesActor); } catch (e) { }
    applySkills(cm, "proj-rebind");
    rebindPlayerState(cm, "proj-rebind");            /* F2: triggers/attr must follow the rebind too */
  }

  /* ---------------------------------------------------------------- S1 */
  /* ---------------------------------------------------------------- member FesActor (t31)
   * FesActorUtils.Generate (decoded/data/js/server/module/Actor.js:1@14641) is the game's own
   * constructor: it fills baseAttrs (MaxHp/AtkBase...), activeAttrs, talents and init potentials
   * from the xlsx tables.  skills/blesses stay empty by design. */
  var FA_BY_ACTOR = {};
  var MISM = {};                                  /* ptr -> wrong BaseID (recycled actor) */
  var FA_BY_SLOT = {};                            /* slot -> that member's own FesActor */
  var FA_UID = 900000;                       /* local-only uid block, never sent to a server */
  function FAUtil() { try { return req("Server/Module/Actor").FesActorUtils; } catch (e) { return null; } }
  function genMemberFesActor(heroId, slot) {
    var extSrc = activeExternalSquad();
    if (extSrc && extSrc.fesActors && typeof slot === "number" && extSrc.fesActors[slot]) {
      var tsSrc = extSrc.fesActors[slot];
      var tsFa = deepCopy(tsSrc) || tsSrc;
      try {
        var AU0 = req("Core/ActorUtil");
        if (AU0 && AU0.default && AU0.default.FixOldFesActorMaxHp) tsFa = AU0.default.FixOldFesActorMaxHp(tsFa);
      } catch (eFixT) { }
      if (tsFa && !tsFa.skills) tsFa.skills = [];
      if (tsFa && !tsFa.potentials) tsFa.potentials = [];
      if (tsFa && !tsFa.blesses) tsFa.blesses = [];
      if (tsFa && !tsFa.talents) tsFa.talents = [];
      return tsFa;
    }
    var FA = FAUtil(); if (!FA || !FA.Generate) return null;
    var X = xlsx();
    if (!X || !X.BaseActorConf || !X.BaseActorConf.Get(heroId) || !X.BaseActorAttrConf || !X.BaseActorAttrConf.Get(heroId)) { log("fa gen skip id=" + heroId + " reason=no-table"); return null; }
    var uid = String(FA_UID++);
    var MP = null; try { var PM = req("Server/Model/Player"); MP = PM && PM.ModelPlayer && PM.ModelPlayer.Instance; } catch (eMP) { MP = null; }
    var baseActorArg = { id: heroId };
    try { if (MP && MP.GetBaseActor) { var ba0 = MP.GetBaseActor(heroId); if (ba0) baseActorArg = ba0; } } catch (eBA) { }
    var fa = FA.Generate(uid, baseActorArg);
    if (!fa) { log("fa gen fail id=" + heroId); return null; }
    if (!fa.baseAttrs || fa.baseAttrs.length === 0) { log("fa gen fail id=" + heroId + " reason=empty-baseAttrs"); return null; }
    try { fa.isBurstOn = resolveBurstOn(); } catch (eBo) { }
    /* Apply Conscious Crystals (意识结晶) + mode/dungeon Attr + out-of-run Conscious Level (局外等级),
     * matching Player 1 in BreedDungeonEnter so members 2-4 get the exact same initial MaxHp bonuses. */
    var addedExtras = 0;
    try {
      if (FA.AddAttr) {
        var PB = req("Gen/pbdef");
        var EFunc = PB && PB.EBreedDungeonFunction;
        var BD = req("Server/Model/BreedDungeon");
        var dun = BD && BD.ModelBreedDungeon && BD.ModelBreedDungeon.Instance;
        var extras = [];
        if (hasValidBreedDun(dun) && dun.dungeonFunctions && EFunc && EFunc.Attr !== undefined) {
          var fns = dun.dungeonFunctions(EFunc.Attr);
          if (fns) for (var fi = 0; fi < fns.length; fi++) {
            var ea = fns[fi] && fns[fi].attr && fns[fi].attr.attrs;
            if (ea) for (var fj = 0; fj < ea.length; fj++) extras.push(ea[fj]);
          }
        } else if (MP && MP.GetConsciousCrystalEffects && EFunc && EFunc.Attr !== undefined) {
          var ce = MP.GetConsciousCrystalEffects();
          if (ce) for (var ci = 0; ci < ce.length; ci++) {
            var ea2 = ce[ci] && ce[ci].attr && ce[ci].attr.attrs;
            if (ea2) for (var cj = 0; cj < ea2.length; cj++) extras.push(ea2[cj]);
          }
        }
        if (MP && MP.GetConsciousLevelAttr) {
          var lvl = MP.GetConsciousLevelAttr();
          if (lvl) for (var li = 0; li < lvl.length; li++) extras.push(lvl[li]);
        }
        if (extras.length) { FA.AddAttr(fa, ...extras); addedExtras = extras.length; }
      }
    } catch (eCA) { log("member conscious/level attr EXC slot=" + slot + " " + eCA); }
    /* Apply per-member Evotype / FactorActors (传承体) chosen for this slot, matching BreedDungeonEnter */
    var facApplied = 0;
    try {
      var slotIdx = (typeof slot === "number") ? slot : -1;
      var fUids = memberFactorUids(slotIdx);
      if (fUids && fUids.length) {
        var PB2 = null; try { PB2 = req("Gen/pbdef"); } catch (eP2) { }
        var BD2 = null, dun2 = null;
        try { BD2 = req("Server/Model/BreedDungeon"); dun2 = BD2 && BD2.ModelBreedDungeon && BD2.ModelBreedDungeon.Instance; } catch (eBd2) { }
        var extraSkLv = 0;
        var masterLimits = [];
        try {
          if (hasValidBreedDun(dun2) && dun2.dungeonFunctions && PB2 && PB2.EBreedDungeonFunction) {
            if (PB2.EBreedDungeonFunction.InheritSkillLevelUp !== undefined) {
              var isl = dun2.dungeonFunctions(PB2.EBreedDungeonFunction.InheritSkillLevelUp);
              if (isl) for (var ii = 0; ii < isl.length; ii++) {
                extraSkLv += num(isl[ii] && isl[ii].inheritSkillAdd && isl[ii].inheritSkillAdd.value);
              }
            }
            if (PB2.EBreedDungeonFunction.MasterLimit !== undefined) {
              masterLimits = dun2.dungeonFunctions(PB2.EBreedDungeonFunction.MasterLimit) || [];
            }
          }
        } catch (eDf) { }
        var dbFactors = null;
        try { var DBM = req("DataBinding"); if (DBM && DBM.DB && DBM.DB.FesActor) dbFactors = DBM.DB.FesActor; } catch (eDbF) { }
        function findFactorByUid(uidStr) {
          var f0 = null;
          if (MP && MP.GetFesActor) {
            try { f0 = MP.GetFesActor(uidStr) || MP.GetFesActor(Number(uidStr)); } catch (eG0) { f0 = null; }
            if (f0) return f0;
          }
          if (dbFactors && dbFactors.Values) {
            try {
              dbFactors.Values().forEach(function (x) {
                if (!f0 && x && x.server && String(x.server.uid) === String(uidStr)) f0 = x.server;
              });
            } catch (eDv) { }
          }
          return f0;
        }
        function isMasterBlocked(ei0, iType) {
          for (var ml = 0; ml < masterLimits.length; ml++) {
            var r = masterLimits[ml];
            if (r && r.masterLimit && num(r.masterLimit.index) === ei0 && num(r.masterLimit.type) === iType) return true;
          }
          return false;
        }
        var inhBlessPool = [];
        for (var ei = 0; ei < fUids.length; ei++) {
          var fac = findFactorByUid(fUids[ei]);
          if (!fac) continue;
          facApplied++;
          try { if (FA.InheritAttrFromFactorActor) FA.InheritAttrFromFactorActor(fa, fac, ei); } catch (eIa) { log("member factor attr EXC slot=" + slotIdx + " " + eIa); }
          try {
            var rwConf = X.BreedDungeonInheritReward && X.BreedDungeonInheritReward.All;
            var bestRw = null;
            if (rwConf) {
              for (var ri = 0; ri < rwConf.length; ri++) {
                var rr = rwConf[ri];
                if (rr && num(fac.score) >= num(rr.unlockScore)) {
                  if (!bestRw || num(bestRw.unlockScore) < num(rr.unlockScore)) bestRw = rr;
                }
              }
            }
            var bc = X.BaseActorConf.Get(fac.id);
            if (bestRw && bestRw.inheritType && PB2 && PB2.EInheritType) {
              for (var ti2 = 0; ti2 < bestRw.inheritType.length; ti2++) {
                var it2 = num(bestRw.inheritType[ti2]);
                if (it2 === num(PB2.EInheritType.Skill)) {
                  var skIdx = num(fac.inheritSkillIndex || 0);
                  var skId = (bc && bc.inheritSkill) ? num(bc.inheritSkill[skIdx] != null ? bc.inheritSkill[skIdx] : bc.inheritSkill[0]) : 0;
                  if (skId > 0 && FA.AddSkill) {
                    var skObj = (PB2.STActiveSkill && PB2.STActiveSkill.create)
                      ? PB2.STActiveSkill.create({ fromActorId: num(fac.id), id: skId, level: num(fac.inheritSkillLevel || 0) + 1 + extraSkLv })
                      : { fromActorId: num(fac.id), id: skId, level: num(fac.inheritSkillLevel || 0) + 1 + extraSkLv };
                    FA.AddSkill(fa, skObj);
                  }
                } else if (it2 === num(PB2.EInheritType.Talent)) {
                  if (!isMasterBlocked(ei, it2) && bc && bc.talents && bc.talents[0] && FA.AddTalent) {
                    var tlObj = (PB2.STTalent && PB2.STTalent.create)
                      ? PB2.STTalent.create({ fromActorId: num(fac.id), id: num(bc.talents[0].id), quality: num(bc.talents[0].quality) })
                      : { fromActorId: num(fac.id), id: num(bc.talents[0].id), quality: num(bc.talents[0].quality) };
                    FA.AddTalent(fa, tlObj);
                  }
                } else if (it2 === num(PB2.EInheritType.Bless)) {
                  if (!isMasterBlocked(ei, it2) && Array.isArray(fac.inheritBlesses)) {
                    for (var ibi = 0; ibi < fac.inheritBlesses.length; ibi++) {
                      var ib = fac.inheritBlesses[ibi];
                      if (!ib || !(num(ib.id) > 0)) continue;
                      var bConf = X.BlessConf && X.BlessConf.Get ? X.BlessConf.Get(ib.id) : null;
                      if (!bConf || bConf.invalid) continue;
                      var cloned = cloneBlessObj(ib, PB2);
                      if (!cloned) continue;
                      if (PB2.EBreedDungeonBlessSource && PB2.EBreedDungeonBlessSource.Master !== undefined) {
                        cloned.source = PB2.EBreedDungeonBlessSource.Master;
                      }
                      cloned.active = false;
                      var exB = null;
                      for (var ipi = 0; ipi < inhBlessPool.length; ipi++) {
                        if (num(inhBlessPool[ipi].id) === num(cloned.id)) { exB = inhBlessPool[ipi]; break; }
                      }
                      if (exB) {
                        if (num(exB.quality) < num(cloned.quality)) exB.quality = cloned.quality;
                      } else {
                        inhBlessPool.push(cloned);
                      }
                    }
                  }
                }
              }
            }
          } catch (eIr) { log("member factor reward EXC slot=" + slotIdx + " " + eIr); }
        }
        if (inhBlessPool.length && FA.AddBless) {
          if (!fa.blesses) fa.blesses = [];
          for (var abi = 0; abi < inhBlessPool.length; abi++) {
            try { FA.AddBless(fa, inhBlessPool[abi]); } catch (eAb) { fa.blesses.push(inhBlessPool[abi]); }
          }
          try {
            var gInit = buildBlessGenFor(dun2, fa);
            if (gInit && FA.NewRefreshBlessActive) FA.NewRefreshBlessActive(fa, gInit.GetCurrentAllBless());
            else if (FA.RefreshBlessActive) FA.RefreshBlessActive(fa.blesses);
          } catch (eRba2) { try { if (FA.RefreshBlessActive) FA.RefreshBlessActive(fa.blesses); } catch (eRba3) { } }
        }
        if (facApplied > 0) {
          log("member factor slot=" + slotIdx + " hero=" + heroId + " factors=[" + fUids.join(",") + "] applied=" + facApplied +
              " sk=" + (fa.skills ? fa.skills.length : 0) + " tl=" + (fa.talents ? fa.talents.length : 0) + " bl=" + (fa.blesses ? fa.blesses.length : 0));
        }
      }
    } catch (eFac) { log("member factor EXC slot=" + slot + " " + eFac); }
    /* 02:1x evidence: projection init showed 100301:100201 -- one member was handed another
     * member's generator result.  Generate() is per-hero, so prove the identity here. */
    var got = 0; try { got = fesId(fa); } catch (e) { }
    if (got !== heroId) {
      log("member fa mismatch slot=" + slot + " hero=" + heroId + " got=" + got + " uid=" + uid);
      return null;
    }
    log("member fa slot=" + slot + " hero=" + heroId + " faId=" + got + " uid=" + uid +
        " attrs=" + (fa.baseAttrs ? fa.baseAttrs.length : 0) + " extra=" + addedExtras);
    return fa;
  }
  function faFor(a) { try { return FA_BY_ACTOR[ptr(a)] || null; } catch (e) { return null; } }
  function faSlot(i) { try { return FA_BY_SLOT[i] || null; } catch (e) { return null; } }
  /* base-table MaxHp per hero, so `attr init` can print expect=/ok= (t31 搂1.2: STAttr.Value is a
   * double, the values are 940/1240/980/1240 -- never multiply by 65536) */
  var EXPECT_MAXHP = { 100101: 940, 100201: 1240, 100301: 980, 101101: 1240 };
  function probe(line) {
    try { CS.System.IO.File.AppendAllText(PROBE_LOG, new Date().toISOString() + " " + line + "\n"); } catch (e) { }
  }
  function heroSkinName(id) {
    try {
      var av = req("GamePlay/AvatarUtil");
      var su = (av && (av.SkinUtil || (av.default && av.default.SkinUtil))) || null;
      if (su && su.GetCurrentSkinName) {
        var sk = su.GetCurrentSkinName(id);
        if (sk) return String(sk);
      }
    } catch (e1) { }
    try {
      var hc = heroConf(id);
      if (hc && hc.skin && hc.skin.length > 0 && hc.skin[0]) return String(hc.skin[0]);
    } catch (e2) { }
    return null;
  }

  function hasBurstTrigger(a) {
    try {
      var tm = a && a.TriggerMgr; if (!tm) return false;
      var burstId = 0;
      try { burstId = num(CS.GamePlay.ActorDefine.HeroBurstTriggerId) || 0; } catch (e0) { burstId = 0; }
      if (burstId > 0 && tm.FindTrigger) {
        try { if (tm.FindTrigger(burstId)) return true; } catch (e1) { }
      }
      if (tm.FindTriggersBySource && CS.GamePlay.PlayerTriggerNodeSource && CS.GamePlay.PlayerTriggerNodeSource.Burst !== undefined) {
        try {
          var bl = tm.FindTriggersBySource(CS.GamePlay.PlayerTriggerNodeSource.Burst, true);
          if (bl && num(bl.Count != null ? bl.Count : bl.length) > 0) return true;
        } catch (e2) { }
      }
    } catch (e3) { }
    return false;
  }
  function burstChainCount(a) {
    try {
      if (!a || !a.SkillMgr || !a.SkillMgr.get_Item) return -1;
      var g = 12;
      try { if (CS.GamePlay && CS.GamePlay.PlayerSkillGroup && CS.GamePlay.PlayerSkillGroup.Burst !== undefined) g = CS.GamePlay.PlayerSkillGroup.Burst; } catch (eG) { g = 12; }
      var ch = a.SkillMgr.get_Item(g);
      if (!ch) return 0;
      var lst = ch.SkillList || ch.Skills;
      return lst ? num(lst.Count != null ? lst.Count : lst.length) : 0;
    } catch (e) { return -1; }
  }
  function burstBuffNames() {
    var out = [];
    try {
      var bn = CS.GamePlay && CS.GamePlay.ActorDefine && CS.GamePlay.ActorDefine.BurstBuffName;
      if (bn) out.push(String(bn));
    } catch (e) { }
    if (out.indexOf("10161_baoqi") < 0) out.push("10161_baoqi");
    return out;
  }
  function isBurstBuffObj(bf, names) {
    if (!bf) return false;
    var idxStr = "";
    try { if (bf.Idx !== undefined && bf.Idx !== null) idxStr = String(bf.Idx); } catch (eI) { idxStr = ""; }
    if (idxStr === "10161") return false;
    if (idxStr === "10161_baoqi") return true;
    var cnm = "";
    try { cnm = String((bf.Config && bf.Config.Name) || bf.Name || ""); } catch (eN) { cnm = ""; }
    if (cnm === "10161_baoqi") return true;
    for (var i = 0; i < (names ? names.length : 0); i++) {
      if (!names[i] || names[i] === "10161") continue;
      if ((idxStr && idxStr === names[i]) || (cnm && cnm === names[i])) return true;
    }
    return false;
  }
  function isActorInBurst(a) {
    try {
      if (!a) return false;
      var bm = a.BuffMgr;
      if (bm) {
        var names = burstBuffNames();
        for (var i = 0; i < names.length; i++) {
          try { if (bm.Find && bm.Find(names[i])) return true; } catch (eF) { }
        }
        try {
          if (bm.At && bm.Count !== undefined) {
            var cnt = num(bm.Count);
            for (var j = 0; j < cnt; j++) {
              if (isBurstBuffObj(bm.At(j), names)) return true;
            }
          }
        } catch (eA) { }
      }
      try {
        if (a.Attr && a.Attr.GetMpRecover && fp(a.Attr.GetMpRecover(11)) < -0.01) return true;
      } catch (eR) { }
    } catch (e0) { }
    return false;
  }
  function clearActorBurst(m, why) {
    var cleared = 0;
    try {
      var a = m && m.actor; if (!a) return 0;
      var bm = a.BuffMgr;
      if (bm) {
        var names = burstBuffNames();
        for (var i = 0; i < names.length; i++) {
          try {
            if (bm.Find && bm.Find(names[i]) && bm.Remove) {
              bm.Remove(names[i]);
              cleared = 1;
            }
          } catch (eRm) { }
        }
        try {
          if (bm.At && bm.Count !== undefined && bm.Remove) {
            for (var j = num(bm.Count) - 1; j >= 0; j--) {
              var bf = bm.At(j); if (!bf) continue;
              if (isBurstBuffObj(bf, names)) {
                var bKey = "";
                try { bKey = String(bf.Idx || (bf.Config && bf.Config.Name) || bf.Name || ""); } catch (eN2) { bKey = ""; }
                if (bKey) { bm.Remove(bKey); cleared = 1; }
              }
            }
            try {
              var owner = (m && m.actor) ? m.actor : m;
              if (cleared && owner && hasBurstTrigger(owner) && bm.Find && bm.AddBuff &&
                  !bm.Find("10161_baoqi") && !bm.Find("10161")) {
                bm.AddBuff("10161", f2(9999), f2(1), 1, owner);
              }
            } catch (eRb10161) { }
          }
        } catch (eAt) { }
        try { if (bm.RefreshBuffAttrForce) bm.RefreshBuffAttrForce(); } catch (eRf) { }
      }
      log("burst clear slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " cleared=" + cleared + " why=" + (why || "-"));
      if (cleared && S.battle && S.battle.PlayerObjMgr && S.battle.PlayerObjMgr.ActorList) {
        try {
          var alB = S.battle.PlayerObjMgr.ActorList, cntB = num(alB.Count);
          var hsFixed = 0;
          for (var ei = 0; ei < cntB; ei++) {
            var ea = alB.get_Item ? alB.get_Item(ei) : alB[ei];
            if (!ea || ea.IsMonster !== true || !ea.BuffMgr || !ea.BuffMgr.Find || !ea.BuffMgr.Remove) continue;
            try {
              if (ea.BuffMgr.Find("1205_behitstop")) {
                ea.BuffMgr.Remove("1205_behitstop");
                if (ea.BuffMgr.RefreshBuffAttrForce) ea.BuffMgr.RefreshBuffAttrForce();
                hsFixed++;
              }
            } catch (eHs) { }
          }
          if (hsFixed > 0) log("burst hitstop cleared enemies=" + hsFixed + " why=" + (why || "-"));
        } catch (eEd) { log("burst hitstop clear EXC " + eEd); }
      }
    } catch (e0) { log("burst clear EXC " + e0); }
    return cleared;
  }
  function readResCounters(a) {
    try {
      if (!a || !a.Attr || a.Attr.HealthFlaskUseCount === undefined || a.Attr.RebornUseCount === undefined) return null;
      return {
        flaskUsed: num(a.Attr.HealthFlaskUseCount),
        extraFlask: num(a.Attr.ExtraHealthFlask || 0),
        flaskMax: num(a.Attr.MaxHealthFlask || 0),
        flaskRemain: num(a.Attr.HealthFlaskRemainCount || 0),
        rebornUsed: num(a.Attr.RebornUseCount),
        extraReborn: num(a.Attr.ExtraRebornCount || 0),
        rebornMax: num(a.Attr.RebornMax || 0),
        rebornRemain: num(a.Attr.RebornRemain || 0),
      };
    } catch (e) { return null; }
  }
  function initSharedRes(a, force) {
    try {
      if (isTryoutSquad() || isChallengeSquad()) { S.sharedRes = null; return null; }
      if (S.sharedRes && !force && !S.slSharedRes) return S.sharedRes;
      if (S.slSharedRes) {
        var slSr = S.slSharedRes;
        S.slSharedRes = null;
        S.sharedRes = {
          flaskUsed: Math.max(0, num(slSr.flaskUsed) || 0),
          extraFlask: Math.max(0, num(slSr.extraFlask) || 0),
          baseFlaskMax: Math.max(0, num(slSr.baseFlaskMax) || 0),
          rebornUsed: Math.max(0, num(slSr.rebornUsed) || 0),
          extraReborn: Math.max(0, num(slSr.extraReborn) || 0),
          baseRebornMax: Math.max(0, num(slSr.baseRebornMax) || 0),
        };
        try {
          var dunSl = currentRunDungeon(), FASl = FAUtil();
          var fas = [];
          if (dunSl && dunSl.FesActor) fas.push(dunSl.FesActor);
          if (dunSl && dunSl.actorInfo && dunSl.actorInfo.fesActor && fas.indexOf(dunSl.actorInfo.fesActor) < 0) fas.push(dunSl.actorInfo.fesActor);
          for (var fi = 0; fi < fas.length; fi++) {
            var dfa = fas[fi];
            if (FASl && typeof FASl.SetFesActorAttrByType === "function") {
              if (S.sharedRes.baseFlaskMax > 0) FASl.SetFesActorAttrByType(dfa, 92, S.sharedRes.baseFlaskMax);
              FASl.SetFesActorAttrByType(dfa, 97, S.sharedRes.flaskUsed, true);
              FASl.SetFesActorAttrByType(dfa, 99, S.sharedRes.extraFlask, true);
              if (S.sharedRes.baseRebornMax > 0) FASl.SetFesActorAttrByType(dfa, 113, S.sharedRes.baseRebornMax);
              FASl.SetFesActorAttrByType(dfa, 114, S.sharedRes.rebornUsed, true);
              FASl.SetFesActorAttrByType(dfa, 121, S.sharedRes.extraReborn, true);
            }
            setDunResSnap(dfa, {
              n92: S.sharedRes.baseFlaskMax,
              n97: S.sharedRes.flaskUsed,
              n99: S.sharedRes.extraFlask,
              n113: S.sharedRes.baseRebornMax,
              n114: S.sharedRes.rebornUsed,
              n121: S.sharedRes.extraReborn
            });
          }
        } catch (eSlF) { }
        log("shared res sl-restore flaskUsed=" + S.sharedRes.flaskUsed + " extraFlask=" + S.sharedRes.extraFlask +
          " flaskMax=" + (S.sharedRes.baseFlaskMax + S.sharedRes.extraFlask) + " rebornUsed=" + S.sharedRes.rebornUsed +
          " extraReborn=" + S.sharedRes.extraReborn + " rebornMax=" + (S.sharedRes.baseRebornMax + S.sharedRes.extraReborn));
        return S.sharedRes;
      }
      var c = readResCounters(a); if (!c) return null;
      S.sharedRes = {
        flaskUsed: Math.max(0, c.flaskUsed),
        extraFlask: Math.max(0, c.extraFlask),
        baseFlaskMax: Math.max(0, c.flaskMax - c.extraFlask),
        rebornUsed: Math.max(0, c.rebornUsed),
        extraReborn: Math.max(0, c.extraReborn),
        baseRebornMax: Math.max(0, c.rebornMax - c.extraReborn),
      };
      log("shared res init flaskUsed=" + S.sharedRes.flaskUsed + " extraFlask=" + S.sharedRes.extraFlask +
        " flaskMax=" + c.flaskMax + " rebornUsed=" + S.sharedRes.rebornUsed +
        " extraReborn=" + S.sharedRes.extraReborn + " rebornMax=" + c.rebornMax);
      return S.sharedRes;
    } catch (e) { return null; }
  }
  function applySharedResToMember(m, why) {
    try {
      if (!m || !m.actor || !S.sharedRes) return 0;
      var a = m.actor, at = a.Attr;
      if (!at || at.HealthFlaskUseCount === undefined || at.RebornUseCount === undefined) return 0;
      var sr = S.sharedRes;
        try {
          S.__applyingSharedRes = 1;
          syncSharedResFromDungeonFloor(sr);
          syncSharedResToMembersFes(sr);
          if (typeof at.SetHealthFlaskUseCount === "function") at.SetHealthFlaskUseCount(sr.flaskUsed);
          if (typeof at.SetExtraHealthFlaskCount === "function") at.SetExtraHealthFlaskCount(Math.max(0, Math.min(1000, sr.extraFlask)));
          var wantFlaskRem = Math.max(0, sr.baseFlaskMax + sr.extraFlask - sr.flaskUsed);
          var curFlaskRem = num(at.HealthFlaskRemainCount);
          if (curFlaskRem !== wantFlaskRem && isSaneFlaskVal(curFlaskRem, -10, 1000) && typeof at.SetExtraHealthFlaskCount === "function") {
            var adjF = sr.extraFlask + (wantFlaskRem - curFlaskRem);
            if (adjF >= 0 && adjF <= 1000) at.SetExtraHealthFlaskCount(adjF);
            else if (adjF < 0 && typeof at.SetHealthFlaskUseCount === "function") {
              at.SetExtraHealthFlaskCount(0);
              at.SetHealthFlaskUseCount(Math.max(0, Math.min(1000, sr.flaskUsed + (curFlaskRem - sr.extraFlask - wantFlaskRem))));
            }
          }
        } finally {
          S.__applyingSharedRes = 0;
        }
      if (typeof at.SetRebornUseCount === "function") at.SetRebornUseCount(sr.rebornUsed);
      if (typeof at.SetExtraRebornCount === "function") at.SetExtraRebornCount(sr.extraReborn);
      var wantRebornRem = Math.max(0, sr.baseRebornMax + sr.extraReborn - sr.rebornUsed);
      var curRebornRem = num(at.RebornRemain);
      if (curRebornRem !== wantRebornRem && typeof at.SetExtraRebornCount === "function") {
        var adjR = sr.extraReborn + (wantRebornRem - curRebornRem);
        if (adjR >= 0) at.SetExtraRebornCount(adjR);
        else if (typeof at.SetRebornUseCount === "function") {
          at.SetExtraRebornCount(0);
          at.SetRebornUseCount(Math.max(0, sr.rebornUsed + (curRebornRem - sr.extraReborn - wantRebornRem)));
        }
      }
      m._resSnap = readResCounters(a);
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }
  function applySharedResAll(why, skipM) {
    if (!S.sharedRes || !S.members) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var mm = S.members[i];
      if (!mm || mm === skipM) continue;
      n += applySharedResToMember(mm, why);
    }
    return n;
  }
  function refreshResHud() {
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain;
      var st = uim && uim.R ? uim.R.SelfStatus : null;
      if (st) {
        try { if (st.RefreshHealthFlask) st.RefreshHealthFlask(); } catch (eF) { }
        try { if (st.RefreshReborn) st.RefreshReborn(); } catch (eR) { }
      }
    } catch (e0) { }
  }
  function syncSharedResFromActive(m, why) {
    try {
      if (!m || !m.actor || !S.sharedRes || !m._resSnap) return 0;
      var cur = readResCounters(m.actor); if (!cur) return 0;
      var snap = m._resSnap, sr = S.sharedRes;
      if (S.refreshGuard > 0 || S.__applyingSharedRes) return 0;
      if (!isSaneFlaskVal(cur.flaskRemain, -10, 1000) || !isSaneFlaskVal(cur.flaskMax, 0, 1000) ||
          !isSaneFlaskVal(cur.flaskUsed, 0, 1000) || !isSaneFlaskVal(cur.extraFlask, 0, 1000)) {
        return 0;
      }
      if (why === "tick" && cur.flaskMax <= 0 && sr.baseFlaskMax > 0) return 0;
      var dFU = cur.flaskUsed - snap.flaskUsed;
      var dEF = cur.extraFlask - snap.extraFlask;
      var dFM = (cur.flaskMax - cur.extraFlask) - (snap.flaskMax - snap.extraFlask);
      if (Math.abs(dEF) > 50 || Math.abs(dFM) > 50) return 0;
      var dRU = cur.rebornUsed - snap.rebornUsed;
      var dER = cur.extraReborn - snap.extraReborn;
      var dRM = (cur.rebornMax - cur.extraReborn) - (snap.rebornMax - snap.extraReborn);
      if (dFU || dEF || dFM || dRU || dER || dRM) {
        sr.flaskUsed = Math.max(0, Math.min(1000, sr.flaskUsed + dFU));
        sr.extraFlask = Math.max(0, Math.min(1000, sr.extraFlask + dEF));
        sr.baseFlaskMax = Math.max(0, Math.min(1000, sr.baseFlaskMax + dFM));
        syncSharedResToMembersFes(sr);
        sr.rebornUsed = Math.max(0, sr.rebornUsed + dRU);
        sr.extraReborn = Math.max(0, sr.extraReborn + dER);
        sr.baseRebornMax = Math.max(0, sr.baseRebornMax + dRM);
        m._resSnap = cur;
        applySharedResAll("sync:" + (why || "-"), m);
        log("shared res sync slot=" + m.idx + " why=" + (why || "-") +
          " flaskRemain=" + cur.flaskRemain + " rebornRemain=" + cur.rebornRemain);
        return 1;
      }
      return 0;
    } catch (e) { return 0; }
  }
  function ensureBurstTrigger(m, why) {
    try {
      var a = m && m.actor; if (!a || !a.TriggerMgr) return 0;
      var bj = BJ.Instance;
      var tm = a.TriggerMgr;
      var added = 0;
      try {
        if (bj && typeof bj.addPersistantPlayerTriggers === "function") {
          var pt = bj.SelfPlayerPersistantTriggers;
          var baseArr = [];
          if (pt && typeof pt.length === "number") { for (var pi = 0; pi < pt.length; pi++) baseArr.push(pt[pi]); }
          if (baseArr.indexOf(11361) < 0) baseArr.push(11361);
          var missP = [];
          for (var pj = 0; pj < baseArr.length; pj++) {
            var tid = num(baseArr[pj]);
            if (!(tid > 0)) continue;
            var hasP = false;
            try { if (tm.FindTrigger && tm.FindTrigger(tid)) hasP = true; } catch (eFt) { }
            if (!hasP) missP.push(tid);
          }
          if (missP.length) {
            bj.addPersistantPlayerTriggers(a, missP);
            added += missP.length;
          }
        }
      } catch (eP) { log("burst persist EXC slot=" + m.idx + " " + eP); }

      var fa = (m && m.fesActor) || memberFa(m);
      var burstOn = !!(fa && fa.isBurstOn) || resolveBurstOn();
      try {
        if (!burstOn && S.members && S.members[0] && S.members[0].actor && S.members[0].actor !== a) {
          burstOn = hasBurstTrigger(S.members[0].actor);
        }
      } catch (eB0) { }
      if (burstOn && fa && !fa.isBurstOn) { try { fa.isBurstOn = true; } catch (eFb) { } }

      var selfRosterRebind = (why === "roster" && m.isSelf && burstOn && !m._burstSelfRebound) ||
        (why === "stage-start" && m.isSelf && burstOn && !m._burstStageArmed && !isActorInBurst(a));
      if (selfRosterRebind) {
        if (why === "roster") m._burstSelfRebound = 1;
        else m._burstStageArmed = 1;
        try {
          var burstIdR = 0;
          try { burstIdR = num(CS.GamePlay.ActorDefine.HeroBurstTriggerId) || 0; } catch (eB0) { burstIdR = 0; }
          if (burstIdR > 0 && hasBurstTrigger(a) && typeof tm.RemoveTriggerNodeByIdx === "function") {
            var BRUr = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
            var U2r = BRUr && (BRUr.BattleBreedRunUtil || (BRUr.default && BRUr.default.BattleBreedRunUtil) || BRUr.default);
            if (U2r && typeof U2r.PlayerAddBurstTrigger === "function") {
              tm.RemoveTriggerNodeByIdx(burstIdR);
              log("burst rearm self slot=" + m.idx + " id=" + m.id + " why=" + why);
            }
          }
        } catch (eRr) { }
      }

      if (burstOn && !hasBurstTrigger(a)) {
        try {
          var BRU = req("GamePlay/BattleBreedRun/BattleBreedRunUtil");
          var U2 = BRU && (BRU.BattleBreedRunUtil || (BRU.default && BRU.default.BattleBreedRunUtil) || BRU.default);
          if (U2 && typeof U2.PlayerAddBurstTrigger === "function") {
            U2.PlayerAddBurstTrigger(a);
            added++;
            log("burst add slot=" + m.idx + " id=" + m.id + " why=" + (why || "-"));
          }
        } catch (eBu) { log("burst add EXC slot=" + m.idx + " " + eBu); }
      }

      var ch12 = burstChainCount(a);
      var needEv = !m._eventStarted && (!m.isSelf || added > 0 || selfRosterRebind);
      if (needEv) {
        m._eventStarted = 1;
        try {
          if (CS.GamePlay.PlayerBattleTriggerType && CS.GamePlay.PlayerBattleTriggerType.Start !== undefined) {
            tm.NotifyEvent(CS.GamePlay.PlayerBattleTriggerType.Start, "");
          }
        } catch (eEv1) { }
        try {
          if (CS.GamePlay.PlayerBattleTriggerType && CS.GamePlay.PlayerBattleTriggerType.StartStage !== undefined) {
            tm.NotifyEvent(CS.GamePlay.PlayerBattleTriggerType.StartStage, "");
          }
        } catch (eEv2) { }
      }
      var needSkills = !m._burstInited || added > 0 || selfRosterRebind || (burstOn && ch12 === 0) ||
        why === "activate" || why === "room" || String(why || "").indexOf("key") === 0;
      if (needSkills) {
        m._burstInited = 1;
        try { if (a.SkillMgr && a.SkillMgr.InitSkills) a.SkillMgr.InitSkills(); } catch (eSk) { }
        try {
          if (burstOn && (burstChainCount(a) === 0 || selfRosterRebind) && a.SkillMgr && a.SkillMgr.InitBurstSkillChainFp) {
            a.SkillMgr.InitBurstSkillChainFp(1000011);
          }
        } catch (eBc) { }
      }
      if (burstOn) {
        try {
          if (a.Input && a.Input.DelayTeacherSkillInputAndTryCombine !== undefined) {
            a.Input.DelayTeacherSkillInputAndTryCombine = true;
          }
        } catch (eDc) { }
        try {
          if (hasBurstTrigger(a) && a.BuffMgr && a.BuffMgr.Find && a.BuffMgr.AddBuff &&
              !a.BuffMgr.Find("10161_baoqi") && !a.BuffMgr.Find("10161")) {
            a.BuffMgr.AddBuff("10161", f2(9999), f2(1), 1, a);
          }
        } catch (eB10161) { }
      }
      if (why === "roster" || why === "activate" || String(why || "").indexOf("key") === 0) {
        var s1v = -1, s11 = -1, r11 = 0, dc = -1, bq = -1, p161 = -1, cdB = -1;
        try { if (a.Attr) { s1v = Math.round(fp(a.Attr.GetMP(1))); s11 = Math.round(fp(a.Attr.GetMP(11))); r11 = fp(a.Attr.GetMpRecover(11)); } } catch (eS11) { }
        try { if (a.Input && a.Input.DelayTeacherSkillInputAndTryCombine !== undefined) dc = a.Input.DelayTeacherSkillInputAndTryCombine ? 1 : 0; } catch (eDc2) { }
        try {
          if (a.BuffMgr && a.BuffMgr.Find) {
            bq = a.BuffMgr.Find("10161_baoqi") ? 1 : 0;
            p161 = a.BuffMgr.Find("10161") ? 1 : 0;
          }
        } catch (eBmD) { }
        try {
          if (a.ActionCountDown && a.ActionCountDown.GetCountDown) {
            cdB = Math.round(fp(a.ActionCountDown.GetCountDown("super_burst")) * 100) / 100;
          }
        } catch (eCdB) { }
        log("burst diag slot=" + m.idx + " id=" + m.id + " why=" + (why || "-") +
          " hasTrig=" + (hasBurstTrigger(a) ? 1 : 0) + " chain12=" + burstChainCount(a) +
          " s1=" + s1v + " s11=" + s11 + " rate11=" + r11 + " delayCombine=" + dc +
          " baoqi=" + bq + " p10161=" + p161 + " cd=" + cdB);
      }
      return added;
    } catch (e) { log("burst ensure EXC " + e); return 0; }
  }
  function specWidgetOwnerSlot(uim, w) {
    if (!w) return -1;
    if (w.__lsSpecSlot !== undefined && w.__lsSpecSlot >= 0) return w.__lsSpecSlot;
    if (uim && uim.__lsSpecBySlot) {
      for (var k in uim.__lsSpecBySlot) {
        if (uim.__lsSpecBySlot[k] === w) return Number(k);
      }
    }
    try {
      var ps = S.battle && S.battle.PlayerSelf;
      if (ps) {
        var pm = byActor(ps);
        if (pm) return pm.idx;
      }
    } catch (ePs) { }
    if (S.active >= 0) return S.active;
    return 0;
  }
  function installSpecWidgetHook() {
    try {
      var M = req("Window/Battle/BattleUI") || req("window/battle/BattleUI");
      var BUI = M && (M.default || M.BattleUI || M);
      var proto = BUI && BUI.prototype;
      if (!proto || proto.__lsSpecHook || typeof proto.BindActorSpecificSkillButtons !== "function") return;
      var orig = proto.BindActorSpecificSkillButtons;
      proto.BindActorSpecificSkillButtons = function (t, e, i) {
        try {
          if (S.members && S.members.length > 1 && t && S.battle && samePlayer(t, S.battle.PlayerSelf)) {
            var m = byActor(t);
            if (m) {
              this.__lsSpecBySlot = this.__lsSpecBySlot || {};
              var prev0 = this.m_actorSpecSkillWidgets && this.m_actorSpecSkillWidgets[0];
              if (prev0) {
                var pSlot = specWidgetOwnerSlot(this, prev0);
                if (pSlot >= 0 && !this.__lsSpecBySlot[pSlot]) {
                  prev0.__lsSpecSlot = pSlot;
                  this.__lsSpecBySlot[pSlot] = prev0;
                }
              }
              for (var k in this.__lsSpecBySlot) {
                var wOld = this.__lsSpecBySlot[k];
                if (wOld && wOld.gameObject && Number(k) !== m.idx) {
                  try { wOld.gameObject.SetActive(false); } catch (eHo) { }
                }
              }
              var existing = this.__lsSpecBySlot[m.idx];
              if (existing && existing.gameObject) {
                existing.__lsSpecSlot = m.idx;
                try { existing.gameObject.SetActive(true); } catch (eSh) { }
                try { if (existing.InitBindPlayer) existing.InitBindPlayer(0, t); } catch (eIb) { }
                if (this.m_actorSpecSkillWidgets) this.m_actorSpecSkillWidgets[0] = existing;
                return;
              }
              if (this.m_actorSpecSkillWidgets) this.m_actorSpecSkillWidgets[0] = null;
              var res = orig.call(this, t, 0, i);
              if (this.m_actorSpecSkillWidgets && this.m_actorSpecSkillWidgets[0]) {
                this.m_actorSpecSkillWidgets[0].__lsSpecSlot = m.idx;
                this.__lsSpecBySlot[m.idx] = this.m_actorSpecSkillWidgets[0];
              }
              return res;
            }
          }
        } catch (eH) { log("spec hook EXC " + eH); }
        return orig.call(this, t, e, i);
      };
      proto.__lsSpecHook = 1;
      log("hook: BattleUI.BindActorSpecificSkillButtons patched");
    } catch (e) { }
  }
  function syncActorSpecWidget(m, why) {
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain;
      if (!uim || !m || !m.actor) return 0;
      installSpecWidgetHook();
      uim.__lsSpecBySlot = uim.__lsSpecBySlot || {};
      var prev0 = uim.m_actorSpecSkillWidgets && uim.m_actorSpecSkillWidgets[0];
      if (prev0) {
        var ownSlot = specWidgetOwnerSlot(uim, prev0);
        if (ownSlot >= 0 && !uim.__lsSpecBySlot[ownSlot]) {
          prev0.__lsSpecSlot = ownSlot;
          uim.__lsSpecBySlot[ownSlot] = prev0;
        }
      }
      for (var k in uim.__lsSpecBySlot) {
        var wk = uim.__lsSpecBySlot[k];
        if (wk && wk.gameObject && Number(k) !== m.idx) {
          try { wk.gameObject.SetActive(false); } catch (eH) { }
        }
      }
      var curW = uim.__lsSpecBySlot[m.idx];
      if (curW && curW.gameObject) {
        curW.__lsSpecSlot = m.idx;
        try { curW.gameObject.SetActive(true); } catch (eS) { }
        try { if (curW.InitBindPlayer) curW.InitBindPlayer(0, m.actor); } catch (eI) { }
        try { if (curW.RefreshUI) curW.RefreshUI(); } catch (eR) { }
        if (uim.m_actorSpecSkillWidgets) uim.m_actorSpecSkillWidgets[0] = curW;
        return 1;
      }
      if (uim.m_actorSpecSkillWidgets) uim.m_actorSpecSkillWidgets[0] = null;
      if (S.battle && samePlayer(m.actor, S.battle.PlayerSelf)) {
        try {
          var csObj = m.actor.ScriptMgr && m.actor.ScriptMgr.BindingObjectCs;
          if (csObj && csObj.OnCreateByBattleOK) csObj.OnCreateByBattleOK();
        } catch (eOk) { log("spec OnCreateByBattleOK EXC slot=" + m.idx + " " + eOk); }
      }
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }

  function createMember(battle, p0, def, idx) {
    var hc = heroConf(def.id);
    var logicRes = hc ? logicResOf(hc) : null;
    if (!logicRes) { log("roster create fail id=" + def.id + " reason=no-hero-conf"); return null; }
    /* ROUTE (t30 搂7 B + t31): PlayerObjMgr.CreateHero, NOT BattleBase.CreatePlayerSelf.
     * CreatePlayerSelf releases the old 0x58 slot on entry (createplayerself.txt 094-105), so
     * calling it four times freed the live player actor -- invisible model + camera following a
     * dead object + four idle actors.  CreateHero never touches Battle.PlayerSelf. */
    var OFF = [-0.4, 0.4, -0.8, 0.8];
    var px = 0, py = 0;
    try { px = p0.Position.x + OFF[idx % OFF.length]; py = p0.Position.y; } catch (e) { }

    /* 1) the member's own FesActor first (Actor.js:1@14641 FesActorUtils.Generate) */
    var fa = null;
    try { fa = genMemberFesActor(def.id, idx); } catch (e) { log("fa gen throw id=" + def.id + " " + e); }
    var baseSet = null;
    if (fa) {
      try {
        var W = req("GamePlay/Attr/AttrGroup").ActorAttrBaseSetWrapper;
        if (W) { var w = new W(); var rr = w.Apply(null, fa.baseAttrs); baseSet = (rr && rr.Shared) || w.Shared; }
      } catch (e) { log("fa wrap fail id=" + def.id + " " + e); }
    }
    /* 2) ActorSettings + ActorCreateAttr, exactly like BattleCoopBreed.coopBreedCreatePlayers */
    var st = null;
    try {
      st = new CS.GamePlay.ActorSettings();
      if (p0 && p0.ActorSettings) st.CopyFrom(p0.ActorSettings);
      st.InitFromHeroConfig(def.id);
      var skName = heroSkinName(def.id);
      if (skName && st.SetSkinInfo) {
        st.SetSkinInfo(skName);
        log("create skin slot=" + idx + " id=" + def.id + " skin=" + skName);
      }
    } catch (e) { log("create settings fail id=" + def.id + " " + e); }
    if (!st) { log("create abort id=" + def.id + " reason=no-settings"); return null; }
    var fV2 = fpFn("Vector2ToFp2");
    var posSet = 0;
    if (fV2) { try { st.Position = fV2(new CS.UnityEngine.Vector2(px, py)); posSet = 1; } catch (e) { log("spawn pos fail id=" + def.id + " " + e); } }
    if (!posSet) log("spawn pos fallback id=" + def.id + " fV2=" + (fV2 ? "ok" : "missing"));
    try { st.Name = logicRes; } catch (e) { }
    try { st.ActionGroupName = logicRes; } catch (e) { }
    try { st.BornAction = "stand"; } catch (e) { }
    try {
      var ca = new CS.GamePlay.ActorCreateAttr();
      ca.InitFromHeroIdAndAttrBaseSet(def.id, baseSet);
      st.Attr = ca;
    } catch (e) { log("create attr fail id=" + def.id + " " + e); }

    /* 3) spawn -- CreateHero does NOT write PlayerSelf, so self must stay identical */
    var prevSelf = null;
    try { prevSelf = battle.PlayerSelf; } catch (e) { }
    var a = null;
    try { a = battle.PlayerObjMgr.CreateHero(logicRes, st); }
    catch (e) { log("CreateHero throw id=" + def.id + " " + e); }
    var nowSelf = null;
    try { nowSelf = battle.PlayerSelf; } catch (e) { }
    var selfSame = 0;
    try { selfSame = ((prevSelf === null && nowSelf === null) || samePtr(prevSelf, nowSelf)) ? 1 : 0; } catch (e) { }
    if (!a) { log("CreateHero null id=" + def.id + " self=same=" + selfSame); return null; }
    /* "Cannot move after switching": CreateHero hands us an actor with no controller, and the command
     * pipeline dispatches by PlayerId (not by Battle.PlayerSelf), so the swapped-in hero stays deaf.
     * Attach a PlayerInput for playerId 0 (local player) and Init() it. */
    if (isBossRushSquad() && p0) {
      try {
        if (S.brNetActor === undefined) S.brNetActor = !!p0.NetActor;
        if (S.brPvpActor === undefined) S.brPvpActor = !!p0.PVPActor;
        if (S.brPlayerId === undefined && p0.PlayerID !== undefined) S.brPlayerId = p0.PlayerID;
        if (S.brFsUid === undefined) S.brFsUid = p0.PlayerIDForFS64;
        if (S.brInputPid === undefined && p0.Input && p0.Input.PlayerId !== undefined) S.brInputPid = num(p0.Input.PlayerId);
        if (!S.brActorPvp) S.brActorPvp = findBossRushActorPvp(p0);
      } catch (eBrMeta) { }
    }
    var pidUse = (isBossRushSquad() && S.brInputPid !== undefined) ? S.brInputPid : 0;
    try {
      if (typeof CS.GamePlay.PlayerInput === "function") {
        var inp = new CS.GamePlay.PlayerInput(a, pidUse);
        inp.Init();
        a.Input = inp;
        log("input attach id=" + def.id + " playerId=" + pidUse + " ok=1 own=" + (a.Input ? 1 : 0) + " net=" + (S.brNetActor ? 1 : 0));
      }
    } catch (e) { log("input attach id=" + def.id + " fail " + e); }
    try { log("hp init-check slot=" + idx + " id=" + def.id + " src=createHero hp=" + Math.round(fp(a.Attr.HP)) + "/" + Math.round(fp(a.Attr.MaxHp)) + " rec=-"); } catch (eIc0) { }
    var gotId = idOf(a);
    if (gotId !== def.id) { log("create id mismatch want=" + def.id + " got=" + gotId + " actor=" + ptr(a)); try { MISM[ptr(a)] = gotId; } catch (e) { } }

    /* 4) t31 搂2.2: baseAttrs -> real MaxHp, then the canonical stat tail */
    if (fa) {
      try {
        var bjs = BUJS();
        if (bjs && bjs.PlayerRefreshAttrFromFesActor) bjs.PlayerRefreshAttrFromFesActor(a, fa);
        else log("fa refresh skip id=" + def.id + " reason=no-battleutils");
      } catch (e) { log("fa refresh fail id=" + def.id + " " + e); }
      try { FA_BY_ACTOR[ptr(a)] = fa; } catch (e) { }
      try { FA_BY_SLOT[idx] = fa; } catch (e) { }
    }
    try {
      if ((isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && fa) {
        var bjTry = BJ.Instance;
        if (isBossRushSquad()) {
          try { a.NetActor = false; a.PVPActor = false; a.PlayerIDForFS64 = (typeof BigInt === "function") ? BigInt(0) : 0; } catch (eZInit) { }
          try { if (!a.ComboKill && CS.GamePlay && CS.GamePlay.PlayerComboKill) a.ComboKill = new CS.GamePlay.PlayerComboKill(a); } catch (eCkB) { }
          try { var BUmodB = req("GamePlay/Battle/BattleUtils"); var BUdB = BUmodB && (BUmodB.default || BUmodB); if (BUdB && typeof BUdB.InitPostProcess === "function") BUdB.InitPostProcess(a); } catch (ePpB) { }
          try { if (bjTry && typeof bjTry.addPersistantPlayerTriggers === "function" && Array.isArray(bjTry.SelfPlayerPersistantTriggers)) bjTry.addPersistantPlayerTriggers(a, bjTry.SelfPlayerPersistantTriggers.concat([11361])); } catch (ePtB) { }
          try { var bcsB = a.ScriptMgr && a.ScriptMgr.BindingObjectCs; if (bcsB && typeof bcsB.OnCreateByBattleOK === "function" && !a.__lsBrCreatedOk) { a.__lsBrCreatedOk = 1; bcsB.OnCreateByBattleOK(); } } catch (eOkB) { }
        }
        if (bjTry && bjTry.AddPlayerTriggersFromFesActor) bjTry.AddPlayerTriggersFromFesActor(a, fa);
        if (isTryoutSquad()) {
          if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") a.BuffMgr.AddBuff("1109", f2(99999), f2(1), 1, a);
          syncTryoutBuffsForActor(a);
        }
        if (isChallengeSquad() || isBossRushSquad()) {
          try {
            if (a.Attr && a.Attr.OriAttr && CS.EAttrType && CS.EAttrType.RebornMax !== undefined) {
              a.Attr.OriAttr.set_Item(CS.EAttrType.RebornMax, f2(0));
              if (typeof a.Attr.UpdateCachedAttr === "function") a.Attr.UpdateCachedAttr();
            }
          } catch (eRm) { }
        }
        if (isBossRushSquad()) {
          try {
            var brRunC = bossRushRunInst();
            if (brRunC && Array.isArray(brRunC.buffs) && CS.PvpBossLogic && CS.EBossRushRewardType) {
              a.__lsBrBuffs = a.__lsBrBuffs || {};
              for (var bci = 0; bci < brRunC.buffs.length; bci++) {
                var bfId = brRunC.buffs[bci];
                if (!a.__lsBrBuffs[bfId]) {
                  CS.PvpBossLogic.ApplyReward(CS.EBossRushRewardType.Buff, bfId, a);
                  a.__lsBrBuffs[bfId] = 1;
                }
              }
            }
          } catch (eBrBf) { }
        }
      }
    } catch (eTry) { log("create external setup EXC slot=" + idx + " " + eTry); }
    try { a.Attr.SetShieldToMax(); } catch (e) { }
    try {
      var BUa = (CS.GamePlay && CS.GamePlay.BattleUtils) || null;
      if (BUa && BUa.InitPlayerAutoSummonAttrFromSettings) BUa.InitPlayerAutoSummonAttrFromSettings(a, true);
    } catch (e) { }
        /* 0.4.30 (D1): no top-up here -- seatFull() in roster owns the one full bar. */
    /* 0.4.4 (captain C1): everybody enters the field with a full bar, not 100/1000. */
    try {
      ensureMaxMpAdd2({ actor: a, idx: idx, id: def.id, fesActor: fa }, "create");
      var mxMp = 0; try { mxMp = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eMx) { mxMp = 0; }
      var tgtMp = isTryoutSquad() ? Math.min(mxMp, TRYOUT_MP_CAP) : mxMp;
      var full = 0;
      if (tgtMp > 0) {
        try { a.Attr.SetMP(f2(tgtMp), MP_SLOT); full = 1; }
        catch (eSM) { try { a.Attr.ChangeMPBy(f2(tgtMp - fp(a.Attr.GetMP(MP_SLOT))), MP_SLOT); full = 1; } catch (eCM) { full = 0; } }
      }
      log("mp create-full slot=" + idx + " id=" + def.id + " max=" + Math.round(mxMp) + " tgt=" + Math.round(tgtMp) + " set=" + full);
    } catch (eCf) { log("mp create-full EXC slot=" + idx + " | " + (eCf && eCf.message ? eCf.message : eCf)); }
    try {
      if (p0 && p0.Input && !S.baseSprEntries) {
        var sr0 = p0.Input.SpecialKeyReplaces;
        var sc0 = sr0 ? num(sr0.Count != null ? sr0.Count : sr0.length) : 0;
        if (sc0 > 0) {
          S.baseSprEntries = [];
          for (var si0 = 0; si0 < sc0; si0++) {
            try { var it0 = sr0.get_Item ? sr0.get_Item(si0) : sr0[si0]; if (it0) S.baseSprEntries.push(it0); } catch (eSi0) { }
          }
        }
      }
    } catch (eSpr0) { }
    try { a.PlayerObjType = CS.GamePlay.PlayerObjType.MainHero; } catch (e) { }
    try { a.RootCaster = a; } catch (e) { }
    try { if (!a.ComboKill && CS.GamePlay.PlayerComboKill) a.ComboKill = new CS.GamePlay.PlayerComboKill(a); } catch (eCk) { }
    try { ensureBurstTrigger({ idx: idx, id: def.id, actor: a, fesActor: fa, isSelf: false }, "create"); } catch (eBt) { log("create burst EXC slot=" + idx + " " + eBt); }
    var mx = NaN; try { mx = fp(a.Attr.MaxHp); } catch (e) { }
    log("create via=createhero id=" + def.id + " logicRes=" + logicRes + " self=same=" + selfSame +
        " max=" + (isFinite(mx) ? mx.toFixed(0) : "?") + " pos=" + px.toFixed(2) + "," + py.toFixed(2) +
        " posSet=" + posSet + " actor=" + ptr(a));
    try {
      var mmC = null; for (var ci = 0; ci < S.members.length; ci++) { if (S.members[ci] && S.members[ci].actor === a) { mmC = S.members[ci]; break; } }
      if (mmC) mpSnapSeed(mmC, "create-full");
    } catch (eSeed) { }
    S.createdN = (S.createdN || 0) + 1;
    try { (S.bornChecks = S.bornChecks || []).push({ id: def.id, actor: a, wait: 60 }); } catch (e) { }
    return a;
  }
  /* ---- attribute initialisation (captain 鈶? --------------------------------
   * CreateHero() runs PlayerObj.Init + InitAsHero but does NOT recompute the HP ceiling
   * from the ActorCreateAttr we hand it, so MaxHp stayed 0.  Do what
   * BattleUtils.PlayerRefreshAttrFromFesActor does minus the FesActor part:
   *   Attr.InitAttr(ca) -> InitPlayerAutoSummonAttrFromSettings -> SetShieldToMax/SetHPToMax
   * Hard gate: max<=0 must stop the roster instead of shipping a "switchable but 1-hit" hero. */
  function initMemberAttr(m, reuseSrc) {
    var a = m.actor, mid = m.id;
    /* captain 鈸?1 (17:52:15 incident): an actor that ALREADY lives in the scene -- the self
     * player, or anything already sitting in Battle.ActorList -- must never be re-initialised.
     * Attr.InitAttr() with our hand-built ActorCreateAttr recomputed MaxHp as 0 and wrote that
     * straight over the live player's HP.  Read-only here; do not touch Attr at all. */
    if (reuseSrc === "self" || reuseSrc === "actorList") {
      var kmx = 0, khp = 0;
      try { kmx = fp(a.Attr.MaxHp); khp = fp(a.Attr.HP); } catch (e) { }
      log("attr keep id=" + mid + " max=" + (isFinite(kmx) ? kmx.toFixed(0) : "?") +
          " hp=" + (isFinite(khp) ? khp.toFixed(0) : "?") + " src=" + reuseSrc);
      if (!isFinite(kmx) || kmx <= 0) {
        log("attr init abort id=" + mid + " reason=max<=0 src=" + reuseSrc);
        return false;
      }
      return true;
    }
    /* (A): CreatePlayerSelf already ran ActorCreateAttr.InitFromHeroIdAndAttrBaseSet + InitAttr +
     * InitPlayerAutoSummonAttrFromSettings internally, so this is now read-back + hard gate only.
     * Re-running Attr.InitAttr here is exactly what produced MaxHp=0 in the 17:52 build. */
    var mx = 0, atk = "?";
    try { mx = fp(a.Attr.MaxHp); } catch (e) { }
    try { var av = fp(a.Attr.AtkBase); atk = isFinite(av) ? av.toFixed(1) : "?"; } catch (e) { }
    if (!isFinite(mx) || mx <= 0) {
      log("attr init abort id=" + mid + " reason=max<=0 src=createself");
      return false;
    }
    var exp = EXPECT_MAXHP[mid] || 0;
    log("attr init id=" + mid + " src=createself max=" + mx.toFixed(0) + " expect=" + (exp || "?") +
        " ok=" + (exp ? (mx.toFixed(0) === String(exp) ? 1 : 0) : "?") + " atk=" + atk);
    return true;
  }
  /* captain 鈸?2: repair a self player whose HP we zeroed in the 17:52 build.  Only runs when
   * HP or MaxHp is actually broken, so a healthy player never gets a free full heal here. */
  function restoreSelfHp(p0) {
    if (!p0) return;
    var hp = 0, mx = 0;
    try { hp = fp(p0.Attr.HP); mx = fp(p0.Attr.MaxHp); } catch (e) { return; }
    if (isFinite(mx) && mx > 0 && isFinite(hp) && hp > 0) return;      /* healthy: nothing to do */
    var why = "hp=" + hp + " max=" + mx;
    try {
      var bj = BJ.Instance;
      var fes = (bj && bj.GetFesActor) ? bj.GetFesActor() : null;
      var BU = (CS.GamePlay && CS.GamePlay.BattleUtils) || null;
      if (fes) { var bjs2 = BUJS(); if (bjs2 && bjs2.PlayerRefreshAttrFromFesActor) bjs2.PlayerRefreshAttrFromFesActor(p0, fes); }
      else log("self hp refresh skip reason=" + (fes ? "no-BattleUtils" : "no-fesActor"));
    } catch (e) { log("self hp refresh fail " + e); }
    try { p0.Attr.SetDeadHP(0); } catch (e) { }
    try { p0.Attr.SetHPToMax(); } catch (e) { log("self hp SetHPToMax fail " + e); }
    var hp2 = hp, mx2 = mx;
    try { hp2 = fp(p0.Attr.HP); mx2 = fp(p0.Attr.MaxHp); } catch (e) { }
    log("self hp restored id=" + num(p0.BaseID) + " hp=" +
        (isFinite(hp2) ? hp2.toFixed(0) : "?") + "/" + (isFinite(mx2) ? mx2.toFixed(0) : "?") +
        " was=" + why);
  }
  function isTrainingAutoRecover() {
    try {
      var SM = CS.SettingsManager ? CS.SettingsManager.Instance : null;
      if (!SM) {
        var CU = req("Core/Util");
        var U2 = CU && (CU.U || (CU.default && CU.default.U) || CU);
        if (U2 && U2.GetSingleton && CS.SettingsManager) SM = U2.GetSingleton(CS.SettingsManager);
      }
      return !!(SM && SM.MiscSettings && SM.MiscSettings.TrainingAutoRecover);
    } catch (e) { return false; }
  }
  function syncTryoutBuffsForActor(a) {
    try {
      if (!a || !a.BuffMgr || !isTryoutSquad()) return 0;
      if (isTrainingAutoRecover()) {
        a.BuffMgr.AddBuff("train_add_SPMP", f2(9999), f2(50), 1, null);
        a.BuffMgr.AddBuff("train_InheritedSpeedUp", f2(9999), f2(2), 1, null);
      } else {
        a.BuffMgr.Remove("train_add_SPMP");
        a.BuffMgr.Remove("train_InheritedSpeedUp");
      }
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }
  function installTryoutHooks() {
    if (S.tryoutHooksDone) return;
    S.tryoutHooksDone = 1;
    G.__lsTryoutOnHpRecover = function () {
      try {
        if (!isTryoutSquad() || !S.members) return;
        refreshBump("tryout-hp-recover");
        for (var i = 0; i < S.members.length; i++) {
          var m = S.members[i];
          if (!m || m.dead || !m.actor || !m.actor.Attr) continue;
          try { m.actor.Attr.SetHPToMax(); } catch (eS) { }
          var mx = fp(m.actor.Attr.HP);
          if (isFinite(mx) && mx > 0) {
            m.record = m.record || {};
            m.record.hp = mx;
            var st = stOf(m);
            st.hp = mx; st.seeded = 1; st.seq = S.refreshSeq | 0; st.at = nowMs();
          }
        }
      } catch (e) { }
    };
    G.__lsTryoutOnMpRecover = function () {
      try {
        if (!isTryoutSquad() || !S.members) return;
        var maxSlots = 12;
        try { if (CS.GamePlay && CS.GamePlay.ActorAttrMgr && CS.GamePlay.ActorAttrMgr.MAX_MP_SLOT) maxSlots = num(CS.GamePlay.ActorAttrMgr.MAX_MP_SLOT); } catch (eM) { }
        for (var i = 0; i < S.members.length; i++) {
          var m = S.members[i];
          if (!m || m.dead || !m.actor || !m.actor.Attr) continue;
          for (var s = 0; s < maxSlots; s++) {
            try { m.actor.Attr.ChangeMPBy(f2(999), s); } catch (eC) { }
          }
          try {
            var mpCapChk = fp(m.actor.Attr.GetMP(MP_SLOT));
            if (isFinite(mpCapChk) && mpCapChk > TRYOUT_MP_CAP) {
              try { m.actor.Attr.SetMP(f2(TRYOUT_MP_CAP), MP_SLOT); }
              catch (eTc) { try { m.actor.Attr.ChangeMPBy(f2(TRYOUT_MP_CAP - mpCapChk), MP_SLOT); } catch (eTc2) { } }
            }
          } catch (eCapR) { }
          try {
            var mpNow = fp(m.actor.Attr.GetMP(MP_SLOT));
            var mpCap = fp(m.actor.Attr.GetMPMax(MP_SLOT));
            S.mpSnap = S.mpSnap || {};
            S.mpSnap[mpKeyOf(m)] = { mp: mpNow, max: mpCap || 100, at: nowMs() };
            m.record = m.record || {};
            m.record.mp = mpNow;
            var st = stOf(m);
            st.mp = mpNow; st.at = nowMs();
          } catch (eSn) { }
        }
      } catch (e) { }
    };
    function hookUI(modPath) {
      try {
        var M = req(modPath);
        var UC = M && (M.default || M);
        var UP = UC && UC.prototype;
        if (!UP || UP.__lsTryoutUiHook) return;
        if (typeof UP.OnHpRecover === "function") {
          var oHp = UP.OnHpRecover;
          UP.OnHpRecover = function () {
            var r = oHp.apply(this, arguments);
            try { if (typeof G.__lsTryoutOnHpRecover === "function") G.__lsTryoutOnHpRecover(); } catch (e) { }
            return r;
          };
        }
        if (typeof UP.OnMpRecover === "function") {
          var oMp = UP.OnMpRecover;
          UP.OnMpRecover = function () {
            var r = oMp.apply(this, arguments);
            try { if (typeof G.__lsTryoutOnMpRecover === "function") G.__lsTryoutOnMpRecover(); } catch (e) { }
            return r;
          };
        }
        UP.__lsTryoutUiHook = 1;
      } catch (e) { }
    }
    hookUI("Window/Battle/BattleUITryoutMode");
    hookUI("Window/Battle/BattleUITryoutMode_Mobile");
    try {
      var BTM = req("GamePlay/Battle/BattleTryout");
      var BTC = BTM && (BTM.default || BTM);
      if (BTC && BTC.prototype && !BTC.prototype.__lsTryoutExitHook) {
        if (typeof BTC.prototype.BattleExit === "function") {
          var oEx = BTC.prototype.BattleExit;
          BTC.prototype.BattleExit = function () {
            try {
              G.__lsTryoutSquad = null;
              G.__lsSquadIntent = 0;
              G.__lsSquadOwns = false;
            } catch (e) { }
            return oEx.apply(this, arguments);
          };
        }
        BTC.prototype.__lsTryoutExitHook = 1;
      }
    } catch (eBt) { }
  }
  function ensure(battle) {
    if (!battle) return false;
    try { if (battleCls() === "BattleTryout") installTryoutHooks(); } catch (eTh) { }
    /* 0.9.3 isolation (captain C): the squad only runs for the battle entered through our
     * lobby fork (T / click the hint line). G.__lsSquadIntent is one-shot; we latch it to the
     * battle so a normal single-player run never builds the 4-person roster. */
    var hasIntent = hasSquadIntentForRun();
    if (!squadGate("run", "ensure")) {
      if (S.members && S.members.length > 0) {
        try { saveSettlementSnapshot("not-rogue"); } catch (eSsn) { }
        S.members = []; S.active = -1; S.battle = null; S.builtBid = null; S.rosterSkipKey = null; S.runJointMult = 0; S.runSquadSize = 0; S.scaledMonsters = {}; S.sharedRes = null;
        G.__lsSquadOwns = false;
      }
      if (S.offLogged !== 1) { S.offLogged = 1; log("squad off reason=not-rogue cls=" + (battleCls() || "?")); try { squadEnvOnce(); } catch (eEnv0) { } }
      clearTransientSlState();
      return false;
    }
    try { squadEnvOnce(); } catch (eEnv) { }
    if (!hasIntent) {
      if (S.offLogged !== 2) { S.offLogged = 2; log("squad off reason=no-intent cls=" + (battleCls() || "?") + " run=" + runKeyOf(currentRunDungeon())); }
      return false;
    }
    /* 0.9.4: consume the one-shot intent exactly once per RUN, and only for a live battle. */
    if (G.__lsSquadIntent && (S.intentRunDungeon || isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && battle && battle.PlayerSelf) {
      try {
        if (!(typeof S.runJointMult === "number" && S.runJointMult >= 1 && S.runJointMult <= 10)) {
          S.runJointMult = jointMult();
        }
        if (S.__lsSettlementSnap && S.intentRunDungeon && S.__lsSettlementSnap.dungeon && S.__lsSettlementSnap.dungeon !== S.intentRunDungeon) {
          S.__lsSettlementSnap = null;
        }
        if (S.intentRunDungeon && !S.slSkipNextPersist) persistActiveRun(S.intentRunDungeon, S.cfgIds || squadCfg());
        G.__lsSquadIntent = 0; S.intentBattle = battle;
        S.potRunBid = null; G.__lsPotOwnById = {}; G.__lsPotOwn = {};
        var modeTag = isBossRushSquad() ? "bossrush" : (isChallengeSquad() ? "challenge" : (isTryoutSquad() ? "tryout" : "run"));
        log("squad intent=0 consumed=" + modeTag + " dungeon=" + runKeyOf(S.intentRunDungeon) + " mult=" + effectiveJointMult());
      } catch (eIC) { }
    }
    if (S.battle && S.battle !== battle) {
      /* t63: never carry native refs across scenes */
      S.roomKey = null; S.roomPend = null; S.mpPend = null; S.roomTx = 0; S.pendingHeavy = null; S.pendingCamDiag = null; S.pendingSwitch = -1; S.pendingDeact = -1;
      /* a new battle earns its own intent -- but never drop the latch of the battle we are
       * entering when that one is not a rogue run yet (lobby -> run transition). */
      try { if (!rogueNow()) S.intentBattle = null; } catch (eIb0) { }
      S.jsbRef = null; S.dieFn = null;
      /* 0.3.9 (captain a): the pinned self projection must not survive a battle change. */
      try { for (var mi = 0; mi < S.members.length; mi++) { var mm = S.members[mi]; if (mm) { mm.normOnce = 0; mm.seatFullDone = 0; mm.seatFull = 0; } if (mm && mm.isSelf) mm.fesActor = null; } } catch (eM) { }
      try { for (var kf in FA_BY_ACTOR) delete FA_BY_ACTOR[kf]; } catch (eF) { }
      /* 0.3.10 (captain 3): a new battle means the old actors are gone.  Drop the roster so the
       * next ensure() rebuilds it -- otherwise hotkeys keep pointing at dead objects (SL case). */
      try {
        saveSettlementSnapshot("battle-changed");
        var keepActive = S.active;
        S.members = [] ; S.builtBid = null; S.active = -1; S.rosterSkipKey = null;
        S.blueById = {}; S.azureById = {};
        S.mpSnap = {}; S.mpSkipAt = {};      /* 0.4.0-a: new battle == new game, snapshots die with it */
        log("roster rebuild reason=battle-changed n=0 was-active=" + keepActive);
      try { for (var _rb = 0; _rb < S.members.length; _rb++) { if (S.members[_rb]) ensureBlue(S.members[_rb], "rebuild"); } } catch (eBl3) { log("blue chk blocked reason=rebuild | " + eBl3); }
      } catch (eRB) { }
      txLog("battle changed refs cleared");
      try { log("mp sample end reason=battle-changed"); } catch (eS0) { }
    }
    /* ---- F5 gate -------------------------------------------------------------
     * Only a LIVE battle with a real self player may spawn the roster.  At 17:36:07
     * ensure() ran during the loading/lobby screen (BattleState != Run, UIMain null)
     * and polluted the scene with four half-initialised heroes (hp=NaN/NaN,
     * `hud fail ... reading 'Q'`, projection id=100301).  One skip line per state. */
    var st = null, ps = null;
    try { st = battle.BattleState; } catch (e) { }
    try { ps = battle.PlayerSelf; } catch (e) { }
    var run = false;
    try {
      var stRun = num(CS.GamePlay.BattleState.Run);
      var stEnd = num(CS.GamePlay.BattleState.End);
      var stN = num(st);
      run = (st === CS.GamePlay.BattleState.Run || st === CS.GamePlay.BattleState.End || stN === stRun || stN === stEnd);
      if (!run && stN === 0 && !isEnterStageInFlight()) {
        var bji = BJ.Instance;
        if (S.members.length >= targetSquadSize() || (bji && bji.UIMain)) run = true;
      }
    } catch (e) { run = false; }
    try { if (battleCls() === "BattleLobby") run = false; } catch (eL) { }
    var actorOk = true;
    try { if (ps && ps.Actor !== undefined) actorOk = !!ps.Actor; } catch (e) { actorOk = true; }
    var selfOk = false;
    try { selfOk = !!ps && !!ps.Attr && actorOk; } catch (e) { selfOk = false; }
    if (!run || !selfOk) {
      var sk = "ensure skip state=" + st + " self=" + (selfOk ? 1 : 0);
      if (S.skipKey !== sk) { S.skipKey = sk; log(sk); }
      return false;
    }
    S.skipKey = null;
    /* one roster per battle instance: never build twice for the same BattleBase */
    try {
      if (battle.__squadBid === undefined) battle.__squadBid = ++__squadSeq;
      if (S.builtBid === battle.__squadBid && S.members.length >= targetSquadSize()) return true;
    } catch (e) { }
    if (!S.battle || !samePtr(S.battle, battle) || S.potRunBid !== battle.__squadBid) {
      /* new battle object: drop everything, the old actors belong to the old scene */
      if (S.battle && !samePtr(S.battle, battle)) log("battle changed -> reset (old=" + ptr(S.battle) + " new=" + ptr(battle) + ")");
      if (!S.battle || !samePtr(S.battle, battle)) {
        S.members = []; S.stBase = {}; S.stBaseTry = {}; S.rosterEpoch = (S.rosterEpoch | 0) + 1; S.scaledMonsters = {}; S.sharedRes = null;
        S.brNetActor = undefined; S.brPvpActor = undefined; S.brPlayerId = undefined; S.brFsUid = undefined; S.brInputPid = undefined; S.brActorPvp = null;
        S.dieHook = false; S.roomHook = false; S.roomKey = null; S.skills = [];
        S.hud = null; S.ui = null; S.disabled = null; S.battle = battle;
      }
      S.potRunBid = battle.__squadBid;
      S.runTicket = (S.runTicket | 0) + 1;
      G.__lsPotOwnById = {}; G.__lsPotOwn = {};
      log("pot key run slot=" + (S.runTicket | 0) + " room=" + (S.roomKey || "-"));
    }
    if (S.members.length >= targetSquadSize()) {
      var rk = "skip:" + rosterKey();
      if (S.rosterSkipKey !== rk) { S.rosterSkipKey = rk; log("roster skip reason=already-initialized key=" + rosterKey()); }
      return true;
    }
    if (S.creating) return false;
    var p0 = null;
    try { p0 = battle.PlayerSelf; } catch (e) { }
    if (!p0) return false;

    S.runTicket = S.runTicket || (new Date().getTime().toString(36));
    S.initAttempt = (S.initAttempt || 0) + 1;
    S.createdN = 0;
    S.creating = true;
    try {
      var defs0 = idsToDefs(presetIds());
      var isBreedSlMode = !(isTryoutSquad() || isChallengeSquad() || isBossRushSquad());
      if (isBreedSlMode && S.slMemberData && !S.slSelfAttrDiff) {
        try { S.slSelfAttrDiff = computeSlSelfAttrDiff(currentRunDungeon(), S.slMemberData); } catch (eSdPre) { }
      }
      for (var i = 0; i < defs0.length; i++) {
        var def = defs0[i];
        if (S.members[i]) continue;
        var actor = null, reuse = false, reuseSrc = null;
        /* (1) the live self player, in whatever slot it happens to sit (BaseID, not index) */
        try { if (p0 && num(p0.BaseID) === def.id) { actor = p0; reuse = true; reuseSrc = "self"; } } catch (e) { }
        /* (2) an actor that already exists in Battle.ActorList with the same BaseID:
         *     never build a fifth hero for a character that is already standing there */
        if (!actor) {
          try {
            var al = battle.ActorList, an = al ? al.Count : 0;
            for (var k = 0; k < an; k++) {
              var cand = null;
              try { cand = al.get_Item(k); } catch (e) { }
              if (cand && num(cand.BaseID) === def.id) { actor = cand; reuse = true; reuseSrc = "actorList"; break; }
            }
          } catch (e) { log("actorList scan fail id=" + def.id + " " + e); }
        }
        if (!actor) actor = createMember(battle, p0, def, i);
        if (!actor) {
          var ak = "abort:" + i + ":" + (function () { try { return String(battle.__squadBid); } catch (e) { return "?"; } })();
          S.failed = 1;                       /* captain (A)-3: one bad spawn stops the whole roster, no retry */
          if (S.abortKey !== ak) { S.abortKey = ak; log("roster abort at i=" + i + " id=" + def.id); }
          return false;
        }
        var curDunR = currentRunDungeon();
        var keptSame = null;
        if (S.sameRunKeep && curDunR && S.sameRunKeep.dun === curDunR && S.sameRunKeep.rows) {
          var kr0 = S.sameRunKeep.rows[i];
          if (kr0 && kr0.id === def.id) keptSame = kr0;
          else {
            for (var kri = 0; kri < S.sameRunKeep.rows.length; kri++) {
              if (S.sameRunKeep.rows[kri] && S.sameRunKeep.rows[kri].id === def.id) { keptSame = S.sameRunKeep.rows[kri]; break; }
            }
          }
        }
        var kept = keptSame || rematMember(battle, i, def.id);
        var m = { idx: i, id: def.id, actor: actor, dead: false, alive: true, hp: 0, maxHp: 0, skills: [],
                  /* Every member owns its OWN generator result.  A reused actor's pointer can be
                   * recycled by the engine, so never key the FesActor by pointer for this. */
                  fesActor: (reuseSrc === "self" ? null : ((keptSame && keptSame.fa && fesId(keptSame.fa) === def.id) ? keptSame.fa : (faSlot(i) || genMemberFesActor(def.id, i)))),
                  isSelf: (reuseSrc === "self"),
                  selfInit: (reuseSrc === "self" && actor && actor.Input && actor.ComboKill) ? 1 : 0,
                  inputReady: (reuseSrc === "self" && actor && actor.Input && actor.ComboKill) ? 1 : 0,
                  actorIdMismatch: (function () { try { return MISM[ptr(actor)] || 0; } catch (e) { return 0; } })() };
        if (kept && kept.fa && fesId(kept.fa) === m.id) m.fesActor = kept.fa;
        if ((isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && m.fesActor && m.fesActor.skills) m.skills = cloneSkills(m.fesActor.skills);
        S.members[i] = m;
        if (reuse && !kept) {
          log("roster reuse id=" + def.id + " from=" + reuseSrc);
          /* 0.4.5: a reused actor never went through createMember, so it kept the engine's
           * 100/1000 bar.  Fill it here and seed the snapshot with that value. */
          try {
            ensureMaxMpAdd2({ actor: m.actor, idx: i, id: def.id }, "reuse");
            var mxR = fp(m.actor.Attr.GetMPMax(MP_SLOT)), curR = fp(m.actor.Attr.GetMP(MP_SLOT));
            var tgtR = isTryoutSquad() ? Math.min(mxR, TRYOUT_MP_CAP) : mxR;
            var setR = 0;
            if (Math.abs(curR - tgtR) > 1) {
              try { m.actor.Attr.SetMP(f2(tgtR), MP_SLOT); setR = 1; }
              catch (eRS) { try { m.actor.Attr.ChangeMPBy(f2(tgtR - curR), MP_SLOT); setR = 1; } catch (eRC) { setR = -1; } }
            }
            var setWhyR = (setR === 1) ? "ok" : (mxR <= 0 ? "no-cap" : (mxR <= 100 ? "cap100" : "clamp"));
      log("mp reuse-full slot=" + i + " id=" + def.id + " max=" + Math.round(mxR) + " set=" + setR + " why=" + setWhyR + " cur=" + Math.round(curR));
            try { mpSnapSeed(m, "reuse-full"); } catch (eSn) { log("mp reuse-full snap EXC " + eSn); }
          } catch (eRf) { log("mp reuse-full EXC slot=" + i + " | " + (eRf && eRf.message ? eRf.message : eRf)); }
        }
        if (!initMemberAttr(m, reuseSrc)) {             /* hard gate: max<=0 stops the build */
          var ak2 = "attr:" + i + ":" + (function () { try { return String(battle.__squadBid); } catch (e) { return "?"; } })();
          S.failed = 1;
          if (S.abortKey !== ak2) { S.abortKey = ak2; log("roster abort key=" + rosterKey() + " reason=max<=0 id=" + def.id + " step=" + i + " stop=1"); }
          return false;
        }
        try {
          if (keptSame) {
            restoreRematResources(m, keptSame);
          } else if (isBreedSlMode && S.slMemberData && S.slMemberData[def.id]) {
            restoreMemberDataOnBuild(m, S.slMemberData[def.id], reuseSrc);
          }
        } catch (eMd) { log("sl restore member EXC id=" + def.id + " " + eMd); }
        try { m.maxHp = fp(actor.Attr.MaxHp); m.hp = fp(actor.Attr.HP); } catch (e) { }
        if (reuseSrc) {
          var hpNow0 = -1, mxNow0 = -1;
          try { hpNow0 = fp(actor.Attr.HP); mxNow0 = fp(actor.Attr.MaxHp); } catch (eIc1) { }
          log("hp init-check slot=" + i + " id=" + def.id + " src=reuse hp=" + Math.round(hpNow0) + "/" + Math.round(mxNow0) + " rec=" + Math.round(m.hp || 0));
          if (isFinite(m.hp) && m.hp > 0 && hpNow0 > m.hp + 1) {
            try { actor.Attr.SetHP(f2(m.hp)); log("hp init-kept slot=" + i + " id=" + def.id + " back=" + Math.round(fp(actor.Attr.HP)) + " rec=" + Math.round(m.hp)); }
            catch (eIk) { log("hp init-kept EXC slot=" + i + " " + eIk); }
          } else if (!(isFinite(m.hp) && m.hp > 0)) {
            log("hp init-skip slot=" + i + " id=" + def.id + " reason=no-baseline");
          }
        }
        log("roster add slot=" + i + " id=" + def.id + " actor=" + ptr(actor) + " uniqueId=" + num(actor.UniqueId) + " reuse=" + b(reuse) + " hp=" + m.hp.toFixed(1) + "/" + m.maxHp.toFixed(1));
        logMemberAttrs(m, "roster");            /* S1 self-proof: four distinct max values */
        if (reuseSrc !== "self") deactivate(m, "roster");
        try { applyBlue(m); } catch (eB) { log("blue EXC " + eB); }
        try { potClean(m, "build"); } catch (eCl) { log("pot clean EXC " + eCl); }
        try { applyAzure(m); } catch (eZ) { log("azure EXC " + eZ); }
      }
    } finally { S.creating = false; }
    /* captain 鈸?2: if the live self player came out of the roster with a broken bar
     * (hp<=0 or max<=0), put it back before the player ever gets hit again. */
    if (!rematFor(battle)) restoreSelfHp(p0);
    if (S.members.length >= ((defs0 && defs0.length) ? defs0.length : targetSquadSize())) {
      log("attr created n=" + (S.createdN || 0));
      log("roster ready n=" + S.members.length + " rosterKey=" + rosterKey());
      if (S.sameRunKeep && S.sameRunKeep.sharedRes) {
        try { S.sharedRes = Object.assign({}, S.sameRunKeep.sharedRes); } catch (eSrK2) { }
      }
      if (S.sameRunKeep) {
        log("same-run keep applied ids=" + S.sameRunKeep.ids.join(","));
        S.sameRunKeep = null;
      }
      try { syncActiveRunMemberUids(currentRunDungeon() || S.intentRunDungeon); } catch (eSu) { }
      /* 0.9.4 (C1): only a *real run* battle may consume the one-shot intent. The prepare /
       * lobby screen also passes rogueNow(), so require a live PlayerSelf as well; otherwise
       * keep the flag for the battle the player is actually about to enter. */
      try {
        var selfOk = 0; try { selfOk = (battle && battle.PlayerSelf) ? 1 : 0; } catch (eSelf0) { selfOk = 0; }
        var rg0 = 0; try { rg0 = rogueNow() ? 1 : 0; } catch (eRg0) { rg0 = 0; }
        if (rg0 && selfOk) {
          S.intentBattle = battle; G.__lsSquadIntent = 0;
          log("squad intent=0 (consumed by run battle)");
        } else {
          log("squad intent kept reason=lobby-battle rogue=" + rg0 + " self=" + selfOk);
        }
      } catch (eIB) { }
    /* 0.4.6: slot 0 never goes through activate(), so its activation chain (applyBlue,
     * applyAzure, rebind, max-MP, restore, native triggers, skill tail, paint) never ran --
     * that is why the opening hero had no 5317 in fa.potentials and no SP at all.
     * Order matters: raise MaxMpAdd2 -> rebind (rebuilds m_MaxMp) -> restore writes into the
     * new width -> build triggers -> paint. */
    var _m0 = null;
    for (var smI = 0; smI < S.members.length; smI++) {
      if (S.members[smI] && S.members[smI].isSelf && S.members[smI].actor) { _m0 = S.members[smI]; break; }
    }
    if (!_m0) _m0 = curMember();
    if (_m0 && _m0.actor) {
      /* 0.6.2: the bench gate reads S.active, so seed it before the build chain;
       * otherwise the opening hero (which never calls activate()) would be gated out. */
      try { if (S.active !== _m0.idx) markActive(_m0, "roster"); } catch (eAct0) { log("active seed early EXC " + eAct0); }
      try { applyBlue(_m0); } catch (eB0) { log("roster blue EXC " + eB0); }
      try { applyAzure(_m0); } catch (eZ0) { log("roster azure EXC " + eZ0); }
      try { rebindPlayerState(_m0, "roster", true); } catch (eRb0) { log("roster rebind EXC " + eRb0); }
      try { ensureMaxMpAdd2(_m0, "roster"); } catch (eMx0) { log("roster max EXC " + eMx0); }
      /* 0.4.30 (A): one seat-full per member, here, before the record baseline exists */
      for (var sfI = 0; sfI < S.members.length; sfI++) {
        var sfM = S.members[sfI]; if (!sfM || !sfM.actor) continue;
        try { ensureMaxMpAdd2(sfM, "roster"); } catch (eMxS) { }
        try { ensureBlue(sfM, "roster"); } catch (eBl2) { log("blue chk blocked slot=" + sfM.idx + " | " + eBl2); }
        var prior = rematMember(battle, sfM.idx, sfM.id);
        if (!prior) try { seatFull(sfM, sfM.actor, "roster"); } catch (eSfE) { log("seat full EXC slot=" + sfM.idx + " | " + eSfE); }
        try { applyAzure(sfM, "roster"); } catch (eAsR) { log("sp roster azure EXC slot=" + sfM.idx + " | " + eAsR); }
        if (!prior) { try { spFill(sfM, "roster"); } catch (eSpR) { log("sp roster fill EXC slot=" + sfM.idx + " | " + eSpR); } }
        else if (sfM !== _m0) restoreRematResources(sfM, prior);
        try { stBaseSet(sfM, sfM.actor, "roster"); } catch (eB3) { }
        try {
          var _spC = 0, _spM = 0, _ch3 = 0, _has = 0;
          try { _spC = fp(sfM.actor.Attr.GetMP(3)); _spM = fp(sfM.actor.Attr.GetMPMax(3)); } catch (eSpQ) { }
          try { _ch3 = ultraChainCount(sfM.actor); } catch (eCh) { }
          try { _has = potHas(memberFa(sfM), 5317) ? 1 : 0; } catch (eHs) { }
          log("sp roster slot=" + sfM.idx + " id=" + sfM.id + " has5317=" + _has + " chain3=" + _ch3 + " sp=" + Math.round(_spC) + "/" + Math.round(_spM));
          if (!_has) log("sp roster MISS slot=" + sfM.idx + " id=" + sfM.id + " reason=no-5317");
        } catch (eSpL) { }
      }
      /* the native builder writes onto Battle.PlayerSelf, so project this member first */
      try { installSpecWidgetHook(); } catch (eSwh0) { }
      try { installBreedBlessHook(); } catch (eBbh0) { }
      initProjections();
      try { if (_m0.fesActor) setProjection(_m0.fesActor); } catch (eRp) { }
      if ((isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && _m0.fesActor && _m0.fesActor.skills) _m0.skills = cloneSkills(_m0.fesActor.skills);
      try { rebuildSpr(_m0.actor, "roster"); } catch (eSpr0) { }
      try { spEnsureTrigger(_m0, "roster"); } catch (eRTr) { }
      try { if (BJ.Instance && BJ.Instance.applyTeacherSkillToPlayer && _m0.fesActor && _m0.fesActor.skills && _m0.fesActor.skills.length) BJ.Instance.applyTeacherSkillToPlayer(_m0.actor, _m0.fesActor); } catch (eTs0) { }
      try { syncMemberBlessTriggers(_m0, "roster"); } catch (eMb0) { }
      try { ensureBurstTrigger(_m0, "roster"); } catch (eBt0) { }
      try { bindInput(_m0, "roster"); } catch (eBi0) { }
      var priorSelf = rematMember(battle, _m0.idx, _m0.id);
      if (priorSelf) restoreRematResources(_m0, priorSelf);
      else if (isBreedSlMode && S.slMemberData && S.slMemberData[_m0.id]) {
        restoreMemberSlResources(_m0, S.slMemberData[_m0.id], "self", "roster-post");
      }
      if (!priorSelf && isBreedSlMode && S.slMemberData) {
        for (var slI = 0; slI < S.members.length; slI++) {
          var slM = S.members[slI];
          if (!slM || slM === _m0) continue;
          if (S.slMemberData[slM.id]) restoreMemberSlResources(slM, S.slMemberData[slM.id], "create", "roster-standby");
          else if (!slM.dead) restoreMemberSlResources(slM, { dead: 0 }, "create", "roster-standby");
        }
      }
      if (rematFor(battle) && rematFor(battle).sharedRes) S.sharedRes = rematFor(battle).sharedRes;
      initSharedRes(_m0.actor, false);
      syncSharedResFromDungeonFloor(S.sharedRes);
      syncSharedResToMembersFes(S.sharedRes);
      applySharedResAll("roster");
      try { saveSettlementSnapshot("roster"); } catch (eSsr) { }
      try { spPaint(_m0, "roster"); } catch (eR3) { log("roster draw EXC " + eR3); }
      try {
        var uimB0 = BJ.Instance && BJ.Instance.UIMain;
        if (uimB0 && uimB0.ShowPlayerStatus && _m0.actor) uimB0.ShowPlayerStatus(_m0.actor);
        if (uimB0 && uimB0.RefreshBlessStatusUI) uimB0.RefreshBlessStatusUI(true);
        refreshBlessHudList(uimB0, _m0);
      } catch (eRb0) { }
      try { spRefreshSkillBtn(); } catch (eRs0) { }
      try { syncActorSpecWidget(_m0, "roster"); } catch (eSw0) { }
      try { refreshResHud(); } catch (eRh0) { }
      try { stBaseSet(_m0, _m0.actor, "roster"); } catch (eB4) { }
      try { hudWrite(_m0, "roster"); } catch (eR2) { }
      try { spGrantDiag(_m0, "roster"); } catch (eG1) { }
  try { spPotCheck(_m0, "roster"); } catch (ePC0) { }
      var _potN0 = -1;
      try { var _fa0 = memberFa(_m0); _potN0 = _fa0 && _fa0.potentials ? num(_fa0.potentials.length != null ? _fa0.potentials.length : _fa0.potentials.Count) : -1; } catch (eP0) { _potN0 = -1; }
      for (var ttI = 0; ttI < S.members.length; ttI++) {
        var ttM = S.members[ttI];
        if (ttM && ttM.actor) { try { ensureTagTriggers(ttM, "roster"); } catch (eTtR) { } }
      }
      log("roster activate slot=" + _m0.idx + " id=" + _m0.id + " pots=" + _potN0 + " azure=1 mp=1 sp=1");
    } else log("roster activate skip reason=no-current-member");
      /* 0.3.25: slot 0 is the engine PlayerSelf -- it never goes through activate, so
       * nobody repaired its historical duplicates until now. */
      for (var pi = 0; pi < S.members.length; pi++) {
        var pm0 = S.members[pi];
        if (!pm0 || !pm0.isSelf) continue;
        try { potFixAll(memberFa(pm0), "self-roster"); } catch (ePA) { log("pot fixall EXC " + ePA); }
      }
      try {
        /* 0.2.8: seed S.active from the actor that really is PlayerSelf, so the very first HUD
         * refresh already shows one highlighted cell (captain: row0 active=true / apiActive=0). */
        var initSelf = curMember() || S.members[0];
        if (initSelf && (S.active === undefined || S.active === null)) markActive(initSelf, "roster");
        else if (initSelf && S.active !== initSelf.idx) markActive(initSelf, "roster-realign");
      } catch (eAct) { log("active seed fail " + eAct); }
      try { S.builtBid = battle.__squadBid; } catch (e) { }
      initProjections();
      snapshotSkills(battle);
      /* Final bottom-left UI sync after S.active, projection, and S.skills are all settled. */
      if (_m0 && _m0.actor) {
        try {
          hudInvalidate(_m0.actor, "roster-end");
          var uimEnd = BJ.Instance && BJ.Instance.UIMain;
          if (uimEnd && uimEnd.ShowPlayerStatus) uimEnd.ShowPlayerStatus(_m0.actor);
          var ssEnd = uimEnd && uimEnd.R ? uimEnd.R.SelfStatus : null;
          if (ssEnd && typeof ssEnd.RefreshMp === "function") ssEnd.RefreshMp();
          if (uimEnd && uimEnd.RefreshBlessStatusUI) uimEnd.RefreshBlessStatusUI(true);
          refreshBlessHudList(uimEnd, _m0);
          if (BJ.Instance && BJ.Instance.RefreshTeacherSkills) BJ.Instance.RefreshTeacherSkills(!isEnterStageInFlight() && !isPlayerSkillCmdBlocked());
          spRefreshSkillBtn();
          syncActorSpecWidget(_m0, "roster-end");
        } catch (eUiEnd) { }
      }
      installDeathHook(battle);
    installNotifyDieHook();
      installRoomHook(battle);
      if (!S.roomKey) { try { var _rkInit = roomKeyOf(battle); if (_rkInit && _rkInit.key) S.roomKey = _rkInit.key; } catch (eRkI) { } }
      try { syncAllMembersSanBuffs("roster"); } catch (eSnR) { }
      try {
        for (var spRi = 0; spRi < S.members.length; spRi++) {
          if (S.members[spRi] && S.members[spRi].actor) syncMemberSpecialRoomTriggers(S.members[spRi], "roster");
        }
      } catch (eSpR) { }
      if (S.slSkipNextPersist) {
        S.slSkipNextPersist = 0;
      } else {
        try { if (S.intentRunDungeon) persistActiveRun(S.intentRunDungeon, S.cfgIds || squadCfg()); } catch (ePar) { }
      }
      S.slMemberData = null;
      S.slSharedRes = null;
      S.slSelfAttrDiff = null;
      if (rematFor(battle)) S.rosterRemat = null;
      consistency("roster-ready");
      return true;
    }
    return false;
  }

  function byActor(a) {
    if (!a) return null;
    for (var i = 0; i < S.members.length; i++) { try { if (S.members[i] && samePlayer(S.members[i].actor, a)) return S.members[i]; } catch (e0) { } }
    /* the disposed-wrapper path: Pointer/BaseID may throw, but UniqueId is cached on our side */
    var uid = 0; try { uid = num(a.UniqueId) || 0; } catch (e1) { uid = 0; }
    if (uid > 0) for (var j = 0; j < S.members.length; j++) {
      try { if (S.members[j] && S.members[j].uid === uid) return S.members[j]; } catch (e2) { }
    }
  /* 0.3.11 (captain): the dead wrapper may expose neither Pointer nor BaseID -- the only thing
   * still readable was our own FA uid (9000xx).  Try faUid / cached uid / hero id before giving up. */
  var du = 0; try { du = faUid(a) || 0; } catch (e6) { du = 0; }
  if (du > 0) for (var q = 0; q < S.members.length; q++) {
    try {
      var mem = S.members[q]; if (!mem) continue;
      var mu = 0; try { mu = faUid(memberFa(mem)) || 0; } catch (e7) { mu = 0; }
      if (mu > 0 && mu === du) return mem;
      if (num(mem.uid) > 0 && num(mem.uid) === du) return mem;
      if (num(mem.id) > 0 && num(mem.id) === du) return mem;
    } catch (e8) { }
  }
    return null;
  }
  function nextAlive() {
    for (var i = 0; i < S.members.length; i++) if (S.members[i] && !S.members[i].dead) return S.members[i];
    return null;
  }
  function curMember() { try { return byActor(S.battle.PlayerSelf); } catch (e) { return null; } }
  /* 0.2.8 (captain): S.active is the single source of truth for "which member is the main actor".
   * snapshot() and __squadApi.active both read it; H-03 (highlight) had no number to read before. */
  function markActive(m, why) {
    if (!m) return;
    S.active = m.idx;
    for (var i = 0; i < S.members.length; i++) { var x = S.members[i]; if (x) x.active = (x === m); }
    log("active slot=" + m.idx + " id=" + m.id + " why=" + why);
  }
  function clearActive(m) {
    if (m) m.active = false;
    if (m && S.active === m.idx) S.active = null;
  }

  /* Machine-readable per-member attribute line (captain's S1 self-proof that every hero
   * got its OWN Attr): four lines must show four DIFFERENT max values when created from
   * four different HeroConfigs.  If all four equal slot0's numbers, `baseAttrs`/Attr bled
   * through and createMember must switch to the coop path
   * (ActorAttrBaseSetWrapper.Apply(null, FesActorMergeBaseActiveAttrs(m.fesActor))). */
  function logMemberAttrs(m, why) {
    if (!m || !m.actor) return;
    var a = m.actor, hp = NaN, hpm = NaN, mp = NaN, mpm = NaN, sp = NaN, spm = NaN;
    try { hp = fp(a.Attr.HP); hpm = fp(a.Attr.MaxHp); } catch (e) { }
    try { mp = fp(a.Attr.GetMP(MP_SLOT)); mpm = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e) { }
    try { sp = fp(a.Attr.GetMP(3)); spm = fp(a.Attr.GetMPMax(3)); } catch (e) { }
    /* 0.3.2 perf: `why=activate` used to print on every projectionGate tick; only print when the
     * numbers actually moved (or when the caller is a real state change). */
    var sig = hp.toFixed(0) + "/" + hpm.toFixed(0) + "|" + mp.toFixed(0) + "|" + sp.toFixed(0);
    if (why === "activate" && m.__logSig === sig) return;
    m.__logSig = sig;
    log("member slot=" + m.idx + " id=" + m.id + " hp=" + hp.toFixed(0) + "/" + hpm.toFixed(0) +
        " mp=" + mp.toFixed(0) + "/" + mpm.toFixed(0) + " sp=" + sp.toFixed(0) + "/" + spm.toFixed(0) +
        " why=" + why);
  }

  function prepareDeadLinger(m) {
    if (!m || !m.actor) return;
    try { mpSnapSeed(m, "leave:dead"); } catch (eSd0) { }
    try { if (isActorInBurst(m.actor)) clearActorBurst(m, "dead"); } catch (eCb) { }
    clearActive(m);
    var a = m.actor;
    m.shield = 0;
    m.hp = 0;
    m.record = m.record || {};
    m.record.hp = 0;
    disableBehit(a, m);
    try { mpRecord(m); } catch (eMr) { }
    try { spRecord(m); } catch (eSr) { }
  }

  function deactivate(m, why) {
    if (why !== "dead-end") {
      try { mpSnapSeed(m, "leave:" + why); } catch (eSd0) { }
    }
    if (!m || !m.actor) return;
    if (why === "swap-out" || why === "deferred" || why === "die") {
      try { if (isActorInBurst(m.actor)) clearActorBurst(m, why); } catch (eCb) { }
    }
    clearActive(m);                  /* 0.2.8: a benched member is never the active one */
    var a = m.actor, l = "?", r = "?", hb = "?";
    try { m.shield = fp(a.Attr.Shield); } catch (eSh0) { m.shield = NaN; }
    if (isFinite(m.shield)) log("sh sample slot=" + m.idx + " id=" + m.id + " cur=" + Math.round(m.shield) + " max=" + Math.round(m.shield) + " why=leave:" + why);
    var hpc = NaN;
    try { hpc = fp(a.Attr.HP); } catch (e) { }
    if (isFinite(hpc)) m.hp = hpc;   /* Squad.record(slot,{hp}) -- only THIS actor's Attr */
    try { if (typeof a.SetLogicAlpha === "function") a.SetLogicAlpha(1); } catch (eLa) { }
    try {
      if (isBossRushSquad() && a) {
        if (S.brNetActor === undefined) S.brNetActor = !!a.NetActor;
        if (S.brPvpActor === undefined) S.brPvpActor = !!a.PVPActor;
        if (S.brPlayerId === undefined && a.PlayerID !== undefined) S.brPlayerId = a.PlayerID;
        if (S.brFsUid === undefined && a.PlayerIDForFS64) S.brFsUid = a.PlayerIDForFS64;
        if (S.brInputPid === undefined && a.Input && a.Input.PlayerId !== undefined) S.brInputPid = num(a.Input.PlayerId);
        if (!S.brActorPvp) S.brActorPvp = findBossRushActorPvp(a);
        a.NetActor = false;
        a.PVPActor = false;
        try { a.PlayerIDForFS64 = (typeof BigInt === "function") ? BigInt(0) : 0; } catch (eZDe) { }
      }
    } catch (eBrDe) { }
    try {
      if (a.Input && typeof a.Input.RemoveAllInputCmdBlock === "function") {
        var blkSrc = (CS.GamePlay && CS.GamePlay.InputCmdBlockSource && CS.GamePlay.InputCmdBlockSource.Script !== undefined)
          ? CS.GamePlay.InputCmdBlockSource.Script : 2;
        a.Input.RemoveAllInputCmdBlock(blkSrc);
      }
    } catch (eIb) { }
    /* leave the field: grant no-FX invincibility + disable hitboxes BEFORE stopping logic
     * so RefreshHitBoxs() applies the flag and stray AoEs/true damage cannot touch benched HP. */
    if (!m.dead && why !== "dead" && why !== "dead-end") {
      try { if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") a.BuffMgr.AddBuff("2207", f2(9999), f2(1), 1, a); } catch (eB2207) { }
    }
    disableBehit(a, m);
    try { a.SetLogicActive(false, false); } catch (e) { }
    try { captureOffFieldCds(m, why); } catch (eCdC) { }
    try { cleanupTetheredBulletsOnDeactivate(a, m, why); } catch (eTb) { }
    try { syncRachelCompanions(a, m, false, why); } catch (eRcH) { }
    try { syncTaokakaClones(a, m, false, why); } catch (eTkH) { }
    try { syncCellsCompanions(a, m, false, why); } catch (eClH) { }
    try { stopShieldVfxOnActor(a, m); } catch (eSvOff) { }
    try { a.SetRenderActive(false); } catch (e) { }
    try { l = b(a.LogicActiveState); r = b(a.RenderActiveState); hb = b(a.BehitBoxMgr.m_behitBoxEnabled); } catch (e) { }
    mpRecord(m);                    /* 0.3.21: bench time stamp for regen */
    try {
      var vL = mpOf(a);
      log("mp leave slot=" + m.idx + " id=" + m.id + " cur=" + vL.mp + " max=" + vL.max
          + " rate=" + vL.rate + " rateSrc=" + (vL.rate > 0 ? "native" : "fallback")
          + " atMs=" + Math.round(nowMs()));
    } catch (eML) { log("mp leave EXC " + eML); }
    log("deactivate slot=" + m.idx + " id=" + m.id + " reason=" + why + " logic=" + l + " render=" + r + " behit=" + (m.behitOn ? "true" : "false") + " engineBehit=" + hb +
        " hp=" + (isFinite(m.hp) ? m.hp.toFixed(1) : "?") + " actor=" + ptr(a) + " baseId=" + idOf(a));
  }

  /* ---------------------------------------------------------------- bind
   * The touch/UI binding chain is THREE layers deep and only the last one is the
   * C# overload we know from interop:
   *   TsGameInputManager.Instance.BindPlayerAndActor(pl, fesActor, fightMode?)   (window/../Manager)
   *     -> window/TouchInput.js : BindPlayerAndActor(pl, fesActor)               (JS wrapper, 2 args)
   *        -> csharp GamePlay.TouchInput.BindPlayerAndActor(pl, actorId, style,
   *             List<uint> potentials, List<uint> inheritSkillIds)                (5 args, token 100706612)
   * The JS wrapper builds BOTH lists from the fesActor (potentials[].id, skills[].id)
   * and, critically, right after the C# call it evaluates
   *   R.VirtualButtonOverload.gameObject.SetActive(this.fightMode && R.VirtualButtonOverload.Available)
   * so the combo/overload button only becomes visible through this path.
   *
   * Calling TsGameInputManager.BindPlayerAndActor with 5 args is a TRAP: its JS signature is
   * (pl, fesActor, fightMode) -- a number in the 2nd position makes i?.id === undefined -> 0.
   * We therefore always go through the JS wrapper with a real fesActor object.
   */
  /* 0.3.10 (captain 2): U/O combos and SP only take effect when THIS actor's PlayerInput has the
   * special-key replace table.  Ported from local-switch 0.62.2 buildSpr(): three templates
   *   U -> Attack + Skill(0.01)   O -> Dash + Skill(0.01)   ? -> Attack + Summon(0.01)
   * rebuilt on every activate because the table lives on the actor's own Input object. */
  function rebuildSpr(a, why) {
    var n = 0;
    try {
      var inp = a && a.Input;
      if (!inp) { log("spr skip reason=no-input"); return 0; }
      var dest = null; try { dest = inp.SpecialKeyReplaces; } catch (e3) { }
      if (!dest) { log("spr skip reason=no-dest"); return 0; }
      var curCnt = 0; try { curCnt = num(dest.Count != null ? dest.Count : dest.length); } catch (eCc) { curCnt = 0; }
      if (curCnt >= 3) {
        return curCnt;
      }
      if (S.baseSprEntries && S.baseSprEntries.length && curCnt === 0) {
        for (var bi = 0; bi < S.baseSprEntries.length; bi++) {
          try { dest.Add(S.baseSprEntries[bi]); n++; } catch (eBa) { }
        }
        curCnt = n;
      }
      var have = {};
      for (var hi = 0; hi < curCnt; hi++) {
        try {
          var he = dest.get_Item ? dest.get_Item(hi) : dest[hi];
          if (he && he.SpecialCmd !== undefined) have[num(he.SpecialCmd)] = 1;
        } catch (eHe) { }
      }
      var EType = CS.GamePlay.PlayerInputSpecialKeyReplace;
      var DType = CS.GamePlay.InputCmdAndDelay;
      if (!EType || !DType) { log("spr skip reason=no-types E=" + !!EType + " D=" + !!DType); return n; }
      var EN = null; try { EN = CS.GamePlay.InputCmd; } catch (e0) { }
      var NAMES = { 1: "Attack", 3: "Skill", 5: "Summon", 55: "Dash" };
      function cv(n0) { try { var nm = NAMES[n0]; if (nm && EN[nm] !== undefined) return EN[nm]; } catch (e1) { } return n0; }
      var tpl = [[31, [[1, 0], [3, 0.01]]], [32, [[55, 0], [3, 0.01]]], [34, [[1, 0], [5, 0.01]]]];
      for (var i = 0; i < tpl.length; i++) {
        if (have[tpl[i][0]]) continue;
        try {
          var e = new EType();
          e.SpecialCmd = tpl[i][0];
          var lst = new ($generic(CS.System.Collections.Generic.List$1, DType))();
          for (var j = 0; j < tpl[i][1].length; j++) {
            var dd = new DType();
            dd.Cmd = cv(tpl[i][1][j][0]);
            try { dd.Delay = tpl[i][1][j][1]; } catch (eD) { }
            try { lst.Add(dd); } catch (eA) { }
          }
          try { e.DestCmds = lst; } catch (eS) {
            for (var k = 0; k < lst.Count; k++) { try { e.DestCmds.Add(lst.get_Item(k)); } catch (eK) { } }
          }
          dest.Add(e);
          n++;
        } catch (e4) { log("spr build err i=" + i + " " + e4); }
      }
    } catch (e5) { log("spr err=" + e5); }
    log("spr slot=" + (a && a.idx !== undefined ? a.idx : "?") + " n=" + n + " why=" + (why || "activate"));
    return n;
  }
  function bindInput(m, why) {
    var pl = m && m.actor, fa = m && m.fesActor;
    if (!pl || !fa) { log("bind skip slot=" + (m ? m.idx : "?") + " reason=no-actor"); return false; }
    var TIM = null, ti = null;
    try { TIM = req("Manager/TsGameInputManager"); TIM = TIM && (TIM.default || TIM); ti = TIM && TIM.Instance; } catch (e) { }
    /* tsTouchInput is the PC-missing touch overlay: its branch is UI only (N/M/overload icons).
     * manager.UpdateDynamicCmdBinding(playerId, heroId, style, potentialIds) is what actually
     * rebinds the command table to the new hero, and it does NOT need TouchInput. */
    if (ti && ti.tsTouchInput && typeof ti.tsTouchInput.BindPlayerAndActor === "function") {
      try { ti.tsTouchInput.BindPlayerAndActor(pl, fa); ti.tsTouchInput.SetFightMode(true); } catch (e1) { }
    }
    try {
      var style = 0;
      try { style = pl.ExtParams.GetI("InputButtonStyle", 0); } catch (e2) { }
      var pid = 0;
      try { pid = pl.Input ? pl.Input.PlayerId : -1; } catch (e3) { pid = -1; }
      var L = $generic((CS.System.Collections.Generic.List$1), (CS.System.UInt32));
      var ids = new L();
      try { for (var i = 0; i < fa.potentials.length; i++) ids.Add(fa.potentials[i].id); } catch (e4) { }
      var n = 0;
      try { n = fa.potentials ? fa.potentials.length : 0; } catch (e5) { }
      ti.manager.UpdateDynamicCmdBinding(pid, fa.id, style, ids);
      var oa = -1, da = -1;
      try { oa = ti && ti.R && ti.R.VirtualButtonOverload && ti.R.VirtualButtonOverload.Available ? 1 : 0; } catch (eoa) { }
      try { da = ti && ti.R && ti.R.VirtualButtonDynamic && ti.R.VirtualButtonDynamic.gameObject && ti.R.VirtualButtonDynamic.gameObject.activeSelf ? 1 : 0; } catch (eda) { }
      log("bind slot=" + m.idx + " id=" + fa.id + " why=" + why + " pot=" + n +
          " skills=" + (fa.skills ? fa.skills.length : -1) +
          " ovlAvail=" + (oa ? "true" : "false") + " dynActive=" + (da ? "true" : "false") +
          " playerId=" + pid + " ui=" + (ti && ti.tsTouchInput ? 1 : 0));
      /* 0.2.9: one line per bind attempt that proves the command table actually moved.
       * `why=` is kept on the line above so the existing -Group s1 / s2 assertions still match. */
      log("bind cmd ok playerId=" + pid + " actorId=" + fa.id + " pots=" + n + " style=" + style +
          " ui=" + (ti && ti.tsTouchInput ? 1 : 0) + " why=" + why);
      m.bindPending = 0;
      return true;
    } catch (e6) {
      log("bind EXC slot=" + m.idx + " id=" + fa.id + " e=" + e6);
      if (!m.bindPending) { m.bindPending = 1; }
      return false;
    }
  }
  /* P0-1 (D3 "boss cannot hit me"): a switched-in hero must have a live hitbox.  SetEnableBoxs is
   * only a bool store on ActorBehitBoxMgr (ISIL hitbox.txt:3355), so if the boxes were never built
   * (or were parented under a model that got swapped away) the flag alone changes nothing.
   * Order: flag -> if still no box, Init() -> tryCreateBox() -> RefreshHitBoxs() -> flag again. */
  function disableBehit(a, m) {
    try {
      var bm = a && a.BehitBoxMgr;
      if (bm) {
        if (typeof bm.SetEnableBoxs === "function") bm.SetEnableBoxs(false);
        if (typeof bm.RefreshHitBoxs === "function") bm.RefreshHitBoxs();
      }
      if (m) m.behitOn = 0;
    } catch (eDb) { }
  }
  function enableBehit(a, m, why) {
    if (txGuardOn() && S.roomTx && why !== "revive") { txLog("room tx skip why=room what=behit slot=" + (m ? m.idx : "?")); return false; }
    var bm = null, boxes = -1, src = "none";
    try { bm = a.BehitBoxMgr; } catch (e) { }
    if (!bm) { log("activate: behit fix failed id=" + m.id + " reason=no-mgr"); return false; }
    function count() { try { var l = bm.BehitBoxList; return l ? l.Count : -1; } catch (e) { return -1; } }
    try { bm.SetEnableBoxs(true); src = "flag"; } catch (e) { log("behit flag fail id=" + m.id + " " + e); }
    boxes = count();
    if (boxes === 0) {
      try { bm.Init(); src = "init"; } catch (e) { log("behit init fail id=" + m.id + " " + e); }
      boxes = count();
    }
    if (boxes === 0) {
      try { var go = a.gameObject; if (bm.tryCreateBox) { bm.tryCreateBox(go, 1); src = "createbox"; } } catch (e) { log("behit createbox fail id=" + m.id + " " + e); }
      try { if (bm.RefreshHitBoxs) bm.RefreshHitBoxs(); } catch (e) { }
      boxes = count();
    }
    try { bm.SetEnableBoxs(true); } catch (e) { }
    if (boxes > 0) m.behitOn = 1; else m.behitOn = 0;
    /* D3 (t41 IL): Init() only builds boxes while BehitBoxList.Count==0, SetEnableBoxs() only writes
     * a flag, and that flag is applied inside refreshBox0().  After a model swap the live boxes still
     * hang under the OLD (now inactive) GameObject, so reparent them and then refresh. */
    var own = 0;
    var rep = 0;
    try {
      var newGo = a.ActorModel && a.ActorModel.gameObject;
      var lb = bm.BehitBoxList;
      if (newGo && lb && lb.Count > 0) {
          /* 0.3.0 Bug3 搂4: this loop used to NRE mid-way (one bad box aborted the whole body swap).
           * Boxes whose owner is already HP-zero must not be touched, and every engine call is
           * isolated so a failing box leaves `reparented` at its current count instead of throwing. */
          for (var bi = 0; bi < lb.Count; bi++) {
            var bx = null;
            try { bx = lb.get_Item ? lb.get_Item(bi) : lb[bi]; } catch (eB0) { continue; }
            if (!bx) continue;
            try {
              var ownB = null;
              try { ownB = bx.Owner; } catch (eB1) { /* keep the counter */ }
              if (ownB && ownB.Attr && ownB.Attr.IsHPZero) continue;
              var tf = bx.transform; if (!tf) continue;
              if (tf.parent !== newGo.transform) { tf.SetParent(newGo.transform, false); rep++; }
          /* 0.3.12 (B): procOneBehitCol() reads BehitBox.Owner and pays damage to THAT actor;
           * after a switch the box still pointed at the parked member -> hits were swallowed. */
          try { if (bx.Owner !== a) { bx.Owner = a; own++; } } catch (eBown) { log("behit own err=" + eBown); }
            } catch (eB2) { log("behit reparent box#" + bi + " err=" + eB2); }
          }
        }
    } catch (e9) { log("behit reparent err=" + e9); }
    try { if (bm.RefreshHitBoxs) bm.RefreshHitBoxs(); } catch (e10) { log("behit refresh err=" + e10); }
    var folder = "?";
    try {
      var lbF = bm.BehitBoxList;
      var bF = lbF && lbF.Count > 0 ? (lbF.get_Item ? lbF.get_Item(0) : lbF[0]) : null;
      var newGoF = a.ActorModel && a.ActorModel.gameObject;
      if (bF && newGoF && bF.transform) folder = (bF.transform.parent === newGoF.transform) ? "same" : "other";
    } catch (eFold) { folder = "?"; }
    var ownerId = "?";
    try { var lbO = bm.BehitBoxList; var bO = lbO && lbO.Count > 0 ? (lbO.get_Item ? lbO.get_Item(0) : lbO[0]) : null; if (bO && bO.Owner) ownerId = idOf(bO.Owner); } catch (eOwn) { }
    log("behit own slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " n=" + own + " boxes=" + boxes + " folder=" + folder + " ownerId=" + ownerId);
    log("behit reinit slot=" + m.idx + " id=" + m.id + " boxes=" + boxes + " reparented=" + rep + " enable=" + m.behitOn + " src=" + src);
    log("behit slot=" + m.idx + " id=" + m.id + " src=" + src + " boxes=" + boxes + " why=" + why + " on=" + (m.behitOn ? 1 : 0));
    try { (S.behitChecks = S.behitChecks || []).push({ m: m, wait: 3 }); } catch (e) { }
    return m.behitOn === 1;
  }
  /* 3 frames later the boxes must still exist; otherwise say so loudly (t32 P0-1 self check) */
  function runBehitChecks() {
    var q = S.behitChecks || [];
    for (var i = q.length - 1; i >= 0; i--) {
      if (--q[i].wait > 0) continue;
      var it = q.splice(i, 1)[0], m = it.m, n = -1;
      try { n = m.actor.BehitBoxMgr.BehitBoxList.Count; } catch (e) { }
      if (n > 0) log("behit-check slot=" + m.idx + " id=" + m.id + " boxes=" + n + " ok=1");
      else { log("activate: behit fix failed id=" + m.id + " boxes=" + n); m.behitOn = 0; }
    }
  }
  /* ============== 0.3.0 Bug1: per-member Blue (HP) / Azure (potentials) ==============
   * The single-value sentinels in local-runopts (`doneBlue/doneAzure`) only ever applied to
   * `Battle.PlayerSelf`, so a standby member never got them and the "azure gen added=1" loop just
   * re-added one damage pick.  Here the sentinel is keyed by the member's OWN FesActor and the
   * work is done against that FesActor, so all four members can be granted independently. */
  function memberFa(m) {
    var fa = m && m.fesActor;
    /* 0.3.31 (root cause): the fallback to getProjection() handed a *different* hero's fa to the
     * self member (projection follows whoever is on screen), so 100301's potentials were replayed
     * into 100101's fa and the accounting key said 100101.  Pin only a projection that IS this
     * member, and refuse to borrow anything else. */
    if (!fa && S.creating && m && typeof m.idx === "number") {
      var faS = faSlot(m.idx);
      if (faS && num(faS.id) === num(m.id)) fa = faS;
    }
    if (!fa) {
      var pr = null; try { pr = getProjection(); } catch (e0) { pr = null; }
      if (pr && m && num(pr.id) === num(m.id)) {
        fa = pr;
        try { m.fesActor = fa; } catch (e1) { }
        if (m.isSelf) log("memberFa pin slot=" + m.idx + " id=" + m.id + " faId=" + num(fa.id));
      } else if (m) {
        log("memberFa null slot=" + m.idx + " id=" + m.id + " projId=" + (pr ? num(pr.id) : "none"));
      }
    }
    return fa || null;
  }
  /* 0.3.4 (captain): uid is regenerated per Generate(), so it can never be part of an
   * idempotency key -- two members may reuse 900000, or the same member may cycle ids.
   * The only stable identity here is (slot, heroId). */
  function memberKeyOf(m) {
    var fa = memberFa(m);
    return (m ? m.idx : 0) + ":" + (fa ? num(fa.id) : (m ? m.id : 0));
  }
  function blueKeyOf(m) {
    var fa = memberFa(m);
    return "id:" + (fa ? num(fa.id) : (m ? num(m.id) : 0));
  }
  /* ---- 0.3.22: MP source probe (read-only) ---- */
  function rawFp(v) {
    var r = "?"; try { r = String(Math.round(Number(v))); } catch (e0) { }
    var f = "?"; try { f = fp(v).toFixed(2); } catch (e1) { }
    return r + "/" + f;
  }
  function mpSlotStr(a, i) {
    var cur = "?", mx = "?";
    try { cur = rawFp(a.Attr.GetMP(i)); } catch (e1) { }
    try { mx = rawFp(a.Attr.GetMPMax(i)); } catch (e2) { }
    return "s" + i + "=" + cur + "@" + mx;
  }
  function mpAttrStr(a) {
    var mp = "?", mx = "?";
    try { mp = rawFp(a.Attr.MP); } catch (e1) { }
    try { mx = rawFp(a.Attr.MaxMp); } catch (e2) { }
    return "a=MP:" + mp + " maxMp:" + mx;
  }
  function eattrCandidates() {
    if (S.__eattrCands) return S.__eattrCands;
    var out = [], seen = {};
    function push(n) { if (n && !seen[n]) { seen[n] = 1; out.push(n); } }
    try {
      if (CS && CS.EAttrType && CS.System && CS.System.Enum && typeof CS.System.Enum.GetNames === "function") {
        var arr = CS.System.Enum.GetNames(CS.EAttrType);
        for (var i = 0; i < arr.Length; i++) {
          var nm = String(arr.get_Item(i));
          if (/mp/i.test(nm)) push(nm);
        }
      } else {
        var P = req("Gen/pbdef");
        var E = P && (P.EAttrType || (P.default && P.default.EAttrType));
        if (E) {
          var ks = Object.keys(E);
          for (var j = 0; j < ks.length; j++) {
            if (/mp/i.test(ks[j]) && isNaN(Number(ks[j]))) push(ks[j]);
          }
        }
      }
    } catch (eE) {
      if (!S.__eattrWarned) { S.__eattrWarned = 1; log("mp probe enumGetNames fail " + eE); }
    }
    var known = ["Mp", "MaxMp", "MaxMpAdd2", "MpRecover", "MpRecoverRate", "MpRegen", "MpRecoverSpeed"];
    for (var k = 0; k < known.length; k++) push(known[k]);
    S.__eattrCands = out;
    return out;
  }
  function eattrWalk(fa, names) {
    var FA = null; try { FA = FAUtil(); } catch (e0) { }
    var vals = [], flags = [];
    for (var i = 0; i < names.length; i++) {
      var nm = names[i], E = attrTypeOf(nm);
      if (E === undefined) { flags.push(nm + ":none"); continue; }
      flags.push(nm + ":ok");
      var raw = 0;
      if (fa && FA) { try { raw = Number(FA.GetFesActorAttrByType(fa, E)) || 0; } catch (e1) { raw = 0; } }
      vals.push(nm + "=" + raw + "/" + (raw > 0 ? fp(raw).toFixed(2) : "0.00"));
    }
    return { vals: vals.length ? vals.join(",") : "none", names: flags.join(",") };
  }
  function mpProbeAll(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var names = eattrCandidates();
      var fa = memberFa(m);
      var e = fa ? eattrWalk(fa, names) : { vals: "none", names: "none" };
      var line = "mp probe slot=" + m.idx + " id=" + m.id + " src=member " + mpAttrStr(a)
        + " " + mpSlotStr(a, 1) + " " + mpSlotStr(a, 2) + " " + mpSlotStr(a, 3)
        + " fa=[" + e.vals + "] eAttrNames=" + e.names + " why=" + why;
      log(line);
      var ps = null; try { ps = S.battle ? S.battle.PlayerSelf : null; } catch (eP) { ps = null; }
      if (ps) {
        log("mp probe slot=-1 id=" + idOf(ps) + " src=self " + mpAttrStr(ps)
          + " " + mpSlotStr(ps, 1) + " " + mpSlotStr(ps, 2) + " " + mpSlotStr(ps, 3) + " why=" + why);
      }
      return 1;
    } catch (eX) { log("mp probe EXC " + eX); return 0; }
  }
  /* ---- 0.3.24: MP sampler (read-only, one line per second) ---- */
  function mpSampleSlotStr(a, i) {
    var c = "?", m = "?";
    try { c = Math.round(Number(a.Attr.GetMP(i))) + "/" + fp(a.Attr.GetMP(i)).toFixed(2); } catch (e1) { }
    try { m = Math.round(Number(a.Attr.GetMPMax(i))) + "/" + fp(a.Attr.GetMPMax(i)).toFixed(2); } catch (e2) { }
    return "s=" + i + ":" + c + "@" + m;
  }
  function mpSampleLineStr(tag, a) {
    if (!a) return;
    var parts = [];
    for (var i = 0; i < 12; i++) parts.push(mpSampleSlotStr(a, i));
    return "mp sample t=" + (S.frames / 60).toFixed(2) + " src=" + tag + " self=" + idOf(a) + " " + parts.join(" ; ");
  }
  function mpSampleMetaStr(a) {
    if (!a) return;
    var parts = [];
    for (var i = 0; i < 12; i++) {
      var v = "none";
      try { v = Math.round(Number(a.Attr.GetMpRecover(i))) + "/" + fp(a.Attr.GetMpRecover(i)).toFixed(2); } catch (e) { v = "none"; }
      parts.push("MpRecover[" + i + "]=" + v);
    }
    return "mp sample meta " + parts.join(" ");
  }
  function mpSample() {
    try {
      if (!S.battle) return 0;
      if ((S.frames % 300) !== 0) return 0;
      var ps = null; try { ps = S.battle.PlayerSelf; } catch (eP) { ps = null; }
      log(mpSampleLineStr("self", ps));            /* log() from here so the cover hook sees "mpSample" */
      var cm = curMember();
      if (cm && cm.actor) log(mpSampleLineStr("member" + cm.idx, cm.actor));
      log(mpSampleMetaStr(ps || (cm && cm.actor)));
      return 1;
    } catch (eS) { log("mp sample EXC " + eS); return 0; }
  }
  function attrTypeOf(name) {
    try { var P = req("Gen/pbdef"); var E = P && (P.EAttrType || (P.default && P.default.EAttrType)); return E ? E[name] : undefined; } catch (e) { return undefined; }
  }
  /* 0.7.0: ONE gate for every "we invent numbers" entry point.
     rogue = cls is BattleBreed/BattleBreedRun and BattleBreedRun.SilentInstance.enterData.dungeon exists.
     switches come from the 4th-party mod loader: BB4.opt("bigattr") / BB4.opt("azure").
     ANY failure (missing bag, throw, non-true) counts as OFF: better vanilla numbers than invented ones. */
  var _gateAt = 0, _gateV = { big: false, azure: false }, _gateLog = {};
  function bb4Opt(name) {
    try {
      var B4 = (typeof globalThis !== "undefined") ? globalThis.BB4 : null;
      if (!B4 || typeof B4.opt !== "function") return false;
      return B4.opt(name) === true;
    } catch (e) { return false; }
  }
  function isMasterModeOn() {
    try {
      if (S.runMasterMode === 0 || S.runMasterMode === 1) return S.runMasterMode === 1;
      var opts = loadOptsCache();
      return !!(opts && opts.masterMode === "on");
    } catch (eMm) { return false; }
  }
  function masterNonDmgCount(actorId) {
    var aid = num(actorId) | 0;
    if (!(aid > 0)) return 0;
    S.masterPotCount = S.masterPotCount || {};
    if (S.masterPotCount[aid] > 0) return S.masterPotCount[aid];
    var cnt = 0;
    try {
      var X = xlsx();
      if (X && X.BaseActorPotentialConf && X.BaseActorPotentialConf.All) {
        var all = X.BaseActorPotentialConf.All;
        for (var i = 0; i < all.length; i++) {
          var row = all[i];
          if (!row || num(row.actorId) !== aid) continue;
          if (row.isDamageSkill === true || row.IsDamageSkill === true) continue;
          cnt++;
        }
      }
    } catch (eMc) { cnt = 0; }
    if (!(cnt > 0)) {
      try {
        var XU = xu();
        var pool = (XU && XU.ActorPotentialPool && typeof XU.ActorPotentialPool.get === "function") ? XU.ActorPotentialPool.get(aid) : null;
        if (pool) cnt = num(pool.length != null ? pool.length : pool.Count) || 0;
      } catch (eMp) { }
    }
    if (cnt > 0) S.masterPotCount[aid] = cnt;
    return cnt;
  }
  function masterRoomIndex() {
    try {
      var rk = cpRoomKeyOf(currentRunDungeon());
      if (rk && rk.indexOf("|") > 0) {
        var parts = rk.split("|");
        var ph = num(parts[0]) || 0;
        var st = num(parts[1]) || 0;
        if (ph >= 1 && st >= 1) return (ph - 1) * 10 + st;
        if (ph >= 1) return Math.max(1, (ph - 1) * 10 + 1);
      }
    } catch (eMr) { }
    return 1;
  }
  G.__lsMasterRoomIndex = masterRoomIndex;
  G.__lsMasterNonDmgCount = masterNonDmgCount;
  G.__lsMasterDmgScale = function (actorId) {
    if (!G.__lsMasterModeOn) return 1.0;
    var nFull = masterNonDmgCount(actorId);
    if (!(nFull > 0)) return 1.0;
    var r = masterRoomIndex();
    if (r >= nFull) return 1.0;
    var baseK = (1 + 0.2 * r) / (1 + 0.2 * nFull);
    var k = baseK * baseK;
    return (isFinite(k) && k > 0 && k < 1) ? k : 1.0;
  };
  function gateVals() {
    var t0 = nowMs();
    var _try = (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) ? 1 : 0;
    var _rg = rogueNow();
    var _hasSquad = !!(S.members.length > 0 || G.__lsSquadIntent === 1 || (S.intentRunDungeon && S.intentRunDungeon === currentRunDungeon()) || _try);
    var _sq = _hasSquad ? 1 : 0;
    var _master = (!_try && isMasterModeOn()) ? 1 : 0;
    if (_gateAt && (t0 - _gateAt) < 1000 && _gateV && _gateV.rogue === _rg && _gateV.sq === _sq && _gateV.tryout === _try && _gateV.master === _master) return _gateV;
    _gateV = { big: _try ? false : (!!_master || bb4Opt("bigattr")), azure: _try ? false : (!!_master || bb4Opt("azure")), master: _master, rogue: _rg, sq: _sq, tryout: _try, owns: (_rg && _hasSquad) ? 1 : 0 };
    /* 0.7.0: local-runopts keys off this flag; only own Blue/Azure when a rogue squad run is active,
     * so non-rogue battles and single-player runs keep Blue/Azure in local-runopts. */
    G.__lsSquadOwns = _gateV.owns === 1;
    G.__lsMasterModeOn = (_gateV.owns === 1 && _master === 1);
    _gateAt = t0;
    return _gateV;
  }
  /* 0.8.0 rogue detection (0.7.0's version compared BattleClassName, which is always
   * "GamePlay.BattleBase, Assembly-CSharp, ..." on the C# battle object -> the gate was OFF in every
   * real session: "squad off reason=not-rogue cls=?" / "squad env cls=? rogue=0 owns=0").
   * Real-log facts: the JS run singleton IS reachable at GamePlay/BattleBreedRun/BattleBreedRun ->
   * default.SilentInstance and carries enterData.dungeon + curPhaseInfo (the bbr.info.phase/stage
   * candidates in roomKeyOf come from exactly that object), while GamePlay/Battle/BattleBreedRun
   * does NOT resolve (br=no).  So: rogue = that singleton exists and carries run data. */
  function rogueSig() {
    var out = { inst: 0, ed: 0, info: 0, map: 0, cls: "" };
    try { out.cls = battleCls() || ""; } catch (e0) { }
    try {
      var Rg = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var Rr = Rg && (Rg.default || Rg);
      var inst = (Rr && Rr.SilentInstance) || null;
      if (inst) {
        out.inst = 1;
        try { out.ed = (inst.enterData && inst.enterData.dungeon) ? 1 : 0; } catch (e1) { }
        try { out.info = inst.curPhaseInfo ? 1 : 0; } catch (e2) { }
      }
    } catch (e3) { }
    try {
      var MM = req("GamePlay/Map/MapMgr");
      var M = MM && (MM.MapMgr || (MM.default && MM.default.MapMgr) || MM.default);
      if (M && M.Instance && M.Instance.FindMapElementByName && M.Instance.FindMapElementByName("PosAvatarAutoRearch")) out.map = 1;
    } catch (e4) { }
    return out;
  }
  /* 0.9.4: intent must be bound to the RUN (the dungeon object), not to a battle instance --
   * lobby/placeholder battles were eating __lsSquadIntent before the real fight started. */
  function currentRunDungeon() {
    try {
      var R = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var Rr = R && (R.default || R);
      var I = (Rr && Rr.SilentInstance) || null;
      if (!I || !I.enterData) return null;
      return I.enterData.dungeon || null;
    } catch (eRD) { return null; }
  }
  function runKeyOf(d) {
    if (!d) return "none";
    var a = 0, b = 0;
    try { a = num(d.currentPhaseIndex) || 0; } catch (e1) { }
    try { b = num(d.currentStageIndex) || 0; } catch (e2) { }
    if (a || b) return a + "|" + b;
    try { if (num(d.uid) > 0) return "u" + num(d.uid); } catch (e3) { }
    try { if (num(d.id) > 0) return "d" + num(d.id); } catch (e4) { }
    return "obj";
  }
  function hasSquadIntentForRun() {
    if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) {
      clearTransientSlState();
      return true;
    }
    var d = currentRunDungeon();
    if (S.intentRunDungeon && (!d || S.intentRunDungeon !== d)) {
      S.intentRunDungeon = null; S.intentBattle = null;
      S.blueK0 = {}; S.blueCnt = {}; S.blueById = {}; S.blueDone = {};
      clearTransientSlState();
      log("squad intent cleared reason=" + (d ? "dungeon-changed" : "none"));
    }
    if (!d) return false;
    if (S.persistBlockedDungeon && S.persistBlockedDungeon === d) return false;
    if (S.intentRunDungeon === d) return true;        /* same run, later rooms */
    if (G.__lsSquadIntent) {
      S.persistBlockedDungeon = null;
      S.intentRunDungeon = d;
      if (!S.slRestoredIds) {
        S.blueK0 = {}; S.blueCnt = {}; S.blueById = {}; S.blueDone = {};
        S.slMemberData = null; S.slSharedRes = null; S.slSelfAttrDiff = null; S.slMp11Lock = {};
      }
      try { persistActiveRun(d, S.cfgIds || squadCfg()); } catch (ePa) { }
      return true;
    }
    var p = dungeonSigParts(d);
    /* During the first frame of BattleBreedRun.Restore, d is an empty STBreedDungeon
     * (all sig fields 0) before NotifyServerForRestore populates it. Never poison
     * S.slCheckedDungeon while d is still unpopulated, and re-check if sig changes. */
    if (!p || (!p.fuid && !p.did && !p.ts && !p.sd && !p.aid)) return false;
    var rkCur = cpRoomKeyOf(d);
    var chkSig = p.sig + "@" + rkCur;
    if (S.slCheckedDungeon !== d || S.slCheckedSig !== chkSig) {
      S.slCheckedDungeon = d;
      S.slCheckedSig = chkSig;
      try {
        var o = cfgFileObj();
        var picked = pickActiveRunForDungeon(o, p, rkCur);
        var ar = picked && picked.ar;
        if (ar && ar.active === 1 && ar.ids && isValidSquadLen(ar.ids.length)) {
          if (picked.fromCrossSlot) {
            try {
              var adoptSlot = activeArchiveSlot();
              if (adoptSlot > 0) {
                o.activeRuns = (o.activeRuns && typeof o.activeRuns === "object") ? o.activeRuns : {};
                var adopted = JSON.parse(JSON.stringify(ar));
                adopted.saveSlot = adoptSlot;
                o.activeRuns[activeSlotKey(adoptSlot)] = adopted;
                cfgWriteObj(o);
                ar = adopted;
                log("squad sl adopted run into slot=" + adoptSlot + " sig=" + p.sig);
              }
            } catch (eAd) { }
          }
          if (true) {
            var cpChosen = null, cpMatchKind = "top";
            if (ar.checkpoints && typeof ar.checkpoints === "object") {
              var cpKeyWanted = (p.ts > 0 ? String(p.ts) : "0") + "|" + rkCur;
              var cpKeyZero = (rkCur && rkCur !== "none" && rkCur !== "obj") ? ("0|" + rkCur) : "";
              if (rkCur && rkCur !== "none" && rkCur !== "obj" && ar.checkpoints[cpKeyWanted]) {
                cpChosen = ar.checkpoints[cpKeyWanted];
                cpMatchKind = "exact:" + cpKeyWanted;
              } else if (cpKeyZero && ar.checkpoints[cpKeyZero]) {
                cpChosen = ar.checkpoints[cpKeyZero];
                cpMatchKind = "room0:" + cpKeyZero;
              } else {
                var cpKeys = Object.keys(ar.checkpoints);
                if (rkCur && rkCur !== "none" && rkCur !== "obj") {
                  for (var rki = cpKeys.length - 1; rki >= 0; rki--) {
                    var cpRk = ar.checkpoints[cpKeys[rki]];
                    if (cpRk && cpRk.rk === rkCur) {
                      cpChosen = cpRk;
                      cpMatchKind = "rk:" + cpKeys[rki];
                      break;
                    }
                  }
                }
                if (!cpChosen && p.ts > 0) {
                  for (var cpi = cpKeys.length - 1; cpi >= 0; cpi--) {
                    var cpCand = ar.checkpoints[cpKeys[cpi]];
                    if (cpCand && num(cpCand.ts) === p.ts) {
                      cpChosen = cpCand;
                      cpMatchKind = "ts:" + cpKeys[cpi];
                      break;
                    }
                  }
                }
              }
            }
            var useSr = (cpChosen && cpChosen.sharedRes) ? cpChosen.sharedRes : ar.sharedRes;
            var useMd = (cpChosen && cpChosen.memberData) ? cpChosen.memberData : ar.memberData;
            var useFactors = (cpChosen && cpChosen.factors && isValidSquadLen(cpChosen.factors.length)) ? cpChosen.factors : ar.factors;
            S.intentRunDungeon = d;
            S.cfgIds = ar.ids.slice();
            S.runSquadSize = ar.ids.length;
            var useJm = (cpChosen && cpChosen.jointMult != null) ? cpChosen.jointMult : ar.jointMult;
            S.runJointMult = (useJm != null) ? normalizeJointMult(useJm) : jointMult();
            var useMaster = (cpChosen && cpChosen.masterMode != null) ? cpChosen.masterMode : ar.masterMode;
            S.runMasterMode = (useMaster === 0 || useMaster === 1) ? useMaster : null;
            var useMbd = (cpChosen && cpChosen.masterBlueDone && typeof cpChosen.masterBlueDone === "object")
              ? cpChosen.masterBlueDone
              : ((ar.masterBlueDone && typeof ar.masterBlueDone === "object") ? ar.masterBlueDone : null);
            S.masterBlueDone = {};
            if (useMbd) {
              var mbdKs = Object.keys(useMbd);
              for (var mbdi = 0; mbdi < mbdKs.length; mbdi++) {
                if (useMbd[mbdKs[mbdi]]) S.masterBlueDone[mbdKs[mbdi]] = 1;
              }
            }
            _gateAt = 0;
            S.slRestoredIds = 1;
            S.slSkipNextPersist = 1;
            S.sharedRes = null;
            S.slSharedRes = (useSr && typeof useSr === "object") ? {
              flaskUsed: Math.max(0, num(useSr.flaskUsed) || 0),
              extraFlask: Math.max(0, num(useSr.extraFlask) || 0),
              baseFlaskMax: Math.max(0, num(useSr.baseFlaskMax) || 0),
              rebornUsed: Math.max(0, num(useSr.rebornUsed) || 0),
              extraReborn: Math.max(0, num(useSr.extraReborn) || 0),
              baseRebornMax: Math.max(0, num(useSr.baseRebornMax) || 0)
            } : null;
            S.slMemberData = useMd || null;
            S.slSelfAttrDiff = S.slMemberData ? computeSlSelfAttrDiff(d, S.slMemberData) : null;
            S.rosterRemat = null;
            if (useFactors && isValidSquadLen(useFactors.length)) G.__lsSquadFactors = normalizeFactorsArr(useFactors);
            S.savedRunSig = null;
            S.savedRunKey = null;
            S.savedMdSig = null;
            S.savedFacSig = null;
            S.savedSrSig = null;
            S.savedMasterSig = null;
            S.offLogged = 0;
            G.__lsSquadIntent = 1;
            G.__lsSquadOwns = true;
            try { installSpecWidgetHook(); } catch (eSwh) { }
            try { installBreedBlessHook(); } catch (eBbh) { }
            var slMp11Info = "";
            try {
              if (S.slMemberData) {
                slMp11Info = " mp11=[" + S.cfgIds.map(function (cid) {
                  var cmd = S.slMemberData[cid];
                  return cmd && isFinite(cmd.mp11) ? Math.round(cmd.mp11) : "?";
                }).join(",") + "] mp1=[" + S.cfgIds.map(function (cid) {
                  var cmd = S.slMemberData[cid];
                  return cmd && isFinite(cmd.mp1) ? Math.round(cmd.mp1) : "?";
                }).join(",") + "]";
              }
            } catch (eM11i) { }
            var slSrInfo = S.slSharedRes ? (" sr=" + S.slSharedRes.flaskUsed + "/" + (S.slSharedRes.baseFlaskMax + S.slSharedRes.extraFlask) + ",rb=" + S.slSharedRes.rebornUsed + "/" + (S.slSharedRes.baseRebornMax + S.slSharedRes.extraReborn)) : "";
            var slDiffInfo = S.slSelfAttrDiff ? (" diff=" + JSON.stringify(S.slSelfAttrDiff)) : "";
            log("squad sl restore sig=" + p.sig + " rk=" + rkCur + " cp=" + cpMatchKind + " mult=" + S.runJointMult + slDiffInfo + " ids=" + S.cfgIds.join(",") + " md=" + (S.slMemberData ? Object.keys(S.slMemberData).length : 0) + slMp11Info + slSrInfo);
            return true;
          }
        } else if (o && ((o.activeRuns && Object.keys(o.activeRuns).length) || o.activeRun)) {
          var curAr0 = resolveCurrentSlotActiveRun(o) || o.activeRun;
          log("squad sl nomatch slot=" + activeArchiveSlot() + " cur=" + p.sig + " saved=" + ((curAr0 && curAr0.sig) || "-"));
        }
      } catch (eSlR) { log("squad sl check EXC " + eSlR); }
    }
    return false;
  }
  function rogueNow() {
    if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 1;
    var g = rogueSig();
    if (g.inst && (g.ed || g.info)) return 1;
    if (g.map) return 1;
    return 0;
  }
  function squadGate(kind, fn) {
    var key = fn + "|" + kind, t1 = nowMs();
    function said(reason) {
      if (_gateLog[key] && (t1 - _gateLog[key]) < 1000) return false;
      _gateLog[key] = t1;
      log("squad gate skip fn=" + fn + " reason=" + reason);
      return true;
    }
    if (!rogueNow()) { said("not-rogue"); return false; }
    var v = gateVals();
    if (kind === "run") return true;
    if (kind === "blue") { if (!v.big) { said("blue-off"); return false; } return true; }
    if (kind === "azure") { if (!v.azure) { said("azure-off"); return false; } return true; }
    if (!v.big && !v.azure) { said("blue-off+azure-off"); return false; }
    return true;
  }
  function squadEnvOnce() {
    var cls = battleCls();
    var _sig = (rogueNow() ? 1 : 0) + "|" + ((G.__lsSquadOwns === true) ? 1 : 0) + "|" + (G.__lsSquadIntent ? 1 : 0) + "|" + runKeyOf(currentRunDungeon());
    if (S.envLogged && S.envCls === cls && S.envSig === _sig) return 0;
    S.envCls = cls; S.envSig = _sig; S.envLogged = 1;
    var v = gateVals();
    var ids = (S.cfgIds && isValidSquadLen(S.cfgIds.length)) ? S.cfgIds : ROSTER.map(function (r) { return r.id; });
    var _rsg = rogueSig(); log("squad env cls=" + (_rsg.cls || "?") + " ed=" + _rsg.ed + " inst=" + _rsg.inst + " map=" + _rsg.map + " rogue=" + rogueNow() + " blue=" + (v.big ? 1 : 0) + " azure=" + (v.azure ? 1 : 0) + " owns=" + ((G.__lsSquadOwns === true) ? 1 : 0) + " run=" + runKeyOf(currentRunDungeon()) + " intent=" + (G.__lsSquadIntent ? 1 : 0) + " ids=" + ids.join(","));
    return 1;
  }
  function applyBlue(m) {
    if (!squadGate("blue", "applyBlue")) return 0;
    var fa = memberFa(m), a = m && m.actor;
    if (m && m.isSelf && !fa) { log("blue skip slot=" + m.idx + " id=" + m.id + " reason=self-no-proj"); return 0; }
    if (!fa || !a) { log("blue skip slot=" + (m ? m.idx : "?") + " reason=no-fa-or-actor"); return 0; }
    var K = memberKeyOf(m);
    var K0KEY = blueKeyOf(m);
    /* 0.4.27: one x10 application per member per run.  Every extra "applied=1" pushed HpAddPt
     * again (940 -> 9400 -> ...) and that is exactly what the user saw after a few switches. */
    var _bk = m.idx + ":" + m.id;
    S.blueDone = S.blueDone || {};
    /* 0.4.34: NO one-shot gate any more.  SL rebuilds Attr from the fes actor and can wipe
     * HpAddPt, so "already done" is not a fact about the world -- only the measured MaxHp is.
     * blueDone stays as a log-only breadcrumb. */
    var DONE = (G.__lsBlueDone = G.__lsBlueDone || {});
    S.blueById = S.blueById || {};
    var X = xlsx(), XS = xlsxSrc(), FA = FAUtil(), BU = BUJS();
    var E = attrTypeOf("MaxHp") === undefined ? null : { MaxHp: attrTypeOf("MaxHp"), HpAddPt: attrTypeOf("HpAddPt"), MaxMpAdd2: attrTypeOf("MaxMpAdd2") };
    if (!X || !FA || !BU || !E) { log("blue skip slot=" + m.idx + " id=" + m.id + " src=" + XS + " reason=missing-api X=" + !!X + " FA=" + !!FA + " BU=" + !!BU + " E=" + !!E); return 0; }
    var base = 0;
    try { var conf = X.BaseActorAttrConf.Get(fa.id); if (conf && conf.attr) for (var i = 0; i < conf.attr.length; i++) if (conf.attr[i].type === E.MaxHp) base = Number(conf.attr[i].value); } catch (e) { }
    if (!(base > 0)) { log("blue skip slot=" + m.idx + " id=" + m.id + " reason=no-base"); return 0; }
    var faBaseAttr = 0;
    try { faBaseAttr = Number(FA.GetFesActorAttrByType(fa, E.MaxHp)) || 0; } catch (eFb) { faBaseAttr = 0; }
    var addPt = 0;
    try { addPt = Number(FA.GetFesActorAttrByType(fa, E.HpAddPt)) || 0; } catch (e) { }
    /* Repair flattened fa.baseAttrs[MaxHp] if someone folded multipliers into MaxHp alongside HpAddPt/HpRateEq. */
    if (faBaseAttr > base * 1.5 && Math.abs(addPt) > 0.5) {
      try {
        FA.SetFesActorAttrByType(fa, E.MaxHp, base);
        refreshGuarded(m, a, fa, "blue-unflatten");
      } catch (eUf) { }
    }
    var curActor = 0; try { curActor = fp(a.Attr.MaxHp); } catch (eA0) { }
    if (!(curActor > 0)) curActor = 0;
    var denom = base + addPt;
    var kNow = (denom > 0.5 && curActor > 0.5) ? (curActor / denom) : 0;
    var K0B = (S.blueK0 = S.blueK0 || {});
    if (!(K0B[K0KEY] > 0) && (K0B[K] > 0)) K0B[K0KEY] = K0B[K];
    if (!(K0B[K0KEY] > 0) && kNow > 0 && addPt <= 0.5 && curActor < base * 5) K0B[K0KEY] = kNow;
    var k0 = K0B[K0KEY] || 0;
    var masterNow = !!(gateVals().master === 1);
    S.masterBlueDone = S.masterBlueDone || {};
    var masterInitNow = masterNow && !S.masterBlueDone[K];
    var want = masterNow ? Math.round(base * 10) : ((k0 > 0 && kNow > 0) ? Math.round(base * 10 * (kNow / k0)) : Math.round(base * 10));
    if (masterInitNow && curActor + 1 >= want) {
      var curMpAdd0 = 0;
      try { curMpAdd0 = num(FA.GetFesActorAttrByType(fa, E.MaxMpAdd2)); } catch (eMp0) { curMpAdd0 = 0; }
      if (curMpAdd0 >= 900) {
        S.masterBlueDone[K] = 1;
        masterInitNow = false;
        log("master blue inferred-done slot=" + m.idx + " id=" + m.id + " key=" + K + " cur=" + Math.round(curActor) + " want=" + want + " mpAdd2=" + Math.round(curMpAdd0));
      }
    }
    m.blueTarget = want;
    var prevMax = curActor, applied = 0, before = addPt;
    var KB = (G.__lsBlueK = G.__lsBlueK || {});
    if (!masterInitNow && curActor + 1 >= want) {
      m.blueApplied = 1;
      log("blue hold slot=" + m.idx + " id=" + m.id + " target=" + Math.round(want) + " cur=" + Math.round(curActor) + " (in-run bonus keeps it)");
      return 0;
    }
    if (Math.abs(curActor - want) <= Math.max(1, want * 0.002)) {
      S.blueById[K] = 1;
      if (masterInitNow) S.masterBlueDone[K] = 1;
      log("blue slot=" + m.idx + " id=" + m.id + " key=" + K + " want=" + Math.round(want) + " cur=" + Math.round(curActor) +
          " new=" + Math.round(curActor) + " ratio=" + (base > 0 ? (curActor / base).toFixed(2) : "?") + " k=" + (kNow > 0 ? kNow.toFixed(3) : (Number(KB[K]) > 0 ? Number(KB[K]).toFixed(3) : "?")) + " applied=0");
      S.blueDone[_bk] = 1;
      return 0;
    }
    var k = kNow > 0 ? kNow : (Number(KB[K]) || 0);
    if (!(k > 0) && curActor > base + 0.5 && Math.abs(addPt) > 0.5) k = (curActor - base) / addPt;
    if (!(k > 0)) k = 1;
    KB[K] = k;
    var delta = (want - curActor) / k;
    var newAdd = addPt + delta;
    if (newAdd < 0) newAdd = 0;
    try { FA.SetFesActorAttrByType(fa, E.HpAddPt, newAdd); applied = 1; m.blueApplied = 1; } catch (eS0) { log("blue set err=" + eS0); }
    try {
      var curMpAdd = num(FA.GetFesActorAttrByType(fa, E.MaxMpAdd2));
      if (masterInitNow) {
        if (Math.abs(curMpAdd - 900) > 0.5) FA.SetFesActorAttrByType(fa, E.MaxMpAdd2, 900);
        var tMp3 = attrTypeOf("MaxMpAdd3");
        if (tMp3 !== undefined && Math.abs(num(FA.GetFesActorAttrByType(fa, tMp3))) > 0.5) {
          FA.SetFesActorAttrByType(fa, tMp3, 0);
        }
      } else if (!(curMpAdd >= 900)) {
        FA.SetFesActorAttrByType(fa, E.MaxMpAdd2, 900);
      }
    } catch (e) { }
    try { refreshGuarded(m, a, fa, "blue"); } catch (e) { log("blue refresh err=" + e); }
    refreshBump("blue-main");
    /* v2.2: applyBlue only raises the CEILING (HpAddPt).  It must never write current HP or shield. */
    /* learn the unit slope from the very first application, then converge in at most two passes */
    var newMax = 0; try { newMax = fp(a.Attr.MaxHp); } catch (eN0) { }
    if (newMax < prevMax - 1) {
      try { FA.SetFesActorAttrByType(fa, E.HpAddPt, before); } catch (eC0) { }
      try { refreshGuarded(m, a, fa, "blue-clamp"); } catch (eC1) { }
      refreshBump("blue-clamp");
      var backMax0 = 0; try { backMax0 = fp(a.Attr.MaxHp); } catch (eC2) { }
      log("blue clamp revert slot=" + m.idx + " id=" + m.id + " old=" + Math.round(prevMax) + " new=" + Math.round(newMax) +
          " back=" + Math.round(backMax0) + " want=" + Math.round(want));
      newMax = backMax0; applied = 0;
    }
    if (Math.abs(delta) > 0.5 && Math.abs(newMax - curActor) > 0.5) { var kk = (newMax - curActor) / delta; if (kk > 0) KB[K] = kk; }
    for (var pass = 0; pass < 2; pass++) {
      if (!(want > 0) || Math.abs(want - newMax) <= Math.max(1, want * 0.002)) break;
      var kUse = Number(KB[K]) || k;
      var addNow = 0; try { addNow = Number(FA.GetFesActorAttrByType(fa, E.HpAddPt)) || 0; } catch (eR0) { }
      var d2 = (want - newMax) / kUse;
      var addNext = addNow + d2; if (addNext < 0) addNext = 0;
      try { FA.SetFesActorAttrByType(fa, E.HpAddPt, addNext); } catch (eR1) { break; }
      try { refreshGuarded(m, a, fa, "blue-pass"); } catch (eR2) { break; }
      refreshBump("blue-pass");
      var after = 0; try { after = fp(a.Attr.MaxHp); } catch (eR4) { }
      if (Math.abs(d2) > 0.5 && Math.abs(after - newMax) > 0.5) { var k2 = (after - newMax) / d2; if (k2 > 0) KB[K] = k2; }
      newMax = after;
    }
    /* self-heal: never leave the member above 1.15x the target */
    if (want > 0 && newMax > want * 1.15) {
      try { FA.SetFesActorAttrByType(fa, E.HpAddPt, before); } catch (eH0) { }
      try { refreshGuarded(m, a, fa, "blue-revert"); } catch (eH1) { }
      refreshBump("blue-revert");
      var afterRevert = 0; try { afterRevert = fp(a.Attr.MaxHp); } catch (eH3) { }
      log("blue revert slot=" + m.idx + " id=" + m.id + " key=" + K + " bad=" + Math.round(newMax) + " back=" + Math.round(afterRevert) + " want=" + Math.round(want));
      newMax = afterRevert;
    }
    var hp = 0, mx = 0;
    try { hp = fp(a.Attr.HP); mx = fp(a.Attr.MaxHp); } catch (e) { }
    if (masterInitNow && applied > 0 && !m.dead && newMax > prevMax + 1 && hp >= prevMax - 2) {
      try {
        setActorHpExact(a, newMax);
        hp = newMax;
        m.hp = newMax;
        m.maxHp = newMax;
        log("master hp-fill slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(newMax));
      } catch (eMf) { }
    }
      S.blueById[K] = 1; DONE[K] = Math.round(want);
      if (masterInitNow) S.masterBlueDone[K] = 1;
      try {
        if (applied > 0) {
          S.blueCnt = S.blueCnt || {};
          S.blueCnt[K] = (S.blueCnt[K] | 0) + 1;
          if (S.blueCnt[K] > 1) invLog("INV-BLUE-ONCE", m.idx, "key" + K + "applied" + (S.blueCnt[K] - 1), "applied" + S.blueCnt[K], "applyBlue");
        }
      } catch (eBC) { }
      log("blue slot=" + m.idx + " id=" + m.id + " key=" + K + " want=" + Math.round(want) + " cur=" + Math.round(prevMax) +
          " new=" + Math.round(mx) + " ratio=" + (base > 0 ? (mx / base).toFixed(2) : "?") + " k=" + (Number(KB[K]) > 0 ? Number(KB[K]).toFixed(3) : "?") + " applied=" + applied + " src=" + XS);
    if (applied > 0) { S.blueDone[_bk] = 1; } else { S.blueDone[_bk] = 1; }
    return 1;
  }
  /* 0.4.34: idempotent "is Blue still on?" check.  Reads the LIVE MaxHp against the table x10
   * target and only re-pushes when the measurement says the x10 is gone (SL reloads land here). */
  function ensureBlue(m, why) {
    try {
      if (!m || !m.actor) return 0;
      var X0 = xlsx(), E0 = attrTypeOf("MaxHp");
      var fa0 = memberFa(m);
      if (!X0 || E0 === undefined || !fa0) { log("blue chk skip slot=" + (m && m.idx) + " reason=no-api-or-fa why=" + why); return 0; }
      var base0 = 0;
      try { var c0 = X0.BaseActorAttrConf.Get(fa0.id); if (c0 && c0.attr) for (var i0 = 0; i0 < c0.attr.length; i0++) if (c0.attr[i0].type === E0) base0 = Number(c0.attr[i0].value); } catch (eB0) { }
      if (!(base0 > 0)) { log("blue chk skip slot=" + m.idx + " id=" + m.id + " reason=no-base why=" + why); return 0; }
      var cap0 = 0, hp0 = 0;
      try { cap0 = fp(m.actor.Attr.MaxHp); hp0 = fp(m.actor.Attr.HP); } catch (eM0) { }
      var kNow0 = 0, add0 = 0;
      try {
        var FA0 = FAUtil(), hpAddType = attrTypeOf("HpAddPt");
        add0 = (FA0 && hpAddType !== undefined) ? (Number(FA0.GetFesActorAttrByType(fa0, hpAddType)) || 0) : 0;
        var den0 = base0 + add0;
        if (den0 > 0.5 && cap0 > 0.5) kNow0 = cap0 / den0;
      } catch (eK0) { }
      var kInit0 = (S.blueK0 && (S.blueK0[blueKeyOf(m)] || S.blueK0[memberKeyOf(m)])) || 0;
      var masterE = !!(gateVals().master === 1);
      var masterNeedsInit = masterE && !(S.masterBlueDone && S.masterBlueDone[memberKeyOf(m)]);
      var want0 = masterE ? Math.round(base0 * 10) : ((kInit0 > 0 && kNow0 > 0) ? Math.round(base0 * 10 * (kNow0 / kInit0)) : Math.round(base0 * 10));
      if (masterNeedsInit ? (Math.abs(cap0 - want0) <= Math.max(5, want0 * 0.02)) : (cap0 >= want0 * 0.9)) {
        if (masterNeedsInit) { S.masterBlueDone = S.masterBlueDone || {}; S.masterBlueDone[memberKeyOf(m)] = 1; }
        log("blue ok slot=" + m.idx + " id=" + m.id + " max=" + Math.round(cap0) + " hp=" + Math.round(hp0) + " want=" + want0 + " why=" + why);
        return 0;
      }
      var r = applyBlue(m);
      var now0 = 0; try { now0 = fp(m.actor.Attr.MaxHp); } catch (eM1) { }
      log("blue reapply slot=" + m.idx + " id=" + m.id + " base=" + base0 + " cur=" + Math.round(cap0) +
        " now=" + Math.round(now0) + " want=" + want0 + " add=" + Math.round(want0 - cap0) + " call=" + r + " why=" + why);
      return r ? 1 : 0;
    } catch (eEB) { log("blue chk EXC slot=" + (m && m.idx) + " | " + eEB); return 0; }
  }

  /* 0.3.2 (user bug A): ActorPotentialPool.get(id) came back empty on the live build, so try the
   * three candidate shapes and fall back to filtering the xlsx conf rows by actorId. */
  /* captain (0.3.2): ActorPotentialPool is NOT on Gen/Xlsx -- it lives on the
   * Server/Module/XlsxUtils export (Map<actorId, MiniPotentialConf[]>).  Gen/Xlsx is tables only. */
  function xu() {
    var m = req("Server/Module/XlsxUtils");
    if (!m) return null;
    if (m.XlsxUtils) return m.XlsxUtils;
    if (m.default && m.default.XlsxUtils) return m.default.XlsxUtils;
    if (m.ActorPotentialPool) return m;
    return null;
  }
  function azurePoolTry(fa) {
    var X = xlsx(), out = [];
    if (!X) return out;
    var AP = X.ActorPotentialPool, U = X.XlsxUtils && X.XlsxUtils.ActorPotentialPool;
    function push(src, p) { try { if (p && (p.length || p.Count)) out.push({ src: src, pool: p }); } catch (e) { } }
    try { if (AP && typeof AP.get === "function") push("pool.get", AP.get(fa.id)); } catch (e) { }
    try { if (AP && typeof AP.Get === "function") push("pool.Get", AP.Get(fa.id)); } catch (e) { }
    try { if (AP && typeof AP.get_Item === "function") push("pool.get_Item", AP.get_Item(fa.id)); } catch (e) { }
    try { if (U && typeof U.get === "function") push("xlsxutils.get", U.get(fa.id)); } catch (e) { }
    return out;
  }
  function azurePoolFromConf(fa) {
    var X = xlsx(); if (!X) return null;
    var rows = null;
    try { if (X.ActorPotentialConf && X.ActorPotentialConf.All) rows = X.ActorPotentialConf.All; } catch (e) { }
    if (!rows) { try { if (X.BaseActorPotentialConf && X.BaseActorPotentialConf.All) rows = X.BaseActorPotentialConf.All; } catch (e) { } }
    if (!rows) return null;
    var n = num(rows.length != null ? rows.length : rows.Count), out = [];
    for (var i = 0; i < n; i++) {
      var r = null; try { r = (typeof rows.get_Item === "function") ? rows.get_Item(i) : rows[i]; } catch (e) { }
      if (!r) continue;
      var aid = num(r.actorId != null ? r.actorId : r.ActorId);
      if (aid !== num(fa.id)) continue;
      out.push(r);
    }
    return out;
  }
  function azureDiag(X, fa, pool) {
    if (S.azureDiag) return;
    S.azureDiag = 1;
    var keys = [];
    try { for (var k in X) { if (/pot/i.test(k)) keys.push(k); if (keys.length >= 12) break; } } catch (e) { }
    var pt = "?", hg = 0;
    try { pt = typeof X.ActorPotentialPool; } catch (e) { }
    try { hg = (X.ActorPotentialPool && typeof X.ActorPotentialPool.get === "function") ? 1 : 0; } catch (e) { }
    var got = "none", conf = "?";
    try { got = pool ? (typeof pool) + "/" + (pool.length != null ? pool.length : pool.Count) : "none"; } catch (e) { }
    try { var cf = azurePoolFromConf(fa); conf = cf ? cf.length : "none"; } catch (e) { }
    log("azure diag keys=" + keys.join(",") + " poolType=" + pt + " hasGet=" + hg);
    log("azure diag get=" + got + " conf=" + conf + " actorId=" + num(fa.id));
  }
  function faUid(fa) {
    try { if (!fa) return "-"; var u = fa.uid != null ? fa.uid : (fa.UID != null ? fa.UID : fa.Uid); return num(u); } catch (e) { return "-"; }
  }

  /* 0.3.19 (captain): AddPotential() nulls timestamp/order/active on the instance before pushing,
   * so `new STPotential({id, active:true})` is wasted. Every grant path goes through potGrant()
   * and flips active AFTER the call. */
  /* 0.3.19: once per room, show whether every granted potential is actually active. */
  function potAuditAll(tag) {
    var rk = S.roomKey || "run", detN = 0;
    if (S.potAuditKey === rk) return;
    S.potAuditKey = rk;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i]; if (!m) continue;
      var fa = memberFa(m), total = 0, act = 0, inact = [], foreign = 0;
      var seen = {}, live = {}, ids = [], det = {};
      try {
        total = potIds(fa).length;
        (fa && fa.potentials || []).forEach(function (p, pi) {
          if (!p) return;
          var id = num(p && p.id);
          if (!seen[id]) { seen[id] = 1; ids.push(id); det[id] = { n: 0, a: 0, idx: [] }; }
          if (!potOwnedBy(fa, id)) foreign++;
          if (det[id]) { det[id].n++; det[id].idx.push(pi); if (p.active === true) det[id].a++; }
          if (p.active === true) { act++; live[id] = 1; }
          else if (inact.length < 12) inact.push(id);
        });
      } catch (eA) { }
      /* 0.3.25: duplicates make total==active unreachable -- judge by id coverage instead. */
      var uniq = ids.length, uniqActive = 0;
      for (var u = 0; u < uniq; u++) if (live[ids[u]]) uniqActive++;
      log("pot audit slot=" + m.idx + " id=" + m.id + " total=" + total + " uniq=" + uniq
          + " active=" + act + " uniqActive=" + uniqActive + "/" + uniq
          + " foreign=" + foreign + " inactive=[" + inact.join(",") + "] why=" + tag);
      /* 0.3.26: per-id copy state -- an id with copies=1 & active=0 is exactly a missing icon.
       * 0.3.27: dump every id (80 cap) when uniqActive<uniq; otherwise list only the dark ones. */
      for (var d = 0; d < ids.length && detN < 80; d++) {
        var dd = det[ids[d]]; if (!dd) continue;
        if (uniqActive >= uniq && dd.a > 0) continue;
        detN++;
        log("pot detail slot=" + m.idx + " id=" + ids[d] + " copies=" + dd.n + " active=" + dd.a
            + " idx=[" + dd.idx.join(",") + "]");
      }
    }
  }
  /* 0.3.20: the pbdef wrapper we construct is NOT the element stored in fa.potentials, so
   * `p.active = true` never reaches the UI (slot 0 kept 61 x active=0). Write the stored
   * element instead, from the back, so we hit the entry AddPotential pushed last. */
  function potSetActive(fa, id) {
    var arr = fa && fa.potentials; if (!arr) return 0;
    var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
    for (var i = n - 1; i >= 0; i--) {
      var e = (typeof arr.At === "function") ? arr.At(i) : arr[i];
      if (e && Number(e.id) === Number(id)) {
        try { e.active = true; } catch (x) { }
        if (e.active === true) return 1;
      }
    }
    return 0;
  }
  function potHas(fa, id) {
    var arr = fa && fa.potentials; if (!arr) return 0;
    var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
    for (var i = 0; i < n; i++) {
      var e = (typeof arr.At === "function") ? arr.At(i) : arr[i];
      if (e && Number(e.id) === Number(id)) return 1;
    }
    return 0;
  }
  /* 0.3.25: id-normalising repair.
   * AddPotential never deduped before 0.3.20, so a member can hold the same id twice (slot 0:
   * 61 rows for 33 ids). Activating every copy doubles the stats, so: keep the LAST copy of
   * each id active, leave older copies inactive, and prune them when the array supports RemoveAt. */
  function isRepeatDamage(fa, pot) {
    if (pot && pot.isDamageSkill === true) return true;
    try {
      var X = xlsx(), c = X && X.BaseActorPotentialConf, row = c && c.Get && pot ? c.Get(num(pot.id)) : null;
      if (row && (row.isDamageSkill === true || row.IsDamageSkill === true)) return true;
    } catch (eC) { }
    try { var x = xu(); return !!(x && x.ActorDamagePotential && Number(x.ActorDamagePotential.get(fesId(fa))) === Number(pot.id)); }
    catch (e) { return false; }
  }
  function potNormalize(fa, why) {
    var arr = fa && fa.potentials;
    if (!arr) return { total: 0, uniq: 0, dup: 0, activated: 0, pruned: 0, dmg: 0 };
    var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
    function at(i) { return (typeof arr.At === "function") ? arr.At(i) : arr[i]; }
    var last = {}, order = [], dmg = 0;
    for (var i = 0; i < n; i++) {
      var e = at(i); if (!e) continue;
      var id = Number(e.id) || 0;
      if (isRepeatDamage(fa, e)) {
        if (e.active !== true) { try { e.active = true; } catch (x0) { } }
        dmg++;
        continue;
      }
      if (last[id] === undefined) order.push(id);
      last[id] = i;
    }
    var uniq = order.length, activated = 0;
    for (var k = 0; k < uniq; k++) {
      var id2 = order[k], idx = last[id2], e2 = at(idx);
      if (!e2) continue;
      if (e2.active !== true) { try { e2.active = true; } catch (x1) { } }
      if (e2.active === true) activated++;
    }
    /* stale duplicates must not stay active or they double-count */
    for (var d = 0; d < uniq; d++) {
      var id3 = order[d];
      for (var q = 0; q < n; q++) {
        if (q === last[id3]) continue;
        var e3 = at(q); if (!e3) continue;
        if (Number(e3.id) === id3 && e3.active === true) { try { e3.active = false; } catch (x2) { } }
      }
    }
    var pruned = 0;
    if (typeof arr.RemoveAt === "function") {
      for (var r = n - 1; r >= 0; r--) {
        var er = at(r); if (!er || isRepeatDamage(fa, er)) continue;
        var idr = Number(er.id) || 0;
        if (last[idr] === r) continue;
        try { arr.RemoveAt(r); pruned++; } catch (x3) { }
      }
    }
    var dup = n - uniq - dmg;
    log("pot norm total=" + n + " uniq=" + uniq + " dup=" + (dup > 0 ? dup : 0)
        + " activated=" + activated + " pruned=" + pruned + " why=" + why);
    if (pruned > 0) log("pot prune removed=" + pruned + " why=" + why);
    return { total: n, uniq: uniq, dup: dup > 0 ? dup : 0, activated: activated, pruned: pruned, dmg: dmg };
  }
  function potFixAll(fa, why) {
    var r = potNormalize(fa, why);
    try { r.foreign = potDropForeign(fa, why); } catch (eFD) { log("pot foreign EXC " + eFD); r.foreign = 0; }
    log("pot fixall total=" + r.total + " fixed=" + r.activated + " still=[] dmg=" + (r.dmg || 0)
        + " uniq=" + r.uniq + " dup=" + r.dup + " pruned=" + r.pruned + " foreign=" + (r.foreign || 0) + " why=" + why);
    return r.activated;
  }  /* 0.3.30: 100301's potential ids (5500-5540) turned up inside 100101's fa. Grant/keep only ids
   * whose conf row belongs to this fa's hero; unknown ids are allowed (never block on a missing table). */
  function potOwnerOf(id) {
    try {
      var X = xlsx(); if (!X) return -1;
      var c = X.BaseActorPotentialConf || X.ActorPotentialConf; var all = c && (c.All || c.all);
      if (!all) return -1;
      for (var i = 0; i < all.length; i++) {
        var r = all[i]; if (!r) continue;
        var rid = num(r.id != null ? r.id : r.Id);
        if (rid !== num(id)) continue;
        var aId = (r.actorId != null ? r.actorId : (r.ActorId != null ? r.ActorId : (r.actorID != null ? r.actorID : r.actor)));
        if (aId == null) return -1;
        var an = num(aId);
        return an > 0 ? an : -1;
      }
      return -1;
    } catch (eO) { return -1; }
  }
  function potOwnedBy(fa, id) {
    var own = potOwnerOf(id);
    if (own < 0) return true;                       /* unknown -> keep (never delete on a missing row) */
    if (!fa || !(Number(fa.id) > 0)) return true;
    return own === Number(fa.id);
  }
  /* 0.3.34: a row that we are about to drop is logged with both numbers, so a
   * reversed comparison (own rows treated as foreign) is impossible to miss. */
  function potOwnLog(fa, id, why) {
    var own = potOwnerOf(id);
    log("pot own id=" + id + " fa=" + (fa && num(fa.id)) + " conf=" + own + " ok=" + (own < 0 || (fa && own === num(fa.id)) ? 1 : 0) + " why=" + why);
  }
  function potHolderSlot(fa) {
    try {
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i]; if (!m) continue;
        if (memberFa(m) === fa) return m.idx;
      }
    } catch (eS) { }
    return "-";
  }
  function potDropForeign(fa, why) {
    var arr = fa && fa.potentials; if (!arr) return 0;
    var at = function (i) { return (typeof arr.At === "function") ? arr.At(i) : arr[i]; };
    var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
    var slotL = potHolderSlot(fa), dropped = 0;
    for (var i = n - 1; i >= 0; i--) {
      var e = at(i); if (!e) continue;
      var id = Number(e.id) || 0; if (!(id > 0)) continue;
      if (potOwnedBy(fa, id)) continue;
      var ok = 0;
      if (typeof arr.RemoveAt === "function") { try { arr.RemoveAt(i); ok = 1; } catch (x1) { } }
      if (!ok) { try { e.active = false; } catch (x2) { } }
      dropped++;
      log("pot foreign drop slot=" + slotL + " id=" + id + " owner=" + potOwnerOf(id) + " removed=" + ok + " why=" + why);
    }
    return dropped;
  }
  /* 0.3.31: defensive clean -- remove ids owned by another hero, then rebuild the derived state
   * (snapshot + triggers + attrs + bless UI) so nothing keeps referencing the deleted rows. */
  /* 0.3.39: the previous version deleted every id whose config owner was not this hero, which
   * wiped whole bags (dropped=30..91 = the member's entire pool, because shared potential ids map
   * to another hero in BaseActorPotentialConf).  Now we only remove the ids potClean *actually*
   * dropped, never the Ultra SP row (5317), and we report one aggregate line. */
  /* 0.3.39: how many potential rows a hero is configured with -- the floor below which a bag is
   * considered to have lost data (red alarm pot purge LOST). */
  function potPoolExpect(heroId) {
    try {
      var X = xlsx(), t = X && X.BaseActorPotentialConf, all = t && (t.All || t.all);
      if (!all) return 0;
      var n = 0;
      for (var i = 0; i < all.length; i++) {
        var r = all[i]; if (!r) continue;
        var aid = num(r.ActorId != null ? r.ActorId : (r.actorId != null ? r.actorId : 0));
        if (aid === num(heroId)) n++;
      }
      return n;
    } catch (e) { return 0; }
  }
  function purgeBagForeign(fa, m, ids, tag) {
    var want = {}, n = 0, kept = 0, byOwner = {};
    for (var w = 0; ids && w < ids.length; w++) {
      var wid = num(ids[w]);
      if (!(wid > 0) || wid === 5317) { kept++; continue; }
      want[wid] = 1; byOwner[potOwnerOf(wid)] = (byOwner[potOwnerOf(wid)] || 0) + 1;
    }
    if (!Object.keys(want).length) { log("pot purge tag=" + tag + " slot=" + (m && m.idx) + " dropped=0 kept=" + kept + " byOwner={}"); return 0; }
    try {
      /* 0.3.39: touch ONLY this member's key -- the old loop walked every hero's bag and judged it
       * with the current fa, which wiped other members' caches (dropped=30..91). */
      var key = (m ? (m.idx + ":" + m.id) : (num(fa && fa.id) + ":?"));
      var names = ["__lsPotOwnById", "__lsPotOwn"];
      for (var bi = 0; bi < names.length; bi++) {
        var bag = G[names[bi]]; if (!bag) continue;
        var arr = bag[key]; if (!arr || !arr.length) continue;
        var out = [];
        for (var j = 0; j < arr.length; j++) {
          var id = num(arr[j]);
          if (id > 0 && id !== 5317 && want[id] === 1) { n++; continue; }
          out.push(arr[j]);
        }
        bag[key] = out;
      }
    } catch (ePB) { log("pot purge EXC " + ePB); }
    log("pot purge tag=" + tag + " slot=" + (m && m.idx) + " key=" + (m ? (m.idx + ":" + m.id) : "?") + " dropped=" + n + " kept=" + kept + " byOwner=" + JSON.stringify(byOwner));
    return n;
  }
  function purgeBagForeignLegacyRemoved(fa) {
    var keep = {}, n = 0;
    try {
      var bag = G.__lsPotOwnById || {}, keys = Object.keys(bag);
      for (var i = 0; i < keys.length; i++) {
        var arr = bag[keys[i]]; if (!arr || !arr.length) continue;
        var out = [];
        for (var j = 0; j < arr.length; j++) {
          var id = num(arr[j]);
          if (id > 0 && !potOwnedBy(fa, id)) { n++; continue; }
          out.push(arr[j]);
        }
        bag[keys[i]] = out;
      }
      var old = G.__lsPotOwn || {};
      var ok = Object.keys(old);
      for (var k = 0; k < ok.length; k++) {
        var a2 = old[ok[k]]; if (!a2 || !a2.length) continue;
        var o2 = [];
        for (var q = 0; q < a2.length; q++) { var i2 = num(a2[q]); if (i2 > 0 && !potOwnedBy(fa, i2)) continue; o2.push(a2[q]); }
        old[ok[k]] = o2;
      }
    } catch (ePB) { log("pot bag purge EXC " + ePB); }
    return n;
  }
  function potClean(m, tag) {
    var fa = m && m.fesActor; if (!fa) return 0;
    var arr = fa.potentials, at = function (i) { return (typeof arr.At === "function") ? arr.At(i) : arr[i]; };
    var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
    var removed = 0, byOwner = {}, rest = 0, droppedIds = [];
    for (var i = n - 1; i >= 0; i--) {
      var e = at(i); if (!e) continue;
      var id = Number(e.id) || 0; if (!(id > 0)) { rest++; continue; }
      var o0 = potOwnerOf(id);
      if (id === 5317 || o0 <= 0 || o0 === num(fa.id)) { rest++; continue; }   /* 0.3.39: unknown / Ultra / ours -> keep */
      if (potOwnedBy(fa, id)) { rest++; continue; }
      potOwnLog(fa, id, "clean:" + tag);
      var own = potOwnerOf(id), ok = 0;
      if (typeof arr.RemoveAt === "function") { try { arr.RemoveAt(i); ok = 1; } catch (x1) { } }
      if (!ok && typeof arr.splice === "function") { try { arr.splice(i, 1); ok = 1; } catch (x2) { } }
      if (!ok) { try { e.active = false; } catch (x3) { } log("pot clean fail id=" + id + " slot=" + (m.idx) + " tag=" + tag); }
      removed++; if (ok) droppedIds.push(id); byOwner[own] = (byOwner[own] || 0) + 1;
    }
    if (removed) purgeBagForeign(fa, m, droppedIds, tag);
    try {
      var fN = 0, arr9 = (fa && fa.potentials) || [];
      for (var q9 = 0; q9 < arr9.length; q9++) { var p9 = arr9[q9]; if (p9 && !potOwnedBy(fa, num(p9.id))) fN++; }
      log("pot audit self slot=" + (m && m.idx) + " id=" + num(fa && fa.id) + " foreign=" + fN + " tag=" + tag);
    } catch (eAS) { }
    if (!removed) { log("pot clean[" + tag + "] id=" + num(fa.id) + " removed=0 rest=" + rest + " byOwner={}"); return 0; }
    try { var gen = potGenFor(m); if (gen && gen.UpdatePotential) gen.UpdatePotential(null); } catch (eG) { }
    try { refreshGuarded(m, m.actor, fa, "pot-clean"); } catch (eR) { }
    try { var uim2 = BJ.Instance && BJ.Instance.UIMain; if (uim2 && uim2.RefreshBlessStatusUI) uim2.RefreshBlessStatusUI(false); } catch (eB) { }
    log("pot clean[" + tag + "] id=" + num(fa.id) + " removed=" + removed + " rest=" + rest + " byOwner=" + JSON.stringify(byOwner));
    try {
      var tot = (typeof fa.potentials.Count === "number") ? fa.potentials.Count : (fa.potentials.length || 0);
      var exp = potPoolExpect(num(fa.id));
      if (exp > 0 && tot < exp) log("pot purge LOST slot=" + m.idx + " total=" + tot + " expect=" + exp + " tag=" + tag);
      else if (exp > 0) log("pot purge ok slot=" + m.idx + " total=" + tot + " expect=" + exp);
    } catch (eLS) { }
    return removed;
  }
  function potGrant(fa, gen, id, src) {
    /* 0.3.19: P/FA are locals inside applyAzure/restorePotM, so a module-level P is undefined and every grant would skip with reason=no-ctor. Resolve here. */
    var P = null, FA = null;
    try { P = require("Gen/pbdef"); } catch (eP) { P = null; }
    try { FA = require("Server/Module/Actor").FesActorUtils; } catch (eF) { FA = null; }
    if (!P || !FA) { log("pot grant id=" + id + " skip=no-module P=" + (P ? 1 : 0) + " FA=" + (FA ? 1 : 0) + " src=" + src); return 0; }
    var owned = potOwnedBy(fa, id) ? 1 : 0;
    log("pot add src=" + src + " id=" + id + " fa=" + (fa && num(fa.id)) + " owned=" + owned);
    if (!owned) { log("pot add skip foreign id=" + id + " fa=" + (fa && fa.id) + " owner=" + potOwnerOf(id) + " src=" + src); return 0; }
    if (potHas(fa, id)) { log("pot grant skip dup id=" + id + " src=" + src); return 0; }   /* 0.3.20: AddPotential does not dedupe */
    var p = null;
    try { p = new P.STPotential({ id: id }); } catch (eCtor) {
      try { p = P.STPotential.create({ id: id }); } catch (eCtor2) { p = null; }
    }
    if (!p) { log("pot grant id=" + id + " skip=no-ctor src=" + src); return 0; }
    try { FA.AddPotential(fa, p); } catch (eAP) { log("pot grant id=" + id + " EXC " + eAP + " src=" + src); return 0; }
    var actOk = potSetActive(fa, id);   /* 0.3.20: write the STORED element, not the wrapper */
    if (!actOk) { log("pot grant active-fail id=" + id + " src=" + src); }
    try { if (gen && gen.UpdatePotential) gen.UpdatePotential(p); } catch (e4) { }
    log("pot grant id=" + id + " active=" + actOk + " src=" + src);
    return actOk;
  }
  function applyAzure(m) {
    if (!squadGate("azure", "applyAzure")) return 0;
    var fa = memberFa(m);
    if (!fa) { log("azure skip slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " uid=- key=- reason=no-fa"); return 0; }
    var K = potKey(m);   /* t64: heroId#slot@runTicket -- a rebuilt FesActor starts with 0 potentials */
    log("pot fa slot=" + m.idx + " id=" + m.id + " faId=" + (fa && fa.id) + " confOwner=" + potOwnerOf(fa && fa.id));
    S.azureById = S.azureById || {};
    var X = xlsx(), XS = xlsxSrc(), P = req("Gen/pbdef"), FA = FAUtil();
    if (!X || !FA) { log("azure skip slot=" + m.idx + " id=" + m.id + " uid=" + faUid(fa) + " key=" + K + " src=" + XS + " reason=missing-api X=" + !!X + " FA=" + !!FA); return 0; }
    var XU = xu(), pool = null, poolSrc = "none";
    try {
      if (XU && XU.ActorPotentialPool && typeof XU.ActorPotentialPool.get === "function") {
        pool = XU.ActorPotentialPool.get(fa.id);
        poolSrc = "Server/Module/XlsxUtils";
      }
    } catch (eP) { log("azure pool EXC id=" + m.id + " " + eP); }
    if (!pool || !(pool.length != null ? pool.length : pool.Count)) {
      var cands = azurePoolTry(fa);
      if (cands.length) { pool = cands[0].pool; poolSrc = cands[0].src; }
      else {
        var cf = azurePoolFromConf(fa);
        if (cf && cf.length) { pool = cf; poolSrc = "conf-filter"; log("azure fallback=conf-filter n=" + cf.length + " id=" + m.id + " src=" + XS); }
      }
    }
    try { azureDiag(X, fa, pool); } catch (eDg) { }
    if (!pool || !(pool.length != null ? pool.length : pool.Count)) { log("azure skip slot=" + m.idx + " id=" + m.id + " uid=" + faUid(fa) + " key=" + K + " src=" + XS + " reason=no-pool"); return 0; }
    var have = {}, ids = potIds(fa);
    for (var h = 0; h < ids.length; h++) have[ids[h]] = 1;
    var poolLen = num(pool.length != null ? pool.length : pool.Count);
    log("azure plan slot=" + m.idx + " id=" + m.id + " pool=" + poolLen + " have=" + ids.length + " key=" + K + " src=" + poolSrc);
    /* gate 2: id-set containment, not a count -- a rebuilt fa may hold unrelated ids */
    var missing = 0;
    for (var pi = 0; pi < poolLen; pi++) {
      var pe = pool[pi]; if (!pe) continue;
      var pidd = num(pe.id != null ? pe.id : (pe.potentialId != null ? pe.potentialId : pe.PotentialId));
      if (pidd > 0 && !have[pidd]) missing++;
    }
    if (poolLen > 0 && missing === 0) {
      S.azureById[K] = 1;
      log("azure skip slot=" + m.idx + " id=" + m.id + " uid=" + faUid(fa) + " key=" + K + " reason=already n=" + ids.length + " pool=" + poolLen);
      return 0;
    }
    var gen = potGenFor(m), added = 0, skipped = 0;
    for (var i = 0; i < pool.length; i++) {
      var e = pool[i]; if (!e) continue;
      var pid = num(e.id != null ? e.id : (e.potentialId != null ? e.potentialId : e.PotentialId));
      if (!(pid > 0) || have[pid]) continue;
      /* 0.3.5 (t64): AddDamageSkill is a *number* (damage bonus, e.g. 0.2) -- the boolean flag is
       * isDamageSkill.  ActorPotentialPool already excludes pure-damage potentials, so this is a
       * belt-and-braces check only; skippedDamage must stay 0 on a healthy build. */
      var damage = false;
      try { damage = e.isDamageSkill === true || e.IsDamageSkill === true; } catch (e2) { }
      if (damage) { skipped++; continue; }
      try {
        have[pid] = 1;
        added += potGrant(fa, gen, pid, "azure");
      } catch (e5) { log("azure add EXC id=" + pid + " " + e5); }
    }
    S.azureById[K] = 1;
    log("azure done slot=" + m.idx + " id=" + m.id + " key=" + K + " added=" + added + " now=" + potIds(fa).length + " pool=" + poolLen);
    log("azure slot=" + m.idx + " id=" + m.id + " src=" + poolSrc + " pool=" + (pool.length != null ? pool.length : pool.Count) + " added=" + added + " now=" + potIds(fa).length + " skippedDamage=" + skipped + " key=" + K);
    return added;
  }
  /* ===================== P1: per-member potential bag ===================== */
  function runTicketNow() { return (S.runTicket | 0) || (S.runTicket = 1); }
  function potKey(m) {
    /* 0.3.31: key MUST name the same fa we write into (fa.id), otherwise a stale projection makes
     * "key=100101, content=100301" and the azure replay copies another hero's pool. */
    var fa = m && m.fesActor;
    var hid = fa ? num(fa.id) : (m ? num(m.id) : 0);
    return hid + "#" + (m ? m.idx : 0) + "@" + runTicketNow();
  }
  function potIds(fa) { var o = []; try { (fa && fa.potentials || []).forEach(function (p) { o.push(num(p.id)); }); } catch (e) { } return o; }
  function ownPotBag() { return G.__lsPotOwnById || (G.__lsPotOwnById = {}); }
  function ownPot(m, tag) {
    var bag = ownPotBag(), K = potKey(m), cur = bag[K];
    if (!cur) {
      var legacy = (G.__lsPotOwn || {})[m.id];
      cur = bag[K] = (legacy && legacy.length) ? legacy.slice() : [];
      if (legacy && legacy.length) log("pot key migrate slot=" + m.idx + " hero=" + m.id + " key=" + K + " n=" + cur.length);
      else log("pot key new slot=" + m.idx + " hero=" + m.id + " key=" + K + " n=0");
    }
    return cur;
  }
  function rememberPotM(m, tag) {
    var fa = m && m.fesActor; if (!fa) return 0;
    var cur = ownPot(m, tag), seen = {}, add = 0, ids = potIds(fa);
    for (var i = 0; i < cur.length; i++) seen[cur[i]] = 1;
    for (var k = 0; k < ids.length; k++) if (!seen[ids[k]]) { cur.push(ids[k]); seen[ids[k]] = 1; add++; }
    if (add) log("pot key remember slot=" + m.idx + " hero=" + m.id + " key=" + potKey(m) + " +" + add + " total=" + cur.length);
    return add;
  }
  function restorePotM(m, fa, tag) {
    if (!fa || fa.id === undefined) { log("pot key restore[" + tag + "] no-fes"); return 0; }
    var X = xlsx(), P = require("Gen/pbdef"), FA = require("Server/Module/Actor").FesActorUtils;
    var want = ownPot(m, tag).slice(), have = {}, ids = potIds(fa), miss = [];
    for (var i = 0; i < ids.length; i++) have[ids[i]] = 1;
    for (var j = 0; j < want.length; j++) if (!have[want[j]]) miss.push(want[j]);
    if (!miss.length) { log("pot key restore[" + tag + "] slot=" + m.idx + " hero=" + fa.id + " key=" + potKey(m) + " miss=0 have=" + ids.length); return 0; }
    var added = 0, gen = potGenFor(m);
    for (var k = 0; k < miss.length; k++) {
      try {
        if (!(X.BaseActorPotentialConf && X.BaseActorPotentialConf.Get && X.BaseActorPotentialConf.Get(miss[k]))) continue;
        added += potGrant(fa, gen, miss[k], "restore:" + tag);
      } catch (e) { log("pot key restore add EXC id=" + miss[k] + " " + e); }
    }
    log("pot key slot=" + m.idx + " hero=" + fa.id + " key=" + potKey(m) + " restored=" + added + " now=" + potIds(fa).length);
    return added;
  }

  /* ===================== P2: per-member potential generator ===================== */
  function potSig(fa) { var ids = potIds(fa); ids.sort(function (a, b) { return a - b; }); return fa.id + ":" + ids.join(","); }
  function potStateSig(fa) {
    var o = [];
    try {
      var arr = fa && fa.potentials;
      if (arr) {
        var n = (typeof arr.Count === "number") ? arr.Count : (arr.length || 0);
        for (var i = 0; i < n; i++) {
          var p = (typeof arr.At === "function") ? arr.At(i) : arr[i];
          if (!p) continue;
          o.push(num(p.id) + "@" + num(p.level || 1) + "+" + num(p.strengthenLevel || 0) + ":" + (p.active ? 1 : 0));
        }
      }
    } catch (e) { }
    o.sort();
    return (fa ? num(fa.id) : 0) + ":" + o.join(",");
  }
  function potGenFor(m) {
    /* 0.3.6: during a room transition the generator may still describe the pre-Load actor
     * (actorId=0 / empty pool).  BreedDungeonLoad rebuilds it itself -- we only read. */
    if (txGuardOn() && S.roomTx) { txLog("pot gen skip why=room-tx slot=" + m.idx); return null; }
    var fa = m && m.fesActor; if (!fa) return null;
    S.potGen = S.potGen || {};
    var K = potKey(m), sig = potSig(fa), slot = S.potGen[K];
    if (slot && slot.sig === sig) return slot.gen;
    var gen = null;
    try { gen = new (require("Server/Module/Potential").PotentialUtils.OrderPotentialRandomGenerator)(fa.id, fa.potentials); }
    catch (e) { log("pot gen fail slot=" + m.idx + " key=" + K + " " + e); return null; }
    S.potGen[K] = { gen: gen, sig: sig };
    log("pot gen slot=" + m.idx + " hero=" + fa.id + " key=" + K + " rebuilt=" + (slot ? 1 : 0) + " n=" + potIds(fa).length);
    return gen;
  }

  /* ===================== P3: triggers rebound exactly once ===================== */
  function clearPotentialTriggers(p, tag) {
    if (!p || !p.TriggerMgr) { log("trig clr[" + tag + "] no-mgr"); return 0; }
    var TM = p.TriggerMgr, src = null, via = "?", removed = 0;
    try { src = CS.GamePlay.PlayerTriggerNodeSource.Potential; } catch (e) { src = null; }
    if (src === null || src === undefined) { log("trig clr[" + tag + "] no-enum"); return 0; }
    try { if (typeof TM.RemoveTriggersBySource === "function") { TM.RemoveTriggersBySource(src); via = "api"; } } catch (e) { via = "api-EXC"; }
    if (via !== "api") {
      try {
        var list = TM.FindTriggersBySource(src, true), del = [];
        for (var i = 0; i < list.Count; i++) del.push(list.get_Item(i).Id);
        for (var k = 0; k < del.length; k++) TM.RemoveTriggerNodeByIdx(del[k]);
        removed = del.length; via = "fallback";
      } catch (e2) { log("trig clr[" + tag + "] fallback EXC " + e2); return 0; }
    }
    log("trig clr[" + tag + "] src=Potential removed=" + (via === "api" ? -1 : removed) + " via=" + via);
    return (via === "api" ? -1 : removed);
  }
  /* 0.6.1: pot offer filter (owned-exclusion + same-pool refill).
   * The server-side candidate roll (`BreedDungeon.refreshPotentialReward`, @98196) is keyed to the
   * RUN BASE actor (`baseInfo.actorId`, @2823) and only learns "owned" from rewards handed to
   * `this.FesActor` (@62302).  A squad member's potentials live in that member's own FesActor, so
   * the roll keeps offering ids the hero on stage already owns (bug ②: 三选一/宝箱给出已拥有潜能).
   * This wrapper (a) drops those ids from `rewardInfo.stageSelectRewards.rewards` and (b) refills
   * from the SAME pool (`ActorPotentialPool.get(cur.id)`), so the count the game decided is kept.
   * It never changes the return value, never touches lock/Heat/sort (@98196 tail), and if the pool
   * cannot be read it leaves the list untouched (`pool=none`).
   * Contract: either `after == before`, or `short=<n>` is logged explicitly. */
  function offerPoolOf(actorId) {
    try {
      var XU0 = xu();
      if (XU0 && XU0.ActorPotentialPool && typeof XU0.ActorPotentialPool.get === "function") {
        return XU0.ActorPotentialPool.get(actorId) || null;
      }
    } catch (e5) { }
    return null;
  }

  /* 0.6.1: per-actor Potential trigger nodes.  The Self variant only ever wrote to
   * Battle.PlayerSelf, so a benched member owned nothing (S-TRIG-BG-NODES). */
  function trigNodeList(a) {
    var mgr = null; try { mgr = a && a.TriggerMgr; } catch (e0) { mgr = null; }
    if (!mgr) return null;
    try { return mgr.FindTriggersBySource(CS.GamePlay.PlayerTriggerNodeSource.Potential, true); }
    catch (e1) { return null; }
  }
  function trigItems(a) {
    var l = trigNodeList(a), out = [];
    if (!l) return out;
    var n = 0; try { n = (l.Count != null) ? num(l.Count) : (l.length || 0); } catch (e0) { n = 0; }
    for (var i = 0; i < n; i++) {
      var nd = null; try { nd = l.get_Item ? l.get_Item(i) : l[i]; } catch (e1) { nd = null; }
      if (nd) out.push(nd);
    }
    return out;
  }
  function trigBlessIds(a) {
    var it = trigItems(a), out = [];
    for (var i = 0; i < it.length; i++) {
      var bid = 0;
      try { bid = num(it[i].BlessID); } catch (e0) { bid = 0; }
      if (!bid) { try { bid = num(it[i].blessID); } catch (e1) { bid = 0; } }
      if (!bid) { try { var ic = String(it[i].Icon || ""); var mm = ic.match(/(\d{3,6})/); if (mm) bid = num(mm[1]); } catch (e2) { } }
      if (bid > 0) out.push(bid);
    }
    return out;
  }
  function trigDup(a) {
    var ids = trigBlessIds(a), seen = {}, dup = 0;
    for (var i = 0; i < ids.length; i++) { if (seen[ids[i]]) dup++; else seen[ids[i]] = 1; }
    return dup;
  }
  /* Build (or top up) this member's own Potential trigger nodes.  Two-arg native call:
   * AddPlayerTriggersFromFesActor(player, fesActor).  Only missing ids are considered; if the
   * id set is already complete and the signature matches, the call is skipped entirely. */
  /* 0.6.2: the build signature carries the actor identity, so a room rebuild (new actor
   * object, same potentials) can never be skipped by a stale m.trigBuilt. */
  function trigUidOf(p) {
    var u = -1;
    try { u = num(p && p.UniqueId); } catch (eU) { u = -1; }
    if (!(u >= 0)) u = -1;
    return u;
  }
  function trigSigKey(m, fa, p) {
    var uid = trigUidOf(p), ep = (S.rosterEpoch | 0);
    var sig = ""; try { sig = potStateSig(fa); } catch (eS) { sig = num(fa && fa.id); }
    var pk = ""; try { pk = potKey(m); } catch (eK) { pk = String(m && m.idx); }
    return pk + "|" + sig + "|u" + uid + "|e" + ep;
  }
  function buildTriggers(m, tag, at) {
    if (!isJointBreedSquad() && !isBossRushSquad() && !isTryoutSquad() && !isChallengeSquad() && !squadGate("azure", "buildTriggers")) return 0;
    var fa = (m && m.fesActor) || null, p = m && m.actor, bj = BJ.Instance;
    if (!fa) { try { fa = memberFa(m); } catch (eF) { fa = null; } }
    if (!fa || !p) { log("trig bind[" + tag + "] slot=" + (m && m.idx) + " skip=no-fa-or-actor"); return 0; }
    at = at || tag;
    if (m.trigBuilt == null) m.trigBuilt = "";
    var owned = potIds(fa), pots = owned.length, want = [], expected = {}, wantCount = {};
    var X = xlsx(), conf = X && X.BaseActorPotentialConf;
    var dmgAdded = {};
    for (var q = 0; q < owned.length; q++) {
      var qid = owned[q];
      var row = conf && conf.Get && conf.Get(qid);
      if (row && row.triggerInfo) {
        wantCount[qid] = (wantCount[qid] || 0) + 1;
        if (!expected[qid]) { expected[qid] = 1; want.push(qid); }
      } else if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
        var dOrd = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        if (!dmgAdded[dOrd]) {
          dmgAdded[dOrd] = 1;
          wantCount[qid] = 1;
          if (!expected[qid]) { expected[qid] = 1; want.push(qid); }
        }
      }
    }
    /* 0.6.2: only the on-field player may build nodes. The two-arg native call also runs
     * TriggerNodeStartOnInstantAdded + ApplyPotentialDamageAttrToPlayer(ids, p), which
     * writes potential damage straight into p.Attr — a bench actor would carry that buff
     * without ever ticking. So bench members defer to the moment they are switched in. */
    if (m.idx !== S.active) {
      log("trig skip reason=bench slot=" + m.idx + " id=" + fa.id + " pots=" + pots);
      return 0;
    }
    if (!samePlayer(selfPlayer().p, p) || !conf) return 0;
    if (!trigNodeList(p)) { log("trig read failed slot=" + m.idx + " tag=" + tag); return 0; }
    var have = trigBlessIds(p), haveSet = {}, haveCount = {}, i;
    for (i = 0; i < have.length; i++) {
      haveSet[have[i]] = 1;
      haveCount[have[i]] = (haveCount[have[i]] || 0) + 1;
    }
    var miss = [];
    for (i = 0; i < want.length; i++) { if (!haveSet[want[i]]) miss.push(want[i]); }
    var sigOf = function (arr) { var c = arr.slice(0); c.sort(function (x, y) { return x - y; }); return c.join(":"); };
    var ownTxt = sigOf(owned), sig = ownTxt;
    var uid = trigUidOf(p);
    var sigKey = trigSigKey(m, fa, p);
    var overDup = have.some(function (id) { return haveCount[id] > (wantCount[id] || 0); });
    var dirty = overDup || have.some(function (id) { return !expected[id]; });
    if (!miss.length && !dirty && m.trigBuilt === sigKey) {
      m.trigBuilt = sigKey;
      log("trig bind[" + tag + "] slot=" + m.idx + " id=" + fa.id + " pots=" + pots + " nodes=" + trigItems(p).length +
        " own=" + ownTxt + " sig=" + sig + " uid=" + uid + " epoch=" + (S.rosterEpoch | 0) + " at=" + at + " add=0 skip=pots dupAfter=0");
      return 0;
    }
    var added = 0;
    if (!bj || (typeof bj.AddPlayerTriggersFromFesActor !== "function" && typeof bj.AddSelfPlayerTriggersFromFesActor !== "function")) return 0;
    var savedTrigCds = null;
    try {
      if (have.length) {
        try {
          var preNodes = collectAllTriggerNodes(p);
          if (preNodes && preNodes.length) {
            savedTrigCds = {};
            for (var sci = 0; sci < preNodes.length; sci++) {
              var sNode = preNodes[sci];
              var sId = 0;
              try { sId = num(sNode.Id) | 0; } catch (eSId) { sId = 0; }
              if (!(sId > 0)) continue;
              var sCd = readTriggerNodeCd(sNode);
              if (sCd && sCd.val > 0.05) {
                savedTrigCds[sId] = sCd;
              }
            }
          }
        } catch (eScSnap) { savedTrigCds = null; }
        clearPotentialTriggers(p, tag);
        if (!trigNodeList(p) || trigItems(p).length) { log("trig clear incomplete slot=" + m.idx + " tag=" + tag); return 0; }
      }
      var made = typeof bj.AddPlayerTriggersFromFesActor === "function" ? bj.AddPlayerTriggersFromFesActor(p, fa) : bj.AddSelfPlayerTriggersFromFesActor(fa);
      added = made && typeof made.length === "number" ? made.length : -1;
      if (savedTrigCds && p.TriggerMgr && typeof p.TriggerMgr.FindTrigger === "function") {
        var rKeys = Object.keys(savedTrigCds);
        var rRestored = 0;
        for (var rki = 0; rki < rKeys.length; rki++) {
          var rkId = num(rKeys[rki]) | 0;
          var rInfo = savedTrigCds[rKeys[rki]];
          var rNode = null;
          try { rNode = p.TriggerMgr.FindTrigger(rkId, true); } catch (eRn) { rNode = null; }
          if (rNode && rInfo && writeTriggerNodeCd(rNode, rInfo.hi, rInfo.hiMax, rInfo.cd, rInfo.cdMax)) {
            rRestored++;
          }
        }
        if (rRestored > 0) log("trig cd preserve[" + tag + "] slot=" + m.idx + " id=" + fa.id + " restored=" + rRestored);
      }
    } catch (eA) { log("trig add[" + tag + "] EXC " + (eA && eA.message ? eA.message : eA)); }
    if (!trigNodeList(p)) { m.trigBuilt = ""; log("trig read failed slot=" + m.idx + " tag=" + tag + ":after"); return 0; }
    var after = trigBlessIds(p), nodes = after.length;
    var afterCount = {}, dupAfter = 0;
    for (var ai = 0; ai < after.length; ai++) afterCount[after[ai]] = (afterCount[after[ai]] || 0) + 1;
    for (var kId in afterCount) { if (afterCount[kId] > (wantCount[kId] || 1)) dupAfter++; }
    miss = want.filter(function (id) { return after.indexOf(id) < 0; });
    m.trigBuilt = !miss.length && !dupAfter && nodes >= want.length ? sigKey : "";
    log("trig bind[" + tag + "] slot=" + m.idx + " id=" + fa.id + " pots=" + pots + " nodes=" + nodes +
      " own=" + ownTxt + " sig=" + sig + " uid=" + uid + " epoch=" + (S.rosterEpoch | 0) + " at=" + at + " miss=" + miss.length + " add=" + added + " dupAfter=" + dupAfter);
    if (dupAfter > 0) log("!! trig dup[" + tag + "] slot=" + m.idx + " dupAfter=" + dupAfter + " nodes=" + nodes + " pots=" + pots);
    if (nodes !== pots) log("trig count[" + tag + "] slot=" + m.idx + " nodes=" + nodes + " pots=" + pots + " miss=" + miss.length);
    return 1;
  }
  function bindTriggersOnce(m, tag) {
    /* 0.6.1: switching only refreshes the icons; nodes are built once after azure. */
    return buildTriggers(m, tag, tag);
  }

  /* ===================== P4: strategy/bless follows the member ===================== */
  function syncMemberBlessTriggers(m, tag) {
    if (!m || !m.actor) return 0;
    var fa = m.fesActor || memberFa(m);
    if (!fa) return 0;
    var a = m.actor, tm = a.TriggerMgr, bj = BJ.Instance;
    if (!tm) return 0;
    try {
      var X = xlsx();
      var bqc = X && X.BlessQualityConf;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var blessSrc = PTM && PTM.Bless !== undefined ? PTM.Bless : null;
      if (blessSrc === null || !tm.FindTriggersBySource || !bqc) return 0;
      var dun = null;
      try { var BD = req("Server/Model/BreedDungeon"); dun = BD && BD.ModelBreedDungeon && BD.ModelBreedDungeon.Instance; } catch (eBd) { dun = null; }
      try {
        var FA = FAUtil();
        if (dun && dun.blessRandomGenerator && FA && FA.NewRefreshBlessActive && Number(dun.FesActor && dun.FesActor.id) === m.id) {
          FA.NewRefreshBlessActive(fa, dun.blessRandomGenerator.GetCurrentAllBless());
        } else {
          var gTmp = buildBlessGenFor(dun, fa);
          if (gTmp && FA && FA.NewRefreshBlessActive) FA.NewRefreshBlessActive(fa, gTmp.GetCurrentAllBless());
          else if (FA && FA.RefreshBlessActive && fa.blesses) FA.RefreshBlessActive(fa.blesses);
        }
      } catch (eRb) { }
      var existing = tm.FindTriggersBySource(blessSrc, true);
      var haveIds = [];
      var haveQual = {};
      var haveIcon = {};
      if (existing) {
        for (var ei = 0; ei < num(existing.Count); ei++) {
          var nodeE = existing.get_Item ? existing.get_Item(ei) : existing[ei];
          if (nodeE) {
            var eid = num(nodeE.Id);
            haveIds.push(eid);
            haveQual[eid] = num(nodeE.Quality || 0);
            haveIcon[eid] = nodeE.Icon ? String(nodeE.Icon) : "";
          }
        }
      }
      var keepIds = haveIds.slice();
      var blesses = fa.blesses || [];
      for (var bi = 0; bi < blesses.length; bi++) {
        var bl = blesses[bi]; if (!bl || !bl.active) continue;
        var bqCur = num(bl.quality || bl.level || 1);
        var qc = bqc.Get ? bqc.Get(bl.id, bqCur) : null;
        if (qc && qc.triggerId) {
          var tidCur = num(qc.triggerId);
          var pos = keepIds.indexOf(tidCur);
          if (pos >= 0 && haveQual[tidCur] === bqCur && haveIcon[tidCur]) keepIds.splice(pos, 1);
        }
      }
      var changed = 0;
      for (var ri = 0; ri < keepIds.length; ri++) {
        if (tm.RemoveTriggerNodeByIdx) {
          tm.RemoveTriggerNodeByIdx(keepIds[ri]);
          changed++;
        }
      }
      var PTU = null;
      try { PTU = req("GamePlay/PlayerTrigger/PlayerTriggerUtil"); } catch (ePu) { PTU = null; }
      var BC = X && X.BlessConf;
      var BP = null;
      try { var BPm = req("GamePlay/Battle/BattlePreloader"); BP = (BPm && BPm.default) || BPm; } catch (eBp) { BP = null; }
      for (var ai = 0; ai < blesses.length; ai++) {
        var blA = blesses[ai];
        if (!blA || !blA.active) continue;
        var alreadyUsed = false;
        try { if (bj && bj.IsBlessAlreadyUsed) alreadyUsed = !!bj.IsBlessAlreadyUsed(blA.id); } catch (eIu) { }
        var nodeNew = null;
        try {
          if (PTU && typeof PTU.NewTriggerNodeByBless === "function") {
            nodeNew = PTU.NewTriggerNodeByBless(blA, blA.active && !alreadyUsed);
          } else {
            var bqA = num(blA.quality || blA.level || 1);
            var qcA = bqc.Get ? bqc.Get(blA.id, bqA) : null;
            var bcA = BC && BC.Get ? BC.Get(blA.id) : null;
            if (qcA && qcA.triggerId && PT && PT.NewTriggerNode) {
              nodeNew = PT.NewTriggerNode(qcA.triggerId, qcA.triggerLv || qcA.triggerLevel || 1);
              if (nodeNew) {
                nodeNew.Source = blessSrc;
                nodeNew.Icon = "IconBless_" + blA.id;
                try { if (bcA && bcA.series && bcA.series.length) nodeNew.Serie = bcA.series[0]; } catch (eSr) { }
                nodeNew.Inactive = !!(alreadyUsed || !blA.active);
                nodeNew.BlessID = num(blA.id);
                nodeNew.Quality = bqA;
                try { if (qcA.displayQuality != null) nodeNew.DisplayQuality = qcA.displayQuality; } catch (eDq) { }
                try { if (bcA && bcA.triggerGroup != null) nodeNew.TriggerGroup = bcA.triggerGroup; } catch (eTg) { }
              }
            }
          }
        } catch (eNn) { nodeNew = null; }
        if (nodeNew) {
          try { if (blA.timestamp != null) nodeNew.SortOrder = blA.timestamp; } catch (eSo) { }
          try { if (tm.AddTriggerNode(nodeNew)) changed++; } catch (eAt) { }
          try {
            if (BP && BP.PreloadBlessTrigger && bj && bj.Preloader) {
              BP.PreloadBlessTrigger(fa.id, blA.id, blA.quality || blA.level || 1, bj.Preloader.preloadBatch);
            }
          } catch (ePl) { }
        }
      }
      if (changed > 0) {
        try { if (a.SkillMgr && a.SkillMgr.InitSkills) a.SkillMgr.InitSkills(); } catch (eSk) { }
        try { if (bj && bj.RefreshTeacherSkills) bj.RefreshTeacherSkills(!isEnterStageInFlight() && !isPlayerSkillCmdBlocked()); } catch (eRt) { }
        try { if (bj && bj.RefreshSummonSkills) bj.RefreshSummonSkills(!isEnterStageInFlight() && !isPlayerSkillCmdBlocked()); } catch (eRs) { }
        log("bless trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " n=" + blesses.length + " changed=" + changed);
      }
      return changed;
    } catch (eAll) { log("bless trig sync EXC " + eAll); return 0; }
  }
  function refreshBlessHudList(uim, m) {
    try {
      var bList = uim && uim.R && uim.R.BuffIconList;
      if (!bList) return 0;
      var actor = m && m.actor ? m.actor : null;
      var fa = m && (m.fesActor || memberFa(m));
      var activeBlessN = 0;
      if (fa && fa.blesses) {
        for (var bi = 0; bi < fa.blesses.length; bi++) {
          if (fa.blesses[bi] && fa.blesses[bi].active) activeBlessN++;
        }
      }
      try { if (bList.m_BuffStatus && typeof bList.m_BuffStatus.Clear === "function") bList.m_BuffStatus.Clear(); } catch (eCb) { }
      try { bList.lastCount = -1; bList.m_lastTotalUpdateTime = 0; } catch (eLc) { }
      try {
        if (typeof bList.SetPlayerAndRefresh === "function") bList.SetPlayerAndRefresh(actor);
        else if (typeof bList.SetPlayer === "function") bList.SetPlayer(actor);
      } catch (eSp) { }
      try {
        if (typeof bList.totalRefresh === "function") bList.totalRefresh();
        else if (typeof bList.TotalRefresh === "function") bList.TotalRefresh();
        else if (typeof bList.Refresh === "function") bList.Refresh(true);
      } catch (eRf) { }
      try {
        var bCnt = typeof bList.GetBlessCount === "function" ? num(bList.GetBlessCount()) : -1;
        var kids = bList.Children;
        var kLen = kids ? num(kids.Count != null ? kids.Count : kids.length) : -1;
        var kIds = [];
        if (kids && kLen > 0) {
          for (var ki = 0; ki < kLen; ki++) {
            var ch = kids.get_Item ? kids.get_Item(ki) : kids[ki];
            if (ch) kIds.push(num(ch.BuffId || 0) + (ch.Buffs && ch.Buffs.Count ? "(" + num(ch.Buffs.Count) + ")" : ""));
          }
        }
        log("bless hud slot=" + (m ? m.idx : "?") + " bless=" + activeBlessN + " listCount=" + bCnt + " kids=" + kLen + " ids=[" + kIds.join(",") + "]");
      } catch (eLg) { }
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }
  function bindBlessesOnce(m, tag) {
    var fa = m && m.fesActor;
    if (!fa || !fa.blesses) { log("bless skip[" + tag + "] no-blesses"); return 0; }
    var FA = require("Server/Module/Actor").FesActorUtils;
    var sig = fa.blesses.length + ":" + fa.blesses.map(function (b) { return num(b.id) + ":" + num(b.quality || b.level || 1) + (b.active ? "a" : "-"); }).join(",");
    if (m.blessSig === sig && tag !== "activate") { log("bless skip[" + tag + "] slot=" + m.idx + " id=" + fa.id + " n=" + fa.blesses.length); return 0; }
    var before = 0;
    try { before = fa.blesses.filter(function (b) { return b.active; }).length; } catch (e0) { }
    try {
      var dunB = null;
      try { var BD = req("Server/Model/BreedDungeon"); dunB = BD && BD.ModelBreedDungeon && BD.ModelBreedDungeon.Instance; } catch (eBd0) { }
      var genB = buildBlessGenFor(dunB, fa);
      if (genB && FA.NewRefreshBlessActive) FA.NewRefreshBlessActive(fa, genB.GetCurrentAllBless());
      else if (FA.RefreshBlessActive) FA.RefreshBlessActive(fa.blesses);
    } catch (e) { log("bless refresh EXC " + e); }
    var after = before;
    try { after = fa.blesses.filter(function (b) { return b.active; }).length; } catch (e2) { }
    m.blessSig = sig;
    syncMemberBlessTriggers(m, tag);
    log("bless bind[" + tag + "] slot=" + m.idx + " id=" + fa.id + " n=" + fa.blesses.length + " active=" + after + " changed=" + (after !== before ? 1 : 0));
    return 1;
  }


  /* 0.3.3: the expensive half of activate(), also callable on a 30-frame delay. */
  /* 0.3.16: SetHP right after a refresh reads back as 0 in the wild (the attr object gets rebuilt
   * underneath us), so the restore is deferred two frames, retried with three call shapes, and
   * always read back -- `hp fix ... final=` is the only line that proves it landed. */
  function restoreHpLater(m, why) {
    if (!m || !m.actor) return;
    var rec = (m.record && typeof m.record.hp === "number" && m.record.hp > 0) ? m.record.hp : -1;
    /* 0.4.22: restored synchronously and clamped to the live MaxHp.  The old deferred queue
     * (S.hpPend) is gone: it was untagged and a tick loop applied it team-wide, which is the
     * "infinite HP" the user saw.  Callers are only the revive / room paths. */
    var a0 = m.actor, wantHp = rec;
    try {
      var mxNow = fp(a0.Attr.MaxHp);
      if (mxNow > 0 && wantHp > mxNow) wantHp = mxNow;
      if (wantHp > 0) {
        try { a0.Attr.SetDeadHP(0); } catch (eR1) { }
        var rawR = f2(wantHp);
        /* read back after every shape: a live Attr may ignore the first write (device showed 0) */
        try { a0.Attr.SetHP(rawR); } catch (eR2) { }
        if (fp(a0.Attr.HP) <= 0) { try { a0.Attr.SetHP(rawR, 2); } catch (eR3) { } }
        if (fp(a0.Attr.HP) <= 0) { try { a0.Attr.SetHPToMax(); a0.Attr.SetHP(rawR); } catch (eR4) { } }
        log("hp restore slot=" + m.idx + " id=" + m.id + " want=" + Math.round(wantHp) + " now=" + Math.round(fp(a0.Attr.HP)) + " why=" + why);
      } else {
        try { a0.Attr.SetHPToMax(); } catch (eR4) { }
        log("hp restore slot=" + m.idx + " id=" + m.id + " want=max now=" + Math.round(fp(a0.Attr.HP)) + " why=" + why);
      }
    } catch (eRH) { log("hp restore EXC slot=" + m.idx + " | " + ((eRH && eRH.stack) ? String(eRH.stack).split("\n").slice(0, 2).join(" <- ") : String(eRH))); }
  }
  /* 0.3.29: after ShowPlayerStatus / refresh the engine may still nudge the bar; re-check 2 frames later. */
  /* 0.3.34: a room change / SL rebuild re-writes actor attrs from the server, which zeroes the
   * standby members' MP.  Re-apply the agreed formula for everyone except the active one. */
  function mpResyncAll(why) {
    var n = 0;
    try {
      for (var i = 0; i < S.members.length; i++) {
        var mm = S.members[i]; if (!mm || !mm.actor) continue;
        if (mm.idx === S.active) continue;
        try { mpApply(mm, why || "resync"); n++; } catch (eMR) { log("mp resync EXC slot=" + mm.idx + " " + eMR); }
      }
    } catch (eMR2) { log("mp resync EXC " + eMR2); }
    log("mp resync done why=" + (why || "resync") + " n=" + n);
    return n;
  }
  /* 0.3.35: hook-free watchdog.  Instanced rebuilds (room change, SL) reset every non-active
   * member's MP to MaxMp's base 100 and call none of our callbacks, so nothing "room-shaped"
   * can fix it.  Sample the active member (the only authority for "what it should be"), then
   * hold every standby member to snap + elapsed*15, correcting within one second. */
  /* 0.3.37 (re-arch): SetMP is not a free assignment -- it clamps to GetMPMax(order) first.
   * If a rebuild already dragged MaxMp[2] back to 100, writing 1000 silently becomes 100.
   * So: repair the max, write, then READ BACK and only trust that. */
  /* 0.3.46: BattleUIPlayerStatusV2 caches m_playerSelfCached and m_lastMp; writing Attr.MP
   * alone leaves the hexagon on its old value, so poke ShowPlayer() right after we write. */
  /* 0.3.49: repaint the SP cell on a 15-frame beat; spPaint itself only runs on activate/room. */
  /* 0.4.2: the cell's own mp panel never opens (its show flag stays 0 and there is no
   * ActorBuffUIShowStatus for the SP row), so the overlay below is the only thing we draw. */
  function spListOf() {
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain;
      var R = uim && uim.R;
      return (R && R.PotentialIconsList) || null;
    } catch (eL) { return null; }
  }
  /* 0.4.2 (plan C): the cell never opens its own mp panel, so we draw one. A child
   * TextMeshProUGUI cloned from the cell's own Text, created once and only updated after. */
  /* 0.4.13: 0.4.12 proved the number was right (attr=1000.00) while the bar still showed 254/296 -
   * i.e. ShowPlayer() early-returns when it is handed the same actor again (m_playerSelfCached hit).
   * Clear that cache first, rebind, then fall back to writing the label ourselves and report all
   * three readings so a wrong field name shows up as hud=? instead of a silent stale number. */  function mpUiRefresh(m, val, why) {
    try {
      var f = num(S.frames) | 0;
      if (S.mpUiAt != null && (f - S.mpUiAt) < 15) return;
      S.mpUiLast = S.mpUiLast || {};
      if (val != null && S.mpUiLast[m.idx] != null && Math.abs((num(val) || 0) - S.mpUiLast[m.idx]) <= 1) return;
      if (val != null) S.mpUiLast[m.idx] = num(val) || 0;
      S.mpUiAt = f;
      var pl = m && m.actor; if (!pl) return;
      var uim = null; try { uim = BJ.Instance && BJ.Instance.UIMain; } catch (eU) { uim = null; }
      var st = null; try { st = uim && uim.R ? uim.R.SelfStatus : null; } catch (eR) { st = null; }
      if (!st) { log("mp ui skip slot=" + (m && m.idx) + " reason=no-selfstatus"); return; }
      if (!st.ShowPlayer) { log("mp ui skip slot=" + m.idx + " reason=no-showplayer"); return; }
      st.ShowPlayer(pl);
      log("mp ui refresh slot=" + m.idx + " mp=" + (num(val) || 0).toFixed(2) + " why=" + why);
    } catch (eS) { log("mp ui EXC " + (eS && eS.message ? eS.message : eS)); }
  }
  /* 0.4.8: the engine initialises MP to the *base* MaxMp (100) inside CreateHero/InitAttr, and our
   * MaxMpAdd2=900 only lands afterwards - so a member that is never "activated" sits at 100/1000
   * forever.  Fill every member once per transition (roster, stage change) instead of waiting for
   * the player to switch to them.  Still nothing here runs on a tick. */
  /* 0.4.19: MP has the same hazard HP had - at roster/SL-reload time the member's
   * MaxMp is still the base 100 (MaxMpAdd2 900 is written one step later), so any write
   * done *inside* that rebuild is clamped to 100 and silently never retried.  Register a
   * deferred fix instead (2 frames), retry once more at +6 if the write still did not land. */    /* 0.4.30 (D1): the ONLY place a member is ever topped up... */
  function seatFull(m, a, why) {
    if (!squadGate("stat", "seatFull")) return 0;
    try {
      if (!m || !a) return 0;
      if (m.seatFullDone) { log("seat full skip slot=" + m.idx + " id=" + m.id + " reason=already"); return 0; }
      invSusp("inSeat"); S.inSeat = 1;
      var mx = -1, cap = -1;
      try { a.Attr.SetHPToMax(); refreshBump("seat"); } catch (eSH) { log("seat full hp EXC slot=" + m.idx + " | " + eSH); }
      try { cap = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eMC) { cap = -1; }
      if (cap > 0) {
        try { a.Attr.SetMP(f2(cap), MP_SLOT); } catch (eSM) {
          try { a.Attr.ChangeMPBy(f2(cap - fp(a.Attr.GetMP(MP_SLOT))), MP_SLOT); } catch (eSM2) { }
        }
      }
      var hp = -1, mpv = -1;
      try { hp = fp(a.Attr.HP); } catch (eH) { hp = -1; }
      try { mx = fp(a.Attr.MaxHp); } catch (eM) { mx = -1; }
      try { mpv = fp(a.Attr.GetMP(MP_SLOT)); } catch (eP) { mpv = -1; }
      m.record = m.record || {};
      if (hp > 0) m.record.hp = hp;
      if (mpv >= 0) m.record.mp = mpv;
      m.seatFullDone = 1;
      var mpRet = -1; try { mpRet = fp(a.Attr.GetMP(MP_SLOT)); } catch (eMR) { mpRet = -1; }
      /* The roster parks standbys before the cap is ready. Replace the provisional 100 MP
       * in BOTH consumers (mpSeatByTime/st at switch, mpApply at switch/room resync). */
      if (cap > 100 && isFinite(mpRet) && Math.abs(mpRet - cap) <= 0.5) {
        var at = nowMs();
        S.mpSnap = S.mpSnap || {};
        S.mpSnap[mpKeyOf(m)] = { mp: mpRet, max: cap, at: at };
        /* Do not give room resync a new write target; only replace an existing park record. */
        if (S.mpRec && S.mpRec[m.idx]) S.mpRec[m.idx] = { mp: mpRet, max: cap, atMs: at };
        log("mp roster baseline slot=" + m.idx + " id=" + m.id + " mp=" + mpRet.toFixed(2) + "/" + cap.toFixed(2) + " why=" + why);
      }
      try { hudInvalidate(a, "seat-full"); } catch (eHIs) { }
      log("seat full slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hp) + "/" + Math.round(mx) +
          " mp=" + (mpv >= 0 ? mpv.toFixed(2) : "?") + "/" + (cap >= 0 ? cap.toFixed(2) : "?") +
          " mpRet=" + (mpRet >= 0 ? mpRet.toFixed(2) : "?") + " why=" + why);
      S.inSeat = 0; invResu("inSeat");
      return 1;
    } catch (eSF) { S.inSeat = 0; invResu("inSeat"); log("seat full EXC slot=" + (m && m.idx) + " | " + eSF); return 0; }
  }
  /* 0.4.30 (B): a switch restores the recorded bar.  No "snapshot + dt*15", no top-up. */
  /* 0.4.33: MP is the one resource the user wants to *recover in the background*
   * ("left at 500, twenty seconds later it should be 800" = +15/s).  The authority for that is
   * the snapshot taken when the member left (deactivate -> mpSnapSeed "leave:*"), never the
   * roster record.  HP keeps using record; MP does not. */
  function mpSeatByTime(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var rec = m.record || {};
      var cap = -1; try { cap = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eC) { cap = -1; }
      var sn = null; try { sn = S.mpSnap[mpKeyOf(m)]; } catch (eK) { sn = null; }
      var dtS = 0, want = -1, fallback = 0;
      if (sn && isFinite(sn.mp) && sn.mp >= 0 && isFinite(sn.at) && sn.at > 0) {
        dtS = Math.max(0, (nowMs() - sn.at) / 1000);
        want = sn.mp + dtS * effectiveMpRate(m);
        if (cap > 0 && want > cap) want = cap;
      } else if (isFinite(rec.mp) && rec.mp >= 0) {
        want = cap > 0 ? Math.min(rec.mp, cap) : rec.mp;
        fallback = 1;
        log("mp seat fallback slot=" + m.idx + " id=" + m.id + " reason=no-snap rec=" + rec.mp.toFixed(2) + " why=" + why);
      } else if (cap >= 0) { want = cap; }
      if (!(want >= 0)) return 0;
      var cur = -1; try { cur = fp(a.Attr.GetMP(MP_SLOT)); } catch (eQ) { cur = -1; }
      if (cur < 0 || Math.abs(cur - want) > 0.5) { try { writeMp(m, want, "seat:" + why); } catch (eW) { log("mp seat write EXC slot=" + m.idx + " | " + eW); } }
      var got = -1; try { got = fp(a.Attr.GetMP(MP_SLOT)); } catch (eG) { got = -1; }
        try { hudWrite(m, "seat:" + why); } catch (eU) { }
      log("mp seat slot=" + m.idx + " id=" + m.id + " snap=" + (sn && isFinite(sn.mp) ? sn.mp.toFixed(2) : "none") +
          " dt=" + dtS.toFixed(1) + "s want=" + want.toFixed(2) + " got=" + (got >= 0 ? got.toFixed(2) : "?") +
          " cap=" + (cap >= 0 ? cap.toFixed(2) : "?") + (fallback ? " fallback=1" : "") + " why=" + why);
      return 1;
    } catch (eM) { log("mp seat EXC slot=" + (m && m.idx) + " | " + eM); return 0; }
  }
  /* 0.4.30 (D): one official repaint path -- ShowPlayer(), then RefreshMp() if the label is gated. */
  function mpUiShow(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var uim = null; try { uim = BJ.Instance && BJ.Instance.UIMain; } catch (eU) { uim = null; }
      var st = null; try { st = uim && uim.R ? uim.R.SelfStatus : null; } catch (eS) { st = null; }
      if (!st) { log("mp ui skip slot=" + (m && m.idx) + " reason=no-selfstatus"); return 0; }
      if (st.ShowPlayer) { try { st.ShowPlayer(a); } catch (eSP) { log("mp ui show EXC1 | " + eSP); } }
      else log("mp ui skip slot=" + m.idx + " reason=no-showplayer");
      try { if (st.RefreshMp) st.RefreshMp(); } catch (eRM) { }
      var v = -1; try { v = fp(a.Attr.GetMP(MP_SLOT)); } catch (eV) { v = -1; }
      log("mp ui show slot=" + m.idx + " mp=" + (v >= 0 ? v.toFixed(2) : "?") + " why=" + why);
      return v;
    } catch (e) { log("mp ui show EXC | " + (e && e.message ? e.message : e)); return 0; }
  }  /* 0.4.7: the only MP write left.  "Switch or enter a room -> that member is full",
   * which is exactly the behaviour the user remembers from before the regen request. */
 /* 0.4.12: the engine's own PlayerSelf enters a stage with 0 SP while heroes we build come out with
   * a full slot 3 - which is exactly why the starting hero could not use the SP skill.  Fill it the
   * same way we fill MP: once per transition, never on a tick. */
  function spFill(m, why) {
    if (!isTryoutSquad() && !squadGate("azure", "spFill")) return 0;
    var a = m && m.actor; if (!a) return 0;
    var cap = 0, cur = 0;
    try { cap = fp(a.Attr.GetMPMax(3)); } catch (eSf0) { cap = 0; }
    try { cur = fp(a.Attr.GetMP(3)); } catch (eSf1) { cur = 0; }
    if (cap > 0 && cur < cap - 0.5) {
      var d = cap - cur;
      try { if (a.Attr.ChangeMPBy) a.Attr.ChangeMPBy(f2(d), 3); else a.Attr.SetMP(f2(cap), 3); }
      catch (eSf2) { try { a.Attr.SetMP(f2(cap), 3); } catch (eSf3) { log("sp fill write EXC slot=" + m.idx + " | " + (eSf3 && eSf3.message ? eSf3.message : eSf3)); } }
    }
    var post = 0; try { post = fp(a.Attr.GetMP(3)); } catch (eSf4) { post = -1; }
    var okS = (post >= 0 && cap > 0 && Math.abs(post - cap) <= Math.max(2, cap * 0.02)) ? 1 : 0;
    log("sp fill slot=" + m.idx + " id=" + m.id + " pre=" + cur.toFixed(2) + " post=" + (post >= 0 ? post.toFixed(2) : "?") + " ok=" + okS + " cap=" + cap.toFixed(2) + " why=" + why);
    return post;
  }
  /* 0.4.14 (captain): "leave at 500, come back 20s later at 800".  deactivate() already seeds the
   * snapshot; the switch-in value is that snapshot plus the elapsed time at the native 15/s, capped
   * by MaxMp.  Filling straight to max here was what erased the user's own spec.  Opening a run and
   * entering a room used to top everyone up; since 0.4.32 only the seat in roster fills. */
  /* ---------------------------------------------------------------- INV
   * 0.4.25: a switch may only touch the member we switch INTO, and it may only put back the
   * value that member left with.  These helpers prove it at runtime instead of trusting the code.
   * They never repair anything: a violation is evidence, not something to paper over. */
  function invTake() {
    var o = {};
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i]; if (!m || !m.actor) continue;
      try { o[m.idx] = { hp: fp(m.actor.Attr.HP), mp: fp(m.actor.Attr.GetMP(MP_SLOT)) }; } catch (e) { }
    }
    return o;
  }
  function invCode(kind) {
    if (kind === "INV-ROOM-WRITE") return "E_INV_WINDOW_LEAK";
    if (kind === "INV-REC-REWRITE") return "E_INV_REC_REWRITE";
    if (kind === "INV-SUSPEND-PAIR") return "E_INV_SUSPEND_LEAK";
    if (kind === "INV-HP-ROSTER-NONE") return "E_INV_HP_ROSTER_NONE";
    if (kind === "INV-HP-ROSTER-MULTI") return "E_INV_HP_ROSTER_MULTI";
    return "E_INV";
  }
  function invSusp(win) {
    S.invSuspN = (S.invSuspN | 0) + 1;
    if (win !== "inRoomTx") log("INV SUSPEND win=" + win + " n=" + S.invSuspN);
  }
  function invResu(win) {
    S.invResuN = (S.invResuN | 0) + 1;
    if (win !== "inRoomTx") log("INV RESUMED win=" + win + " n=" + S.invResuN);
  }
  function invPairCheck(why) {
    var a = S.invSuspN | 0, b = S.invResuN | 0;
    if (a !== b) { invLog("INV-SUSPEND-PAIR", -1, a, b, why || "?"); return 0; }
    var t = nowMs();
    if (!S.invPairAt || (t - S.invPairAt) >= 5000) {
      S.invPairAt = t;
      log("INV PAIR why=" + (why || "?") + " susp=" + a + " resu=" + b + " ok=1");
    }
    return 1;
  }
  function invLog(kind, slot, before, after, why) {
    var key = kind + ":" + slot, t = nowMs();
    S.invAt = S.invAt || {};
    if (S.invAt[key] && (t - S.invAt[key]) < 3000) return;
    S.invAt[key] = t;
    S.invN = (S.invN | 0) + 1;
    log("INV VIOLATION kind=" + kind + " slot=" + slot + " before=" + before + " after=" + after + " at=" + (why || "?") + " code=" + invCode(kind));
  }
  function invBegin(why) { S.invSnap = invTake(); S.invWhy = why || ""; return S.invSnap; }
  function invEnd(why) {
    if (!S.invSnap) return 0;
    var cur = invTake(), n = 0, tgt = (S.active >= 0 ? S.active : -1), base = S.invSnap;
    var rec = 0;
    for (var j = 0; j < S.members.length; j++) {
      var mm = S.members[j];
      if (mm && mm.idx === tgt && mm.record && mm.record.hp > 0) rec = mm.record.hp;
    }
    for (var k in cur) {
      var i = Number(k), c = cur[i], b = base[i];
      if (!c || !b) continue;
      if (i === tgt) {
        if (rec > 0 && Math.abs(c.hp - rec) > 1) { invLog("INV-HP-TARGET", i, "rec" + Math.round(rec), Math.round(c.hp), why || S.invWhy); n++; }
      } else {
        if (Math.abs(c.hp - b.hp) > 1) { invLog("INV-HP-OTHER", i, Math.round(b.hp), Math.round(c.hp), why || S.invWhy); n++; }
        if (Math.abs(c.mp - b.mp) > 1) { invLog("INV-MP-OTHER", i, Math.round(b.mp), Math.round(c.mp), why || S.invWhy); n++; }
      }
    }
    S.invSnap = null;
    S.invLast = { why: why || S.invWhy, bad: n, at: nowMs() };
    return n;
  }
  /* light version from the tick: only the member we are playing may gain MP, and nobody's HP
   * may move on its own.  Native regen can add ~15/s to everyone, so a small rise is tolerated;
   * a jump towards the cap (a fill path) is not. */
  function invTickRun() {
    if (((S.frames | 0) % 30) !== 0) return 0;
    if (S.inRefresh || S.inSeat) { S.invTick = invTake(); return 0; }
    if (!S.invTick) { S.invTick = invTake(); return 0; }
    var cur = invTake(), n = 0;
    for (var k in cur) {
      var i = Number(k), c = cur[i], b = S.invTick[i];
      if (!c || !b) continue;
      if (Math.abs(c.hp - b.hp) > 1) {
        if (S.inRoomTx) invLog("INV-ROOM-WRITE", i, Math.round(b.hp), Math.round(c.hp), "tick:inRoomTx");
        else invLog("INV-HP-OTHER", i, Math.round(b.hp), Math.round(c.hp), "tick");
        n++;
      }
      if (i !== S.active) {
        var d = c.mp - b.mp;
        if (d < -2 || d > 40) { invLog("INV-MP-OTHER", i, Math.round(b.mp), Math.round(c.mp), "tick"); n++; }
      }
    }
    S.invTick = cur;
    return n;
  }function writeMp(m, want, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var mx = 0; try { mx = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e0) { mx = 0; }
      if (!(mx > 100)) {
        ensureMaxMpAdd2(m, why + ":clamp");
        log("mp max2 after-refresh=" + Math.round(mx) + " slot=" + (m && m.idx) + " why=" + why);
        try { mx = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e1) { mx = 0; }
      }
      if (mx > 0 && want > mx) want = mx;
      var cur = 0; try { cur = fp(a.Attr.GetMP(MP_SLOT)); } catch (e2) { cur = 0; }
      var via = "change";
      try { a.Attr.ChangeMPBy(f2(want - cur), MP_SLOT); }
      catch (e3) { via = "set"; try { a.Attr.SetMP(f2(want), MP_SLOT); } catch (e4) { via = "fail"; } }
      var ret = -1; try { ret = fp(a.Attr.GetMP(MP_SLOT)); } catch (e5) { ret = -1; }
      var ok = (ret >= 0) && Math.abs(ret - want) <= Math.max(2, Math.abs(want) * 0.02);
      log("mp guard slot=" + m.idx + " want=" + want.toFixed(1) + " ret=" + (ret < 0 ? "?" : ret.toFixed(1)) + " max=" + Math.round(mx) + " via=" + via + " ok=" + (ok ? 1 : 0) + " why=" + why);
      if (ok) hudWrite(m, why);
      return ok ? 1 : 0;
    } catch (e6) { log("mp guard EXC " + e6); return 0; }
  }
  function mpKeyOf(m) { return (m && m.idx != null ? m.idx : "?") + ":" + num(m && m.id); }
  /* 0.4.7: the per-tick MP writer is gone for good.  It wrote three lines per frame
   * ("mp restore … why=tick" for every standby member) while chasing the engine's own
   * regen - that was the user's "MP 很混乱/很卡".  MP is now touched only at transitions:
   * activate, roster start, room entry.  Kept defined so __t / cover keep a stable name. */
  function mpTick() {
    if (isTryoutSquad() && S.members) {
      for (var ti = 0; ti < S.members.length; ti++) {
        var tm = S.members[ti];
        if (!tm || tm.dead || !tm.actor || !tm.actor.Attr) continue;
        try {
          var tMp = fp(tm.actor.Attr.GetMP(MP_SLOT));
          if (isFinite(tMp) && tMp > TRYOUT_MP_CAP) {
            try { tm.actor.Attr.SetMP(f2(TRYOUT_MP_CAP), MP_SLOT); }
            catch (eTs1) { try { tm.actor.Attr.ChangeMPBy(f2(TRYOUT_MP_CAP - tMp), MP_SLOT); } catch (eTs2) { } }
          }
        } catch (eTm) { }
      }
    }
    return 0;
  }
  /* 0.3.35: same cadence for the SP pool, so we can see whether an instanced rebuild zeroes it. */
  function spTick() {
    if ((S.frames | 0) % 60 !== 0) return 0;
    S.spLast = S.spLast || {};
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i]; if (!m || !m.actor) continue;
      try {
        var a = m.actor, cur = fp(a.Attr.GetMP(3)), mx = fp(a.Attr.GetMPMax(3));
        var prev = S.spLast[i];
        if (prev && prev.cur === cur && prev.max === mx) continue;
        S.spLast[i] = { cur: cur, max: mx };
        log("sp tick slot=" + i + " id=" + m.id + " s3=" + Math.round(cur) + "/" + Math.round(mx));
        n++;
      } catch (eSp) { }
    }
    return n;
  }

    /* 0.3.42 (engineer-a): SkillMgr[3] is a PlayerSkillChain -- the items live in SkillList and
   * the chain itself has no Count.  get_Item(3) is the real accessor. */
  function ultraChainOf(a) {
    var out = { n: -1, chain: null, item: null };
    try {
      var sm = a && a.SkillMgr; if (!sm) return out;
      var chain = null; try { chain = sm.get_Item(3); } catch (e0) { chain = null; }
      out.chain = chain;
      var n = -1;
      try { n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1; } catch (e1) { n = -1; }
      out.n = n;
      if (n > 0) { try { out.item = chain.SkillList.get_Item(0); } catch (e2) { out.item = null; } }
    } catch (e3) { }
    return out;
  }
  function ultraChainCount(a) { return ultraChainOf(a).n; }
  /* 0.4.4: the native builder sets BlessID = potential id, Icon = Potential_<id> and
   * TriggerInfo.id = 53171 (BattleJs.js.orig @12661).  Matching on triggerId could never hit. */
  function hasTrig5317(pl, want) {
    var id = num(want) || 5317;
    var wantIcon = "Potential_" + id;
    var scan = function (arr) {
      if (!arr) return 0;
      var n = -1; try { n = num(arr.Count != null ? arr.Count : arr.length); } catch (e0) { n = -1; }
      for (var i = 0; i < n; i++) {
        var t = null; try { t = arr.get_Item ? arr.get_Item(i) : arr[i]; } catch (e1) { continue; }
        if (!t) continue;
        var b = -1; try { b = num(t.BlessID != null ? t.BlessID : t.blessID); } catch (e2) { b = -1; }
        if (b === id) return 1;
        var ic = ""; try { ic = String(t.Icon || ""); } catch (e3) { ic = ""; }
        if (ic && ic.indexOf(wantIcon) >= 0) return 1;
      }
      return 0;
    };
    try {
      var tm = pl && pl.TriggerMgr; if (!tm) return 0;
      if (scan(tm.TriggerNodes)) return 1;
      if (scan(tm.Nodes)) return 1;
      if (tm.FindTriggersBySource) { try { if (scan(tm.FindTriggersBySource(id, true))) return 1; } catch (e4) { } }
      if (tm.At) { var n2 = -1; try { n2 = num(tm.Count); } catch (e5) { n2 = -1; } if (n2 > 0) { var arr2 = []; for (var j = 0; j < n2; j++) { try { arr2.push(tm.At(j)); } catch (e6) { } } return scan(arr2); } }
    } catch (e7) { }
    return 0;
  }
  function ensureUltraChain(pl, m) {
    var slotS = m ? m.idx : "?";
    var n = ultraChainCount(pl);
    if (n > 0) {
      log("sp: slot=3 chain3=" + n + " keep=1 slot=" + slotS + " trig5317=" + hasTrig5317(pl));
      return 1;
    }
    var faU = m ? memberFa(m) : null;
    var spIdU = m ? spPotIdOf(m.id) : -1;
    if (!faU || !(spIdU > 0) || !potHas(faU, spIdU)) {
      return 0;
    }
    try {
      if (!pl || !pl.SkillMgr) { log("sp: chain rebuild skip reason=no-api slot=" + slotS); return 0; }
      var done = 0, src = "none", first = 0;
      /* 0.3.37 (re-arch): the chain must be built from the hero's teacher rows, otherwise the
       * SkillActivate it points at belongs to another skill and the button icon is simply
       * wrong.  fa.skills (the teacher chain applied to the *potential* fa) must never be
       * the source for slot 3. */
      try {
        var X = xlsx(), tbl = X && X.SkillFromTeacherFixedPoint;
        if (tbl && tbl.FindAll && pl.BaseID != null) {
          var rows = tbl.FindAll(num(pl.BaseID));
          var cnt = rows ? num(rows.Count != null ? rows.Count : rows.length) : 0;
          if (cnt > 0) { var r0 = (rows.get_Item ? rows.get_Item(0) : rows[0]); first = num(r0 && (r0.SkillId != null ? r0.SkillId : r0.skillId)); }
        }
      } catch (eRow) { log("sp: chain rows EXC " + eRow); }
      if (pl.SkillMgr.InitTeacherSkillChain && first > 0) {
        try { pl.SkillMgr.InitTeacherSkillChain(num(pl.BaseID), first, 3, 1, 1); done = 1; src = "teacher"; }
        catch (eTS) { log("sp: chain rebuild teacher EXC " + eTS); }
      }
      if (!done && pl.SkillMgr.InitOneCommonSkillChain) { try { pl.SkillMgr.InitOneCommonSkillChain(3); done = 1; src = "common"; } catch (eOC) { log("sp: chain rebuild one-common EXC " + eOC); } }
      if (!done && pl.SkillMgr.InitSkills) { try { pl.SkillMgr.InitSkills(); done = 1; src = "initskills"; } catch (eIS) { log("sp: chain rebuild init-skills EXC " + eIS); } }
      if (!done) { log("sp: chain rebuild skip reason=no-api slot=" + slotS); return 0; }
      try { var bj3 = BJ.Instance; var uim = bj3 && bj3.UIMain; if (uim && uim.RefreshSkillBtn) uim.RefreshSkillBtn(true); } catch (eRB) { }
      log("sp: chain rebuilt src=" + src + " n=" + ultraChainCount(pl) + " first=" + first + " slot=" + slotS);
    } catch (e1) { log("sp: chain rebuild EXC " + e1 + " slot=" + slotS); }
    var n2 = ultraChainCount(pl);
    log("sp: slot=3 chain3=" + n2 + " rebuild=1 slot=" + slotS + " trig5317=" + hasTrig5317(pl));
    return n2 > 0 ? 1 : 0;
  }
  function spNow(m) {
    var a = m && m.actor; if (!a) return null;
    var sp = -1, mx = -1, mp11 = -1, max11 = -1, mp1 = -1, max1 = -1, mp9 = -1, max9 = -1, mp10 = -1, max10 = -1;
    try { sp = fp(a.Attr.GetMP(3)); } catch (e1) { sp = -1; }
    try { mx = fp(a.Attr.GetMPMax(3)); } catch (e2) { mx = -1; }
    try { mp11 = fp(a.Attr.GetMP(11)); } catch (e3) { mp11 = -1; }
    try { max11 = fp(a.Attr.GetMPMax(11)); } catch (e4) { max11 = -1; }
    try { mp1 = fp(a.Attr.GetMP(1)); } catch (e1a) { mp1 = -1; }
    try { max1 = fp(a.Attr.GetMPMax(1)); } catch (e1b) { max1 = -1; }
    try { mp9 = fp(a.Attr.GetMP(9)); } catch (e5) { mp9 = -1; }
    try { max9 = fp(a.Attr.GetMPMax(9)); } catch (e6) { max9 = -1; }
    try { mp10 = fp(a.Attr.GetMP(10)); } catch (e7) { mp10 = -1; }
    try { max10 = fp(a.Attr.GetMPMax(10)); } catch (e8) { max10 = -1; }
    return { sp: sp, max: mx, mp11: mp11, max11: max11, mp1: mp1, max1: max1, mp9: mp9, max9: max9, mp10: mp10, max10: max10 };
  }
  function spRecord(m) {
    try {
      var v = spNow(m); if (!v) return 0;
      S.spRec = S.spRec || {};
      S.spRec[m.idx] = { sp: v.sp, max: v.max, mp11: v.mp11, max11: v.max11, mp1: v.mp1, max1: v.max1, mp9: v.mp9, max9: v.max9, mp10: v.mp10, max10: v.max10, atMs: nowMs() };
      log("sp record slot=" + m.idx + " id=" + m.id + " s3=" + Math.round(v.sp) + "/" + Math.round(v.max) +
          (v.mp11 >= 0 ? (" s11=" + Math.round(v.mp11) + "/" + Math.round(v.max11)) : "") +
          (v.mp1 >= 0 ? (" s1=" + Math.round(v.mp1) + "/" + Math.round(v.max1)) : "") +
          (v.mp9 >= 0 ? (" s9=" + Math.round(v.mp9) + "/" + Math.round(v.max9)) : "") +
          (v.mp10 >= 0 ? (" s10=" + Math.round(v.mp10) + "/" + Math.round(v.max10)) : ""));
      return 1;
    } catch (e) { log("sp record EXC " + e); return 0; }
  }
  function spApplySlot(a, slotId, recVal, recMax, atMs) {
    if (!(recVal >= 0)) return 0;
    try {
      var cur = fp(a.Attr.GetMP(slotId)), max = fp(a.Attr.GetMPMax(slotId)) || recMax;
      if (!(max > 0)) return 0;
      var rate = 0;
      if (slotId !== 11 && slotId !== 1) {
        try { rate = fp(a.Attr.GetMpRecover(slotId)); } catch (eR) { rate = 0; }
        if (!(rate > 0)) rate = 0;
      }
      var dt = Math.max(0, (nowMs() - atMs) / 1000);
      var want = Math.min(recVal + dt * rate, max > 0 ? max : recMax);
      if (Math.abs(cur - want) <= 2) return 0;
      if ((slotId === 11 || slotId === 1 || slotId === 9 || slotId === 10) && a.Attr.SetMP) {
        try { a.Attr.SetMP(f2(want), slotId); return 1; } catch (eS11) { }
      }
      try { a.Attr.ChangeMPBy(f2(want - cur), slotId); return 1; }
      catch (e1) { try { a.Attr.SetMP(f2(want), slotId); return 1; } catch (e2) { return -1; } }
    } catch (e3) { return -1; }
  }
  function spApply(m) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var rec = S.spRec && S.spRec[m.idx]; if (!rec) return 0;
      var cur = fp(a.Attr.GetMP(3)), max = fp(a.Attr.GetMPMax(3)) || rec.max;
      var rate = 0; try { rate = fp(a.Attr.GetMpRecover(3)); } catch (eR) { rate = 0; }
      if (!(rate > 0)) rate = 0;                    /* native slot 3 never regenerates */
      var dt = Math.max(0, (nowMs() - rec.atMs) / 1000);
      var want = Math.min(rec.sp + dt * rate, max > 0 ? max : rec.max);
      var w11 = 0, w1 = 0, w9 = 0, w10 = 0;
      if (rec.mp11 >= 0) w11 = spApplySlot(a, 11, rec.mp11, rec.max11, rec.atMs);
      if (rec.mp1 >= 0) w1 = spApplySlot(a, 1, rec.mp1, rec.max1, rec.atMs);
      if (rec.mp9 >= 0) w9 = spApplySlot(a, 9, rec.mp9, rec.max9, rec.atMs);
      if (rec.mp10 >= 0) w10 = spApplySlot(a, 10, rec.mp10, rec.max10, rec.atMs);
      var extra = (w11 > 0 ? " s11=1" : "") + (w1 > 0 ? " s1=1" : "") + (w9 > 0 ? " s9=1" : "") + (w10 > 0 ? " s10=1" : "");
      if (Math.abs(cur - want) <= 2) {
        log("sp apply slot=" + m.idx + " want=" + Math.round(want) + " cur=" + Math.round(cur) + " wrote=0 by=keep" + extra);
        return (w11 > 0 || w1 > 0 || w9 > 0 || w10 > 0) ? 1 : 0;
      }
      var via = "change";
      try { a.Attr.ChangeMPBy(f2(want - cur), 3); }
      catch (e1) { via = "set"; try { a.Attr.SetMP(f2(want), 3); } catch (e2) { via = "fail"; } }
      log("sp apply slot=" + m.idx + " want=" + Math.round(want) + " cur=" + Math.round(cur) + " wrote=" + (via !== "fail" ? 1 : 0) + " by=" + via + extra);
      return via !== "fail" ? 1 : 0;
    } catch (e3) { log("sp apply EXC " + e3); return 0; }
  }
  function spAfter(m) {
    var a = m && m.actor, v = spNow(m);
    log("sp after slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " chain3=" + ultraChainCount(a) + " trig5317=" + hasTrig5317(a) + " s3=" + (v ? Math.round(v.sp) + "/" + Math.round(v.max) : "?"));
  }

  /* 0.3.37: the watchdog was right but late -- a switch could show the stale value for up to
   * one second.  Run the very same arithmetic for the target member at the moment of the
   * switch (and right after the room's camera step), so "the value you see is the value we
   * computed", not "the value from before the last rebuild". */
  /* 0.3.42: restored after the SP rewrite accidentally swallowed it.  MaxMpAdd2 (EAttrType 19)
   * only feeds m_MaxMp[0..] , so it has to be written on the fes actor, then the actor has to be
   * refreshed, and only then can MP(2) even accept a value (SetMP clamps to GetMPMax). */
  function potField(row, names) {
    for (var i = 0; i < names.length; i++) {
      var v = row ? row[names[i]] : null;
      if (v !== null && v !== undefined) return { v: v, n: names[i] };
    }
    return { v: "none", n: "none" };
  }
  function mpSnapSeed(m, why) {
    if (!m || !m.actor) return 0;
    /* 0.4.16: deactivate(m, "roster"/"room") fires *before* the roster fill runs, so seeding there stores
     * the pre-fill 100/max=100 pair and the first switch-in computes 100 + dt*15.  Those two
     * transitions are not the player walking away from a member, so they must not seed at all. */
    var w0 = String(why || "");
    if (w0.indexOf("leave:") === 0) w0 = w0.slice(6);
    if (w0 === "roster" || w0 === "room") {
      log("mp snap skip slot=" + m.idx + " id=" + m.id + " why=" + why + " reason=not-a-switch");
      return 0;
    }
    var v = null; try { v = mpOf(m.actor); } catch (eSv) { return 0; }
    S.mpSnap = S.mpSnap || {};
    S.mpSnap[mpKeyOf(m)] = { mp: v.mp, max: v.max || 1000, at: nowMs() };
    log("mp snap seed slot=" + m.idx + " id=" + m.id + " mp=" + v.mp.toFixed(2) + " max=" + (v.max || 1000).toFixed(2) + " why=" + why);
    return 1;
  }
  function mpRestoreFromSnap(m, why, force) {
    if (!m || !m.actor) return 0;
    S.mpSnap = S.mpSnap || {};
    var k = mpKeyOf(m), s = S.mpSnap[k];
    if (!s) {
      S.mpSkipAt = S.mpSkipAt || {};
      if (!S.mpSkipAt[m.idx] || (S.frames | 0) - S.mpSkipAt[m.idx] > 600) {
        S.mpSkipAt[m.idx] = S.frames | 0;
        log("mp restore skip slot=" + m.idx + " id=" + m.id + " reason=no-snap why=" + why);
      }
      return 0;
    }
    if (m.idx === S.active && !force) {
      S.mpSkipAt = S.mpSkipAt || {};
      if (!S.mpSkipAt[m.idx] || (S.frames | 0) - S.mpSkipAt[m.idx] > 600) {
        S.mpSkipAt[m.idx] = S.frames | 0;
        log("mp restore skip slot=" + m.idx + " id=" + m.id + " reason=is-active why=" + why);
      }
      return 0;
    }
    var cur0 = null; try { cur0 = mpOf(m.actor); } catch (eR0) { return 0; }
    var dt = Math.max(0, (nowMs() - (s.at || nowMs())) / 1000);
    var rate = 15;
    try { var rr = fp(m.actor.Attr.GetMpRecover(MP_SLOT)); if (rr > 0) rate = rr; } catch (eR1) { }
    var capLive = 0; try { capLive = fp(m.actor.Attr.GetMPMax(MP_SLOT)); } catch (eC) { capLive = 0; }
    if (capLive <= 100) {   /* 0.3.45: writing into a 100-point pool is how the restore got clamped away */
      try { ensureMaxMpAdd2(m, "restore:" + why); } catch (eMx) { log("mp restore max EXC " + eMx); }
      try { capLive = fp(m.actor.Attr.GetMPMax(MP_SLOT)); } catch (eC2) { capLive = 0; }
    }
    var cap = capLive > 0 ? capLive : (s.max || 1000);
    var want = Math.min(s.mp + dt * rate, cap);
    if (Math.abs(cur0.mp - want) <= 2) { S.mpSnap[k] = { mp: cur0.mp, max: cap, at: nowMs() }; return 0; }
    var ok = writeMp(m, want, "restore:" + why);
    log("mp restore " + (force ? "force " : "") + "slot=" + m.idx + " id=" + m.id + " from=" + cur0.mp.toFixed(2) + " want=" + want.toFixed(2) + " ret=" + (ok ? 1 : 0) + " why=" + why);
    if (ok) S.mpSnap[k] = { mp: want, max: cap, at: nowMs() };
    return ok ? 1 : 0;
  }

  /* 0.5.2 (captain): Attr.InitAttr rebuilds HP to max on every PlayerRefreshAttrFromFesActor.
   * Wrap exactly that one call: HP going UP is our own refresh (put it back); HP going DOWN is
   * real damage (keep it).  S.refreshGuard lets stSample ignore the rollback window. */
  function refreshGuarded(m, a, fa, tag) {
    if (!a || !fa) return 0;
    var hp0 = 0; try { hp0 = fp(a.Attr.HP); } catch (eG0) { hp0 = 0; }
    /* Strip dead-protect buff before refreshing attrs so the temporary Max->hp0 bounce
     * never triggers BuffLogic_ScriptCallHpChange("behit11361", Down=1) on 1-HP actors. */
    try { removeDeadProtectBuff(a, true); } catch (eDp0) { }
    S.refreshGuard = (S.refreshGuard | 0) + 1;
    try {
      var bjsG = BUJS(); if (bjsG && bjsG.PlayerRefreshAttrFromFesActor) bjsG.PlayerRefreshAttrFromFesActor(a, fa);
    } finally {
      S.refreshGuard = Math.max(0, (S.refreshGuard | 0) - 1);
      var hp1 = 0; try { hp1 = fp(a.Attr.HP); } catch (eG1) { hp1 = hp0; }
      if (hp0 > 0 && hp1 > hp0 + 0.5) {
        try { a.Attr.SetHP(f2(hp0)); } catch (eG2) { log("refresh hp-kept EXC " + eG2); }
        log("refresh hp-kept slot=" + (m && m.idx) + " tag=" + tag + " hp=" + Math.round(hp1) + "->" + Math.round(hp0));
      }
      try { removeDeadProtectBuff(a, false); } catch (eDp1) { }
      try {
        if (S.sharedRes && m && m.actor === a && !S.__applyingSharedRes) {
          applySharedResToMember(m, "refresh:" + (tag || "-"));
        }
      } catch (eSrR) { }
    }
    return 1;
  }
  function ensureMaxMpAdd2(m, why) {
    if (isTryoutSquad() || isChallengeSquad()) return 0;
    if (!squadGate("stat", "ensureMaxMpAdd2")) return 0;
    try { refreshBump("ensureMaxMpAdd2"); } catch (eRB1) { }
    var a = m && m.actor, fa = memberFa(m);
    if (!a || !fa) return 0;
    var _h0 = -1, _m0 = -1; try { _h0 = Math.round(fp(a.Attr.HP)); _m0 = Math.round(fp(a.Attr.GetMP(MP_SLOT))); } catch (eS1) { }
    log("mp ensure slot=" + m.idx + " why=" + why + " hp=" + _h0 + " mp=" + _m0);
    try {
      var t = attrTypeOf("MaxMpAdd2");
      var FAo = null; try { FAo = FAUtil(); } catch (eFA) { FAo = null; }
      if (!FAo) { log("mp max skip slot=" + m.idx + " reason=no-fautil why=" + why); return 0; }
      if (!t) { log("mp max skip slot=" + m.idx + " reason=no-attr-type why=" + why); return 0; }
      if (!S.mpTypeLogged) { S.mpTypeLogged = 1; log("mp max type name=MaxMpAdd2 idx=" + t + " maxMp=" + attrTypeOf("MaxMp")); }
      var old = 0; try { old = num(FAo.GetFesActorAttrByType(fa, t)); } catch (e0) { old = 0; }
      var wantAdd2 = (old >= 900) ? old : 900;
      if (!(old >= 900)) { try { if (FAo.SetFesActorAttrByType) FAo.SetFesActorAttrByType(fa, t, wantAdd2); } catch (e1) { log("mp max set EXC " + e1); } }
      /* 0.5.3 (captain + engineer-a ISIL): InitAttr always SetHP(BaseAttr[5]) so any full refresh lifts
       * HP.  Prefer the cached path: write FinalAttr[MaxMpAdd2] and let UpdateCachedAttr() recompute only
       * the maxima (it never touches HP).  Fall back to the guarded refresh when that is not available. */
      var _route = "refresh-guarded";
      try {
        var _fin = a.Attr.FinalAttr;
        if (_fin && typeof _fin.set_Item === "function" && typeof a.Attr.UpdateCachedAttr === "function") {
          try { _fin.set_Item(t, wantAdd2); } catch (eFS) { try { _fin.set_Item(t - 1, wantAdd2); } catch (eFS2) { } }
          a.Attr.UpdateCachedAttr();
          _route = "update-cached";
          if (!S.maxmpRouteLogged) { S.maxmpRouteLogged = 1; log("maxmp route=update-cached ok=1 idx=" + t); }
        } else if (!S.maxmpRouteLogged) { S.maxmpRouteLogged = 1; log("maxmp route=update-cached ok=0 reason=no-finalattr-or-api"); }
      } catch (eRT) { log("maxmp route=update-cached EXC " + eRT); }
      var mx = 0; try { mx = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e3a) { mx = 0; }
      if (_route !== "update-cached" || mx <= 100) {
        _route = "refresh-guarded";
        try { refreshGuarded(m, a, fa, "maxmp"); } catch (e2) { log("mp max refresh EXC " + e2); }
        try { mx = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e3) { mx = 0; }
        if (S.maxmpRouteLogged !== 2) { S.maxmpRouteLogged = 2; log("maxmp route=refresh-guarded idx=" + t + " mx=" + Math.round(mx)); }
      }
      S.mpMaxSig = S.mpMaxSig || {};
      var sig = old + "->" + wantAdd2 + ":" + Math.round(mx);
      if (S.mpMaxSig[m.idx] !== sig) {
        S.mpMaxSig[m.idx] = sig;
        log("mp max slot=" + m.idx + " id=" + m.id + " add2=" + old + "->" + wantAdd2 + " max=" + Math.round(mx) + " why=" + why);
      }
      var _h1 = -1, _m1 = -1; try { _h1 = Math.round(fp(a.Attr.HP)); _m1 = Math.round(fp(a.Attr.GetMP(MP_SLOT))); } catch (eS2) { }
      log("mp ensure done slot=" + m.idx + " why=" + why + " route=" + _route + " hp=" + _h1 + " mp=" + _m1);
      return mx > 100 ? 1 : 0;
    } catch (e4) { log("mp max EXC " + e4); return 0; }
  }
  /* 0.3.42: every MP step gets its own try -- one throw must not skip the restore. */
  function ensureMaxMpAdd2All(why) {
    if (!squadGate("stat", "ensureMaxMpAdd2All")) return 0;
    var n = 0;
    for (var i = 0; i < (S.members || []).length; i++) {
      var m = S.members[i]; if (!m || !m.actor) continue;
      try { ensureMaxMpAdd2(m, why); }
      catch (eMax) { log("mp max EXC slot=" + m.idx + " id=" + m.id + " why=" + why + " | " + eMax); }
      S.mpSnap = S.mpSnap || {};
      try { if (!S.mpSnap[mpKeyOf(m)]) mpSnapSeed(m, why); }
      catch (eSeed) { log("mp snap seed EXC slot=" + m.idx + " | " + eSeed); }
      /* 0.4.7: raising the cap never restores - the transition itself fills. */
    }
    return n;
  }
  function mpGuardOne(m, why) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var v = mpOf(a);
      var s = (S.mpSnap || {})[m.idx];
      var want = s ? Math.min(s.mp + Math.max(0, (nowMs() - s.at) / 1000) * 15, s.max || v.max) : v.mp;
      if (Math.abs(v.mp - want) <= 2) { S.mpSnap = S.mpSnap || {}; if (!s) S.mpSnap[mpKeyOf(m)] = { mp: v.mp, max: v.max, at: nowMs() }; return 0; }
      var okg = writeMp(m, want, "one:" + why);
      if (okg) { S.mpSnap = S.mpSnap || {}; S.mpSnap[mpKeyOf(m)] = { mp: want, max: s ? (s.max || v.max) : v.max, at: nowMs() }; }
      return okg;
    } catch (e3) { log("mp guard one EXC " + e3); return 0; }
  }
  /* 0.3.37: three-source icon comparison, so "why is the SP icon wrong" stops being a guess. */
  function ultraRowFor(heroId) {
    /* 0.3.42 (engineer-a): SkillActivate is a protobuf message class -- no .All.  The SP row is
     * the fixed-point config of 5317; per-hero rows are not reachable from JS. */
    try {
      var X = xlsx(), fp0 = X && X.SkillActivateFixedPoint;
      var row = fp0 && fp0.Get ? fp0.Get(5317) : null;
      if (row) return { row: row, src: "fixedPoint5317" };
    } catch (e) { }
    return null;
  }
  function ultraIconOf(a) {
    var r = ultraChainOf(a), out = { id: -1, iconN: -1, icon0: "none", src: "none" };
    var it = r.item; if (!it) return out;
    try { out.id = num(it.SkillId != null ? it.SkillId : it.skillId); out.src = "item.SkillId"; } catch (e0) { }
    try {
      var sk = it.SkillActivate, d = sk && sk.data ? sk.data : null;
      if (d) {
        var ic = d.Icon;
        out.iconN = ic ? num(ic.Count) : -1;
        if (ic && num(ic.Count) > 0) out.icon0 = String(ic.get_Item(0));
      }
    } catch (e1) { out.icon0 = "EXC:" + e1; }
    return out;
  }
  function ensureUltraByChain(a, m, why) {
    var sm = a && a.SkillMgr; if (!sm) { log("sp chain skip reason=no-skillmgr slot=" + (m && m.idx)); return 0; }
    var chain = null; try { chain = sm.get_Item(3); } catch (e) { log("sp chain get_Item EXC " + e); }
    var n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1;
    if (n <= 0) {
      try { sm.InitOneCommonSkillChain(3); } catch (e2) { log("sp chain init EXC " + e2); }
      try { chain = sm.get_Item(3); } catch (e3) { }
      n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1;
      log("sp chain after init n=" + n + " via=common why=" + why);
      if (n <= 0) {
        var ur = ultraRowFor(num(m && m.id));
        try {
          if (sm.InitTeacherSkillChain && ur && ur.row) { sm.InitTeacherSkillChain(num(a.BaseID), num(ur.row.Id != null ? ur.row.Id : 5317), 3, 1, 1); }
          else log("sp chain via=teacher skip reason=" + (ur && ur.row ? "no-api" : "no-row"));
        } catch (e4) { log("sp chain via=teacher EXC " + e4); }
        try { chain = sm.get_Item(3); } catch (e5) { }
        n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1;
        log("sp chain via=teacher n=" + n + " row=" + (ur && ur.row ? num(ur.row.Id) : "none") + " src=" + (ur ? ur.src : "none"));
      }
    } else { log("sp chain ok n=" + n + " why=" + why); }
    if (n > 0) {
      try { BJ.Instance.UIMain.RefreshSkillBtn(); log("sp btn refresh ok n=" + n); }
      catch (e6) { log("sp btn refresh EXC " + e6); }
    } else { log("sp chain FAIL slot=" + (m && m.idx) + " why=" + why + " chain3 left empty"); }
    return n;
  }
  function spChain3(a) { return ultraChainCount(a); }
  function spEnsureSelfStatus(m, why) { return ensureUltraByChain(m && m.actor, m, why); }
  function ensureUltraIcon(pl, heroId, m) {
    try {
      var has = ultraChainCount(pl) > 0;
      if (!has) {
        var faI = m ? memberFa(m) : null;
        var spIdI = spPotIdOf(heroId);
        if (faI && spIdI > 0 && potHas(faI, spIdI)) {
          try { pl.SkillMgr.InitOneCommonSkillChain(3); } catch (e0) { }
          has = ultraChainCount(pl) > 0;
        }
      }
      log("sp icon slot=3 hero=" + heroId + " chain3=" + (has ? 1 : 0) + " src=" + (has ? "chain" : "none"));
      return has ? 1 : 0;
    } catch (e1) { log("sp icon EXC " + e1); return 0; }
  }
  /* 0.3.42 (captain, interop names): the SP cell is a BattleUIPotentialIcon inside
   * R.PotentialIconsList -- InitSpSkill(PlayerSkill, uint) + RefreshSp() live on THAT object.
   * BattleUIPlayerStatusV2 has none of them (that was the wrong target all along). */
  /* 0.3.44 (captain, isil dump of GamePlay.BattleUIPotentialIcon / ...OrderList):
   * The official entry point is the LIST, not the single cell:
   *   BattleUIPotentialIconOrderList.SetPlayer(PlayerObj) / SetPlayerAndRefresh(PlayerObj) / Refresh(bool)
   *   BattleUIPotentialIcon fields: BuffId (0xB8), IsUltraSkill (0xBC), Text, TextCount, TextMp panel
   * There is NO PotentialId member; InitSpSkill/RefreshSp/GetSpPotentialId are protected helpers.
   * So we only call the two official setters and then read BuffId/IsUltraSkill back (read-only). */
  /* 0.3.46 read-only: the icon list is rendered from ActorBuffUIShowStatus, so a potential
   * that never became a buff simply will not appear (or shows up as "expired" + grey). */
  /* 0.3.48: puerts does not expose the k__BackingField members under their short names (every
   * probe came back "-"), so try the plausible spellings and report which one answered. */
  function cellImg(c) {
    var cands = [["BG", function () { return c.BG; }], ["BG_k__BackingField", function () { return c.BG_k__BackingField; }],
                 ["get_BG", function () { return c.get_BG(); }], ["Img", function () { return c.Img; }],
                 ["Image", function () { return c.Image; }], ["Background", function () { return c.Background; }]];
    for (var i = 0; i < cands.length; i++) {
      try { var v = cands[i][1](); if (v && v.sprite && v.sprite.name) return String(v.sprite.name); } catch (e) { }
    }
    return "none";
  }
  /* 0.3.49: the data is right (buff=5421 ultra=true bg=Potential_5421) but the engine leaves the
   * cell looking disabled: Gray on, Text="失效", MpTextPanel off. Overwrite those three every
   * 15 frames so a C# refresh cannot put them back. Only ever called for ultra cells. */
  /* 0.4.0-a step 1: the cell pass reads trigger nodes (GetPotentialsForDisplay -> triggerToBuffSt),
   * never fa.potentials.  spPotIdOf finds this hero's SP row in the config table. */
  function spPotIdOf(heroId) {
    try {
      var X = xlsx(), t = X && X.BaseActorPotentialConf, all = t && (t.All || t.all);
      if (!all) return -1;
      for (var i = 0; i < all.length; i++) {
        var r = all[i]; if (!r) continue;
        var aId = num(r.ActorId != null ? r.ActorId : r.actorId);
        var u = 0; try { u = (r.IsUltraSkill != null ? r.IsUltraSkill : r.isUltraSkill) ? 1 : 0; } catch (eU) { u = 0; }
        if (u && aId === num(heroId)) return num(r.Id != null ? r.Id : r.id);
      }
    } catch (e0) { }
    return -1;
  }
  /* 0.4.0-a step 1.1: make sure a Potential trigger node for the SP id exists on the player.
   * "nodes" = how many trigger nodes the manager can see; "has" = the SP id was among them. */
  /* 0.4.5: the native builder always acts on Battle.PlayerSelf, so the only thing we can do
   * for a member is to call it right after that member becomes PlayerSelf - with HIS OWN fa.
   * Reading trigger nodes from JS was never trustworthy (pots=NaN, trigs=-1). */
  function spEnsureTrigger(m, why) {
    try {
      var a = m && m.actor;
      if (!a) { log("sp native trig skip slot=" + (m && m.idx) + " reason=no-actor"); return 0; }
      if (m.idx !== S.active || !samePlayer(selfPlayer().p, a)) return 0;
      var fa = null;
      try { fa = m.fesActor; } catch (e0) { fa = null; }
      if (!fa) { try { fa = memberFa(m); } catch (eF) { fa = null; } }
      if (!fa) { log("sp native trig skip slot=" + m.idx + " reason=no-fa"); return 0; }
      var bj = BJ.Instance;
      if (!bj || !bj.AddSelfPlayerTriggersFromFesActor) { log("sp native trig skip slot=" + m.idx + " reason=no-api"); return 0; }
      if (m.idx === 0 && why === "roster" && !gateVals().azure) {
        return 0;
      }
      try {
        buildTriggers(m, why, why);
      } catch (eN) { log("sp native trig EXC slot=" + m.idx + " | " + (eN && eN.message ? eN.message : eN)); return 0; }
      /* native tail: without these the trigger exists but the SP skill/button never shows up */
      var tail = "none";
      try { if (a.SkillMgr && a.SkillMgr.InitSkills) { a.SkillMgr.InitSkills(); tail = "InitSkills"; } } catch (eSK) { }
      try { if (bj.RefreshTeacherSkills) bj.RefreshTeacherSkills(!isEnterStageInFlight() && !isPlayerSkillCmdBlocked()); } catch (eRT) { }
      try { if (bj.RefreshSummonSkills) bj.RefreshSummonSkills(!isEnterStageInFlight() && !isPlayerSkillCmdBlocked()); } catch (eRS) { }
      log("sp native tail slot=" + m.idx + " skill=" + tail + " why=" + why);
      return 1;
    } catch (eG) { log("sp native trig EXC slot=" + (m && m.idx) + " | " + (eG && eG.message ? eG.message : eG)); return 0; }
  }
  function spTrigDiag(m, why) {
    try {
      var a = m && m.actor; if (!a) { log("sp trig diag skip slot=" + (m && m.idx) + " reason=no-actor"); return; }
      var fa = null; try { fa = memberFa(m); } catch (eF) { fa = null; }
      var pots = fa ? potIds(fa).length : -1;
      var spId = spPotIdOf(m.id), nodes = trigNodeList(a);
      var ids = nodes ? trigBlessIds(a) : [];
      var has = nodes ? (ids.indexOf(spId) >= 0 ? 1 : 0) : "ERR";
      var trigs = nodes ? ids.length : "ERR";
      log("sp trig diag slot=" + m.idx + " fa=" + (fa ? num(fa.id) : "none") + " pots=" + pots
        + " has" + spId + "=" + has + " trigs=" + trigs + " ids=[" + ids.join(",") + "] why=" + why);
    } catch (eD) { log("sp trig diag EXC slot=" + (m && m.idx) + " | " + (eD && eD.message ? eD.message : eD)); }
  }
  /* 0.4.0-a step 1.4: ShowPlayer on the status widget (HP/MP panel) before the skill button. */
  function spSelfStatus(m) {
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain; if (!uim) { log("sp self skip slot=" + (m && m.idx) + " reason=no-uimain"); return 0; }
      var st = null; try { st = uim.R ? uim.R.SelfStatus : null; } catch (eR) { st = null; }
      if (!st || !st.ShowPlayer) { log("sp self skip slot=" + (m && m.idx) + " reason=no-selfstatus"); return 0; }
      st.ShowPlayer(m.actor);
      return 1;
    } catch (eS) { log("sp self EXC " + (eS && eS.message ? eS.message : eS)); return 0; }
  }
  /* 0.4.0-a step 1.5: the skill button caches its icon; refresh after the trigger rebuild. */
  function isPlayerSkillCmdBlocked() {
    try {
      var bj = BJ.Instance;
      var ps = bj && bj.Battle ? bj.Battle.PlayerSelf : null;
      var inp = ps && ps.Input;
      var skillCmd = (CS && CS.GamePlay && CS.GamePlay.InputCmd && CS.GamePlay.InputCmd.Skill !== undefined)
        ? CS.GamePlay.InputCmd.Skill : 3;
      return !!(inp && typeof inp.IsInputCmdBlock === "function" && inp.IsInputCmdBlock(skillCmd));
    } catch (eSb) { return false; }
  }
  function spRefreshSkillBtn() {
    try {
      /* BattleUI.RefreshSkillBtn() hides R.SklillBtnsGesture (Inherit Skills + Burst icons) whenever
       * InputCmd.Skill is blocked (e.g. during BattleProcess_EnterStage), and EnterStage never
       * calls RefreshSkillBtn() again after unblocking. Defer instead of hiding them. */
      if (isEnterStageInFlight() || isPlayerSkillCmdBlocked()) {
        S.pendingPostEnterUiRefresh = 1;
        log("sp btn refresh deferred reason=enter-stage-or-skill-blocked");
        return 0;
      }
      var uim = BJ.Instance && BJ.Instance.UIMain;
      if (uim && uim.RefreshSkillBtn) { uim.RefreshSkillBtn(true); log("sp btn refresh ok"); return 1; }
      log("sp btn refresh skip reason=no-uimain");
      return 0;
    } catch (eB) { log("sp btn refresh EXC " + (eB && eB.message ? eB.message : eB)); return 0; }
  }
  function spDiag(m, why) {
    try {
      var a = m && m.actor;
      if (!a) { log("sp diag skip slot=" + (m && m.idx) + " reason=no-actor why=" + why); return; }
      var bm = null; try { bm = a.BuffMgr; } catch (eB0) { bm = null; }
      if (!bm) { log("sp diag skip slot=" + (m && m.idx) + " reason=no-buffmgr why=" + why); return; }
      var list = null, src = "none";
      try {
        if (bm.m_BuffList) { list = bm.m_BuffList; src = "m_BuffList"; }
        else if (bm.BuffList) { list = bm.BuffList; src = "BuffList"; }
      } catch (eB1) { src = "EXC"; }
      if (!list) { log("sp diag slot=" + (m && m.idx) + " id=" + m.id + " buffs=? src=" + src + " has5317=? why=" + why); return; }
      var n = 0; try { n = num(list.Count != null ? list.Count : list.length); } catch (eC) { n = -1; }
      var ids = [], has5317 = 0;
      for (var i = 0; i < n && i < 20; i++) {
        var it = null;
        try { it = list.get_Item ? list.get_Item(i) : list[i]; } catch (eG) { it = null; }
        if (!it) { ids.push("?"); continue; }
        var bid = -1;
        try { bid = num(it.BuffId != null ? it.BuffId : (it.m_BuffId != null ? it.m_BuffId : it.Id)); } catch (eI) { bid = -1; }
        ids.push(bid);
        if (bid === 5317) has5317 = 1;
      }
      var ub = [];
      try {
        var uim = BJ.Instance && BJ.Instance.UIMain;
        var lst = uim && uim.R ? uim.R.PotentialIconsList : null;
        var kids = lst ? lst.Children : null, kk = kids ? num(kids.Count) : 0;
        for (var j = 0; j < kk; j++) {
          var c = null; try { c = kids.get_Item(j); } catch (eK) { c = null; } if (!c) continue;
          var u = 0; try { u = c.IsUltraSkill ? 1 : 0; } catch (eU2) { u = 0; }
          if (!u) continue;
          var cb = -1; try { cb = num(c.BuffId); } catch (eC2) { cb = -1; }
          if (cb >= 0) ub.push(cb);
        }
      } catch (eUb) { }
      log("sp diag slot=" + (m && m.idx) + " id=" + m.id + " buffs=" + n + " src=" + src
        + " ids=[" + ids.join(",") + "] has5317=" + has5317
        + " ultraBuffs=[" + ub.join(",") + "] why=" + why);
    } catch (eD) { log("sp diag EXC " + (eD && eD.message ? eD.message : eD)); }
  }
  /* 0.4.5: read-only, cannot throw - the old diag read pots/trigs from objects that are not
   * JS arrays (pots=NaN, trigs=-1) and told us nothing. */
  function spDiag2(m, why) {
    try {
      var a = m && m.actor; if (!a) { log("sp diag2 skip reason=no-actor why=" + why); return; }
      var bj = BJ.Instance;
      var ps = null; try { ps = (bj && (bj.GetSelfPlayer ? bj.GetSelfPlayer() : bj.PlayerSelf)) || null; } catch (eS) { ps = null; }
      var selfId = -1; try { selfId = ps ? num(ps.BaseID) : -1; } catch (eI) { selfId = -1; }
      var fa = null; try { fa = m.fesActor; } catch (eF) { fa = null; } if (!fa) { try { fa = memberFa(m); } catch (eF2) { fa = null; } }
      var potSelf = -1;
      try { potSelf = fa && fa.potentials ? num(fa.potentials.length != null ? fa.potentials.length : fa.potentials.Count) : -1; } catch (eP) { potSelf = -1; }
      var trigs = "n/a";
      try {
        var tm = ps && ps.TriggerMgr;
        if (tm && tm.FindTriggersBySource) {
          var r = tm.FindTriggersBySource(2, true);
          var c = -1; try { c = num(r && (r.Count != null ? r.Count : r.length)); } catch (eC) { c = -1; }
          trigs = c >= 0 ? c : "n/a";
        }
      } catch (eT) { trigs = "n/a"; }
      log("sp diag2 slot=" + m.idx + " self=" + selfId + " potSelf=" + potSelf + " trigs=" + trigs + " why=" + why);
    } catch (eD) { log("sp diag2 EXC " + (eD && eD.message ? eD.message : eD)); }
  }
  /* 0.4.9: GetSelfPlayer() has been seen returning null while Battle.PlayerSelf was still valid
   * (and vice versa).  Every reader goes through this resolver so the "no-self" case tells us which
   * shapes were tried instead of silently painting nothing. */
  /* 0.4.10: S.battle.PlayerSelf is the field our MP code has always used without ever coming
   * back empty (BattleBase.PlayerSelf, field 0x58) - so try that one first and keep the others as
   * fallbacks.  src= names whichever shape answered, so a real failure is diagnosable. */
  function selfPlayer() {
    var bjS = null; try { bjS = BJ.Instance; } catch (eSP0) { bjS = null; }
    try { if (S.battle && S.battle.PlayerSelf) return { p: S.battle.PlayerSelf, src: "S.battle.PlayerSelf" }; } catch (eSP1) { }
    try { if (bjS && bjS.PlayerSelf) return { p: bjS.PlayerSelf, src: "bj.PlayerSelf" }; } catch (eSP2) { }
    try {
      var b2 = bjS && (bjS.GetBattle ? bjS.GetBattle() : null);
      if (b2 && b2.PlayerSelf) return { p: b2.PlayerSelf, src: "GetBattle().PlayerSelf" };
    } catch (eSP3) { }
    try { if (bjS && bjS.GetSelfPlayer) { var p1 = bjS.GetSelfPlayer(); if (p1) return { p: p1, src: "GetSelfPlayer" }; } } catch (eSP4) { }
    return { p: null, src: "none(S.battle|bj|GetBattle|GetSelfPlayer)" };
  }
  function spPaint(m, why) {
    var uim = BJ.Instance && BJ.Instance.UIMain; if (!uim) { log("sp paint skip reason=no-uim"); return 0; }
    var a = m && m.actor; if (!a) { log("sp paint skip reason=no-actor slot=" + (m && m.idx)); return 0; }
    var chain = null, n = -1;
    try { chain = a.SkillMgr.get_Item(3); } catch (e1) { log("sp paint chain EXC " + e1); }
    n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1;
    var fa = memberFa(m);
    var spIdP = spPotIdOf(m.id);
    if (n <= 0 && fa && spIdP > 0 && potHas(fa, spIdP)) {
      try { a.SkillMgr.InitOneCommonSkillChain(3); } catch (e2) { log("sp paint init EXC " + e2); }
      try { chain = a.SkillMgr.get_Item(3); } catch (e3) { }
      n = chain && chain.SkillList ? num(chain.SkillList.Count) : -1;
      log("sp paint after init n=" + n + " why=" + why);
    }
    var lst = null; try { lst = uim.R && uim.R.PotentialIconsList; } catch (e4) { lst = null; }
    if (!lst) { log("sp paint skip reason=no-list slot=" + (m && m.idx)); if (!S.spPaintRetry || S.spPaintRetry.idx !== (m && m.idx)) S.spPaintRetry = { idx: m && m.idx, tries: 1 }; return n; }
    var ok = 0;
    /* 0.4.5: the icon list is bound to Battle.PlayerSelf by construction, so pass exactly that
     * object - passing a member used to label the list with one hero while showing another's ids. */
    var _sp = selfPlayer(), psP = _sp.p;
    if (!psP) { log("sp list skip reason=no-self slot=" + (m && m.idx) + " src=" + _sp.src + " why=" + why); return n; }
    if (!samePlayer(psP, a)) return n;
    // GetFesActor() reads the battle projection, not necessarily the model's member bag.
    var bj = BJ.Instance, shown = bj && bj.GetFesActor && bj.GetFesActor();
    if (fa && (!shown || potStateSig(shown) !== potStateSig(fa))) {
      setProjection(fa);
      shown = bj && bj.GetFesActor && bj.GetFesActor();
    }
    if (fa && shown && potStateSig(shown) === potStateSig(fa) && typeof uim.RefreshBlessStatusUI === "function") {
      uim.RefreshBlessStatusUI(true); // native Standalone rebuilds ListParams, not just Player
      ok = 1;
      log("pot hud rebuild slot=" + m.idx + " id=" + m.id + " pots=" + potIds(shown).length + " why=" + why);
    }
    S.spSelfId = -1; try { S.spSelfId = num(psP.BaseID); } catch (eSi) { S.spSelfId = -1; }
    if (!ok) {
      try { if (lst.SetPlayer) lst.SetPlayer(psP); } catch (e5) { log("sp list setplayer EXC " + (e5 && e5.message ? e5.message : e5)); }
      try { if (lst.SetPlayerAndRefresh) lst.SetPlayerAndRefresh(psP); } catch (e6) { log("sp list EXC " + (e6 && e6.message ? e6.message : e6)); }
    }
    var kids = null; try { kids = lst.Children; } catch (e7) { kids = null; }
    var k = kids ? num(kids.Count) : 0, ultra = 0, ids = [];
    for (var i = 0; i < k; i++) {
      var c = null; try { c = kids.get_Item(i); } catch (e8) { c = null; } if (!c) continue;
      try { if (c.gameObject && c.gameObject.activeSelf === false) continue; } catch (eActC) { }
      var b = -1, u = 0;
      try { b = num(c.BuffId); } catch (e9) { b = -1; }
      try { u = c.IsUltraSkill ? 1 : 0; } catch (eA) { u = 0; }
      if (u) ultra++;   /* 0.4.0-a: no forcing here -- spEnsureTrigger() fixes the source instead */
      ids.push(b + (u ? "!" : ""));
      if (i < 3 || u) {
        var bg = "-", gray = "-", prog = "-", txt = "-", txtMp = "-", panelMp = "-";
        if (u) {
          try { bg = cellImg(c); } catch (eI) { bg = "?"; }
          if (i === 0) { try { log("sp cell raw slot=" + (m && m.idx) + " type=" + (c.get_type ? String(c.get_type().get_FullName()) : "-") + " toStr=" + String(c)); } catch (eRaw) { log("sp cell raw EXC " + eRaw); } }
          try { gray = c.Gray && c.Gray.gameObject ? (c.Gray.gameObject.activeSelf ? "1" : "0") : "-"; } catch (eG) { gray = "?"; }
          try { prog = c.Prog && c.Prog.gameObject ? (c.Prog.gameObject.activeSelf ? "1" : "0") : "-"; } catch (eP) { prog = "?"; }
          try { txt = c.Text && c.Text.text != null ? String(c.Text.text) : "-"; } catch (eT) { txt = "?"; }
          try { txtMp = c.TextMp && c.TextMp.text != null ? String(c.TextMp.text) : "-"; } catch (eTM) { txtMp = "?"; }
          try { panelMp = c.MpTextPanel ? (c.MpTextPanel.activeSelf ? "1" : "0") : "-"; } catch (ePM) { panelMp = "?"; }
        }
        log("sp cell slot=" + (m && m.idx) + " i=" + i + " buff=" + b + " ultra=" + (u ? "true" : "false")
          + " bg=" + bg + " gray=" + gray + " prog=" + prog + " txt=" + txt + " txtMp=" + txtMp + " panelMp=" + panelMp + " why=" + why);
      }
    }
    log("sp list " + (ok ? "ok" : "skip") + " self=" + (S.spSelfId != null ? S.spSelfId : "?") + " kids=" + k + " ultra=" + ultra + " ids=[" + ids.join(",") + "] chainN=" + n + " why=" + why);
    try { spDiag(m, why); } catch (eSd) { log("sp diag EXC " + eSd); }
    try { spDiag2(m, why); } catch (eSd2) { log("sp diag2 EXC " + eSd2); }
    if (k === 0) {
      if (!S.spPaintRetry || S.spPaintRetry.idx !== (m && m.idx)) {
        S.spPaintRetry = { idx: m && m.idx, tries: 1 };
        log("sp paint retry slot=" + (m && m.idx) + " tries=1 why=" + why);
      }
    }
    else { S.spPaintRetry = null; }
    return n;
  }
  function skill3Probe(m, why) {
    var a = m && m.actor;
    if (!a) { log("sp probe miss=skillmgr slot=" + (m && m.idx) + " reason=no-actor why=" + why); return; }
    var r = ultraChainOf(a), ic = ultraIconOf(a);
    log("skill3 n=" + r.n + " id=" + ic.id + " iconN=" + ic.iconN + " icon0=" + ic.icon0 + " src=" + ic.src + " why=" + why);
  }
  function spIcon(m) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var r = ultraChainOf(a), ic = ultraIconOf(a);
      var potIc = -1, potSrc = "none";
      try {
        var X = xlsx(), t = X && X.SkillActivateFixedPoint;
        var row = t && t.Get ? t.Get(5317) : null;
        if (row) {
          var f = potField(row, ["IconId", "iconId", "Icon", "icon"]);
          potIc = f.v != null ? f.v : -1; potSrc = "fixedPoint." + f.n;
        }
      } catch (e1) { potSrc = "EXC"; }
      log("sp icon src chain n=" + r.n + " skillId=" + ic.id + " iconN=" + ic.iconN + " icon0=" + ic.icon0 + " pot=" + potIc + " (" + potSrc + ") slot=" + m.idx);
      return r.n;
    } catch (e2) { log("sp icon EXC " + e2); return 0; }
  }
  /* 0.3.48: read-only. Answers "why is there no red cell" with three bits: does the config name
   * an Ultra potential for this hero, does the hero pool contain it, and is it on the fa. */
  function spGrantDiag(m, why) {
    try {
      var X = xlsx(), t = X && X.BaseActorPotentialConf, all = t && (t.All || t.all), rows = [];
      if (all) { all.forEach(function (r) { if (r) rows.push(r); }); }
      var sp = 0, spId = -1;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i], aId = num(r.ActorId != null ? r.ActorId : r.actorId), u = 0;
        try { u = (r.IsUltraSkill != null ? r.IsUltraSkill : r.isUltraSkill) ? 1 : 0; } catch (eU) { u = 0; }
        if (u && aId === num(m.id)) { spId = num(r.Id != null ? r.Id : r.id); sp = 1; break; }
      }
      var inPool = -1, ownedBy = "?";
      if (spId > 0) {
        try {
          var hitP = 0;
          for (var k2 = 0; k2 < rows.length; k2++) { var r2 = rows[k2]; if (num(r2.Id != null ? r2.Id : r2.id) === spId && num(r2.ActorId != null ? r2.ActorId : r2.actorId) === num(m.id)) { hitP = 1; break; } }
          inPool = hitP;
        } catch (eP) { inPool = -1; }
        try { ownedBy = potOwnerOf(spId); } catch (eO) { ownedBy = "?"; }
      }
      var granted = 0, fa = null; try { fa = memberFa(m); } catch (eF) { fa = null; }
      if (fa && fa.potentials) { for (var j = 0; j < fa.potentials.length; j++) { var pp = fa.potentials[j]; if (pp && num(pp.id != null ? pp.id : pp.Id) === spId) { granted = 1; break; } } }
      log("sp grant diag hero=" + m.id + " spPot=" + spId + " conf=" + sp + " inPool=" + inPool + " granted=" + granted + " ownedBy=" + ownedBy + " why=" + why);
    } catch (eG) { log("sp grant diag EXC slot=" + (m && m.idx) + " | " + (eG && eG.message ? eG.message : eG)); }
  }
  /* 0.4.11: the HUD list for Ragna shows 12 ids with no 5317 while the azure plan says pool=32
   * have=32.  This prints what the loader's own container holds, so "we never granted it" and
   * "we granted it but the trigger builder dropped it" stop looking the same. */
  function spPotCheck(m, why) {
    try {
      var fa = null; try { fa = memberFa(m); } catch (eC0) { fa = null; }
      var ids = potIds(fa), spId = spPotIdOf(m.id);
      var has = ids.filter(function (id) { return id === spId; }).length;
      log("sp potchk slot=" + m.idx + " id=" + m.id + " has" + spId + "=" + has + " n=" + ids.length + " pots=[" + ids.slice(0, 20).join(",") + "] src=fa.potentials why=" + why);
    } catch (eC) { }
  }
  function spPotProbe(m, why) {
    try {
      var fa = memberFa(m), ids = potIds(fa), spId = spPotIdOf(m.id);
      var copies = ids.filter(function (id) { return id === spId; }).length;
      log("pot bag slot=" + m.idx + " id=" + m.id + " n=" + ids.length + " has" + spId + "=" + (copies ? 1 : 0) + " copies=" + copies + " ids=[" + ids.slice(0, 8).join(",") + "]");
      var X = xlsx(), t = X && X.BaseActorPotentialConf, row = null, rowSrc = "none";
      try { if (t && t.Get) { row = t.Get(5317); rowSrc = "Get"; } } catch (eG) { rowSrc = "Get-EXC"; }
      if (!row) { try { var all2 = t && (t.All || t.all); if (all2) { for (var i2 = 0; i2 < all2.length; i2++) { var r2 = all2[i2]; if (r2 && num(r2.Id != null ? r2.Id : r2.id) === 5317) { row = r2; rowSrc = "scan"; break; } } } } catch (eS) { rowSrc = "scan-EXC"; } }
      var fR = potField(row || {}, ["Rank", "rank"]), fU = potField(row || {}, ["IsUltraSkill", "isUltraSkill"]);
      var fC = potField(row || {}, ["SkillCost", "skillCost"]), fI = potField(row || {}, ["IconId", "iconId", "Icon", "icon"]);
      log("sp pot slot=" + (m && m.idx) + " conf5317=" + (row ? 1 : 0) + " via=" + rowSrc + " rank=" + fR.v + " ultra=" + fU.v + " cost=" + fC.v + " iconId=" + fI.v + " src=" + [fR.n, fU.n, fC.n, fI.n].join(",") + " why=" + why);
      log("sp pot ui slot=" + (m && m.idx) + " note=sp-cell-is-a-plain-BattleSkillBtn (no SelfStatus widget)");
    } catch (e1) { log("sp pot EXC " + e1); }
  }
  function mpPendRun() {
    try {
      var P = S.mpPend; if (!P) return 0;
      if ((S.frames | 0) < (P.due | 0)) return 0;
      S.mpPend = null;
      var mm = null; for (var mi = 0; mi < S.members.length; mi++) { if (S.members[mi] && S.members[mi].idx === P.idx) { mm = S.members[mi]; break; } }
      if (!mm || !mm.actor) { log("mp fix skip slot=" + P.idx + " reason=no-member"); return 0; }
      var v = mpOf(mm.actor);
      var diff = P.want - v.mp;
      if (Math.abs(diff) < 1.0) { log("mp fix slot=" + P.idx + " at=frames final=" + v.mp + " want=" + P.want + " diff=" + (Math.round(diff * 100) / 100) + " fixed=0"); return 0; }
      var via = "none";
      try { mm.actor.Attr.ChangeMPBy(f2(diff), MP_SLOT); via = "change"; }
      catch (e1) { try { mm.actor.Attr.SetMP(f2(P.want), MP_SLOT); via = "set"; } catch (e2) { via = "fail"; } }
      var fin2 = v.mp; try { fin2 = fp(mm.actor.Attr.GetMP(MP_SLOT)); } catch (e3) { }
      log("mp fix slot=" + P.idx + " at=frames final=" + fin2 + " want=" + P.want + " diff=" + (Math.round(diff * 100) / 100) + " fixed=1 via=" + via);
      return 1;
    } catch (eP) { log("mp fix EXC " + eP); return 0; }
  }
  function ensureTagTriggers(m, why) {
    try {
      var a = m && m.actor; if (!a || !a.TriggerMgr) return 0;
      var tm = a.TriggerMgr, PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var src = (CS.GamePlay.PlayerTriggerNodeSource && CS.GamePlay.PlayerTriggerNodeSource.Persistant !== undefined)
        ? CS.GamePlay.PlayerTriggerNodeSource.Persistant : 1;
      var ids = [980001, 980002, 980004], added = 0;
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i], ex = null;
        try { ex = tm.FindTrigger ? tm.FindTrigger(id, true) : null; } catch (eF) { ex = null; }
        if (ex) {
          try { if (ex.Inactive) ex.Inactive = false; } catch (eI) { }
          continue;
        }
        var nd = PT.NewTriggerNode(id, 1);
        if (nd) {
          try { nd.Source = src; } catch (eS) { }
          try { if (tm.AddTriggerNode) tm.AddTriggerNode(nd); } catch (eA) { }
          try { if (tm.TriggerNodeStartOnInstantAdded) tm.TriggerNodeStartOnInstantAdded(nd); } catch (eSt) { }
          added++;
        }
      }
      if (added > 0) log("tag triggers attached slot=" + m.idx + " id=" + m.id + " added=" + added + " why=" + (why || "-"));
      if (G.__lsMasterModeOn) {
        var rM = masterRoomIndex(), nM = masterNonDmgCount(m.id), kM = G.__lsMasterDmgScale(m.id);
        var mk = m.idx + "@" + rM;
        S.masterLogSeen = S.masterLogSeen || {};
        if (S.masterLogSeen[mk] !== kM.toFixed(4)) {
          S.masterLogSeen[mk] = kM.toFixed(4);
          log("master dmg scale slot=" + m.idx + " id=" + m.id + " r=" + rM + " N=" + nM + " K=" + kM.toFixed(4) + " (" + (-((1 - kM) * 100)).toFixed(1) + "%)");
        }
      }
      return added;
    } catch (e) { log("tag triggers EXC " + e); return 0; }
  }

  function heavyBind(m, why) {
    applySkills(m, why);
    try { if (potClean(m, "activate") > 0) { log("pot clean regenerate slot=" + m.idx); } } catch (eCl2) { log("pot clean EXC " + eCl2); }
    try { ensureMaxMpAdd2(m, why + ":pre"); } catch (eMx0) { }
    /* 0.4.7: heavyBind no longer touches MP; activate fills once at its end. */
    /* 0.4.0-a step 1: rebuild triggers here (skipTriggers=false) so the HUD cell pass in
     * spEnsureTrigger() sees a complete node list in the same frame.  Duplicate max fix removed. */
    rebindPlayerState(m, why, true);
    /* ---- P5: potential / trigger / bless / skill-chain isolation (member-potential-isolation.md) ---- */
    try { restorePotM(m, m.fesActor, "activate"); } catch (eP5b) { log("pot key restore EXC " + eP5b); }
    try { bindBlessesOnce(m, "activate"); } catch (eP5c) { log("bless bind EXC " + eP5c); }
    try { syncMemberSanBuffTriggers(m, "activate"); } catch (eSanA) { log("san bind EXC " + eSanA); }
    try { syncMemberSpecialRoomTriggers(m, "activate"); } catch (eSpRm) { log("specroom bind EXC " + eSpRm); }
    try { if (BJ.Instance && BJ.Instance.applyTeacherSkillToPlayer) BJ.Instance.applyTeacherSkillToPlayer(m.actor, m.fesActor); } catch (eP5d) { log("skill bind EXC " + eP5d); }
    try { rememberPotM(m, "activate"); } catch (eP5e) { }
    try { restorePotM(m, m.fesActor, "post"); } catch (eP5f) { }
    try { applyBlue(m); } catch (eB2) { log("blue EXC " + eB2); }
    try { applyAzure(m); } catch (eZ2) { log("azure EXC " + eZ2); }
    try { buildTriggers(m, "activate", "activate"); } catch (eTrA) { log("trig build[activate] EXC " + eTrA); }
    try {
      if ((isBossRushSquad() || isChallengeSquad() || isTryoutSquad()) && m && m.actor && m.fesActor && BJ.Instance && typeof BJ.Instance.AddPlayerTriggersFromFesActor === "function") {
        var potNeed = m.fesActor.potentials ? m.fesActor.potentials.length : 0;
        var hasPotTr = 0;
        try {
          if (m.actor.TriggerMgr && CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource) {
            var pNodes = m.actor.TriggerMgr.FindTriggersBySource(CS.GamePlay.PlayerTriggerNodeSource.Potential, false);
            hasPotTr = pNodes ? num(pNodes.Count) : 0;
          }
        } catch (ePtChk) { hasPotTr = -1; }
        if (potNeed > 0 && hasPotTr === 0) {
          BJ.Instance.AddPlayerTriggersFromFesActor(m.actor, m.fesActor, true);
          log("ext trig rebuild slot=" + m.idx + " id=" + m.id + " pots=" + potNeed + " why=" + why);
        }
      }
    } catch (eExtTr) { log("ext trig rebuild EXC " + eExtTr); }
    /* 0.3.14 (B): the heavy half ends with a full bar (applyBlue -> SetHPToMax); hand the
     * member its recorded remainder back so switching away and back is not a free heal. */
    /* 0.4.20: heavyBind runs inside a switch -> it must not touch HP (see above). */
  }

  /* 0.4.9: activate() was being re-entered several times per second (the loop showed up as
   * "mp fill slot=0..3 why=activate" repeating).  Log who calls it, once per 30 frames per
   * slot+why, so the caller is identifiable from the log alone. */
  function actCaller() {
    try {
      var st = String(new Error().stack || "").split("\n");
      var out = [], seen = 0;
      for (var i = 1; i < st.length && out.length < 3; i++) {
        var ln = st[i].trim();
        if (!ln || ln.indexOf("actCaller") >= 0) continue;
        if (ln.indexOf("activate") >= 0 && out.length === 0) { out.push(ln); continue; }
        out.push(ln); seen++;
      }
      return out.join(" <- ");
    } catch (eAC) { return "?"; }
  }
  /* 0.4.29: step-by-step HP probe.  "hp keep" proves the value at rebind time; this proves
   * WHERE it gets pulled back to max later in the same activate() (spChain/InitSkills is the
   * prime suspect).  Room entries are skipped: they never heal, so the lines would be noise. */
  function hpStep(m, name, why) {
    if (why === "room") return;
    try {
      var a = m.actor; if (!a) return;
      var v = fp(a.Attr.HP), mx = fp(a.Attr.MaxHp);
      var rec = (m.record && isFinite(m.record.hp)) ? Math.round(m.record.hp) : "none";
      log("hp step " + name + "=" + Math.round(v) + " rec=" + rec + " max=" + Math.round(mx) + " slot=" + m.idx + " id=" + m.id + " why=" + why);
    } catch (eHS) { }
  }

  /* 0.4.29: terminal assertion.  If any step between rebind and the end rewrote HP, put it back
   * to the recorded value and leave one line behind.  Never heals: rec is what the member left with. */
  function hpKeep2(m, a, why) {
    try {
      if (!a || m.dead) return 0;
      var rec2 = (m.record && isFinite(m.record.hp)) ? m.record.hp : NaN;
      if (!isFinite(rec2) || rec2 <= 0) return 0;
      var now2 = fp(a.Attr.HP);
      if (Math.abs(now2 - rec2) <= 1) return 0;
      try { a.Attr.SetDeadHP(f2(0)); a.Attr.SetHP(f2(rec2)); } catch (eK21) {
        try { a.Attr.SetHP(f2(rec2), 2); } catch (eK22) { log("hp keep2 EXC id=" + m.id + " | " + eK22); }
      }
      log("hp keep2 slot=" + m.idx + " id=" + m.id + " rec=" + Math.round(rec2) + " was=" + Math.round(now2) + " now=" + Math.round(fp(a.Attr.HP)) + " why=activate:" + why);
      return 1;
    } catch (eK2) { return 0; }
  }

  /* 0.4.30: the attr refresh (InitAttr) writes HP/MP to their maximums.  Everything that can
   * refresh must run FIRST, then we seat HP from the record (or, for a brand new member whose
   * record is empty, seat it full and remember that).  Never called per-frame. */
  function hpSeatAfterRefresh(m, a, why) {
    try { refreshBump("hpSeat"); } catch (eRB3) { }
    try {
      if (!a) return 0;
      var rec = (m.record && isFinite(m.record.hp)) ? m.record.hp : NaN;
      var was = fp(a.Attr.HP);
      if (isFinite(rec) && rec > 0) {
        try { a.Attr.SetDeadHP(f2(0)); } catch (eS0) { }
        try { a.Attr.SetHP(f2(rec)); } catch (eS1) { try { a.Attr.SetHP(f2(rec), 2); } catch (eS2) { log("hp seat EXC id=" + m.id + " | " + eS2); } }
        log("hp seat slot=" + m.idx + " id=" + m.id + " rec=" + Math.round(rec) + " was=" + Math.round(was) + " now=" + Math.round(fp(a.Attr.HP)) + " why=activate:" + why);
      } else if (!m.seatFullDone) {
        /* v2.2: only a truly new member (no record yet) is seated full, once per slot per run. */
        try { a.Attr.SetHPToMax(); } catch (eS3) { }
        m.record = m.record || {};
        m.record.hp = fp(a.Attr.HP);
        m.seatFullDone = 1;
        log("hp seat-full slot=" + m.idx + " id=" + m.id + " max=" + Math.round(fp(a.Attr.MaxHp)) + " now=" + Math.round(fp(a.Attr.HP)) + " why=new-member");
      } else {
        log("hp seat skip slot=" + m.idx + " id=" + m.id + " reason=no-baseline");
        return 0;
      }
      return 1;
    } catch (eS) { return 0; }
  }

  function findBossRushActorPvp(refActor) {
    try {
      var PVP = (typeof CS !== "undefined" && CS) ? CS.PVP : null;
      var AM = PVP && PVP.ActorManager;
      if (!AM) return null;
      var inst = AM.Instance || null;
      if (!inst) {
        try {
          var Umod = req("Core/Util");
          var UU = Umod && (Umod.U || Umod.default);
          if (UU && typeof UU.GetSingleton === "function") inst = UU.GetSingleton(AM);
        } catch (eU) { }
      }
      if (!inst) return null;
      if (S.brFsUid !== undefined && S.brFsUid !== null && typeof inst.GetActorByUID === "function") {
        try {
          var byUid = inst.GetActorByUID(S.brFsUid);
          if (byUid) return byUid;
        } catch (eU1) { }
      }
      var lst = inst.m_actorList;
      if (lst && num(lst.Count) > 0) {
        for (var i = 0; i < num(lst.Count); i++) {
          var it = lst.get_Item(i);
          if (!it) continue;
          try { if (refActor && it.m_playerObj && samePlayer(it.m_playerObj, refActor)) return it; } catch (eCmp) { }
        }
        return lst.get_Item(0);
      }
    } catch (eAp) { log("findActorPvp EXC " + eAp); }
    return null;
  }

  function activate(m, why) {
    comboFinish("a-swap");   /* 0.3.45: restore the incoming member before S.active flips, so the switch shows the right pool */
    /* 0.4.7: no pre-restore any more - the single fill happens at the end of activate(). */

    if (!m || !m.actor) return false;
    /* 0.4.23: while we are inside a switch nothing may fill HP to max - a switch may only
     * put back the value the member left with.  Cleared at the end and in the tick prologue. */
    S.inActivate = 1;
    S.inActTx = 1;
    S.__lastSwitchMs = nowMs();
    try { invBegin("activate:" + why); } catch (eIB) { }
    /* 0.4.9 A: name the caller before doing anything else. */
    try {
      var sigA = m.idx + ":" + why;
      S.actEnterAt = S.actEnterAt || {};
      var frA = S.frames | 0;
      if (S.actEnterSig !== sigA || (frA - (S.actEnterAt[sigA] || -999)) >= 30) {
        S.actEnterSig = sigA; S.actEnterAt[sigA] = frA;
        log("activate enter slot=" + m.idx + " id=" + m.id + " why=" + why + " frames=" + frA + " caller=" + actCaller());
      }
      S.actEnterN = (S.actEnterN | 0) + 1;
    } catch (eAE) { }
    if (txGuardOn() && S.roomTx && why !== "room") { S.inActTx = 0; S.inActivate = 0; txLog("skip why=room what=activate slot=" + m.idx + " why=" + why); return false; }
    /* 0.3.2 perf: activating the member that is already active AND already projected is a no-op;
     * the old code re-ran applySkills/rebind/normalize on every projectionGate tick. */
    try {
      /* 0.4.9 A: same body + same slot + nothing pending == nothing to do.  Comparing the actor
       * pointer catches the case where the projection id matches but the body was swapped. */
      var curA0 = (S.active >= 0 && S.members[S.active]) ? S.members[S.active].actor : null;
      if (S.active === m.idx && !m.dead && curA0 === m.actor && !(typeof S.pendingSwitch === "number" && S.pendingSwitch >= 0) && !(typeof S.pendingDeact === "number" && S.pendingDeact >= 0) && why !== "room" && why !== "die") {
        var cp = getProjection();
        if (cp && fesId(cp) === fesId(m.fesActor || cp) ) {
          if (S.actSkip !== why) { S.actSkip = why; log("activate skip slot=" + m.idx + " id=" + m.id + " why=" + why + " reason=already-active"); }
          S.actSkipN = (S.actSkipN | 0) + 1;
          S.inActTx = 0; S.inActivate = 0;
          return true;
        }
      }
    } catch (eSkip) { }
    S.actSkip = null;
    var tag = comboApi();
    var wasOnField = !!(tag && typeof tag.isLingering === "function" && tag.isLingering(m));
    var wasAssistOnField = !!(tag && typeof tag.isAssist === "function" && tag.isAssist(m));
    var liveHpTakeover = NaN, liveMpTakeover = NaN, liveShieldTakeover = NaN, liveDirTakeover = 0;
    if (wasOnField && m.actor) {
      try { liveHpTakeover = fp(m.actor.Attr.HP); } catch (eLtH) { }
      try { liveMpTakeover = fp(m.actor.Attr.GetMP(MP_SLOT)); } catch (eLtM) { }
      try { liveShieldTakeover = fp(m.actor.Attr.Shield); } catch (eLtS) { }
      try { liveDirTakeover = num(m.actor.Dir); } catch (eLtD) { }
    }
    try { if (tag && typeof tag.reclaim === "function") tag.reclaim(m, "pre-activate"); } catch (eTr) { }
    var battle = S.battle, a = m.actor;
    txLog("act tx begin slot=" + m.idx + " id=" + m.id + " why=" + why);
    txLog("act tx step=pos begin");
    var prev = null;
    try { prev = battle.PlayerSelf; } catch (e) { }
    var pm = prev ? byActor(prev) : null;
    /* 0.3.0 Bug2: remember where the outgoing body stands before it is deactivated; the incoming
     * member inherits that spot instead of its spawn point. */
    var pp = null, pd = 0;
    try { if (prev && prev.Position) pp = { x: num(prev.Position.x), y: num(prev.Position.y) }; } catch (e) { }
    try { if (prev) pd = num(prev.Dir); } catch (e) { }
    if (!pp) { try { if (a.Position) pp = { x: num(a.Position.x), y: num(a.Position.y) }; } catch (e) { } }
    var stD = -1; try { stD = num(battle.BattleState); } catch (eStD) { }
    var isTagSwap = /^(key\d+|api|tag)$/.test(String(why || ""));
    var isDeathSwap = (why === "die") && !!(pm && pm.dead);
    var tagCtx = null;
    if (pm && pm !== m && tag && isBattleReadyState(stD) && !S.roomTx && pp) {
      var stPrev = "free";
      try { if (typeof tag.classify === "function") stPrev = tag.classify(prev); } catch (eCl) { stPrev = "free"; }
      var offG = false;
      try { if (typeof tag.isOffGround === "function") offG = !!tag.isOffGround(prev); } catch (eOg) { offG = false; }
      var actStr = "";
      try { if (prev && prev.ActionMgr) actStr = String(prev.ActionMgr.CurrentActionName || "") + "(" + prev.ActionMgr.CurrentActionType + ")"; } catch (eAc) { }
      if (isTagSwap && !pm.dead && typeof tag.beginLinger === "function") {
        tagCtx = { x: pp.x, y: pp.y, dir: pd || 1, offGround: offG, state: stPrev, action: actStr, pos: { x: pp.x, y: pp.y }, fromActor: prev };
      } else if (isDeathSwap && typeof tag.beginDeadLinger === "function") {
        tagCtx = { x: pp.x, y: pp.y, dir: pd || 1, offGround: offG, state: "dead", action: actStr, pos: { x: pp.x, y: pp.y }, fromActor: prev, isDeathTakeover: true };
      }
    }
    var pmLingering = !!(isTagSwap && tagCtx && (tagCtx.state === "attack" || tagCtx.state === "dash" || (tag && typeof tag.shouldLinger === "function" && tag.shouldLinger(prev))));
    var pmDeadLinger = !!(isDeathSwap && tagCtx && tag && typeof tag.beginDeadLinger === "function");
    if (pm && pm !== m) {
      try { sampleRoomBehit(); } catch (eBhS) { }
      try { squadComboTick("pre-swap"); } catch (eScP) { }
      try { captureShieldAndJinOnLeave(pm, why === "room"); } catch (eShJ) { }
      try { syncTimeoutBuffForActor(pm.actor, false); } catch (eTbOut) { }
      try { syncSharedResFromActive(pm, "swap-out"); } catch (eSrS) { }
      if (!pmLingering) {
        try { if (isActorInBurst(pm.actor)) clearActorBurst(pm, "swap-out"); } catch (eCb2) { }
      }
      try {
        S.inDeactivate = 1;
        var stR = stOf(pm);
        var recHp0 = pm.dead ? 0 : ((stR && stR.seeded && stR.hp > 0) ? stR.hp : ((isFinite(pm.lastHp) && pm.lastHp > 0) ? pm.lastHp : fp(pm.actor.Attr.HP)));
        var recMp0 = (stR && stR.seeded && stR.mp >= 0) ? stR.mp : fp(pm.actor.Attr.GetMP(MP_SLOT));
        pm.record = { hp: recHp0, maxHp: fp(pm.actor.Attr.MaxHp), mp: recMp0 };
        log("st seat slot=" + pm.idx + " id=" + pm.id + " st.hp=" + Math.round(recHp0) + " attrHp=" + Math.round(fp(pm.actor.Attr.HP)) +
          " rec=" + Math.round(recHp0) + " refreshSeq=" + (S.refreshSeq | 0));
      } catch (e) { } finally { S.inDeactivate = 0; }
      log("record slot=" + pm.idx + " id=" + pm.id + " hp=" + fmtHp(pm.actor) + " reason=swap-out");
      if (!isBattleReadyState(stD)) { S.pendingDeact = pm.idx; log("deactivate defer slot=" + pm.idx + " state=" + stD); }
      else if (pmDeadLinger && tag.beginDeadLinger(pm, battle, tagCtx)) {
        clearActive(pm);
      } else if (pmLingering && tag.beginLinger(pm, battle, tagCtx)) {
        try { mpSnapSeed(pm, "leave:linger"); } catch (eMl) { }
        clearActive(pm);
      } else {
        if (tagCtx && tag && typeof tag.playVanishVfx === "function") {
          try { tag.playVanishVfx(battle, pp.x, pp.y, a); } catch (eVf) { }
        }
        deactivate(pm, "swap-out");
      }
    }
    try { battle.PlayerSelf = a; } catch (e) { log("set PlayerSelf fail " + e); }
    if (isBossRushSquad()) {
      try {
        if (!S.brActorPvp) S.brActorPvp = findBossRushActorPvp((pm && pm.actor) || a);
        if (pm && pm.actor && pm !== m) {
          if (S.brNetActor === undefined) S.brNetActor = !!pm.actor.NetActor;
          if (S.brPvpActor === undefined) S.brPvpActor = !!pm.actor.PVPActor;
          if (S.brPlayerId === undefined && pm.actor.PlayerID !== undefined) S.brPlayerId = pm.actor.PlayerID;
          if (S.brFsUid === undefined && pm.actor.PlayerIDForFS64) S.brFsUid = pm.actor.PlayerIDForFS64;
          if (S.brInputPid === undefined && pm.actor.Input && pm.actor.Input.PlayerId !== undefined) S.brInputPid = num(pm.actor.Input.PlayerId);
          pm.actor.NetActor = false;
          pm.actor.PVPActor = false;
          try { pm.actor.PlayerIDForFS64 = (typeof BigInt === "function") ? BigInt(0) : 0; } catch (eZAct) { }
        }
        if (S.brNetActor !== undefined) a.NetActor = !!S.brNetActor;
        if (S.brPvpActor !== undefined) a.PVPActor = !!S.brPvpActor;
        if (S.brPlayerId !== undefined) a.PlayerID = S.brPlayerId;
        if (S.brFsUid !== undefined && S.brFsUid !== null) a.PlayerIDForFS64 = S.brFsUid;
        if (a.BuffMgr && typeof a.BuffMgr.BuffExist === "function" && a.BuffMgr.BuffExist("2103")) a.BuffMgr.Remove("2103");
        if (!m.isSelf && !a.__lsBrCreatedOk) {
          a.__lsBrCreatedOk = 1;
          try { var bcsA = a.ScriptMgr && a.ScriptMgr.BindingObjectCs; if (bcsA && typeof bcsA.OnCreateByBattleOK === "function") bcsA.OnCreateByBattleOK(); } catch (eOkA) { }
        }
      } catch (eBrAct) { log("bossrush act xfer EXC " + eBrAct); }
    }
    try { if (a.BuffMgr && typeof a.BuffMgr.Remove === "function") a.BuffMgr.Remove("2207"); } catch (eRm2207) { }
    markActive(m, why);
    /* 0.3.15 (captain/a): PlayerObjMgr.CreateHero stops at Init + InitAsHero, so the last native
     * step of "becoming the main player" (new PlayerInput(owner,0) + Init + self-only fields, and
     * the SmoothObject the enter-stage coroutine may rely on) never ran for our members. */
    /* Bug2: a freshly spawned CreateHero actor has a_playerInput=null unless we adopt it as
     * self once via InitAsSelfPlayer().  Previously this only ran when a.Input was missing, so
     * CreateHero's stub was left un-upgraded and never received commands.  InitAsSelfPlayer()
     * also sets selfInit=1 so it runs once per member. */
    try { mpAllProbe("before", why); } catch (eMb) { }
    var brPidWant = (isBossRushSquad() && S.brInputPid !== undefined) ? S.brInputPid : 0;
    if (!m.selfInit) {
      try {
        if (a.InitAsSelfPlayer) {
          try { if (a.Input && typeof a.Input.Release === "function") a.Input.Release(); } catch (eRelIn) { }
          a.InitAsSelfPlayer();
          m.selfInit = 1;
          m._burstInited = 0;
          try { rebuildSpr(a, "selfinit"); } catch (eSprSi) { }
          try {
            if (a.Input && (brPidWant === 0 || num(a.Input.PlayerId) === brPidWant)) m.inputReady = 1;
          } catch (eIr) { m.inputReady = 1; }
          log("selfinit ok slot=" + m.idx + " id=" + m.id + " input=" + (a.Input ? 1 : 0));
        } else {
          log("selfinit skip reason=no-api slot=" + m.idx);
        }
      } catch (eSI) { log("selfinit EXC slot=" + m.idx + " " + eSI); }
      try { var cf = "?"; try { cf = a.ComboKill ? 1 : 0; } catch (eC1) { } var fl = "?"; try { fl = num(a.SelfPlayerFlag !== undefined ? a.SelfPlayerFlag : (a.m_IsSelfPlayer !== undefined ? a.m_IsSelfPlayer : a.IsMainPlayer)); } catch (eC2) { } log("selfinit fields combo=" + cf + " flag=" + fl); } catch (eC3) { }
    }
    var cmBlockInit = isCinemaPlaying(battle, a);
    try {
      if (a.CinemaControl && !cmBlockInit) {
        a.CinemaControl = false;
        log("activate cleared stale CinemaControl slot=" + m.idx + " id=" + m.id + " why=" + why);
      }
    } catch (eCcA) { }
    /* Bug2: hand over position + direction, then retarget the camera onto THIS actor. */
    var posHand = 0;
    if (why === "room") {
      log("pos handoff skip why=room slot=" + m.idx + " id=" + m.id);
    } else if (wasOnField) {
      log("pos handoff skip why=takeover-onfield slot=" + m.idx + " id=" + m.id);
    } else {
      try { if (pp) { a.SetPostionVector3(new CS.UnityEngine.Vector3(pp.x, pp.y, 0)); posHand = 1; } } catch (eP) { log("pos handoff EXC " + eP); }
    }
    if (!wasOnField) { try { a.Dir = pd; } catch (eD2) { } }
    else if (liveDirTakeover) { try { a.Dir = liveDirTakeover; } catch (eD2t) { } }
    try { retargetCamera(a, "switch"); } catch (eC) { }
    txLog("act tx step=pos end hand=" + posHand);
    if (posHand) log("pos handoff slot=" + m.idx + " id=" + m.id + " from=" + (pm ? pm.id : (prev ? idOf(prev) : "null")) + " pos=" + pp.x.toFixed(2) + "," + pp.y.toFixed(2) + " dir=" + pd);
    txLog("act tx step=camera begin");
    txLog("act tx step=camera end");
    /* R7: projection is the SAME object as members[i].fesActor -- reference swap, never a copy */
    try { ensureBlue(m, "activate:" + why); } catch (eBl1) { log("blue chk blocked slot=" + m.idx + " | " + eBl1); }
    hpStep(m, "projection-pre", why);
    if (m.fesActor) { if (!setProjection(m.fesActor)) log("projection swap fail id=" + m.id); }
    else log("projection swap skip id=" + m.id + " reason=no-member-projection");
    txLog("act tx step=logic begin");
    try { a.SetLogicActive(true, true); } catch (e) { }
    txLog("act tx step=logic end");
    txLog("act tx step=render begin");
    try { a.SetRenderActive(true); } catch (e) { }
    try { refreshShieldVfxOnActor(a); } catch (eShV) { }
    try {
      var tagCl = G.__lsTag;
      if (idOf(a) === 103801 && tagCl && typeof tagCl.restoreCellsHeadSafe === "function") {
        tagCl.restoreCellsHeadSafe(a, "activate:" + why);
      }
    } catch (eClH0) { }
    try { syncRachelCompanions(a, m, true, why); } catch (eRcS) { }
    try { syncTaokakaClones(a, m, true, why); } catch (eTkS) { }
    try { syncCellsCompanions(a, m, true, why); } catch (eClS) { }
    try { if (typeof a.SetLogicAlpha === "function") a.SetLogicAlpha(1); } catch (eLaIn) { }
    txLog("act tx step=render end");
    try { log("hp trace slot=" + m.idx + " id=" + m.id + " at=enter a=" + Math.round(fp(a.Attr.HP))); } catch (eH1) { }
    txLog("act tx step=behit begin");
    enableBehit(a, m, why);
    ensureTagTriggers(m, why);
    txLog("act tx step=behit end");
    txLog("act tx step=heavy begin");
    /* Input.Init() attaches listeners to GameInputManager, so never call it twice when
     * InitAsSelfPlayer() already initialized a.Input (R8 / avoid duplicate delegates). */
    var needInputInit = !m.inputReady;
    try {
      if (!a.Input) { a.Input = new CS.GamePlay.PlayerInput(a, brPidWant); needInputInit = true; log("input attach id=" + m.id + " playerId=" + brPidWant + " created=1"); }
      if (a.Input && a.Input.PlayerId !== undefined && num(a.Input.PlayerId) !== brPidWant) {
        log("input pid mismatch slot=" + m.idx + " id=" + m.id + " got=" + num(a.Input.PlayerId) + " want=" + brPidWant + " -> recreate");
        try { if (typeof a.Input.Release === "function") a.Input.Release(); } catch (eRelPid) { }
        a.Input = new CS.GamePlay.PlayerInput(a, brPidWant);
        needInputInit = true;
      }
      if (needInputInit && a.Input && typeof a.Input.Init === "function") {
        a.Input.Init();
        m.inputReady = 1;
      }
      if (a.Input && a.Input.Enable === false) {
        a.Input.Enable = true;
        log("input re-enabled slot=" + m.idx + " id=" + m.id + " why=" + why);
      }
    } catch (eI) { log("input init err=" + eI); }
    function clearActorInputBlocksAndEdges(act, clearPresses) {
      if (!act || !act.Input) return;
      var inp = act.Input;
      try {
        if (typeof inp.RemoveAllInputCmdBlock === "function") {
          for (var bs = 0; bs <= 5; bs++) {
            try { inp.RemoveAllInputCmdBlock(bs); } catch (eBs) { }
          }
          try {
            var blkSrcAct = (CS.GamePlay && CS.GamePlay.InputCmdBlockSource && CS.GamePlay.InputCmdBlockSource.Script !== undefined)
              ? CS.GamePlay.InputCmdBlockSource.Script : 2;
            inp.RemoveAllInputCmdBlock(blkSrcAct);
          } catch (eBsS) { }
        }
      } catch (eIbAct) { }
      if (clearPresses) {
        try { if (typeof inp.ClearOnlyKeyPresss === "function") inp.ClearOnlyKeyPresss(); } catch (eKp) { }
      }
      try { if (inp.LockInputToRight) inp.LockInputToRight = false; } catch (eLr) { }
      if (act.__lsInpDetached && typeof inp.Init === "function") {
        try { inp.Init(); act.__lsInpDetached = false; } catch (eIn2) { }
      }
    }
    clearActorInputBlocksAndEdges(a, why !== "room");
    function rebindBossRushApvp(tagWhy) {
      if (!isBossRushSquad()) return;
      try {
        var apvp = S.brActorPvp || findBossRushActorPvp((pm && pm.actor) || a);
        if (apvp) {
          S.brActorPvp = apvp;
          apvp.m_playerObj = a;
          if (a.Input) apvp.m_input = a.Input;
          try {
            if (typeof apvp.SetPosition === "function") {
              if (a.PositionFp) apvp.SetPosition(a.PositionFp);
              else if (a.Position) apvp.SetPosition(a.Position);
            }
          } catch (eApP) { }
          try { if (typeof apvp.SetDir === "function") apvp.SetDir(a.Dir); } catch (eApD) { }
          try { if (typeof apvp.RecordTransform === "function") apvp.RecordTransform(); } catch (eApT) { }
          if (tagWhy === "pre") log("bossrush actorPvp rebind slot=" + m.idx + " id=" + m.id + " input=" + (apvp.m_input ? 1 : 0));
        } else if (tagWhy === "pre") {
          log("bossrush actorPvp missing slot=" + m.idx + " id=" + m.id);
        }
        try {
          if (why !== "room" && CS.PVP && CS.PVP.InputManager && CS.PVP.InputManager.Instance) {
            var pim = CS.PVP.InputManager.Instance;
            if (typeof pim.SetInputEnableState === "function" && num(battle.BattleState) !== 4) {
              pim.SetInputEnableState(true);
            }
          }
        } catch (ePim) { }
      } catch (eApB) { if (tagWhy === "pre") log("bossrush actorPvp EXC " + eApB); }
    }
    rebindBossRushApvp("pre");
    if (!m.sprReady || why === "activate") { try { rebuildSpr(a, why); m.sprReady = 1; } catch (eSp) { log("spr EXC " + eSp); } }
    /* 0.3.3 (captain): room transitions only do the cheap half (position/camera/logic+render);
     * the heavy half (skills/potentials/triggers/bless/blue/azure) runs 30 frames later. */
    if (why === "room") {
      S.pendingHeavy = { slot: m.idx, due: S.frames + 30 };
      try {
        var rp = "?"; try { rp = num(a.Position.x) + "," + num(a.Position.y); } catch (eR0) { }
        var rborn = "?"; try { var bpz = battle.GetBornPosition ? battle.GetBornPosition() : null; if (bpz) rborn = num(bpz.x) + "," + num(bpz.y); } catch (eR1) { }
        var rst = -1; try { rst = num(battle.BattleState); } catch (eR2) { }
        log("room activate pos=" + rp + " born=" + rborn + " st=" + rst);
      } catch (eR3) { }
      log("activate defer slot=" + m.idx + " id=" + m.id + " due=" + S.pendingHeavy.due);
    } else {
      mpTrace(m, "before-refresh");
    mpRateProbe(m);
      mpProbeAll(m, why);
      try { ensureUltraChain(a, m); } catch (eUc) { }
      try { spProbe(m, why); } catch (eSpC) { }
      try { potDetailOne(m, 5317); } catch (eD2) { }
    hpStep(m, "rebind-pre", why);
    heavyBind(m, why);
    try { spApply(m); } catch (eSa1) { }
    try { ensureBurstTrigger(m, why); } catch (eBtA) { }
    hpStep(m, "rebind", why);
    mpTrace(m, "after-refresh");
    }
    bindInput(m, "activate");            /* bind AFTER teacher chains/triggers so Overload/N+M sees live skills */
    try { log("hp trace slot=" + m.idx + " id=" + m.id + " at=heavy a=" + Math.round(fp(a.Attr.HP))); } catch (eH2) { }
    txLog("act tx step=heavy end pending=" + (S.pendingHeavy ? 1 : 0));
    try { spApply(m); } catch (eSa2) { }
    try { skill3Probe(m, why); } catch (eS3) { }
    try { spPotProbe(m, why); } catch (eP0) { }
    try { spPotCheck(m, why); } catch (ePC) { }
    try { spGrantDiag(m, why); } catch (eG0) { }
    /* 0.4.0-a step 1.2: fixed order, every rebuild followed by its HUD refresh in the same frame.
     *   setProjection + rebindPlayerState(false)  -> already done above (R7 block / heavyBind)
     *   spEnsureTrigger -> spPaint(icons list) -> spSelfStatus -> RefreshSkillBtn -> mpRestore
     * The cell itself is repainted by the game once the trigger node exists (0.4.4: nothing
   * of ours draws on the HUD any more). */
    try { spTrigDiag(m, why); } catch (eTD) { }
/* 0.6.1: activate never builds nodes -- the icon list is only re-bound below. */
    hpStep(m, "spChain", why);
    try { spPaint(m, "activate"); } catch (eS0) { }
    try {
      var uimBr = BJ.Instance && BJ.Instance.UIMain;
      if (uimBr && uimBr.RefreshBlessStatusUI) uimBr.RefreshBlessStatusUI(true);
      refreshBlessHudList(uimBr, m);
    } catch (eRbu) { }
    hpStep(m, "spPaint", why);
    try { spSelfStatus(m); } catch (eSs) { }
    hpStep(m, "spSelfStatus", why);
    try { spRefreshSkillBtn(); } catch (eRb) { }
    try { syncActorSpecWidget(m, why); } catch (eSw) { }
    try { ensureUltraIcon(a, m.id, m); } catch (eUi) { }
    try { spIcon(m); } catch (eSi) { }
    try { spAfter(m); } catch (eSa3) { }
    /* 0.4.20: a switch must not refill SP.  SP only grows in combat (AddMPOnHit), so the
     * value the member left with is the value it comes back with (spApply keeps it, rate 0). */
    var nwHp0 = NaN, nwMp0 = NaN, nwSp0 = NaN;
    try { nwHp0 = fp(a.Attr.HP); nwMp0 = fp(a.Attr.GetMP(MP_SLOT)); nwSp0 = fp(a.Attr.GetMP(3)); } catch (eNW0) { }
    /* 0.4.30: refresh first (this is what raises HP/MP to max), then seat the real values. */
    if (wasOnField) {
      try {
        if (isFinite(liveHpTakeover) && liveHpTakeover > 0) {
          m.record = m.record || {};
          m.record.hp = liveHpTakeover;
          var stLk = stOf(m);
          if (stLk) stLk.hp = liveHpTakeover;
        }
        if (isFinite(liveMpTakeover) && liveMpTakeover >= 0) {
          var capLk = -1; try { capLk = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eCLk) { }
          S.mpSnap = S.mpSnap || {};
          S.mpSnap[mpKeyOf(m)] = { mp: liveMpTakeover, max: (capLk > 0 ? capLk : 100), at: nowMs() };
        }
        if (isFinite(liveShieldTakeover) && liveShieldTakeover >= 0) {
          m.shield = liveShieldTakeover;
        }
      } catch (eLk) { }
    }
    try { ensureMaxMpAdd2(m, "act"); } catch (eRF0) { log("act refresh EXC id=" + m.id + " | " + eRF0); }
    try { spApply(m); } catch (eSaPost) { }
    try { nwSp0 = fp(a.Attr.GetMP(3)); } catch (eNW0b) { }
    hpStep(m, "refreshAttr", why);
    /* 0.4.30 (B): restore, do not recompute. */
    try { mpSeatByTime(m, why); } catch (eRes2) { log("mp seat blocked slot=" + m.idx + " reason=activate-EXC | " + eRes2); }
    try { hpSeatAfterRefresh(m, a, why); } catch (eSeat) { log("hp seat blocked id=" + m.id + " | " + eSeat); }
    try { applySharedResToMember(m, why); refreshResHud(); } catch (eSrA) { }
    try { clearImmortalLock(a, m, "activate:" + why); } catch (eIlA) { }
    if (why === "die") {
      try {
        if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") {
          a.BuffMgr.AddBuff("2206", f2(2.0), f2(9), 1, a);
          log("die spawn invuln slot=" + m.idx + " id=" + m.id + " sec=2.0");
        }
      } catch (eInvDie) { }
    }
    try { syncTryoutBuffsForActor(a); } catch (eTryAct) { }
    try { syncTimeoutBuffForActor(a, false); } catch (eTbIn) { }
    try { applyShieldAndJinOnEnter(m, why === "room"); } catch (eShIn) { }
    try { applyOffFieldCds(m, why); } catch (eCdA) { }
    try { restoreJinTriggerCd(m); } catch (eJinCd) { }
    try { syncSquadComboOnSwitch(pm, m, why); } catch (eCbSw) { }
    /* v2.2 clause 6: shield follows the member; only a first-time seat may sit at full. */
    try {
      if (isFinite(m.shield) && m.shield > 0) {
        a.Attr.SetShield(f2(m.shield));
        log("sh restore slot=" + m.idx + " id=" + m.id + " want=" + Math.round(m.shield) + " now=" + Math.round(fp(a.Attr.Shield)) + " why=activate");
      }
    } catch (eShR) { log("sh restore EXC slot=" + m.idx + " " + eShR); }
    hpStep(m, "hpRestore", why);
    try {
      log("activate no-write slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(nwHp0) + "->" + Math.round(fp(a.Attr.HP)) +
          " sp=" + Math.round(nwSp0) + "->" + Math.round(fp(a.Attr.GetMP(3))) +
          " mp=" + Math.round(nwMp0) + "->" + Math.round(fp(a.Attr.GetMP(MP_SLOT))) + " mpSrc=snapshot");
      var nwHp1 = fp(a.Attr.HP), nwSp1 = fp(a.Attr.GetMP(3));
      if (Math.abs(nwHp1 - nwHp0) > 1 || Math.abs(nwSp1 - nwSp0) > 1) log("!! activate WROTE hp slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(nwHp0) + "->" + Math.round(nwHp1) + " sp=" + Math.round(nwSp0) + "->" + Math.round(nwSp1) + " why=" + why);
    } catch (eNW1) { }
    hpStep(m, "showPlayer", why);
    try { mpAllProbe("after", why); } catch (eMa) { }
    if (!wasOnField && tagCtx && tag && typeof tag.placeAndDash === "function") {
      try { tag.placeAndDash(m, battle, tagCtx); } catch (eTd) { log("tag enter EXC " + eTd); }
    } else if (wasOnField) {
      log("tag takeover on-field slot=" + m.idx + " id=" + m.id + " why=" + why + " (kept pos/action, cleared invuln)");
    }
    clearActorInputBlocksAndEdges(a, false);
    if (why !== "room") {
      try {
        var cutClr = cutsceneSwitchBlockReason(battle, a);
        if (battle && num(battle.HoldLogic) !== 0 && num(battle.BattleState) !== 4 && typeof battle.SetHoldLogic === "function" && (!cutClr || /^hold-logic:/.test(cutClr))) {
          if (!isCinemaPlaying(battle, a) && actorActionLockVal() === 0 && !cameraCutsceneState(battle, battle.CameraDirector).scriptedCam) {
            battle.SetHoldLogic(0);
            log("clear holdLogic on switch slot=" + m.idx);
          }
        }
      } catch (eHl) { }
    }
    rebindBossRushApvp("post");
    txLog("act tx end slot=" + m.idx + " why=" + why);
    /* Re-target FollowPlayer BEFORE TeleportToTarget so TeleportToTarget snaps to the newly placed active actor */
    try { retargetCamera(a, "switch-late"); } catch (eCR) { }
    try {
      var camPostState = cameraCutsceneState(battle, battle && battle.CameraDirector);
      if (battle && battle.CameraDirector && typeof battle.CameraDirector.TeleportToTarget === "function" && !camPostState.scriptedCam) {
        battle.CameraDirector.TeleportToTarget();
      }
    } catch (e) { }
    try { logCamDiag(battle, a, "switch-post"); } catch (eCdP) { }
    if (why !== "room") {
      S.pendingCamDiag = { id: m.id, slot: m.idx, dues: [(S.frames | 0) + 1, (S.frames | 0) + 10] };
    }
    try { ensureMaxMpAdd2(m, "room"); mpAllProbe("after-room", "room"); } catch (eRm) { }
    try { ensureMaxMpAdd2(m, why + ":post"); } catch (eMx1) { }
    var l = "?", r = "?", hb = "?", hp = NaN;
    try { l = b(a.LogicActiveState); r = b(a.RenderActiveState); hb = b(a.BehitBoxMgr.m_behitBoxEnabled); hp = fp(a.Attr.HP); } catch (e) { }
    var projId = -1; try { projId = fesId(getProjection()); } catch (e) { }
    /* S1-07: "proj=<X> self=<Y>" means the projection and PlayerSelf disagree.  Order is
     * fixed: PlayerSelf first, projection second -- then verify.  A disagreement gets ONE
     * repair attempt before it is reported, because a server push can land between the two. */
    var projOk = (projId === m.id);
    if (!projOk && m.fesActor) {
      setProjection(m.fesActor);
      var again = -1; try { again = fesId(getProjection()); } catch (e) { }
      log("activate retry slot=" + m.idx + " id=" + m.id + " was=" + projId + " now=" + again);
      projId = again; projOk = (again === m.id);
    }
    /* 0.3.12 (A): BattleUIPlayerStatusV2 caches m_playerSelfCached inside ShowPlayer(); without
     * this call RefreshHp keeps drawing the member who entered the room.  Order matters:
     * attr refresh (above) -> ShowPlayerStatus -> record() (inside deactivate/standDown). */
    try { mpTrace(m, "after-show"); } catch (eMS) { }
    log("activate slot=" + m.idx + " id=" + m.id + " reason=" + why + " proj=" + projId + " self=" + m.id + " same=" + (projOk ? 1 : 0) +
        " actor=0x" + ptr(a) + " actorBaseId=" + num(a.BaseID) + " chain=" + (S.skills ? S.skills.length : 0) +
        " logic=" + l + " render=" + r + " behit=" + (m.behitOn ? "true" : "false") + " engineBehit=" + hb + " hp=" + hp.toFixed(1));
    /* 0.4.20: no HP restore on a switch -- that turned "take damage, switch away, switch back"
     * into a free full heal.  HP is only restored on revive / roster / sl-reload / room. */
    try { log("hp trace slot=" + m.idx + " id=" + m.id + " at=done a=" + Math.round(fp(a.Attr.HP)) + " rec=" + (m.record && typeof m.record.hp === "number" ? Math.round(m.record.hp) : "none")); } catch (eH3) { }
    try { potAuditAll("activate"); } catch (eAU) { }
    /* 0.4.12: 0.4.11 already wrote post=1000 but the player still saw 100, so the HUD is what needs
     * the last word - refresh once more now that projection/attrs/fill are all settled, and print
     * what the status bar would read. */
    try {
      var st5 = stOf(m);
      if (m.record && isFinite(m.record.hp) && m.record.hp > 0) st5.hp = m.record.hp;
      var cap5 = -1; try { cap5 = fp(m.actor.Attr.GetMPMax(MP_SLOT)); } catch (eC5) { }
      if (cap5 > 0) st5.mpCap = cap5;
      var sn5 = null; try { sn5 = S.mpSnap[mpKeyOf(m)]; } catch (eK5) { }
      var dt5 = (sn5 && isFinite(sn5.at) && sn5.at > 0) ? Math.max(0, (nowMs() - sn5.at) / 1000) : 0;
      if (sn5 && isFinite(sn5.mp)) st5.mp = sn5.mp + dt5 * effectiveMpRate(m);
      if (st5.mpCap > 0 && st5.mp > st5.mpCap) st5.mp = st5.mpCap;
      st5.seeded = 1; st5.seq = S.refreshSeq | 0; st5.at = nowMs();
      try { stApply(m, "activate-end"); } catch (eSTA) { log("st apply blocked | " + eSTA); }
      try { hudInvalidate(m.actor, "activate-end"); } catch (eHI2) { }
      try { hudWrite(m, "activate-end"); } catch (eHW2) { }
      /* 0.5.2 (captain): ShowPlayerStatus last -- after stApply so the engine repaints from the
       * value we just wrote, and prove which member the status bar is bound to. */
      try {
        var uim2 = BJ.Instance && BJ.Instance.UIMain;
        if (uim2 && uim2.ShowPlayerStatus) uim2.ShowPlayerStatus(m.actor);
        if (uim2 && uim2.RefreshBlessStatusUI) uim2.RefreshBlessStatusUI(true);
        refreshBlessHudList(uim2, m);
        log("hud hp target slot=" + m.idx + " id=" + m.id + " src=refresh");
      } catch (eHud2) { log("hud hp target EXC " + eHud2); }
      log("st end slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(st5.hp) + " mp=" + st5.mp.toFixed(1) + "/" + st5.mpCap.toFixed(1));
      var stU = null;
      try { var rU = BJ.Instance.UIMain.R; stU = rU ? rU.SelfStatus : null; } catch (eU0) { stU = null; }
      var hudV = "?";
      if (stU) {
        var cands = [["m_lastMp", function () { return stU.m_lastMp; }], ["m_lastMpCached", function () { return stU.m_lastMpCached; }],
          ["TextMP", function () { return stU.TextMP ? String(stU.TextMP.text) : null; }]];
        for (var hi = 0; hi < cands.length; hi++) { try { var hv = cands[hi][1](); if (hv !== null && hv !== undefined) { hudV = String(hv) + "(" + cands[hi][0] + ")"; break; } } catch (eU1) { } }
      }
      var attrV = -1; try { attrV = fp(m.actor.Attr.GetMP(MP_SLOT)); } catch (eU2) { attrV = -1; }
      var expectV = -1; try { expectV = fp(m.actor.Attr.GetMPMax(MP_SLOT)); } catch (eU3) { expectV = -1; }
      log("mp ui end slot=" + m.idx + " id=" + m.id + " expect=" + (expectV >= 0 ? expectV.toFixed(2) : "?") + " attr=" + (attrV >= 0 ? attrV.toFixed(2) : "?") + " hud=" + hudV);
    } catch (eUE) { log("mp ui end EXC | " + (eUE && eUE.message ? eUE.message : eUE)); }
    if (hpKeep2(m, a, why)) hpStep(m, "keep2", why);
    hpStep(m, "end", why);
    log("activate done slot=" + m.idx + " proj=" + projId + " self=" + m.id + " same=" + (projOk ? 1 : 0) + " actorSame=" + (samePtr(battle.PlayerSelf, a) ? 1 : 0));
    /* 0.2.9: read PlayerSelf straight back.  When the last member takes over and PlayerSelf is
     * null the whole input/UI chain dies silently, so make that state visible in one line. */
    try {
      var psNow = battle.PlayerSelf;
      if (psNow) log("activate self=" + idOf(psNow) + " null=0");
      else log("activate self=null EXC=PlayerSelf-is-null-after-activate id=" + m.id);
    } catch (eAs) { log("activate self=null EXC=" + eAs); }
    mpTrace(m, "after-show");
    try { mpApply(m, "activate"); } catch (eMpA) { log("mp apply EXC " + eMpA); }   /* 0.3.26: slot 2, re-enabled */
    try { invEnd("activate:" + why); } catch (eIE) { log("inv end EXC | " + eIE); }
    /* stage-1 preview (write=0) kept for one release */
    mpApplyProbe(m, "activate");
    logMemberAttrs(m, "activate");
    /* 0.3.20: repair historical data -- everything already in fa.potentials should be active. */
    try { potFixAll(memberFa(m), why); } catch (eFix) { log("pot fixall EXC " + eFix); }
    S.inActTx = 0;
    S.inActivate = 0;
    if (isTagSwap) startTagCd(why);
    if (wasAssistOnField) startAssistCd(m, "takeover");
    try { clearImmortalLock(a, m, "activate-settled:" + why); } catch (eIlS) { }
    consistency("activate-" + why);
    return true;
  }

  function isBattleReadyState(st) {
    if (st < 0) return true;
    var r = 1, e = 2;
    try { r = num(CS.GamePlay.BattleState.Run); } catch (e1) { }
    try { e = num(CS.GamePlay.BattleState.End); } catch (e2) { }
    if (st === r || st === e) return true;
    if (st === 0 && !isEnterStageInFlight()) {
      try { if (battleCls() !== "BattleLobby" && (S.members.length >= targetSquadSize() || (BJ.Instance && BJ.Instance.UIMain))) return true; } catch (e3) { }
    }
    return false;
  }

  function switchTo(m, why) {
    /* 先收后切: never switch inside a running combo -- finish it first so A is un-frozen, B goes
     * back to standby and the member record is written before PlayerSelf moves. */
    comboFinish("a-swap");
    /* 0.3.12 (C1): BattleProcess_EnterStage.start() captures PlayerSelf into a local `r` and
     * polls r.Position until the exit gate; swapping mid-transition strands that coroutine and
     * BattleState never leaves NotStart.  Defer instead of switching.
     * 0.14.10: Block manual/deferred switches during cutscenes / scripted camera / action locks
     * (e.g. Final Boss intro) so CameraDirector & PlayerSelf are not hijacked mid-cutscene. */
    var whyStr = String(why || "");
    var isManualWhy = /^(key\d+|api|tag|deferred)$/.test(whyStr);
    var curSw = curMember(), curSwAct = curSw ? curSw.actor : null;
    if (S.victoryLineup) {
      log("switch blocked cur=" + (curSw ? curSw.id : "none") + " target=" + (m ? m.id : "null") + " reason=victory-lineup why=" + why);
      return false;
    }
    var cutWhy = isManualWhy ? cutsceneSwitchBlockReason(S.battle, curSwAct) : "";
    var st0 = -1; try { st0 = num(S.battle && S.battle.BattleState); } catch (eSt0) { }
    if (!isBattleReadyState(st0)) {
      if (isManualWhy && whyStr !== "deferred" && isHardCutsceneReason(cutWhy)) {
        log("switch blocked cur=" + (curSw ? curSw.id : "none") + " target=" + (m ? m.id : "null") + " reason=cutscene-" + cutWhy + " state=" + st0 + " why=" + why);
        return false;
      }
      if (!isBattleReadyState(st0)) { S.pendingSwitch = m ? m.idx : -1; log("switch defer slot=" + (m ? m.idx : "?") + " state=" + st0); return false; }
    }
    if (!S.members || !S.members.length) { try { ensure(S.battle); } catch (e0) { } if (!S.members || !S.members.length) { log("switch skip reason=no-roster"); return false; } }
    if (!m || m.dead) { log("switch skip id=" + (m ? m.id : "null") + " reason=dead-or-null"); return false; }
    if (isManualWhy && cutWhy) {
      log("switch blocked cur=" + (curSw ? curSw.id : "none") + " target=" + m.id + " reason=cutscene-" + cutWhy + " why=" + why);
      return false;
    }
    if (/^(key\d+|api|tag)$/.test(whyStr)) {
      var tagCdRem = tagCdRemSec();
      if (tagCdRem > 0) {
        log("switch blocked cur=" + (curSw ? curSw.id : "none") + " target=" + m.id + " reason=tag-cd rem=" + tagCdRem.toFixed(2) + "s why=" + why);
        return false;
      }
      var tagSw = comboApi();
      if (curSw && curSw !== m && curSw.actor && !curSw.dead && tagSw && typeof tagSw.classify === "function") {
        var curSt = tagSw.classify(curSw.actor);
        if (curSt === "passive") {
          log("switch blocked cur=" + curSw.id + " target=" + m.id + " reason=passive-hitstun why=" + why);
          return false;
        }
      }
    }
    var pj = 0; try { pj = (fesId(getProjection()) === m.id) ? 1 : 0; } catch (e) { }
    log("switchTo id=" + m.id + " proj=" + (pj ? "true" : "false") + " slot=" + m.idx + " reason=" + why);
    return activate(m, why);
  }

  function summonAssist(m, why) {
    var whyStr = String(why || "assist");
    var battle = S.battle;
    var cur = curMember(), curAct = cur ? cur.actor : null;
    if (!battle || S.victoryLineup || S.roomTx) return false;
    var st0 = -1; try { st0 = num(battle.BattleState); } catch (eSt) { }
    if (!isBattleReadyState(st0)) return false;
    if (!S.members || !S.members.length) return false;
    if (!m || !m.actor || m.dead || m === cur) return false;
    var cutWhy = cutsceneSwitchBlockReason(battle, curAct);
    if (cutWhy) {
      log("assist blocked cur=" + (cur ? cur.id : "none") + " target=" + m.id + " reason=cutscene-" + cutWhy + " why=" + whyStr);
      return false;
    }
    var tag = comboApi();
    if (!tag || typeof tag.beginAssist !== "function") return false;
    if (typeof tag.isLingering === "function" && tag.isLingering(m)) {
      log("assist skip slot=" + m.idx + " id=" + m.id + " reason=already-on-field");
      return false;
    }
    var aCdRem = assistCdRemSec(m);
    if (aCdRem > 0) {
      log("assist blocked slot=" + m.idx + " id=" + m.id + " reason=assist-cd rem=" + aCdRem.toFixed(2) + "s why=" + whyStr);
      return false;
    }
    var a = m.actor;
    var pp = null, pd = 1, offG = false;
    try { if (curAct && curAct.Position) pp = { x: num(curAct.Position.x), y: num(curAct.Position.y) }; } catch (eP) { }
    try { if (curAct) pd = num(curAct.Dir) || 1; } catch (eD) { }
    try { if (curAct && typeof tag.isOffGround === "function") offG = !!tag.isOffGround(curAct); } catch (eOg) { }
    if (!pp) { try { if (a.Position) pp = { x: num(a.Position.x), y: num(a.Position.y) }; } catch (eP2) { } }
    if (!pp) return false;
    try { if (a.BuffMgr && typeof a.BuffMgr.Remove === "function") a.BuffMgr.Remove("2207"); } catch (eRm2207) { }
    try { ensureTagTriggers(m, "assist"); } catch (eTt) { }
    try { ensureMaxMpAdd2(m, "assist"); } catch (eMpM) { }
    /* Seat regenerated MP without touching the foreground player's HUD */
    try {
      var capA = -1; try { capA = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eCA) { capA = -1; }
      var snA = null; try { snA = S.mpSnap && S.mpSnap[mpKeyOf(m)]; } catch (eSnA) { snA = null; }
      var wantA = -1;
      if (snA && isFinite(snA.mp) && snA.mp >= 0 && isFinite(snA.at) && snA.at > 0) {
        var dtA = Math.max(0, (nowMs() - snA.at) / 1000);
        wantA = snA.mp + dtA * effectiveMpRate(m);
        if (capA > 0 && wantA > capA) wantA = capA;
      } else if (m.record && isFinite(m.record.mp) && m.record.mp >= 0) {
        wantA = capA > 0 ? Math.min(m.record.mp, capA) : m.record.mp;
      }
      if (wantA >= 0) writeMp(m, wantA, "seat:assist");
    } catch (eMpA) { }
    try { syncTryoutBuffsForActor(a); } catch (eTry) { }
    try { applyOffFieldCds(m, "assist"); } catch (eCd) { }
    try { applyShieldAndJinOnEnter(m, false, true); } catch (eSh) { }
    try {
      if (isFinite(m.shield) && m.shield > 0) a.Attr.SetShield(f2(m.shield));
    } catch (eShS) { }
    var ctx = { x: pp.x, y: pp.y, dir: pd || 1, offGround: offG, fromActor: curAct, entryAction: "dash_attack" };
    var ok = tag.beginAssist(m, battle, ctx);
    if (ok) {
      try { refreshShieldVfxOnActor(a); } catch (eShV2) { }
    }
    log("assist call slot=" + m.idx + " id=" + m.id + " ok=" + (ok ? 1 : 0) + " why=" + whyStr);
    return ok;
  }

  /* ------------------------------------------------------------ S4 skills */
  function snapshotSkills(battle) {
    try {
      var bj = BJ.Instance; if (!bj) return;
      var fes = bj.GetFesActor ? bj.GetFesActor() : null;
      if (!fes || !fes.skills) { log("snapshotSkills skip reason=no-fes"); return; }
      var out = [];
      for (var i = 0; i < fes.skills.length; i++) {
        var s = fes.skills[i];
        out.push({ id: num(s.id), fromActorId: num(s.fromActorId), level: num(s.level) });
      }
      S.skills = out;
      log("snapshotSkills n=" + out.length + " ids=" + out.map(function (x) { return x.id; }).join(","));
    } catch (e) { log("snapshotSkills fail " + e); }
  }
  function cloneSkills(arr) {
    var out = [];
    if (!arr) return out;
    for (var i = 0; i < arr.length; i++) {
      var s = arr[i]; if (!s) continue;
      out.push({ id: num(s.id), fromActorId: num(s.fromActorId), level: num(s.level) });
    }
    return out;
  }
  function applySkills(m, why) {
    try {
      var bj = BJ.Instance; if (!bj) return false;
      if ((isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) && m && m.fesActor) {
        var skTry = m.fesActor.skills || [];
        if (txGuardOn() && S.roomTx) { txLog("heavy skip why=room-tx what=teacher slot=" + m.idx); }
        else { bj.applyTeacherSkillToPlayer(m.actor, { skills: skTry }); }
        try { m.actor.SkillMgr.MarkSkillChainNeedRebuild(); } catch (e0) { }
        log("applySkills " + (isBossRushSquad() ? "bossrush" : (isChallengeSquad() ? "challenge" : "tryout")) + " id=" + m.id + " n=" + skTry.length + " why=" + why);
        return true;
      }
      var sk = (m.skills && m.skills.length) ? m.skills : S.skills;
      if (!sk || !sk.length) { log("applySkills skip id=" + m.id + " reason=empty"); return false; }
      if (txGuardOn() && S.roomTx) { txLog("heavy skip why=room-tx what=teacher slot=" + m.idx); }
      else { bj.applyTeacherSkillToPlayer(m.actor, { skills: sk }); }
      try { m.actor.SkillMgr.MarkSkillChainNeedRebuild(); } catch (e) { }
      log("applySkills id=" + m.id + " n=" + sk.length + " why=" + why);
      return true;
    } catch (e) { log("applySkills fail id=" + m.id + " " + e); return false; }
  }

  /* -------------------------------------------------- F1: per-member state
   * Swapping the projection alone is NOT enough: the trigger nodes (Talent / TalentInherit /
   * Potential / Bless) live on the *player* (ActorBase.TriggerMgr) and are ADDITIVE across
   * rooms (t14 finding), so after a swap the on-screen passives are still the previous
   * hero's, and the HP/MP caps are still computed from the previous hero's baseAttrs.
   * Fixed order: triggers -> attr refresh -> (first time only) full HP.
   * Evidence base: BattleJs.js@13878 AddSelfPlayerTriggersFromFesActor(fes,t=!0,a=!0);
   *                BattleUtils.js@2514 PlayerRefreshAttrFromFesActor(pl,fes)  (errors online).
   */
  function rebindPlayerState(m, why, skipTriggers) {
    try { refreshBump("rebind"); } catch (eRB2) { }
    if (!m || !m.actor) return;
    var a = m.actor, bj = BJ.Instance, t0 = -1;
    try { t0 = a.TriggerMgr ? (a.TriggerMgr.TriggerNodes ? a.TriggerMgr.TriggerNodes.Count : -1) : -1; } catch (e) { }
    try {
      if (!skipTriggers && why !== "proj-rebind" && bj && bj.AddSelfPlayerTriggersFromFesActor && m.fesActor) bj.AddPlayerTriggersFromFesActor(a, m.fesActor);   /* 0.6.1: per-actor, not PlayerSelf */
    } catch (e) { log("triggers rebind fail id=" + m.id + " why=" + why + " " + e); }
    /* P0-4: 18:0x evidence -- after a stolen projection the old code refreshed attributes from
     * whatever fesActor was current and turned a 1240 ceiling into 12400.  Attributes are only
     * derived on a real activation; a proj-rebind keeps the values the member already has. */
    if (m.actorIdMismatch) {
      log("rebind src=member skip-attr=1 reason=actor-id-mismatch id=" + m.id);
    } else if (why === "proj-rebind") {
      log("rebind src=member skip-attr=1 why=proj-rebind id=" + m.id);
    } else {
      try {
        if (why === "room" || why === "deferred") refreshGuarded(m, a, m.fesActor, "rebind:" + why);
        else {
          var bjsm = BUJS();
          if (bjsm && bjsm.PlayerRefreshAttrFromFesActor && m.fesActor) bjsm.PlayerRefreshAttrFromFesActor(a, m.fesActor);
          try { if (S.sharedRes && !S.__applyingSharedRes) applySharedResToMember(m, "rebind:" + (why || "-")); } catch (eSrRb) { }
        }
      } catch (e) { log("attr refresh fail id=" + m.id + " why=" + why + " " + e); }
    }
    var hp = NaN, hpm = NaN, fresh = false;
    /* HP normalisation happens EXACTLY ONCE per member, when it is first generated in this run;
     * every later activation restores the recorded value instead (S2: 2548 -> 12400 regression). */
    if (m.reuseSrc === "self" || m.reuseSrc === "actorList") m.hpInitialized = 1;   /* they never left the field */
    /* 0.4.21: normalising to full is what made the squad look invincible on device
     * (activate no-write showed hp 264 -> 9400).  Two extra gates: once per member per run,
     * and never for a member that has already taken damage. */
    var dmgNow = 0;
    try { dmgNow = (fp(a.Attr.HP) > 0 && fp(a.Attr.HP) < fp(a.Attr.MaxHp) - 1) ? 1 : 0; } catch (eDmg) { }
    if (m.normOnce) {
      log("normalize skip reason=already id=" + m.id + " hp=" + fmtHp(a) + " why=" + why);
    } else if (dmgNow) {
      m.normOnce = 1; m.hpInitialized = 1;
      log("normalize skip reason=damaged id=" + m.id + " hp=" + fmtHp(a) + " why=" + why);
    } else if (S.inActivate) {
      log("normalize skip reason=switch id=" + m.id + " hp=" + fmtHp(a) + " why=" + why);
    } else if (!m.dead && !m.hpInitialized && m.reuseSrc !== "self" && m.reuseSrc !== "actorList") {
      try { a.Attr.SetHPToMax(); m.hpInitialized = 1; fresh = true; } catch (e) { }
      m.normOnce = 1;
      log("normalize once id=" + m.id + " hp=" + fmtHp(a) + " why=" + why);
    } else {
      log("normalize skip reason=room-kept id=" + m.id + " why=" + why);
    }
    var recHp = (m.record && isFinite(m.record.hp)) ? m.record.hp : (m.hp);
    if (why !== "room" && why !== "deferred" && !m.dead && isFinite(recHp) && recHp > 0) {
      var wasHp = fp(a.Attr.HP);
      if (Math.abs(wasHp - recHp) > 1) {
        /* clamp back to the recorded value only - never write a bar we did not have */
        try { a.Attr.SetDeadHP(f2(0)); a.Attr.SetHP(f2(recHp)); } catch (eK1) {
          try { a.Attr.SetHP(f2(recHp), 2); } catch (eK2) { log("hp keep EXC id=" + m.id + " | " + eK2); }
        }
        log("hp keep slot=" + m.idx + " id=" + m.id + " rec=" + Math.round(recHp) + " was=" + Math.round(wasHp) + " now=" + Math.round(fp(a.Attr.HP)) + " why=activate:" + why);
      }
    }
    log("activate hp=" + fmtHp(a) + " recorded=" + (isFinite(recHp) ? recHp.toFixed(0) : "?") + " id=" + m.id);
    try { log("hp diag slot=" + m.idx + " id=" + m.id + " hp=" + fp(a.Attr.HP).toFixed(0) + " max=" + fp(a.Attr.MaxHp).toFixed(0) + " dead=" + (m.dead ? 1 : 0) + " hpRec=" + (isFinite(recHp) ? recHp.toFixed(0) : "?")); } catch (eHD) { }
    try { hp = fp(a.Attr.HP); hpm = fp(a.Attr.MaxHp); } catch (e) { }
    var t1 = -1;
    try { t1 = a.TriggerMgr ? (a.TriggerMgr.TriggerNodes ? a.TriggerMgr.TriggerNodes.Count : -1) : -1; } catch (e) { }
    S.inActivate = 0;
    log("rebind slot=" + m.idx + " id=" + m.id + " why=" + why + " triggers=" + t0 + "->" + t1 +
        " hp=" + hp.toFixed(0) + "/" + hpm.toFixed(0) + " recorded=" + (isFinite(m.maxHp) ? m.maxHp.toFixed(0) : "?") +
        (fresh ? " full=1" : " full=0"));
  }

  /* ------------------------------------------------- F2: adopt server pushes
   * The T3 enter-room packet path (BattleBreedRun.js@9961/@14461) replaces the whole
   * `fesActor` object with a server-side one that may carry NEW potentials/talents/
   * blesses/skills (the "瓒婄帺瓒婂" data direction).  Our member copy never sees those.
   * Before taking the projection back we union them in by id -- add-only, never delete,
   * never overwrite an existing id (that would resurrect a stale level/quality).
   */
  function adoptServerPushes(m, cur) {
    var res = { pot: 0, tal: 0, sk: 0, bl: 0 };
    if (!m || !m.fesActor || !cur || samePtr(cur, m.fesActor)) return res;
    function mergeInto(dst, src) {
      if (!dst || !src || !src.length) return 0;
      var have = {}, i, id, add = 0;
      for (i = 0; i < dst.length; i++) { var d = dst[i]; if (d && d.id !== undefined) have[num(d.id)] = 1; }
      for (i = 0; i < src.length; i++) {
        var s = src[i]; if (!s) continue;
        id = (s.id !== undefined) ? num(s.id) : -1;
        if (id >= 0 && have[id]) continue;
        try { dst.push(s); } catch (e) { continue; }      /* same server object, shape-compatible */
        if (id >= 0) have[id] = 1;
        add++;
      }
      return add;
    }
    try { res.pot = mergeInto(m.fesActor.potentials, cur.potentials); } catch (e) { }
    try { res.tal = mergeInto(m.fesActor.talents, cur.talents); } catch (e) { }
    try { res.sk = mergeInto(m.fesActor.skills, cur.skills); } catch (e) { }
    try { res.bl = mergeInto(m.fesActor.blesses, cur.blesses); } catch (e) { }
    if (res.pot || res.tal || res.sk || res.bl) {
      log("adopt pot=+" + res.pot + " tal=+" + res.tal + " sk=+" + res.sk + " bl=+" + res.bl + " from=server id=" + m.id);
      try { m.skills = cloneSkills(m.fesActor.skills); } catch (e) { }   /* keep member snapshot in sync */
    }
    return res;
  }


  /* ------------------------------------------------------------- S2 death */
  function callOld(fnCtx, oldFn, dead, killer) {
    try {
      if (!oldFn) return;
      if (typeof oldFn === "function") return oldFn.call(fnCtx, dead, killer);
      if (oldFn.Invoke) return oldFn.Invoke(dead, killer);
    } catch (e) { log("callOld fail " + e); }
  }
  function allDead() {
    for (var i = 0; i < S.members.length; i++) if (S.members[i] && !S.members[i].dead) return false;
    return true;
  }
  /* ---------------------------------------------------- S3 death (t46 spec) */
  /* Only the runtime delegate BattleJs.JsPlayerDie is authoritative: BindFuncs binds
   * NotifyPlayerDie to it at creation time, so a prototype patch never reaches C#. */
  function onDie(battle, dead, killer, oldFn, ctx) {
    comboFinish("death");
    if (S.inDie) { log("die reenter skip actor=" + ptr(dead)); return callOld(ctx, oldFn, dead, killer); }
    S.inDie = 1;
    try {
      var st = null; try { st = battle.BattleState; } catch (e) { }
      if (st === CS.GamePlay.BattleState.End) { log("die passthrough reason=battle-end"); return callOld(ctx, oldFn, dead, killer); }
      /* 0.3.8 (P0-2): once the actor is disposed its BaseID/UniqueId throw, so byActor() returns
       * null and the old code fell through to the native lose path ("die passthrough reason=
       * not-squad actor=?").  An unreadable wrapper on this path can only be a member death, so
       * treat it as the active member dying instead of losing the run. */
      var m = byActor(dead);
      if (!m) {
        var idDead = 0; try { idDead = num(dead ? dead.BaseID : 0) || 0; } catch (eId) { idDead = 0; }
        var cma = curMember();
        if (!(idDead > 0) && cma) { m = cma; log("die assume-active slot=" + cma.idx + " id=" + cma.id + " reason=actor-unreadable"); }
      }
      if (!m) {
        var lc = 0; try { lc = S.battle.PlayerObjMgr.ActorList.Count; } catch (eLc) { }
        log("die passthrough reason=not-squad actor=" + ptr(dead) + " list=" + lc + " alive=" + countAliveHeroes() + " slot=" + (curMember() ? curMember().idx : "?"));
        return callOld(ctx, oldFn, dead, killer);
      }
      if (m.dead) { log("die skip slot=" + m.idx + " id=" + m.id + " reason=already-dead"); return; }
      var isSelf = samePlayer(dead, battle.PlayerSelf);
      if (!isSelf && m.idx !== S.active && rescueLingeringFromOhko(m)) return;
      try { m.hp = fp(dead.Attr.HP); } catch (e) { }
      m.dead = true;
      m.alive = false;
      m.deadAtRoom = S.roomKey || "";
      if (!m.deadAtRoom && battle) {
        try { var _kkD1 = roomKeyOf(battle); if (_kkD1 && _kkD1.key) m.deadAtRoom = _kkD1.key; } catch (eD1Rk) { }
      }
      var others = S.members.filter(function (x) { return x && !x.dead && x.actor; }).length;
      var cDie = comboApi();
      if (isSelf && others > 0 && cDie && typeof cDie.beginDeadLinger === "function") prepareDeadLinger(m);
      else if (others > 0) deactivate(m, "dead");
    log("record slot=" + m.idx + " id=" + m.id + " hp=0 alive=false reason=dead");
      log("die slot=" + m.idx + " id=" + m.id + " hp=" + (isFinite(m.hp) ? m.hp.toFixed(1) : "?") +
          " self=" + (isSelf ? 1 : 0) + " aliveLeft=" + others + " switch=" + ((others > 0 && isSelf) ? 1 : 0) +
          " aliveOthers=" + others + " room=" + (m.deadAtRoom || "-"));
      if (others > 0) {
        if (isSelf) {
          var ds = pickDeathSuccessor(m, cDie, true);
          if (ds && ds.member) {
            log("die switch " + m.id + " -> " + ds.member.id + (ds.offField ? " (off-field)" : " (all-on-field takeover)"));
            switchTo(ds.member, "die");
          }
        } else {
          log("die standby slot=" + m.idx + " id=" + m.id + " reason=non-self keeps the field");
        }
        return;
      }
      /* last one standing died */
      log("die all-dead last=" + m.id + " self=" + b(isSelf));
      if (isSelf) {
        var rr = callOld(ctx, oldFn, dead, killer);
        log("lose native trigger=1 src=callOld ret=" + (rr === undefined ? "undefined" : typeof rr));
        return rr;
      }
      log("wipe members=" + S.members.length + " last=" + m.id + " slots=" + S.members.length + " native=1");
      try {
        var utils = req("Manager/TaskUtil") || {};
        var TU = utils.default || utils.TaskUtil || utils;
        if (TU && typeof TU.CheckTask === "function") { TU.CheckTask(); log("lose task check=1"); }
        else log("lose task check=0 reason=no-TaskUtil");
      } catch (eT) { log("lose task check EXC " + eT); }
      try { battle.TriggerBattleLose(); log("lose native trigger=1"); } catch (e) { log("TriggerBattleLose fail " + e); }
      try { var bj = BJ.Instance; if (bj && bj.NotifyBattleLose) bj.NotifyBattleLose(); } catch (e) { }
      try { callOld(ctx, oldFn, dead, killer); log("lose callOld=1"); } catch (e0) { }
      try { var bjw = BJ.Instance; if (bjw && bjw.m_DungeonActiveInfo) log("wipe dungeonInfo=present"); } catch (e) { }
    } catch (e) { log("onDie fail " + e); return callOld(ctx, oldFn, dead, killer); }
    finally { S.inDie = 0; }
  }

  /* ===================== 0.3.0 Bug3: die-time auto switch (doc 搂5.2) =====================
   * Interception point is BattleBreed.prototype.NotifyPlayerDie -- a JS method that only the
   * single-player breed uses (BattleCoopBreed/BattleTeamBreed override it), so online modes are
   * untouched.  We must NOT patch the JsPlayerDie delegate any more: that is a C# delegate whose
   * timing/type we do not control, and it runs *after* the native GetDungeonActiveInfo crash. */
  function nextAliveExcept(m) {
    for (var k = 1; k <= S.members.length; k++) {
      var i = (m.idx + k) % S.members.length, x = S.members[i];
      if (x && x !== m && !x.dead) return x;
    }
    return null;
  }
  function pickDeathSuccessor(m, cApi, requireActor) {
    if (!m || !S.members || !S.members.length) return null;
    var startIdx = (typeof m.idx === "number" && m.idx >= 0) ? m.idx : S.members.indexOf(m);
    if (startIdx < 0) startIdx = 0;
    var nxOff = null, nxAny = null;
    for (var ko = 1; ko <= S.members.length; ko++) {
      var io = (startIdx + ko) % S.members.length, xo = S.members[io];
      if (!xo || xo === m || xo.dead || (requireActor && !xo.actor)) continue;
      if (!nxAny) nxAny = xo;
      var onFieldO = !!(cApi && typeof cApi.isLingering === "function" && cApi.isLingering(xo));
      if (!onFieldO) { nxOff = xo; break; }
    }
    if (nxOff) return { member: nxOff, offField: true };
    return nxAny ? { member: nxAny, offField: false } : null;
  }
  function trySwitchOnDie(dead, killer) {
    var m = null;
    try { m = byActor(dead); } catch (e) { }
    if (!m) { log("die2: passthrough id=" + (dead ? idOf(dead) : "null") + " base=" + (function () { try { return num(dead.BaseID); } catch (e) { return "?"; } })() + " uid=" + (function () { try { return faUid(dead); } catch (e) { return "?"; } })() + " list=" + (function () { try { return num(S.battle.PlayerObjMgr.ActorList.Count); } catch (e) { return "?"; } })() + " alive=" + (function () { try { return countAliveHeroes(); } catch (e) { return "?"; } })() + " reason=not-squad"); return false; }
    if (m.dead) { log("die2: dup slot=" + m.idx + " id=" + m.id); return true; }
    var alive = 0; try { alive = countAliveHeroes(); } catch (eA) { }
    var isSelf = false; try { isSelf = (m === S.activeFallbackSelf) || samePlayer(dead, S.battle.PlayerSelf); } catch (eS) { }
    if (!isSelf && m.idx !== S.active && rescueLingeringFromOhko(m)) return true;
    try { m.hp = 0; } catch (eH) { }
    m.dead = true; m.alive = false; m.deadAtRoom = S.roomKey || "";
    if (!m.deadAtRoom && S.battle) {
      try { var _kkD2 = roomKeyOf(S.battle); if (_kkD2 && _kkD2.key) m.deadAtRoom = _kkD2.key; } catch (eD2Rk) { }
    }
    var others = 0;
    for (var i = 0; i < S.members.length; i++) { var x = S.members[i]; if (x && x !== m && !x.dead) others++; }
    var cDie2 = comboApi();
    if (isSelf && others > 0 && cDie2 && typeof cDie2.beginDeadLinger === "function") prepareDeadLinger(m);
    else if (others > 0) { try { deactivate(m, "dead"); } catch (eD) { } }
    log("record slot=" + m.idx + " id=" + m.id + " hp=0 alive=false reason=dead");
    var doSwitch = (others > 0 && isSelf) ? 1 : 0;
    log("die slot=" + m.idx + " id=" + m.id + " hp=0.0 self=" + (isSelf ? 1 : 0) + " aliveLeft=" + others +
        " switch=" + doSwitch + " aliveOthers=" + others + " room=" + (m.deadAtRoom || "-"));
    log("die2: slot=" + m.idx + " id=" + m.id + " alive=" + alive + " src=notify");
    if (others <= 0) { log("die2: all-dead last=" + m.id + " native=1"); return false; }
    if (!isSelf) { log("die standby slot=" + m.idx + " id=" + m.id + " reason=non-self keeps the field"); return true; }
    var ds2 = pickDeathSuccessor(m, cDie2, false);
    if (!ds2 || !ds2.member) return false;
    var nx = ds2.member;
    log("die switch " + m.id + " -> " + nx.id + (ds2.offField ? " (off-field)" : " (all-on-field takeover)"));
    log("die2: switch " + m.id + " -> " + nx.id);
    return switchTo(nx, "die");
  }
  function rescueLingeringFromOhko(m) {
    try {
      if (!m || m.dead || m.idx === S.active || !m.actor) return false;
      var cProt = comboApi();
      var isLing = !!(cProt && typeof cProt.isLingering === "function" && cProt.isLingering(m));
      if (!isLing) return false;
      var keepHp = Math.max(1, num(m.hp) || (m.st && num(m.st.hp)) || (m.record && num(m.record.hp)) || 1);
      var maxHp = Math.max(keepHp, num(m.maxHp) || (m.st && num(m.st.maxHp)) || keepHp);
      setActorHpExact(m.actor, keepHp);
      m.dead = false; m.alive = true; m.hp = keepHp; m.lastHp = keepHp;
      var stM = stOf(m);
      if (stM) { stM.hp = keepHp; if (maxHp > 0 && !(stM.maxHp > 0)) stM.maxHp = maxHp; stM.at = nowMs(); }
      if (m.record) { m.record.hp = keepHp; m.record.alive = true; }
      try { if (typeof cProt.reclaim === "function") cProt.reclaim(m, "ohko-protect"); } catch (eRc) { }
      try { deactivate(m, "ohko-protect"); } catch (eDe) { }
      log("die blocked reason=non-self-ohko-protect slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(keepHp));
      return true;
    } catch (eR) { return false; }
  }
  function applyBossKillRecoveryToBenched(inst, battle, deadBoss) {
    try {
      if (!G.__lsSquadOwns || !S.members || S.members.length <= 1) return 0;
      var decRate = Number(inst && inst.HeatStatus ? inst.HeatStatus.BosskillRecoverHpDecRate : 0) || 0;
      var heatMult = Math.max(0, 1 - 1e-4 * decRate);
      var forbidHeal = false;
      try {
        var bbr = breedRunInst();
        if (!bbr) {
          try {
            var bm0 = req("GamePlay/BattleBreedRun/BattleBreedRun") || req("GamePlay/BattleBreedRun/BattleBreedRunBase");
            var BC0 = bm0 && (bm0.default || bm0.BattleBreedRun || bm0.BattleBreedRunBase || bm0);
            bbr = (BC0 && (BC0.SilentInstance || BC0.Instance)) || null;
          } catch (eB0) { }
        }
        var cuMod = req("GamePlay/Battle/ContractUtil");
        var CU = cuMod && (cuMod.ContractUtil || cuMod.default || cuMod);
        var spInfo = bbr && bbr.enterData && bbr.enterData.dungeon && bbr.enterData.dungeon.buffInfo && bbr.enterData.dungeon.buffInfo.specialEffectInfo;
        if (CU && typeof CU.CheckHaveForbidHPRecover === "function" && spInfo) {
          forbidHeal = !!CU.CheckHaveForbidHPRecover(spInfo);
        }
      } catch (eFb) { }
      var EA = (CS && CS.EAttrType) ? CS.EAttrType : null;
      var recAttr = (EA && EA.DungeonBossHpRecovery !== undefined) ? EA.DungeonBossHpRecovery : 110;
      var afu = (CS && CS.JsPort && CS.JsPort.ActorFuncUtils) ? CS.JsPort.ActorFuncUtils : null;
      var count = 0;
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m || m.dead || m.idx === S.active || !m.actor || !m.actor.Attr) continue;
        var a = m.actor;
        try { if (a.Attr.IsHPZero) continue; } catch (eZ) { }
        try {
          if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") {
            a.BuffMgr.AddBuff("BattleWinProtect", f2(999), f2(9), 1, a);
          }
        } catch (eBwp) { }
        if (forbidHeal || !(heatMult > 0)) continue;
        var hp0 = fp(a.Attr.HP); if (!isFinite(hp0)) hp0 = num(m.hp) || 0;
        var maxHp0 = fp(a.Attr.MaxHp) || fp(a.Attr.MaxHP) || num(m.maxHp) || 0;
        if (!(hp0 > 0) || !(maxHp0 > 0) || hp0 >= maxHp0) continue;
        if (afu && typeof afu.BreedRestoreHPOnBossKill === "function") {
          try { afu.BreedRestoreHPOnBossKill(a, decRate); } catch (eBrH) { }
        }
        var hp1 = fp(a.Attr.HP); if (!isFinite(hp1)) hp1 = hp0;
        if (hp1 <= hp0 + 0.5) {
          var recRate = 0;
          try {
            if (a.Attr.FinalAttr && typeof a.Attr.FinalAttr.get_Item === "function") {
              var rv = fp(a.Attr.FinalAttr.get_Item(recAttr));
              if (isFinite(rv) && rv > 0) recRate = rv;
            }
          } catch (eRr) { }
          if (!(recRate > 0) && m.fesActor) {
            try {
              var FA = FAUtil();
              if (FA && typeof FA.GetFesActorAttrByType === "function") {
                var frv = Number(FA.GetFesActorAttrByType(m.fesActor, 110, true)) || Number(FA.GetFesActorAttrByType(m.fesActor, 110, false)) || 0;
                if (isFinite(frv) && frv > 0) recRate = frv;
              }
            } catch (eFaR) { }
          }
          if (recRate > 0) {
            var addHp = (recRate <= 1.01 ? (maxHp0 * recRate) : recRate) * heatMult;
            var wantHp = Math.min(maxHp0, hp0 + addHp);
            if (wantHp > hp0 + 0.5) {
              setActorHpExact(a, wantHp);
              hp1 = fp(a.Attr.HP); if (!isFinite(hp1) || hp1 <= hp0) hp1 = wantHp;
            }
          }
        }
        if (hp1 > hp0 + 0.5) {
          m.hp = hp1; m.lastHp = hp1;
          var stM = stOf(m);
          if (stM) { stM.hp = hp1; if (maxHp0 > 0 && !(stM.maxHp > 0)) stM.maxHp = maxHp0; stM.at = nowMs(); }
          if (m.record) { m.record.hp = hp1; m.record.alive = true; }
          else { m.record = { hp: hp1, maxHp: maxHp0, alive: true }; }
          try { syncMemberLiveHpRatioToFes(m); } catch (eSr) { }
          log("record slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hp1) + "/" + Math.round(maxHp0) + " reason=boss-kill-heal");
          S.reviveGraceFrame = S.frames | 0;
          count++;
          log("boss kill recover slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hp0) + "->" + Math.round(hp1) + " max=" + Math.round(maxHp0) + " decRate=" + decRate);
        }
      }
      if (count > 0) {
        try {
          var bbr2 = breedRunInst();
          if (bbr2 && bbr2.dungeon) persistActiveRun(bbr2.dungeon, S.members.map(function (x) { return x.id; }));
        } catch (ePs) { }
      }
      return count;
    } catch (eBkRec) { log("boss kill recover EXC " + eBkRec); return 0; }
  }
  function installNotifyDieHook() {
    if (S.die2Hook) return;
    try {
      var mod = req("GamePlay/Battle/BattleBreed");
      var BB = mod && (mod.default || mod);
      var proto = BB && BB.prototype;
      if (!proto || typeof proto.NotifyPlayerDie !== "function") { log("death2 hook: BattleBreed not reachable"); return; }
      if (proto.__lsSquadDie2) { S.die2Hook = 1; return; }
      var orig = proto.NotifyPlayerDie;
      proto.NotifyPlayerDie = function (dead, killer) {
        var B = this && this.Battle;
        var isBossKillPre = false;
        try {
          var preEnd = (CS && CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.End !== undefined)
            ? num(CS.GamePlay.BattleState.End) : 4;
          if (dead && dead.TagMgr && typeof dead.TagMgr.HasTag === "function" &&
              dead.TagMgr.HasTag("FinalBoss") && B && num(B.BattleState) !== preEnd) {
            isBossKillPre = true;
          }
        } catch (eBkp) { }
        try {
          var dd = dead;
          if (!dd) { try { dd = B && B.PlayerSelf; } catch (eD0) { } }
          var isHero = false;
          try {
            isHero = !!dd && (samePlayer(dd, B && B.PlayerSelf) || !!byActor(dd)
              || (num(dd.PlayerObjType) === num(CS.GamePlay.PlayerObjType.MainHero) && samePtr(dd.RootCaster, dd)));
          } catch (e0) { }
          var isNonHeroDead = isBossKillPre || (function () {
            try {
              return !!(dd && dd.PlayerObjType !== undefined && CS && CS.GamePlay && CS.GamePlay.PlayerObjType &&
                CS.GamePlay.PlayerObjType.MainHero !== undefined &&
                num(dd.PlayerObjType) !== num(CS.GamePlay.PlayerObjType.MainHero));
            } catch (eNh) { return false; }
          })();
          if (!isHero && !isNonHeroDead && curMember() && !byActor(dd)) { isHero = true; log("death2 assume-active slot=" + curMember().idx); }
          if (isHero) {
            var alive = 0, list = B && B.PlayerObjMgr && B.PlayerObjMgr.ActorList;
            if (list) { for (var i = 0; i < list.Count; i++) { try { if (isLiveHero(list.get_Item(i))) alive++; } catch (e1) { } } }
            if (alive > 0 && trySwitchOnDie(dd, killer)) return;
          }
        } catch (e2) { log("die2 pre EXC " + e2); }
        var origRet = undefined;
        try { origRet = orig.call(this, dead, killer); }
        catch (e3) {
          log("die2 orig EXC " + e3);
          try { this.Battle.TriggerBattleLose(); } catch (e4) { }
          try { this.NotifyBattleLose(); } catch (e5) { }
        }
        try {
          if (isBossKillPre && G.__lsSquadOwns && B) {
            var endEnum = (CS && CS.GamePlay && CS.GamePlay.BattleState && CS.GamePlay.BattleState.End !== undefined)
              ? num(CS.GamePlay.BattleState.End) : 4;
            if (num(B.BattleState) === endEnum) {
              applyBossKillRecoveryToBenched(this, B, dead);
            }
          }
        } catch (eBkPost) { log("die2 post boss recover EXC " + eBkPost); }
        return origRet;
      };
      proto.__lsSquadDie2 = 1;
      S.die2Hook = 1;
      log("death hook: NotifyPlayerDie overridden (BattleBreed.prototype, orig=" + typeof orig + ")");
    } catch (e) { log("death2 hook EXC " + e); }
    installPerfectPassHook();
  }
  function resetRoomBehit() {
    S.roomAnyBehit = false;
    S.roomBehitBase = {};
    try {
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (m && m.actor && m.actor.Statistics) {
          S.roomBehitBase[m.idx] = num(m.actor.Statistics.BehitTimes) || 0;
        }
      }
    } catch (e) { }
  }
  function sampleRoomBehit() {
    try {
      if (!S.members || !S.members.length) return 0;
      S.roomBehitBase = S.roomBehitBase || {};
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m || !m.actor || !m.actor.Statistics) continue;
        var bt = num(m.actor.Statistics.BehitTimes) || 0;
        if (S.roomBehitBase[m.idx] === undefined) {
          S.roomBehitBase[m.idx] = bt;
        } else if (bt < S.roomBehitBase[m.idx]) {
          S.roomBehitBase[m.idx] = bt;
          if (bt > 0) S.roomAnyBehit = true;
        } else if (bt > S.roomBehitBase[m.idx]) {
          S.roomAnyBehit = true;
        }
      }
      return S.roomAnyBehit ? 1 : 0;
    } catch (e) { return 0; }
  }
  var ULTRA_KILL_BUFF_ID = "player_ultra_kill_success";
  function captureUltraKillBuff(extraActors) {
    try {
      var list = [];
      if (extraActors && extraActors.length) {
        for (var ei = 0; ei < extraActors.length; ei++) {
          if (extraActors[ei]) list.push(extraActors[ei]);
        }
      }
      if (S.members && S.members.length) {
        for (var mi = 0; mi < S.members.length; mi++) {
          var ma = S.members[mi] && S.members[mi].actor;
          if (ma) list.push(ma);
        }
      }
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        if (!a || !a.BuffMgr || typeof a.BuffMgr.Find !== "function") continue;
        var bf = null;
        try { bf = a.BuffMgr.Find(ULTRA_KILL_BUFF_ID); } catch (eF) { bf = null; }
        if (!bf || !isBuffAlive(bf)) continue;
        var str = 1;
        try { str = fp(bf.Strength); } catch (eS) { str = 1; }
        if (!isFinite(str) || str <= 0) str = 1;
        var rec = { str: str, atMs: nowMs() };
        if (!S.ultraKillVictory || str > S.ultraKillVictory.str) {
          S.ultraKillVictory = rec;
        }
        return S.ultraKillVictory;
      }
    } catch (eUkC) { }
    return null;
  }
  function installPerfectPassHook() {
    if (S.perfectHook) return;
    try {
      var mod = req("GamePlay/Battle/BattleBreed");
      var BB = mod && (mod.default || mod);
      var proto = BB && BB.prototype;
      if (!proto || typeof proto.NotifyBattleWin !== "function") return;
      if (proto.__lsSquadPerfect) { S.perfectHook = 1; return; }
      var origWin = proto.NotifyBattleWin;
      proto.NotifyBattleWin = function () {
        try { sampleRoomBehit(); } catch (eB) { }
        try { captureUltraKillBuff(null); } catch (eUk1) { }
        var out = origWin.apply(this, arguments);
        try {
          if (S.members && S.members.length > 0 && S.roomAnyBehit) {
            this.StagePerfectPass = false;
            try { if (typeof this.IsBossStage === "function" && this.IsBossStage()) this.BossKillPerfect = false; } catch (eBs) { }
            log("perfect pass cleared reason=squad-behit");
          }
        } catch (eP) { }
        try { captureUltraKillBuff(null); } catch (eUk2) { }
        return out;
      };
      proto.__lsSquadPerfect = 1;
      S.perfectHook = 1;
      log("perfect hook: NotifyBattleWin overridden");
    } catch (e) { log("perfect hook EXC " + e); }
  }
  var ONE_HIT_SHIELD_BUFF_IDS = ["86121", "83621", "83791"];
  var FOG_CARRY_BUFF_IDS = ["80131", "80131_new"];
  var VFX_REFRESH_SHIELD_BUFF_IDS = ["86121", "83621", "83791", "27011", "22231", "72041", "rc_2206", "hz_HP_Aurora", "hz_HP_Aurora2", "pt_shield", "pt_shield_nostop", "pt_weapon_A", "pt_weapon_AEX", "pt_weapon_B", "pt_weapon_BEX", "pt_weapon_C", "pt_weapon_CEX", "icey_shield", "icey_shield_once", "1106_cells", "2206_cells_blocking", "cells_dead_buff", "cells_hover", "cells_skillB", "hb_ActionReplace2", "rg_hpToMp"];
  function isBuffAlive(bf) {
    if (!bf) return false;
    try { if (bf.Destroyed) return false; } catch (e1) { }
    try { if (typeof bf.IsEnded === "function" && bf.IsEnded()) return false; } catch (e2) { }
    return true;
  }
  function resetSquadCombatCarryOnRoom() {
    S.squadOneHitShield = { seen: {}, consumed: {}, pending: {} };
    S.squadFogCarry = { battlePtr: S.battle || null, pending: {} };
    S.ultraKillVictory = null;
    S.__offFieldLastMs = 0;
    if (S.members && S.members.length) {
      for (var rci = 0; rci < S.members.length; rci++) {
        var rcm = S.members[rci];
        if (!rcm) continue;
        rcm.offFieldElapsedSec = 0;
        rcm.offFieldTrigCd = null;
        rcm.offFieldAcd = null;
      }
    }
    var jt = S.jinTime;
    if (jt) {
      jt.active = false;
      jt.untilMs = 0;
      jt.pending = null;
      jt.cdUntilMs = 0;
      jt.lastSuccTimes = 0;
    }
    if (S.squadCombo) {
      S.squadCombo.panelCache = null;
      S.squadCombo.uiActorPtr = "";
    }
  }
  function oneHitShieldState() {
    if (!S.squadOneHitShield || S.squadOneHitShield.battlePtr !== S.battle) {
      S.squadOneHitShield = { battlePtr: S.battle || null, seen: {}, consumed: {}, pending: {} };
    }
    return S.squadOneHitShield;
  }
  function fogCarryState() {
    if (!S.squadFogCarry || S.squadFogCarry.battlePtr !== S.battle) {
      S.squadFogCarry = { battlePtr: S.battle || null, pending: {} };
    }
    return S.squadFogCarry;
  }
  function stopShieldVfxOnActor(a, m) {
    if (!a || !a.BuffMgr || typeof a.BuffMgr.Find !== "function") return 0;
    var n = 0, ids = [];
    for (var i = 0; i < VFX_REFRESH_SHIELD_BUFF_IDS.length; i++) {
      try {
        var bid = VFX_REFRESH_SHIELD_BUFF_IDS[i];
        var bf = a.BuffMgr.Find(bid);
        if (isBuffAlive(bf) && typeof bf.ForceStopEffect === "function") {
          bf.ForceStopEffect();
          n++;
          ids.push(bid);
        }
      } catch (e) { }
    }
    if (n > 0) log("shield vfx stop slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : idOf(a)) + " ids=[" + ids.join(",") + "]");
    return n;
  }
  function refreshShieldVfxOnActor(a) {
    if (!a || !a.BuffMgr || typeof a.BuffMgr.Find !== "function") return 0;
    var n = 0;
    for (var i = 0; i < VFX_REFRESH_SHIELD_BUFF_IDS.length; i++) {
      try {
        var bf = a.BuffMgr.Find(VFX_REFRESH_SHIELD_BUFF_IDS[i]);
        if (isBuffAlive(bf) && typeof bf.ForceRestartEffect === "function") {
          bf.ForceRestartEffect();
          n++;
        }
      } catch (e) { }
    }
    return n;
  }
  function stripOneHitShieldFromOthers(bid, keepActor) {
    if (!S.members || !S.members.length) return 0;
    var rm = 0;
    for (var i = 0; i < S.members.length; i++) {
      var mi = S.members[i];
      if (!mi || !mi.actor || mi.actor === keepActor || !mi.actor.BuffMgr) continue;
      try {
        if (mi.actor.BuffMgr.Find && mi.actor.BuffMgr.Find(bid) && typeof mi.actor.BuffMgr.Remove === "function") {
          mi.actor.BuffMgr.Remove(bid);
          rm++;
        }
      } catch (e) { }
    }
    return rm;
  }
  function syncMemberSpecialRoomTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      var seList = bi && bi.specialEffectInfo;
      if (!seList || typeof seList.length !== "number" || !seList.length) return 0;
      var X = xlsx();
      var secConf = X && X.DungeonSpecialEffectConf;
      var fnConf = X && X.BreedDungeonFunctionConf;
      if (!secConf || typeof secConf.Get !== "function" || !fnConf || typeof fnConf.Get !== "function") return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var spSrc = PTM && PTM.SpecicalRoom !== undefined ? PTM.SpecicalRoom : null;
      if (spSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var tm = m.actor.TriggerMgr, added = 0;
      var addTriggersFromConf = function (confObj) {
        if (!confObj || !confObj.functions) return;
        for (var fi = 0; fi < confObj.functions.length; fi++) {
          var fc = fnConf.Get(confObj.functions[fi], 3);
          var trigs = fc && fc.trigger && fc.trigger.triggers;
          if (!trigs || !trigs.length) continue;
          for (var ti = 0; ti < trigs.length; ti++) {
            var tr = trigs[ti];
            var tid = tr ? num(tr.id) : 0;
            if (!(tid > 0)) continue;
            if (typeof tm.FindTrigger === "function" && tm.FindTrigger(tid, true)) continue;
            var nd = PT.NewTriggerNode(tid, num(tr.level || 1));
            if (!nd) continue;
            nd.Source = spSrc;
            if (typeof tm.AddTriggerNode === "function") {
              tm.AddTriggerNode(nd);
              added++;
              if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
                try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
              }
            }
          }
        }
      };
      for (var si = 0; si < seList.length; si++) {
        var row = seList[si];
        if (!row) continue;
        if (!row.conditionFinished && num(row.conditionId) > 0) {
          addTriggersFromConf(secConf.Get(row.conditionId));
        }
        if (num(row.buffId) > 0) {
          addTriggersFromConf(secConf.Get(row.buffId));
        }
      }
      if (added > 0) log("specroom trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " +" + added);
      return added;
    } catch (eSp) { return 0; }
  }
  function jinTimeState() {
    var jt = S.jinTime;
    if (!jt || jt.battlePtr !== S.battle) {
      jt = S.jinTime = {
        battlePtr: S.battle || null,
        active: false,
        untilMs: 0,
        str50: 1,
        stk50: 1,
        lifeStr: 1,
        lifeStk: 1,
        lastSuccTimes: 0,
        cdUntilMs: 0,
        cdDurSec: 10,
        pending: null,
        hostIdx: -1
      };
    }
    return jt;
  }
  function findJinMember() {
    if (!S.members || !S.members.length) return null;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || !m.actor) continue;
      if (m.id === 100201) return m;
      try {
        if (m.actor.TriggerMgr && typeof m.actor.TriggerMgr.FindTrigger === "function" && m.actor.TriggerMgr.FindTrigger(50451, true)) {
          return m;
        }
      } catch (e) { }
    }
    return null;
  }
  function readJinCdSpec(tn) {
    var cd = 0;
    if (!tn) return 10;
    try { cd = Math.max(fp(tn.LastCDMax) || 0, fp(tn.LastHilightCDMax) || 0); } catch (e) { cd = 0; }
    if (!(cd > 0.1)) {
      try {
        if (tn.Conf && tn.Conf.BaseValues && tn.Conf.BaseValues.length > 1) {
          var v1 = fp(tn.Conf.BaseValues.get_Item ? tn.Conf.BaseValues.get_Item(1) : tn.Conf.BaseValues[1]);
          if (isFinite(v1) && v1 > 0.1) cd = v1;
        }
      } catch (e2) { }
    }
    return (isFinite(cd) && cd > 0.1) ? cd : 10;
  }
  var OFF_FIELD_ACD_KEYS = ["super_burst"];
  function readTriggerNodeCd(tn) {
    if (!tn) return null;
    try {
      var hi = fp(tn.HilightCDRemain);
      var cd = fp(tn.CDRemain);
      if (isFinite(hi) || isFinite(cd)) {
        var hiV = isFinite(hi) && hi > 0 ? hi : 0;
        var cdV = isFinite(cd) && cd > 0 ? cd : 0;
        var hiMax = 0, cdMax = 0;
        try { hiMax = fp(tn.LastHilightCDMax); if (!isFinite(hiMax) || hiMax < 0) hiMax = 0; } catch (eHm) { hiMax = 0; }
        try { cdMax = fp(tn.LastCDMax); if (!isFinite(cdMax) || cdMax < 0) cdMax = 0; } catch (eCm) { cdMax = 0; }
        return { prop: "CDRemain", hi: hiV, hiMax: hiMax, cd: cdV, cdMax: cdMax, val: hiV + cdV };
      }
    } catch (eR) { }
    return null;
  }
  function writeTriggerNodeCd(tn, nextHi, hiMax, nextCd, cdMax) {
    if (!tn) return false;
    var nh = nextHi > 0 ? nextHi : 0;
    var nc = nextCd > 0 ? nextCd : 0;
    var hm = (hiMax > nh) ? hiMax : nh;
    var cm = (cdMax > nc) ? cdMax : nc;
    var directOk = false;
    try {
      tn.HilightCDRemain = f2(nh);
      tn.CDRemain = f2(nc);
      if (hm > 0) try { tn.LastHilightCDMax = f2(hm); } catch (eHmW) { }
      if (cm > 0) try { tn.LastCDMax = f2(cm); } catch (eCmW) { }
      var rb = readTriggerNodeCd(tn);
      if (rb && Math.abs(rb.hi - nh) < 0.08 && Math.abs(rb.cd - nc) < 0.08) directOk = true;
    } catch (eW) { directOk = false; }
    if (directOk) return true;
    if (typeof tn.SetCD === "function") {
      try {
        tn.SetCD(f2(nh), f2(hm), f2(nc), f2(cm));
        return true;
      } catch (eS4) { }
      try {
        tn.SetCD(f2(nh), f2(nc));
        return true;
      } catch (eS2) { }
    }
    return false;
  }
  function collectAllTriggerNodes(a) {
    var out = [];
    if (!a || !a.TriggerMgr) return out;
    var tm = a.TriggerMgr;
    var seen = {};
    function pushNode(tn) {
      if (!tn) return;
      var id = 0;
      try { id = num(tn.Id) | 0; } catch (eId) { id = 0; }
      var key = id > 0 ? String(id) : ptr(tn);
      if (!key || seen[key]) return;
      seen[key] = 1;
      out.push(tn);
    }
    if (typeof tm.GetAllTriggers === "function") {
      try {
        var all = tm.GetAllTriggers(true);
        if (all) {
          var acnt = num(all.Count) | 0;
          for (var ai = 0; ai < acnt; ai++) {
            try { pushNode(all.get_Item(ai)); } catch (eAi) { }
          }
          if (out.length) return out;
        }
      } catch (eAll) { }
    }
    if (typeof tm.FindTriggersBySource !== "function") return out;
    var srcs = [];
    var E = CS && CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
    if (E) {
      var names = ["None", "Talent", "TalentInherit", "Potential", "Bless", "RoomBuff", "San", "Burst"];
      for (var ni = 0; ni < names.length; ni++) {
        if (E[names[ni]] !== undefined && srcs.indexOf(E[names[ni]]) < 0) srcs.push(E[names[ni]]);
      }
    }
    for (var si = 0; si <= 12; si++) {
      if (srcs.indexOf(si) < 0) srcs.push(si);
    }
    for (var i = 0; i < srcs.length; i++) {
      var list = null;
      try { list = tm.FindTriggersBySource(srcs[i], true); } catch (eS) { list = null; }
      if (!list) continue;
      var cnt = 0;
      try { cnt = num(list.Count) | 0; } catch (eC) { cnt = 0; }
      for (var j = 0; j < cnt; j++) {
        try { pushNode(list.get_Item(j)); } catch (eI) { }
      }
    }
    return out;
  }
  function captureOffFieldCds(m, why) {
    if (!m || !m.actor || m.dead || why === "dead" || why === "dead-end") return 0;
    var a = m.actor;
    m.offFieldElapsedSec = 0;
    var trigMap = {};
    var acdMap = {};
    var trigDiag = [];
    var acdDiag = [];
    var nodes = collectAllTriggerNodes(a);
    for (var i = 0; i < nodes.length; i++) {
      var tn = nodes[i];
      if (!tn) continue;
      var id = 0;
      try { id = num(tn.Id) | 0; } catch (eId) { id = 0; }
      var info = readTriggerNodeCd(tn);
      if (info && info.val > 0.05) {
        var key = id > 0 ? String(id) : ptr(tn);
        trigMap[key] = { node: tn, hi: info.hi, hiMax: info.hiMax, cd: info.cd, cdMax: info.cdMax, val: info.val };
        if (trigDiag.length < 8) trigDiag.push(key + "=" + info.cd.toFixed(1) + (info.hi > 0.05 ? ("+h" + info.hi.toFixed(1)) : "") + "/" + info.cdMax.toFixed(1));
      }
    }
    if (a.ActionCountDown && typeof a.ActionCountDown.GetCountDown === "function") {
      var scannedAcd = false;
      try {
        var acdCnt = num(a.ActionCountDown.Count) | 0;
        if (acdCnt > 0 && typeof a.ActionCountDown.get_Item === "function") {
          scannedAcd = true;
          for (var ci = 0; ci < acdCnt; ci++) {
            var it = a.ActionCountDown.get_Item(ci);
            if (!it) continue;
            var ik = it.ID ? String(it.ID) : "";
            var iv = fp(it.Time);
            if (ik && isFinite(iv) && iv > 0.05) {
              acdMap[ik] = iv;
              if (acdDiag.length < 8) acdDiag.push(ik + "=" + iv.toFixed(1));
            }
          }
        }
      } catch (eScA) { scannedAcd = false; }
      if (!scannedAcd) {
        for (var ai = 0; ai < OFF_FIELD_ACD_KEYS.length; ai++) {
          var ak = OFF_FIELD_ACD_KEYS[ai];
          try {
            var av = fp(a.ActionCountDown.GetCountDown(ak));
            if (isFinite(av) && av > 0.05) {
              acdMap[ak] = av;
              if (acdDiag.length < 8) acdDiag.push(ak + "=" + av.toFixed(1));
            }
          } catch (eAc) { }
        }
      }
    }
    m.offFieldTrigCd = trigMap;
    m.offFieldAcd = acdMap;
    if (why !== "roster" && trigDiag.length) {
      log("offcd capture slot=" + m.idx + " id=" + m.id + " why=" + (why || "-") +
          " trig=[" + trigDiag.join(",") + "]" +
          (acdDiag.length ? (" acd=[" + acdDiag.join(",") + "]") : ""));
    }
    return trigDiag.length + acdDiag.length;
  }
  function isBattlePausedForPerf() {
    try {
      if (S.__dbmCache === undefined) {
        try { S.__dbmCache = req("DataBinding") || null; } catch (eD0) { S.__dbmCache = null; }
      }
      var DB = S.__dbmCache && S.__dbmCache.DB;
      return !!(DB && DB.Battle && DB.Battle.Pause && DB.Battle.Pause.Value);
    } catch (ePz) { return false; }
  }
  function offFieldCdTick(battle) {
    try {
      var now = nowMs();
      var prev = S.__offFieldLastMs || 0;
      S.__offFieldLastMs = now;
      if (!prev || !battle || !S.members || S.members.length <= 1) return 0;
      var dt = (now - prev) / 1000;
      if (!(dt > 0) || dt > 0.25) return 0;
      var stRun = 1;
      try { stRun = num(CS.GamePlay.BattleState.Run); } catch (eR) { stRun = 1; }
      if (num(battle.BattleState) !== stRun) return 0;
      var ts = 1;
      try { ts = num(battle.TimeScale); } catch (eTs) { ts = 1; }
      if (ts < 0.05) return 0;
      if (isBattlePausedForPerf()) return 0;
      var active = curMember();
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m || m.dead || !m.actor || m === active) continue;
        var acc = (m.offFieldElapsedSec || 0) + dt;
        m.offFieldElapsedSec = acc > 120 ? 120 : acc;
      }
      return 1;
    } catch (eOt) { return 0; }
  }
  function countLiveMonstersForPerf(battle) {
    try {
      var list = battle && battle.PlayerObjMgr && battle.PlayerObjMgr.ActorList;
      if (!list) return -1;
      var cnt = num(list.Count) | 0;
      var alive = 0;
      for (var i = 0; i < cnt; i++) {
        var en = list.get_Item(i);
        if (en && en.IsMonster === true && !en.IsDead) alive++;
      }
      return alive;
    } catch (ePmC) { return -1; }
  }
  function perfMonitorTick(battle) {
    try {
      var now = nowMs();
      var p = S.__perf;
      if (!p) {
        p = S.__perf = {
          lastMs: now, winStartMs: now, winLogStart: S.__logWrites | 0,
          frames: 0, sumMs: 0, maxMs: 0, sp50: 0, sp100: 0, lastSpikeLogMs: 0
        };
        return 0;
      }
      var dt = now - p.lastMs;
      p.lastMs = now;
      if (!(dt > 0) || dt > 2000) {
        p.winStartMs = now; p.winLogStart = S.__logWrites | 0;
        p.frames = 0; p.sumMs = 0; p.maxMs = 0; p.sp50 = 0; p.sp100 = 0;
        return 0;
      }
      var stRun = 1;
      try { stRun = num(CS.GamePlay.BattleState.Run); } catch (eR) { stRun = 1; }
      if (!battle || num(battle.BattleState) !== stRun) {
        p.winStartMs = now; p.winLogStart = S.__logWrites | 0;
        p.frames = 0; p.sumMs = 0; p.maxMs = 0; p.sp50 = 0; p.sp100 = 0;
        return 0;
      }
      if (isBattlePausedForPerf()) {
        p.winStartMs = now; p.winLogStart = S.__logWrites | 0;
        p.frames = 0; p.sumMs = 0; p.maxMs = 0; p.sp50 = 0; p.sp100 = 0;
        return 0;
      }
      p.frames++;
      p.sumMs += dt;
      if (dt > p.maxMs) p.maxMs = dt;
      if (dt >= 50) p.sp50++;
      if (dt >= 100) p.sp100++;
      if (dt >= 80 && (now - p.lastSpikeLogMs) >= 1500) {
        p.lastSpikeLogMs = now;
        var curM = curMember();
        var swAgo = S.__lastSwitchMs > 0 ? Math.round(now - S.__lastSwitchMs) : -1;
        var winLogs = (S.__logWrites | 0) - p.winLogStart;
        var avgSp = p.sumMs > 0 ? (p.frames * 1000 / p.sumMs) : 0;
        var nEn = countLiveMonstersForPerf(battle);
        var rm = "";
        try { rm = cpRoomKeyOf() || ""; } catch (eRm) { rm = ""; }
        log("perf spike dt=" + Math.round(dt) + "ms avg=" + avgSp.toFixed(1) + "fps" +
            " active=" + (curM ? (curM.idx + "(" + curM.id + ")") : "?") +
            " members=" + (S.members ? S.members.length : 0) +
            " enemies=" + nEn +
            " logN=" + winLogs +
            " swAgo=" + swAgo + "ms" +
            (rm ? (" room=" + rm) : ""));
      }
      var elapsed = now - p.winStartMs;
      if (elapsed >= 10000) {
        if (p.frames >= 30 && p.sumMs > 0) {
          var avgFps = p.frames * 1000 / p.sumMs;
          if (avgFps < 55 || p.maxMs >= 45) {
            var curM2 = curMember();
            var winLogs2 = (S.__logWrites | 0) - p.winLogStart;
            log("perf win=" + (elapsed / 1000).toFixed(1) + "s avg=" + avgFps.toFixed(1) + "fps" +
                " max=" + Math.round(p.maxMs) + "ms" +
                " sp50=" + p.sp50 + " sp100=" + p.sp100 +
                " logN=" + winLogs2 +
                " active=" + (curM2 ? curM2.id : "?") +
                " members=" + (S.members ? S.members.length : 0) +
                " enemies=" + countLiveMonstersForPerf(battle));
          }
        }
        p.winStartMs = now; p.winLogStart = S.__logWrites | 0;
        p.frames = 0; p.sumMs = 0; p.maxMs = 0; p.sp50 = 0; p.sp100 = 0;
      }
      return 1;
    } catch (ePm) { return 0; }
  }
  function applyOffFieldCds(m, why) {
    try {
      if (!m || !m.actor || m.dead) return 0;
      var dtSec = m.offFieldElapsedSec || 0;
      var trigMap = m.offFieldTrigCd;
      var acdMap = m.offFieldAcd;
      m.offFieldElapsedSec = 0;
      m.offFieldTrigCd = null;
      m.offFieldAcd = null;
      if (why === "room" || why === "roster" || why === "sl-reload") return 0;
      if (dtSec < 0.05) {
        if (trigMap && Object.keys(trigMap).length > 0) {
          log("offcd skip-dt slot=" + m.idx + " id=" + m.id + " dt=" + dtSec.toFixed(3) + "s why=" + (why || "-") + " trig=" + Object.keys(trigMap).length);
        }
        return 0;
      }
      var a = m.actor;
      var advTrig = [];
      var trigMoved = 0, trigZero = 0, trigFail = 0, trigMiss = 0, trigTotal = 0;
      if (trigMap) {
        var tks = Object.keys(trigMap);
        trigTotal = tks.length;
        for (var i = 0; i < tks.length; i++) {
          var tk = tks[i];
          var rec = trigMap[tk];
          if (!rec) { trigMiss++; continue; }
          var liveNode = null;
          var tkNum = num(tk) | 0;
          if (tkNum > 0 && a.TriggerMgr && typeof a.TriggerMgr.FindTrigger === "function") {
            try { liveNode = a.TriggerMgr.FindTrigger(tkNum, true); } catch (eLn) { liveNode = null; }
          }
          var targetNode = liveNode || rec.node;
          if (!targetNode) { trigMiss++; continue; }
          var cur = readTriggerNodeCd(targetNode);
          if (!cur || cur.val <= 0.05) { trigZero++; continue; }
          /* Only decrement when the timer stayed frozen while benched (never double-subtract) */
          if (cur.val < rec.val - 0.08) { trigMoved++; continue; }
          var rem = dtSec;
          var nextHi = cur.hi;
          var nextCd = cur.cd;
          if (nextHi > 0) {
            if (nextHi > rem) { nextHi -= rem; rem = 0; }
            else { rem -= nextHi; nextHi = 0; }
          }
          if (nextCd > 0 && rem > 0) {
            nextCd = Math.max(0, nextCd - rem);
          }
          if (writeTriggerNodeCd(targetNode, nextHi, cur.hiMax || rec.hiMax, nextCd, cur.cdMax || rec.cdMax)) {
            advTrig.push(tk + ":" + cur.cd.toFixed(1) + "->" + nextCd.toFixed(1));
          } else {
            trigFail++;
          }
        }
      }
      var advAcd = [];
      var acdMoved = 0, acdZero = 0, acdTotal = 0;
      if (acdMap && a.ActionCountDown && typeof a.ActionCountDown.GetCountDown === "function" && typeof a.ActionCountDown.SetCountDown === "function") {
        var aks = Object.keys(acdMap);
        acdTotal = aks.length;
        for (var ai = 0; ai < aks.length; ai++) {
          var ak = aks[ai];
          var snapA = acdMap[ak];
          var curA = 0;
          try { curA = fp(a.ActionCountDown.GetCountDown(ak)); } catch (eGa) { curA = 0; }
          if (curA <= 0.05) { acdZero++; continue; }
          if (curA < snapA - 0.08) { acdMoved++; continue; }
          var nextA = Math.max(0, curA - dtSec);
          try {
            a.ActionCountDown.SetCountDown(ak, f2(nextA));
            advAcd.push(ak + ":" + curA.toFixed(1) + "->" + nextA.toFixed(1));
          } catch (eSa) { }
        }
      }
      var steppedSkill = 0;
      if (a.SkillMgr && typeof a.SkillMgr.DoUpdate === "function") {
        var rem = Math.min(dtSec, 60);
        while (rem > 0.001) {
          var step = rem > 0.25 ? 0.25 : rem;
          try { a.SkillMgr.DoUpdate(f2(step)); steppedSkill += step; } catch (eSm) { break; }
          rem -= step;
        }
      }
      if (advTrig.length || advAcd.length) {
        log("offcd apply slot=" + m.idx + " id=" + m.id + " dt=" + dtSec.toFixed(1) + "s" +
            (advTrig.length ? (" trig=[" + advTrig.join(",") + "]") : "") +
            (advAcd.length ? (" acd=[" + advAcd.join(",") + "]") : "") +
            (steppedSkill > 0 ? (" skillDt=" + steppedSkill.toFixed(1)) : ""));
      } else if (trigTotal > 0 || (acdTotal > 0 && dtSec >= 0.5)) {
        log("offcd skip slot=" + m.idx + " id=" + m.id + " dt=" + dtSec.toFixed(1) + "s" +
            " trig=" + trigTotal + "(m=" + trigMoved + ",z=" + trigZero + ",f=" + trigFail + ",miss=" + trigMiss + ")" +
            " acd=" + acdTotal + "(m=" + acdMoved + ",z=" + acdZero + ")");
      }
      return advTrig.length + advAcd.length;
    } catch (eAp) { log("offcd apply EXC " + eAp); return 0; }
  }
  function restoreJinTriggerCd(m) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr || typeof m.actor.TriggerMgr.FindTrigger !== "function") return 0;
      var tn = m.actor.TriggerMgr.FindTrigger(50451, true);
      if (!tn) return 0;
      var jt = jinTimeState();
      try { jt.lastSuccTimes = num(tn.TriggerSuccTimes) | 0; } catch (eS) { }
      if (!(jt.cdUntilMs > 0)) return 0;
      var rem = (jt.cdUntilMs - nowMs()) / 1000;
      var cur = readTriggerNodeCd(tn);
      var hi = cur ? cur.hi : 0;
      var hiMax = cur ? cur.hiMax : 0;
      var cdMax = cur ? cur.cdMax : 0;
      if (rem > 0.05) {
        writeTriggerNodeCd(tn, hi, hiMax, rem, cdMax);
      } else {
        writeTriggerNodeCd(tn, 0, hiMax, 0, cdMax);
        jt.cdUntilMs = 0;
      }
      return 1;
    } catch (e) { return 0; }
  }
  function jinTimeTick() {
    try {
      if (!S.battle || !S.members || !S.members.length || S.inActivate || S.inDeactivate || S.roomTx) return 0;
      var jinM = findJinMember();
      if (!jinM) return 0;
      var jt = jinTimeState();
      var curM = curMember();
      var now = nowMs();
      if (curM && curM === jinM && jinM.actor && jinM.actor.TriggerMgr && typeof jinM.actor.TriggerMgr.FindTrigger === "function") {
        var tn = jinM.actor.TriggerMgr.FindTrigger(50451, true);
        if (tn) {
          var succ = num(tn.TriggerSuccTimes) | 0;
          if (succ > (jt.lastSuccTimes | 0)) {
            jt.lastSuccTimes = succ;
            jt.cdDurSec = readJinCdSpec(tn);
            jt.cdUntilMs = now + jt.cdDurSec * 1000;
          }
        }
      }
      if (curM && curM.actor && curM.actor.BuffMgr && typeof curM.actor.BuffMgr.Find === "function") {
        var bm = curM.actor.BuffMgr;
        var bf50 = bm.Find("50451");
        var bfLife = bm.Find("50451_lifetime");
        var a50 = isBuffAlive(bf50), aLife = isBuffAlive(bfLife);
        var r50 = a50 ? Math.max(0, fp(bf50.TimeRemain) || 0) : 0;
        var rLife = aLife ? Math.max(0, fp(bfLife.TimeRemain) || 0) : 0;
        if (r50 > 0.05 || rLife > 0.05) {
          if (!jt.active && !(jt.cdUntilMs > now) && curM === jinM) {
            jt.cdDurSec = jt.cdDurSec || 10;
            jt.cdUntilMs = now + jt.cdDurSec * 1000;
          }
          jt.active = true;
          jt.hostIdx = curM.idx;
          jt.untilMs = now + Math.max(r50, rLife) * 1000;
          if (a50) {
            var s50 = fp(bf50.Strength); if (isFinite(s50)) jt.str50 = s50;
            jt.stk50 = Math.max(1, num(bf50.Stack) | 0);
          }
          if (aLife) {
            var sLf = fp(bfLife.Strength); if (isFinite(sLf)) jt.lifeStr = sLf;
            jt.lifeStk = Math.max(1, num(bfLife.Stack) | 0);
          }
        } else if (jt.active && !jt.pending) {
          jt.active = false;
          jt.untilMs = 0;
        }
      }
      var os = oneHitShieldState();
      if (curM && curM.actor && curM.actor.BuffMgr && typeof curM.actor.BuffMgr.Find === "function") {
        for (var si = 0; si < ONE_HIT_SHIELD_BUFF_IDS.length; si++) {
          var bid = ONE_HIT_SHIELD_BUFF_IDS[si];
          var bfSh = curM.actor.BuffMgr.Find(bid);
          if (isBuffAlive(bfSh)) {
            os.seen[bid] = true;
            os.consumed[bid] = false;
            stripOneHitShieldFromOthers(bid, curM.actor);
          } else if (os.seen[bid] && !os.pending[bid]) {
            os.consumed[bid] = true;
            stripOneHitShieldFromOthers(bid, null);
          }
        }
      }
      return 1;
    } catch (e) { return 0; }
  }
  function captureShieldAndJinOnLeave(pm, isRoom) {
    try {
      if (!pm || !pm.actor || !pm.actor.BuffMgr) return 0;
      var bm = pm.actor.BuffMgr;
      var now = nowMs();
      var os = oneHitShieldState();
      for (var si = 0; si < ONE_HIT_SHIELD_BUFF_IDS.length; si++) {
        var bid = ONE_HIT_SHIELD_BUFF_IDS[si];
        var bf = bm.Find ? bm.Find(bid) : null;
        if (!isRoom && isBuffAlive(bf)) {
          var remSh = fp(bf.TimeRemain), strSh = fp(bf.Strength), stkSh = Math.max(1, num(bf.Stack) | 0);
          os.pending[bid] = {
            rem: (isFinite(remSh) && remSh > 0.05) ? remSh : 999,
            str: isFinite(strSh) ? strSh : 0.4,
            stk: stkSh,
            atMs: now
          };
          os.seen[bid] = true;
          os.consumed[bid] = false;
          if (typeof bm.Remove === "function") bm.Remove(bid);
          stripOneHitShieldFromOthers(bid, null);
        } else if (os.seen[bid] && !os.pending[bid]) {
          os.consumed[bid] = true;
          stripOneHitShieldFromOthers(bid, null);
        }
      }
      if (!isRoom) {
        var fc = fogCarryState();
        for (var fi = 0; fi < FOG_CARRY_BUFF_IDS.length; fi++) {
          var fbid = FOG_CARRY_BUFF_IDS[fi];
          var fbf = bm.Find ? bm.Find(fbid) : null;
          if (isBuffAlive(fbf)) {
            var remFg = fp(fbf.TimeRemain), strFg = fp(fbf.Strength), stkFg = Math.max(1, num(fbf.Stack) | 0);
            fc.pending[fbid] = {
              rem: (isFinite(remFg) && remFg > 0.05) ? remFg : 999,
              str: isFinite(strFg) ? strFg : 5,
              stk: stkFg,
              atMs: now
            };
            if (typeof bm.Remove === "function") bm.Remove(fbid);
            log("fog carry leave slot=" + pm.idx + " id=" + pm.id + " buff=" + fbid + " rem=" + fc.pending[fbid].rem.toFixed(1) + " str=" + fc.pending[fbid].str.toFixed(1));
          }
        }
      }
      var jt = jinTimeState();
      if (!isRoom) {
        if (pm.actor.TriggerMgr && typeof pm.actor.TriggerMgr.FindTrigger === "function") {
          var tn = pm.actor.TriggerMgr.FindTrigger(50451, true);
          if (tn) {
            var succ = num(tn.TriggerSuccTimes) | 0;
            if (succ > (jt.lastSuccTimes | 0)) {
              jt.lastSuccTimes = succ;
              jt.cdDurSec = readJinCdSpec(tn);
              jt.cdUntilMs = now + jt.cdDurSec * 1000;
            }
          }
        }
        var bf50 = bm.Find ? bm.Find("50451") : null;
        var bfLife = bm.Find ? bm.Find("50451_lifetime") : null;
        var a50 = isBuffAlive(bf50), aLife = isBuffAlive(bfLife);
        var r50 = a50 ? Math.max(0, fp(bf50.TimeRemain) || 0) : 0;
        var rLife = aLife ? Math.max(0, fp(bfLife.TimeRemain) || 0) : 0;
        if (r50 > 0.05 || rLife > 0.05) {
          var s50 = a50 ? fp(bf50.Strength) : jt.str50;
          var stk50 = a50 ? Math.max(1, num(bf50.Stack) | 0) : 1;
          var sLf = aLife ? fp(bfLife.Strength) : jt.lifeStr;
          var stkLf = aLife ? Math.max(1, num(bfLife.Stack) | 0) : 1;
          jt.pending = {
            rem50: r50, str50: isFinite(s50) ? s50 : 1, stk50: stk50,
            remLife: rLife, lifeStr: isFinite(sLf) ? sLf : 1, lifeStk: stkLf,
            atMs: now
          };
          jt.active = true;
          jt.untilMs = now + Math.max(r50, rLife) * 1000;
          if (!(jt.cdUntilMs > now) && (pm.id === 100201 || (pm.actor.TriggerMgr && pm.actor.TriggerMgr.FindTrigger && pm.actor.TriggerMgr.FindTrigger(50451, true)))) {
            jt.cdDurSec = jt.cdDurSec || 10;
            jt.cdUntilMs = now + jt.cdDurSec * 1000;
          }
          if (typeof bm.Remove === "function") {
            if (a50) bm.Remove("50451");
            if (aLife) bm.Remove("50451_lifetime");
          }
        }
      }
      return 1;
    } catch (e) { return 0; }
  }
  function applyShieldAndJinOnEnter(m, isRoom, skipVfx) {
    try {
      if (!m || !m.actor || !m.actor.BuffMgr) return 0;
      var a = m.actor, bm = a.BuffMgr, now = nowMs();
      var os = oneHitShieldState();
      for (var si = 0; si < ONE_HIT_SHIELD_BUFF_IDS.length; si++) {
        var bid = ONE_HIT_SHIELD_BUFF_IDS[si];
        var pend = os.pending[bid];
        if (!isRoom && os.consumed[bid]) {
          if (bm.Find && bm.Find(bid) && typeof bm.Remove === "function") bm.Remove(bid);
          delete os.pending[bid];
          continue;
        }
        if (!isRoom && pend) {
          var elapSh = Math.max(0, (now - (pend.atMs || now)) / 1000);
          var remUse = (pend.rem >= 500) ? pend.rem : Math.max(0, pend.rem - elapSh);
          if (remUse > 0.05 && typeof bm.AddBuff === "function") {
            if (!bm.Find || !bm.Find(bid)) bm.AddBuff(bid, f2(remUse), f2(pend.str), pend.stk || 1, a);
            var bfAdded = bm.Find ? bm.Find(bid) : null;
            if (!skipVfx && bfAdded && typeof bfAdded.ForceRestartEffect === "function") bfAdded.ForceRestartEffect();
            stripOneHitShieldFromOthers(bid, a);
          }
          delete os.pending[bid];
        } else if (!skipVfx && bm.Find) {
          var bfEx = bm.Find(bid);
          if (isBuffAlive(bfEx) && typeof bfEx.ForceRestartEffect === "function") bfEx.ForceRestartEffect();
        }
      }
      if (!skipVfx) refreshShieldVfxOnActor(a);
      if (!isRoom) {
        var fcIn = fogCarryState();
        for (var fii = 0; fii < FOG_CARRY_BUFF_IDS.length; fii++) {
          var fbidIn = FOG_CARRY_BUFF_IDS[fii];
          var fpend = fcIn.pending[fbidIn];
          if (!fpend) continue;
          delete fcIn.pending[fbidIn];
          var elapFg = Math.max(0, (now - (fpend.atMs || now)) / 1000);
          var remFgUse = (fpend.rem >= 500) ? fpend.rem : Math.max(0, fpend.rem - elapFg);
          if (remFgUse > 0.05 && typeof bm.AddBuff === "function") {
            if (bm.Find && bm.Find(fbidIn) && typeof bm.Remove === "function") bm.Remove(fbidIn);
            bm.AddBuff(fbidIn, f2(remFgUse), f2(fpend.str), fpend.stk || 1, a);
            log("fog carry enter slot=" + m.idx + " id=" + m.id + " buff=" + fbidIn + " rem=" + remFgUse.toFixed(1) + " str=" + fpend.str.toFixed(1));
          }
        }
      }
      var jt = jinTimeState();
      if (!isRoom && jt.pending) {
        var p = jt.pending;
        jt.pending = null;
        var elapJ = Math.max(0, (now - (p.atMs || now)) / 1000);
        var r50Use = p.rem50 > 0.05 ? Math.max(0, p.rem50 - elapJ) : 0;
        var rLifeUse = p.remLife > 0.05 ? Math.max(0, p.remLife - elapJ) : 0;
        if (r50Use > 0.05 && typeof bm.AddBuff === "function") {
          if (bm.Find && bm.Find("50451") && typeof bm.Remove === "function") bm.Remove("50451");
          bm.AddBuff("50451", f2(r50Use), f2(p.str50 || 1), p.stk50 || 1, a);
          var b50n = bm.Find ? bm.Find("50451") : null;
          if (b50n && typeof b50n.ForceRestartEffect === "function") b50n.ForceRestartEffect();
        }
        if (rLifeUse > 0.05 && typeof bm.AddBuff === "function") {
          if (bm.Find && bm.Find("50451_lifetime") && typeof bm.Remove === "function") bm.Remove("50451_lifetime");
          bm.AddBuff("50451_lifetime", f2(rLifeUse), f2(p.lifeStr || 1), p.lifeStk || 1, a);
          var bLfn = bm.Find ? bm.Find("50451_lifetime") : null;
          if (bLfn && typeof bLfn.ForceRestartEffect === "function") bLfn.ForceRestartEffect();
        }
        jt.active = (r50Use > 0.05 || rLifeUse > 0.05);
        jt.hostIdx = m.idx;
      }
      return 1;
    } catch (e) { return 0; }
  }
  function squadComboState() {
    var sc = S.squadCombo;
    if (!sc || sc.battlePtr !== S.battle) {
      sc = S.squadCombo = {
        battlePtr: S.battle || null,
        seeded: false,
        combo: 0,
        comboMax: 0,
        comboDam: 0,
        kill: 0,
        killMax: 0,
        memberSnap: {},
        swapAtMs: 0,
        uiActorPtr: "",
        panelCache: null,
        panelScanAt: 0
      };
    }
    return sc;
  }
  function ensureMemberComboComp(m) {
    if (!m || !m.actor) return;
    try {
      if (!m.actor.ComboKill && CS.GamePlay && CS.GamePlay.PlayerComboKill) {
        m.actor.ComboKill = new CS.GamePlay.PlayerComboKill(m.actor);
      }
    } catch (e) { }
  }
  function readActorComboState(a) {
    var res = { combo: 0, dam: 0, kill: 0, cMax: 0, kMax: 0 };
    if (!a) return res;
    try {
      if (a.Combo) {
        res.combo = Math.max(0, Math.round(num(a.Combo.ComboNum) || 0));
        var d0 = fp(a.Combo.TotalComboDam);
        res.dam = (isFinite(d0) && d0 > 0) ? d0 : 0;
      }
    } catch (e1) { }
    try {
      if (a.ComboKill) res.kill = Math.max(0, Math.round(num(a.ComboKill.ComboKillNum) || 0));
    } catch (e2) { }
    try {
      if (a.Statistics) {
        res.cMax = Math.max(0, Math.round(num(a.Statistics.ComboMax) || 0));
        res.kMax = Math.max(0, Math.round(num(a.Statistics.ContinuousPerfectKillCountMax) || 0));
      }
    } catch (e3) { }
    return res;
  }
  function writeActorComboState(a, combo, dam, cMax, kill, kMax) {
    if (!a) return false;
    var wrote = false;
    try {
      if (a.Combo) {
        var curC = Math.max(0, Math.round(num(a.Combo.ComboNum) || 0));
        if (curC !== combo) {
          if (typeof a.Combo.SetCombo === "function") a.Combo.SetCombo(combo);
          else a.Combo.ComboNum = combo;
          wrote = true;
        }
        var curD = fp(a.Combo.TotalComboDam);
        if (!isFinite(curD) || Math.abs(curD - dam) > 0.5) {
          a.Combo.TotalComboDam = f2(dam);
        }
      }
    } catch (e1) { }
    try {
      if (a.ComboKill) {
        var curK = Math.max(0, Math.round(num(a.ComboKill.ComboKillNum) || 0));
        if (curK !== kill) {
          a.ComboKill.ComboKillNum = kill;
          wrote = true;
        }
      }
    } catch (e2) { }
    try {
      if (a.Statistics) {
        var curCm = Math.max(0, Math.round(num(a.Statistics.ComboMax) || 0));
        if (cMax > curCm) a.Statistics.ComboMax = cMax;
        var curKm = Math.max(0, Math.round(num(a.Statistics.ContinuousPerfectKillCountMax) || 0));
        if (kMax > curKm) a.Statistics.ContinuousPerfectKillCountMax = kMax;
      }
    } catch (e3) { }
    return wrote;
  }
  function syncComboPanelUI(curActor, sc, forceRebind) {
    try {
      if (!curActor) return 0;
      var aPtr = ptr(curActor);
      var needRebind = !!forceRebind || (sc.uiActorPtr !== aPtr);
      if (needRebind) {
        var panels = sc.panelCache;
        if (!panels || !panels.length || ((S.frames | 0) - (sc.panelScanAt | 0)) >= 60) {
          panels = [];
          try {
            if (CS.UnityEngine && CS.UnityEngine.Object && typeof CS.UnityEngine.Object.FindObjectsOfType === "function" &&
                CS.GamePlay && CS.GamePlay.BattleUIComboPanel) {
              var cpTy = puertsTypeof(CS.GamePlay.BattleUIComboPanel);
              var found = cpTy ? CS.UnityEngine.Object.FindObjectsOfType(cpTy) : null;
              var fLen = found ? (found.Length !== undefined ? found.Length : (found.length || 0)) : 0;
              for (var pi = 0; pi < fLen; pi++) {
                var fItem = found.get_Item ? found.get_Item(pi) : found[pi];
                if (fItem) panels.push(fItem);
              }
            }
          } catch (eScan) { }
          sc.panelCache = panels;
          sc.panelScanAt = S.frames | 0;
        }
        for (var i = 0; i < panels.length; i++) {
          var cp = panels[i];
          if (!cp) continue;
          try { if (cp.AutoDetectSourcePlayer === false) cp.AutoDetectSourcePlayer = true; } catch (eAd) { }
          try { if (typeof cp.SetPlayer === "function") cp.SetPlayer(curActor); } catch (eSp) { }
        }
        sc.uiActorPtr = aPtr;
      }
      try {
        var uimC = BJ.Instance && BJ.Instance.UIMain;
        if (uimC && typeof uimC.UpdateComboKillNumTip === "function") {
          uimC.UpdateComboKillNumTip(sc.killMax);
        }
      } catch (eTip) { }
      return 1;
    } catch (e) { return 0; }
  }
  function squadComboTick(why) {
    try {
      if (!S.battle || !S.members || !S.members.length || S.roomTx || S.inRoom) return 0;
      var sc = squadComboState();
      var curM = curMember();
      if (!sc.seeded) {
        var seedSrc = (curM && curM.actor) ? curM.actor : null;
        for (var i0 = 0; i0 < S.members.length; i0++) {
          var m0 = S.members[i0];
          if (!m0 || !m0.actor) continue;
          ensureMemberComboComp(m0);
          var r0 = readActorComboState(m0.actor);
          sc.memberSnap[m0.idx] = { combo: r0.combo, dam: r0.dam, kill: r0.kill, cMax: r0.cMax, kMax: r0.kMax };
          if (m0 === curM || !seedSrc) {
            if (r0.combo > sc.combo) { sc.combo = r0.combo; sc.comboDam = r0.dam; }
            if (r0.kill > sc.kill) sc.kill = r0.kill;
          }
          if (r0.cMax > sc.comboMax) sc.comboMax = r0.cMax;
          if (r0.kMax > sc.killMax) sc.killMax = r0.kMax;
        }
        if (sc.combo > sc.comboMax) sc.comboMax = sc.combo;
        if (sc.kill > sc.killMax) sc.killMax = sc.kill;
        sc.seeded = true;
        if (curM && curM.actor) {
          for (var j0 = 0; j0 < S.members.length; j0++) {
            var mj0 = S.members[j0];
            if (!mj0 || !mj0.actor) continue;
            writeActorComboState(mj0.actor, sc.combo, sc.comboDam, sc.comboMax, sc.kill, sc.killMax);
            sc.memberSnap[mj0.idx] = { combo: sc.combo, dam: sc.comboDam, kill: sc.kill, cMax: sc.comboMax, kMax: sc.killMax };
          }
          syncComboPanelUI(curM.actor, sc, true);
        }
        return 1;
      }
      var comboDelta = 0, damDelta = 0, killDelta = 0;
      var curComboReset = false, curKillReset = false;
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m || !m.actor) continue;
        ensureMemberComboComp(m);
        var r = readActorComboState(m.actor);
        var sn = sc.memberSnap[m.idx];
        if (!sn) {
          sc.memberSnap[m.idx] = { combo: r.combo, dam: r.dam, kill: r.kill, cMax: r.cMax, kMax: r.kMax };
          continue;
        }
        if (r.combo > sn.combo) comboDelta += (r.combo - sn.combo);
        else if (m === curM && r.combo === 0 && sn.combo > 0) curComboReset = true;
        if (r.dam > sn.dam) damDelta += (r.dam - sn.dam);
        if (r.kill > sn.kill) killDelta += (r.kill - sn.kill);
        else if (m === curM && r.kill === 0 && sn.kill > 0) curKillReset = true;
        if (r.cMax > sc.comboMax) sc.comboMax = r.cMax;
        if (r.kMax > sc.killMax) sc.killMax = r.kMax;
        sn.combo = r.combo; sn.dam = r.dam; sn.kill = r.kill; sn.cMax = r.cMax; sn.kMax = r.kMax;
      }
      var now = nowMs();
      var inSwapGrace = (sc.swapAtMs > 0 && (now - sc.swapAtMs) < 450);
      var changed = false;
      if (comboDelta > 0) {
        sc.combo += comboDelta;
        sc.comboDam += damDelta;
        if (sc.combo > sc.comboMax) sc.comboMax = sc.combo;
        changed = true;
      } else if (curComboReset && !inSwapGrace) {
        if (sc.combo !== 0 || sc.comboDam !== 0) changed = true;
        sc.combo = 0;
        sc.comboDam = 0;
      }
      if (killDelta > 0) {
        sc.kill += killDelta;
        if (sc.kill > sc.killMax) sc.killMax = sc.kill;
        changed = true;
      } else if (curKillReset && !inSwapGrace) {
        if (sc.kill !== 0) changed = true;
        sc.kill = 0;
      }
      for (var k = 0; k < S.members.length; k++) {
        var mk = S.members[k];
        if (!mk || !mk.actor) continue;
        var rk = readActorComboState(mk.actor);
        var needSync = changed || (rk.combo !== sc.combo) || (rk.kill !== sc.kill) || (rk.cMax < sc.comboMax) || (rk.kMax < sc.killMax);
        if (needSync) {
          writeActorComboState(mk.actor, sc.combo, sc.comboDam, sc.comboMax, sc.kill, sc.killMax);
          sc.memberSnap[mk.idx] = { combo: sc.combo, dam: sc.comboDam, kill: sc.kill, cMax: sc.comboMax, kMax: sc.killMax };
        }
      }
      if (curM && curM.actor && (changed || why === "pre-swap" || why === "switch")) {
        syncComboPanelUI(curM.actor, sc, why === "switch");
      }
      return changed ? 2 : 1;
    } catch (e) { return 0; }
  }
  function syncSquadComboOnSwitch(pm, m, why) {
    try {
      if (!m || !m.actor) return 0;
      var sc = squadComboState();
      sc.swapAtMs = nowMs();
      ensureMemberComboComp(m);
      if (!sc.seeded) {
        squadComboTick("seed-switch");
      }
      for (var i = 0; i < S.members.length; i++) {
        var mi = S.members[i];
        if (!mi || !mi.actor) continue;
        writeActorComboState(mi.actor, sc.combo, sc.comboDam, sc.comboMax, sc.kill, sc.killMax);
        sc.memberSnap[mi.idx] = { combo: sc.combo, dam: sc.comboDam, kill: sc.kill, cMax: sc.comboMax, kMax: sc.killMax };
      }
      syncComboPanelUI(m.actor, sc, true);
      return 1;
    } catch (e) { return 0; }
  }
  function syncTimeoutBuffForActor(a, forceOff) {
    try {
      if (!a || !a.BuffMgr) return 0;
      var bj = BJ.Instance;
      var R = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var Rr = R && (R.default || R);
      var bbr = (Rr && Rr.SilentInstance) || null;
      var d = currentRunDungeon();
      var modeId = (bbr && bbr.modeId !== undefined && bbr.modeId !== null) ? bbr.modeId : ((d && d.baseInfo) ? d.baseInfo.mode : undefined);
      if (modeId === undefined || modeId === null) return 0;
      var M = req("Misc");
      var Misc = M && (M.Misc || (M.default && M.default.Misc));
      var cfg = Misc && Misc.breedDungeonMisc;
      var bid = (cfg && cfg.roomCountDownBuffId) ? cfg.roomCountDownBuffId[modeId] : null;
      if (!bid) return 0;
      var bstr = (cfg && cfg.roomCountDownBuffStr) ? (cfg.roomCountDownBuffStr[modeId] || 0) : 0;
      var isTimeout = !forceOff && bj && (num(bj.m_TimeTipType) === 3);
      if (isTimeout) {
        if (!a.BuffMgr.Find || !a.BuffMgr.Find(bid)) {
          a.BuffMgr.AddBuff(bid, f2(99999), f2(bstr), 1);
          log("timeout buff sync add=" + bid + " actor=" + idOf(a));
        }
      } else {
        if (!a.BuffMgr.Find || a.BuffMgr.Find(bid)) {
          a.BuffMgr.Remove(bid);
        }
      }
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }
  function countTeamAlive() {
    var ms = S.members || [];
    if (!ms.length) return 1;
    var c = 0;
    for (var i = 0; i < ms.length; i++) {
      if (ms[i] && !ms[i].dead) c++;
    }
    return c;
  }
  function removeDeadProtectBuff(a, saveStr) {
    try {
      if (!a || !a.BuffMgr) return 0;
      var bf = (typeof a.BuffMgr.Find === "function") ? a.BuffMgr.Find("11361") : null;
      if (bf) {
        if (saveStr) {
          try {
            var sv = fp(bf.Strength);
            if (isFinite(sv) && sv > 0) S.deadProtectStr = sv;
          } catch (eSv) { }
        }
        if (typeof a.BuffMgr.Remove === "function") {
          a.BuffMgr.Remove("11361");
          return 1;
        }
      }
    } catch (eRb) { }
    return 0;
  }
  function setDeadProtectTriggersActive(a, active) {
    try {
      var tm = a && a.TriggerMgr;
      if (!tm) return 0;
      var bj = BJ.Instance;
      var changed = 0;
      var tMain = (typeof tm.FindTrigger === "function") ? tm.FindTrigger(11361, true) : null;
      if (tMain && tMain.Inactive !== !active) { tMain.Inactive = !active; changed++; }
      var tBless = (typeof tm.FindTriggerByIdxRange === "function") ? tm.FindTriggerByIdxRange(35231, 35235, true, true) : null;
      if (tBless) {
        var used = false;
        try { used = !!(bj && typeof bj.IsBlessAlreadyUsed === "function" && bj.IsBlessAlreadyUsed(35231)); } catch (eU) { }
        var wantInactive = (!active) || used;
        if (tBless.Inactive !== wantInactive) { tBless.Inactive = wantInactive; changed++; }
      }
      return changed;
    } catch (eSt) { return 0; }
  }
  function clearImmortalLock(a, m, why) {
    try {
      if (isTryoutSquad()) return 0;
      if (!a || !a.Attr || (m && m.dead)) return 0;
      var stNow = -1;
      try { stNow = num(S.battle && S.battle.BattleState); } catch (eSt) { }
      var stRun = 1; try { stRun = num(CS.GamePlay.BattleState.Run); } catch (eR) { }
      if (stNow === stRun && a.BuffMgr && a.BuffMgr.Find && a.BuffMgr.Find("BattleWinProtect")) {
        try { a.BuffMgr.Remove("BattleWinProtect"); log("winprotect cleared slot=" + (m ? m.idx : "?") + " why=" + (why || "")); } catch (eWp) { }
      }
      var dhp = 0;
      try { dhp = fp(a.Attr.DeadHP); } catch (eD) { dhp = 0; }
      if (isFinite(dhp) && dhp > 0.01) {
        try { a.Attr.SetDeadHP(f2(0)); log("deadhp reset slot=" + (m ? m.idx : "?") + " was=" + dhp.toFixed(1) + " why=" + (why || "")); } catch (eDr) { }
      }
      var aliveTeam = countTeamAlive();
      var inTx = !!(S.inActivate || S.inActTx || S.inRefresh || S.inRevive || S.inRoomTx || S.refreshGuard);
      var rebR0 = 0;
      try { rebR0 = num(a.Attr.RebornRemain || 0); } catch (eRr) { rebR0 = 0; }
      var hasBless3523 = false;
      try {
        var tb0 = (a.TriggerMgr && typeof a.TriggerMgr.FindTriggerByIdxRange === "function")
          ? a.TriggerMgr.FindTriggerByIdxRange(35231, 35235, true, true) : null;
        if (tb0 && BJ.Instance && typeof BJ.Instance.IsBlessAlreadyUsed === "function") {
          hasBless3523 = !BJ.Instance.IsBlessAlreadyUsed(35231);
        }
      } catch (eB3) { }
      S.dpFailSafe = S.dpFailSafe || {};
      S.dpLiftTracker = S.dpLiftTracker || {};
      var dpKey = (m ? m.idx : 0) + ":" + idOf(a);
      var roomDp = String(S.roomKey || "");
      var ltDp = S.dpLiftTracker[dpKey];
      if (ltDp && ltDp.room !== roomDp) {
        delete S.dpLiftTracker[dpKey];
        delete S.dpFailSafe[dpKey];
        ltDp = null;
      }
      var hpDp = fp(a.Attr.HP);
      var maxDp = fp(a.Attr.MaxHp) || fp(a.Attr.MaxHP) || (m && num(m.maxHp)) || 0;
      if ((!rebR0 && !hasBless3523) || aliveTeam > 1 || hpDp > 2.5) {
        delete S.dpLiftTracker[dpKey];
        delete S.dpFailSafe[dpKey];
        ltDp = null;
      }
      var actNow = "";
      try { actNow = a.ActionMgr ? String(a.ActionMgr.CurrentActionName || "") : ""; } catch (eAn) { }
      var inAnim = (actNow === "dead_backup" || actNow === "standUp_Dead");
      var hasDelay = false;
      try { hasDelay = !!(a.BuffMgr && a.BuffMgr.Find && (a.BuffMgr.Find("11362") || a.BuffMgr.Find("11363"))); } catch (eHd) { }
      var allowDeadProtect = (!inTx && stNow === stRun && aliveTeam === 1 && (rebR0 > 0 || hasBless3523) && !S.dpFailSafe[dpKey]);
      if (allowDeadProtect && !inAnim && !hasDelay && hpDp > 0 && hpDp <= 1.2 && maxDp >= 5) {
        var nowDp = nowMs();
        if (!ltDp || (nowDp - ltDp.at) >= 400) {
          var cntDp = ltDp ? (ltDp.count || 0) : 0;
          if (cntDp >= 2) {
            S.dpFailSafe[dpKey] = 1;
            allowDeadProtect = false;
            log("deadprotect failsafe slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " hp=" + hpDp.toFixed(1) + " reb=" + rebR0 + " why=" + (why || ""));
          } else {
            try {
              if (typeof a.Attr.SetHP === "function") a.Attr.SetHP(f2(2));
              if (m) {
                m.hp = 2;
                if (m.st && m.st.maxHp >= 5) m.st.hp = 2;
              }
              S.dpLiftTracker[dpKey] = { count: cntDp + 1, at: nowDp, room: roomDp };
              log("deadprotect lift 1->2 slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " cnt=" + (cntDp + 1) + " reb=" + rebR0 + " why=" + (why || ""));
            } catch (eLp) { }
          }
        }
      }
      if (allowDeadProtect) {
        setDeadProtectTriggersActive(a, true);
        var has11361 = false;
        try { has11361 = !!(a.BuffMgr && a.BuffMgr.Find && a.BuffMgr.Find("11361")); } catch (eH1) { }
        if (!has11361 && !inAnim && !hasDelay && a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") {
          try {
            var strDp = (isFinite(S.deadProtectStr) && S.deadProtectStr > 0) ? S.deadProtectStr : 0.5;
            a.BuffMgr.AddBuff("11361", f2(99999), f2(strDp), 1, a);
            log("deadprotect enable slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " alive=" + aliveTeam + " reb=" + rebR0 + " why=" + (why || ""));
          } catch (eAb) { }
        }
      } else {
        var rm = removeDeadProtectBuff(a, true);
        if (rm) {
          log("deadprotect disable slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " alive=" + aliveTeam + " inTx=" + (inTx ? 1 : 0) + " why=" + (why || ""));
        }
        if (aliveTeam > 1 || S.dpFailSafe[dpKey]) setDeadProtectTriggersActive(a, false);
        var has51061 = false;
        try { has51061 = !!(a.BuffMgr && a.BuffMgr.Find && a.BuffMgr.Find("51061")); } catch (e51) { }
        if (stNow === stRun && (inTx || !has51061)) {
          try {
            var hc = a.Attr.HPClamp;
            if (hc) {
              var hcx = fp(hc.x), hcy = fp(hc.y);
              if (isFinite(hcx) && hcx > 0.01) {
                var fV2 = fpFn("Vector2ToFp2");
                var okHc = 0;
                if (fV2 && CS.UnityEngine && CS.UnityEngine.Vector2) {
                  a.Attr.HPClamp = fV2(new CS.UnityEngine.Vector2(0, isFinite(hcy) ? hcy : 0));
                  okHc = 1;
                } else {
                  try { hc.x = f2(0); okHc = 1; } catch (eHx) { }
                }
                if (okHc) log("hpclamp reset slot=" + (m ? m.idx : "?") + " wasX=" + hcx.toFixed(1) + " y=" + (isFinite(hcy) ? hcy.toFixed(1) : "0") + " why=" + (why || ""));
              }
            }
          } catch (eHc) { }
        }
      }
      if (stNow === stRun) {
        try {
          var hpCur = fp(a.Attr.HP);
          if (isFinite(hpCur) && hpCur > 0 && hpCur <= 2) {
            var nowL = nowMs();
            if (!S.lowHpLogAt || (nowL - S.lowHpLogAt) >= 5000) {
              S.lowHpLogAt = nowL;
              var hcX = "?", invL = "?", atk = "?", rebR = "?", bNames = [];
              try { if (a.Attr.HPClamp) hcX = fp(a.Attr.HPClamp.x).toFixed(1); } catch (e1) { }
              try { invL = num(a.GetInvincipalLevel ? a.GetInvincipalLevel() : -1); } catch (e2) { }
              try { atk = a.IsAttackable ? b(a.IsAttackable()) : "?"; } catch (e3) { }
              try { rebR = num(a.Attr.RebornRemain); } catch (e4) { }
              try {
                if (a.BuffMgr && typeof a.BuffMgr.At === "function") {
                  var bn = num(a.BuffMgr.Count);
                  for (var bi = 0; bi < bn; bi++) {
                    var bf = a.BuffMgr.At(bi);
                    if (bf) bNames.push(String(bf.Idx || "?"));
                  }
                }
              } catch (e5) { }
              log("lowhp diag slot=" + (m ? m.idx : "?") + " id=" + (m ? m.id : "?") + " hp=" + hpCur.toFixed(1) +
                  " deadHp=" + dhp.toFixed(1) + " clampX=" + hcX + " inv=" + invL + " atk=" + atk +
                  " rebRem=" + rebR + " aliveTeam=" + aliveTeam + " dp=" + (allowDeadProtect ? 1 : 0) + " buffs=[" + bNames.join(",") + "]");
            }
          }
        } catch (eLh) { }
      }
      return 1;
    } catch (e) { return 0; }
  }
  function syncMemberSanBuffTriggers(m, tag) {
    try {
      if (!m || !m.actor || !m.actor.TriggerMgr) return 0;
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (!bi) return 0;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var sanSrc = PTM && PTM.San !== undefined ? PTM.San : null;
      if (sanSrc === null || !PT || typeof PT.NewTriggerNode !== "function") return 0;
      var X = xlsx(), sanConf = X && X.BreedDungeonSanBuffLevelConf;
      var lists = [bi.sanBuffsRound, bi.sanDebuffsRound, bi.eventBuffsRound, bi.eventDebuffsRound];
      var expected = [], expectedBid = {}, expectedTid = {};
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        if (!arr || typeof arr.length !== "number") continue;
        for (var ai = 0; ai < arr.length; ai++) {
          var row = arr[ai];
          var bid = row ? num(row.buffId) : 0;
          if (!(bid > 0) || expectedBid[bid]) continue;
          var lvConf = sanConf && typeof sanConf.Get === "function" ? sanConf.Get(bid, 1) : null;
          if (!lvConf || !lvConf.trigger || !(num(lvConf.trigger.id) > 0)) {
            expectedBid[bid] = 1;
            continue;
          }
          expectedBid[bid] = 1;
          expected.push({ buffId: bid, trigId: num(lvConf.trigger.id), trigLv: num(lvConf.trigger.level || 1) });
          expectedTid[num(lvConf.trigger.id)] = 1;
        }
      }
      var tm = m.actor.TriggerMgr;
      var removed = 0, added = 0;
      if (typeof tm.FindTriggersBySource === "function") {
        var curNodes = tm.FindTriggersBySource(sanSrc, true);
        if (curNodes) {
          var cLen = curNodes.Count != null ? num(curNodes.Count) : (curNodes.length || 0);
          var delIds = [];
          for (var ci = 0; ci < cLen; ci++) {
            var cn = curNodes.get_Item ? curNodes.get_Item(ci) : curNodes[ci];
            if (!cn) continue;
            var cBid = num(cn.BlessID), cTid = num(cn.Id);
            if (!expectedBid[cBid] && !expectedTid[cTid] && cTid > 0) delIds.push(cTid);
          }
          for (var di = 0; di < delIds.length; di++) {
            if (typeof tm.RemoveTriggerNodeByIdx === "function" && tm.RemoveTriggerNodeByIdx(delIds[di])) removed++;
          }
        }
      }
      for (var ei = 0; ei < expected.length; ei++) {
        var sp = expected[ei];
        if (typeof tm.FindTrigger === "function" && tm.FindTrigger(sp.trigId, true)) continue;
        var nd = PT.NewTriggerNode(sp.trigId, sp.trigLv);
        if (!nd) continue;
        nd.Source = sanSrc;
        nd.BlessID = sp.buffId;
        if (typeof tm.AddTriggerNode === "function") {
          tm.AddTriggerNode(nd);
          added++;
          if (typeof tm.TriggerNodeStartOnInstantAdded === "function") {
            try { tm.TriggerNodeStartOnInstantAdded(nd); } catch (eIns) { }
          }
        }
      }
      if (added > 0 || removed > 0) {
        var expIds = [];
        for (var xi = 0; xi < expected.length; xi++) expIds.push(expected[xi].buffId);
        log("san trig sync[" + (tag || "-") + "] slot=" + m.idx + " id=" + m.id + " expected=" + expected.length + " ids=[" + expIds.join(",") + "] +" + added + " -" + removed);
      }
      return added + removed;
    } catch (eSan) { return 0; }
  }
  function syncAllMembersSanBuffs(tag) {
    if (!S.members || !S.members.length) return 0;
    var n = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (m && m.actor) n += syncMemberSanBuffTriggers(m, tag);
    }
    return n;
  }
  function activeSan8356BurstGain(actor) {
    try {
      if (isTryoutSquad() || isChallengeSquad() || isBossRushSquad()) return 0;
      var found8356 = false;
      var dun = currentRunDungeon();
      var bi = dun && dun.buffInfo;
      if (bi) {
        var lists = [bi.sanBuffsRound, bi.eventBuffsRound, bi.sanDebuffsRound, bi.eventDebuffsRound];
        for (var li = 0; li < lists.length && !found8356; li++) {
          var arr = lists[li];
          if (!arr || typeof arr.length !== "number") continue;
          for (var ai = 0; ai < arr.length; ai++) {
            var r = arr[ai];
            if (r && num(r.buffId) === 8356) { found8356 = true; break; }
          }
        }
      }
      if (!found8356) {
        var chkA = actor || ((S.battle && S.battle.PlayerSelf) ? S.battle.PlayerSelf : null);
        if (!chkA && S.members && S.members.length) {
          var cmA = curMember();
          chkA = cmA && cmA.actor;
        }
        try {
          if (chkA && chkA.TriggerMgr && typeof chkA.TriggerMgr.FindTrigger === "function" && chkA.TriggerMgr.FindTrigger(83561, true)) {
            found8356 = true;
          }
        } catch (eFt) { }
      }
      if (!found8356) return 0;
      var val = 50;
      try {
        var X = xlsx();
        var tr = X && X.PlayerBattleTriggerDetail && typeof X.PlayerBattleTriggerDetail.Get === "function"
          ? X.PlayerBattleTriggerDetail.Get(83561, 1) : null;
        if (tr && tr.value && tr.value.length > 0) {
          var v0 = num(tr.value.get_Item ? tr.value.get_Item(0) : tr.value[0]);
          if (isFinite(v0) && v0 > 0) val = v0;
        }
      } catch (eXv) { }
      return val;
    } catch (e) { return 0; }
  }
  function clearMp1LockForMember(m) {
    if (!m || !S.slMp1Lock) return;
    try { delete S.slMp1Lock[m.idx]; } catch (e) { }
  }
  function queueFlask8356Check(actor, prevMp1) {
    if (!actor || !actor.Attr) return 0;
    var gain = activeSan8356BurstGain(actor);
    var cm = byActor(actor) || curMember();
    var cur1 = fp(actor.Attr.GetMP(1));
    var max1 = fp(actor.Attr.GetMPMax(1));
    if (!isFinite(cur1) || cur1 < 0) cur1 = 0;
    if (!isFinite(max1) || max1 <= 0) max1 = 100;
    var cur3 = -1; try { cur3 = fp(actor.Attr.GetMP(3)); } catch (eC3) { }
    log("flask use slot=" + (cm ? cm.idx : "?") + " id=" + (cm ? cm.id : "?") + " gain8356=" + gain +
      " prev1=" + (isFinite(prevMp1) && prevMp1 >= 0 ? prevMp1.toFixed(1) : "-") + " cur1=" + cur1.toFixed(1) + "/" + max1.toFixed(1) + " s3=" + cur3.toFixed(1));
    if (!(gain > 0)) return 0;
    clearMp1LockForMember(cm);
    var base1 = (isFinite(prevMp1) && prevMp1 >= 0) ? Math.min(prevMp1, cur1) : cur1;
    var dueF = (S.frames | 0) + 2;
    S.pendingFlaskBurst = {
      actor: actor,
      mIdx: cm ? cm.idx : -1,
      baseMp1: base1,
      add: gain,
      dueFrame: dueF
    };
    return 1;
  }
  function installFlaskBurstHook() {
    if (S.flaskBurstHook) return;
    try {
      var bje = req("GamePlay/Battle/BattleJsExternCall");
      if (bje && typeof bje.UseHealthFlaskSuccPve === "function" && !bje.__lsFlaskBurstHook) {
        var origFlask = bje.UseHealthFlaskSuccPve;
        bje.UseHealthFlaskSuccPve = function () {
          var b0 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || null;
          var pre1 = (b0 && b0.Attr && b0.Attr.GetMP) ? fp(b0.Attr.GetMP(1)) : -1;
          try {
            var bm0 = b0 ? (byActor(b0) || curMember()) : null;
            if (bm0) syncMemberSanBuffTriggers(bm0, "flask");
          } catch (eSbF) { }
          var res = origFlask.apply(this, arguments);
          try {
            var b1 = (S.battle && S.battle.PlayerSelf) || (BJ.Instance && BJ.Instance.Battle && BJ.Instance.Battle.PlayerSelf) || b0;
            if (b1) {
              S._flaskHookFrame = S.frames | 0;
              queueFlask8356Check(b1, pre1);
            }
          } catch (eFb) { }
          return res;
        };
        bje.__lsFlaskBurstHook = 1;
        S.flaskBurstHook = 1;
      }
    } catch (e) { }
  }
  function flaskBurstTick() {
    try {
      if (!S.battle || !S.members || !S.members.length) return 0;
      var pf = S.pendingFlaskBurst;
      if (pf && (S.frames | 0) >= (pf.dueFrame | 0)) {
        S.pendingFlaskBurst = null;
        var pa = pf.actor;
        var pm = (pf.mIdx >= 0 && S.members[pf.mIdx]) ? S.members[pf.mIdx] : (pa ? byActor(pa) : curMember());
        if (!pa && pm) pa = pm.actor;
        if (pa && pa.Attr && pa.Attr.GetMP) {
          var cur1Now = fp(pa.Attr.GetMP(1));
          var max1Now = fp(pa.Attr.GetMPMax(1));
          if (!(isFinite(max1Now) && max1Now > 0)) max1Now = 100;
          if (isFinite(cur1Now) && (cur1Now - pf.baseMp1) < Math.min(25, pf.add * 0.5) && pf.baseMp1 < max1Now - 0.5) {
            clearMp1LockForMember(pm);
            var okAdd = 0;
            try {
              if (typeof pa.Attr.ChangeMPBy === "function") { pa.Attr.ChangeMPBy(f2(pf.add), 1); okAdd = 1; }
            } catch (eCm) { okAdd = 0; }
            if (!okAdd || fp(pa.Attr.GetMP(1)) <= cur1Now + 0.5) {
              try {
                if (typeof pa.Attr.SetMP === "function") pa.Attr.SetMP(f2(Math.min(max1Now, cur1Now + pf.add)), 1);
              } catch (eSm) { }
            }
            var after1 = fp(pa.Attr.GetMP(1));
            if (pm && S.spRec && S.spRec[pm.idx]) S.spRec[pm.idx].mp1 = after1;
            log("flask 8356 burst grant slot=" + (pm ? pm.idx : "?") + " base=" + pf.baseMp1.toFixed(1) + " cur=" + cur1Now.toFixed(1) + " -> " + after1.toFixed(1));
          }
        }
      }
      var curM = curMember();
      var ca = (curM && !curM.dead) ? curM.actor : null;
      if (!ca || !ca.Attr || ca.Attr.HealthFlaskUseCount === undefined) {
        S._flaskWatch = null;
        return 0;
      }
      var cPtr = ptr(ca), cUsed = num(ca.Attr.HealthFlaskUseCount), cExtra = num(ca.Attr.ExtraHealthFlask || 0),
          cRem = num(ca.Attr.HealthFlaskRemainCount || 0), cMp1 = ca.Attr.GetMP ? fp(ca.Attr.GetMP(1)) : -1;
      var w = S._flaskWatch;
      if (!w || w.battlePtr !== S.battle || w.actorPtr !== cPtr || S.inActivate || S.inDeactivate || S.inRoomTx || S.roomTx || S.__applyingSharedRes || S.refreshGuard > 0) {
        S._flaskWatch = { battlePtr: S.battle, actorPtr: cPtr, used: cUsed, extra: cExtra, rem: cRem, mp1: cMp1 };
        return 0;
      }
      var consumed = (cRem < w.rem && (cUsed > w.used || cExtra < w.extra)) || (cUsed > w.used);
      if (consumed && (!S.pendingFlaskBurst || S.pendingFlaskBurst.actor !== ca) && ((S._flaskHookFrame | 0) !== (S.frames | 0))) {
        queueFlask8356Check(ca, w.mp1);
      }
      w.used = cUsed; w.extra = cExtra; w.rem = cRem; w.mp1 = cMp1;
      return 1;
    } catch (e) { return 0; }
  }
  function calcMemberScoreSafe(fa) {
    if (!fa) return 0;
    try {
      var workFa = (!fa.blesses || !fa.potentials || !fa.talents || !fa.skills || !fa.baseAttrs || !fa.activeAttrs)
        ? Object.assign({ blesses: [], potentials: [], talents: [], skills: [], baseAttrs: [], activeAttrs: [] }, fa)
        : fa;
      var ActMod = req("Server/Module/Actor");
      var FA = ActMod && ActMod.FesActorUtils;
      if (FA && typeof FA.CalcFesActorScoreSeperately === "function") {
        var sc = FA.CalcFesActorScoreSeperately(workFa);
        if (sc) {
          var sum = (Number(sc.hp) || 0) + (Number(sc.mp) || 0) + (Number(sc.healthFlask) || 0) +
            (Number(sc.extraAttr) || 0) + (Number(sc.potential) || 0) + (Number(sc.tactics) || 0) +
            (Number(sc.talent) || 0) + (Number(sc.skill) || 0) + (Number(sc.consciousCrystal) || 0);
          return Math.max(0, Math.round(sum));
        }
      }
      if (FA && typeof FA.CalcFesActorScore === "function") {
        var faCl = cloneFesJsonSafe(workFa);
        if (faCl) return Math.max(0, Math.round(Number(FA.CalcFesActorScore(faCl)) || 0));
      }
    } catch (eSc) {
      if (!S.__pdaScoreErrLogged) { S.__pdaScoreErrLogged = 1; log("calcMemberScoreSafe EXC " + eSc); }
    }
    return Math.max(0, Math.round(Number(fa.score) || 0));
  }
  function calcJointSquadAvgScore() {
    if (!S.members || !S.members.length) return 0;
    try { if (S.sharedRes) syncSharedResToMembersFes(S.sharedRes); } catch (eSr) { }
    var total = 0, cnt = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m) continue;
      var fa = m.fesActor || memberFa(m);
      if (!fa) continue;
      total += calcMemberScoreSafe(fa);
      cnt++;
    }
    return cnt > 0 ? Math.ceil(total / cnt) : 0;
  }
  var DMG_POT_TRIGGER_ID = 980003;
  function damagePotentialIconName(conf, pid) {
    try {
      var PUMod = req("Core/PotentialUtil");
      var PU = PUMod && (PUMod.default || PUMod.PotentialUtil || PUMod);
      if (PU && typeof PU.GetPotentialIcon === "function") {
        var arr = PU.GetPotentialIcon(pid, true);
        if (arr && arr[1]) return String(arr[1]);
      }
    } catch (ePi) { }
    var icId = (conf && (conf.iconId || conf.IconId)) ? num(conf.iconId || conf.IconId) : 0;
    return "Potential_" + (icId || pid);
  }
  function attachDamagePotentialIconTrigger(player, fesActor, outList) {
    try {
      if (!player || !player.TriggerMgr || !fesActor || !fesActor.potentials) return 0;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return 0;
      var TM = player.TriggerMgr;
      var PT = CS.GamePlay && CS.GamePlay.PlayerTriggerMgr;
      var PTM = CS.GamePlay && CS.GamePlay.PlayerTriggerNodeSource;
      var potSrc = PTM && PTM.Potential !== undefined ? PTM.Potential : 2;
      var pots = fesActor.potentials;
      var n = (typeof pots.Count === "number") ? pots.Count : (pots.length || 0);
      var firstDamagePot = null, firstPid = 0, firstConf = null;
      for (var i = 0; i < n; i++) {
        var p = (typeof pots.At === "function") ? pots.At(i) : pots[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (row && !row.triggerInfo && (row.isDamageSkill === true || row.IsDamageSkill === true)) {
          firstDamagePot = p; firstPid = pid; firstConf = row;
          break;
        }
      }
      if (!firstDamagePot || !(firstPid > 0)) return 0;
      if (typeof TM.FindTrigger === "function" && TM.FindTrigger(DMG_POT_TRIGGER_ID, true)) return 0;
      if (!PT || typeof PT.NewTriggerNode !== "function") return 0;
      var node = PT.NewTriggerNode(DMG_POT_TRIGGER_ID, 1);
      if (!node) return 0;
      node.Source = potSrc;
      node.Icon = damagePotentialIconName(firstConf, firstPid);
      try { node.SortOrder = firstDamagePot.timestamp != null ? firstDamagePot.timestamp : 0; } catch (eTs) { }
      node.BlessID = firstPid;
      try { node.TriggerGroup = 0; } catch (eTg) { }
      if (TM.AddTriggerNode && TM.AddTriggerNode(node)) {
        if (Array.isArray(outList)) outList.push(node);
        return 1;
      }
      return 0;
    } catch (eDp) { return 0; }
  }
  function appendDamagePotentialGroups(groups, potentials) {
    try {
      if (!Array.isArray(groups) || !potentials) return groups;
      var X = xlsx(), conf = X && X.BaseActorPotentialConf;
      if (!conf || typeof conf.Get !== "function") return groups;
      var n = (typeof potentials.Count === "number") ? potentials.Count : (potentials.length || 0);
      for (var i = 0; i < n; i++) {
        var p = (typeof potentials.At === "function") ? potentials.At(i) : potentials[i];
        var pid = p ? num(p.id) : 0;
        if (!(pid > 0)) continue;
        var row = conf.Get(pid);
        if (!row || row.triggerInfo) continue;
        if (row.isDamageSkill !== true && row.IsDamageSkill !== true) continue;
        var ord = (row.orderId && row.orderId.length > 0) ? num(row.orderId[0]) : 99;
        var grp = null;
        for (var gi = 0; gi < groups.length; gi++) {
          if (groups[gi] && num(groups[gi].order) === ord) { grp = groups[gi]; break; }
        }
        if (grp) {
          grp.ids = grp.ids || [];
          grp.ids.push(pid);
          if (!grp.triggerId) grp.triggerId = DMG_POT_TRIGGER_ID;
        } else {
          groups.push({ order: ord, ids: [pid], triggerId: DMG_POT_TRIGGER_ID });
        }
      }
    } catch (eAdp) { }
    return groups;
  }
  function installDeathHook(battle) {
    if (S.dieHook) return;
    var bj = BJ.Instance; if (!bj) return;
    try {
      var jsb = battle.BattleJs;
      if (jsb && !jsb.__lsSquadDie) {
        var oldFn = jsb.JsPlayerDie;
        jsb.JsPlayerDie = function (dead, killer) { return onDie(battle, dead, killer, oldFn, jsb); };
        jsb.__lsSquadDie = 1;
      S.jsbRef = jsb; S.dieFn = jsb.JsPlayerDie;   /* the debug key must call exactly this pair */
        log("death hook: JsPlayerDie wrapped (old=" + typeof oldFn + ")");
      } else if (!jsb) log("death hook: battle.BattleJs missing");
    } catch (e) { log("death hook fail " + e); }
    S.dieHook = true;
  }

  /* -------------------------------------------------------------- S4 room */
  var __roomKeyProbe = 0;
  function rkPick(o, names) {
    if (!o) return null;
    for (var i = 0; i < names.length; i++) {
      try {
        var v = o[names[i]];
        if (v === undefined || v === null) continue;
        if (typeof v === "object" || typeof v === "function") continue;
        return { v: v, n: names[i] };
      } catch (e) { }
    }
    return null;
  }
  /* 0.4.18: S.battle is the C# BattleBase instance; currentPhaseIndex / curPhaseInfo only exist on
   * the JS singleton BattleBreed / BattleBreedRun.  Reading the C# object produced cand=[] on device
   * while the offline harness (which fakes the JS object) always found a key. */
  function jsBattles() {
    var out = [];
    try {
      var m1 = req("GamePlay/Battle/BattleBreed");
      var C1 = (m1 && (m1.default || m1)) || null;
      if (C1) { try { if (C1.SilentInstance) out.push(["BB.Silent", C1.SilentInstance]); } catch (e1) { } }
    } catch (e3) { }
    try {
      var m2 = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var C2 = (m2 && (m2.default || m2)) || null;
      if (C2) { try { if (C2.SilentInstance) out.push(["BR.Silent", C2.SilentInstance]); } catch (e4) { } }
    } catch (e6) { }
    return out;
  }
  function bClsOf(o) {
    try { if (!o) return "none"; if (o.constructor && o.constructor.name) return String(o.constructor.name); } catch (e) { }
    try { if (o.GetType) { var t = o.GetType(); if (t && t.FullName) return String(t.FullName); } } catch (e2) { }
    return typeof o;
  }
  function roomKeyOf(battle) {
    /* 0.4.17: every source that could carry "which room is this" is collected first, so when the
     * key is missing we can say WHICH sources were empty instead of blocking the room transaction
     * forever (room tx begin never ran -> no revive, no room entry fill at all). */
    var cand = [];
    function pick(v, name) {
      try {
        if (v === undefined || v === null || v === "") return;
        if (typeof v === "object" || typeof v === "function") return;
        cand.push([name, String(v)]);
      } catch (e) { }
    }
    var b = battle, bbr = null, d = null;
    var jss = jsBattles();
    function jsAt(name) {
      for (var i = 0; i < jss.length; i++) if (jss[i][0] === name) return jss[i][1];
      return null;
    }
    var BRs = jsAt("BR.Silent") || jsAt("BR.Instance");
    var BBs = jsAt("BB.Silent") || jsAt("BB.Instance");
    /* 1) the enterData mirror - the same object we already read fesActor from */
    try { var eD = BRs && BRs.enterData; var du = eD && eD.dungeon; pick(du && du.currentPhaseIndex, "BR.enterData.phase"); } catch (e20) { }
    try { var eD2 = BRs && BRs.enterData; pick(eD2 && eD2.dungeon && eD2.dungeon.currentStageIndex, "BR.enterData.stage"); } catch (e21) { }
    try { var eD3 = BRs && BRs.enterData; pick(eD3 && eD3.dungeon && eD3.dungeon.currentPhaseInfo && eD3.dungeon.currentPhaseInfo.currentStageIndex, "BR.enterData.info.stage"); } catch (e22) { }
    /* 2) the JS run singleton's own phase info */
    try { pick(BRs && BRs.curPhaseInfo && BRs.curPhaseInfo.phaseIndex, "BR.curPhaseInfo.phase"); } catch (e23) { }
    try { pick(BRs && BRs.curPhaseInfo && BRs.curPhaseInfo.currentStageIndex, "BR.curPhaseInfo.stage"); } catch (e24) { }
    try { pick(BRs && BRs.phaseIndex, "BR.phase"); } catch (e25) { }
    /* 3) the JS battle singleton */
    try { pick(BBs && BBs.currentPhaseIndex, "BB.phase"); } catch (e26) { }
    try { pick(BBs && BBs.currentStageIndex, "BB.stage"); } catch (e27) { }
    /* 4) the C# battle object (kept as a fallback only) */
    try { pick(b && b.currentPhaseIndex, "b.phase"); } catch (e1) { }
    try { pick(b && b.currentStageIndex, "b.stage"); } catch (e2) { }
    try { pick(b && b.RoomIndex, "b.RoomIndex"); } catch (e3) { }
    try { pick(b && b.StageIndex, "b.StageIndex"); } catch (e4) { }
    try { pick(b && b.CurStageIndex, "b.CurStageIndex"); } catch (e5) { }
    try {
      var mod = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var C = (mod && (mod.default || mod)) || null;
      bbr = C ? (C.SilentInstance || null) : null;
    } catch (e6) { }
    try {
      var md = req("Gen/ModelBreedDungeon");
      d = md && (md.Instance || (md.default && md.default.Instance));
    } catch (e7) { }
    try { pick(bbr && bbr.curPhaseInfo && bbr.curPhaseInfo.phaseIndex, "bbr.info.phase"); } catch (e8) { }
    try { pick(bbr && bbr.curPhaseInfo && bbr.curPhaseInfo.currentStageIndex, "bbr.info.stage"); } catch (e9) { }
    try { pick(bbr && bbr.phaseIndex, "bbr.phase"); } catch (e10) { }
    try { pick(d && d.currentPhaseIndex, "d.phase"); } catch (e11) { }
    try { pick(d && d.currentStageIndex, "d.stage"); } catch (e12) { }
    try { pick(d && d.currentPhaseInfo && d.currentPhaseInfo.currentStageIndex, "d.info.stage"); } catch (e13) { }
    try { pick(d && d.data && d.data.currentPhase, "d.data.phase"); } catch (e14) { }
    try { pick(d && d.data && d.data.currentRoomId, "d.data.room"); } catch (e15) { }
    /* 0.4.17 second wave: name-tolerant readers, so a build that renamed the direct fields still
     * yields a key (the sim's synthetic battle only carries the rkPick names). */
    try { var p0 = rkPick(b, ["currentPhaseNumber", "phaseIndex", "PhaseIndex", "currentPhase"]); pick(p0 && p0.v, "b.phasePick"); } catch (e16) { }
    try { var s0 = rkPick(b, ["CurStageIndex", "StageIndex", "currentStageIndex", "stageIndex"]); pick(s0 && s0.v, "b.stagePick"); } catch (e17) { }
    try { var s1 = rkPick(b && b.BattleContextBase, ["StageIndex", "stageIndex", "RoomIndex"]); pick(s1 && s1.v, "ctx.stagePick"); } catch (e18) { }
    try { var s2 = rkPick(bbr, ["phaseIndex", "PhaseIndex", "currentPhaseIndex"]); pick(s2 && s2.v, "bbr.phasePick"); } catch (e19) { }
    /* the key is the last two stated values: <phase>|<stage>.  Two sources agreeing on the same
     * number is normal, so we do not require the values to differ. */
    var key = null, src = "";
    /* 0.4.18: pairing by SOURCE, not by position - "last two values" degraded to 7|7 when phase and
     * stage were read from the same field family. */
    var PAIRS = ["BR.enterData", "BR.curPhaseInfo", "BB", "b", "bbr.info", "d"];
    for (var pi = 0; pi < PAIRS.length && !key; pi++) {
      var pfx = PAIRS[pi], phv = null, stv = null;
      for (var ci = 0; ci < cand.length; ci++) {
        var nm = cand[ci][0];
        if (nm.indexOf(pfx) !== 0) continue;
        if (/\.(info\.)?stage$/.test(nm) && stv === null) stv = cand[ci][1];
        else if (/\.phase$/.test(nm) && phv === null) phv = cand[ci][1];
      }
      if (phv !== null && stv !== null) { key = phv + "|" + stv; src = pfx; }
    }
    if (!key && cand.length >= 2) {
      var x = cand[cand.length - 2], y = cand[cand.length - 1];
      key = x[1] + "|" + y[1]; src = y[0];
    }
    if (!__roomKeyCandAt || ((S.frames | 0) - __roomKeyCandAt) >= 600) {
      __roomKeyCandAt = S.frames | 0;
      log("room key cand=" + JSON.stringify(cand.slice(0, 8)) + " n=" + cand.length + " bCls=" + bClsOf(b) + " br=" + bClsOf(BRs) + " bb=" + bClsOf(BBs));
    }
    if (!key) return null;
    if (S.roomKeySrc !== src) { S.roomKeySrc = src; log("room key src=" + src + " key=" + key); }
    return { key: key, src: src };
  }

  function reviveAtOneHp(m) {
    try { S.reviveGraceFrame = S.frames | 0; } catch (eGr1) { }
    try { S.inRevive = 1; refreshBump('revive'); } catch (eRB4) { }
    var a = m.actor;
    if (!a) return false;
    var pos = null;
    try { pos = a.Position; } catch (e) { }
    try { a.gameObject.SetActive(true); } catch (e) { }
    try { a.SetActive(true); } catch (e) { }
    try { a.Revive(pos); } catch (e) { log("room revive call fail id=" + m.id + " " + e); }
    /* 0.3.0: a revived body must rebuild its hit boxes; the death path may have detached them. */
    try { if (a.BehitBoxMgr && a.BehitBoxMgr.Init) a.BehitBoxMgr.Init(); } catch (eRI) { log("revive behit init err=" + eRI); }
    try { a.Attr.SetDeadHP(fpFn("FloatToFp")(0)); } catch (e) { }
    try { a.Attr.SetHP(fpFn("FloatToFp")(1)); } catch (e) { }
    try { if (typeof a.SetLogicAlpha === "function") a.SetLogicAlpha(1); } catch (eLa) { }
    try {
      if (isBossRushSquad() && a) {
        if (S.brNetActor === undefined) S.brNetActor = !!a.NetActor;
        if (S.brPvpActor === undefined) S.brPvpActor = !!a.PVPActor;
        if (S.brPlayerId === undefined && a.PlayerID !== undefined) S.brPlayerId = a.PlayerID;
        if (S.brFsUid === undefined && a.PlayerIDForFS64) S.brFsUid = a.PlayerIDForFS64;
        if (S.brInputPid === undefined && a.Input && a.Input.PlayerId !== undefined) S.brInputPid = num(a.Input.PlayerId);
        if (!S.brActorPvp) S.brActorPvp = findBossRushActorPvp(a);
        a.NetActor = false;
        a.PVPActor = false;
        try { a.PlayerIDForFS64 = (typeof BigInt === "function") ? BigInt(0) : 0; } catch (eZDe) { }
      }
    } catch (eBrDe) { }
    try {
      if (a.Input && typeof a.Input.RemoveAllInputCmdBlock === "function") {
        var blkSrc = (CS.GamePlay && CS.GamePlay.InputCmdBlockSource && CS.GamePlay.InputCmdBlockSource.Script !== undefined)
          ? CS.GamePlay.InputCmdBlockSource.Script : 2;
        a.Input.RemoveAllInputCmdBlock(blkSrc);
      }
    } catch (eIb) { }
    /* leave the field: disable hitboxes BEFORE stopping logic so RefreshHitBoxs() applies the flag. */
    try { if (a.BuffMgr && typeof a.BuffMgr.AddBuff === "function") a.BuffMgr.AddBuff("2207", f2(9999), f2(1), 1, a); } catch (eB2207P) { }
    disableBehit(a, m);
    try { a.SetLogicActive(false, false); } catch (e) { }
    try { cleanupTetheredBulletsOnDeactivate(a, m, "park"); } catch (eTb) { }
    try { syncRachelCompanions(a, m, false, "park"); } catch (eRcP) { }
    try { syncTaokakaClones(a, m, false, "park"); } catch (eTkP) { }
    try { syncCellsCompanions(a, m, false, "park"); } catch (eClP) { }
    try { a.SetRenderActive(false); } catch (e) { }
    m.dead = false;
    m.alive = true;
    m.hp = 1;
    m.deadAtRoom = undefined;
    /* 0.6.4: the revive HP must also become the record value.  Without this the next
     * activate() restores m.record.hp (the HP from before death, e.g. 507/9362) and the
     * player comes back to a small-but-wrong HP instead of the 1 HP we just set. */
    try { m.record = m.record || {}; m.record.hp = 1; } catch (eRc) { }
    try { if (m.st) m.st.hp = 1; } catch (eSt) { }
    try { m.lastHp = 1; } catch (eLh) { }
    log("room revive slot=" + m.idx + " id=" + m.id + " hp=1 rec=1");
    log("revive slot=" + m.idx + " room=" + (S.roomKey || "-") + " hp=1 alive=true");
    try { S.inRevive = 0; } catch (eRv0) { }
    return true;
  }

  /* 0.3.1 (user bug C): the camera only followed the new actor at switch time, so after a room
   * change / elevator ride it kept looking at the old one.  One helper, called from BOTH paths. */
  /* 0.3.2 (user bug B): a.SmoothObject is null on the live build, so walk a candidate chain. */

  function camFmtRect(r) {
    if (!r) return "null";
    try {
      return Number(num(r.x)).toFixed(1) + "," + Number(num(r.y)).toFixed(1) + "," +
        Number(num(r.width)).toFixed(1) + "x" + Number(num(r.height)).toFixed(1);
    } catch (e) { return "?"; }
  }
  function camCpm() {
    try {
      return (typeof CS !== "undefined" && CS && CS.GamePlay && CS.GamePlay.CameraParamMgr)
        ? CS.GamePlay.CameraParamMgr.Instance : null;
    } catch (e) { return null; }
  }
  function sameComp(a, c) {
    if (!a || !c) return a === c;
    if (a === c) return true;
    try { if (typeof a.GetInstanceID === "function" && typeof c.GetInstanceID === "function") return num(a.GetInstanceID()) === num(c.GetInstanceID()); } catch (eId) { }
    return samePtr(a, c);
  }
  function isFtgOrMultiFollowTarget(cf, fp) {
    if (!cf || sameComp(cf, fp)) return false;
    try {
      var nm = (cf.gameObject && cf.gameObject.name) ? String(cf.gameObject.name) : "";
      if (/FTGCameraFocus|_CoopCamera|CameraFollowMultiPlayer/i.test(nm)) return true;
    } catch (eNm) { }
    try {
      if (cf.TargetPlayers !== undefined || cf.Players !== undefined || cf.FocusTargets !== undefined) return true;
    } catch (eTp) { }
    return false;
  }
  function isCinemaPlaying(battle, actor) {
    try { if (actor && actor.CinemaControl === true) return "cinema-control"; } catch (eAc) { }
    try {
      if (BJ && BJ.Instance && BJ.Instance.BossDieShowing === true) return "boss-die-show";
    } catch (eBd) { }
    try {
      var cm = (U && U.GetSingleton && CS && CS.CustomTimeline && CS.CustomTimeline.CinemaManager)
        ? U.GetSingleton(CS.CustomTimeline.CinemaManager) : null;
      if (cm && typeof cm.IsCinemaExist === "function" && cm.IsCinemaExist()) return "cinema-timeline";
    } catch (eCm) { }
    try {
      var dmMod = req("Manager/TsDialogManager");
      var DM = dmMod && (dmMod.default || dmMod);
      var dm = (U && U.GetSingleton && DM) ? U.GetSingleton(DM) : (DM && DM.Instance ? DM.Instance : null);
      if (dm && (dm.inCinemaProcess === true || dm.inDialogProcess === true)) return "dialog-cinema";
    } catch (eDm) { }
    return "";
  }
  function actorActionLockVal() {
    try {
      var gim = (U && U.GetSingleton && CS && CS.GamePlay && CS.GamePlay.GameInputManager)
        ? U.GetSingleton(CS.GamePlay.GameInputManager) : null;
      if (gim && gim.ActorActionFlag !== undefined) {
        var f1 = num(gim.ActorActionFlag) || 0;
        if (f1 !== 0) return f1;
      }
    } catch (eG) { }
    try {
      var dbMod = req("DataBinding");
      var db = dbMod && dbMod.DB;
      if (db && db.Input && db.Input.ActorLockFlags && db.Input.ActorLockFlags.Value !== undefined) {
        var f2v = num(db.Input.ActorLockFlags.Value) || 0;
        if (f2v !== 0) return f2v;
      }
    } catch (eDb) { }
    return 0;
  }
  function cameraCutsceneState(battle, cam) {
    var out = { scriptedCam: false, reason: "", animOn: false, mode: 0, fpOff: false, ftgOn: false, cpm: null, cf: null };
    var pAct = null;
    try { pAct = battle && battle.PlayerSelf; } catch (ePa) { }
    var cinWhy = isCinemaPlaying(battle, pAct);
    if (cinWhy) { out.scriptedCam = true; out.reason = cinWhy; }
    if (!cam) return out;
    try {
      out.animOn = !!(cam.Animator && cam.Animator.enabled === true);
      if (out.animOn) {
        out.scriptedCam = true;
        if (!out.reason) out.reason = "cam-animator";
      }
    } catch (eAn) { }
    try {
      out.mode = (cam.Mode !== undefined) ? (num(cam.Mode) || 0) : 0;
      if (out.mode !== 0) {
        out.scriptedCam = true;
        if (!out.reason) out.reason = "cam-mode:" + out.mode;
      }
    } catch (eMd) { }
    try {
      var fp = cam.FollowPlayer;
      var cpm = camCpm();
      var cf = cpm ? cpm.CurFollowTarget : null;
      out.cpm = cpm;
      out.cf = cf;
      out.ftgOn = isFtgOrMultiFollowTarget(cf, fp);
      out.fpOff = !!(fp && (fp.enabled === false || (fp.gameObject && fp.gameObject.activeSelf === false)));
    } catch (eFp) { }
    return out;
  }
  function spShopCutsceneReason(battle, actor) {
    if (S.spShopExitCutscene) return "sp-shop-exit";
    var act = actor;
    try { if (!act && battle) act = battle.PlayerSelf; } catch (eA) { }
    if (act) {
      try { if (act.Input && act.Input.LockInputToRight === true) return "lock-input-right"; } catch (eLr) { }
      try {
        if (act.BuffMgr && typeof act.BuffMgr.Find === "function" && act.BuffMgr.Find("spShopLockInput")) {
          return "sp-shop-lock-buff";
        }
      } catch (eBf) { }
    }
    return "";
  }
  function cutsceneSwitchBlockReason(battle, actor) {
    var spCut = spShopCutsceneReason(battle, actor);
    if (spCut) return spCut;
    var cin = isCinemaPlaying(battle, actor);
    if (cin) return cin;
    var aLock = actorActionLockVal();
    if (aLock !== 0) return "actor-action-lock:" + aLock;
    try {
      if (battle && battle.HoldLogic !== undefined) {
        var hl = num(battle.HoldLogic) || 0;
        if (hl !== 0) return "hold-logic:" + hl;
      }
    } catch (eHl) { }
    try {
      var cam = battle && battle.CameraDirector;
      var csSt = cameraCutsceneState(battle, cam);
      if (csSt.reason) return csSt.reason;
    } catch (eCs) { }
    return "";
  }
  function isHardCutsceneReason(r) {
    if (!r) return false;
    return r !== "hold-logic:2";
  }
  function ensureCameraBoundsAndFollow(battle, cam, why) {
    if (!cam) return;
    try {
      if (isBossRushSquad() && num(cam.Mode) !== 0) {
        var animOn = false;
        try { animOn = !!(cam.Animator && cam.Animator.enabled); } catch (eAn) { }
        if (!animOn && (why === "switch" || why === "switch-late" || why === "bossrush-stage" || why === "bossrush-init")) {
          try { if (typeof cam.ResetToAutoMode === "function") cam.ResetToAutoMode(false); else cam.Mode = 0; } catch (eMd) { }
        }
      }
    } catch (eBrMd) { }
    var camState = cameraCutsceneState(battle, cam);
    if (camState.scriptedCam) {
      return;
    }
    try {
      var fp = cam.FollowPlayer;
      if (fp && !camState.ftgOn) {
        try { if (fp.gameObject && fp.gameObject.activeSelf === false) fp.gameObject.SetActive(true); } catch (eGo) { }
        try { if (fp.enabled === false) fp.enabled = true; } catch (eEn) { }
      }
    } catch (eFp) { }
    try {
      var cpm = camState.cpm || camCpm();
      if (cpm) {
        var fp2 = cam.FollowPlayer;
        if (fp2 && cpm.CurFollowTarget && !camState.ftgOn && !sameComp(cpm.CurFollowTarget, fp2) && typeof cpm.RegFollowTarget === "function") {
          try { cpm.RegFollowTarget(fp2); } catch (eReg) { }
        }
        var lb = cpm.LogicBoundsCur;
        var bnd = cpm.Bounds;
        var bRect = bnd ? bnd.Rect : null;
        var badBounds = (!lb || !lb.Enabled) || !bnd || !bRect || (num(bRect.width) <= 0.01 && num(bRect.height) <= 0.01);
        if (badBounds && battle && battle.MapMgr && typeof battle.MapMgr.FindLogicRegionByName === "function" &&
            typeof battle.SetCamAndPlayerBoundsRegion === "function") {
          var bb = battle.MapMgr.FindLogicRegionByName("BoundsBase");
          if (bb && typeof bb.GetGlobalRectFp === "function") {
            battle.SetCamAndPlayerBoundsRegion(bb.GetGlobalRectFp(), true);
            log("camera bounds restored from BoundsBase why=" + why);
          }
        }
      }
    } catch (eCpm) { }
  }
  function logCamDiag(battle, a, why) {
    try {
      var cam = battle && battle.CameraDirector;
      if (!cam) return;
      var cp = "?";
      try {
        var tr = cam.transform;
        if (tr && tr.position) cp = num(tr.position.x).toFixed(2) + "," + num(tr.position.y).toFixed(2) + "," + num(tr.position.z).toFixed(2);
      } catch (eCp) { }
      var ap = "?";
      try { if (a && a.Position) ap = num(a.Position.x).toFixed(2) + "," + num(a.Position.y).toFixed(2); } catch (eAp) { }
      var md = "?"; try { md = String(num(cam.Mode)); } catch (eM) { }
      var fp = cam.FollowPlayer;
      var fpEn = "?", fpOwn = "?", fpTgt = "?", fpLook = "?";
      if (fp) {
        try { fpEn = (fp.enabled ? "1" : "0") + "/" + (fp.gameObject && fp.gameObject.activeInHierarchy ? "1" : "0"); } catch (e0) { }
        try {
          var pf = fp.PlayerFollowing;
          fpOwn = pf ? ("ok:" + (pf.m_Owner ? idOf(pf.m_Owner) : "?")) : "null";
        } catch (e1) { }
        try { if (fp.TargetPos) fpTgt = num(fp.TargetPos.x).toFixed(2) + "," + num(fp.TargetPos.y).toFixed(2); } catch (e2) { }
        try { if (fp.m_lookPos) fpLook = num(fp.m_lookPos.x).toFixed(2) + "," + num(fp.m_lookPos.y).toFixed(2); } catch (e3) { }
      }
      var cpm = camCpm();
      var cfName = "?", cPrio = "?", bStr = "?", lbStr = "?", scrAct = "?";
      if (cpm) {
        try {
          var cf = cpm.CurFollowTarget;
          cfName = cf ? (samePtr(cf, fp) ? "FollowPlayer" : ((cf.gameObject && cf.gameObject.name) || "other")) : "null";
          if (cf && cf.Priority !== undefined) cPrio = String(num(cf.Priority));
        } catch (e4) { }
        try { bStr = camFmtRect(cpm.Bounds && cpm.Bounds.Rect); } catch (e5) { }
        try {
          var lb = cpm.LogicBoundsCur;
          lbStr = lb ? (camFmtRect(lb.Rect) + ",en=" + (lb.Enabled ? 1 : 0)) : "null";
        } catch (e6) { }
        try { scrAct = (cpm.ScriptBounds && cpm.ScriptBounds.Active) ? "1" : "0"; } catch (e7) { }
      }
      log("cam diag why=" + why + " id=" + idOf(a) + " mode=" + md + " camPos=" + cp +
          " actorPos=" + ap + " fp=" + fpEn + " fpOwn=" + fpOwn + " tgtPos=" + fpTgt + " look=" + fpLook +
          " curFollow=" + cfName + "(p=" + cPrio + ") bounds=" + bStr + " logic=" + lbStr + " scr=" + scrAct);
    } catch (eD) { }
  }
  function camCand(a) {
    var out = [];
    try { if (a && a.SmoothObject) out.push({ kind: "SmoothObject", t: a.SmoothObject }); } catch (e) { }
    try { if (a && a.ActorModel && a.ActorModel.transform) out.push({ kind: "ActorModel", t: a.ActorModel.transform }); } catch (e) { }
    try { if (a && a.transform) out.push({ kind: "transform", t: a.transform }); } catch (e) { }
    try { if (a && a.gameObject && a.gameObject.transform) out.push({ kind: "gameObject", t: a.gameObject.transform }); } catch (e) { }
    return out;
  }
  function retargetCamera(a, why) {
    var slot = curMember() ? curMember().idx : "?";
    if (txGuardOn() && S.roomTx && why !== "room") { txLog("skip why=room what=camera why=" + why); return 0; }
    if (!a) { log("camera retarget slot=" + slot + " why=" + why + " target=none ok=0"); return 0; }
    var cam = null; try { cam = S.battle && S.battle.CameraDirector; } catch (e) { }
    if (cam) ensureCameraBoundsAndFollow(S.battle, cam, why);
    var camSt = cam ? cameraCutsceneState(S.battle, cam) : { scriptedCam: false, animOn: false, mode: 0, ftgOn: false, reason: "" };
    if (cam && (camSt.animOn || camSt.mode !== 0 || (camSt.scriptedCam && why !== "room"))) {
      log("camera retarget skip slot=" + slot + " id=" + idOf(a) + " why=" + why + " reason=" + (camSt.reason || "scripted"));
      return 0;
    }
    var cands = camCand(a), tgt = null, kind = "none", ok = 0;
    var valid = [];
    var hasCsTr = (typeof CS !== "undefined" && CS && CS.UnityEngine && CS.UnityEngine.Transform);
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (!c || !c.t) continue;
      if (c.kind === "SmoothObject" && hasCsTr && !(c.t instanceof CS.UnityEngine.Transform)) {
        var unwrapped = null;
        try { if (c.t.transform && (c.t.transform instanceof CS.UnityEngine.Transform)) unwrapped = c.t.transform; } catch (eUn) { }
        if (!unwrapped) continue;
        valid.push({ kind: c.kind, t: unwrapped });
        log("camera cand i=" + i + " kind=" + c.kind + " ok=1");
        continue;
      }
      valid.push(c);
      log("camera cand i=" + i + " kind=" + c.kind + " ok=1");
    }
    if (!valid.length) log("camera cand i=0 kind=none ok=0");
    if (cam && valid.length) {
      var fp2 = null; try { fp2 = cam.FollowPlayer; } catch (eFp) { }
      for (var vi = 0; vi < valid.length; vi++) {
        var vc = valid[vi];
        var candT = vc.t;
        try {
          if (vc.kind === "SmoothObject" && candT && candT.transform && hasCsTr && !(candT instanceof CS.UnityEngine.Transform)) {
            candT = candT.transform;
          }
        } catch (eTr) { }
        try {
          if (fp2 && fp2.SetFollowTarget) {
            fp2.SetFollowTarget(candT);
            var hasFollowing = true;
            try { if (fp2.PlayerFollowing === null && vi + 1 < valid.length) hasFollowing = false; } catch (ePfChk) { }
            if (!hasFollowing) continue;
            ok = 1; tgt = candT; kind = vc.kind; break;
          }
          else if (cam.ForceSetSinglePlayerFollowTarget) {
            cam.ForceSetSinglePlayerFollowTarget(candT);
            var hasFollowing2 = true;
            try { if (fp2 && fp2.PlayerFollowing === null && vi + 1 < valid.length) hasFollowing2 = false; } catch (ePfChk2) { }
            if (!hasFollowing2) continue;
            ok = 1; tgt = candT; kind = vc.kind; break;
          }
        } catch (e2) {
          log("camera set EXC why=" + why + " kind=" + vc.kind + " " + e2);
        }
      }
      if (!ok) {
        tgt = valid[0].t;
        kind = valid[0].kind;
      }
    } else if (valid.length) {
      tgt = valid[0].t;
      kind = valid[0].kind;
    }
    try {
      if (camSt.ftgOn && camSt.cf && (why === "switch" || why === "switch-late") &&
          CS && CS.GamePlay && CS.GamePlay.CameraUtil && typeof CS.GamePlay.CameraUtil.SetCameraFollowMultiPlayers === "function" &&
          S.battle && S.battle.PlayerObjMgr && typeof S.battle.PlayerObjMgr.FindPlayersByTag === "function") {
        var bList = S.battle.PlayerObjMgr.FindPlayersByTag("boss");
        var bossAct = (bList && num(bList.Count) > 0) ? bList.get_Item(0) : null;
        if (bossAct) {
          CS.GamePlay.CameraUtil.SetCameraFollowMultiPlayers(camSt.cf, true, a, bossAct);
          log("camera ftg retarget id=" + idOf(a) + " why=" + why);
        }
      }
    } catch (eFtgR) { }
    var back = "none";
    try {
      var t2 = cam && cam.FollowPlayer ? (cam.FollowPlayer.PlayerFollowing || cam.FollowPlayer.Target || cam.FollowPlayer.FollowTarget || null) : null;
      if (!t2) back = "none";
      else if (samePtr(t2, tgt) || (t2.transform && samePtr(t2.transform, tgt)) || (t2.m_Owner && samePlayer(t2.m_Owner, a))) back = "same";
      else back = "other";
    } catch (e3) { }
    log("camera retarget slot=" + slot + " id=" + idOf(a) + " why=" + why + " target=" + kind +
        "@" + (tgt ? ptr(tgt) : "none") + " tgt=" + kind + " back=" + back + " ok=" + ok);
    if (why === "switch" || why === "switch-late" || why === "bossrush-stage" || why === "bossrush-init") {
      logCamDiag(S.battle, a, why);
    }
    return ok;
  }

  /* 0.3.3 (captain): every blocking step gets a synchronous begin/end pair, so a frozen
   * process still leaves the last line pointing at the culprit (File.AppendAllText is sync). */
  function txLog(msg) {
    try { log(msg); } catch (e) { }   /* 0.3.6: no prefix -- rows must match the verifier literals */
  }
  function txGuardOn() { return S.txGuard !== 0; }

  function room(battle) {
    comboFinish("room");
    if (S.inRoom) { log("room rt reenter skip"); return; }
    if (S.battle && battle && S.battle !== battle) { S.roomKey = null; }
    S.inRoom = 1;
    try {
      S.roomCalls++;
      battle = battle || S.battle;
      if (!battle) return;
      var cls = null; try { cls = battle.BattleClassName; } catch (e) { }
      if (cls && cls !== "BattleBreed") { log("room skip cls=" + cls); return; }
      var kk0 = roomKeyOf(battle), key = kk0 && kk0.key;
      txLog("room tx begin key=" + (key || "none") + (kk0 && kk0.src ? " src=" + kk0.src : ""));
      if (!key) { log("room key pending (phase/stage not readable yet)"); return; }
      if (key === S.roomKey) { log("room skip key=" + key); return; }
      S.roomKey = key;
      resetRoomBehit();
      resetSquadCombatCarryOnRoom();
      S.projGive = {}; S.projFail = {}; S.projLastAct = -999;   /* new room, new chance to grab */
      var revived = 0;
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (m && m.dead) {
          var mk = (S.reviveMarks || (S.reviveMarks = {}));
          var bit = mk[key] || 0;
          if (bit & (1 << i)) { log("revive skip slot=" + i + " already=1"); continue; }
          txLog("room tx step=revive begin slot=" + i);
          if (reviveAtOneHp(m)) { revived++; mk[key] = bit | (1 << i); }
          txLog("room tx step=revive end slot=" + i + " ok=" + (m && !m.dead ? 1 : 0));
        }
      }
      for (var j2 = 0; j2 < S.members.length; j2++) {
        var mj = S.members[j2]; var mk2 = S.reviveMarks || {};
        if (mj && !mj.dead && ((mk2[key] || 0) & (1 << j2))) log("revive skip slot=" + j2 + " already=1");
      }
      log("room=" + key + " revived=" + revived + " roomCalls=" + S.roomCalls);
      var cm = curMember();
      if (revived) {
        var alive = nextAlive();
        if (alive && (!cm || cm.dead)) {
          txLog("room tx step=switchTo begin slot=" + alive.idx);
          switchTo(alive, "room");
          txLog("room tx step=switchTo end slot=" + alive.idx);
        }
      }
      cm = curMember();
      if (cm) {
        txLog("room tx step=applySkills begin slot=" + cm.idx);
        try { applySkills(cm, "room"); } catch (e) { log("room applySkills fail " + e); }
        txLog("room tx step=applySkills end slot=" + cm.idx);
      }
      if (cm && cm.actor) {
        txLog("room tx step=camera begin slot=" + cm.idx);
        try { retargetCamera(cm.actor, "room"); } catch (eRC) { log("camera retarget EXC why=room " + eRC); }
        txLog("room tx step=camera end slot=" + cm.idx);
    try { spPaint(cm, "room"); } catch (eSp8) { log("sp paint room EXC " + eSp8); }
      }
      txLog("room tx end key=" + key + " revived=" + revived);
    /* 0.3.25: the server push lands during a room transition -- repair the self member here too. */
    try {
      for (var si = 0; si < S.members.length; si++) {
        var sm = S.members[si];
        if (!sm || !sm.isSelf) continue;
        potFixAll(memberFa(sm), "room");
      }
    } catch (ePR) { log("pot fixall EXC " + ePR); }
      try { syncAllMembersSanBuffs("room"); } catch (eSnRm) { }
      try {
        for (var spMi = 0; spMi < S.members.length; spMi++) {
          if (S.members[spMi] && S.members[spMi].actor) syncMemberSpecialRoomTriggers(S.members[spMi], "room");
        }
      } catch (eSpRm) { }
      S.slSkipNextPersist = 0;
      try { var dRmSave = currentRunDungeon(); if (dRmSave) persistActiveRun(dRmSave, S.cfgIds || squadCfg()); } catch (ePrRm) { }
    } catch (e) { log("room rt fail " + e); }
    finally { S.inRoom = 0; }
  }

  /* 0.3.5 (t63): room work is scheduled from the hook and executed from the tick,
   * one step per frame: revive -> switchTo -> applySkills -> camera. */
  function txStep(what, slot, fn) {
    txLog("room tx step=" + what + " begin slot=" + slot);
    try { if (fn) fn(); } catch (e) { log("room tx step=" + what + " EXC slot=" + slot + " " + e); }
    finally { txLog("room tx step=" + what + " end slot=" + slot); }
  }

  function roomSchedule(battle, why) {
    if (!battle) return;
    var cls = null; try { cls = battle.BattleClassName; } catch (e) { }
    if (cls && cls !== "BattleBreed") { log("room schedule skip cls=" + cls); return; }
    var fa0 = null, ts0 = null;
    try { var pr = getProjection(); fa0 = pr || null; } catch (eA) { }
    try { ts0 = beginStamp(battle); } catch (eB) { }
  S.roomPendWas = S.roomPend || null;
    S.roomPend = { battle: battle, frame: S.frames, phase: 0, rk: null, i: 0, revived: 0, warned: 0,
                   why: why || "hook", fa0: fa0, uid0: fa0 ? faUid(fa0) : 0, ts0: ts0, prevRoom: S.roomKey || null, landed: 0, waits: 0 };
    var rk0 = "pending"; try { var kkQ = roomKeyOf(battle); rk0 = (kkQ && kkQ.key) || "pending"; } catch (eK) { }
  txLog("room queue key=" + rk0 + " why=" + (why || "hook") + " frame=" + S.frames + " uid0=" + (fa0 ? faUid(fa0) : "none") + " prev=" + (function () { try { return (S.roomPendWas && S.roomPendWas.rk) || "none"; } catch (e) { return "none"; } })());
    try {
      var DQ = (S.roomQ = S.roomQ || {});
      var dq = DQ[rk0];
      if (dq && (S.frames - dq.frame) < 180) {
        dq.n = (dq.n || 0) + 1;
        txLog("room queue dup key=" + rk0 + " n=" + dq.n + " gapFrames=" + (S.frames - dq.frame));
      } else { DQ[rk0] = { frame: S.frames, n: 1 }; }
    } catch (eQ) { }
    txLog("room pend why=" + (why || "hook") + " frame=" + S.frames);
  }

  /* 0.3.6 (t64 appendix A): during a room transition the Load reply replaces the FesActor wholesale
   * (BattleBreedRun.js@9969/@14461/@7317, BattleBreedRunUtil.js@13800) and AttrGroup.Apply() starts with
   * Shared.SetToZero(), so any attr/skill/potential work before that lands is either lost or applied to
   * the wrong actor.  We therefore wait for evidence that the reply landed. */
  function beginStamp(battle) {
    try { var bi = battle && battle.beginInfo; if (bi && bi.beginTimestamp !== undefined) return String(bi.beginTimestamp); } catch (e) { }
    return null;
  }
  function loadLanded(P) {
    if (!P) return false;
    var fa = null; try { fa = getProjection(); } catch (e) { }
    /* 0.3.10: when the schedule was taken before the projection existed (fa0=null) neither
     * "object replaced" nor "uid changed" can ever become true -- treat "it appeared" as landed. */
    if (!P.fa0) return !!fa;
    if (fa && P.fa0 && !samePtr(fa, P.fa0)) return true;              /* object replaced */
    if (fa && P.uid0 && faUid(fa) && faUid(fa) !== P.uid0) return true; /* uid changed */
    var ts = beginStamp(P.battle);
    if (ts && P.ts0 != null && ts !== P.ts0) return true;              /* new run started */
    return false;
  }

  /* 0.3.9 (captain 2): if the load gate times out we still owe the player a living party.
   * Revive only -- no attribute, skill, potential or camera work while the engine is still
   * rebuilding the room (that is exactly the order that used to run half-applied). */
  /* 0.3.15 (re-arch E1-E3): read-only probes that decide between the two exclusive root causes.
   *   E1  the enter-stage coroutine may silently return from its BattleDelayMgr await
   *   E2  finishEnterStage may never be reached at all
   *   E3  the process may still be parked in BattleProcs
   * Nothing here changes behaviour: every engine call is wrapped and only logs. */
  var __probeState = (G.__lsProbeState = G.__lsProbeState || { delayWrap: 0, finWrap: 0, lastAt: -999 });
  function probeDelay() {
    var dm = null, owner = null, name = "none";
    try { var bj = BJ.Instance; if (bj && bj.BattleDelayMgr) { dm = bj.BattleDelayMgr; owner = dm; name = "BattleDelayMgr"; } } catch (e1) { }
    if (!dm) { try { var p = BJ.prototype; if (p && p.Delay) { dm = p; name = "BattleJs.prototype"; } } catch (e2) { } }
    if (!dm || !dm.Delay) { if (!__probeState.noDelay) { __probeState.noDelay = 1; log("probe: delay wrap skip reason=no-delay"); } return; }
    if (__probeState.delayWrap) return;
    try {
      var old = dm.Delay;
      dm.Delay = function (ms, tag) {
        var r = null;
        try { r = old.call(this, ms, tag); } catch (eD2) { log("probe: delay EXC tag=" + (tag || "?") + " " + eD2); throw eD2; }
        if ((tag || "") === "ES" || (tag || "") === "EC") log("probe: delay tag=" + (tag || "?") + " ms=" + ms + " ok=" + (r ? 1 : 0));
        return r;
      };
      __probeState.delayWrap = 1;
      log("probe: delay wrapped src=" + name);
    } catch (e3) { log("probe: delay wrap err=" + e3); }
  }
  function probeFinishEnterStage() {
    if (__probeState.finWrap) return;
    try {
      var bj = BJ.Instance; if (!bj || !bj.BattleProcs) return;
      var lst = bj.BattleProcs;
      var n = 0; try { n = (typeof lst.Count === "function") ? lst.Count() : lst.Count; } catch (e4) { n = 0; }
      if (!(n > 0)) return;
      for (var i = 0; i < n; i++) {
        var pr = null; try { pr = lst.get_Item ? lst.get_Item(i) : lst[i]; } catch (e5) { continue; }
        if (!pr) continue;
        var ctor = null; try { ctor = pr.constructor; } catch (e6) { continue; }
        var proto = ctor && ctor.prototype;
        if (!proto || !proto.finishEnterStage || proto.__lsFinProbe) continue;
        var ofn = proto.finishEnterStage;
        proto.finishEnterStage = function () { log("probe: enter finishEnterStage"); try { return ofn.apply(this, arguments); } catch (eF2) { log("probe: enter finishEnterStage EXC " + eF2); throw eF2; } };
        proto.__lsFinProbe = 1;
        __probeState.finWrap = 1;
        log("probe: finishEnterStage wrapped");
        break;
      }
    } catch (e7) { log("probe: finish wrap err=" + e7); }
  }
  function probePeriodic() {
    if ((S.frames - __probeState.lastAt) < 300) return;
    __probeState.lastAt = S.frames;
    probeDelay();
    probeFinishEnterStage();
    var pend = "?", tags = "-";
    try {
      var dm2 = BJ.Instance && BJ.Instance.BattleDelayMgr;
      var ms = dm2 && (dm2.m_Delays || dm2.Delays);
      if (ms) {
        var sz = (typeof ms.Count === "function") ? ms.Count() : (typeof ms.get_Count === "function" ? ms.get_Count() : ms.Count);
        pend = (sz === undefined || sz === null) ? "?" : sz;
        var arr = [];
        if (sz > 0) for (var q = 0; q < Math.min(3, sz); q++) { var it = null; try { it = ms.get_Item ? ms.get_Item(q) : ms[q]; } catch (e8) { } if (it) arr.push(String(it.tag || it.Tag || "?")); }
        tags = arr.length ? arr.join(",") : "-";
      }
    } catch (e9) { }
    var proc = 0, born = "?";
    try {
      var bj3 = BJ.Instance, l3 = bj3 && bj3.BattleProcs;
      var n3 = l3 ? ((typeof l3.Count === "function") ? l3.Count() : l3.Count) : 0;
      for (var j = 0; j < (n3 || 0); j++) { var p3 = null; try { p3 = l3.get_Item ? l3.get_Item(j) : l3[j]; } catch (eA) { } var nm = "?"; try { nm = p3 && p3.constructor && p3.constructor.name; } catch (eB) { } if (nm && String(nm).indexOf("EnterStage") >= 0) { proc = 1; break; } }
      try { born = (S.battle && S.battle.GetBornPositionComponent && S.battle.GetBornPositionComponent()) ? 1 : 0; } catch (eC) { born = "?"; }
    } catch (eD) { }
    log("probe: delays pending=" + pend + " tags=" + tags + " proc EnterStage=" + proc + " born=" + born);
  }
  function roomDegrade(P) {
    var n = 0, bad = 0;
    for (var i = 0; i < S.members.length; i++) {
      var m = S.members[i];
      if (!m || !m.dead) continue;
      try { if (reviveAtOneHp(m)) { n++; } else { bad++; } } catch (e) { bad++; }
    }
  return { revived: n, failed: bad };
  }
  function roomRun() {
    var P0 = S.roomPend;
    /* 0.3.48: this used to print enter+skip every single frame (24k lines of noise). One line per
     * pending, then a heartbeat every 60 frames. */
    /* 0.4.24: the key is resolved INSIDE roomRunBody (P.rk is assigned there).  Gating the shell
     * on P0.rk made every room transaction die before it could ever read a key - on device that
     * showed up as "room tx begin: 0" plus "mp fill all why=room: 0" for a whole run. */
    if (!P0) {
      /* 0.4.29: used to print every frame (6840 lines in one run) -- once per 120 frames */
      if (!S.roomSkipAt || (S.frames | 0) - S.roomSkipAt >= 600) { S.roomSkipAt = S.frames | 0; log("room tx skip reason=no-pending frames=" + (S.frames | 0)); }
      S.roomTx = 0;
      return;
    }
    if (S.roomEnterKey !== P0.rk) { S.roomEnterKey = P0.rk; log("room tx enter key=" + P0.rk + " frames=" + S.frames); }
    var done = 0;
    try { done = roomRunBody(); }
    catch (eRR) { txLog("room tx EXC " + eRR); }
    finally {
      S.inRoomTx = 0; invResu("inRoomTx"); invPairCheck("room");
      var pz = S.roomPend;
      if (done) {
        txLog("room tx end key=" + (pz && pz.rk) + " src=" + (pz && pz.rkSrc ? pz.rkSrc : "") + " revived=" + (pz && pz.revived) + " roomCalls=" + S.roomCalls);
        try { S.roomGraceFrame = S.frames | 0; } catch (eGr2) { }
        S.roomPend = null; S.roomTx = 0;
        try { mpResyncAll("room-end"); } catch (eRS) { }
        if (S.members && S.members.length > 1 && S.intentRunDungeon) {
          S.slSkipNextPersist = 0;
          try { var dRmSave2 = currentRunDungeon(); if (dRmSave2) persistActiveRun(dRmSave2, S.cfgIds || squadCfg()); } catch (ePrRm2) { }
        }
      }
    }
  }
  function roomRunBody() {
    invSusp("inRoomTx"); S.inRoomTx = 1;
    var P = S.roomPend; if (!P) return 0;
    var b = S.battle, age = S.frames - P.frame;
    if ((S.frames - (P.gateAt || -999)) >= 30) {
      P.gateAt = S.frames;
      var gb = 0, gself = 1, gst = -1;
      try { gb = (S.battle === P.battle) ? 1 : 0; } catch (eG0) { }
      try { gself = (S.battle && S.battle.PlayerSelf) ? 0 : 1; } catch (eG1) { }
      try { gst = num(S.battle.BattleState); } catch (eG2) { }
      var gp = "?", gr = "?"; try { gp = num(S.battle.currentPhaseIndex); } catch (eGP) { } try { gr = num(S.battle.currentStageIndex); } catch (eGR) { }
      /* 0.4.18: state is read from the C# battle; say which object actually carried it. */
      var stSrc = "b"; try { if (S.battle && num(S.battle.BattleState) < 0) stSrc = "b?"; } catch (eSt1) { stSrc = "b-exc"; }
      txLog("room tx gate state=" + gst + " selfNull=" + gself + " battleSame=" + gb + " phase=" + gp + " roomIdx=" + gr + " stSrc=" + stSrc + " age=" + age + " pend=1");
    }
    if (age > 600) {
    var stD2 = -1; try { stD2 = num(b && b.BattleState); } catch (eStD2) { }
    var selfD2 = 0; try { selfD2 = (b && b.PlayerSelf) ? 1 : 0; } catch (eSd2) { }
    txLog("room tx drop reason=" + (stD2 <= 0 ? "notstart" : "timeout") + " st=" + stD2 + " self=" + selfD2 + " age=" + age);
    if (stD2 > 0) {
      var dg = null;
      try { dg = roomDegrade(P); } catch (eD) { txLog("room tx degrade err=" + eD); }
      if (dg) txLog("room tx drop-degrade revived=" + (dg.revived || 0) + " failed=" + (dg.failed || 0));
    } else { txLog("room tx drop skip-degrade why=notstart"); }
    S.roomPend = null; S.roomTx = 0; return;
  }
    if (!b || b !== P.battle) { txLog("room tx drop reason=battle-changed"); S.roomPend = null; return 0; }
    var st = -1; try { st = num(b.BattleState); } catch (e) { }
    if (st <= 0) return 0;
    var selfOk = false; try { selfOk = !!b.PlayerSelf; } catch (e1) { }
    if (!selfOk || age < 2) return 0;
    var kkR = roomKeyOf(b), rk = kkR && kkR.key;
    if (!rk) {
      /* 0.3.34: a pending key used to block the whole room transaction forever (no revive, no
       * attr refresh, no MP recompute).  Try the cached key, then the model instance, then force. */
      var fbk = null, fsrc = "";
      try { if (S.lastRoomKey) { fbk = S.lastRoomKey; fsrc = "cached"; } } catch (eF1) { }
      if (!fbk) {
        try {
          var md = req("Gen/ModelBreedDungeon");
          var inst2 = md && (md.Instance || (md.default && md.default.Instance));
          var pH = inst2 && num(inst2.currentPhaseIndex), sH = inst2 && num(inst2.currentStageIndex);
          if (pH > 0 && sH >= 0) { fbk = pH + "|" + sH; fsrc = "model"; }
        } catch (eF2) { }
      }
      if (!fbk && S.frames - (P.firstAt || S.frames) > 60) { fbk = S.lastRoomKey || "?"; fsrc = "forced"; }
      if (fbk) {
        rk = fbk;
        if (!P.fk) { P.fk = 1; txLog("room key fallback key=" + rk + " src=" + fsrc + " age=" + age); }
      } else {
        if (!P.warned) { P.warned = 1; txLog("room tx wait reason=no-key cand=[] age=" + age + " frames=" + S.frames); }
        return 0;
      }
    }
    P.firstAt = P.firstAt || S.frames;
    if (rk && rk !== "?" ) S.lastRoomKey = rk;
    if (!P.landed && loadLanded(P)) { P.landed = 1; txLog("room tx load landed age=" + age); }
    if (!P.landed && P.why === "hook" && P.prevRoom && rk && rk !== P.prevRoom && age >= 12) {
      P.landed = 1;
      txLog("room tx load landed why=stage-change prev=" + P.prevRoom + " rk=" + rk + " age=" + age);
    }
    if (!P.landed) {
      P.waits = (P.waits || 0) + 1;
      if ((P.waits % 30) === 1) {
      var cf = null; try { cf = getProjection(); } catch (eW) { }
      var cts = null; try { cts = beginStamp(P.battle); } catch (eW2) { }
      txLog("room tx wait reason=load-inflight key=" + rk +
        " fa0=" + (P.fa0 ? ptr(P.fa0) : "none") + " uid0=" + (P.uid0 || 0) + " ts0=" + (P.ts0 == null ? "none" : P.ts0) +
        " curFa=" + (cf ? ptr(cf) : "none") + " curUid=" + (cf ? faUid(cf) : 0) + " curTs=" + (cts == null ? "none" : cts) +
        " ageFrames=" + age + " waited=" + P.waits);
    }
      return 0;
    }
    if (P.rk !== rk) { P.rk = rk; P.rkSrc = (kkR && kkR.src) || ""; P.phase = 0; P.i = 0; P.revived = 0; txLog("room tx begin key=" + rk + " src=" + P.rkSrc + " age=" + age); }
    if (rk === S.roomKey) { txLog("room tx skip reason=already key=" + rk); S.roomPend = null; S.roomTx = 0; return 0; }
    if (P.phase === 0) {
      txLog("room tx step=phase0 begin key=" + rk);
      /* 0.4.26: do NOT mark the key here - see the camera step below. */
      resetRoomBehit();
      resetSquadCombatCarryOnRoom();
      S.projGive = {}; S.projFail = {}; S.projLastAct = -999;
      var mk = (S.reviveMarks || (S.reviveMarks = {}));
      var bit = mk[rk] || 0;
      if (P.i < S.members.length) {
        var m = S.members[P.i];
        if (m && m.dead && !(bit & (1 << P.i))) {
          var rvOk = 0;
          txStep("revive", P.i, function () { if (reviveAtOneHp(m)) { P.revived++; mk[rk] = bit | (1 << P.i); rvOk = 1; } });
          txLog("room tx step=revive detail slot=" + P.i + " ok=" + rvOk);
        }
        P.i++;
        return;
      }
      S.roomCalls++;
      log("room=" + rk + " revived=" + P.revived + " roomCalls=" + S.roomCalls);
      P.phase = 1; return;
    }
    if (P.phase === 1) {
      var cm = curMember(), alive = nextAlive();
      if (P.revived && alive && (!cm || cm.dead)) {
        txStep("switchTo", alive.idx, function () { try { switchTo(alive, "room"); } catch (e2) { log("room switch EXC " + e2); } });
      }
      P.phase = 2; return 0;
    }
    if (P.phase === 2) {
      var cm2 = curMember();
      if (cm2) {
        txStep("applySkills", cm2.idx, function () { try { applySkills(cm2, "room"); } catch (e3) { log("room skills EXC " + e3); } });
      }
      P.phase = 3; return 0;
    }
    if (P.phase === 3) {
      /* 0.4.0-a step 2.1: a room change is CONTINUOUS time, not a reset.  The engine rebuilds Attr
       * objects during the transition, so every standby member's MP lands on the base 100.  After
       * skills are re-applied and before the camera step, repair the max, then rewind each member
       * to snap + elapsed*rate.  Skip members revived in this transition (they get 1 hp, not MP). */
      var rkM = P.rk || "?", mkM = (S.reviveMarks || {});
      try { ensureMaxMpAdd2All("room:" + rkM); } catch (eM1) { log("mp room max EXC " + eM1); }
      for (var miM = 0; miM < S.members.length; miM++) {
        var mmM = S.members[miM]; if (!mmM) continue;
        if (P.revived && (num(mkM[rkM]) & (1 << miM))) { log("mp room skip slot=" + mmM.idx + " reason=revived"); continue; }
        if (!S.mpSnap[mpKeyOf(mmM)]) { log("mp room skip slot=" + mmM.idx + " reason=no-snap"); continue; }
        /* 0.4.7: no per-member room restore; the entering member is filled at the camera step. */
      }
      var cmM = curMember();
      if (cmM) { try { hudWrite(cmM, "room-m"); } catch (eM3) { } }
      txLog("room tx step=mp end key=" + rkM);
      P.phase = 4; return 0;
    }
    var cm3 = curMember();
    if (cm3) {
      txStep("camera", cm3.idx, function () {
      /* 0.4.6: after a stage change the member may be a fresh Actor whose potentials/MP/triggers
       * were rebuilt by the engine - run the same chain the roster path runs. */
      try { syncSharedResFromActive(cm3, "room-pre"); } catch (eSrp) { }
      try { spRecord(cm3); } catch (eSrR) { }
      try { applyBlue(cm3); } catch (eRbA) { log("room blue EXC " + eRbA); }
      try { applyAzure(cm3); } catch (eRbZ) { log("room azure EXC " + eRbZ); }
      try { rebindPlayerState(cm3, "room", true); } catch (eRbR) { log("room rebind EXC " + eRbR); }
      try { ensureMaxMpAdd2(cm3, "room"); } catch (eRbM) { log("room max EXC " + eRbM); }
      try { applySharedResAll("room"); refreshResHud(); } catch (eSra) { }
      try { spApply(cm3); } catch (eRbSa) { }
      /* 0.4.30 (C): no room-wide MP fill -- bystanders keep what they had. */
      try {
        var _rfk = (P && P.rk) || (S.lastRoomKey || "?");
        if (S.roomFillKey === _rfk) log("INV VIOLATION kind=INV-ROOM-FILL-DUP slot=-1 before=" + _rfk + " after=" + _rfk + " at=room");
        else S.roomFillKey = _rfk;
      } catch (eRFK) { }
      try { hudWrite(cm3, "room"); } catch (eRbU) { }
      try { buildTriggers(cm3, "room", "room"); } catch (eRbT) { }
      try { ensureBurstTrigger(cm3, "room"); } catch (eRbBt) { }
      try { bindInput(cm3, "room"); } catch (eRbBi) { }
      try { spPaint(cm3, "room"); } catch (eRbS) { }
      try { spRefreshSkillBtn(); } catch (eRbSb) { }
      try { syncActorSpecWidget(cm3, "room"); } catch (eRbSw) { }
      try { hudInvalidate(cm3 && cm3.actor, "room"); } catch (eHIr) { }
    try { hudWrite(cm3, "room2"); } catch (eRbU) { }
      S.roomKey = rk;   /* 0.4.26: the room counts as done only when the camera step ran */
      S.roomTx = 0; try { retargetCamera(cm3.actor, "room"); } catch (e4) { log("room camera EXC " + e4); } });
    }
    return 1;
  }

  /* 0.3.32: best-effort SL probe.  We do not know the exact entry point, so wrap every
   * prototype method whose name looks like a load/restore and log when it runs. */
  var SL_HOOKED = {};
  function slHook(proto, cls) {
    if (!proto) return 0;
    var names = ["Load", "LoadBattle", "Restore", "Reload", "ContinueBattle", "LoadData", "OnLoad"];
    var n = 0;
    for (var i = 0; i < names.length; i++) {
      var nm = names[i], key = cls + "." + nm;
      if (SL_HOOKED[key]) continue;
      try {
        var fn = proto[nm];
        if (typeof fn !== "function") continue;
        proto[nm] = function () {
          var out;
          try {
            var actors = 0; try { actors = S.battle && S.battle.ActorList ? S.battle.ActorList.Count : 0; } catch (eA) { actors = -1; }
            log("probe: sl reload battle=" + ptr(S.battle) + " actors=" + actors + " via=" + cls + "." + nm);
            S.members = []; S.stBase = {}; S.stBaseTry = {}; S.rosterEpoch = (S.rosterEpoch | 0) + 1; S.active = -1; S.builtBid = null; S.rosterSkipKey = null; S.mpRec = {}; S.memberPtr = {}; S.selfPtr = null; S.slCheckedDungeon = null; S.slCheckedSig = null; S.offLogged = 0; S.roomAnyBehit = false; S.roomBehitBase = {};
            S.brNetActor = undefined; S.brPvpActor = undefined; S.brPlayerId = undefined; S.brFsUid = undefined; S.brInputPid = undefined; S.brActorPvp = null;
            log("roster rebuild reason=sl-reload");
      try { for (var _rs = 0; _rs < S.members.length; _rs++) { if (S.members[_rs]) ensureBlue(S.members[_rs], "sl"); } } catch (eBl4) { log("blue chk blocked reason=sl | " + eBl4); }
      /* 0.4.30 (B): SL rebuild no longer schedules a squad-wide MP pass. */
      try { mpResyncAll("sl-reload"); } catch (eRS2) { }
          } catch (eSl) { log("probe: sl reload EXC " + eSl); }
          out = fn.apply(this, arguments);
          return out;
        };
        SL_HOOKED[key] = 1; n++;
        log("probe: sl hook " + key + " wrapped");
      } catch (eW) { log("probe: sl hook " + key + " err " + eW); }
    }
    return n;
  }
  function patchStageInitProto(proto, tag) {
    if (!proto || Object.prototype.hasOwnProperty.call(proto, "__lsSquadRoom") || typeof proto.commonStageInit !== "function") return false;
    var orig = proto.commonStageInit;
    proto.commonStageInit = function () {
      var cls = null; try { cls = this.BattleClassName; } catch (e) { }
      if (cls && cls !== "BattleBreed") { log("room hook skip cls=" + cls); return orig.apply(this, arguments); }
      if (globalThis.__squadInStageInit) return orig.apply(this, arguments);
      globalThis.__squadInStageInit = 1;
      /* 0.3.5 (t63): the freeze happens INSIDE this native call, so the hook must not do any
       * real work -- it only records intent and returns; roomRun() executes it from the tick,
       * one step per frame, after the battle is genuinely running again. */
      S.roomTx = 1; S.roomTxFrame = S.frames;
      S.spShopExitCutscene = 0;
      txLog("room tx step=origBefore");
      try {
        var r = orig.apply(this, arguments);
        txLog("room tx step=origAfter");
        try { S.battle = this.Battle || S.battle; roomSchedule(this.Battle || S.battle, "hook"); } catch (e) { log("room hook fail " + e); }
        return r;
      } finally { globalThis.__squadInStageInit = 0; }
    };
    proto.__lsSquadRoom = 1;
    ["BattleInit", "CreateBattleEx"].forEach(function (nm) {
      try {
        if (proto && typeof proto[nm] === "function" && !proto["__lsProbe_" + nm]) {
          var o2 = proto[nm];
          proto[nm] = function () {
            txLog("scene " + nm + " enter");
            try { var r2 = o2.apply(this, arguments); txLog("scene " + nm + " exit"); return r2; }
            catch (e2) { txLog("scene " + nm + " EXC " + e2); throw e2; }
          };
          proto["__lsProbe_" + nm] = 1;
          log("scene probe: " + nm + " wrapped");
        } else if (proto) log("scene probe: " + nm + " missing (" + typeof proto[nm] + ")");
      } catch (eP) { log("scene probe EXC " + nm + " " + eP); }
    });
    log("room hook: commonStageInit patched proto=" + (tag || "?"));
    try { slHook(proto, tag || "BattleBreed"); } catch (eSlh) { log("probe: sl hook proto EXC " + eSlh); }
    return true;
  }
  function installEnterExitHooks() {
    if (S.enterExitHook) return;
    try {
      if (BJ && BJ.prototype && !BJ.prototype.__lsSquadPauseSave) {
        if (typeof BJ.prototype.PauseBattle === "function") {
          var oPb = BJ.prototype.PauseBattle;
          BJ.prototype.PauseBattle = function (paused) {
            if (paused) {
              try { ensurePdAssistantScoreHook(); } catch (ePdaPb) { }
            }
            return oPb.apply(this, arguments);
          };
        }
        if (typeof BJ.prototype.OnSaveAndQuit === "function") {
          var oSq = BJ.prototype.OnSaveAndQuit;
          BJ.prototype.OnSaveAndQuit = function () {
            return oSq.apply(this, arguments);
          };
        }
        installFlaskBurstHook();
        if (typeof BJ.prototype.commonStageStart === "function" && !BJ.prototype.__lsSquadStageStart) {
          var oCs = BJ.prototype.commonStageStart;
          BJ.prototype.commonStageStart = function () {
            var res = oCs.apply(this, arguments);
            try {
              if (S.members && S.members.length > 0) {
                var cmS = curMember();
                if (cmS && cmS.actor && !cmS._stageStartSynced) {
                  cmS._stageStartSynced = 1;
                  try { if (BJ.Instance && BJ.Instance.applyTeacherSkillToPlayer && cmS.fesActor && cmS.fesActor.skills && cmS.fesActor.skills.length) BJ.Instance.applyTeacherSkillToPlayer(cmS.actor, cmS.fesActor); } catch (eTsS) { }
                  try { ensureBurstTrigger(cmS, "stage-start"); } catch (eSb) { }
                  try { bindInput(cmS, "stage-start"); } catch (eSi) { }
                  try { var uimS = BJ.Instance && BJ.Instance.UIMain; if (uimS && uimS.ShowPlayerStatus) uimS.ShowPlayerStatus(cmS.actor); } catch (eSu) { }
                  try { syncActorSpecWidget(cmS, "stage-start"); } catch (eSw) { }
                  try { spApply(cmS); } catch (eSp) { }
                }
              }
            } catch (eSt) { }
            return res;
          };
          BJ.prototype.__lsSquadStageStart = 1;
        }
        BJ.prototype.__lsSquadPauseSave = 1;
      }
    } catch (ePsH) { }
    try {
      var EM = req("GamePlay/Battle/BattleProcess/BattleProcess_EnterStage");
      var EC = EM && (EM.default || EM);
      var ep = EC && EC.prototype;
      if (ep && !ep.__lsSquadEnter) {
        ["start", "startIceyStage", "startChallenge", "StartRoom"].forEach(function (mn) {
          if (typeof ep[mn] === "function") {
            var orig = ep[mn];
            ep[mn] = function () {
              S.inEnterStage = (S.inEnterStage | 0) + 1;
              var res = orig.apply(this, arguments);
              if (res && typeof res.then === "function") {
                return res.then(function (v) { S.inEnterStage = Math.max(0, (S.inEnterStage | 0) - 1); return v; },
                  function (err) { S.inEnterStage = Math.max(0, (S.inEnterStage | 0) - 1); throw err; });
              }
              S.inEnterStage = Math.max(0, (S.inEnterStage | 0) - 1);
              return res;
            };
          }
        });
        if (typeof ep.exit === "function") {
          var oExit = ep.exit;
          ep.exit = function () {
            S.inEnterStage = 0;
            S.pendingPostEnterUiRefresh = 1;
            return oExit.apply(this, arguments);
          };
        }
        ep.__lsSquadEnter = 1;
        log("enterStage hook: EnterStage tracked");
      }
    } catch (eE) { log("enterStage hook EXC " + eE); }
    try {
      var XM = req("GamePlay/Battle/BattleProcess/BattleProcess_BreedModeExitStageToRight");
      var XC = XM && (XM.default || XM);
      var xp = XC && XC.prototype;
      if (xp && typeof xp.runToExit === "function" && !xp.__lsSquadExit) {
        xp.runToExit = async function (e, t) {
          var DBM = null, UtilM = null;
          try { DBM = req("DataBinding"); } catch (eD) { }
          try { UtilM = req("Core/Util"); } catch (eU) { }
          var DB = DBM && DBM.DB;
          var U = UtilM && (UtilM.U || (UtilM.default && UtilM.default.U));
          if (t && DB && DB.Input && DB.Input.AtomicAction) DB.Input.AtomicAction.Value = true;
          var prevA = null;
          for (;;) {
            var bj = BJ.Instance;
            var a = (bj && bj.Battle) ? bj.Battle.PlayerSelf : null;
            if (!a) {
              if (!bj || !await bj.Delay(50, "BMESTR")) {
                if (t && DB && DB.Input && DB.Input.AtomicAction) DB.Input.AtomicAction.Value = false;
                return false;
              }
              continue;
            }
            if (prevA && !samePtr(prevA, a)) {
              try {
                if (this.actorDissolveEff && prevA.EffectMgr) prevA.EffectMgr.StopEffect(e.playerSelfFX, false);
              } catch (eStp) { }
              this.actorDissolveEff = null;
            }
            prevA = a;
            var r = e.exitPos.x;
            var n = r - num(a.Position.x);
            if (t && n >= 2 && a.Input && U && U.Vector2ToFp2) {
              try { a.Input.ForceSetMoveDir(U.Vector2ToFp2(new CS.UnityEngine.Vector2(Math.sign(n), 0))); } catch (eMv) { }
              n = r - num(a.Position.x);
            }
            try { if (!this.m_nonFightRoom) CS.GamePlay.BattleUtils.SetExitSceneBounds(true); } catch (eBd) { }
            var disOn = false;
            try { disOn = !!(this.actorDissolveEff && this.actorDissolveEff.isActiveAndEnabled); } catch (eDs) { disOn = false; }
            if (n <= 5) {
              if (!disOn) { try { this.actorDissolveEff = a.EffectMgr.StartEffectSimple(e.playerSelfFX, a.Position); } catch (eFx) { } }
            } else if (disOn) {
              try { a.EffectMgr.StopEffect(e.playerSelfFX, false); } catch (eFx2) { }
            }
            if (n <= 2) {
              try { this.exit(); } catch (eEx) { }
              if (t && DB && DB.Input && DB.Input.AtomicAction) DB.Input.AtomicAction.Value = false;
              return true;
            }
            if (!bj || !await bj.Delay(50, "BMESTR")) {
              if (t && DB && DB.Input && DB.Input.AtomicAction) DB.Input.AtomicAction.Value = false;
              return false;
            }
          }
        };
        xp.__lsSquadExit = 1;
        log("exitStage hook: BreedModeExitStageToRight.runToExit patched");
      }
      S.enterExitHook = 1;
    } catch (eX) { log("exitStage hook EXC " + eX); }
  }
  function installRoomHook(battle) {
    var bj = BJ.Instance;
    try {
      var proto = bj && bj.constructor && bj.constructor.prototype;
      var clsN = (bj && bj.BattleClassName) || (bj && bj.constructor && bj.constructor.name) || "?";
      if (proto) {
        if (patchStageInitProto(proto, clsN) && clsN === "BattleBreed") S.roomHook = true;
      }
      try {
        var bbm = req("GamePlay/Battle/BattleBreed");
        var BBC = bbm && (bbm.default || bbm.BattleBreed || bbm);
        if (BBC && BBC.prototype && patchStageInitProto(BBC.prototype, "BattleBreed")) S.roomHook = true;
      } catch (eBb) { }
      installEnterExitHooks();
      installSpecWidgetHook();
      installBreedBlessHook();
      try { installBreedVictoryHooks(); } catch (eBv2) { }
    } catch (e) { log("room hook fail " + e); }
  }
  /* --------------------------------------------------------------- S5 HUD */
  /* HUD retry (captain 鈶?: UIMain is null for the first seconds after a battle starts, so the
   * one-shot build at roster-ready always failed.  Retry every tick up to 600 tries, give up
   * loudly, and never let a HUD problem break the main tick. */
  /* 4-cell squad HUD lives in cross-tag squadui.js;
     it reads globalThis.__squadApi.snapshot() only.  squad.js no longer touches UI. */
  function hudEnsure() { return; }
  function hudUpdate() { return; }

  function parseKeySpec(spec) {
    var out = { alt: false, ctrl: false, shift: false, keyName: "", raw: String(spec || "") };
    if (!spec) return out;
    var parts = String(spec).split("+");
    for (var i = 0; i < parts.length; i++) {
      var tk = parts[i].trim();
      if (!tk) continue;
      var low = tk.toLowerCase();
      if (low === "alt") { out.alt = true; continue; }
      if (low === "ctrl" || low === "control") { out.ctrl = true; continue; }
      if (low === "shift") { out.shift = true; continue; }
      if (/^[0-9]$/.test(tk)) tk = "Alpha" + tk;
      out.keyName = tk;
    }
    return out;
  }

  function readSwitchScheme() {
    try {
      var o0 = loadOptsCache();
      if (o0 && o0.customKeysExplicit) return "custom";
    } catch (e0a) { }
    try {
      var B4 = G.BB4;
      if (B4 && typeof B4.opt === "function") {
        var v = B4.opt("squadKeys");
        if (v) return String(v);
      }
    } catch (e0) { }
    try {
      var o = loadOptsCache();
      if (o && o.squadKeys) return String(o.squadKeys);
    } catch (e1) { }
    return "alt1234";
  }

  function readSwitchBindings() {
    try {
      var o = loadOptsCache();
      if (o && o.customKeysExplicit && Array.isArray(o.customKeys) && o.customKeys.length >= 4) {
        return normalizeCustomKeys(o.customKeys, o.squadKeys);
      }
      var scheme = readSwitchScheme();
      if (LEGACY_SCHEME_KEYS[scheme]) return normalizeCustomKeys(null, scheme);
      if (o && Array.isArray(o.customKeys) && o.customKeys.length >= 4) return normalizeCustomKeys(o.customKeys, o.squadKeys);
    } catch (eB) { }
    return DEFAULT_CUSTOM_KEYS.slice();
  }

  function isPrefixHeld(prefix, I, K) {
    if (!prefix || prefix === "none" || prefix === "disabled") return false;
    if (prefix === "Alt") return !!(K.LeftAlt !== undefined && I.GetKey(K.LeftAlt)) || !!(K.RightAlt !== undefined && I.GetKey(K.RightAlt));
    if (prefix === "Ctrl") return !!(K.LeftControl !== undefined && I.GetKey(K.LeftControl)) || !!(K.RightControl !== undefined && I.GetKey(K.RightControl));
    if (prefix === "Shift") return !!(K.LeftShift !== undefined && I.GetKey(K.LeftShift)) || !!(K.RightShift !== undefined && I.GetKey(K.RightShift));
    var kcP = K[prefix];
    return !!(kcP !== undefined && I.GetKey(kcP));
  }
  function readPrefixPair() {
    var o = loadOptsCache();
    return resolvePrefixPair(o.tagPrefixKey, o.assistPrefixKey);
  }

  function hotkeys() {
    try {
      var I = CS.UnityEngine.Input, K = CS.UnityEngine.KeyCode;
      var bindings = readSwitchBindings();
      var prefixes = readPrefixPair();
      var tagPref = prefixes.tag;
      var assistPref = prefixes.assist;
      var assistHeld = isPrefixHeld(assistPref, I, K);
      var tagHeld = isPrefixHeld(tagPref, I, K);
      var lim = Math.min(bindings.length, S.members.length);
      var targetIdx = -1;
      for (var i = 0; i < lim; i++) {
        var baseKey = stripKeyModifiers(bindings[i]);
        if (!baseKey) continue;
        var kc = K[baseKey];
        if (kc !== undefined && I.GetKeyDown(kc)) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx >= 0) {
        var mode = "";
        if (assistPref !== "none" && assistPref !== "disabled" && assistHeld) {
          mode = "assist";
        } else if (tagPref !== "none" && tagPref !== "disabled" && tagHeld) {
          mode = "tag";
        } else if (tagPref === "none") {
          mode = "tag";
        } else if (assistPref === "none") {
          mode = "assist";
        }
        var m = S.members[targetIdx];
        if (mode && m && m !== curMember()) {
          if (mode === "assist") summonAssist(m, "assist" + (targetIdx + 1));
          else switchTo(m, "key" + (targetIdx + 1));
        }
      }
      if (I.GetKeyDown(K.F9)) {
        var cm = curMember();
        log("dump cur=" + (cm ? cm.id : "none") + " members=" + S.members.map(function (x) { return x ? (x.id + (x.dead ? "!" : "")) : "-"; }).join(",") + " frame=" + S.frames + " hud=" + S.hudFrames + " died=" + S.dieHook + " room=" + S.roomHook + " keys=" + bindings.join(",") + " prefix=" + tagPref + "/" + assistPref + " mult=" + effectiveJointMult());
        consistency("dump");
      }
    } catch (e) {
      if (!S.hotkeysExcLogged) { S.hotkeysExcLogged = 1; log("hotkeys EXC " + e); }
    }
  }

  /* ---- debug-only: exists only when local_only\squad_debug.txt is present (S3/S5 testing) ---- */
  var __dbgPath = LOGP.replace(/local_only\/squad\.log$/, "local_only/squad_debug.txt");
  function dbgOn() {
    try { return CS.System.IO.File.Exists(__dbgPath) ? 1 : 0; } catch (e) { return 0; }
  }
  function dbgRoom() {
    if (!dbgOn()) return;
    if (!CS.UnityEngine.Input.GetKeyDown(CS.UnityEngine.KeyCode.F6)) return;
    var bt = S.battle;
    if (!bt) { log("debug room target=none"); return; }
    log("debug room force key=was:" + (S.roomKey || "-"));
    S.roomKey = null;                 /* pretend we just entered a new room */
    room(bt);
  }
  function dbgKill(kind) {
    /* Debug-only keys (need local_only\squad_debug.txt).
     *   F7 = kill the CONTROLLED player through the engine (Attr.SetHP(0)) -> exercises the real engine path
     *   F8 = synthetic death of a BENCHED member: a parked actor is SetLogicActive(false), so the engine
     *        never notices its HP hit 0 and JsPlayerDie is not reachable from JS (see DEFECTS: F8 synthetic).
     *        We therefore drive our own handler, which is exactly what S3-03 asserts (no switch). */
    if (!dbgOn()) return;
    var key = kind === "self" ? CS.UnityEngine.KeyCode.F7 : CS.UnityEngine.KeyCode.F8;
    if (!CS.UnityEngine.Input.GetKeyDown(key)) return;
    if (kind === "self") {
      var self = S.battle ? S.battle.PlayerSelf : null;
      if (!self) { log("debug kill kind=self target=none"); return; }
      try {
        var b0 = -1; try { b0 = fp(self.Attr.HP); } catch (e0) { }
        self.Attr.SetDeadHP(fpFn("FloatToFp")(0));
        self.Attr.SetHP(fpFn("FloatToFp")(0));
        log("debug kill kind=self id=" + idOf(self) + " hpBefore=" + b0 + " via=F7 engine=1");
      } catch (e1) { log("debug kill EXC kind=self " + e1); }
      return;
    }
    /* F8: pick a benched member -- not S.active, not the real PlayerSelf, still alive */
    var mm2 = null, ps2 = S.battle ? S.battle.PlayerSelf : null;
    for (var i2 = 0; i2 < S.members.length; i2++) {
      var c2 = S.members[i2];
      if (c2 && c2.actor && i2 !== S.active && !c2.dead && !samePtr(c2.actor, ps2)) { mm2 = c2; break; }
    }
    if (!mm2) { log("debug kill kind=standby target=none"); return; }
    try {
      var b1 = -1; try { b1 = fp(mm2.actor.Attr.HP); } catch (e2) { }
      log("debug kill kind=standby id=" + mm2.id + " hpBefore=" + b1 + " via=F8");
      mm2.hp = 0;
      onDie(S.battle, mm2.actor, null, null, S.jsbRef);
      log("debug kill kind=standby id=" + mm2.id + " callDie=0 synthetic=1");
    } catch (e3) { log("debug kill EXC kind=standby " + e3); }
  }

  function runTick(src, dt) {
    var __t0 = Date.now ? Date.now() : 0;
    try { return runTickInner(src, dt); }
    finally {
      try {
        var __ms = (Date.now ? Date.now() : 0) - __t0;
        S.perfN = (S.perfN || 0) + 1; S.perfSum = (S.perfSum || 0) + __ms;
        S.perfMax = Math.max(S.perfMax || 0, __ms);
        if (((S.frames || 0) % 300) === 0 && S.perfN > 0) {
          log("perf: frames=" + S.frames + " ms=" + (S.perfSum / S.perfN).toFixed(3) + " max=" + S.perfMax + " n=" + S.perfN + " active=" + (S.active == null ? "null" : S.active));
          S.perfSum = 0; S.perfN = 0; S.perfMax = 0;
        }
      } catch (ePerf) { }
    }
  }
  /* 0.3.30: a save/load swaps the Battle instance; every cached ref (S.battle, members, mpRec)
   * then points at the old scene -> switchTo finds nobody and mpApply never runs again. */
  /* 0.3.32: SL keeps the same Battle object but swaps the actor instances, so battleGuard()
   * never fires.  Watch the refs we cached instead: a null/void actor, or a Pointer that no
   * longer matches what we recorded, means every cached binding is stale -> rebuild the roster. */
  function spPaintRetryTick() {
    var R = S.spPaintRetry; if (!R) return 0;
    if ((S.frames | 0) % 30 !== 0) return 0;
    if ((R.tries | 0) > 5) { log("sp paint retry giveup idx=" + R.idx + " tries=" + R.tries); S.spPaintRetry = null; return 0; }
    var mm = null; for (var i = 0; i < S.members.length; i++) { if (S.members[i] && S.members[i].idx === R.idx) { mm = S.members[i]; break; } }
    if (!mm || !mm.actor) { S.spPaintRetry = null; return 0; }
    R.tries = (R.tries | 0) + 1;
    log("sp paint retry idx=" + R.idx + " tries=" + R.tries);
    try { spPaint(mm, "retry"); } catch (eR2) { log("sp paint retry EXC " + eR2); }
    return 1;
  }
  function rematFor(battle) {
    var p = S.rosterRemat;
    return p && samePtr(p.battle, battle) ? p : null;
  }
  function rematMember(battle, idx, id) {
    var p = rematFor(battle);
    if (!p || !p.rows) return null;
    var row = p.rows[idx];
    if (row && row.id === id) return row;
    for (var i = 0; i < p.rows.length; i++) {
      if (p.rows[i] && p.rows[i].id === id) return p.rows[i];
    }
    return null;
  }
  function captureRemat(battle, members) {
    var rows = [], at = nowMs();
    for (var i = 0; i < members.length; i++) {
      var m = members[i]; if (!m) continue;
      var st = m.st && m.st.seeded ? m.st : null, rec = m.record || {};
      var snap = S.mpSnap && S.mpSnap[mpKeyOf(m)], parked = S.mpRec && S.mpRec[m.idx];
      var hp = st && isFinite(st.hp) ? st.hp : rec.hp, mp = st && isFinite(st.mp) ? st.mp : rec.mp;
      var bench = m.idx !== S.active, hasLeave = bench && snap && isFinite(snap.mp) && snap.at > 0;
      var spParked = S.spRec && S.spRec[m.idx];
      var liveSp = NaN, liveMp11 = NaN, liveMp1 = NaN, liveMp9 = NaN, liveMp10 = NaN;
      try { liveSp = m.actor ? fp(m.actor.Attr.GetMP(3)) : NaN; } catch (eLs) { }
      try { liveMp11 = m.actor ? fp(m.actor.Attr.GetMP(11)) : NaN; } catch (eL11) { }
      try { liveMp1 = m.actor ? fp(m.actor.Attr.GetMP(1)) : NaN; } catch (eL1) { }
      try { liveMp9 = m.actor ? fp(m.actor.Attr.GetMP(9)) : NaN; } catch (eL9) { }
      try { liveMp10 = m.actor ? fp(m.actor.Attr.GetMP(10)) : NaN; } catch (eL10) { }
      rows[m.idx] = { id: m.id, fa: m.fesActor, dead: !!m.dead, deadAtRoom: m.deadAtRoom,
        hp: hp, mp: hasLeave ? snap.mp : mp, at: hasLeave ? snap.at : at,
        recover: !!hasLeave && !m.dead, hadPark: !!parked && bench && !m.dead,
        sp: bench && spParked ? spParked.sp : (st && isFinite(st.sp) ? st.sp : liveSp),
        mp11: bench && spParked && isFinite(spParked.mp11) ? spParked.mp11 : liveMp11,
        mp1: bench && spParked && isFinite(spParked.mp1) ? spParked.mp1 : liveMp1,
        mp9: bench && spParked && isFinite(spParked.mp9) ? spParked.mp9 : liveMp9,
        mp10: bench && spParked && isFinite(spParked.mp10) ? spParked.mp10 : liveMp10 };
    }
    S.rosterRemat = { battle: battle, rows: rows, sharedRes: S.sharedRes ? Object.assign({}, S.sharedRes) : null };
  }
  function restoreRematResources(m, prior) {
    if (!m || !m.actor || !prior || prior.id !== m.id) return 0;
    var a = m.actor, hp0 = fp(a.Attr.HP), mp0 = fp(a.Attr.GetMP(MP_SLOT));
    var maxHp = fp(a.Attr.MaxHp), cap = fp(a.Attr.GetMPMax(MP_SLOT)), spCap = fp(a.Attr.GetMPMax(3));
    var mp11Cap = -1; try { mp11Cap = fp(a.Attr.GetMPMax(11)); } catch (eM11) { mp11Cap = -1; }
    var mp1Cap = -1; try { mp1Cap = fp(a.Attr.GetMPMax(1)); } catch (eM1) { mp1Cap = -1; }
    var mp9Cap = -1; try { mp9Cap = fp(a.Attr.GetMPMax(9)); } catch (eM9) { mp9Cap = -1; }
    var mp10Cap = -1; try { mp10Cap = fp(a.Attr.GetMPMax(10)); } catch (eM10) { mp10Cap = -1; }
    var at = nowMs();
    m.seatFullDone = m.normOnce = m.hpInitialized = 1;
    var curRk = S.roomKey || "";
    if (!curRk && S.battle) {
      try { var _kkCur = roomKeyOf(S.battle); if (_kkCur && _kkCur.key) curRk = _kkCur.key; } catch (eCurRk) { }
    }
    var mkR = (S.reviveMarks || (S.reviveMarks = {}));
    var revBit = curRk ? (mkR[curRk] || 0) : 0;
    var alreadyRevivedHere = !!(curRk && (revBit & (1 << m.idx)));
    var rematRevive = !!(prior.dead && curRk && prior.deadAtRoom !== curRk && !alreadyRevivedHere);
    var keepRevived = !!(alreadyRevivedHere && prior.dead && prior.deadAtRoom !== curRk);
    if (rematRevive || keepRevived) {
      var _fromRk = prior.deadAtRoom || "-";
      m.dead = false; m.alive = true; m.deadAtRoom = undefined;
      prior.dead = false; prior.deadAtRoom = undefined; prior.hp = 1;
      if (rematRevive) {
        mkR[curRk] = revBit | (1 << m.idx);
        try { a.Attr.SetDeadHP(fpFn("FloatToFp")(0)); } catch (eDhR) { }
        log("roster remat revive slot=" + m.idx + " id=" + m.id + " fromRoom=" + _fromRk + " toRoom=" + curRk + " hp=1");
      }
    } else {
      m.dead = prior.dead; m.alive = !prior.dead; m.deadAtRoom = prior.deadAtRoom;
    }
    var hp = (rematRevive || keepRevived) ? 1 : (prior.dead ? 0 : Math.min(prior.hp, maxHp));
    var mp = Math.min(cap, prior.mp + (prior.recover ? Math.max(0, at - prior.at) * MP_FALLBACK_RATE / 1000 : 0));
    if (isFinite(hp) && hp >= 0 && hp !== hp0) a.Attr.SetHP(f2(hp));
    if (isFinite(mp) && mp >= 0 && mp !== mp0) a.Attr.SetMP(f2(mp), MP_SLOT);
    if (isFinite(prior.sp) && prior.sp >= 0 && spCap > 0) a.Attr.SetMP(f2(Math.min(prior.sp, spCap)), 3);
    if (isFinite(prior.mp11) && prior.mp11 >= 0 && mp11Cap > 0) {
      try { a.Attr.SetMP(f2(Math.min(prior.mp11, mp11Cap)), 11); } catch (eS11) { }
    }
    if (isFinite(prior.mp1) && prior.mp1 >= 0 && mp1Cap > 0) {
      try { a.Attr.SetMP(f2(Math.min(prior.mp1, mp1Cap)), 1); } catch (eS1) { }
    }
    if (isFinite(prior.mp9) && prior.mp9 >= 0 && mp9Cap > 0) {
      try { a.Attr.SetMP(f2(Math.min(prior.mp9, mp9Cap)), 9); } catch (eS9) { }
    } else if (mp9Cap > 0) {
      try { a.Attr.SetMP(f2(mp9Cap), 9); } catch (eS9f) { }
    }
    if (isFinite(prior.mp10) && prior.mp10 >= 0 && mp10Cap > 0) {
      try { a.Attr.SetMP(f2(Math.min(prior.mp10, mp10Cap)), 10); } catch (eS10) { }
    } else if (mp10Cap > 0) {
      try { a.Attr.SetMP(f2(mp10Cap), 10); } catch (eS10f) { }
    }
    var live = stRead(m);
    var liveMp11 = -1; try { liveMp11 = fp(a.Attr.GetMP(11)); } catch (eG11) { liveMp11 = -1; }
    var liveMp1 = -1; try { liveMp1 = fp(a.Attr.GetMP(1)); } catch (eG1) { liveMp1 = -1; }
    var liveMp9 = -1; try { liveMp9 = fp(a.Attr.GetMP(9)); } catch (eG9) { liveMp9 = -1; }
    var liveMp10 = -1; try { liveMp10 = fp(a.Attr.GetMP(10)); } catch (eG10) { liveMp10 = -1; }
    m.hp = m.lastHp = live.hp;
    m.record = { hp: live.hp, mp: live.mp, maxHp: live.maxHp };
    m.st = { hp: live.hp, maxHp: live.maxHp, mp: live.mp, mpCap: live.mpCap, sp: live.sp, seeded: 1, seq: S.refreshSeq | 0, at: at };
    S.spRec = S.spRec || {};
    S.spRec[m.idx] = { sp: live.sp, max: spCap, mp11: liveMp11, max11: mp11Cap, mp1: liveMp1, max1: mp1Cap, mp9: liveMp9, max9: mp9Cap, mp10: liveMp10, max10: mp10Cap, atMs: at };
    S.mpSnap = S.mpSnap || {};
    S.mpSnap[mpKeyOf(m)] = { mp: live.mp, max: live.mpCap, at: at };
    if (prior.hadPark) { S.mpRec = S.mpRec || {}; S.mpRec[m.idx] = { mp: live.mp, max: live.mpCap, atMs: at }; }
    else if (S.mpRec) delete S.mpRec[m.idx];
    log("roster remat kept slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hp0) + "->" + Math.round(live.hp) +
      " mp=" + Math.round(mp0) + "->" + Math.round(live.mp) + " dead=" + (m.dead ? 1 : 0));
    return 1;
  }
  function captureSameRunKeep(battleRef, members, reason) {
    try {
      var curDunBg = currentRunDungeon();
      var isBreedRunBg = !(isTryoutSquad() || isChallengeSquad() || isBossRushSquad());
      if (!(isBreedRunBg && curDunBg && S.intentRunDungeon && curDunBg === S.intentRunDungeon && members && isValidSquadLen(members.length))) {
        return null;
      }
      captureRemat(battleRef, members);
      var kIds = [], kRows = [];
      for (var ki = 0; ki < members.length; ki++) {
        var km = members[ki];
        if (!km) continue;
        kIds.push(km.id);
        var rBase = (S.rosterRemat && S.rosterRemat.rows && S.rosterRemat.rows[km.idx]) ? Object.assign({}, S.rosterRemat.rows[km.idx]) : { id: km.id, dead: !!km.dead };
        rBase.mp9 = undefined;
        rBase.mp10 = undefined;
        var rawFa = km.fesActor || (S.active === km.idx ? getProjection() : null);
        rBase.fa = rawFa ? (cloneFesJsonSafe(rawFa) || rawFa) : null;
        kRows[km.idx] = rBase;
      }
      if (isValidSquadLen(kIds.length)) {
        var resKeep = { dun: curDunBg, ids: kIds, rows: kRows, sharedRes: S.sharedRes ? Object.assign({}, S.sharedRes) : null };
        try { persistActiveRun(curDunBg, kIds); } catch (ePrBg) { }
        log("same-run keep captured reason=" + (reason || "-") + " ids=" + kIds.join(","));
        return resKeep;
      }
      return null;
    } catch (eKsBg) { log("same-run keep capture EXC " + eKsBg); return null; }
  }
  function staleCheck() {
    try {
      var b = S.battle; if (!b) return 0;
      var self = null; try { self = b.PlayerSelf; } catch (eS) { }
      var sp = null; try { sp = self ? self.Pointer : null; } catch (eS2) { }
      if (sp != null) {
        S.selfPtr = S.selfPtr || null;
        if (S.selfPtr && S.selfPtr !== sp) {
          log("playerSelf changed old=" + S.selfPtr + " new=" + sp + " rebind=1");
          try { var nm = byActor(self); if (nm) markActive(nm, "self-changed"); } catch (eRb) { log("playerSelf rebind EXC " + eRb); }
        }
        S.selfPtr = sp;
      }
      if (S.__lsSettlementSnap && S.__lsSettlementSnap.locked) return 0;
      if (S.persistBlockedDungeon && S.persistBlockedDungeon === (currentRunDungeon() || S.intentRunDungeon)) return 0;
      var members = S.members || [];
      if (!members.length) return 0;
      var bad = -1, badWhy = "";
      for (var i = 0; i < members.length; i++) {
        var m = members[i]; if (!m) continue;
        var a = m.actor;
        if (!a || !a.gameObject || !a.Attr) { bad = i; badWhy = "void-actor"; break; }
        var p = null; try { p = a.Pointer; } catch (eP) { p = null; }
        var rec = S.memberPtr ? S.memberPtr[m.idx] : null;
        if (rec != null && p != null && rec !== p) { bad = i; badWhy = "ptr-mismatch"; break; }
      }
      if (bad < 0) return 0;
      log("actor stale slot=" + bad + " id=" + (members[bad] ? members[bad].id : "?") + " why=" + badWhy
          + " self=" + (S.active) + " members=" + members.length);
      var keepStale = captureSameRunKeep(b, members, "actor-stale:" + badWhy);
      if (keepStale) S.sameRunKeep = keepStale;
      else captureRemat(b, members);
      comboFinish("stale");
      S.members = []; S.stBase = {}; S.stBaseTry = {}; S.rosterEpoch = (S.rosterEpoch | 0) + 1; S.active = -1; S.builtBid = null; S.rosterSkipKey = null; S.roomKey = null;
      S.mpRec = {}; S.mpSnap = {}; S.memberPtr = {}; S.selfPtr = null; S.pendingHeavy = null; S.pendingCamDiag = null; S.skillSig = null;
      try { FA_BY_SLOT = {}; FA_BY_ACTOR = {}; } catch (eFm) { }
      log("roster rebuild reason=actor-stale");
      return 1;
    } catch (e) { log("stale check EXC " + e); return 0; }
  }
  function battleGuard() {
    var b = null;
    try { var bj = BJ.Instance; b = bj ? bj.Battle : null; } catch (eB) { return 0; }
    if (!b) return 0;
    if (S.battle && samePtr(S.battle, b)) return 0;
    var old = S.battle;
    log("battle changed old=" + (old ? ptr(old) : "none") + " new=" + ptr(b)
        + " cls=" + (b && b.constructor ? b.constructor.name : "?"));
    log("probe: sl reload battle=" + ptr(b) + " cls=" + (b && b.constructor ? b.constructor.name : "?"));
    comboFinish("battle");
    /* Preserve live squad order, FesActors (with all in-run potentials), and resources when
     * CreateBattle() rebuilds the Battle object inside the SAME Mind Training dungeon run
     * (e.g. crossing biomes / Reset Space while a non-1P member is active). */
    S.sameRunKeep = captureSameRunKeep(old || b, S.members, "battle-changed");
    S.battle = b;
    S.rosterRemat = null; S.mpSnap = {}; S.slCheckedDungeon = null; S.slCheckedSig = null; S.offLogged = 0; S.baseSprEntries = null; S.sharedRes = null;
    S.members = []; S.stBase = {}; S.stBaseTry = {}; S.rosterEpoch = (S.rosterEpoch | 0) + 1; S.active = -1; S.mpRec = {}; S.pendingHeavy = null; S.pendingCamDiag = null;
    S.roomPend = null; S.roomTx = 0; S.pendingSwitch = -1; S.pendingDeact = -1; S.victoryLineup = 0; S.spShopExitCutscene = 0;
    S.builtBid = null; S.rosterSkipKey = null; S.roomKey = null; S.blueDone = {}; S.blueFillKey = null; S.skillSig = null;
    S.potRunBid = null; S.runTicket = (S.runTicket | 0) + 1;
    G.__lsPotOwnById = {}; G.__lsPotOwn = {};
    try { FA_BY_SLOT = {}; FA_BY_ACTOR = {}; } catch (eFm) { }
    try { installRoomHook(b); } catch (eH) { log("battle changed hook EXC " + eH); }
    try { slHook(b && b.constructor ? b.constructor.prototype : null, "BattleBreedRun"); } catch (eSl2) { }
    log("battle guard roster rebuild reason=battle-changed");
    try { mpResyncAll("battle-change"); } catch (eRS3) { }
    return 1;
  }
  /* 0.4.34: one "hp diag" line per member per second, so a device log carries the whole HP trail. */
  function hpDiagTick() {
    try {
      if (!S.battle) return 0;
      var now = nowMs(); S.hpDiagAt = S.hpDiagAt || {};
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i]; if (!m || !m.actor) continue;
        var last = S.hpDiagAt[m.idx] | 0;
        if (last && (now - last) < 5000) continue;
        S.hpDiagAt[m.idx] = now;
        var hp = 0, mx = 0; try { hp = fp(m.actor.Attr.HP); mx = fp(m.actor.Attr.MaxHp); } catch (eD0) { }
        var stv = null; try { stv = stOf(m).hp; } catch (eD1) { }
        var stTxt = (isFinite(stv) && stv !== null) ? Math.round(stv) : "none";
        var baseTxt = "none"; try { var bD = stBaseOf(m.idx); baseTxt = (bD && bD.maxHp > 0) ? Math.round(bD.maxHp) : "none"; } catch (eBD) { }
        log("hp diag slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hp) + " max=" + Math.round(mx) + " base=" + baseTxt + " st=" + stTxt + " t=" + Math.round(now / 1000));
      }
      return 1;
    } catch (eDg) { return 0; }
  }

  /* ============================================================
   * 0.5.0 (user direction + re-lifecycle review): every member owns a state store and WE are
   * the authority.  The store is only ever seeded once the member's Attr is real, it only
   * believes DECREASES, and a refreshSeq guard keeps any forgotten refresh from poisoning it.
   * ============================================================ */
  function refreshBump(tag) { S.refreshSeq = (S.refreshSeq | 0) + 1; S.refreshTag = tag || ""; return S.refreshSeq; }

  /* 0.5.6 (captain): the ceiling is BOOKKEEPING, never sampled.  A base is only accepted when the
   * engine reports a max strictly above the current HP -- otherwise the refresh is still mid-flight. */
  function stBaseOf(idx) { return (S.stBase && S.stBase[idx]) || null; }
  /* 0.5.8: the ceiling is taken from a 10-frame window maximum, not from one instant.
   * - accepts maxHp == hp (a full-health member), rejects maxHp < hp
   * - the winning value must appear at least twice in the window (a single dirty read cannot win)
   * - mpCap still has to reach 1000, otherwise it stays at 1000
   * - one "st base retry" line per window, one "st base slot"/"st base giveup" when it closes */
  function stBaseFeed(m) {
    try {
      var a = m && m.actor; if (!a || !a.Attr) return 0;
      S.stBase = S.stBase || {}; S.stBaseWin = S.stBaseWin || {};
      var w = S.stBaseWin[m.idx]; if (!w) return 0;
      var hp = NaN, mx = NaN, mc = NaN;
      try { hp = fp(a.Attr.HP); } catch (e1) { }
      try { mx = fp(a.Attr.MaxHp); } catch (e2) { }
      try { mc = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e3) { }
      w.n = (w.n | 0) + 1;
      if (isFinite(mc) && mc >= 1000) w.mpCap = mc;
      if (isFinite(mx) && isFinite(hp) && mx >= hp - 1) {
        var k = Math.round(mx);
        w.cnt[k] = (w.cnt[k] | 0) + 1;
        if (w.cnt[k] > (w.bestCnt | 0) || (w.cnt[k] === (w.bestCnt | 0) && k > (w.best | 0))) { w.best = k; w.bestCnt = w.cnt[k]; }
      }
      if (w.n < 10) return 0;
      var ep = S.rosterEpoch | 0;
      var last0 = S.stBase[m.idx];
      var keep = (last0 && last0.maxHp > 0) ? Math.round(last0.maxHp) : 0;
      delete S.stBaseWin[m.idx];
      if (w.best > 0 && (w.bestCnt | 0) >= 2) {
        S.stBase[m.idx] = { maxHp: w.best, mpCap: w.mpCap, at: nowMs(), src: "window", epoch: ep };
        S.stBaseTry[m.idx] = 0;
        log("st base slot=" + m.idx + " id=" + m.id + " maxHp=" + Math.round(w.best) + " mpCap=" + Math.round(w.mpCap) + " src=window epoch=" + ep);
        return 1;
      }
      var fb = last0 || { maxHp: 0, mpCap: 1000 };
      fb.gaveUp = 1; fb.epoch = ep; if (!(fb.maxHp > 0)) fb.maxHp = 0;
      S.stBase[m.idx] = fb;
      log("st base giveup slot=" + m.idx + " id=" + m.id + " hp=" + (isFinite(hp) ? Math.round(hp) : "?") + " max=" + (isFinite(mx) ? Math.round(mx) : "?") + " keep=" + keep);
      return 0;
    } catch (eBF) { return 0; }
  }

  function stBaseSet(m, a, src) {
    try {
      if (!m || !a || !a.Attr) return 0;
      S.stBase = S.stBase || {}; S.stBaseTry = S.stBaseTry || {}; S.stBaseWin = S.stBaseWin || {};
      var ep = S.rosterEpoch | 0;
      var b0 = S.stBase[m.idx];
      if (b0 && b0.epoch === ep && !b0.gaveUp) return 0;
      var w0 = S.stBaseWin[m.idx];
      if (w0 && w0.epoch === ep) return 0;         /* window already running: stay quiet */
      var hp = NaN, mx = NaN, mc = NaN;
      try { hp = fp(a.Attr.HP); } catch (eHp) { }
      try { mx = fp(a.Attr.MaxHp); } catch (eMx) { }
      try { mc = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (eMc) { }
      if (!(mc >= 1000)) {
        log("st base mpCap-low live=" + (isFinite(mc) ? Math.round(mc) : "?") + " keep=1000 slot=" + m.idx);
        mc = 1000;
      }
      S.stBaseWin[m.idx] = { n: 0, epoch: ep, cnt: {}, best: 0, bestCnt: 0, mpCap: mc, src: src || "roster" };
      log("st base retry slot=" + m.idx + " id=" + m.id + " hp=" + (isFinite(hp) ? Math.round(hp) : "?") + " max=" + (isFinite(mx) ? Math.round(mx) : "?") + " src=" + (src || "roster") + " window=10");
      return stBaseFeed(m);
    } catch (eBS) { return 0; }
  }
  function stBaseSync(m, maxHp, mpCap, src) {
    try {
      if (!m || !(maxHp > 0)) return 0;
      S.stBase = S.stBase || {}; S.stBaseTry = S.stBaseTry || {}; S.stBaseWin = S.stBaseWin || {};
      var ep = S.rosterEpoch | 0;
      var prev = S.stBase[m.idx];
      var nextMax = Math.round(maxHp);
      var nextMpCap = (mpCap >= 1000) ? mpCap : ((prev && prev.mpCap >= 1000) ? prev.mpCap : 1000);
      delete S.stBaseWin[m.idx];
      S.stBaseTry[m.idx] = 0;
      S.stBase[m.idx] = { maxHp: nextMax, mpCap: nextMpCap, at: nowMs(), src: src || "sync", epoch: ep };
      log("st base sync slot=" + m.idx + " id=" + m.id + " maxHp=" + (prev ? Math.round(prev.maxHp || 0) : "-") + "->" + nextMax + " src=" + (src || "sync"));
      return 1;
    } catch (eSy) { return 0; }
  }

  function stBasePending() {
    try {
      if (!S.battle) return 0;
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i]; if (!m || !m.actor) continue;
        var bP = stBaseOf(m.idx);
        if (bP && !bP.gaveUp) continue;   /* a giveup entry keeps retrying until it succeeds */
        var wP = S.stBaseWin && S.stBaseWin[m.idx];
        if (wP) { stBaseFeed(m); continue; }
        stBaseSet(m, m.actor, "tick");
      }
      return 1;
    } catch (eB1) { return 0; }
  }

  function stOf(m) {
    if (!m) return null;
    if (!m.st) {
      var b0 = stBaseOf(m.idx);
      m.st = { hp: 0, maxHp: b0 ? b0.maxHp : 0, mp: 0, mpCap: (b0 && b0.mpCap) ? b0.mpCap : 1000, sp: 0, seeded: 0, seq: -1, at: 0 };
    }
    return m.st;
  }

  function stRead(m) {
    var a = m && m.actor; if (!a) return null;
    var o = { hp: NaN, maxHp: NaN, mp: NaN, mpCap: NaN, sp: NaN };
    try { o.hp = fp(a.Attr.HP); } catch (e1) { }
    try { o.maxHp = fp(a.Attr.MaxHp); } catch (e2) { }
    try { o.mp = fp(a.Attr.GetMP(MP_SLOT)); } catch (e3) { }
    try { o.mpCap = fp(a.Attr.GetMPMax(MP_SLOT)); } catch (e4) { }
    try { o.sp = fp(a.Attr.GetMP(3)); } catch (e5) { }
    return o;
  }

  /* v2.2: 30-frame grace after a revive/room transition, and the window name used by hp jump. */
  function hpGrace() {
    var g = Math.max(S.reviveGraceFrame || -99999, S.roomGraceFrame || -99999);
    return (((S.frames | 0) - g) < 30) ? 1 : 0;
  }
  function hpWin(tag, isAct) {
    if ((S.refreshGuard | 0) > 0) return "guard";
    if (S.inSeat) return "seat";
    if (S.inRevive) return "revive";
    if (S.inRoomTx) return "room";
    if (hpGrace()) return (S.reviveGraceFrame > (S.roomGraceFrame || -99999)) ? "revive" : "room";
    return "none";   /* v2.3: "active" retired -- a benched clamp is the only writer */
  }
  function stSample(m, tag) {
    try {
      var a = m && m.actor; if (!a) return 0;
      var o = stRead(m); if (!o) return 0;
      /* never seed from a placeholder: no Attr yet, or a max that is still 0 */
      if (!isFinite(o.hp) || !(o.maxHp > 0)) return 0;
      var st = stOf(m);
      /* re-lifecycle (4): one frame after ANY refresh/SetHPToMax we simply do not believe the
       * engine.  Even if a write point is missed, the seq mismatch blocks it. */
      if (st.seq !== (S.refreshSeq | 0)) {
        log("st sample skip reason=refresh seq=" + (S.refreshSeq | 0) + " slot=" + m.idx + " tag=" + (tag || ""));
        st.seq = S.refreshSeq | 0;
        st.at = nowMs();
        return 0;
      }
      if (!st.seeded) {
        /* 0.5.6: even the seeding pass takes the ceiling from the base -- the engine value may
         * already be the mid-refresh "max == hp" shape. */
        var bS = stBaseOf(m.idx);
        st.hp = o.hp;
        st.maxHp = bS ? bS.maxHp : o.maxHp;
        st.mp = isFinite(o.mp) ? o.mp : 0;
        st.mpCap = (bS && bS.mpCap) ? bS.mpCap : (isFinite(o.mpCap) ? o.mpCap : 0);
        st.sp = isFinite(o.sp) ? o.sp : 0;
        st.seeded = 1; st.seq = S.refreshSeq | 0; st.at = nowMs();
        log("st seed slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(st.hp) + " max=" + Math.round(st.maxHp) +
          " mp=" + st.mp.toFixed(2) + "/" + st.mpCap.toFixed(2) + " tag=" + (tag || ""));
        return 1;
      }
      /* 0.5.5 (v2.3): only a collapsing ceiling is rejected.  "max <= hp" is NOT transient -- that is
       * exactly what a full-health member looks like, and treating it as transient froze st.hp. */
      var _capC = 0; try { var _bC = stBaseOf(m.idx); _capC = _bC ? _bC.maxHp : (st.maxHp || 0); } catch (eBC) { _capC = st.maxHp || 0; }
      if (_capC > 0 && o.maxHp < _capC * 0.8) {
        var _tMc = nowMs();
        S.stMcLog = S.stMcLog || {};
        var _kMc = String(m.idx) + ":" + Math.round(o.maxHp) + ":" + Math.round(o.hp);
        var _prevMc = S.stMcLog[_kMc];
        if (!_prevMc || (_tMc - _prevMc.at) >= 2000) {
          var _supMc = (_prevMc && _prevMc.sup) ? _prevMc.sup : 0;
          S.stMcLog[_kMc] = { at: _tMc, sup: 0 };
          log("st skip reason=max-collapse observed=" + Math.round(o.maxHp) + " hp=" + Math.round(o.hp) + " keep=" + Math.round(st.maxHp || 0) + (_supMc ? " sup=" + _supMc : ""));
        } else {
          _prevMc.sup = (_prevMc.sup || 0) + 1;
        }
        return 0;
      }
      var drift = Math.max(0, (nowMs() - (st.at || 0)) / 1000);
      var rateAllow = (isTryoutSquad() && isTrainingAutoRecover()) ? 100 : MP_FALLBACK_RATE;
      var mpAllowed = st.mp + drift * rateAllow; if (st.mpCap > 0 && mpAllowed > st.mpCap) mpAllowed = st.mpCap;
      /* v2.3: the ACTIVE member is read-only for us -- damage and healing are both real, and we never
       * write HP there (S2-12 is retired).  A benched member may never rise: clamp it back to st.hp. */
      var isAct = (m.idx === S.active) ? 1 : 0;
      var cLingerSt = comboApi();
      var isLingerSt = !!(cLingerSt && typeof cLingerSt.isLingering === "function" && cLingerSt.isLingering(m));
      var isLogicOffBg = (!isAct && !m.dead && !isLingerSt && a.LogicActiveState === false);
      var dropBg = (isLogicOffBg && o.hp < st.hp - 1) ? (st.hp - o.hp) : 0;
      var rise = (o.hp > st.hp + 1) ? (o.hp - st.hp) : 0;
      if (!rise && !dropBg) st.hp = o.hp;
      else if (isAct) st.hp = o.hp;
      else if ((S.refreshGuard | 0) > 0) { /* inside refreshGuarded -- the rollback owns this */ }
      else if (S.inDie || S.inRevive || S.inRoomTx) st.hp = o.hp;
      else if (hpGrace() || S.victoryLineup) { /* 30-frame grace or victory lineup: skip bg clamp */ }
      else {
        var hpFrom = Math.round(st.hp), hpTo = Math.round(o.hp), hpBack = hpFrom;
        /* v2.3 (verifier): "to" must be the value the attribute actually holds after SetHP,
         * otherwise E_HP_SECOND_WRITER cannot compare intent with what the engine stored. */
        try {
          a.Attr.SetHP(f2(st.hp));
          try { hpBack = Math.round(fp(a.Attr.HP)); } catch (eRB) { hpBack = hpFrom; }
        } catch (eJC) { hpBack = hpFrom; }
        log("hp jump slot=" + m.idx + " id=" + m.id + " prev=" + hpFrom + " now=" + hpTo +
          " delta=" + Math.round(rise || -dropBg) + " tag=" + (tag || "") + " win=bg" +
          " clamped=1 from=" + hpFrom + " to=" + hpBack + " src=st-clamp-bg frame=" + (S.frames | 0));
      }
      if (isFinite(o.mp)) {
        if (o.mp <= mpAllowed) st.mp = o.mp;
        else {
          var _rk = m.idx + ":" + Math.round(o.mp) + ":" + Math.round(st.mp);
          var _rn = nowMs();
          S.__stRejLog = S.__stRejLog || {};
          var _prevR = S.__stRejLog[_rk];
          if (!_prevR || (_rn - _prevR.t) >= 2000) {
            var _sk = _prevR ? (_prevR.n | 0) : 0;
            S.__stRejLog[_rk] = { t: _rn, n: 0 };
            log("st reject mp slot=" + m.idx + " id=" + m.id + " mp=" + o.mp.toFixed(1) + " st=" + st.mp.toFixed(1) + (_sk > 0 ? (" sup=" + _sk) : ""));
          } else {
            _prevR.n = (_prevR.n | 0) + 1;
          }
          if (o.mp < st.mp && o.maxMpCap && o.maxMpCap < st.mp) {
            log("mp jump slot=" + m.idx + " id=" + m.id + " prev=" + st.mp.toFixed(2) + " now=" + o.mp.toFixed(2) + " cap=" + Math.round(o.mpCap || 0) + " src=" + (tag || ""));
          }
        }
      }
      /* v2.3 (captain): one source of truth -- only the active member syncs its record.  A benched
       * member's record.hp stays frozen at the value deactivate() wrote. */
      if (m.idx === S.active) { try { m.record = m.record || {}; m.record.hp = st.hp; m.record.mp = st.mp; } catch (eRS) { } }
      /* 0.5.6: the ceiling is never sampled -- it comes from the roster-time base only. */
      var _b1 = stBaseOf(m.idx);
      if (!_b1) { try { stBaseSet(m, a, "sample"); _b1 = stBaseOf(m.idx); } catch (eB2) { } }
      st.maxHp = _b1 ? _b1.maxHp : (st.maxHp || 0);
      st.mpCap = (_b1 && _b1.mpCap) ? _b1.mpCap : 1000;
      if (isFinite(o.sp)) st.sp = o.sp;
      st.seq = S.refreshSeq | 0;
      st.at = nowMs();
      return 1;
    } catch (eS1) { return 0; }
  }

  function stApply(m, tag) {
    try {
      var st = stOf(m), a = m && m.actor; if (!st || !a) return 0;
      S.inStApply = 1;
      var curHp = -1; try { curHp = fp(a.Attr.HP); } catch (eA0) { }
      if (curHp >= 0 && Math.abs(curHp - st.hp) > 1) { try { a.Attr.SetHP(f2(st.hp)); } catch (eA1) { log("st apply hp EXC | " + eA1); } }
      var curMp = -1; try { curMp = fp(a.Attr.GetMP(MP_SLOT)); } catch (eA4) { }
      if (curMp >= 0) {
        var d = st.mp - curMp;
        if (Math.abs(d) > 0.5) {
          try { a.Attr.ChangeMPBy(f2(d), MP_SLOT); } catch (eA2) { try { a.Attr.SetMP(f2(st.mp), MP_SLOT); } catch (eA3) { } }
        }
      }
      var hNow = -1, mNow = -1;
      try { hNow = fp(a.Attr.HP); } catch (eA5) { }
      try { mNow = fp(a.Attr.GetMP(MP_SLOT)); } catch (eA6) { }
      var bA = null; try { bA = stBaseOf(m.idx); } catch (eBA) { bA = null; }
      var baseHp = (bA && bA.maxHp > 0) ? bA.maxHp : ((st.maxHp > 0) ? st.maxHp : 0);
      var baseMp = (bA && bA.mpCap) ? bA.mpCap : (st.mpCap || 1000);
      var baseOk = (baseHp <= 0) ? "unknown" : ((baseHp > hNow + 1) ? "ok" : "stale");
      log("st apply slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(hNow) + "/" + Math.round(baseHp) +
        " mp=" + (mNow >= 0 ? mNow.toFixed(1) : "?") + "/" + baseMp.toFixed(1) + " base=" + baseOk + " tag=" + (tag || ""));
      if (baseHp > 0 && hNow > baseHp + 1) log("!! st apply base-broken slot=" + m.idx + " id=" + m.id + " base=" + Math.round(baseHp) + " cur=" + Math.round(hNow) + " tag=" + (tag || ""));
      try { hudInvalidate(a, "st-apply:" + (tag || "")); } catch (eHI) { }
      return 1;
    } catch (eS2) { return 0; } finally { S.inStApply = 0; }
  }

  /* 0.5.0 (C# finding, §C): the HP bar is four tiled images resized by refreshHPFill — there is no
   * fillAmount field to write.  The supported path is: write Attr, then invalidate the engine's own
   * "last shown" cache so its next Update repaints.  We only fall back to writing the label when
   * the engine still shows a stale number 30 frames later. */
  function hudInvalidate(a, why) {
    try {
      var uim = BJ.Instance && BJ.Instance.UIMain;
      var st = uim && uim.R ? uim.R.SelfStatus : null;
      if (!st) { if (!S.hudInvSkip) { S.hudInvSkip = 1; log("hud skip reason=no-selfstatus why=" + (why || "")); } return 0; }
      try { st.m_lastHP = -1; } catch (e1) { }
      try { st.m_lastHPMax = -1; } catch (e2) { }
      try { st.m_lastMp = -1; } catch (e3) { }
      var _hSlot = byActor(a) ? byActor(a).idx : "?";
      var _hKey = _hSlot + ":" + (why || "");
      var _hNow = nowMs();
      S.__hudInvLog = S.__hudInvLog || {};
      var _hPrev = S.__hudInvLog[_hKey];
      if (!_hPrev || (_hNow - _hPrev.t) >= 500) {
        var _hSup = _hPrev ? (_hPrev.n | 0) : 0;
        S.__hudInvLog[_hKey] = { t: _hNow, n: 0 };
        log("hud invalidate slot=" + _hSlot + " why=" + (why || "") + (_hSup > 0 ? (" sup=" + _hSup) : ""));
      } else {
        _hPrev.n = (_hPrev.n | 0) + 1;
      }
      return 1;
    } catch (e4) { log("hud inv EXC " + e4); return 0; }
  }

  function hudWrite(m, tag) {
    try {
      var st = stOf(m);
      /* a caller that runs before the first tick (offline scenarios, room camera) still gets a
       * painted HUD: seed straight from Attr instead of silently doing nothing. */
      if (st && !st.seeded) {
        var o9 = stRead(m);
        if (o9 && isFinite(o9.hp) && o9.maxHp > 0) {
          st.hp = o9.hp; st.maxHp = o9.maxHp; st.mp = isFinite(o9.mp) ? o9.mp : 0;
          st.mpCap = isFinite(o9.mpCap) ? o9.mpCap : 0; st.sp = isFinite(o9.sp) ? o9.sp : 0;
          st.seeded = 1; st.seq = S.refreshSeq | 0; st.at = nowMs();
          log("st seed slot=" + m.idx + " id=" + m.id + " hp=" + Math.round(st.hp) + " from=hud tag=" + (tag || ""));
        }
      }
      if (!st || !st.seeded) return 0;
      var uim = null; try { uim = BJ.Instance && BJ.Instance.UIMain; } catch (eU0) { }
      var ss = uim && uim.R ? uim.R.SelfStatus : null;
      if (!ss) { if (!S.hudSkipSS) { S.hudSkipSS = 1; log("hud write skip f=selfstatus tag=" + (tag || "")); } return 0; }
      /* 0.5.1 (verifier E_HUD_RAW_WRITE): never write rich text ourselves -- TextHPFormat carries the
       * colour tags and the engine repaints from its own cached numbers.  We only drop that cache. */
      S.hudChk = S.hudChk || {};
      var ck = S.hudChk[m.idx] || 0;
      if (((S.frames | 0) - ck) < 30) return 0;
      S.hudChk[m.idx] = S.frames | 0;
      hudInvalidate(m.actor, "fallback:" + (tag || ""));
      if (tag !== "tick") {
        log("hud invalidate only slot=" + m.idx + " tag=" + (tag || ""));
      } else {
        var _tHi = nowMs();
        if (!S.hudTickLogAt || (_tHi - S.hudTickLogAt) >= 2000) {
          S.hudTickLogAt = _tHi;
          log("hud invalidate only slot=" + m.idx + " tag=tick");
        }
      }
      return 1;
    } catch (eH1) { return 0; }
  }

  /* 0.4.35: cache the bar every frame while we are NOT inside a refresh/activate window, so
   * "what the member had when it left" is a number we already hold (no refresh can beat us to it). */
  function hpTick() {
    try {
      flushLog(false);
      /* re-lifecycle (3): every window that can legitimately move HP/MP must be excluded */
      if (!S.battle || S.inActivate || S.inRefresh || S.inSeat || S.inStApply ||
          S.inDie || S.inRoomTx || S.inRevive || S.inDeactivate) return 0;
      try { stBasePending(); } catch (eBP) { }
      try { if (S.stBaseWin) { for (var wi = 0; wi < S.members.length; wi++) { var mw = S.members[wi]; if (mw && mw.actor && S.stBaseWin[mw.idx]) stBaseFeed(mw); } } } catch (eBW) { }
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i]; if (!m || !m.actor) continue;
        try {
          var v = fp(m.actor.Attr.HP), vmax = fp(m.actor.Attr.MaxHp);
          if (isFinite(v) && v > 0) m.lastHp = v;
          if (!m.dead && isFinite(v) && v >= 0) m.hp = v;
          if (isFinite(vmax) && vmax > 0) m.maxHp = vmax;
        } catch (e1) { }
        try { stSample(m, "tick"); } catch (eST) { }
      }
      try {
        var amCur = curMember();
        if (amCur && amCur.actor && !amCur.dead) {
          clearImmortalLock(amCur.actor, amCur, "tick");
          squadComboTick("tick");
          jinTimeTick();
          offFieldCdTick(S.battle);
          perfMonitorTick(S.battle);
          flaskBurstTick();
          if (((S.frames | 0) % 15) === 0) {
            sampleRoomBehit();
            syncTimeoutBuffForActor(amCur.actor, false);
            scaleExistingMonstersIfNeeded(S.battle);
          }
        }
      } catch (eSaf) { if (!S.__hpTickSafWarn) { S.__hpTickSafWarn = 1; log("hpTick saf EXC " + eSaf); } }
      try {
        var applyLockMap = function (mapName, slotNum) {
          var mpLk = S[mapName];
          if (!mpLk) return;
          var fNow = S.frames | 0;
          var anyLock = 0;
          for (var li in mpLk) {
            var lk = mpLk[li];
            if (!lk || fNow > lk.untilFrame) { delete mpLk[li]; continue; }
            anyLock = 1;
            var mlk = S.members[Number(li)];
            if (mlk && mlk.id === lk.id && mlk.actor && mlk.actor.Attr && mlk.actor.Attr.GetMP) {
              var cV = fp(mlk.actor.Attr.GetMP(slotNum));
              if (cV >= lk.cap - 1 && lk.val < lk.cap - 5) {
                try { mlk.actor.Attr.SetMP(f2(lk.val), slotNum); } catch (eLk) { }
              }
            }
          }
          if (!anyLock) S[mapName] = null;
        };
        applyLockMap("slMp11Lock", 11);
        applyLockMap("slMp1Lock", 1);
      } catch (eSlL) { }
      try {
        if (((S.frames | 0) % 2) === 0) {
          var am = curMember();
          if (am && !am.dead) hudWrite(am, "tick");
        }
      } catch (eHW) { }
      try {
        if (((S.frames | 0) % 300) === 0) {
          for (var q = 0; q < S.members.length; q++) {
            var mq0 = S.members[q]; if (!mq0 || !mq0.actor) continue;
            var sq = stOf(mq0);
            var av0 = -1, ax0 = -1, sh0 = -1;
            try { av0 = Math.round(fp(mq0.actor.Attr.HP)); ax0 = Math.round(fp(mq0.actor.Attr.MaxHp)); } catch (eHT) { }
            try { sh0 = Math.round(fp(mq0.actor.Attr.Shield)); } catch (eHS) { }
            log("hp tick slot=" + mq0.idx + " attr=" + av0 + " max=" + ax0 + " inAct=" + (S.inActivate ? 1 : 0) +
              " rg=" + (S.refreshGuard | 0) + " seq=" + (S.refreshSeq | 0) + " stseq=" + (sq.seq | 0) +
              " lastHp=" + Math.round(mq0.lastHp || 0) + " tag=tick");
            if (sh0 >= 0) log("sh sample slot=" + mq0.idx + " id=" + mq0.id + " cur=" + sh0 + " max=" + Math.max(sh0, Math.round(mq0.shield || 0)) + " why=tick");
          }
        }
      } catch (eHT2) { }
      return 1;
    } catch (e2) { return 0; }
  }

  function runTickInner(src, dt) {
    /* 0.4.23 safety valve: the switch marker must never survive a frame */
    S.inActivate = 0;
  try { battleGuard(); } catch (eBg) { log("battle guard EXC " + eBg); }
  try { if ((S.frames | 0) % 30 === 0) staleCheck(); } catch (eSc) { log("stale check tick EXC " + eSc); }
  try { mpPendRun(); } catch (eMpP) { log("mp fix EXC " + eMpP); }
    try { mpTick(); } catch (eMt) { }
    try { spTick(); } catch (eSt) { }
        try { spPaintRetryTick(); } catch (eSr) { }
  try { probePeriodic(); } catch (ePr) { }
  /* 0.3.12 (C1/C2): a switch requested during the enter-stage transition is replayed here,
   * and the parked body is only deactivated once the coroutine can no longer be holding it. */
  try {
    var stP = num(S.battle && S.battle.BattleState);
    if (isBattleReadyState(stP)) {
      if (S.pendingSwitch >= 0 && S.members && S.members[S.pendingSwitch]) {
        var curPend = curMember() ? curMember().actor : null;
        if (!cutsceneSwitchBlockReason(S.battle, curPend)) {
          var mp = S.pendingSwitch; S.pendingSwitch = -1;
          log("switch resume slot=" + mp);
          switchTo(S.members[mp], "deferred");
        }
      }
      if (!S.victoryLineup && S.pendingDeact >= 0 && S.members && S.members[S.pendingDeact]) {
        var mq = S.pendingDeact; S.pendingDeact = -1;
        if (S.members[mq].idx !== S.active) { log("deactivate resume slot=" + mq); deactivate(S.members[mq], "deferred"); }
      }
    }
  } catch (ePend) { log("pending resume EXC " + ePend); }
    /* 0.3.3: leave the transition only after the battle has been running for 2+ frames */
    if (S.roomTx) {
      var stTx = -1; try { stTx = num(S.battle.BattleState); } catch (eTx) { }
      if (isBattleReadyState(stTx) && !isEnterStageInFlight() && (S.frames - (S.roomTxFrame || 0)) >= 2) { S.roomTx = 0; txLog("room tx clear frames=" + S.frames); }
    }
    if (S.pendingCamDiag && S.pendingCamDiag.dues && S.pendingCamDiag.dues.length && S.frames >= S.pendingCamDiag.dues[0]) {
      var dueF = S.pendingCamDiag.dues.shift();
      var cdm = (S.members && S.members[S.pendingCamDiag.slot]) || null;
      if (cdm && cdm.actor && S.battle) {
        try { logCamDiag(S.battle, cdm.actor, "post-tick:" + dueF); } catch (eCdT) { }
      }
      if (!S.pendingCamDiag.dues.length) S.pendingCamDiag = null;
    }
    if (S.pendingHeavy && !S.roomTx && S.frames >= S.pendingHeavy.due) {
      var ph = S.pendingHeavy; S.pendingHeavy = null;
      var pmh = S.members[ph.slot];
      if (pmh && !pmh.dead && pmh.actor && pmh.idx === S.active && samePlayer(selfPlayer().p, pmh.actor)) {
        txLog("act tx step=deferred begin slot=" + ph.slot);
        try {
          syncSharedResFromActive(pmh, "deferred-pre");
          spRecord(pmh);
          heavyBind(pmh, "deferred");
          ensureBurstTrigger(pmh, "deferred");
          restoreJinTriggerCd(pmh);
          spApply(pmh);
          applySharedResAll("deferred");
          bindInput(pmh, "deferred");
          spPaint(pmh, "deferred");
          try {
            var uimPd = BJ.Instance && BJ.Instance.UIMain;
            if (uimPd && uimPd.ShowPlayerStatus) uimPd.ShowPlayerStatus(pmh.actor);
            if (uimPd && uimPd.RefreshBlessStatusUI) uimPd.RefreshBlessStatusUI(true);
          } catch (eRbp) { }
          spRefreshSkillBtn();
          syncActorSpecWidget(pmh, "deferred");
          refreshResHud();
        } catch (ePh) { log("defer heavy EXC " + ePh); }
        txLog("act tx step=deferred end slot=" + ph.slot);
      }
    }
    var bj = BJ.Instance;
    if (!bj || !bj.Battle) {
      if (!S.archiveCloneHookDone && (S.frames % 30) === 0) {
        try { installArchiveCloneHook(); } catch (eAchIdle) { }
      }
      if (src === "hud" && (S.frames++ % 600) === 0) log("tick idle no-battle frames=" + S.frames);
      return;
    }
    var battle = bj.Battle;
    S.frames++;
    /* 0.4.28: combo drives itself off the same counter (combo.js tick() dedupes by Unity frame). */
    try { var _cb = comboApi(); if (!S.noComboTick && _cb && _cb.__t && typeof _cb.__t.tick === "function") _cb.__t.tick(); }
    catch (eCbT) { if (!S.cbTickExc) { S.cbTickExc = 1; log("combo tick EXC " + eCbT); } }
    try { roomRun(); } catch (eRR) { log("roomRun EXC " + eRR); }
    try { dbgKill("self"); dbgKill("standby"); dbgRoom(); } catch (eDbg) { }
    try {
      var ready = ensure(battle);
      runBornChecks();
      runBehitChecks();
      if (ready) {
        if (S.pendingPostEnterUiRefresh && !isEnterStageInFlight() && !isPlayerSkillCmdBlocked()) {
          S.pendingPostEnterUiRefresh = 0;
          try {
            var bjPe = BJ.Instance, uimPe = bjPe && bjPe.UIMain, cmPe = curMember();
            if (bjPe && bjPe.RefreshTeacherSkills) bjPe.RefreshTeacherSkills(true);
            if (bjPe && bjPe.RefreshSummonSkills) bjPe.RefreshSummonSkills(true);
            if (uimPe && uimPe.RefreshSkillBtn) uimPe.RefreshSkillBtn(true);
            if (cmPe) syncActorSpecWidget(cmPe, "post-enter");
            log("post-enter skill btn refresh ok slot=" + (cmPe ? cmPe.idx : -1));
          } catch (ePe) { log("post-enter skill btn refresh EXC " + ePe); }
        }
        projectionGate();                 /* G13: never let a stale projection run the UI */
        try { syncSharedResFromActive(curMember(), "tick"); } catch (eSrT) { }
        mpSample();
    try { hpDiagTick(); } catch (eHd) { }
    try { hpTick(); } catch (eHt) { }
        /* perf: HUD discovery is a Unity-side lookup chain -- never per frame (user reports stalls) */
        if ((S.frames % 30) === 0) hudEnsure();
        hudUpdate(S.ui);
        hotkeys();
      }
      if ((S.frames - S.lastLog) >= 300) {
        S.lastLog = S.frames;
        var cm = curMember();
        log("tick alive frames=" + S.frames + " src=" + src + " battle=" + ptr(battle) + " members=" + S.members.length + "/" + targetSquadSize() + " cur=" + (cm ? cm.id : "none") + " self=" + ptr(battle.PlayerSelf) + " steals=" + (S.projSteals || 0));
      }
      /* 0.2.9: the "last member takes over and PlayerSelf goes null" failure is silent -- PlayerSelf
       * being null kills input and UI without throwing, so poll it at a fixed cadence. */
      if ((S.frames % 300) === 0) {
        var cm2 = curMember(), ps2 = null, psId = "none", psNull = 1;
        try { ps2 = battle.PlayerSelf; } catch (eP2) { }
        if (ps2) { psNull = 0; try { psId = String(idOf(ps2)); } catch (eP3) { psId = "?"; } }
        var prId = "none"; try { prId = String(fesId(getProjection())); } catch (eP4) { }
        if (prId === "-1" || prId === "undefined") prId = "none";
        log("selfcheck self=" + psId + " playerSelfNull=" + psNull + " proj=" + prId + " cur=" + (cm2 ? cm2.id : "none") + " frames=" + S.frames);
      }
    } catch (e) { log("tick fail " + e); }
  }
  function tick(src, dt) {
    if (src === "hud") { S.hudFrames++; if (S.TICK_MODE === "frame") return; }
    if (src === "frame") { S.frameFrames++; if (S.TICK_MODE === "hud") return; }
    var fc = 0; try { fc = num(CS.UnityEngine.Time.frameCount); } catch (eFc) { fc = 0; }
    if (fc > 0) {
      if (S._lastTickFc === fc) return;
      S._lastTickFc = fc;
    }
    runTick(src, dt);
  }

  /* --------------------------------------------------- archive clone hook */
  function cloneActiveRunSlot(fromSlot, toSlot) {
    try {
      var f = num(fromSlot), t = num(toSlot);
      if (!(f > 0) || !(t > 0) || f === t) return 0;
      var o = cfgFileObj();
      if (!o || typeof o !== "object") return 0;
      var fKey = activeSlotKey(f), tKey = activeSlotKey(t);
      var src = (o.activeRuns && typeof o.activeRuns === "object" && o.activeRuns[fKey] && o.activeRuns[fKey].active === 1)
        ? o.activeRuns[fKey]
        : ((o.activeRun && o.activeRun.active === 1 && num(o.activeRun.saveSlot || 0) === f) ? o.activeRun : null);
      if (!o.activeRuns || typeof o.activeRuns !== "object") o.activeRuns = {};
      var changed = 0;
      if (o.slotSquadSizes && typeof o.slotSquadSizes === "object") {
        if (o.slotSquadSizes[fKey] != null) o.slotSquadSizes[tKey] = normalizeSquadSize(o.slotSquadSizes[fKey]);
        else if (o.slotSquadSizes[tKey] != null) delete o.slotSquadSizes[tKey];
        changed = 1;
      }
      if (o.slotJointMults && typeof o.slotJointMults === "object") {
        if (o.slotJointMults[fKey] != null) o.slotJointMults[tKey] = normalizeJointMult(o.slotJointMults[fKey]);
        else if (o.slotJointMults[tKey] != null) delete o.slotJointMults[tKey];
        changed = 1;
      }
      if (src) {
        var cloned = JSON.parse(JSON.stringify(src));
        cloned.saveSlot = t;
        cloned.at = new Date().toISOString();
        o.activeRuns[tKey] = cloned;
        cfgWriteObj(o);
        log("squad archive clone slot=" + f + "->" + t + " ids=" + (Array.isArray(cloned.ids) ? cloned.ids.join(",") : "-"));
        return 1;
      }
      if (o.activeRuns[tKey]) {
        delete o.activeRuns[tKey];
        cfgWriteObj(o);
        log("squad archive clone cleared stale target slot=" + t + " from solo slot=" + f);
        return 1;
      }
      if (changed) {
        cfgWriteObj(o);
        log("squad archive clone slot-opts slot=" + f + "->" + t);
        return 1;
      }
    } catch (eCa) { log("squad archive clone EXC " + eCa); }
    return 0;
  }
  function installArchiveCloneHook() {
    var specs = [
      ["Window/GameArchive_Standalone", "CloneArchive"],
      ["Window/GameArchive_Mobile", "CloneArchiveImpl"],
      ["Window/GameArchive_OhosPc", "CloneArchiveImpl"]
    ];
    var hit = 0;
    for (var i = 0; i < specs.length; i++) {
      var modName = specs[i][0], methodName = specs[i][1];
      try {
        var M = req(modName);
        var C = M && (M.default || M);
        var P = C && C.prototype;
        if (!P || typeof P[methodName] !== "function") continue;
        if (P[methodName].__lsSquadCloneHook) { hit++; continue; }
        var origFn = P[methodName];
        var wrapped = (function (orig, mName) {
          return function (fromSlot, toSlot) {
            var res = orig.apply(this, arguments);
            try { cloneActiveRunSlot(fromSlot, toSlot); } catch (eCw) { }
            return res;
          };
        })(origFn, modName + "." + methodName);
        wrapped.__lsSquadCloneHook = 1;
        P[methodName] = wrapped;
        hit++;
        log("hook: " + modName + "." + methodName + " patched");
      } catch (eAh) { }
    }
    if (hit > 0) S.archiveCloneHookDone = 1;
    return hit;
  }
  try { installArchiveCloneHook(); } catch (eAchBoot) { }

  /* --------------------------------------------------- register channels */
  try {
    if (!BJ.prototype.__lsSquadTick) {
      var orig = BJ.prototype.NotifyTimeTick;
      BJ.prototype.NotifyTimeTick = function (dt) {
        try { tick("frame", dt); } catch (e) { }
        if (typeof orig === "function") return orig.apply(this, arguments);
      };
      BJ.prototype.__lsSquadTick = 1;
      log("hook: BattleJs.prototype.NotifyTimeTick patched");
    }
  } catch (e) { log("hook NotifyTimeTick fail " + e); }

  try {
    var T = G.BB_HUD_TICKS = G.BB_HUD_TICKS || {};
    if (!T["squad-v1"]) {
      T["squad-v1"] = function (ui, dt) { S.ui = ui; try { tick("hud", dt); } catch (e) { } };
      log("hook: BB_HUD_TICKS[squad-v1] registered");
    }
  } catch (e) { log("hook BB_HUD_TICKS fail " + e); }

    /* Public read-only snapshot for cross-tag squadui HUD.
   * Field names are a fixed contract -- do not rename. */
  G.__squadApi = {
    version: "0.2.9",
    /* 0.2.8: numeric, never undefined -- H-03 reads this and __squadApi.activeSlot as two sources. */
    get active() { return (S.active === undefined || S.active === null) ? -1 : S.active; },
    get activeSlot() { return (S.active === undefined || S.active === null) ? -1 : S.active; },
    /* 0.2.9: single source of truth for "who is the player right now".  Read live every call --
     * caching it is exactly how the HUD ended up showing a dead member's bar (0/240). */
    self: function () {
      try {
        var c = curMember();
        if (!c || !c.actor) return null;
        var hp = -1, mx = -1, mp = -1, maxMp = -1;
        try { hp = fp(c.actor.Attr.HP); } catch (e1) { }
        try { mx = fp(c.actor.Attr.MaxHp); } catch (e2) { }
        try { var vm = mpOf(c.actor); mp = c.dead ? 0 : vm.mp; maxMp = vm.max; } catch (e3) { }
        return { slot: c.idx, id: c.id, hp: hp, maxHp: mx, mp: mp, maxMp: maxMp, alive: !c.dead };
      } catch (e) { return null; }
    },
    snapshot: function () {
      /* 0.2.8: derive the active index once -- S.active, else the member that owns PlayerSelf. */
      var curIdx = (S.active === undefined || S.active === null) ? -1 : S.active;
      if (curIdx < 0) { var cm0 = curMember(); if (cm0) curIdx = cm0.idx; }
      var out = [], tNow = nowMs();
      var tagSnap = comboApi();
      var tCdMax = readTagCdSec();
      var tCdRem = tagCdRemSec();
      var aCdMax = readAssistCdSec();
      for (var i = 0; i < S.members.length; i++) {
        var m = S.members[i];
        if (!m) continue;
        var mpVal = 0, maxMpVal = 0;
        var isOnField = (m.idx !== curIdx) && !!(tagSnap && typeof tagSnap.isLingering === "function" && tagSnap.isLingering(m));
        var isAssistOn = isOnField && !!(tagSnap && typeof tagSnap.isAssist === "function" && tagSnap.isAssist(m));
        try {
          var vM = m.actor ? mpOf(m.actor) : { mp: 0, max: 0, rate: 0 };
          maxMpVal = (vM.max > 0) ? vM.max : ((m.st && m.st.mpCap > 0) ? m.st.mpCap : 0);
          if (m.dead) {
            mpVal = 0;
          } else if ((m.idx === curIdx || isOnField) && m.actor) {
            mpVal = vM.mp;
          } else {
            var rateM = effectiveMpRate(m);
            var snM = (S.mpSnap && S.mpSnap[mpKeyOf(m)]) || null;
            var recM = (S.mpRec && S.mpRec[m.idx]) || null;
            var estM = (m.st && isFinite(m.st.mp)) ? m.st.mp : vM.mp;
            if (snM && isFinite(snM.mp) && snM.mp >= 0 && snM.at > 0) {
              estM = snM.mp + Math.max(0, (tNow - snM.at) / 1000) * rateM;
              if (vM.mp > estM) estM = vM.mp;
            } else if (recM && isFinite(recM.mp) && recM.mp >= 0 && recM.atMs > 0) {
              estM = recM.mp + Math.max(0, (tNow - recM.atMs) / 1000) * rateM;
              if (vM.mp > estM) estM = vM.mp;
            }
            if (!(maxMpVal > 0)) maxMpVal = (snM && snM.max > 0) ? snM.max : ((recM && recM.max > 0) ? recM.max : 1000);
            mpVal = Math.max(0, Math.min(maxMpVal, estM));
          }
        } catch (eMpS) { }
        var hpSnap = m.dead ? 0 : (isFinite(m.hp) ? m.hp : 0);
        var maxHpSnap = isFinite(m.maxHp) ? m.maxHp : 0;
        try {
          if (!m.dead && m.actor && m.actor.Attr) {
            if (m.idx === curIdx) {
              var hpLive = fp(m.actor.Attr.HP), maxLive = fp(m.actor.Attr.MaxHp);
              if (isFinite(hpLive) && hpLive >= 0) hpSnap = hpLive;
              if (isFinite(maxLive) && maxLive > 0) maxHpSnap = maxLive;
            } else if (m.st && m.st.seeded && isFinite(m.st.hp)) {
              hpSnap = m.st.hp;
              if (m.st.maxHp > 0) maxHpSnap = m.st.maxHp;
            }
          }
        } catch (eHpS) { }
        var dispName = heroDisplayNameOf(m.id);
        var dName = (dispName && !/^\d+$/.test(String(dispName))) ? String(dispName) : ((m.name && !/^\d+$/.test(String(m.name))) ? String(m.name) : String(m.id));
        out.push({
          slot: m.idx,
          id: m.id,
          name: dName,
          hp: hpSnap,
          maxHp: maxHpSnap,
          mp: Math.round(mpVal),
          maxMp: Math.round(maxMpVal),
          alive: !m.dead,
          active: (m.idx === curIdx),
          onField: isOnField,
          assistOnField: isAssistOn,
          tagCdRem: (m.idx === curIdx || m.dead) ? 0 : tCdRem,
          tagCdMax: tCdMax,
          assistCdRem: m.dead ? 0 : assistCdRemSec(m),
          assistCdMax: aCdMax
        });
      }
      return out;
    },
    txGuard: function (v) { S.txGuard = (v === 0 || v === false) ? 0 : 1; log("api txGuard=" + S.txGuard); return S.txGuard; },
    activate: function (idx) { return activate(S.members[idx], "api"); }
  };
G.__lsSquad = {
    state: S,
    get: function () { return S; },
    switchTo: function (i) { return switchTo(S.members[i], "api"); },
    summonAssist: function (i) { return summonAssist(S.members[i], "api"); },
    dump: function () { return S; },
    setTickMode: function (m) { S.TICK_MODE = m; log("tick mode -> " + m); },
    record: function (i) { var m = S.members[i]; if (!m) return null; try { m.hp = fp(m.actor.Attr.HP); } catch (e) { } return { hp: m.hp, alive: !m.dead, deadAtRoom: m.deadAtRoom }; },
    projection: getProjection,
    offerGenerator: function (model, Gen, reason) {
      try {
        var pickSlot = (typeof S.rewardPickSlot === "number" && S.rewardPickSlot >= 0) ? S.rewardPickSlot : -1;
        var m = (pickSlot >= 0) ? S.members[pickSlot] : curMember(), fa = model && model.FesActor;
        if (!m || (pickSlot < 0 && (m.dead || m.idx !== S.active)) || !fa || !m.fesActor || (fa !== m.fesActor && fesId(fa) !== m.id) || !Array.isArray(m.fesActor.potentials)) return null;
        var pool = offerPoolOf(m.id);
        if (!pool || typeof Gen !== "function") return null;
        var gen = new Gen(m.id, m.fesActor.potentials);
        if (reason !== "available") log("pot offer native reason=" + reason + " active=" + m.id + " base=" + (model.baseInfo && model.baseInfo.actorId) + " owned=" + potIds(fa).length);
        return gen;
      } catch (e) { log("pot offer native EXC " + e); return null; }
    },
    setProjection: function (i) { var m = S.members[i]; return m && m.fesActor ? setProjection(m.fesActor) : false; },
    quarterSkipCoin: function (v) { return isJointBreedSquad() ? quarterSkipPointCount(v) : v; },
    /* t54: combo.js must reuse the S1 hit-box sequence instead of writing a second one.
     * Read-only surface: enableBehit(a, m, why) -> bool; it only touches that member's boxes. */
    behit: enableBehit,
    appendDamagePotentialGroups: appendDamagePotentialGroups,
    /* 0.3.0: read-only test surface for tools/sim.test.js (no behaviour, no state) */
    __t: { squadCfg: squadCfg, cfgDefs: cfgDefs, cfgHeroOk: cfgHeroOk, ensureBlue: ensureBlue, hpDiagTick: hpDiagTick, invBegin: invBegin, invEnd: invEnd, invTake: invTake, invTickRun: invTickRun, applyBlue: applyBlue, blueKeyOf: blueKeyOf, clearActiveRun: clearActiveRun, spTrigDiag: spTrigDiag, spDiag2: spDiag2, spDiag: spDiag, mpUiRefresh: mpUiRefresh, spFill: spFill, mpUiShow: mpUiShow, mpSeatByTime: mpSeatByTime, seatFull: seatFull, selfPlayer: selfPlayer, spPotCheck: spPotCheck, actCaller: actCaller, samePlayer: samePlayer, isLiveHero: isLiveHero, countAliveHeroes: countAliveHeroes, trySwitchOnDie: trySwitchOnDie, f2: f2, potGrant: potGrant, potFixAll: potFixAll, potNormalize: potNormalize, potAuditAll: potAuditAll, rememberPotM: rememberPotM, restorePotM: restorePotM, restoreHpLater: restoreHpLater, roomSchedule: roomSchedule, roomRun: roomRun, mpRecord: mpRecord, mpRateProbe: mpRateProbe, mpApplyProbe: mpApplyProbe, mpProbeAll: mpProbeAll, mpSample: mpSample, mpApply: mpApply, mpOf: mpOf, mpTrace: mpTrace, spProbe: spProbe, mpPendRun: mpPendRun, potOwnedBy: potOwnedBy, potDropForeign: potDropForeign, battleGuard: battleGuard, potClean: potClean, mpAllProbe: mpAllProbe, sameAttrOf: sameAttrOf, staleCheck: staleCheck, purgeBagForeign: purgeBagForeign, mpResyncAll: mpResyncAll, potDetailOne: potDetailOne, potOwnLog: potOwnLog, mpTick: mpTick, spTick: spTick, ensureUltraChain: ensureUltraChain, spApply: spApply, spRecord: spRecord, spAfter: spAfter, hasTrig5317: hasTrig5317, ultraChainCount: ultraChainCount, mpGuardOne: mpGuardOne, spIcon: spIcon, ensureMaxMpAdd2: ensureMaxMpAdd2, skill3Probe: skill3Probe, writeMp: writeMp, ensureUltraIcon: ensureUltraIcon, ensureMaxMpAdd2All: ensureMaxMpAdd2All, ultraRowFor: ultraRowFor, spPotProbe: spPotProbe, buildTriggers: buildTriggers, trigBlessIds: trigBlessIds, mpKeyOf: mpKeyOf, activate: activate, deactivate: deactivate, retargetCamera: retargetCamera, mpSnapSeed: mpSnapSeed, spPaint: spPaint, potField: potField, mpRestoreFromSnap: mpRestoreFromSnap, spEnsureSelfStatus: spEnsureSelfStatus, spChain3: spChain3, stSample: stSample, stOf: stOf, hpTick: hpTick, stApply: stApply, stBaseSet: stBaseSet, stBaseOf: stBaseOf, stBaseFeed: stBaseFeed, projectionGate: projectionGate, presetIds: presetIds, gameHeroId: gameHeroId, setProjection: setProjection, getProjection: getProjection, hotkeys: hotkeys, readSwitchScheme: readSwitchScheme, readSwitchBindings: readSwitchBindings, parseKeySpec: parseKeySpec, readPrefixPair: readPrefixPair, normalizePrefixKey: normalizePrefixKey, stripKeyModifiers: stripKeyModifiers, startAssistCd: startAssistCd, tagCdRemSec: tagCdRemSec, assistCdRemSec: assistCdRemSec, jointMult: jointMult, effectiveJointMult: effectiveJointMult, normalizeJointMult: normalizeJointMult, scaleIntByMult: scaleIntByMult, scaleFloatByMult: scaleFloatByMult, ensureBurstTrigger: ensureBurstTrigger, installSpecWidgetHook: installSpecWidgetHook, syncActorSpecWidget: syncActorSpecWidget, genMemberFesActor: genMemberFesActor, createMember: createMember, burstChainCount: burstChainCount, isActorInBurst: isActorInBurst, clearActorBurst: clearActorBurst, initSharedRes: initSharedRes, syncSharedResFromActive: syncSharedResFromActive, applySharedResToMember: applySharedResToMember, isBattleReadyState: isBattleReadyState, resetRoomBehit: resetRoomBehit, sampleRoomBehit: sampleRoomBehit, installPerfectPassHook: installPerfectPassHook, syncTimeoutBuffForActor: syncTimeoutBuffForActor, clearImmortalLock: clearImmortalLock, isEnterStageInFlight: isEnterStageInFlight, ensureTagTriggers: ensureTagTriggers, collectMemberDataMap: collectMemberDataMap, restoreMemberDataOnBuild: restoreMemberDataOnBuild, restoreMemberSlResources: restoreMemberSlResources, installEnterExitHooks: installEnterExitHooks, installBreedBlessHook: installBreedBlessHook, syncMemberBlessTriggers: syncMemberBlessTriggers, refreshBlessHudList: refreshBlessHudList, syncServerResFesActor: syncServerResFesActor, buildBlessGenFor: buildBlessGenFor, normalizeFactorsArr: normalizeFactorsArr, isModHeroId: isModHeroId, isJointBreedSquad: isJointBreedSquad, isChallengeSquad: isChallengeSquad, isBossRushSquad: isBossRushSquad, isTryoutSquad: isTryoutSquad, challengeRunInst: challengeRunInst, bossRushRunInst: bossRushRunInst, applySharedResAll: applySharedResAll, refreshResHud: refreshResHud, reviveAtOneHp: reviveAtOneHp, fp: fp, isTetheredLoopingVanillaBullet: isTetheredLoopingVanillaBullet, cleanupTetheredBulletsOnDeactivate: cleanupTetheredBulletsOnDeactivate, scaleMonsterHp4x: scaleMonsterHp4x, applyBgAttrBonusAndSync: applyBgAttrBonusAndSync, applyBgStaticAttrsAndSync: applyBgStaticAttrsAndSync, syncFgAttrsFromServerAndLive: syncFgAttrsFromServerAndLive, applyBgHpRecoveryAndSync: applyBgHpRecoveryAndSync, refreshMemberLiveAttrsFromFes: refreshMemberLiveAttrsFromFes, installBreedSquadHooks: installBreedSquadHooks, syncSeqPickedMember: syncSeqPickedMember, updateSeqPickBanner: updateSeqPickBanner, potStateSig: potStateSig, syncSharedFlasksFromDungeon: syncSharedFlasksFromDungeon, syncDungeonBlessStateForSwitch: syncDungeonBlessStateForSwitch, appendDamagePotentialGroups: appendDamagePotentialGroups, attachDamagePotentialIconTrigger: attachDamagePotentialIconTrigger, saveSettlementSnapshot: saveSettlementSnapshot, finalizeAllSquadFesActors: finalizeAllSquadFesActors, syncSharedResToMembersFes: syncSharedResToMembersFes, applyDunResDelta: applyDunResDelta, quarterSkipPointCount: quarterSkipPointCount, syncMemberSanBuffTriggers: syncMemberSanBuffTriggers, syncMemberSpecialRoomTriggers: syncMemberSpecialRoomTriggers, resetSquadCombatCarryOnRoom: resetSquadCombatCarryOnRoom, refreshShieldVfxOnActor: refreshShieldVfxOnActor, captureShieldAndJinOnLeave: captureShieldAndJinOnLeave, applyShieldAndJinOnEnter: applyShieldAndJinOnEnter, jinTimeTick: jinTimeTick, restoreJinTriggerCd: restoreJinTriggerCd, squadComboTick: squadComboTick, syncSquadComboOnSwitch: syncSquadComboOnSwitch, syncAllMembersSanBuffs: syncAllMembersSanBuffs, activeSan8356BurstGain: activeSan8356BurstGain, queueFlask8356Check: queueFlask8356Check, installFlaskBurstHook: installFlaskBurstHook, flaskBurstTick: flaskBurstTick, calcJointSquadAvgScore: calcJointSquadAvgScore, isSaneFlaskVal: isSaneFlaskVal, refreshGuarded: refreshGuarded, persistActiveRun: persistActiveRun, syncActiveRunMemberUids: syncActiveRunMemberUids, cpRoomKeyOf: cpRoomKeyOf, computeSlSelfAttrDiff: computeSlSelfAttrDiff, spShopCutsceneReason: spShopCutsceneReason, cutsceneSwitchBlockReason: cutsceneSwitchBlockReason, cameraCutsceneState: cameraCutsceneState, isFtgOrMultiFollowTarget: isFtgOrMultiFollowTarget, applyBossKillRecoveryToBenched: applyBossKillRecoveryToBenched, rescueLingeringFromOhko: rescueLingeringFromOhko, installNotifyDieHook: installNotifyDieHook, collectSurvivingSquad: collectSurvivingSquad, computeVictoryPositions: computeVictoryPositions, summonBenchedMemberForVictory: summonBenchedMemberForVictory, runFinalVictoryLineupSequence: runFinalVictoryLineupSequence, installBreedVictoryHooks: installBreedVictoryHooks },
    members: function () { return S.members; },
    __test: function () { return { squadCfg: squadCfg, cfgDefs: cfgDefs, cfgHeroOk: cfgHeroOk, onDie: onDie, room: room, reviveAtOneHp: reviveAtOneHp, roomKeyOf: roomKeyOf, invTake: invTake, invBegin: invBegin, invEnd: invEnd, invTickRun: invTickRun, applyBlue: applyBlue, ensure: ensure }; }
  };

  log("attach ver=1 tick=" + S.TICK_MODE + " projection=1 roster=" + ROSTER.map(function (x) { return x.id; }).join(","));
  log("hud delegated to cross-tag squadui (api exposed)");
  log("probe=1 version=0.6.3"); // Reward selection is injected in BreedDungeon, not installed at BattleJs load.

  /* t63 probe (re-arch, verbatim): paired enter/exit around the three freeze candidates.
   * The LAST line before a freeze is the scene; an enter without its exit localises the native call. */
  try {
    if (!globalThis.__ffProbe) {
      globalThis.__ffProbe = 1;
      var FFP = function (o, n, t) {
        if (!o || typeof o[n] !== "function" || o[n].__ffW) return false;
        var f = o[n], w = function () { log("probe: enter " + t); try { return f.apply(this, arguments); } finally { log("probe: exit " + t); } };
        w.__ffW = 1; o[n] = w; return true;
      };
      FFP(BJ.prototype, "BattleInit", "BattleInit");
      FFP(BJ.prototype, "commonStageInit", "commonStageInit");
    /* 0.3.10 (captain 3): the freeze sits inside one of these; wrap both prototypes. */
    try { FFP(BJ.prototype, "EnterRoom", "EnterRoom"); } catch (eER) { }
    try { FFP(BJ.prototype, "EnterStage", "EnterStage"); } catch (eES) { }
    try {
      var bbr = require("GamePlay/BattleBreedRun/BattleBreedRun");
      var BBR = bbr && (bbr.default || bbr.BattleBreedRun || bbr);
      if (BBR && BBR.prototype) FFP(BBR.prototype, "EnterStage", "BreedRun.EnterStage");
    } catch (eBbr) { log("probe: no BreedRun EnterStage <" + eBbr + ">"); }
      try { var FP = require("GamePlay/Battle/BattlePreloader").default; if (!FFP(FP, "CreateBattleEx", "CreateBattleEx")) FFP(FP && FP.prototype, "CreateBattleEx", "CreateBattleEx"); } catch (eP) { log("probe: no Preloader " + eP); }
      log("probe: installed BattleInit/commonStageInit/CreateBattleEx");
    }
  } catch (e) { log("probe: install fail " + e); }
})();

