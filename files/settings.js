/* =====================================================================
 * cross-tag: Settings tab ("联合 / Cross Tag") in GameSettings
 * Appended to data/js/window/GameSettings.
 * Visual style matches official MiscSettingsWidget ("WidgetStyle" thin
 * slider + "DashSettings" rows) and Controller1 ("ButtonElement1" key cells).
 * ===================================================================== */
(function () {
  "use strict";
  var G = globalThis;
  var C = (typeof exports !== "undefined" && exports && exports.default) ? exports.default : null;
  if (!C || !C.prototype || C.prototype.__lsSettingsHook) return;

  var cs = (typeof csharp_1 !== "undefined" && csharp_1) ? csharp_1 : null;
  if (!cs) { try { cs = require("csharp"); } catch (e0) { } }
  if (!cs) return;
  var UE = cs.UnityEngine, TMP = cs.TMPro;
  var pu = null;
  try { pu = (typeof puerts !== "undefined" && puerts && puerts.$typeof) ? puerts : require("puerts"); } catch (e1) { }
  function tyOf(x) {
    try { if (pu && typeof pu.$typeof === "function") return pu.$typeof(x); } catch (e) { }
    try { return $typeof(x); } catch (e2) { }
    return null;
  }

  function resolveCfgPath() {
    try {
      var r = "@ROOT@";
      if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad_select.json";
    } catch (eR) { }
    try {
      var pd = UE && UE.Application && UE.Application.persistentDataPath ? String(UE.Application.persistentDataPath) : "";
      if (pd) return pd.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad_select.json";
    } catch (eP) { }
    return "@ROOT@/local_only/squad_select.json";
  }
  function resolveLogPath() {
    try {
      var r = "@ROOT@";
      if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad.log";
    } catch (eR) { }
    try {
      var pd = UE && UE.Application && UE.Application.persistentDataPath ? String(UE.Application.persistentDataPath) : "";
      if (pd) return pd.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad.log";
    } catch (eP) { }
    return "@ROOT@/local_only/squad.log";
  }

  var CFG_PATH = resolveCfgPath();
  var LOGP = resolveLogPath();
  var DEFAULT_CUSTOM_KEYS = [
    "Alpha1", "Alpha2", "Alpha3", "Alpha4", "Alpha5",
    "Alpha6", "Alpha7", "Alpha8", "Alpha9", "Alpha0"
  ];
  var MIN_SQUAD_SIZE = 2;
  var MAX_SQUAD_SIZE = 10;
  var DEFAULT_SQUAD_SIZE = 4;
  var LOCK_KEY_SLOT = MAX_SQUAD_SIZE;
  var LOCK_VIS_KEY_SLOT = MAX_SQUAD_SIZE + 1;
  var TAG_PREFIX_SLOT = MAX_SQUAD_SIZE + 2;
  var ASSIST_PREFIX_SLOT = MAX_SQUAD_SIZE + 3;
  var DEFAULT_LOCK_KEY = "E";
  var DEFAULT_LOCK_VIS_KEY = "R";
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
  function formatCdVal(v) {
    var n = Math.round(Number(v) * 4) / 4;
    if (!isFinite(n)) return "0 s";
    if (Math.round(n * 100) % 100 === 0) return String(Math.round(n)) + " s";
    return n.toFixed(2).replace(/0$/, "") + " s";
  }
  var DEFAULT_LOCK_OPACITY = "100";
  var DEFAULT_LOCK_SCALE = "100";
  var DEFAULT_LOCK_STYLE = "starwing";
  var LOCK_STYLE_VALUES = ["starwing", "tri_up", "tri_down"];
  var DEFAULT_LOCK_RED_DIST = "12";
  var DEFAULT_AUTO_LOCK = "off";
  var DEFAULT_LOCK_ENABLED = "on";
  function normalizeLockEnabled(v) {
    var s = String(v === undefined || v === null ? DEFAULT_LOCK_ENABLED : v).trim().toLowerCase();
    return (s === "off" || s === "false" || s === "0") ? "off" : "on";
  }
  var DEFAULT_COMBO_OPT_MODE = "classic";
  var COMBO_OPT_MODE_VALUES = ["classic", "smart", "free"];
  function normalizeComboOptMode(v) {
    var s = String(v === undefined || v === null ? DEFAULT_COMBO_OPT_MODE : v).trim().toLowerCase();
    return COMBO_OPT_MODE_VALUES.indexOf(s) >= 0 ? s : DEFAULT_COMBO_OPT_MODE;
  }
  function normalizeAutoLock(v) {
    var s = String(v === undefined || v === null ? DEFAULT_AUTO_LOCK : v).trim();
    if (!s || s === "off" || s === "false" || s === "0") return "off";
    return "on";
  }
  function normalizeLockStyle(v) {
    var s = String(v === undefined || v === null ? DEFAULT_LOCK_STYLE : v).trim();
    return LOCK_STYLE_VALUES.indexOf(s) >= 0 ? s : DEFAULT_LOCK_STYLE;
  }
  function normalizeLockScale(v) {
    var n = Number(v);
    if (!isFinite(n)) return DEFAULT_LOCK_SCALE;
    if (n < 50) n = 50;
    if (n > 150) n = 150;
    return String(Math.round(n / 5) * 5);
  }
  function normalizeLockOpacity(v) {
    var n = Number(v);
    if (!isFinite(n)) return DEFAULT_LOCK_OPACITY;
    if (n < 0) n = 0;
    if (n > 100) n = 100;
    return String(Math.round(n / 5) * 5);
  }
  function normalizeLockKey(v) {
    var s = (v != null) ? String(v).trim() : "";
    return s || DEFAULT_LOCK_KEY;
  }
  function normalizeLockVisKey(v) {
    var s = (v != null) ? String(v).trim() : "";
    return s || DEFAULT_LOCK_VIS_KEY;
  }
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
  function normalizeLockRedDist(v) {
    var n = Number(v);
    if (!isFinite(n)) return DEFAULT_LOCK_RED_DIST;
    if (n < 6) n = 6;
    if (n > 20) n = 20;
    return String(Math.round(n));
  }
  function normalizeSquadSize(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < MIN_SQUAD_SIZE) return DEFAULT_SQUAD_SIZE;
    if (n > MAX_SQUAD_SIZE) return MAX_SQUAD_SIZE;
    return n;
  }
  var LEGACY_SCHEME_KEYS = {
    alt1234: ["Alpha1", "Alpha2", "Alpha3", "Alpha4"],
    num14: ["Keypad1", "Keypad2", "Keypad3", "Keypad4"],
    f14: ["F1", "F2", "F3", "F4"],
    zxcv: ["Z", "X", "C", "V"]
  };

  function log(m) {
    try { cs.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " settings: " + m + "\n"); } catch (e) { }
  }
  function readCfgObj() {
    try {
      if (!cs.System || !cs.System.IO || !cs.System.IO.File) return null;
      if (!cs.System.IO.File.Exists(CFG_PATH)) return null;
      var txt = cs.System.IO.File.ReadAllText(CFG_PATH);
      return txt ? JSON.parse(String(txt)) : null;
    } catch (e) { return null; }
  }
  function writeCfgObj(o) {
    try {
      var IO = cs.System && cs.System.IO;
      if (!IO || !IO.File) return 0;
      if (IO.Directory && typeof IO.Directory.CreateDirectory === "function") {
        var s = String(CFG_PATH).replace(/\\/g, "/");
        var idx = s.lastIndexOf("/");
        if (idx > 0) IO.Directory.CreateDirectory(s.slice(0, idx));
      }
      var txt = JSON.stringify(o);
      var enc = (cs.System.Text && cs.System.Text.UTF8Encoding) ? new cs.System.Text.UTF8Encoding(false) : null;
      if (enc) IO.File.WriteAllText(CFG_PATH, txt, enc);
      else IO.File.WriteAllText(CFG_PATH, txt);
      return 1;
    } catch (e) { log("writeCfg EXC " + e); return 0; }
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
      try { arr = JSON.parse(arr); } catch (eJ) { arr = null; }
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

  function activeSlotNum() {
    try {
      if (typeof G.__lsSquad_getActiveSlot === "function") {
        var s0 = Number(G.__lsSquad_getActiveSlot());
        if (isFinite(s0) && s0 > 0) return Math.floor(s0);
      }
    } catch (e0) { }
    try {
      var AE = require("Archive/ArchiveEnv");
      var A = AE && (AE.default || AE.ArchiveEnv || AE);
      if (A && A.ActiveSlot != null) {
        var s1 = Number(A.ActiveSlot);
        if (isFinite(s1) && s1 > 0) return Math.floor(s1);
      }
    } catch (e1) { }
    return 0;
  }
  function activeSlotKey() {
    var s = activeSlotNum();
    return s > 0 ? ("slot:" + s) : "default";
  }

  function getCache() {
    var cache = G.__lsSquadOptsCache;
    if (!cache) {
      var o = readCfgObj() || {};
      var sk = o.squadKeys ? String(o.squadKeys) : "alt1234";
      var hasExplicitKeys = Array.isArray(o.customKeys) && o.customKeys.length >= 4;
      var sss = {}, sjm = {};
      if (o.slotSquadSizes && typeof o.slotSquadSizes === "object") {
        var ssk = Object.keys(o.slotSquadSizes);
        for (var si = 0; si < ssk.length; si++) sss[ssk[si]] = normalizeSquadSize(o.slotSquadSizes[ssk[si]]);
      }
      if (o.slotJointMults && typeof o.slotJointMults === "object") {
        var smk = Object.keys(o.slotJointMults);
        for (var mi = 0; mi < smk.length; mi++) sjm[smk[mi]] = normalizeJointMult(o.slotJointMults[smk[mi]]);
      }
      var pp0 = resolvePrefixPair(o.tagPrefixKey, o.assistPrefixKey);
      cache = G.__lsSquadOptsCache = {
        squadKeys: sk,
        customKeys: normalizeCustomKeys(hasExplicitKeys ? o.customKeys : null, sk),
        customKeysExplicit: hasExplicitKeys,
        tagPrefixKey: pp0.tag,
        assistPrefixKey: pp0.assist,
        spawnPhaseDur: normalizeSpawnPhaseDur(o.spawnPhaseDur),
        tagCd: normalizeCdSec(o.tagCd, DEFAULT_TAG_CD),
        assistCd: normalizeCdSec(o.assistCd, DEFAULT_ASSIST_CD),
        tagSlow: (String(o.tagSlow) === "on") ? "on" : "off",
        tagOpt: (String(o.tagOpt) === "on") ? "on" : "off",
        assistOpt: (String(o.assistOpt) === "on") ? "on" : "off",
        comboOptMode: normalizeComboOptMode(o.comboOptMode),
        quickSell: (String(o.quickSell) === "on") ? "on" : "off",
        autoSellFullPot: (String(o.autoSellFullPot) === "on") ? "on" : "off",
        autoSellStrategy: (String(o.autoSellStrategy) === "on") ? "on" : "off",
        masterMode: (String(o.masterMode) === "on") ? "on" : "off",
        skipHold: (String(o.skipHold) === "on") ? "on" : "off",
        jointMult: normalizeJointMult(o.jointMult),
        squadSize: normalizeSquadSize(o.squadSize),
        slotSquadSizes: sss,
        slotJointMults: sjm,
        squadHud: (String(o.squadHud) === "off") ? "off" : "on",
        lockOpacity: normalizeLockOpacity(o.lockOpacity),
        lockScale: normalizeLockScale(o.lockScale),
        lockStyle: normalizeLockStyle(o.lockStyle),
        lockKey: normalizeLockKey(o.lockKey),
        lockVisKey: normalizeLockVisKey(o.lockVisKey),
        lockRedDist: normalizeLockRedDist(o.lockRedDist),
        autoLock: normalizeAutoLock(o.autoLock),
        lockEnabled: normalizeLockEnabled(o.lockEnabled)
      };
    } else if (!G.__lsSettingsOptsHydrated) {
      /* Always hydrate EVERY setting from disk once, even if target.js/targetui.js/squad.js created the cache object first */
      var o2 = readCfgObj() || {};
      var sk2 = cache.squadKeys || (o2.squadKeys ? String(o2.squadKeys) : "alt1234");
      var hasExp2 = Array.isArray(o2.customKeys) && o2.customKeys.length >= 4;
      if (cache.squadKeys === undefined) cache.squadKeys = sk2;
      if (cache.customKeys === undefined || (!cache.customKeysExplicit && hasExp2)) {
        cache.customKeys = normalizeCustomKeys(hasExp2 ? o2.customKeys : null, sk2);
        cache.customKeysExplicit = hasExp2;
      }
      if (cache.tagSlow === undefined) cache.tagSlow = (String(o2.tagSlow) === "on") ? "on" : "off";
      if (cache.tagOpt === undefined) cache.tagOpt = (String(o2.tagOpt) === "on") ? "on" : "off";
      if (cache.assistOpt === undefined) cache.assistOpt = (String(o2.assistOpt) === "on") ? "on" : "off";
      if (cache.comboOptMode === undefined) cache.comboOptMode = normalizeComboOptMode(o2.comboOptMode);
      if (cache.quickSell === undefined) cache.quickSell = (String(o2.quickSell) === "on") ? "on" : "off";
      if (cache.autoSellFullPot === undefined) cache.autoSellFullPot = (String(o2.autoSellFullPot) === "on") ? "on" : "off";
      if (cache.autoSellStrategy === undefined) cache.autoSellStrategy = (String(o2.autoSellStrategy) === "on") ? "on" : "off";
      if (cache.masterMode === undefined) cache.masterMode = (String(o2.masterMode) === "on") ? "on" : "off";
      if (cache.skipHold === undefined) cache.skipHold = (String(o2.skipHold) === "on") ? "on" : "off";
      if (cache.squadHud === undefined) cache.squadHud = (String(o2.squadHud) === "off") ? "off" : "on";
      if (cache.jointMult == null) cache.jointMult = normalizeJointMult(o2.jointMult);
      if (cache.squadSize == null) cache.squadSize = normalizeSquadSize(o2.squadSize);
      if (!cache.slotSquadSizes || typeof cache.slotSquadSizes !== "object") cache.slotSquadSizes = {};
      if (o2.slotSquadSizes && typeof o2.slotSquadSizes === "object") {
        var ssk2 = Object.keys(o2.slotSquadSizes);
        for (var si2 = 0; si2 < ssk2.length; si2++) {
          if (cache.slotSquadSizes[ssk2[si2]] == null) cache.slotSquadSizes[ssk2[si2]] = normalizeSquadSize(o2.slotSquadSizes[ssk2[si2]]);
        }
      }
      if (!cache.slotJointMults || typeof cache.slotJointMults !== "object") cache.slotJointMults = {};
      if (o2.slotJointMults && typeof o2.slotJointMults === "object") {
        var smk2 = Object.keys(o2.slotJointMults);
        for (var mi2 = 0; mi2 < smk2.length; mi2++) {
          if (cache.slotJointMults[smk2[mi2]] == null) cache.slotJointMults[smk2[mi2]] = normalizeJointMult(o2.slotJointMults[smk2[mi2]]);
        }
      }
      if (cache.lockOpacity === undefined) cache.lockOpacity = normalizeLockOpacity(o2.lockOpacity);
      if (cache.lockScale === undefined) cache.lockScale = normalizeLockScale(o2.lockScale);
      if (cache.lockStyle === undefined) cache.lockStyle = normalizeLockStyle(o2.lockStyle);
      if (cache.lockKey === undefined) cache.lockKey = normalizeLockKey(o2.lockKey);
      if (cache.lockVisKey === undefined) cache.lockVisKey = normalizeLockVisKey(o2.lockVisKey);
      if (cache.lockRedDist === undefined) cache.lockRedDist = normalizeLockRedDist(o2.lockRedDist);
      if (cache.autoLock === undefined) cache.autoLock = normalizeAutoLock(o2.autoLock);
      if (cache.lockEnabled === undefined) cache.lockEnabled = normalizeLockEnabled(o2.lockEnabled);
      if (cache.spawnPhaseDur === undefined) cache.spawnPhaseDur = normalizeSpawnPhaseDur(o2.spawnPhaseDur);
      if (cache.tagCd === undefined) cache.tagCd = normalizeCdSec(o2.tagCd, DEFAULT_TAG_CD);
      if (cache.assistCd === undefined) cache.assistCd = normalizeCdSec(o2.assistCd, DEFAULT_ASSIST_CD);
      var pp2 = resolvePrefixPair(
        cache.tagPrefixKey !== undefined ? cache.tagPrefixKey : o2.tagPrefixKey,
        cache.assistPrefixKey !== undefined ? cache.assistPrefixKey : o2.assistPrefixKey
      );
      cache.tagPrefixKey = pp2.tag;
      cache.assistPrefixKey = pp2.assist;
      G.__lsSettingsOptsHydrated = 1;
    } else {
      if (!cache.slotSquadSizes || typeof cache.slotSquadSizes !== "object") cache.slotSquadSizes = {};
      if (!cache.slotJointMults || typeof cache.slotJointMults !== "object") cache.slotJointMults = {};
      if (!Array.isArray(cache.customKeys) || cache.customKeys.length < MAX_SQUAD_SIZE) {
        cache.customKeys = normalizeCustomKeys(cache.customKeys, cache.squadKeys);
      }
    }
    G.__lsSettingsOptsHydrated = 1;
    return cache;
  }
  function getOpt(key) {
    if (typeof G.__lsSquad_getOpt === "function" && (key === "squadSize" || key === "jointMult")) {
      return G.__lsSquad_getOpt(key);
    }
    var cache = getCache();
    if (key === "squadSize") {
      var sk = activeSlotKey();
      return (cache.slotSquadSizes && cache.slotSquadSizes[sk] != null) ? normalizeSquadSize(cache.slotSquadSizes[sk]) : DEFAULT_SQUAD_SIZE;
    }
    if (key === "jointMult") {
      var sk2 = activeSlotKey();
      return (cache.slotJointMults && cache.slotJointMults[sk2] != null) ? normalizeJointMult(cache.slotJointMults[sk2]) : normalizeJointMult(cache.jointMult);
    }
    return cache[key];
  }
  function getDisplayOpt(key) {
    if (!isOutOfBattle() && (key === "squadSize" || key === "jointMult")) {
      try {
        if (typeof G.__lsSquad_getRunInfo === "function") {
          var ri = G.__lsSquad_getRunInfo();
          if (ri) {
            if (key === "squadSize" && ri.runSquadSize >= MIN_SQUAD_SIZE && ri.runSquadSize <= MAX_SQUAD_SIZE) return ri.runSquadSize;
            if (key === "jointMult" && ri.runJointMult >= 1 && ri.runJointMult <= 10) return ri.runJointMult;
          }
        }
      } catch (eRi) { }
      if (key === "squadSize") {
        try {
          var st = G.__lsSquad && G.__lsSquad.state;
          if (st && Array.isArray(st.members) && st.members.length >= MIN_SQUAD_SIZE && st.members.length <= MAX_SQUAD_SIZE) return st.members.length;
        } catch (eSt) { }
      }
    }
    return getOpt(key);
  }
  function setOpt(key, val) {
    if (!key) return;
    if (typeof G.__lsSquad_setOpt === "function") {
      G.__lsSquad_setOpt(key, val, "settings");
      return;
    }
    var cache = getCache();
    var cur = readCfgObj() || {};
    var slot = activeSlotNum();
    var sk = slot > 0 ? ("slot:" + slot) : "default";
    if (key === "jointMult") {
      var jm = normalizeJointMult(val);
      if (slot > 0) {
        cache.slotJointMults[sk] = jm;
        if (!cur.slotJointMults || typeof cur.slotJointMults !== "object") cur.slotJointMults = {};
        cur.slotJointMults[sk] = jm;
      } else {
        cache.jointMult = jm;
        cur.jointMult = jm;
      }
    } else if (key === "squadSize") {
      var ss = normalizeSquadSize(val);
      if (slot > 0) {
        cache.slotSquadSizes[sk] = ss;
        if (!cur.slotSquadSizes || typeof cur.slotSquadSizes !== "object") cur.slotSquadSizes = {};
        cur.slotSquadSizes[sk] = ss;
      } else {
        cache.squadSize = ss;
        cur.squadSize = ss;
      }
    } else if (key === "customKeys") {
      var ck = normalizeCustomKeys(val, cache.squadKeys);
      cache.customKeys = ck;
      cache.customKeysExplicit = true;
      cur.customKeys = ck;
    } else if (key === "spawnPhaseDur") {
      var spd = normalizeSpawnPhaseDur(val);
      cache.spawnPhaseDur = spd;
      cur.spawnPhaseDur = spd;
    } else if (key === "tagCd") {
      var tcd = normalizeCdSec(val, DEFAULT_TAG_CD);
      cache.tagCd = tcd;
      cur.tagCd = tcd;
    } else if (key === "assistCd") {
      var acd = normalizeCdSec(val, DEFAULT_ASSIST_CD);
      cache.assistCd = acd;
      cur.assistCd = acd;
    } else if (key === "squadHud") {
      var sh = (val === "off" || val === false || val === "0") ? "off" : "on";
      cache.squadHud = sh;
      cur.squadHud = sh;
    } else if (key === "tagSlow") {
      var ts = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.tagSlow = ts;
      cur.tagSlow = ts;
    } else if (key === "tagOpt") {
      var to = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.tagOpt = to;
      cur.tagOpt = to;
    } else if (key === "assistOpt") {
      var ao = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.assistOpt = ao;
      cur.assistOpt = ao;
    } else if (key === "comboOptMode") {
      var cm = normalizeComboOptMode(val);
      cache.comboOptMode = cm;
      cur.comboOptMode = cm;
    } else if (key === "quickSell") {
      var qs = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.quickSell = qs;
      cur.quickSell = qs;
    } else if (key === "autoSellFullPot") {
      var asfp = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.autoSellFullPot = asfp;
      cur.autoSellFullPot = asfp;
    } else if (key === "autoSellStrategy") {
      var ass = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.autoSellStrategy = ass;
      cur.autoSellStrategy = ass;
    } else if (key === "masterMode") {
      if (!isOutOfBattle()) return false;
      var mm = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.masterMode = mm;
      cur.masterMode = mm;
    } else if (key === "skipHold") {
      var skh = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.skipHold = skh;
      cur.skipHold = skh;
    } else if (key === "lockOpacity") {
      var lo = normalizeLockOpacity(val);
      cache.lockOpacity = lo;
      cur.lockOpacity = lo;
    } else if (key === "lockScale") {
      var ls = normalizeLockScale(val);
      cache.lockScale = ls;
      cur.lockScale = ls;
    } else if (key === "lockStyle") {
      var lsty = normalizeLockStyle(val);
      cache.lockStyle = lsty;
      cur.lockStyle = lsty;
    } else if (key === "lockKey") {
      var lk = normalizeLockKey(val);
      cache.lockKey = lk;
      cur.lockKey = lk;
    } else if (key === "lockVisKey") {
      var lvk = normalizeLockVisKey(val);
      cache.lockVisKey = lvk;
      cur.lockVisKey = lvk;
    } else if (key === "tagPrefixKey" || key === "assistPrefixKey") {
      var fbP = (key === "tagPrefixKey") ? DEFAULT_TAG_PREFIX : DEFAULT_ASSIST_PREFIX;
      var otherK = (key === "tagPrefixKey") ? "assistPrefixKey" : "tagPrefixKey";
      var otherFb = (key === "tagPrefixKey") ? DEFAULT_ASSIST_PREFIX : DEFAULT_TAG_PREFIX;
      var nv = normalizePrefixKey(val, fbP);
      var ov = normalizePrefixKey(cache[otherK], otherFb);
      if (nv !== "disabled" && ov !== "disabled" && nv.toLowerCase() === ov.toLowerCase()) {
        log("opt conflict rejected " + key + "=" + nv + " == " + otherK);
        return false;
      }
      cache[key] = nv;
      cur[key] = nv;
    } else if (key === "lockRedDist") {
      var ld = normalizeLockRedDist(val);
      cache.lockRedDist = ld;
      cur.lockRedDist = ld;
    } else if (key === "autoLock") {
      var al = normalizeAutoLock(val);
      cache.autoLock = al;
      cur.autoLock = al;
    } else if (key === "lockEnabled") {
      var le = normalizeLockEnabled(val);
      cache.lockEnabled = le;
      cur.lockEnabled = le;
    } else {
      cache[key] = String(val);
      cur[key] = String(val);
    }
    cur.updatedAt = new Date().toISOString();
    writeCfgObj(cur);
    log("opt " + key + " = " + (Array.isArray(cache[key]) ? JSON.stringify(cache[key]) : cache[key]));
  }

  function detectLang() {
    try {
      var U = (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) ? Util_1.U : null;
      var fn = (U && typeof U.GetLocale === "function") ? function (k) { return U.GetLocale(k); } : null;
      if (!fn) {
        var LM = cs && cs.Localization && cs.Localization.LocalizationManager && cs.Localization.LocalizationManager.Instance;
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

  function isZh() {
    var lg = detectLang();
    return lg === "chs" || lg === "cht";
  }

  function isOutOfBattle() {
    try {
      var bj = (typeof BattleJs_1 !== "undefined" && BattleJs_1 && BattleJs_1.default) ? BattleJs_1.default.Instance : null;
      if (bj) {
        var cls = "";
        try { cls = String(bj.BattleClassName || (bj.Battle && bj.Battle.BattleClassName) || ""); } catch (eC) { cls = ""; }
        if (cls && cls !== "BattleLobby" && cls !== "BattleConsoleLobby") return false;
      }
    } catch (eBj) { }
    try {
      var bbrMod = require("GamePlay/BattleBreedRun/BattleBreedRun");
      var bbr = bbrMod && bbrMod.BattleBreedRun ? bbrMod.BattleBreedRun.SilentInstance : null;
      if (bbr && bbr.enterData && bbr.enterData.dungeon) return false;
    } catch (eBbr) { }
    try {
      var bcrMod = require("GamePlay/BattleChanlenge/BattleChallengeRun");
      var bcrCls = bcrMod && (bcrMod.default || bcrMod);
      if (bcrCls && (bcrCls.s_instance || bcrCls.Instance)) return false;
    } catch (eBcr) { }
    try {
      var btrMod = require("GamePlay/BattleTryout/BattleTryoutRun");
      var btrCls = btrMod && (btrMod.default || btrMod);
      if (btrCls && (btrCls.s_instance || btrCls.Instance)) return false;
    } catch (eBtr) { }
    try {
      var btbrMod = require("GamePlay/BattleTeamBossRush/BattleTeamBossRushRun");
      var btbrCls = btbrMod && (btbrMod.default || btbrMod);
      if (btbrCls && (btbrCls.SilentInstance || btbrCls.s_instance || btbrCls.Instance)) return false;
    } catch (eBtbr) { }
    try {
      if ((G.__lsChallengeSquad && G.__lsChallengeSquad.active) || (G.__lsTryoutSquad && G.__lsTryoutSquad.active) || (G.__lsBossRushSquad && G.__lsBossRushSquad.active)) return false;
      var st = G.__lsSquad && G.__lsSquad.state;
      if (st && Array.isArray(st.members) && st.members.length > 0) return false;
    } catch (eSq) { }
    return true;
  }

  function formatMultVal(v) {
    var n = normalizeJointMult(v);
    return (Math.round(n * 100) % 100 === 0) ? String(n) : n.toFixed(2).replace(/0$/, "");
  }

  function formatKeyLabel(spec) {
    if (!spec) return "-";
    var parts = String(spec).split("+");
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var tk = parts[i].trim();
      if (!tk) continue;
      if (/^Alpha([0-9])$/.test(tk)) out.push(RegExp.$1);
      else if (/^Keypad([0-9])$/.test(tk)) out.push("Num" + RegExp.$1);
      else if (tk === "BackQuote") out.push("`");
      else if (tk === "LeftBracket") out.push("[");
      else if (tk === "RightBracket") out.push("]");
      else if (tk === "Backslash") out.push("\\");
      else if (tk === "Semicolon") out.push(";");
      else if (tk === "Quote") out.push("'");
      else if (tk === "Comma") out.push(",");
      else if (tk === "Period") out.push(".");
      else if (tk === "Slash") out.push("/");
      else if (tk === "UpArrow") out.push("Up");
      else if (tk === "DownArrow") out.push("Down");
      else if (tk === "LeftArrow") out.push("Left");
      else if (tk === "RightArrow") out.push("Right");
      else out.push(tk);
    }
    return out.join(" + ");
  }
  function formatPrefixLabel(val, meta) {
    var norm = normalizePrefixKey(val, "none");
    if (norm === "none") return meta.prefixNone;
    if (norm === "disabled") return meta.prefixDisabled;
    return formatKeyLabel(norm);
  }

  function metaTexts() {
    var lg = detectLang();
    if (lg === "chs") {
      return {
        tab: "\u8054\u5408",
        tabOpt: "\u4f18\u5316",
        tabLock: "\u9501\u5b9a",
        defaultSuffix: "\uff08\u9ed8\u8ba4\uff09",
        hiddenSuffix: "\uff08\u9690\u85cf\uff09",
        noLimitSuffix: "\uff08\u4e0d\u9650\uff09",
        multName: "\u8054\u5408\u500d\u7387",
        multHint: "\u8c03\u6574\u8054\u5408\u6a21\u5f0f\u4e0b\u7684\u654c\u4eba\u8840\u91cf\u3001\u623f\u95f4\u5012\u8ba1\u65f6\u3001\u5404\u7c7b\u5956\u52b1\u4e0e\u751f\u547d\u5408\u5242/\u989d\u5916\u65f6\u95f4\u500d\u7387\uff081~10\uff0c\u6b65\u957f 0.25\uff0c\u9ed8\u8ba4 4\uff09\u3002\u4ec5\u5141\u8bb8\u5728\u6218\u6597\u5916\u4fee\u6539\u3002",
        sizeName: "\u5c0f\u961f\u4eba\u6570",
        sizeHint: "\u8bbe\u7f6e\u65b0\u5f00\u5bf9\u5c40\u7684\u8054\u5408\u5c0f\u961f\u4eba\u6570\uff082~10\uff0c\u9ed8\u8ba4 4\uff09\u3002\u4ec5\u5141\u8bb8\u5728\u6218\u6597\u5916\u4fee\u6539\uff0c\u5df2\u8fdb\u884c\u4e2d\u7684\u5b58\u6863\u4fdd\u6301\u539f\u4eba\u6570\u4e0d\u53d8\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u9501\u5b9a)",
        hudName: "\u5de6\u4e0a\u89d2\u72b6\u6001UI",
        hudLabels: ["\u663e\u793a\uff08\u9ed8\u8ba4\uff09", "\u9690\u85cf"],
        hudHint: "\u63a7\u5236\u6218\u6597\u4e2d\u5de6\u4e0a\u89d2\u5c0f\u961f\u72b6\u6001\u9762\u677f\uff08\u5934\u50cf\u3001HP/MP \u6761\uff09\u7684\u663e\u793a\u4e0e\u9690\u85cf\uff0c\u4fee\u6539\u540e\u7acb\u5373\u751f\u6548\u3002",
        spawnPhaseName: "\u5165\u573a\u865a\u5316\u65f6\u957f",
        spawnPhaseHint: "\u4efb\u610f\u89d2\u8272\u7a81\u7136\u51fa\u73b0\u5728\u573a\u4e0a\u65f6\u7684\u865a\u5316+\u65e0\u654c\u95ea\u907f\u6301\u7eed\u65f6\u95f4\uff080.00~0.60 s\uff0c\u6b65\u957f 0.05 s\uff0c\u9ed8\u8ba4 0.15 s\uff09\u30020 \u4e3a\u5173\u95ed\uff0c\u7acb\u5373\u751f\u6548\u3002",
        tagCdName: "\u5207\u4eba\u51b7\u5374",
        tagCdHint: "\u5168\u89d2\u8272\u901a\u7528\u7684\u5207\u4eba\u51b7\u5374\u65f6\u95f4\uff080~5 s\uff0c\u6b65\u957f 0.25 s\uff0c\u9ed8\u8ba4 1 s\uff09\uff0c\u5207\u4eba\u540e\u7acb\u5373\u5f00\u59cb\u8ba1\u65f6\uff0c\u7acb\u5373\u751f\u6548\u3002",
        assistCdName: "\u63f4\u62a4\u51b7\u5374",
        assistCdHint: "\u5404\u89d2\u8272\u72ec\u7acb\u7684\u63f4\u62a4\u51b7\u5374\u65f6\u95f4\uff080~5 s\uff0c\u6b65\u957f 0.25 s\uff0c\u9ed8\u8ba4 1 s\uff09\uff0c\u63f4\u62a4\u6d88\u5931\u6216\u88ab\u5207\u4eba\u63a5\u7ba1\u540e\u5f00\u59cb\u8ba1\u65f6\u3002\u89d2\u8272\u5728\u573a\u672a\u6d88\u5931\u65f6\u518d\u6309\u63f4\u62a4\u65e0\u6548\uff08\u5373\u4f7f\u8bbe\u4e3a 0\uff09\u3002",
        slowName: "\u5207\u4eba\u6162\u52a8\u4f5c",
        slowLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        slowHint: "\u624b\u52a8\u5207\u6362\u89d2\u8272\u5165\u573a\u65f6\u89e6\u53d1\u77ed\u6682\u5b50\u5f39\u65f6\u95f4\u6162\u52a8\u4f5c\uff0c\u6301\u7eed\u65f6\u95f4\u8ddf\u968f\u300c\u5165\u573a\u865a\u5316\u65f6\u957f\u300d\uff080 \u65f6\u4e0d\u89e6\u53d1\uff09\uff0c\u65b9\u4fbf\u89c2\u5bdf\u4e0e\u63a5\u62db\u3002",
        tagOptName: "\u5207\u4eba\u4f18\u5316",
        tagOptLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        tagOptHint: "\u5f00\u542f\u540e\uff0c\u5207\u4eba\u79bb\u573a\u7684\u6b8b\u7559\u89d2\u8272\u5c06\u81ea\u52a8\u8865\u5168\u652f\u6301\u7684\u84c4\u529b\u3001\u6f5c\u80fd\u76f4\u63a5\u6d3e\u751f\u94fe\uff08\u542b\u65b9\u5411\u952e\u4e0e\u76ee\u6807\u9ad8\u4f4e\u5224\u5b9a\uff09\u4e0e\u5927\u62db\u540e\u7eed\uff0c\u7acb\u5373\u751f\u6548\u3002",
        assistOptName: "\u63f4\u62a4\u4f18\u5316",
        assistOptLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        assistOptHint: "\u5f00\u542f\u540e\uff0c\u63f4\u62a4\u89d2\u8272\u5728\u51b2\u523a\u666e\u653b\u540e\u5c06\u7ee7\u7eed\u8854\u63a5\u5e76\u6253\u5b8c\u4e00\u5957\u5b8c\u6574\u666e\u653b\u8fde\u6bb5\uff08\u542b\u6843\u513f\u5361\u53614\u722a\u3001\u7434\u6069\u6536\u5200\u3001\u76f4\u4eba\u95ea\u907f\u7b49\u5361\u70b9\u5f3a\u5316\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        comboOptModeName: "\u8fde\u643a\u4f18\u5316",
        comboOptModeLabels: ["\u7ecf\u5178\uff08\u9ed8\u8ba4\uff09", "\u667a\u80fd\uff08\u5f00\u53d1\u4e2d\uff09", "\u81ea\u7531\uff08\u5f00\u53d1\u4e2d\uff09"],
        comboOptModeHint: "\u9009\u62e9\u8fde\u643a\u4f18\u5316\u6a21\u5f0f\uff1a\u7ecf\u5178\uff08\u9ed8\u8ba4\uff0c\u6309\u9884\u8bbe\u6d3e\u751f\u4e0e\u5f00\u5173\u6267\u884c\uff09\u3001\u667a\u80fd\uff08\u5f00\u53d1\u4e2d\uff0c\u540e\u7eed\u63a5\u5165\u6001\u52bf\u611f\u77e5\u4e0e\u6548\u7528\u8bc4\u5206 AI\uff0c\u5f53\u524d\u6682\u6309\u7ecf\u5178\u8fd0\u884c\uff09\u6216\u81ea\u7531\uff08\u5f00\u53d1\u4e2d\uff0c\u5f53\u524d\u6682\u6309\u7ecf\u5178\u8fd0\u884c\uff09\u3002\u7acb\u5373\u751f\u6548\u3002",
        quickSellName: "\u7b80\u5316\u51fa\u552e\u786e\u8ba4",
        quickSellLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        quickSellHint: "\u5f00\u542f\u540e\uff0c\u51fa\u552e/\u653e\u5f03\u6f5c\u80fd\u4e0e\u7b56\u7565\u65f6\u65e0\u9700\u957f\u6309\uff0c\u4e5f\u514d\u9664\u4e8c\u6b21\u786e\u8ba4\u5f39\u7a97\uff0c\u7acb\u5373\u751f\u6548\u3002",
        autoSellFullPotName: "\u6ee1\u6f5c\u81ea\u52a8\u51fa\u552e",
        autoSellFullPotLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        autoSellFullPotHint: "\u5f00\u542f\u540e\uff0c\u89d2\u8272\u6ee1\u6f5c\u65f6\u83b7\u5f97\u7684\u591a\u4f59\u589e\u4f24\u6f5c\u80fd\u5c06\u81ea\u52a8\u51fa\u552e\uff0c\u65e0\u9700\u989d\u5916\u786e\u8ba4\uff0c\u7acb\u5373\u751f\u6548\u3002",
        autoSellStrategyName: "\u81ea\u52a8\u51fa\u552e\u7b56\u7565",
        autoSellStrategyLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        autoSellStrategyHint: "\u5f00\u542f\u540e\uff0c\u81ea\u52a8\u51fa\u552e\u83b7\u5f97\u7684\u65b0\u7b56\u7565\u4e0e\u7b56\u7565\u5347\u54c1\uff08\u9ed1\u5e02\u83b7\u5f97\u7684\u7b56\u7565\u9664\u5916\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        masterModeName: "\u5927\u5e08\u6a21\u5f0f",
        masterModeLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        masterModeHint: "\u4ec5\u5141\u8bb8\u5728\u6218\u6597\u5916\u5207\u6362\u3002\u5f00\u542f\u540e\uff0c\u8fdb\u5165\u8054\u5408\u8089\u9e3d\u5373\u83b7\u5f97\u5168\u975e\u589e\u4f24\u6f5c\u80fd\uff0c\u5f00\u5c40\u65f6\u5927\u5e45\u63d0\u5347 HP/MP \u4e0a\u9650\uff08\u65e0\u89c6\u5c40\u5916\u6210\u957f\u4e0e\u610f\u8bc6\u7ed3\u6676\uff09\uff0c\u5e76\u6309\u8fdb\u5ea6\u65bd\u52a0\u52a8\u6001\u51cf\u653b\u5e73\u8861\u3002",
        skipHoldName: "\u8df3\u8fc7\u5176\u4ed6\u957f\u6309",
        skipHoldLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        skipHoldHint: "\u5f00\u542f\u540e\uff0c\u5728\u5404\u4e2a\u6a21\u5f0f\u4e2d\u9009\u5b8c\u89d2\u8272/\u6570\u636e\u4f53\u540e\u7684\u786e\u8ba4\u51fa\u51fb\u7b49\u957f\u6309\u6309\u94ae\u5747\u7f29\u77ed\u4e3a\u6781\u77ed\u957f\u6309\u5373\u53ef\u89e6\u53d1\uff08\u4e0d\u542b\u5220\u9664\u4e0e\u89e3\u9501\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockEnabledName: "\u9501\u5b9a\u7cfb\u7edf",
        lockEnabledLabels: ["\u5f00\u542f\uff08\u9ed8\u8ba4\uff09", "\u5173\u95ed"],
        lockEnabledHint: "\u7528\u4e8e\u4e3a\u5207\u5165\u8ffd\u51fb\u3001\u63f4\u62a4\u4e0e\u8fde\u643a\u4f18\u5316\u63d0\u4f9b\u7edf\u4e00\u7684\u76ee\u6807\u53c2\u8003\u3002\u7ea2\u9501\uff1a\u8ddd\u79bb\u5185\u4e14\u65e0\u963b\u6321\uff1b\u7eff\u9501\uff1a\u8d85\u51fa\u8ddd\u79bb\uff1b\u9ec4\u9501\uff1a\u89c6\u7ebf\u53d7\u963b\u6216\u4e0d\u53ef\u8fbe\uff1b\u65e0\u9501\uff1a\u672a\u9501\u5b9a\u4efb\u4f55\u654c\u4eba\u3002\u5173\u95ed\u540e\u9ed8\u8ba4\u4e3a\u65e0\u9501\uff0c\u201c\u4f18\u5316\u201d\u5185\u5bb9\u53ef\u90e8\u5206\u751f\u6548\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockStyleName: "\u9501\u5b9a\u56fe\u6807",
        lockStyleLabels: ["\u661f\u7ffc\uff08\u9ed8\u8ba4\uff09", "\u6b63\u4e09\u89d2\uff08\u4e0b\u65b9\uff09", "\u5012\u4e09\u89d2\uff08\u4e0a\u65b9\uff09"],
        lockStyleHint: "\u9009\u62e9\u9501\u5b9a\u6807\u8bb0\u6837\u5f0f\uff1a\u661f\u7ffc\u3001\u6b63\u4e09\u89d2\u6216\u5012\u4e09\u89d2\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockScaleName: "\u9501\u6807\u5927\u5c0f",
        lockScaleHint: "\u62d6\u52a8\u8c03\u6574\u9501\u5b9a\u6807\u8bb0\u7f29\u653e\u6bd4\u4f8b\uff0850%~150%\uff0c\u6b65\u957f 5%\uff0c\u9ed8\u8ba4 100%\uff09\uff0c\u9002\u7528\u4e8e\u6240\u6709\u56fe\u6807\u6837\u5f0f\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockOpacityName: "\u9501\u5b9a\u6807\u8bb0\u53ef\u89c1\u5ea6",
        lockOpacityHint: "\u62d6\u52a8\u8c03\u6574\u624b\u52a8\u9501\u5b9a\u51c6\u661f\u7684\u4e0d\u900f\u660e\u5ea6\uff080%~100%\uff0c\u6b65\u957f 5%\uff0c\u9ed8\u8ba4 100%\uff09\uff0c0% \u4fdd\u7559\u9501\u5b9a\u903b\u8f91\u4f46\u9690\u85cf\u6807\u8bb0\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockRedDistName: "\u7ea2\u9501\u8ddd\u79bb",
        lockRedDistHint: "\u62d6\u52a8\u8c03\u6574\u7ea2\u9501\u8ddd\u79bb\u4e0a\u9650\uff086~20 m\uff0c\u6b65\u957f 1 m\uff0c\u9ed8\u8ba4 12 m\uff09\u3002\u8ddd\u79bb\u5185\u4e14\u65e0\u969c\u788d\u7269\u963b\u6321\u65f6\u4e3a\u7ea2\u9501\uff0c\u8d85\u51fa\u5219\u4e3a\u7eff\u9501\u3002\u8fc7\u5927\u7684\u7ea2\u9501\u8ddd\u79bb\u53ef\u80fd\u5bfc\u81f4\u8d85\u51fa\u5c4f\u5e55\u5916\u7684\u8ffd\u51fb\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockVisKeyName: "\u9501\u5b9a\u663e\u793a\u952e",
        lockVisKeyHint: "\u6682\u65f6\u663e\u793a\u6216\u9690\u85cf\u9501\u5b9a\u56fe\u6807\uff0c\u4e0d\u6539\u53d8\u53ef\u89c1\u5ea6\u8bbe\u7f6e\u4e0e\u9501\u5b9a\u72b6\u6001\uff08\u9ed8\u8ba4 R\uff09\u3002\u70b9\u51fb\u53f3\u4fa7\u6309\u952e\u6846\u540e\u6309\u4e0b\u65b0\u6309\u952e\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        tagPrefixName: "\u5207\u4eba\u524d\u7f6e\u952e",
        tagPrefixHint: "\u914d\u5408\u5e8f\u53f7\u952e\u89e6\u53d1\u300c\u5207\u4eba\u300d\uff08\u9ed8\u8ba4\u300c\u65e0\u300d\uff09\u3002\u70b9\u51fb\u540e\u6309 Alt / Ctrl / Shift \u6216\u4efb\u610f\u952e\uff1bBackspace \u8bbe\u4e3a\u300c\u65e0\u300d\uff0cDelete \u8bbe\u4e3a\u300c\u7981\u7528\u300d\uff0cEsc \u53d6\u6d88\u3002\u4e0d\u53ef\u4e0e\u63f4\u62a4\u524d\u7f6e\u952e\u91cd\u590d\u3002",
        assistPrefixName: "\u63f4\u62a4\u524d\u7f6e\u952e",
        assistPrefixHint: "\u914d\u5408\u5e8f\u53f7\u952e\u53ec\u5524\u961f\u53cb\u6253\u300c\u63f4\u62a4\u300d\uff08\u9ed8\u8ba4 Alt\uff09\u3002\u70b9\u51fb\u540e\u6309 Alt / Ctrl / Shift \u6216\u4efb\u610f\u952e\uff1bBackspace \u8bbe\u4e3a\u300c\u65e0\u300d\uff0cDelete \u8bbe\u4e3a\u300c\u7981\u7528\u300d\uff0cEsc \u53d6\u6d88\u3002\u4e0d\u53ef\u4e0e\u5207\u4eba\u524d\u7f6e\u952e\u91cd\u590d\u3002",
        prefixNone: "\u65e0",
        prefixDisabled: "\u7981\u7528",
        prefixListening: "\u6309\u952e / BS:\u65e0 / Del:\u7981\u7528",
        prefixConflict: "\u5207\u4eba\u4e0e\u63f4\u62a4\u524d\u7f6e\u952e\u4e0d\u80fd\u5171\u7528\u540c\u4e00\u6309\u952e\uff08\u5305\u542b\u540c\u4e3a\u300c\u65e0\u300d\uff09\uff0c\u8bf7\u91cd\u65b0\u6309\u952e\u6216 Esc \u53d6\u6d88\u3002",
        autoLockName: "\u81ea\u52a8\u9501\u5b9a",
        autoLockLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        autoLockHint: "\u5f00\u542f\u540e\uff0c\u65e0\u9501\u5b9a\u76ee\u6807\u65f6\u6309\u300cBoss \u4f18\u5148 > \u7cbe\u82f1\u4f18\u5148 > \u7ea2\u9501\u4f18\u5148 > \u8fd1\u8ddd\u79bb\u4f18\u5148\u300d\u81ea\u52a8\u9501\u5b9a\u654c\u4eba\u3002\u671f\u95f4\u4ecd\u53ef\u624b\u52a8\u5207\u6362\uff1b\u65e0\u8bba\u81ea\u52a8\u6216\u624b\u52a8\uff0c\u4e00\u65e6\u9501\u5b9a\u5c06\u4fdd\u6301\u81f3\u76ee\u6807\u6b7b\u4ea1\u6216\u6d88\u5931\u540e\u624d\u81ea\u52a8\u6362\u4e0b\u4e00\u4e2a\u3002\u957f\u6309\u9501\u5b9a\u952e\u53ef\u5728\u672c\u623f\u95f4\u6682\u65f6\u53d6\u6d88\u3002",
        lockKeyName: "\u9501\u5b9a\u6807\u8bb0\u952e",
        lockKeyHint: "\u77ed\u6309\u9501\u5b9a / \u5207\u6362\u4e0b\u4e00\u4e2a\u53ef\u89c1\u654c\u4eba\uff0c\u957f\u6309\u53d6\u6d88\u9501\u5b9a\u3002\u70b9\u51fb\u53f3\u4fa7\u6309\u952e\u6846\u540e\u6309\u4e0b\u65b0\u6309\u952e\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyPrefix: "\u8054\u5408\u5e8f\u53f7\u952e ",
        keyHint: "\u914d\u5408\u4e0a\u65b9\u7684\u300c\u5207\u4eba/\u63f4\u62a4\u524d\u7f6e\u952e\u300d\u4f7f\u7528\u3002\u70b9\u51fb\u53f3\u4fa7\u6309\u952e\u6846\u540e\u6309\u4e0b\u5355\u4e2a\u6309\u952e\uff08\u652f\u6301\u9f20\u6807\u4fa7\u952e\uff09\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyListening: "\u8bf7\u6309\u952e... (Esc\u53d6\u6d88)",
        resetName: "\u6062\u590d\u8054\u5408\u9ed8\u8ba4\u8bbe\u7f6e",
        resetBtn: "\u6062\u590d\u9ed8\u8ba4",
        resetHint: "\u5c06\u8054\u5408\u500d\u7387\u3001\u5c0f\u961f\u4eba\u6570\u3001\u72b6\u6001UI\u3001\u524d\u7f6e\u952e\u4e0e\u5e8f\u53f7\u952e\u6062\u590d\u4e3a\u9ed8\u8ba4\u503c\u3002",
        resetOptName: "\u6062\u590d\u4f18\u5316\u9ed8\u8ba4\u8bbe\u7f6e",
        resetOptHint: "\u5c06\u5207\u4eba\u6162\u52a8\u4f5c\u3001\u4f18\u5316\u6a21\u5f0f\u3001\u7b80\u5316\u51fa\u552e\u786e\u8ba4\u3001\u6ee1\u6f5c\u81ea\u52a8\u51fa\u552e\u3001\u81ea\u52a8\u51fa\u552e\u7b56\u7565\u3001\u5927\u5e08\u6a21\u5f0f\u4e0e\u8df3\u8fc7\u5176\u4ed6\u957f\u6309\u6062\u590d\u4e3a\u9ed8\u8ba4\u503c\u3002",
        resetLockName: "\u6062\u590d\u9501\u5b9a\u9ed8\u8ba4\u8bbe\u7f6e",
        resetLockHint: "\u5c06\u9501\u5b9a\u7cfb\u7edf\u3001\u9501\u5b9a\u56fe\u6807\u3001\u9501\u6807\u5927\u5c0f\u3001\u53ef\u89c1\u5ea6\u3001\u7ea2\u9501\u8ddd\u79bb\u3001\u81ea\u52a8\u9501\u5b9a\u3001\u9501\u5b9a\u6807\u8bb0\u952e\u4e0e\u9501\u5b9a\u663e\u793a\u952e\u6062\u590d\u4e3a\u9ed8\u8ba4\u503c\u3002"
      };
    }
    if (lg === "cht") {
      return {
        tab: "\u806f\u5408",
        tabOpt: "\u512a\u5316",
        tabLock: "\u9396\u5b9a",
        defaultSuffix: "\uff08\u9810\u8a2d\uff09",
        hiddenSuffix: "\uff08\u96b1\u85cf\uff09",
        noLimitSuffix: "\uff08\u4e0d\u9650\uff09",
        multName: "\u806f\u5408\u500d\u7387",
        multHint: "\u8abf\u6574\u806f\u5408\u6a21\u5f0f\u4e0b\u7684\u6575\u4eba\u8840\u91cf\u3001\u623f\u9593\u5012\u6578\u3001\u5404\u985e\u734e\u52f5\u8207\u751f\u547d\u5408\u5291/\u984d\u5916\u6642\u9593\u500d\u7387\uff081~10\uff0c\u6b65\u9577 0.25\uff0c\u9810\u8a2d 4\uff09\u3002\u50c5\u5141\u8a31\u5728\u6230\u9b25\u5916\u4fee\u6539\u3002",
        sizeName: "\u5c0f\u968a\u4eba\u6578",
        sizeHint: "\u8a2d\u5b9a\u65b0\u958b\u5c0d\u5c40\u7684\u806f\u5408\u5c0f\u968a\u4eba\u6578\uff082~10\uff0c\u9810\u8a2d 4\uff09\u3002\u50c5\u5141\u8a31\u5728\u6230\u9b25\u5916\u4fee\u6539\uff0c\u5df2\u9032\u884c\u4e2d\u7684\u5b58\u6a94\u4fdd\u6301\u539f\u4eba\u6578\u4e0d\u8b8a\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u9396\u5b9a)",
        hudName: "\u5de6\u4e0a\u89d2\u72c0\u614bUI",
        hudLabels: ["\u986f\u793a\uff08\u9810\u8a2d\uff09", "\u96b1\u85cf"],
        hudHint: "\u63a7\u5236\u6230\u9b25\u4e2d\u5de6\u4e0a\u89d2\u5c0f\u968a\u72c0\u614b\u9762\u677f\uff08\u982d\u50cf\u3001HP/MP \u689d\uff09\u7684\u986f\u793a\u8207\u96b1\u85cf\uff0c\u4fee\u6539\u5f8c\u7acb\u5373\u751f\u6548\u3002",
        spawnPhaseName: "\u5165\u5834\u865b\u5316\u6642\u9577",
        spawnPhaseHint: "\u4efb\u610f\u89d2\u8272\u7a81\u7136\u51fa\u73fe\u5728\u5834\u4e0a\u6642\u7684\u865b\u5316+\u7121\u6575\u9583\u907f\u6301\u7e8c\u6642\u9593\uff080.00~0.60 s\uff0c\u6b65\u9577 0.05 s\uff0c\u9810\u8a2d 0.15 s\uff09\u30020 \u70ba\u95dc\u9589\uff0c\u7acb\u5373\u751f\u6548\u3002",
        tagCdName: "\u5207\u4eba\u51b7\u537b",
        tagCdHint: "\u5168\u89d2\u8272\u901a\u7528\u7684\u5207\u4eba\u51b7\u537b\u6642\u9593\uff080~5 s\uff0c\u6b65\u9577 0.25 s\uff0c\u9810\u8a2d 1 s\uff09\uff0c\u5207\u4eba\u5f8c\u7acb\u5373\u958b\u59cb\u8a08\u6642\u3002",
        assistCdName: "\u63f4\u8b77\u51b7\u537b",
        assistCdHint: "\u5404\u89d2\u8272\u7368\u7acb\u7684\u63f4\u8b77\u51b7\u537b\u6642\u9593\uff080~5 s\uff0c\u6b65\u9577 0.25 s\uff0c\u9810\u8a2d 1 s\uff09\uff0c\u63f4\u8b77\u6d88\u5931\u6216\u88ab\u5207\u4eba\u63a5\u7ba1\u5f8c\u958b\u59cb\u8a08\u6642\u3002",
        slowName: "\u5207\u4eba\u6162\u52d5\u4f5c",
        slowLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        slowHint: "\u624b\u52d5\u5207\u63db\u89d2\u8272\u5165\u5834\u6642\u89f8\u767c\u77ed\u66ab\u5b50\u5f48\u6642\u9593\u6162\u52d5\u4f5c\uff0c\u6301\u7e8c\u6642\u9593\u8ddf\u96a8\u300c\u5165\u5834\u865b\u5316\u6642\u9577\u300d\uff080 \u6642\u4e0d\u89f8\u767c\uff09\uff0c\u65b9\u4fbf\u89c0\u5bdf\u8207\u63a5\u62db\u3002",
        tagOptName: "\u5207\u4eba\u512a\u5316",
        tagOptLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        tagOptHint: "\u958b\u555f\u5f8c\uff0c\u5207\u4eba\u96e2\u5834\u7684\u6b98\u7559\u89d2\u8272\u5c07\u81ea\u52d5\u88dc\u5168\u652f\u63f4\u7684\u84c4\u529b\u3001\u6f5b\u80fd\u76f4\u63a5\u6d3e\u751f\u93c8\uff08\u542b\u65b9\u5411\u9375\u8207\u76ee\u6a19\u9ad8\u4f4e\u5224\u5b9a\uff09\u8207\u5927\u62db\u5f8c\u7e8c\uff0c\u7acb\u5373\u751f\u6548\u3002",
        assistOptName: "\u63f4\u8b77\u512a\u5316",
        assistOptLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        assistOptHint: "\u958b\u555f\u5f8c\uff0c\u63f4\u8b77\u89d2\u8272\u5728\u885d\u523a\u666e\u653b\u5f8c\u5c07\u7e7c\u7e8c\u929c\u63a5\u4e26\u6253\u5b8c\u4e00\u5957\u5b8c\u6574\u666e\u653b\u9023\u6bb5\uff08\u542b\u6843\u5152\u5361\u53614\u722a\u3001\u7434\u6069\u6536\u5200\u3001\u76f4\u4eba\u9583\u907f\u7b49\u5361\u9ede\u5f37\u5316\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        comboOptModeName: "\u9023\u651c\u512a\u5316",
        comboOptModeLabels: ["\u7d93\u5178\uff08\u9810\u8a2d\uff09", "\u667a\u6167\uff08\u958b\u767c\u4e2d\uff09", "\u81ea\u7531\uff08\u958b\u767c\u4e2d\uff09"],
        comboOptModeHint: "\u9078\u64c7\u9023\u651c\u512a\u5316\u6a21\u5f0f\uff1a\u7d93\u5178\uff08\u9810\u8a2d\uff09\u3001\u667a\u6167\uff08\u958b\u767c\u4e2d\uff0c\u76ee\u524d\u66ab\u6309\u7d93\u5178\u904b\u884c\uff09\u6216\u81ea\u7531\uff08\u958b\u767c\u4e2d\uff0c\u76ee\u524d\u66ab\u6309\u7d93\u5178\u904b\u884c\uff09\u3002\u7acb\u5373\u751f\u6548\u3002",
        quickSellName: "\u7c21\u5316\u51fa\u552e\u78ba\u8a8d",
        quickSellLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        quickSellHint: "\u958b\u555f\u5f8c\uff0c\u51fa\u552e/\u653e\u68c4\u6f5b\u80fd\u8207\u7b56\u7565\u6642\u7121\u9700\u9577\u6309\uff0c\u4e5f\u514d\u9664\u4e8c\u6b21\u78ba\u8a8d\u5f48\u7a97\uff0c\u7acb\u5373\u751f\u6548\u3002",
        autoSellFullPotName: "\u6eff\u6f5b\u81ea\u52d5\u51fa\u552e",
        autoSellFullPotLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        autoSellFullPotHint: "\u958b\u555f\u5f8c\uff0c\u89d2\u8272\u6eff\u6f5b\u6642\u7372\u5f97\u7684\u591a\u9918\u589e\u50b7\u6f5b\u80fd\u5c07\u81ea\u52d5\u51fa\u552e\uff0c\u7121\u9700\u984d\u5916\u78ba\u8a8d\uff0c\u7acb\u5373\u751f\u6548\u3002",
        autoSellStrategyName: "\u81ea\u52d5\u51fa\u552e\u7b56\u7565",
        autoSellStrategyLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        autoSellStrategyHint: "\u958b\u555f\u5f8c\uff0c\u81ea\u52d5\u51fa\u552e\u7372\u5f97\u7684\u65b0\u7b56\u7565\u8207\u7b56\u7565\u5347\u54c1\uff08\u9ed1\u5e02\u7372\u5f97\u7684\u7b56\u7565\u9664\u5916\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        masterModeName: "\u5927\u5e2b\u6a21\u5f0f",
        masterModeLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        masterModeHint: "\u50c5\u5141\u8a31\u5728\u6230\u9b25\u5916\u5207\u63db\u3002\u958b\u555f\u5f8c\uff0c\u9032\u5165\u806f\u5408\u8089\u9d3d\u5373\u7372\u5f97\u5168\u975e\u589e\u50b7\u6f5b\u80fd\uff0c\u958b\u5c40\u6642\u5927\u5e45\u63d0\u5347 HP/MP \u4e0a\u9650\uff08\u7121\u8996\u5c40\u5916\u6210\u9577\u8207\u610f\u8b58\u7d50\u6676\uff09\uff0c\u4e26\u4f9d\u9032\u5ea6\u65bd\u52a0\u52d5\u614b\u6e1b\u653b\u5e73\u8861\u3002",
        skipHoldName: "\u8df3\u904e\u5176\u4ed6\u9577\u6309",
        skipHoldLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        skipHoldHint: "\u958b\u555f\u5f8c\uff0c\u5728\u5404\u500b\u6a21\u5f0f\u4e2d\u9078\u5b8c\u89d2\u8272/\u6578\u64da\u9ad4\u5f8c\u7684\u78ba\u8a8d\u51fa\u64ca\u7b49\u9577\u6309\u6309\u9215\u5747\u7e2e\u77ed\u70ba\u6975\u77ed\u9577\u6309\u5373\u53ef\u89f8\u767c\uff08\u4e0d\u542b\u522a\u9664\u8207\u89e3\u9396\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockEnabledName: "\u9396\u5b9a\u7cfb\u7d71",
        lockEnabledLabels: ["\u958b\u555f\uff08\u9810\u8a2d\uff09", "\u95dc\u9589"],
        lockEnabledHint: "\u7528\u65bc\u70ba\u5207\u5165\u8ffd\u64ca\u3001\u63f4\u8b77\u8207\u9023\u651c\u512a\u5316\u63d0\u4f9b\u7d71\u4e00\u7684\u76ee\u6a19\u53c3\u8003\u3002\u7d05\u9396\uff1a\u8ddd\u96e2\u5167\u4e14\u7121\u963b\u64cb\uff1b\u7da0\u9396\uff1a\u8d85\u51fa\u8ddd\u96e2\uff1b\u9ec3\u9396\uff1a\u8996\u7dda\u53d7\u963b\u6216\u4e0d\u53ef\u9054\uff1b\u7121\u9396\uff1a\u672a\u9396\u5b9a\u4efb\u4f55\u6575\u4eba\u3002\u95dc\u9589\u5f8c\u9810\u8a2d\u70ba\u7121\u9396\uff0c\u300c\u512a\u5316\u300d\u5167\u5bb9\u53ef\u90e8\u5206\u751f\u6548\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockStyleName: "\u9396\u5b9a\u5716\u793a",
        lockStyleLabels: ["\u661f\u7ffc\uff08\u9810\u8a2d\uff09", "\u6b63\u4e09\u89d2\uff08\u4e0b\u65b9\uff09", "\u5012\u4e09\u89d2\uff08\u4e0a\u65b9\uff09"],
        lockStyleHint: "\u9078\u64c7\u9396\u5b9a\u6a19\u8a18\u6a23\u5f0f\uff1a\u661f\u7ffc\u3001\u6b63\u4e09\u89d2\u6216\u5012\u4e09\u89d2\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockScaleName: "\u9396\u6a19\u5927\u5c0f",
        lockScaleHint: "\u62d6\u52d5\u8abf\u6574\u9396\u5b9a\u6a19\u8a18\u7e2e\u653e\u6bd4\u4f8b\uff0850%~150%\uff0c\u6b65\u9577 5%\uff0c\u9810\u8a2d 100%\uff09\uff0c\u9069\u7528\u65bc\u6240\u6709\u5716\u793a\u6a23\u5f0f\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockOpacityName: "\u9396\u5b9a\u6a19\u8a18\u53ef\u898b\u5ea6",
        lockOpacityHint: "\u62d6\u52d5\u8abf\u6574\u624b\u52d5\u9396\u5b9a\u6e96\u661f\u7684\u4e0d\u900f\u660e\u5ea6\uff080%~100%\uff0c\u6b65\u9577 5%\uff0c\u9810\u8a2d 100%\uff09\uff0c0% \u4fdd\u7559\u9396\u5b9a\u908f\u8f2f\u4f46\u96b1\u85cf\u6a19\u8a18\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockRedDistName: "\u7d05\u9396\u8ddd\u96e2",
        lockRedDistHint: "\u62d6\u52d5\u8abf\u6574\u7d05\u9396\u8ddd\u96e2\u4e0a\u9650\uff086~20 m\uff0c\u6b65\u9577 1 m\uff0c\u9810\u8a2d 12 m\uff09\u3002\u8ddd\u96e2\u5167\u4e14\u7121\u969c\u7919\u7269\u6642\u70ba\u7d05\u9396\uff0c\u8d85\u51fa\u5247\u70ba\u7da0\u9396\u3002\u904e\u5927\u7684\u7d05\u9396\u8ddd\u96e2\u53ef\u80fd\u5c0e\u81f4\u8d85\u51fa\u87a2\u5e55\u5916\u7684\u8ffd\u64ca\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockVisKeyName: "\u9396\u5b9a\u986f\u793a\u9375",
        lockVisKeyHint: "\u66ab\u6642\u986f\u793a\u6216\u96b1\u85cf\u9396\u5b9a\u5716\u793a\uff0c\u4e0d\u6539\u8b8a\u53ef\u898b\u5ea6\u8a2d\u5b9a\u8207\u9396\u5b9a\u72c0\u614b\uff08\u9810\u8a2d R\uff09\u3002\u9ede\u64ca\u53f3\u5074\u6309\u9375\u6846\u5f8c\u6309\u4e0b\u65b0\u6309\u9375\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        tagPrefixName: "\u5207\u4eba\u524d\u7f6e\u9375",
        tagPrefixHint: "\u914d\u5408\u5e8f\u865f\u9375\u89f8\u767c\u300c\u5207\u4eba\u300d\uff08\u9810\u8a2d\u300c\u7121\u300d\uff09\u3002Alt/Ctrl/Shift \u6216\u4efb\u610f\u9375\uff1bBackspace \u8a2d\u70ba\u300c\u7121\u300d\uff0cDelete \u8a2d\u70ba\u300c\u7981\u7528\u300d\uff0cEsc \u53d6\u6d88\u3002",
        assistPrefixName: "\u63f4\u8b77\u524d\u7f6e\u9375",
        assistPrefixHint: "\u914d\u5408\u5e8f\u865f\u9375\u53ec\u559a\u968a\u53cb\u6253\u300c\u63f4\u8b77\u300d\uff08\u9810\u8a2d Alt\uff09\u3002Alt/Ctrl/Shift \u6216\u4efb\u610f\u9375\uff1bBackspace \u8a2d\u70ba\u300c\u7121\u300d\uff0cDelete \u8a2d\u70ba\u300c\u7981\u7528\u300d\uff0cEsc \u53d6\u6d88\u3002",
        prefixNone: "\u7121",
        prefixDisabled: "\u7981\u7528",
        prefixListening: "\u6309\u9375 / BS:\u7121 / Del:\u7981\u7528",
        prefixConflict: "\u5207\u4eba\u8207\u63f4\u8b77\u524d\u7f6e\u9375\u4e0d\u80fd\u5171\u7528\u540c\u4e00\u6309\u9375\uff0c\u8acb\u91cd\u65b0\u6309\u9375\u6216 Esc \u53d6\u6d88\u3002",
        autoLockName: "\u81ea\u52d5\u9396\u5b9a",
        autoLockLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        autoLockHint: "\u958b\u555f\u5f8c\uff0c\u7121\u9396\u5b9a\u76ee\u6a19\u6642\u6309\u300cBoss \u512a\u5148 > \u7cbe\u82f1\u512a\u5148 > \u7d05\u9396\u512a\u5148 > \u8fd1\u8ddd\u96e2\u512a\u5148\u300d\u81ea\u52d5\u9396\u5b9a\u6575\u4eba\u3002\u671f\u9593\u4ecd\u53ef\u624b\u52d5\u5207\u63db\uff1b\u7121\u8ad6\u81ea\u52d5\u6216\u624b\u52d5\uff0c\u4e00\u65e6\u9396\u5b9a\u5c07\u4fdd\u6301\u81f3\u76ee\u6a19\u6b7b\u4ea1\u6216\u6d88\u5931\u5f8c\u624d\u81ea\u52d5\u63db\u4e0b\u4e00\u500b\u3002\u9577\u6309\u9396\u5b9a\u9375\u53ef\u5728\u672c\u623f\u9593\u66ab\u6642\u53d6\u6d88\u3002",
        lockKeyName: "\u9396\u5b9a\u6a19\u8a18\u9375",
        lockKeyHint: "\u77ed\u6309\u9396\u5b9a / \u5207\u63db\u4e0b\u4e00\u500b\u53ef\u898b\u6575\u4eba\uff0c\u9577\u6309\u53d6\u6d88\u9396\u5b9a\u3002\u9ede\u64ca\u53f3\u5074\u6309\u9375\u6846\u5f8c\u6309\u4e0b\u65b0\u6309\u9375\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyPrefix: "\u806f\u5408\u5e8f\u865f\u9375 ",
        keyHint: "\u914d\u5408\u4e0a\u65b9\u7684\u300c\u5207\u4eba/\u63f4\u8b77\u524d\u7f6e\u9375\u300d\u4f7f\u7528\u3002\u9ede\u64ca\u53f3\u5074\u6309\u9375\u6846\u5f8c\u6309\u4e0b\u55ae\u500b\u6309\u9375\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyListening: "\u8acb\u6309\u9375... (Esc\u53d6\u6d88)",
        resetName: "\u6062\u5fa9\u806f\u5408\u9810\u8a2d\u8a2d\u5b9a",
        resetBtn: "\u6062\u5fa9\u9810\u8a2d",
        resetHint: "\u5c07\u806f\u5408\u500d\u7387\u3001\u5c0f\u968a\u4eba\u6578\u3001\u72c0\u614bUI\u3001\u524d\u7f6e\u9375\u8207\u5e8f\u865f\u9375\u6062\u5fa9\u70ba\u9810\u8a2d\u503c\u3002",
        resetOptName: "\u6062\u5fa9\u512a\u5316\u9810\u8a2d\u8a2d\u5b9a",
        resetOptHint: "\u5c07\u5207\u4eba\u6162\u52d5\u4f5c\u3001\u512a\u5316\u6a21\u5f0f\u3001\u7c21\u5316\u51fa\u552e\u78ba\u8a8d\u3001\u6eff\u6f5b\u81ea\u52d5\u51fa\u552e\u3001\u81ea\u52d5\u51fa\u552e\u7b56\u7565\u3001\u5927\u5e2b\u6a21\u5f0f\u8207\u8df3\u904e\u5176\u4ed6\u9577\u6309\u6062\u5fa9\u70ba\u9810\u8a2d\u503c\u3002",
        resetLockName: "\u6062\u5fa9\u9396\u5b9a\u9810\u8a2d\u8a2d\u5b9a",
        resetLockHint: "\u5c07\u9396\u5b9a\u7cfb\u7d71\u3001\u9396\u5b9a\u5716\u793a\u3001\u9396\u6a19\u5927\u5c0f\u3001\u53ef\u898b\u5ea6\u3001\u7d05\u9396\u8ddd\u96e2\u3001\u81ea\u52d5\u9396\u5b9a\u3001\u9396\u5b9a\u6a19\u8a18\u9375\u8207\u9396\u5b9a\u986f\u793a\u9375\u6062\u5fa9\u70ba\u9810\u8a2d\u503c\u3002"
      };
    }
    if (lg === "jpn") {
      return {
        tab: "\u30c1\u30fc\u30e0",
        tabOpt: "\u6700\u9069\u5316",
        tabLock: "\u30ed\u30c3\u30af",
        defaultSuffix: " (\u65e2\u5b9a)",
        hiddenSuffix: " (\u975e\u8868\u793a)",
        noLimitSuffix: " (\u7121\u5236\u9650)",
        multName: "\u30c1\u30fc\u30e0\u500d\u7387",
        multHint: "\u30c1\u30fc\u30e0\u30e2\u30fc\u30c9\u6642\u306e\u6575HP\u3001\u5236\u9650\u6642\u9593\u3001\u5831\u916c\u3001\u30d5\u30e9\u30b9\u30b3/\u8ffd\u52a0\u6642\u9593\u306e\u500d\u7387\uff081~10\u30010.25\u523b\u307f\u3001\u65e2\u5b9a 4\uff09\u3002\u6226\u95d8\u5916\u306e\u307f\u5909\u66f4\u53ef\u80fd\u3002",
        sizeName: "\u30c1\u30fc\u30e0\u4eba\u6570",
        sizeHint: "\u65b0\u898f\u30e9\u30f3\u306e\u30c1\u30fc\u30e0\u4eba\u6570\uff082~10\u3001\u65e2\u5b9a 4\uff09\u3002\u6226\u95d8\u5916\u306e\u307f\u5909\u66f4\u53ef\u80fd\u3002\u9032\u884c\u4e2d\u306e\u30bb\u30fc\u30d6\u306f\u5143\u306e\u4eba\u6570\u3092\u7dad\u6301\u3057\u307e\u3059\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u30ed\u30c3\u30af)",
        hudName: "\u5de6\u4e0a\u30b9\u30af\u30ef\u30c3\u30c9HUD",
        hudLabels: ["\u8868\u793a\uff08\u65e2\u5b9a\uff09", "\u975e\u8868\u793a"],
        hudHint: "\u6226\u95d8\u4e2d\u306e\u5de6\u4e0a\u30b9\u30c6\u30fc\u30bf\u30b9HUD\uff08\u30a2\u30a4\u30b3\u30f3\u30fbHP/MP\u30d0\u30fc\uff09\u306e\u8868\u793a\u3092\u5207\u308a\u66ff\u3048\u307e\u3059\uff08\u5373\u6642\u53cd\u6620\uff09\u3002",
        spawnPhaseName: "\u51fa\u73fe\u6642\u56de\u907f\u6642\u9593",
        spawnPhaseHint: "\u30ad\u30e3\u30e9\u304c\u5834\u306b\u51fa\u73fe\u3057\u305f\u76f4\u5f8c\u306e\u900f\u904e+\u7121\u6575\u56de\u907f\u6642\u9593\uff080.00~0.60 s\u30010.05 s\u523b\u307f\u3001\u65e2\u5b9a 0.15 s\uff09\u30020\u3067\u7121\u52b9\u3002",
        tagCdName: "\u4ea4\u4ee3CD",
        tagCdHint: "\u5168\u30ad\u30e3\u30e9\u5171\u901a\u306e\u4ea4\u4ee3\u30af\u30fc\u30eb\u30bf\u30a4\u30e0\uff080~5 s\u30010.25 s\u523b\u307f\u3001\u65e2\u5b9a 1 s\uff09\u3002",
        assistCdName: "\u30a2\u30b7\u30b9\u30c8CD",
        assistCdHint: "\u30ad\u30e3\u30e9\u3054\u3068\u306e\u30a2\u30b7\u30b9\u30c8\u30af\u30fc\u30eb\u30bf\u30a4\u30e0\uff080~5 s\u30010.25 s\u523b\u307f\u3001\u65e2\u5b9a 1 s\uff09\u3002\u9000\u5834\u307e\u305f\u306f\u4ea4\u4ee3\u5f8c\u306b\u958b\u59cb\u3002",
        slowName: "\u4ea4\u4ee3\u30b9\u30ed\u30fc\u30e2\u30fc\u30b7\u30e7\u30f3",
        slowLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        slowHint: "\u624b\u52d5\u3067\u30ad\u30e3\u30e9\u3092\u4ea4\u4ee3\u3059\u308b\u969b\u306b\u77ed\u3044\u30b9\u30ed\u30fc\u6f14\u51fa\u3092\u767a\u751f\u3055\u305b\u307e\u3059\u3002\u6301\u7d9a\u6642\u9593\u306f\u300c\u51fa\u73fe\u6642\u56de\u907f\u6642\u9593\u300d\u306b\u9023\u52d5\u3057\u307e\u3059\uff080\u3067\u7121\u52b9\uff09\u3002",
        tagOptName: "\u4ea4\u4ee3\u6700\u9069\u5316",
        tagOptLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        tagOptHint: "\u6709\u52b9\u6642\u3001\u4ea4\u4ee3\u3057\u3066\u6b8b\u3063\u305f\u30ad\u30e3\u30e9\u304c\u30c1\u30e3\u30fc\u30b8\u30fb\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u6d3e\u751f\u30c1\u30a7\u30fc\u30f3\uff08\u65b9\u5411\u30ad\u30fc\u30fb\u76ee\u6a19\u9ad8\u4f4e\u5224\u5b9a\u5bfe\u5fdc\uff09\u3084\u8d85\u5fc5\u6bba\u6280\u3092\u81ea\u52d5\u5b8c\u4e86\u3057\u307e\u3059\u3002",
        assistOptName: "\u30a2\u30b7\u30b9\u30c8\u6700\u9069\u5316",
        assistOptLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        assistOptHint: "\u6709\u52b9\u6642\u3001\u30a2\u30b7\u30b9\u30c8\u30ad\u30e3\u30e9\u304c\u30c0\u30c3\u30b7\u30e5\u653b\u64ca\u5f8c\u306b\u901a\u5e38\u653b\u64ca\u30b3\u30f3\u30dc\u3092\u5b8c\u4e86\u3057\u307e\u3059\uff08\u30bf\u30aa\u30ab\u30ab4\u6bb5\u30fb\u30b8\u30f3\u7d0d\u5200\u30fb\u30ca\u30aa\u30c8\u5f37\u5316\u7b49\u5bfe\u5fdc\uff09\u3002",
        comboOptModeName: "\u9023\u643a\u6700\u9069\u5316",
        comboOptModeLabels: ["\u30af\u30e9\u30b7\u30c3\u30af\uff08\u65e2\u5b9a\uff09", "\u30b9\u30de\u30fc\u30c8\uff08\u958b\u767a\u4e2d\uff09", "\u30d5\u30ea\u30fc\uff08\u958b\u767a\u4e2d\uff09"],
        comboOptModeHint: "\u9023\u643a\u6700\u9069\u5316\u30e2\u30fc\u30c9\u3092\u9078\u629e\uff1a\u30af\u30e9\u30b7\u30c3\u30af\uff08\u65e2\u5b9a\uff09\u3001\u30b9\u30de\u30fc\u30c8\uff08\u958b\u767a\u4e2d\u30fb\u73fe\u5728\u306f\u30af\u30e9\u30b7\u30c3\u30af\u52d5\u4f5c\uff09\u3001\u30d5\u30ea\u30fc\uff08\u958b\u767a\u4e2d\u30fb\u73fe\u5728\u306f\u30af\u30e9\u30b7\u30c3\u30af\u52d5\u4f5c\uff09\u3002\u5373\u6642\u53cd\u6620\u3002",
        quickSellName: "\u58f2\u5374\u78ba\u8a8d\u3092\u7701\u7565",
        quickSellLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        quickSellHint: "\u6709\u52b9\u6642\u3001\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u30fb\u6226\u7565\u306e\u58f2\u5374/\u653e\u68c4\u6642\u306b\u9577\u62bc\u3057\u3084\u4e8c\u91cd\u78ba\u8a8d\u30c0\u30a4\u30a2\u30ed\u30b0\u3092\u7701\u7565\u3057\u307e\u3059\uff08\u5373\u6642\u53cd\u6620\uff09\u3002",
        autoSellFullPotName: "\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u4e0a\u9650\u6642\u81ea\u52d5\u58f2\u5374",
        autoSellFullPotLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        autoSellFullPotHint: "\u6709\u52b9\u6642\u3001\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u304c\u6e80\u30bf\u30f3\u306e\u5834\u5408\u306b\u51fa\u73fe\u3059\u308b\u30c0\u30e1\u30fc\u30b8\u5897\u52a0\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u3092\u78ba\u8a8d\u306a\u3057\u3067\u81ea\u52d5\u58f2\u5374\u3057\u307e\u3059\uff08\u5373\u6642\u53cd\u6620\uff09\u3002",
        autoSellStrategyName: "\u6226\u7565\u81ea\u52d5\u58f2\u5374",
        autoSellStrategyLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        autoSellStrategyHint: "\u6709\u52b9\u6642\u3001\u7372\u5f97\u3057\u305f\u6226\u7565\u3068\u6226\u7565\u5f37\u5316\u3092\u81ea\u52d5\u58f2\u5374\u3057\u307e\u3059\uff08\u95c7\u5e02\u306e\u6226\u7565\u3092\u9664\u304f\u3001\u5373\u6642\u53cd\u6620\uff09\u3002",
        masterModeName: "\u30de\u30b9\u30bf\u30fc\u30e2\u30fc\u30c9",
        masterModeLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        masterModeHint: "\u6226\u95d8\u5916\u306e\u307f\u5909\u66f4\u53ef\u80fd\u3002\u5168\u975e\u30c0\u30e1\u30fc\u30b8\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u3092\u521d\u671f\u89e3\u653e\u3057\u3001\u958b\u59cb\u6642\u306b HP/MP \u4e0a\u9650\u3092\u5927\u5e45\u306b\u5f15\u304d\u4e0a\u3052\uff08\u30e1\u30bf\u6210\u9577\u7121\u8996\uff09\u3001\u9032\u884c\u5ea6\u306b\u5fdc\u3058\u3066\u706b\u529b\u3092\u52d5\u7684\u8abf\u6574\u3057\u307e\u3059\u3002",
        skipHoldName: "\u305d\u306e\u4ed6\u9577\u62bc\u3057\u3092\u7701\u7565",
        skipHoldLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        skipHoldHint: "\u6709\u52b9\u6642\u3001\u5404\u30e2\u30fc\u30c9\u3067\u30ad\u30e3\u30e9\u30fb\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u9078\u629e\u5f8c\u306e\u51fa\u6483\u78ba\u5b9a\u306a\u3069\u306e\u9577\u62bc\u3057\u6642\u9593\u3092\u6975\u77ed\u306b\u77ed\u7e2e\u3057\u307e\u3059\uff08\u524a\u9664\u30fb\u89e3\u653e\u3092\u9664\u304f\u3001\u5373\u6642\u53cd\u6620\uff09\u3002",
        lockEnabledName: "\u30ed\u30c3\u30af\u30b7\u30b9\u30c6\u30e0",
        lockEnabledLabels: ["\u30aa\u30f3\uff08\u65e2\u5b9a\uff09", "\u30aa\u30d5"],
        lockEnabledHint: "\u4ea4\u4ee3\u8ffd\u6483\u30fb\u30a2\u30b7\u30b9\u30c8\u30fb\u9023\u643a\u6700\u9069\u5316\u306b\u7d71\u4e00\u306e\u30bf\u30fc\u30b2\u30c3\u30c8\u57fa\u6e96\u3092\u63d0\u4f9b\u3057\u307e\u3059\u3002\u8d64\u30ed\u30c3\u30af\uff1a\u5c04\u7a0b\u5185\u30fb\u969c\u5bb3\u7269\u306a\u3057\uff1b\u7dd1\u30ed\u30c3\u30af\uff1a\u5c04\u7a0b\u5916\uff1b\u9ec4\u30ed\u30c3\u30af\uff1a\u906e\u853d\u3042\u308a\uff0f\u5230\u9054\u4e0d\u53ef\uff1b\u672a\u30ed\u30c3\u30af\uff1a\u5bfe\u8c61\u306a\u3057\u3002\u30aa\u30d5\u6642\u306f\u5e38\u306b\u672a\u30ed\u30c3\u30af\u6271\u3044\u3068\u306a\u308a\u3001\u300c\u6700\u9069\u5316\u300d\u306f\u4e00\u90e8\u306e\u307f\u6a5f\u80fd\u3057\u307e\u3059\u3002\u5373\u6642\u53cd\u6620\u3002",
        lockStyleName: "\u30ed\u30c3\u30af\u30a2\u30a4\u30b3\u30f3",
        lockStyleLabels: ["\u661f\u7ffc (\u65e2\u5b9a)", "\u4e0a\u5411\u304d\u4e09\u89d2 (\u4e0b)", "\u4e0b\u5411\u304d\u4e09\u89d2 (\u4e0a)"],
        lockStyleHint: "\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u306e\u5f62\u72b6\u3092\u9078\u629e\u3002\u661f\u7ffc\u30fb\u4e0a\u5411\u304d\u4e09\u89d2\u30fb\u4e0b\u5411\u304d\u4e09\u89d2\u3002\u5373\u6642\u53cd\u6620\u3002",
        lockScaleName: "\u30de\u30fc\u30ab\u30fc\u30b5\u30a4\u30ba",
        lockScaleHint: "\u30b9\u30e9\u30a4\u30c0\u30fc\u3067\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u306e\u5927\u304d\u3055\u3092\u8abf\u6574\uff0850%~150%\u30015%\u523b\u307f\u3001\u65e2\u5b9a 100%\uff09\u3002\u5373\u6642\u53cd\u6620\u3002",
        lockOpacityName: "\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u900f\u660e\u5ea6",
        lockOpacityHint: "\u30b9\u30e9\u30a4\u30c0\u30fc\u3067\u624b\u52d5\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u306e\u4e0d\u900f\u660e\u5ea6\u3092\u8abf\u6574\uff080%~100%\u30015%\u523b\u307f\u3001\u65e2\u5b9a 100%\uff09\u30020% \u3067\u30ed\u30c3\u30af\u306f\u7dad\u6301\u3057\u305f\u307e\u307e\u975e\u8868\u793a\u3002",
        lockRedDistName: "\u8d64\u30ed\u30c3\u30af\u8ddd\u96e2",
        lockRedDistHint: "\u30b9\u30e9\u30a4\u30c0\u30fc\u3067\u8d64\u30ed\u30c3\u30af\u8ddd\u96e2\u3092\u8abf\u6574\uff086~20 m\u30011 m\u523b\u307f\u3001\u65e2\u5b9a 12 m\uff09\u3002\u8d85\u3048\u308b\u3068\u7dd1\u30ed\u30c3\u30af\u3002\u5927\u304d\u3059\u304e\u308b\u3068\u753b\u9762\u5916\u3078\u306e\u8ffd\u6483\u304c\u767a\u751f\u3059\u308b\u5834\u5408\u304c\u3042\u308a\u307e\u3059\u3002\u5373\u6642\u53cd\u6620\u3002",
        lockVisKeyName: "\u30ed\u30c3\u30af\u8868\u793a\u30ad\u30fc",
        lockVisKeyHint: "\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u306e\u8868\u793a/\u975e\u8868\u793a\u3092\u4e00\u6642\u5207\u308a\u66ff\u3048\uff08\u65e2\u5b9a R\uff09\u3002\u900f\u660e\u5ea6\u8a2d\u5b9a\u306f\u5909\u66f4\u3057\u307e\u305b\u3093\u3002",
        tagPrefixName: "\u4ea4\u4ee3\u4fee\u98fe\u30ad\u30fc",
        tagPrefixHint: "\u30b9\u30ed\u30c3\u30c8\u30ad\u30fc\u3068\u7d44\u307f\u5408\u308f\u305b\u3066\u4ea4\u4ee3\uff08\u65e2\u5b9a: \u306a\u3057\uff09\u3002BS=\u306a\u3057 / Del=\u7121\u52b9 / Esc=\u30ad\u30e3\u30f3\u30bb\u30eb\u3002",
        assistPrefixName: "\u30a2\u30b7\u30b9\u30c8\u4fee\u98fe\u30ad\u30fc",
        assistPrefixHint: "\u30b9\u30ed\u30c3\u30c8\u30ad\u30fc\u3068\u7d44\u307f\u5408\u308f\u305b\u3066\u30a2\u30b7\u30b9\u30c8\uff08\u65e2\u5b9a: Alt\uff09\u3002BS=\u306a\u3057 / Del=\u7121\u52b9 / Esc=\u30ad\u30e3\u30f3\u30bb\u30eb\u3002",
        prefixNone: "\u306a\u3057",
        prefixDisabled: "\u7121\u52b9",
        prefixListening: "\u30ad\u30fc / BS:\u306a\u3057 / Del:\u7121\u52b9",
        prefixConflict: "\u4ea4\u4ee3\u3068\u30a2\u30b7\u30b9\u30c8\u3067\u540c\u3058\u4fee\u98fe\u30ad\u30fc\u306f\u4f7f\u3048\u307e\u305b\u3093\u3002",
        autoLockName: "\u81ea\u52d5\u30ed\u30c3\u30af\u30aa\u30f3",
        autoLockLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        autoLockHint: "\u6709\u52b9\u6642\u3001\u672a\u30ed\u30c3\u30af\u306a\u3089\u300cBoss > \u30a8\u30ea\u30fc\u30c8 > \u8d64\u30ed\u30c3\u30af > \u8fd1\u8ddd\u96e2\u300d\u306e\u9806\u3067\u81ea\u52d5\u30ed\u30c3\u30af\u3057\u307e\u3059\u3002\u624b\u52d5\u5207\u308a\u66ff\u3048\u53ef\u80fd\u3002",
        lockKeyName: "\u30ed\u30c3\u30af\u30aa\u30f3\u30ad\u30fc",
        lockKeyHint: "\u77ed\u62bc\u3057\u3067\u30ed\u30c3\u30af / \u5207\u308a\u66ff\u3048\u3001\u9577\u62bc\u3057\u3067\u89e3\u9664\u3002\u30ad\u30fc\u67a0\u3092\u30af\u30ea\u30c3\u30af\u3057\u3066\u65b0\u3057\u3044\u30ad\u30fc\u3092\u5165\u529b\uff08Esc\u3067\u30ad\u30e3\u30f3\u30bb\u30eb\uff09\u3002",
        keyPrefix: "\u30b9\u30ed\u30c3\u30c8\u30ad\u30fc ",
        keyHint: "\u4e0a\u306e\u4ea4\u4ee3/\u30a2\u30b7\u30b9\u30c8\u4fee\u98fe\u30ad\u30fc\u3068\u7d44\u307f\u5408\u308f\u305b\u3066\u4f7f\u7528\u3002\u30ad\u30fc\u67a0\u3092\u30af\u30ea\u30c3\u30af\u3057\u3066\u5358\u4e00\u30ad\u30fc\u3092\u5165\u529b\u3002Esc\u3067\u30ad\u30e3\u30f3\u30bb\u30eb\u3002",
        keyListening: "\u30ad\u30fc\u5165\u529b... (Esc)",
        resetName: "\u30c1\u30fc\u30e0\u8a2d\u5b9a\u3092\u521d\u671f\u5316",
        resetBtn: "\u521d\u671f\u5316",
        resetHint: "\u500d\u7387\u3001\u30c1\u30fc\u30e0\u4eba\u6570\u3001\u30b9\u30af\u30ef\u30c3\u30c9HUD\u3001\u4fee\u98fe\u30ad\u30fc\u30fb\u30b9\u30ed\u30c3\u30c8\u30ad\u30fc\u3092\u521d\u671f\u5024\u306b\u623b\u3057\u307e\u3059\u3002",
        resetOptName: "\u6700\u9069\u5316\u8a2d\u5b9a\u3092\u521d\u671f\u5316",
        resetOptHint: "\u30b9\u30ed\u30fc\u6f14\u51fa\u3001\u6700\u9069\u5316\u30e2\u30fc\u30c9\u3001\u58f2\u5374\u78ba\u8a8d\u7701\u7565\u3001\u81ea\u52d5\u58f2\u5374\u8a2d\u5b9a\u3001\u9577\u62bc\u3057\u7701\u7565\u3092\u521d\u671f\u5024\u306b\u623b\u3057\u307e\u3059\u3002",
        resetLockName: "\u30ed\u30c3\u30af\u8a2d\u5b9a\u3092\u521d\u671f\u5316",
        resetLockHint: "\u30ed\u30c3\u30af\u30b7\u30b9\u30c6\u30e0\u3001\u30ed\u30c3\u30af\u30a2\u30a4\u30b3\u30f3\u3001\u30b5\u30a4\u30ba\u3001\u900f\u660e\u5ea6\u3001\u8d64\u30ed\u30c3\u30af\u8ddd\u96e2\u3001\u81ea\u52d5\u30ed\u30c3\u30af\u3001\u30ed\u30c3\u30af\u30ad\u30fc\u3001\u8868\u793a\u30ad\u30fc\u3092\u521d\u671f\u5024\u306b\u623b\u3057\u307e\u3059\u3002"
      };
    }
    if (lg === "kor") {
      return {
        tab: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8",
        tabOpt: "\ucd5c\uc801\ud654",
        tabLock: "\ub85d\uc628",
        defaultSuffix: " (\uae30\ubcf8)",
        hiddenSuffix: " (\uc228\uae40)",
        noLimitSuffix: " (\ubb34\uc81c\ud55c)",
        multName: "\ud569\ub3d9 \ubc30\uc728",
        multHint: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8 \ubaa8\ub4dc\uc758 \uc801 HP, \uc81c\ud55c \uc2dc\uac04, \ubcf4\uc0c1 \ubc0f \uc0dd\uba85 \ud50c\ub77c\uc2a4\ud06c/\ucd94\uac00 \uc2dc\uac04 \ubc30\uc728(1~10, 0.25 \ub2e8\uc704, \uae30\ubcf8 4)\uc744 \uc870\uc815\ud569\ub2c8\ub2e4. \uc804\ud22c \uc678\uc5d0\uc11c\ub9cc \ubcc0\uacbd \uac00\ub2a5.",
        sizeName: "\uc2a4\ucf70\ub4dc \uc778\uc6d0",
        sizeHint: "\uc0c8 \ub7f0\uc758 \uc2a4\ucf70\ub4dc \uc778\uc6d0(2~10, \uae30\ubcf8 4)\uc744 \uc124\uc815\ud569\ub2c8\ub2e4. \uc804\ud22c \uc678\uc5d0\uc11c\ub9cc \ubcc0\uacbd \uac00\ub2a5\ud558\uba70, \uc9c4\ud589 \uc911\uc778 \uc138\uc774\ube0c\ub294 \uae30\uc874 \uc778\uc6d0\uc744 \uc720\uc9c0\ud569\ub2c8\ub2e4.",
        sizeUnit: "\uba85",
        multLockedSuffix: " (\uc7a0\uae40)",
        hudName: "\uc88c\uc0c1\ub2e8 \uc2a4\ucf70\ub4dc HUD",
        hudLabels: ["\ud45c\uc2dc (\uae30\ubcf8)", "\uc228\uae40"],
        hudHint: "\uc804\ud22c \uc911 \uc88c\uc0c1\ub2e8 \uc2a4\ucf70\ub4dc \uc0c1\ud0dc HUD(\ucd08\uc0c1\ud654, HP/MP \ubc14) \ud45c\uc2dc\ub97c \uc804\ud658\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        spawnPhaseName: "\ub4f1\uc7a5 \ud68c\ud53c \uc2dc\uac04",
        spawnPhaseHint: "\uce90\ub9ad\ud130\uac00 \ud544\ub4dc\uc5d0 \ub098\ud0c0\ub0a0 \ub54c\uc758 \ud398\uc774\uc988+\ubb34\uc801 \ud68c\ud53c \uc9c0\uc18d \uc2dc\uac04(0.00~0.60 s, 0.05 s \ub2e8\uc704, \uae30\ubcf8 0.15 s). 0\uc774\uba74 \ub044\uae30.",
        tagCdName: "\uad50\ub300 CD",
        tagCdHint: "\uc804 \uce90\ub9ad\ud130 \uacf5\ud1b5 \uad50\ub300 \ucfe8\ud0c0\uc784(0~5 s, 0.25 s \ub2e8\uc704, \uae30\ubcf8 1 s).",
        assistCdName: "\uc5b4\uc2dc\uc2a4\ud2b8 CD",
        assistCdHint: "\uce90\ub9ad\ud130\ubcc4 \uc5b4\uc2dc\uc2a4\ud2b8 \ucfe8\ud0c0\uc784(0~5 s, 0.25 s \ub2e8\uc704, \uae30\ubcf8 1 s). \ud1f4\uc7a5/\uad50\ub300 \ud6c4 \uc2dc\uc791.",
        slowName: "\uad50\ub300 \uc2ac\ub85c\uc6b0 \ubaa8\uc158",
        slowLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        slowHint: "\uc218\ub3d9\uc73c\ub85c \uce90\ub9ad\ud130\ub97c \uad50\ub300\ud560 \ub54c \uc9e7\uc740 \uc2ac\ub85c\uc6b0 \ubaa8\uc158\uc774 \ubc1c\ub3d9\ud569\ub2c8\ub2e4. \uc9c0\uc18d \uc2dc\uac04\uc740 '\ub4f1\uc7a5 \ud68c\ud53c \uc2dc\uac04'\uc5d0 \ub530\ub985\ub2c8\ub2e4(0\uc774\uba74 \ube44\ud65c\uc131).",
        tagOptName: "\uad50\ub300 \ucd5c\uc801\ud654",
        tagOptLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        tagOptHint: "\ucf1c\uba74 \uad50\ub300\ud558\uc5ec \ub0a8\uc544 \uc788\ub294 \uce90\ub9ad\ud130\uac00 \ucc28\uc9c0, \uc7a0\uc7ac\ub825 \ud30c\uc0dd \uccb4\uc778(\ubc29\ud5a5\ud0a4/\ubaa9\ud45c \ub192\uc774 \ud310\ub2e8 \ud3ec\ud568), \uad81\uadf9\uae30 \ud6c4\uc18d\ud0c0\ub97c \uc790\ub3d9 \uc644\ub8cc\ud569\ub2c8\ub2e4.",
        assistOptName: "\uc5b4\uc2dc\uc2a4\ud2b8 \ucd5c\uc801\ud654",
        assistOptLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        assistOptHint: "\ucf1c\uba74 \uc5b4\uc2dc\uc2a4\ud2b8 \uce90\ub9ad\ud130\uac00 \ub300\uc2dc \uacf5\uaca9 \ud6c4 \uae30\ubcf8 \uacf5\uaca9 \ucf64\ubcf4\ub97c \ub05d\uae4c\uc9c0 \uc5f0\uacc4\ud569\ub2c8\ub2e4(\ud0c0\uc624\uce74\uce74 4\ud0c0, \uc9c4 \ub0a9\ub3c4, \ub098\uc624\ud1a0 \uac15\ud654 \ub4f1).",
        comboOptModeName: "\uc5f0\uacc4 \ucd5c\uc801\ud654",
        comboOptModeLabels: ["\ud074\ub798\uc2dd (\uae30\ubcf8)", "\uc2a4\ub9c8\ud2b8 (\uac1c\ubc1c \uc911)", "\ud504\ub9ac (\uac1c\ubc1c \uc911)"],
        comboOptModeHint: "\uc5f0\uacc4 \ucd5c\uc801\ud654 \ubaa8\ub4dc\ub97c \uc120\ud0dd\ud569\ub2c8\ub2e4: \ud074\ub798\uc2dd(\uae30\ubcf8), \uc2a4\ub9c8\ud2b8(\uac1c\ubc1c \uc911, \ud604\uc7ac \ud074\ub798\uc2dd\uc73c\ub85c \ub3d9\uc791), \ud504\ub9ac(\uac1c\ubc1c \uc911, \ud604\uc7ac \ud074\ub798\uc2dd\uc73c\ub85c \ub3d9\uc791). \uc989\uc2dc \uc801\uc6a9.",
        quickSellName: "\ud310\ub9e4 \ud655\uc778 \uac04\uc18c\ud654",
        quickSellLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        quickSellHint: "\ucf1c\uba74 \uc7a0\uc7ac\ub825/\uc804\ub7b5\uc744 \ud310\ub9e4\ud558\uac70\ub098 \ud3ec\uae30\ud560 \ub54c \uae38\uac8c \ub204\ub974\uae30\uc640 \uc7ac\ud655\uc778 \ud31d\uc5c5\uc744 \uc0dd\ub7b5\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        autoSellFullPotName: "\ub9cc\uc7a0 \uc790\ub3d9 \ud310\ub9e4",
        autoSellFullPotLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        autoSellFullPotHint: "\ucf1c\uba74 \uc7a0\uc7ac\ub825\uc774 \uac00\ub4dd \ucc3c\uc744 \ub54c \ub098\uc624\ub294 \ud53c\ud574 \uc99d\uac00 \uc7a0\uc7ac\ub825\uc744 \ud655\uc778 \uc5c6\uc774 \uc790\ub3d9 \ud310\ub9e4\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        autoSellStrategyName: "\uc804\ub7b5 \uc790\ub3d9 \ud310\ub9e4",
        autoSellStrategyLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        autoSellStrategyHint: "\ucf1c\uba74 \ud68d\ub4dd\ud55c \uc804\ub7b5 \ubc0f \uc804\ub7b5 \uac15\ud654\ub97c \uc790\ub3d9 \ud310\ub9e4\ud569\ub2c8\ub2e4(\uc554\uc2dc\uc7a5 \uc804\ub7b5 \uc81c\uc678). \uc989\uc2dc \uc801\uc6a9.",
        masterModeName: "\ub9c8\uc2a4\ud130 \ubaa8\ub4dc",
        masterModeLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        masterModeHint: "\uc804\ud22c \uc678\uc5d0\uc11c\ub9cc \ubcc0\uacbd \uac00\ub2a5. \ube44\ud53c\ud574 \uc7a0\uc7ac\ub825\uc744 \uc804\ubd80 \uc9c0\uae09\ud558\uace0 \uc2dc\uc791 \uc2dc HP/MP \uc0c1\ud55c\uc744 \ub300\ud3ed \uc0c1\uc2b9(\uc678\ubd80 \uc131\uc7a5 \ubb34\uc2dc)\uc2dc\ud0a4\uba70, \uc9c4\ud589\ub3c4\uc5d0 \ub530\ub77c \uacf5\uaca9\ub825\uc744 \ub3d9\uc801\uc73c\ub85c \ubcf4\uc815\ud569\ub2c8\ub2e4.",
        skipHoldName: "\uae30\ud0c0 \uae38\uac8c \ub204\ub974\uae30 \uac74\ub108\ub6f0\uae30",
        skipHoldLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        skipHoldHint: "\ucf1c\uba74 \uac01 \ubaa8\ub4dc\uc5d0\uc11c \uce90\ub9ad\ud130/\ud504\ub85c\ud1a0\ud0c0\uc785 \uc120\ud0dd \ud6c4 \ucd9c\uaca9 \ud655\uc815 \ub4f1\uc758 \uae38\uac8c \ub204\ub974\uae30 \uc2dc\uac04\uc744 \ub9e4\uc6b0 \uc9e7\uac8c \ub2e8\ucd95\ud569\ub2c8\ub2e4(\uc0ad\uc81c/\ud574\uc81c \uc81c\uc678, \uc989\uc2dc \uc801\uc6a9).",
        lockEnabledName: "\ub85d\uc628 \uc2dc\uc2a4\ud15c",
        lockEnabledLabels: ["\ucf1c\uae30 (\uae30\ubcf8)", "\ub044\uae30"],
        lockEnabledHint: "\uad50\ub300 \ucd94\uaca9\u00b7\uc5b4\uc2dc\uc2a4\ud2b8\u00b7\uc5f0\uacc4 \ucd5c\uc801\ud654\uc5d0 \ud1b5\uc77c\ub41c \ud0c0\uae43 \uae30\uc900\uc744 \uc81c\uacf5\ud569\ub2c8\ub2e4. \ub808\ub4dc \ub85d: \uc0ac\uac70\ub9ac \ub0b4\u00b7\ucc28\ud3d0 \uc5c6\uc74c, \uadf8\ub9b0 \ub85d: \uc0ac\uac70\ub9ac \ubc16, \uc610\ub85c \ub85d: \uc7a5\uc560\ubb3c \uc788\uc74c/\ub3c4\ub2ec \ubd88\uac00, \ubbf8\ub85d\uc628: \ub300\uc0c1 \uc5c6\uc74c. \ub044\uba74 \ubbf8\ub85d\uc628\uc73c\ub85c \ucc98\ub9ac\ub418\uba70 \ucd5c\uc801\ud654 \uae30\ub2a5\uc774 \uc77c\ubd80\ub9cc \ub3d9\uc791\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        lockStyleName: "\ub85d\uc628 \uc544\uc774\ucf58",
        lockStyleLabels: ["\uc131\uc775 (\uae30\ubcf8)", "\uc815\uc0bc\uac01 (\uc544\ub798)", "\uc5ed\uc0bc\uac01 (\uc704)"],
        lockStyleHint: "\ub85d\uc628 \ub9c8\ucee4 \ubaa8\uc591\uc744 \uc120\ud0dd\ud569\ub2c8\ub2e4. \uc131\uc775, \uc815\uc0bc\uac01, \uc5ed\uc0bc\uac01. \uc989\uc2dc \uc801\uc6a9.",
        lockScaleName: "\ub9c8\ucee4 \ud06c\uae30",
        lockScaleHint: "\uc2ac\ub77c\uc774\ub354\ub85c \ub85d\uc628 \ub9c8\ucee4 \ud06c\uae30\ub97c \uc870\uc815\ud569\ub2c8\ub2e4(50%~150%, 5% \ub2e8\uc704, \uae30\ubcf8 100%). \uc989\uc2dc \uc801\uc6a9.",
        lockOpacityName: "\ub85d\uc628 \ub9c8\ucee4 \ud22c\uba85\ub3c4",
        lockOpacityHint: "\uc2ac\ub77c\uc774\ub354\ub85c \uc218\ub3d9 \ub85d\uc628 \ub9c8\ucee4\uc758 \ubd88\ud22c\uba85\ub3c4\ub97c \uc870\uc815\ud569\ub2c8\ub2e4(0%~100%, 5% \ub2e8\uc704, \uae30\ubcf8 100%). 0% \uc2dc \ub9c8\ucee4\ub9cc \uc228\uae40.",
        lockRedDistName: "\ub808\ub4dc \ub85d \uac70\ub9ac",
        lockRedDistHint: "\uc2ac\ub77c\uc774\ub354\ub85c \ub808\ub4dc \ub85d \uac70\ub9ac\ub97c \uc870\uc815\ud569\ub2c8\ub2e4(6~20 m, 1 m \ub2e8\uc704, \uae30\ubcf8 12 m). \ucd08\uacfc \uc2dc \uadf8\ub9b0 \ub85d. \ub108\ubb34 \ud06c\uba74 \ud654\uba74 \ubc16\uc73c\ub85c \ucd94\uaca9\ud560 \uc218 \uc788\uc2b5\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        lockVisKeyName: "\ub85d\uc628 \ud45c\uc2dc \ud0a4",
        lockVisKeyHint: "\ub85d\uc628 \ub9c8\ucee4 \ud45c\uc2dc/\uc228\uae40\uc744 \uc784\uc2dc \uc804\ud658\ud569\ub2c8\ub2e4(\uae30\ubcf8 R). \ud22c\uba85\ub3c4 \uc124\uc815\uc740 \ubcc0\uacbd\ub418\uc9c0 \uc54a\uc2b5\ub2c8\ub2e4.",
        tagPrefixName: "\uad50\ub300 \uc811\ub450 \ud0a4",
        tagPrefixHint: "\uc2ac\ub86f \ud0a4\uc640 \ud568\uaed8 \uc0ac\uc6a9(\uae30\ubcf8: \uc5c6\uc74c). BS=\uc5c6\uc74c / Del=\ube44\ud65c\uc131 / Esc=\ucde8\uc18c.",
        assistPrefixName: "\uc5b4\uc2dc\uc2a4\ud2b8 \uc811\ub450 \ud0a4",
        assistPrefixHint: "\uc2ac\ub86f \ud0a4\uc640 \ud568\uaed8 \uc0ac\uc6a9(\uae30\ubcf8: Alt). BS=\uc5c6\uc74c / Del=\ube44\ud65c\uc131 / Esc=\ucde8\uc18c.",
        prefixNone: "\uc5c6\uc74c",
        prefixDisabled: "\ube44\ud65c\uc131",
        prefixListening: "\ud0a4 / BS:\uc5c6\uc74c / Del:\ube44\ud65c\uc131",
        prefixConflict: "\uad50\ub300\uc640 \uc5b4\uc2dc\uc2a4\ud2b8\ub294 \uac19\uc740 \uc811\ub450 \ud0a4\ub97c \uacf5\uc720\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4.",
        autoLockName: "\uc790\ub3d9 \ub85d\uc628",
        autoLockLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        autoLockHint: "\ucf1c\uba74 \ubbf8\ub85d\uc628 \uc0c1\ud0dc\uc5d0\uc11c Boss > \uc5d8\ub9ac\ud2b8 > \ub808\ub4dc \ub85d > \uadfc\uac70\ub9ac \uc21c\uc73c\ub85c \uc790\ub3d9 \ub85d\uc628\ud569\ub2c8\ub2e4. \uc218\ub3d9 \uc804\ud658 \uac00\ub2a5.",
        lockKeyName: "\ub85d\uc628 \ub9c8\ucee4 \ud0a4",
        lockKeyHint: "\uc9e7\uac8c \ub20c\ub7ec \ub85d\uc628 / \ub2e4\uc74c \uc801\uc73c\ub85c \uc804\ud658, \uae38\uac8c \ub20c\ub7ec \ud574\uc81c. \ud0a4 \uce78\uc744 \ud074\ub9ad\ud574 \uc0c8 \ud0a4 \uc785\ub825 (Esc \ucde8\uc18c).",
        keyPrefix: "\uc2ac\ub86f \ud0a4 ",
        keyHint: "\uc704\uc758 \uad50\ub300/\uc5b4\uc2dc\uc2a4\ud2b8 \uc811\ub450 \ud0a4\uc640 \ud568\uaed8 \uc0ac\uc6a9\ud569\ub2c8\ub2e4. \ub2e8\uc77c \ud0a4\ub97c \ub204\ub974\uc138\uc694. Esc\ub85c \ucde8\uc18c.",
        keyListening: "\ud0a4 \uc785\ub825... (Esc)",
        resetName: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8 \uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetBtn: "\uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetHint: "\ubc30\uc728, \uc2a4\ucf70\ub4dc \uc778\uc6d0, \uc2a4\ucf70\ub4dc HUD, \uc811\ub450 \ud0a4 \ubc0f \uc2ac\ub86f \ud0a4\ub97c \uae30\ubcf8\uac12\uc73c\ub85c \ub418\ub3cc\ub9bd\ub2c8\ub2e4.",
        resetOptName: "\ucd5c\uc801\ud654 \uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetOptHint: "\uc2ac\ub85c\uc6b0 \ubaa8\uc158, \ucd5c\uc801\ud654 \ubaa8\ub4dc, \ud310\ub9e4 \ud655\uc778 \uac04\uc18c\ud654, \uc790\ub3d9 \ud310\ub9e4 \uc124\uc815, \uae38\uac8c \ub204\ub974\uae30 \uac74\ub108\ub6f0\uae30\ub97c \uae30\ubcf8\uac12\uc73c\ub85c \ub418\ub3cc\ub9bd\ub2c8\ub2e4.",
        resetLockName: "\ub85d\uc628 \uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetLockHint: "\ub85d\uc628 \uc2dc\uc2a4\ud15c, \uc544\uc774\ucf58, \ud06c\uae30, \ud22c\uba85\ub3c4, \ub808\ub4dc \ub85d \uac70\ub9ac, \uc790\ub3d9 \ub85d\uc628, \ub85d\uc628 \ud0a4, \ud45c\uc2dc \ud0a4\ub97c \uae30\ubcf8\uac12\uc73c\ub85c \ub418\ub3cc\ub9bd\ub2c8\ub2e4."
      };
    }
    return {
      tab: "Cross Tag",
      tabOpt: "Optimize",
      tabLock: "Lock-On",
      defaultSuffix: " (Default)",
      hiddenSuffix: " (Hidden)",
      noLimitSuffix: " (No Limit)",
      multName: "Joint Multiplier",
      multHint: "Scales enemy HP, stage timer, room rewards, and flasks/extra time in Cross Tag mode (1 to 10, step 0.25, default 4). Editable only outside battle.",
      sizeName: "Squad Size",
      sizeHint: "Sets the squad size for new runs (2 to 10, default 4). Editable only outside battle; existing in-progress saves keep their original size.",
      sizeUnit: "",
      multLockedSuffix: " (Locked)",
      hudName: "Top-Left Squad HUD",
      hudLabels: ["Show (Default)", "Hide"],
      hudHint: "Show or hide the top-left squad status HUD during battle. Takes effect immediately.",
      spawnPhaseName: "Entry Phase Duration",
      spawnPhaseHint: "Phase-shift visual & invincible dodge duration when any hero suddenly appears on field (0.00 to 0.60 s, step 0.05 s, default 0.15 s). Set 0 to disable. Takes effect immediately.",
      tagCdName: "Tag-In Cooldown",
      tagCdHint: "Global Tag-In cooldown shared across all characters (0 to 5 s, step 0.25 s, default 1 s). Starts immediately upon Tag-In.",
      assistCdName: "Assist Cooldown",
      assistCdHint: "Per-character Assist cooldown (0 to 5 s, step 0.25 s, default 1 s). Starts after the assist despawns or is taken over via Tag-In. Pressing Assist while already on field has no effect even at 0.",
      slowName: "Tag-Switch Slow Motion",
      slowLabels: ["Off (Default)", "On"],
      slowHint: "Triggers brief slow motion when manually tagging in another hero. Duration follows Entry Phase Duration (0 disables it).",
      tagOptName: "Tag-Out Optimization",
      tagOptLabels: ["Off (Default)", "On"],
      tagOptHint: "When enabled, lingering switched-out heroes automatically complete supported charge moves, direct Potential derivation chains (including directional & target-height checks), and ultimate follow-ups. Takes effect immediately.",
      assistOptName: "Assist Optimization",
      assistOptLabels: ["Off (Default)", "On"],
      assistOptHint: "When enabled, summoned Assists follow their dash attack with a full normal combo chain (including timed enhancements such as Tao 4-claw cap, Jin sheath variants, and Naoto dodge-cancel timing). Takes effect immediately.",
      comboOptModeName: "Combo Optimization",
      comboOptModeLabels: ["Classic (Default)", "Smart (WIP)", "Free (WIP)"],
      comboOptModeHint: "Select combo optimization mode: Classic (default preset rules and toggles), Smart (WIP, future context-aware utility AI; currently runs as Classic), or Free (WIP; currently runs as Classic). Takes effect immediately.",
      quickSellName: "Quick Sell Rewards",
      quickSellLabels: ["Off (Default)", "On"],
      quickSellHint: "When enabled, selling/skipping Potentials and Tactics skips the hold-to-confirm delay and secondary confirmation dialog. Takes effect immediately.",
      autoSellFullPotName: "Auto-Sell Excess Potentials",
      autoSellFullPotLabels: ["Off (Default)", "On"],
      autoSellFullPotHint: "When enabled, excess damage-bonus Potentials offered after maxing out a hero's Potentials are automatically sold without confirmation. Takes effect immediately.",
      autoSellStrategyName: "Auto-Sell Tactics",
      autoSellStrategyLabels: ["Off (Default)", "On"],
      autoSellStrategyHint: "When enabled, obtained Tactics and Tactic Upgrades are automatically sold (excludes Black Market tactics). Takes effect immediately.",
      masterModeName: "Master Mode",
      masterModeLabels: ["Off (Default)", "On"],
      masterModeHint: "Editable only outside battle. Grants all non-damage Potentials on start, greatly boosts initial HP/MP caps (ignoring meta-progression & crystals), and applies dynamic damage scaling as you progress.",
      skipHoldName: "Skip Other Hold Prompts",
      skipHoldLabels: ["Off (Default)", "On"],
      skipHoldHint: "When enabled, hold-to-confirm deploy buttons after selecting characters/Evotypes across modes require only a tiny brief hold instead of a full hold (excludes delete/unlock). Takes effect immediately.",
      lockEnabledName: "Lock-On System",
      lockEnabledLabels: ["On (Default)", "Off"],
      lockEnabledHint: "Provides a unified target reference for tag-in chasing, assists, and combo optimization. Red Lock: in range with clear line of sight; Green Lock: out of range; Yellow Lock: obstructed or unreachable; Unlocked: no target. When off, it defaults to unlocked and Optimization remains partially active. Takes effect immediately.",
      lockStyleName: "Lock-On Icon",
      lockStyleLabels: ["Starwing (Default)", "Up Triangle (Below)", "Down Triangle (Above)"],
      lockStyleHint: "Choose lock-on reticle style: Starwing, Up Triangle, or Down Triangle. Takes effect immediately.",
      lockScaleName: "Lock-On Size",
      lockScaleHint: "Drag to adjust lock-on marker scale (50% to 150%, step 5%, default 100%). Applies to all icon styles. Takes effect immediately.",
      lockOpacityName: "Lock-On Marker Opacity",
      lockOpacityHint: "Drag to adjust manual lock-on reticle opacity (0% to 100%, step 5%, default 100%). 0% keeps locking active while hiding the reticle. Takes effect immediately.",
      lockRedDistName: "Red Lock Distance",
      lockRedDistHint: "Drag to adjust Red Lock max distance (6 to 20 m, step 1 m, default 12 m). Targets beyond this distance show Green Lock. Very large Red Lock distance may cause off-screen chasing. Takes effect immediately.",
      lockVisKeyName: "Lock-On Visibility Key",
      lockVisKeyHint: "Temporarily shows or hides the lock-on reticle without changing its opacity setting or lock state (default R). Click and press a new key (Esc to cancel).",
      tagPrefixName: "Tag-In Prefix Key",
      tagPrefixHint: "Prefix combined with slot keys to Tag-In (default: None). Alt/Ctrl/Shift or any key; Backspace = None, Delete = Disabled, Esc = Cancel. Cannot match Assist prefix.",
      assistPrefixName: "Assist Prefix Key",
      assistPrefixHint: "Prefix combined with slot keys to summon an Assist (default: Alt). Alt/Ctrl/Shift or any key; Backspace = None, Delete = Disabled, Esc = Cancel. Cannot match Tag-In prefix.",
      prefixNone: "None",
      prefixDisabled: "Disabled",
      prefixListening: "Key / BS:None / Del:Off",
      prefixConflict: "Tag-In and Assist prefixes cannot share the same key (including both None). Press another key or Esc to cancel.",
      autoLockName: "Auto Lock-On",
      autoLockLabels: ["Off (Default)", "On"],
      autoLockHint: "When enabled and unlocked, automatically picks a target by priority: Boss > Elite > Red Lock > Nearest. Manual switching stays allowed; once locked (auto or manual), it stays locked until the target dies or disappears. Hold the lock key to temporarily suppress in the current room.",
      lockKeyName: "Lock-On Key",
      lockKeyHint: "Short press to lock / cycle visible enemies, hold to unlock. Click the key cell and press a new key or combo (Esc to cancel).",
      keyPrefix: "Slot Key ",
      keyHint: "Used together with the Tag-In / Assist prefix keys above. Click and press a single key (mouse side buttons supported). Press Esc to cancel.",
      keyListening: "Press key... (Esc)",
      resetName: "Reset Cross Tag Defaults",
      resetBtn: "Reset Defaults",
      resetHint: "Restore multiplier, squad size, squad HUD, prefix keys, and slot keys to default values.",
      resetOptName: "Reset Optimize Defaults",
      resetOptHint: "Restore slow motion, optimization mode, quick sell rewards, auto-sell options, and skip other hold prompts to default values.",
      resetLockName: "Reset Lock-On Defaults",
      resetLockHint: "Restore lock-on system, icon, marker size, opacity, Red Lock distance, auto lock-on, lock-on key, and visibility key to default values."
    };
  }

  function aliveObj(o) {
    try { return !!(o && (typeof o.Equals !== "function" || !o.Equals(null))); } catch (e) { return false; }
  }
  function killType(go, typeName) {
    try {
      var arr = go.GetComponents(tyOf(UE.Component));
      for (var i = arr.Length - 1; i >= 0; i--) {
        var c = arr.get_Item(i);
        if (c && c.GetType().Name === typeName) UE.Object.DestroyImmediate(c);
      }
    } catch (e) { }
  }
  function setText(tr, s) {
    try {
      if (!aliveObj(tr)) return;
      var t = tr.GetComponent(tyOf(TMP.TMP_Text));
      if (!t) return;
      killType(tr.gameObject, "UILocale");
      t.text = s;
    } catch (e) { }
  }
  function findChildDeep(tr, targetName) {
    if (!aliveObj(tr)) return null;
    try {
      for (var i = 0; i < tr.childCount; i++) {
        var ch = tr.GetChild(i);
        if (!ch) continue;
        if (String(ch.name) === targetName) return ch;
        var deep = findChildDeep(ch, targetName);
        if (deep) return deep;
      }
    } catch (e) { }
    return null;
  }
  function setActiveSafe(trOrGo, v) {
    try {
      if (!aliveObj(trOrGo)) return;
      var go = trOrGo.gameObject ? trOrGo.gameObject : trOrGo;
      if (aliveObj(go)) go.SetActive(!!v);
    } catch (e) { }
  }

  var CAPTURE_KEYS = (function () {
    var list = [];
    for (var i = 0; i <= 9; i++) list.push("Alpha" + i);
    for (var f = 1; f <= 12; f++) list.push("F" + f);
    for (var c = 65; c <= 90; c++) list.push(String.fromCharCode(c));
    for (var k = 0; k <= 9; k++) list.push("Keypad" + k);
    return list.concat([
      "Space", "Tab", "BackQuote", "Minus", "Equals",
      "LeftBracket", "RightBracket", "Backslash", "Semicolon", "Quote",
      "Comma", "Period", "Slash",
      "Insert", "Delete", "Home", "End", "PageUp", "PageDown",
      "UpArrow", "DownArrow", "LeftArrow", "RightArrow",
      "Mouse3", "Mouse4", "Mouse5", "Mouse6"
    ]);
  })();

  /* Native flat key button inside DashSettings row:
     Clones Controller1's official ButtonElement1 into DashSwitcher's right slot
     (-412 .. -42, centered at -227 from right edge of row), preserving DashSettings's
     SubBg, Select, and left Name column cleanly. */
  function buildKeyCellInRow(row, swT, remapBtnTpl, labelStr, onClickFn, onSelectFn, onDeselectFn, UI) {
    var rtType = tyOf(UE.RectTransform);
    var btnType = tyOf(UE.UI.Button);
    var imgType = tyOf(UE.UI.Image);
    var tmpType = tyOf(TMP.TMP_Text);
    var go = null, btn = null, graphic = null, lblTr = null;
    var normalColor = null;

    if (aliveObj(remapBtnTpl)) {
      go = UE.Object.Instantiate(remapBtnTpl.gameObject, row, false);
      go.name = "KeyCellBtn";
      go.SetActive(true);
      killType(go, "JsBehaviour");
      killType(go, "JsInjector");
      var hlg = null;
      try { hlg = go.GetComponent(tyOf(UE.UI.HorizontalLayoutGroup)); } catch (eH) { }
      if (hlg) hlg.enabled = false;

      setActiveSafe(go.transform.Find("ImageWarning"), false);
      setActiveSafe(go.transform.Find("ImageLock"), false);
      setActiveSafe(go.transform.Find("Image"), false);

      btn = go.GetComponent(btnType);
      graphic = go.GetComponent(imgType);
      if (graphic) {
        try { normalColor = graphic.color; } catch (eNc) { }
      }
      if (btn) {
        try { btn.onClick.RemoveAllListeners(); } catch (eRl) { }
      }

      lblTr = go.transform.Find("Text");
      if (aliveObj(lblTr)) {
        killType(lblTr.gameObject, "UILocale");
        var lRt0 = lblTr.GetComponent(rtType);
        if (lRt0) {
          lRt0.anchorMin = new UE.Vector2(0, 0);
          lRt0.anchorMax = new UE.Vector2(1, 1);
          lRt0.pivot = new UE.Vector2(0.5, 0.5);
          lRt0.offsetMin = new UE.Vector2(12, 2);
          lRt0.offsetMax = new UE.Vector2(-12, -2);
        }
        var t0 = lblTr.GetComponent(tmpType);
        if (t0) {
          try { t0.alignment = TMP.TextAlignmentOptions.Center; } catch (eAl0) { }
          try { t0.raycastTarget = false; } catch (eRc0) { }
          t0.text = labelStr;
        }
      }
    } else {
      // Fallback: sleek dark rectangle matching Controller1's flat style
      go = new UE.GameObject("KeyCellBtn");
      go.transform.SetParent(row, false);
      go.AddComponent(rtType);
      var rawImg = go.AddComponent(tyOf(UE.UI.RawImage));
      try { rawImg.texture = UE.Texture2D.whiteTexture; } catch (eTx) { }
      normalColor = new UE.Color(0.11, 0.115, 0.13, 0.96);
      rawImg.color = normalColor;
      graphic = rawImg;
      btn = go.AddComponent(btnType);
      btn.targetGraphic = rawImg;

      var nameTr = row.Find("Name");
      if (aliveObj(nameTr)) {
        var lblGo = UE.Object.Instantiate(nameTr.gameObject, go.transform, false);
        lblGo.name = "Text";
        killType(lblGo, "UILocale");
        lblTr = lblGo.transform;
        var lRt1 = lblGo.GetComponent(rtType);
        if (lRt1) {
          lRt1.anchorMin = new UE.Vector2(0, 0);
          lRt1.anchorMax = new UE.Vector2(1, 1);
          lRt1.pivot = new UE.Vector2(0.5, 0.5);
          lRt1.offsetMin = new UE.Vector2(12, 2);
          lRt1.offsetMax = new UE.Vector2(-12, -2);
        }
        var t1 = lblGo.GetComponent(tmpType);
        if (t1) {
          try { t1.alignment = TMP.TextAlignmentOptions.Center; } catch (eAl1) { }
          try { t1.raycastTarget = false; } catch (eRc1) { }
          t1.text = labelStr;
        }
      }
    }

    // Position cleanly inside DashSwitcher's right column (-412 .. -42, center -227 from right edge)
    var rt = go.GetComponent(rtType);
    if (rt) {
      rt.anchorMin = new UE.Vector2(1, 0.5);
      rt.anchorMax = new UE.Vector2(1, 0.5);
      rt.pivot = new UE.Vector2(0.5, 0.5);
      rt.anchoredPosition = new UE.Vector2(-227, 0);
      rt.sizeDelta = new UE.Vector2(368, 52);
      rt.localScale = new UE.Vector3(1, 1, 1);
    }
    if (aliveObj(swT)) UE.Object.DestroyImmediate(swT.gameObject);

    if (btn && onClickFn) btn.onClick.AddListener(onClickFn);
    if (btn && UI && typeof UI.BindSelectEvent === "function" && onSelectFn) UI.BindSelectEvent(btn, onSelectFn);
    if (btn && UI && typeof UI.BindDeselectEvent === "function" && onDeselectFn) UI.BindDeselectEvent(btn, onDeselectFn);

    return {
      go: go,
      btn: btn,
      img: graphic,
      normalColor: normalColor || new UE.Color(0.24, 0.25, 0.28, 1),
      listenColor: new UE.Color(0.56, 0.58, 0.63, 1),
      labelTr: lblTr
    };
  }

  function ensureCrossTagTab(win) {
    if (!win || !win.CsObj) return;
    var root = win.CsObj.transform;
    var tabs = root.Find("TabList");
    var pages = root.Find("PageList");
    if (!tabs || !pages) return;

    var state = win.__ctSetState;
    var haveMain = tabs.Find("TabCrossTag");
    var haveOpt = tabs.Find("TabCrossTagOpt");
    var haveLock = tabs.Find("TabCrossTagLock");
    if (aliveObj(haveMain) && aliveObj(haveOpt) && aliveObj(haveLock)) {
      if (state && typeof state.syncAll === "function") state.syncAll();
      return;
    }

    var UI = (typeof UIUtil_1 !== "undefined" && UIUtil_1 && UIUtil_1.default) ? UIUtil_1.default : null;
    var AU = (typeof AudioUtil_1 !== "undefined" && AudioUtil_1 && AudioUtil_1.default) ? AudioUtil_1.default : null;
    var srcTab = tabs.Find("TabMisc");
    var srcPage = pages.Find("MiscSettingsWidget");
    if (!aliveObj(srcTab) || !aliveObj(srcPage)) return;

    var ctrl1Page = pages.Find("Controller1");
    var remapBtnTpl = ctrl1Page ? findChildDeep(ctrl1Page, "ButtonElement1") : null;
    var audioPage = pages.Find("AudioSettingsWidget");
    var tplAudioVal = audioPage ? findChildDeep(audioPage, "TemplateValue") : null;

    var meta = metaTexts();
    var swType = tyOf(cs.NOAH.UI.Switcher);
    var rtType = tyOf(UE.RectTransform);
    var sliderType = tyOf(UE.UI.Slider);
    var selType = tyOf(UE.UI.Selectable);
    var btnType = tyOf(UE.UI.Button);
    var inputGroupType = (cs.GamePlay && cs.GamePlay.InputGroup) ? tyOf(cs.GamePlay.InputGroup) : null;
    var layoutElemType = tyOf(UE.UI.LayoutElement);
    var scrollRectType = tyOf(UE.UI.ScrollRect);
    var tmpType = tyOf(TMP.TMP_Text);
    var strListType = null;
    try { strListType = pu.$generic(cs.System.Collections.Generic.List$1, cs.System.String); } catch (eG) { }

    function setListeningInputLock(locked) {
      try {
        var U = (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) ? Util_1.U : null;
        if (U && typeof U.SetUIActionLock === "function") U.SetUIActionLock(!!locked);
      } catch (eLock) { }
      try {
        var U2 = (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) ? Util_1.U : null;
        if (U2 && cs.GamePlay && cs.GamePlay.InputGroupRoot && win && win.CsObj) {
          var ig = U2.GetComponentInParent(win.CsObj, cs.GamePlay.InputGroupRoot);
          if (ig && typeof ig.enabled === "boolean") ig.enabled = !locked;
        }
      } catch (eIg) { }
    }

    function sameObj(a, b) {
      if (!a || !b) return false;
      if (a === b) return true;
      try { return typeof a.Equals === "function" && !!a.Equals(b); } catch (e) { return false; }
    }

    state = win.__ctSetState = {
      listeningSlot: -1,
      listenDelay: 0,
      restoreInputDelay: 0,
      pendingFocusTab: null,
      pendingFocusDelay: 0,
      keyRows: [],
      keyRowObjs: [],
      tabContexts: [],
      syncAll: null,
      refreshKeyLabels: null,
      setInputLock: setListeningInputLock,
      stopListening: function (cancelRestore) {
        this.listeningSlot = -1;
        this.listenDelay = 0;
        if (cancelRestore) {
          this.restoreInputDelay = 0;
          setListeningInputLock(false);
        } else {
          this.restoreInputDelay = 2;
        }
        if (this.refreshKeyLabels) this.refreshKeyLabels();
      }
    };

    var baseTabIdx = srcTab.GetSiblingIndex();

    function createTabPage(spec) {
      var oldTab = tabs.Find(spec.tabName);
      if (aliveObj(oldTab)) { try { UE.Object.DestroyImmediate(oldTab.gameObject); } catch (eDt) { } }
      var oldPage = pages.Find(spec.pageName);
      if (aliveObj(oldPage)) { try { UE.Object.DestroyImmediate(oldPage.gameObject); } catch (eDp) { } }

      var wasOn = srcPage.gameObject.activeSelf;
      srcPage.gameObject.SetActive(false);
      var page = UE.Object.Instantiate(srcPage.gameObject, pages, false);
      page.name = spec.pageName;
      srcPage.gameObject.SetActive(wasOn);
      killType(page, "JsBehaviour");
      killType(page, "JsInjector");

      var pt = page.transform;
      var content = pt.Find("Scroll View/Viewport/Content");
      var btnBottom = pt.Find("Buttons");
      if (btnBottom) btnBottom.gameObject.SetActive(false);
      var tplSwitch = content ? content.Find("DashSettings") : null;
      if (!content || !tplSwitch) {
        try { UE.Object.DestroyImmediate(page); } catch (eDf) { }
        return null;
      }

      var styleListTr = content.Find("StyleList");
      var tplWidgetStyle = (styleListTr && styleListTr.childCount > 0) ? styleListTr.GetChild(0) : findChildDeep(content, "WidgetStyle");

      var dT = pt.Find("SettingDetail/DetailTitleText");
      var dC = pt.Find("SettingDetail/DetailContentText");
      function showDetail(title, hint) {
        try {
          var sd = pt.Find("SettingDetail");
          if (sd) sd.gameObject.SetActive(true);
          setText(dT, title || "");
          setText(dC, hint || "");
        } catch (eD) { }
      }

      var pageInputGroup = null;
      try {
        if (inputGroupType) {
          pageInputGroup =
            page.GetComponent(inputGroupType) ||
            page.GetComponentInChildren(inputGroupType, true) ||
            page.GetComponentInParent(inputGroupType, true) ||
            (win && win.CsObj ? (win.CsObj.GetComponent(inputGroupType) || win.CsObj.GetComponentInParent(inputGroupType, true)) : null);
          if (aliveObj(pageInputGroup)) {
            log("inputGroup[" + spec.tabName + "] found on " + pageInputGroup.gameObject.name);
          } else {
            log("inputGroup[" + spec.tabName + "] NOT FOUND");
          }
        }
      } catch (eIg0) { pageInputGroup = null; log("inputGroup[" + spec.tabName + "] EXC " + eIg0); }
      var ctx = {
        tabName: spec.tabName,
        page: page,
        inputGroup: pageInputGroup,
        allRowSels: [],
        activeRowSel: null,
        rowNavList: [],
        firstSelect: null,
        syncFns: [],
        defaultTitle: spec.defaultTitle || "",
        defaultHint: spec.defaultHint || "",
        showDetail: showDetail,
        refreshNav: null,
        syncAll: null
      };

      function registerRowSel(selTr) {
        if (!aliveObj(selTr)) return;
        for (var ri = 0; ri < ctx.allRowSels.length; ri++) {
          if (sameObj(ctx.allRowSels[ri], selTr)) return;
        }
        ctx.allRowSels.push(selTr);
      }
      function setSelectedRowVisual(selTr) {
        ctx.activeRowSel = aliveObj(selTr) ? selTr : null;
        for (var rsi = 0; rsi < ctx.allRowSels.length; rsi++) {
          var s = ctx.allRowSels[rsi];
          setActiveSafe(s, !!(ctx.activeRowSel && sameObj(s, ctx.activeRowSel)));
        }
      }
      function clearRowSelIfActive(selTr) {
        if (!selTr) return;
        if (sameObj(ctx.activeRowSel, selTr)) ctx.activeRowSel = null;
        setActiveSafe(selTr, false);
      }

      var scrollViewTr = pt.Find("Scroll View");
      var scrollRect = scrollViewTr ? scrollViewTr.GetComponent(scrollRectType) : null;
      try {
        if (aliveObj(scrollViewTr) && scrollViewTr.gameObject) {
          var mbs = scrollViewTr.gameObject.GetComponents(tyOf(UE.MonoBehaviour));
          if (mbs) {
            for (var mbi = 0; mbi < mbs.Length; mbi++) {
              var mb = mbs[mbi];
              if (mb && mb.GetType && String(mb.GetType().Name) === "NavigationSnap") {
                mb.enabled = false;
              }
            }
          }
        }
      } catch (eNs) { }

      var viewportTr = pt.Find("Scroll View/Viewport");
      var viewportRt = viewportTr ? viewportTr.GetComponent(rtType) : null;
      var contentRt = content ? content.GetComponent(rtType) : null;
      try {
        var sbFix = scrollRect ? scrollRect.verticalScrollbar : null;
        if (sbFix && aliveObj(sbFix)) {
          var sbFixRt = sbFix.GetComponent ? sbFix.GetComponent(rtType) : null;
          if (sbFixRt) {
            sbFixRt.anchorMin = new UE.Vector2(1, 0);
            sbFixRt.anchorMax = new UE.Vector2(1, 1);
            sbFixRt.pivot = new UE.Vector2(1, 0.5);
            sbFixRt.anchoredPosition = new UE.Vector2(-4, 0);
            sbFixRt.sizeDelta = new UE.Vector2(6, -12);
          }
        }
      } catch (eSbFix) { }

      var contentSpacing = 18;
      try {
        var vlg = content ? content.GetComponent(tyOf(UE.UI.VerticalLayoutGroup)) : null;
        if (vlg && isFinite(Number(vlg.spacing))) contentSpacing = Number(vlg.spacing);
      } catch (eSp) { }
      try {
        if (aliveObj(contentRt)) contentRt.anchoredPosition = new UE.Vector2(contentRt.anchoredPosition.x, 0);
      } catch (eCp0) { }

      var tplRowRt = tplSwitch ? tplSwitch.GetComponent(rtType) : null;
      var tplRowHeight = (tplRowRt && tplRowRt.sizeDelta) ? Number(tplRowRt.sizeDelta.y) || 0 : 0;

      function refreshScrollBounds(visCount, resetTop) {
        try {
          if (!aliveObj(contentRt) || !aliveObj(viewportRt)) return;
          UE.UI.LayoutRebuilder.MarkLayoutForRebuild(contentRt);
          try { if (UE.Canvas && UE.Canvas.ForceUpdateCanvases) UE.Canvas.ForceUpdateCanvases(); } catch (eCu) { }
          UE.UI.LayoutRebuilder.ForceRebuildLayoutImmediate(contentRt);
          var vpH = Number(viewportRt.rect.height) || 0;
          var ctH = Number(contentRt.rect.height) || 0;
          var rowH = tplRowHeight > 0 ? tplRowHeight : 65;
          var expH = visCount > 0 ? (visCount * rowH + Math.max(0, visCount - 1) * contentSpacing) : 0;
          if (expH > 0 && ctH < expH - 2) {
            contentRt.sizeDelta = new UE.Vector2(contentRt.sizeDelta.x, expH);
            ctH = expH;
          }
          var maxY = Math.max(0, ctH - vpH);
          var curY = resetTop ? 0 : (Number(contentRt.anchoredPosition.y) || 0);
          var clampedY = Math.max(0, Math.min(maxY, curY));
          contentRt.anchoredPosition = new UE.Vector2(contentRt.anchoredPosition.x, clampedY);
          if (scrollRect) {
            if (scrollRect.StopMovement) scrollRect.StopMovement();
            try { if (typeof scrollRect.Rebuild === "function") scrollRect.Rebuild(UE.UI.CanvasUpdate.PostLayout); } catch (eSr) { }
            try {
              if (maxY > 0) scrollRect.verticalNormalizedPosition = Math.max(0, Math.min(1, 1 - (clampedY / maxY)));
              else scrollRect.verticalNormalizedPosition = 1;
            } catch (eVn) { }
          }
          var srW = 0;
          try { var srRt = scrollViewTr ? scrollViewTr.GetComponent(rtType) : null; if (srRt) srW = Math.round(srRt.rect.width); } catch (eSrW) { }
          log("scroll[" + spec.tabName + "] vis=" + visCount + " srW=" + srW + " vpW=" + Math.round(viewportRt.rect.width) + " vpH=" + Math.round(vpH) + " ctH=" + Math.round(ctH) + " y=" + Math.round(clampedY) + " maxY=" + Math.round(maxY));
        } catch (eSb) { log("refreshScrollBounds EXC " + eSb); }
      }

      function scrollRowIntoView(rowTr) {
        try {
          if (!aliveObj(rowTr) || !aliveObj(contentRt) || !aliveObj(viewportRt)) return;
          var vpH = Number(viewportRt.rect.height) || 0;
          var ctH = Number(contentRt.rect.height) || 0;
          if (!(vpH > 0) || ctH <= vpH + 1) return;
          var maxY = Math.max(0, ctH - vpH);
          var rRt = rowTr.GetComponent(rtType);
          if (!rRt) return;
          var rowTop = -Number(rRt.anchoredPosition.y) - (1 - Number(rRt.pivot.y)) * Number(rRt.rect.height);
          var rowBot = rowTop + Number(rRt.rect.height);
          var curY = Number(contentRt.anchoredPosition.y) || 0;
          var pad = 16;
          var nextY = curY;
          if (rowTop - pad < curY) nextY = Math.max(0, rowTop - pad);
          else if (rowBot + pad > curY + vpH) nextY = Math.min(maxY, rowBot + pad - vpH);
          if (Math.abs(nextY - curY) > 0.5) {
            contentRt.anchoredPosition = new UE.Vector2(contentRt.anchoredPosition.x, nextY);
            if (scrollRect) {
              if (scrollRect.StopMovement) scrollRect.StopMovement();
              try { scrollRect.verticalNormalizedPosition = Math.max(0, Math.min(1, 1 - (nextY / maxY))); } catch (eVns) { }
            }
          }
        } catch (eScr) { }
      }

      function normalizeRowSize(rowObj) {
        try {
          if (!aliveObj(rowObj) || !(tplRowHeight > 0)) return;
          var rRt = rowObj.GetComponent(rtType);
          if (rRt && Math.abs((Number(rRt.sizeDelta.y) || 0) - tplRowHeight) > 2) {
            rRt.sizeDelta = new UE.Vector2(rRt.sizeDelta.x, tplRowHeight);
          }
          var le = layoutElemType ? rowObj.GetComponent(layoutElemType) : null;
          if (le) {
            if (le.preferredHeight > 0) le.preferredHeight = tplRowHeight;
            if (le.minHeight > 0) le.minHeight = tplRowHeight;
          }
        } catch (eSz) { }
      }

      function registerNavRow(selComp, rowTr) {
        try {
          if (!aliveObj(selComp)) return;
          var s = selComp.GetComponent ? selComp.GetComponent(selType) : selComp;
          if (!aliveObj(s)) s = selComp;
          ctx.rowNavList.push({ sel: s, row: rowTr });
        } catch (eRg) { }
      }

      var keptRows = [];
      function keepRow(goOrTr) {
        if (!goOrTr) return;
        var tr = goOrTr.transform ? goOrTr.transform : goOrTr;
        if (tr) keptRows.push(tr);
      }

      var reusedTplSwitch = false;
      function grabSwitchRow() {
        if (!reusedTplSwitch) {
          reusedTplSwitch = true;
          keepRow(tplSwitch);
          return tplSwitch;
        }
        var r = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
        keepRow(r);
        return r;
      }

      function addSliderRow(opts) {
        var rowGo = null, sl = null, textVal = null, selTr = null;
        if (aliveObj(tplWidgetStyle)) {
          rowGo = UE.Object.Instantiate(tplWidgetStyle.gameObject, content, false);
          rowGo.name = "CT_" + opts.key;
          rowGo.SetActive(true);
          killType(rowGo, "JsBehaviour");
          killType(rowGo, "JsInjector");
          var rt = rowGo.transform;
          setActiveSafe(findChildDeep(rt, "NodeSample"), false);
          setActiveSafe(findChildDeep(rt, "Line"), false);
          setText(findChildDeep(rt, "TextName"), opts.name);
          selTr = findChildDeep(rt, "ValSelect");
          setActiveSafe(selTr, false);
          textVal = findChildDeep(rt, "TextTierValue");
          if (aliveObj(textVal)) {
            killType(textVal.gameObject, "UILocale");
            var tvRt = textVal.GetComponent(rtType);
            if (tvRt) {
              tvRt.anchorMin = new UE.Vector2(1, 0.5);
              tvRt.anchorMax = new UE.Vector2(1, 0.5);
              tvRt.pivot = new UE.Vector2(1, 0.5);
              tvRt.anchoredPosition = new UE.Vector2(-18, 0);
              tvRt.sizeDelta = new UE.Vector2(108, 44);
            }
            var tvTmp = textVal.GetComponent(tmpType);
            if (tvTmp) {
              try { tvTmp.alignment = TMP.TextAlignmentOptions.Right; } catch (eAl) { }
              try { tvTmp.raycastTarget = false; } catch (eRc) { }
            }
          }
          var slTr = findChildDeep(rt, "SliderStyleTier");
          if (aliveObj(slTr)) {
            var slRt = slTr.GetComponent(rtType);
            if (slRt) {
              try {
                var aMinX = Number(slRt.anchorMin.x) || 0;
                var aMaxX = Number(slRt.anchorMax.x) || 0;
                if (aMaxX > aMinX + 0.01) {
                  slRt.offsetMax = new UE.Vector2(Number(slRt.offsetMax.x) - 108, slRt.offsetMax.y);
                } else if (aMinX > 0.5) {
                  slRt.sizeDelta = new UE.Vector2(Math.max(160, Number(slRt.sizeDelta.x) - 108), slRt.sizeDelta.y);
                  slRt.anchoredPosition = new UE.Vector2(Number(slRt.anchoredPosition.x) - 108 * (1 - Number(slRt.pivot.x)), slRt.anchoredPosition.y);
                }
              } catch (eSlRt) { }
            }
          }
          sl = slTr ? slTr.GetComponent(sliderType) : null;
        } else if (aliveObj(tplAudioVal)) {
          rowGo = UE.Object.Instantiate(tplAudioVal.gameObject, content, false);
          rowGo.name = "CT_" + opts.key;
          rowGo.SetActive(true);
          killType(rowGo, "JsBehaviour");
          killType(rowGo, "JsInjector");
          var rt2 = rowGo.transform;
          setText(findChildDeep(rt2, "TextName"), opts.name);
          textVal = findChildDeep(rt2, "TextVal");
          selTr = findChildDeep(rt2, "Select");
          setActiveSafe(selTr, false);
          setActiveSafe(findChildDeep(rt2, "Handle"), false);
          var slTr2 = findChildDeep(rt2, "Slider");
          sl = slTr2 ? slTr2.GetComponent(sliderType) : null;
        }

        if (rowGo && sl) {
          keepRow(rowGo);
          var step = opts.step || 1;
          var minV = opts.min;
          var maxV = opts.max;
          var maxTick = Math.round((maxV - minV) / step);
          var toTick = function (v) {
            var nv = Number(v);
            if (!isFinite(nv)) nv = minV;
            var t = Math.round((nv - minV) / step);
            return Math.max(0, Math.min(maxTick, t));
          };
          var fromTick = function (t) {
            var val = minV + Math.round(Number(t)) * step;
            return Math.max(minV, Math.min(maxV, Math.round(val * 1000) / 1000));
          };
          var fmt = opts.format || function (v, locked) { return String(v) + (locked ? meta.multLockedSuffix : ""); };

          try { sl.onValueChanged.RemoveAllListeners(); } catch (eRl) { }
          sl.minValue = 0;
          sl.maxValue = maxTick;
          sl.wholeNumbers = true;

          var getVal = opts.get || function () { return getOpt(opts.key); };
          var lockCheck = opts.isLocked || function () { return false; };
          var initLocked = !!lockCheck();
          var initVal = Number(getVal());
          sl.value = toTick(initVal);
          setText(textVal, fmt(fromTick(toTick(initVal)), initLocked));

          sl.onValueChanged.AddListener(function (tickVal) {
            var locked = !!lockCheck();
            if (locked) {
              var curV = Number(getVal());
              var lt = toTick(curV);
              try {
                if (typeof sl.SetValueWithoutNotify === "function") sl.SetValueWithoutNotify(lt);
                else sl.value = lt;
              } catch (eRev) { }
              setText(textVal, fmt(fromTick(lt), true));
              return;
            }
            var nv = fromTick(tickVal);
            setOpt(opts.key, opts.asString ? String(nv) : nv);
            setText(textVal, fmt(nv, false));
          });

          registerRowSel(selTr);
          if (UI && typeof UI.BindSelectEvent === "function") {
            UI.BindSelectEvent(sl, function () {
              showDetail(opts.name, opts.hint);
              setSelectedRowVisual(selTr);
              scrollRowIntoView(rowGo.transform);
            });
          }
          if (UI && typeof UI.BindDeselectEvent === "function") {
            UI.BindDeselectEvent(sl, function () {
              clearRowSelIfActive(selTr);
            });
          }
          if (!ctx.firstSelect) ctx.firstSelect = sl.gameObject;
          normalizeRowSize(rowGo);
          registerNavRow(sl, rowGo.transform);
          ctx.syncFns.push(function () {
            var locked = !!lockCheck();
            var v = Number(getVal());
            var t = toTick(v);
            try { sl.interactable = !locked; } catch (eI) { }
            try {
              if (typeof sl.SetValueWithoutNotify === "function") sl.SetValueWithoutNotify(t);
              else sl.value = t;
            } catch (eSv) { try { sl.value = t; } catch (eSv2) { } }
            setText(textVal, fmt(fromTick(t), locked));
          });
          return true;
        }
        if (rowGo) { try { UE.Object.DestroyImmediate(rowGo); } catch (eDr) { } }

        // Fallback switcher if slider templates are unavailable
        var fbVals = [], fbLabels = [];
        var stepFb = opts.step || 1;
        var cntFb = Math.round((opts.max - opts.min) / stepFb);
        for (var fi = 0; fi <= cntFb; fi++) {
          var fv = Math.round((opts.min + fi * stepFb) * 1000) / 1000;
          fbVals.push(String(fv));
          fbLabels.push(opts.format ? opts.format(fv, false) : String(fv));
        }
        addSwitcherRow(opts.key, opts.name, fbVals, fbLabels, opts.hint, {
          get: opts.get,
          isLocked: opts.isLocked,
          asNumber: !opts.asString
        });
        return false;
      }

      function addSwitcherRow(key, nameStr, values, labels, hintStr, extra) {
        extra = extra || {};
        var row = grabSwitchRow();
        row.name = "CT_" + key;
        row.gameObject.SetActive(true);
        setText(row.Find("Name"), nameStr);
        var rowSel = row.Find("Select");
        setActiveSafe(rowSel, false);
        registerRowSel(rowSel);

        var swT = null;
        for (var k = 0; k < row.childCount; k++) {
          var kc = row.GetChild(k);
          if (kc && swType && kc.GetComponent(swType)) { swT = kc; break; }
        }
        if (!swT) return null;
        var sw = swT.GetComponent(swType);
        swT.name = "Switcher_" + key;

        var lockedLabels = extra.isLocked ? labels.map(function (lb) { return lb + meta.multLockedSuffix; }) : null;
        function applyOpts(isLocked) {
          if (!strListType) return;
          var arr = (isLocked && lockedLabels) ? lockedLabels : labels;
          var lst = new strListType();
          arr.forEach(function (lb) { lst.Add(lb); });
          sw.Options = lst;
        }
        var getFn = extra.get || function () { return getOpt(key); };
        var lockCheck = extra.isLocked || function () { return false; };
        sw.ValueNoSeedCallBack = 0;
        applyOpts(!!lockCheck());
        var curIdx = values.indexOf(String(getFn()));
        sw.ValueNoSeedCallBack = curIdx < 0 ? 0 : curIdx;

        if (UI && typeof UI.BindSwitchEvent === "function") {
          UI.BindSwitchEvent(sw, function (v) {
            if (lockCheck()) {
              var oldIdx = values.indexOf(String(getFn()));
              sw.ValueNoSeedCallBack = oldIdx < 0 ? 0 : oldIdx;
              return;
            }
            var rawVal = values[v] !== undefined ? values[v] : values[0];
            setOpt(key, extra.asNumber ? Number(rawVal) : rawVal);
            if (extra.onChanged) extra.onChanged(rawVal);
          });
        }
        if (UI && typeof UI.BindSelectEvent === "function") {
          UI.BindSelectEvent(sw, function () { showDetail(nameStr, hintStr); setSelectedRowVisual(rowSel); scrollRowIntoView(row); });
        }
        if (UI && typeof UI.BindDeselectEvent === "function") {
          UI.BindDeselectEvent(sw, function () { clearRowSelIfActive(rowSel); });
        }
        /* Keep Switcher's internal < / > Buttons mouse-clickable while preventing InputGroup from navigating onto them */
        try {
          if (btnType && swT) {
            var childBtns = swT.gameObject.GetComponentsInChildren(btnType, true);
            if (childBtns) {
              for (var cbi = 0; cbi < childBtns.Length; cbi++) {
                var cb = childBtns[cbi];
                if (!cb) continue;
                var cbn = cb.navigation;
                cbn.mode = UE.UI.Navigation.Mode.None;
                cb.navigation = cbn;
              }
            }
          }
        } catch (eCbn) { }
        normalizeRowSize(row.gameObject);
        registerNavRow(sw, row);
        ctx.syncFns.push(function () {
          var locked = !!lockCheck();
          applyOpts(locked);
          var idx = values.indexOf(String(getFn()));
          sw.ValueNoSeedCallBack = idx < 0 ? 0 : idx;
          try { sw.interactable = !locked; } catch (eIs) { }
        });
        if (!ctx.firstSelect) ctx.firstSelect = swT.gameObject;
        return row;
      }

      function addKeyCellRow(rowName, titleStr, hintStr, initLabel, onClickFn, keyKind, trackIdx) {
        var row = grabSwitchRow();
        row.name = rowName;
        row.gameObject.SetActive(true);
        setText(row.Find("Name"), titleStr);
        var rowSel = row.Find("Select");
        setActiveSafe(rowSel, false);
        registerRowSel(rowSel);
        var swT = null;
        for (var k = 0; k < row.childCount; k++) {
          var kc = row.GetChild(k);
          if (kc && swType && kc.GetComponent(swType)) { swT = kc; break; }
        }
        var built = buildKeyCellInRow(
          row,
          swT,
          remapBtnTpl,
          initLabel,
          function () { setSelectedRowVisual(rowSel); onClickFn(); },
          function () { showDetail(titleStr, hintStr); setSelectedRowVisual(rowSel); scrollRowIntoView(row); },
          function () { clearRowSelIfActive(rowSel); },
          UI
        );
        if (built) {
          if (keyKind === true || keyKind === "lock") built.keyKind = "lock";
          else if (typeof keyKind === "string") built.keyKind = keyKind;
          if (trackIdx !== undefined) built.tagSlotIdx = trackIdx;
        }
        normalizeRowSize(row.gameObject);
        registerNavRow(built && built.btn, row);
        if (!ctx.firstSelect && built && built.btn) ctx.firstSelect = built.btn.gameObject;
        return { row: row, built: built };
      }

      // Build this tab's rows BEFORE pruning leftover template children
      spec.build({
        addSliderRow: addSliderRow,
        addSwitcherRow: addSwitcherRow,
        addKeyCellRow: addKeyCellRow,
        ctx: ctx
      });

      // Prune all original Misc rows that we didn't keep
      for (var i = content.childCount - 1; i >= 0; i--) {
        var ch = content.GetChild(i);
        var keep = false;
        for (var ki = 0; ki < keptRows.length; ki++) {
          if (sameObj(ch, keptRows[ki])) { keep = true; break; }
        }
        if (!keep) UE.Object.DestroyImmediate(ch.gameObject);
      }
      // Guarantee sibling order matches keptRows order
      for (var si = 0; si < keptRows.length; si++) {
        try { keptRows[si].SetSiblingIndex(si); } catch (eOrd) { }
      }

      ctx.refreshNav = function (resetTop) {
        var visCount = 0;
        try {
          if (spec.filterVisible) spec.filterVisible();
          var vis = [];
          for (var vi = 0; vi < ctx.rowNavList.length; vi++) {
            var it = ctx.rowNavList[vi];
            if (!it || !aliveObj(it.sel)) continue;
            if (it.row && aliveObj(it.row.gameObject) && !it.row.gameObject.activeSelf) continue;
            vis.push(it);
          }
          visCount = vis.length;
          for (var ni = 0; ni < vis.length; ni++) {
            var item = vis[ni];
            var nav = item.sel.navigation;
            nav.mode = UE.UI.Navigation.Mode.Explicit;
            try { nav.wrapAround = false; } catch (eWa) { }
            nav.selectOnUp = (ni > 0) ? vis[ni - 1].sel : null;
            nav.selectOnDown = (ni + 1 < vis.length) ? vis[ni + 1].sel : null;
            nav.selectOnLeft = null;
            nav.selectOnRight = null;
            item.sel.navigation = nav;
          }
          if (vis.length > 0 && aliveObj(vis[0].sel)) {
            ctx.firstSelect = vis[0].sel.gameObject;
          }
          if (ctx.inputGroup && aliveObj(ctx.inputGroup) && ctx.page.activeInHierarchy) {
            if (vis.length > 0 && aliveObj(vis[0].sel)) {
              try { ctx.inputGroup.DefaultSelectable = vis[0].sel; } catch (eDs) { }
            }
            try { if (typeof ctx.inputGroup.SetSelectableDirty === "function") ctx.inputGroup.SetSelectableDirty(); } catch (eSd1) { }
            try { if (typeof ctx.inputGroup.SetNavigationDirty === "function") ctx.inputGroup.SetNavigationDirty(); } catch (eNd1) { }
          }
        } catch (eNav) { log("wireRowNavigation[" + spec.tabName + "] EXC " + eNav); }
        refreshScrollBounds(visCount, !!resetTop);
      };

      ctx.syncAll = function (resetTop) {
        for (var fi = 0; fi < ctx.syncFns.length; fi++) ctx.syncFns[fi]();
        if (ctx.refreshNav) ctx.refreshNav(resetTop);
        if (state.refreshKeyLabels) state.refreshKeyLabels();
      };

      showDetail(ctx.defaultTitle, ctx.defaultHint);

      var tab = UE.Object.Instantiate(srcTab.gameObject, tabs, false);
      tab.name = spec.tabName;
      killType(tab, "UIToggleObjects");
      killType(tab, "ToggleChangeHandler");
      tab.transform.SetSiblingIndex(baseTabIdx + spec.order);
      setText(tab.transform.Find("Label"), spec.tabLabel);

      var tg = tab.GetComponent(tyOf(UE.UI.Toggle));
      if (tg) {
        tg.isOn = false;
        var sel = tab.transform.Find("Selected");
        setActiveSafe(sel, false);
        tg.onValueChanged.AddListener(function () {
          var on = tg.isOn;
          page.SetActive(on);
          setActiveSafe(sel, on);
          if (!on) {
            if (state.listeningSlot >= 0) state.stopListening(true);
            setSelectedRowVisual(null);
            return;
          }
          try {
            if (typeof win.OnTabClick === "function") win.OnTabClick(tg);
            if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_levelup1");
            if (UI && UI.PlayAllTween) UI.PlayAllTween(tab.transform, "Select");
          } catch (eTab) { }
          try { ctx.syncAll(true); } catch (eSync) { }
          try { showDetail(ctx.defaultTitle, ctx.defaultHint); } catch (eSd) { }
          /* Defer focus 1 frame so GamePlay.InputGroup finishes OnEnable & collects selectables */
          state.pendingFocusTab = ctx;
          state.pendingFocusDelay = 1;
        });
        try { if (win.tabMap && typeof win.tabMap.set === "function") win.tabMap.set(spec.tabName, tg); } catch (eMap) { }
      }

      page.SetActive(false);
      state.tabContexts.push(ctx);
      return ctx;
    }

    // Tab 1: Cross Tag / 联合
    createTabPage({
      order: 1,
      tabName: "TabCrossTag",
      pageName: "CrossTagSettingsWidget",
      tabLabel: meta.tab,
      defaultTitle: meta.multName,
      defaultHint: meta.multHint,
      filterVisible: function () {
        var curSz = normalizeSquadSize(getDisplayOpt("squadSize"));
        for (var ki = 0; ki < state.keyRowObjs.length; ki++) {
          if (aliveObj(state.keyRowObjs[ki])) state.keyRowObjs[ki].SetActive(ki < curSz);
        }
      },
      build: function (h) {
        h.addSliderRow({
          key: "jointMult",
          name: meta.multName,
          hint: meta.multHint,
          min: 1,
          max: 10,
          step: 0.25,
          get: function () { return normalizeJointMult(getDisplayOpt("jointMult")); },
          isLocked: function () { return !isOutOfBattle(); },
          format: function (v, locked) { return formatMultVal(v) + (locked ? meta.multLockedSuffix : ""); }
        });

        var szVals = [], szLabels = [];
        for (var n = MIN_SQUAD_SIZE; n <= MAX_SQUAD_SIZE; n++) {
          szVals.push(String(n));
          szLabels.push(String(n) + (meta.sizeUnit ? (" " + meta.sizeUnit) : ""));
        }
        h.addSwitcherRow("squadSize", meta.sizeName, szVals, szLabels, meta.sizeHint, {
          get: function () { return normalizeSquadSize(getDisplayOpt("squadSize")); },
          isLocked: function () { return !isOutOfBattle(); },
          asNumber: true,
          onChanged: function () { if (h.ctx.refreshNav) h.ctx.refreshNav(false); }
        });

        h.addSwitcherRow("squadHud", meta.hudName, ["on", "off"], meta.hudLabels, meta.hudHint);

        h.addSliderRow({
          key: "spawnPhaseDur",
          name: meta.spawnPhaseName,
          hint: meta.spawnPhaseHint,
          min: 0,
          max: 0.6,
          step: 0.05,
          asString: true,
          get: function () { return Number(normalizeSpawnPhaseDur(getOpt("spawnPhaseDur"))); },
          format: function (v) { return (Math.round(v * 20) / 20).toFixed(2) + " s"; }
        });

        h.addSliderRow({
          key: "tagCd",
          name: meta.tagCdName,
          hint: meta.tagCdHint,
          min: 0,
          max: 5,
          step: 0.25,
          asString: true,
          get: function () { return Number(normalizeCdSec(getOpt("tagCd"), DEFAULT_TAG_CD)); },
          format: formatCdVal
        });

        h.addSliderRow({
          key: "assistCd",
          name: meta.assistCdName,
          hint: meta.assistCdHint,
          min: 0,
          max: 5,
          step: 0.25,
          asString: true,
          get: function () { return Number(normalizeCdSec(getOpt("assistCd"), DEFAULT_ASSIST_CD)); },
          format: formatCdVal
        });

        var prefPair = resolvePrefixPair(getOpt("tagPrefixKey"), getOpt("assistPrefixKey"));
        var tpRes = h.addKeyCellRow(
          "CT_key_tagPrefix",
          meta.tagPrefixName,
          meta.tagPrefixHint,
          formatPrefixLabel(prefPair.tag, meta),
          function () {
            if (state.listeningSlot === TAG_PREFIX_SLOT) { state.stopListening(false); return; }
            state.listeningSlot = TAG_PREFIX_SLOT;
            state.listenDelay = 2;
            state.restoreInputDelay = 0;
            state.setInputLock(true);
            h.ctx.showDetail(meta.tagPrefixName, meta.tagPrefixHint);
            if (state.refreshKeyLabels) state.refreshKeyLabels();
          },
          "tagPrefix"
        );
        state.keyRows.push(tpRes.built);
        var apRes = h.addKeyCellRow(
          "CT_key_assistPrefix",
          meta.assistPrefixName,
          meta.assistPrefixHint,
          formatPrefixLabel(prefPair.assist, meta),
          function () {
            if (state.listeningSlot === ASSIST_PREFIX_SLOT) { state.stopListening(false); return; }
            state.listeningSlot = ASSIST_PREFIX_SLOT;
            state.listenDelay = 2;
            state.restoreInputDelay = 0;
            state.setInputLock(true);
            h.ctx.showDetail(meta.assistPrefixName, meta.assistPrefixHint);
            if (state.refreshKeyLabels) state.refreshKeyLabels();
          },
          "assistPrefix"
        );
        state.keyRows.push(apRes.built);

        var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
        for (var sIdx = 0; sIdx < MAX_SQUAD_SIZE; sIdx++) {
          (function (slotIdx) {
            var res = h.addKeyCellRow(
              "CT_key_" + slotIdx,
              meta.keyPrefix + (slotIdx + 1),
              meta.keyHint,
              formatKeyLabel(stripKeyModifiers(keysArr[slotIdx])),
              function () {
                if (state.listeningSlot === slotIdx) {
                  state.stopListening(false);
                  return;
                }
                state.listeningSlot = slotIdx;
                state.listenDelay = 2;
                state.restoreInputDelay = 0;
                state.setInputLock(true);
                h.ctx.showDetail(meta.keyPrefix + (slotIdx + 1), meta.keyHint);
                if (state.refreshKeyLabels) state.refreshKeyLabels();
              },
              false,
              slotIdx
            );
            state.keyRows.push(res.built);
            state.keyRowObjs.push(res.row.gameObject);
          })(sIdx);
        }

        h.addKeyCellRow("CT_reset", meta.resetName, meta.resetHint, meta.resetBtn, function () {
          state.stopListening(true);
          if (isOutOfBattle()) {
            setOpt("jointMult", 4);
            setOpt("squadSize", DEFAULT_SQUAD_SIZE);
          }
          setOpt("squadHud", "on");
          setOpt("spawnPhaseDur", DEFAULT_SPAWN_PHASE_DUR);
          setOpt("tagCd", DEFAULT_TAG_CD);
          setOpt("assistCd", DEFAULT_ASSIST_CD);
          setOpt("assistPrefixKey", "disabled");
          setOpt("tagPrefixKey", DEFAULT_TAG_PREFIX);
          setOpt("assistPrefixKey", DEFAULT_ASSIST_PREFIX);
          setOpt("customKeys", DEFAULT_CUSTOM_KEYS.slice());
          setOpt("squadKeys", "alt1234");
          if (state.syncAll) state.syncAll();
          try { if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_levelup1"); } catch (eAu) { }
        });
      }
    });

    // Tab 2: Optimize / 优化
    createTabPage({
      order: 2,
      tabName: "TabCrossTagOpt",
      pageName: "CrossTagOptSettingsWidget",
      tabLabel: meta.tabOpt,
      defaultTitle: meta.slowName,
      defaultHint: meta.slowHint,
      build: function (h) {
        h.addSwitcherRow("tagSlow", meta.slowName, ["off", "on"], meta.slowLabels, meta.slowHint);
        h.addSwitcherRow("tagOpt", meta.tagOptName, ["off", "on"], meta.tagOptLabels, meta.tagOptHint);
        h.addSwitcherRow("assistOpt", meta.assistOptName, ["off", "on"], meta.assistOptLabels, meta.assistOptHint);
        h.addSwitcherRow("comboOptMode", meta.comboOptModeName, COMBO_OPT_MODE_VALUES, meta.comboOptModeLabels, meta.comboOptModeHint);
        h.addSwitcherRow("quickSell", meta.quickSellName, ["off", "on"], meta.quickSellLabels, meta.quickSellHint);
        h.addSwitcherRow("autoSellFullPot", meta.autoSellFullPotName, ["off", "on"], meta.autoSellFullPotLabels, meta.autoSellFullPotHint);
        h.addSwitcherRow("autoSellStrategy", meta.autoSellStrategyName, ["off", "on"], meta.autoSellStrategyLabels, meta.autoSellStrategyHint);
        h.addSwitcherRow("masterMode", meta.masterModeName, ["off", "on"], meta.masterModeLabels, meta.masterModeHint, {
          isLocked: function () { return !isOutOfBattle(); }
        });
        h.addSwitcherRow("skipHold", meta.skipHoldName, ["off", "on"], meta.skipHoldLabels, meta.skipHoldHint);
        h.addKeyCellRow("CT_resetOpt", meta.resetOptName, meta.resetOptHint, meta.resetBtn, function () {
          state.stopListening(true);
          setOpt("tagSlow", "off");
          setOpt("tagOpt", "off");
          setOpt("assistOpt", "off");
          setOpt("comboOptMode", DEFAULT_COMBO_OPT_MODE);
          setOpt("quickSell", "off");
          setOpt("autoSellFullPot", "off");
          setOpt("autoSellStrategy", "off");
          if (isOutOfBattle()) setOpt("masterMode", "off");
          setOpt("skipHold", "off");
          if (state.syncAll) state.syncAll();
          try { if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_levelup1"); } catch (eAu) { }
        });
      }
    });

    // Tab 3: Lock-On / 锁定
    createTabPage({
      order: 3,
      tabName: "TabCrossTagLock",
      pageName: "CrossTagLockSettingsWidget",
      tabLabel: meta.tabLock,
      defaultTitle: meta.lockEnabledName,
      defaultHint: meta.lockEnabledHint,
      build: function (h) {
        h.addSwitcherRow("lockEnabled", meta.lockEnabledName, ["on", "off"], meta.lockEnabledLabels, meta.lockEnabledHint);
        h.addSwitcherRow("lockStyle", meta.lockStyleName, LOCK_STYLE_VALUES, meta.lockStyleLabels, meta.lockStyleHint);

        h.addSliderRow({
          key: "lockScale",
          name: meta.lockScaleName,
          hint: meta.lockScaleHint,
          min: 50,
          max: 150,
          step: 5,
          asString: true,
          get: function () { return Number(normalizeLockScale(getOpt("lockScale"))); },
          format: function (v) { return Math.round(v) + "%"; }
        });

        h.addSliderRow({
          key: "lockOpacity",
          name: meta.lockOpacityName,
          hint: meta.lockOpacityHint,
          min: 0,
          max: 100,
          step: 5,
          asString: true,
          get: function () { return Number(normalizeLockOpacity(getOpt("lockOpacity"))); },
          format: function (v) { return Math.round(v) + "%"; }
        });

        h.addSliderRow({
          key: "lockRedDist",
          name: meta.lockRedDistName,
          hint: meta.lockRedDistHint,
          min: 6,
          max: 20,
          step: 1,
          asString: true,
          get: function () { return Number(normalizeLockRedDist(getOpt("lockRedDist"))); },
          format: function (v) { return Math.round(v) + " m"; }
        });

        h.addSwitcherRow("autoLock", meta.autoLockName, ["off", "on"], meta.autoLockLabels, meta.autoLockHint);

        var curLk = normalizeLockKey(getOpt("lockKey"));
        var lkRes = h.addKeyCellRow(
          "CT_key_lock",
          meta.lockKeyName,
          meta.lockKeyHint,
          formatKeyLabel(curLk),
          function () {
            if (state.listeningSlot === LOCK_KEY_SLOT) {
              state.stopListening(false);
              return;
            }
            state.listeningSlot = LOCK_KEY_SLOT;
            state.listenDelay = 2;
            state.restoreInputDelay = 0;
            state.setInputLock(true);
            h.ctx.showDetail(meta.lockKeyName, meta.lockKeyHint);
            if (state.refreshKeyLabels) state.refreshKeyLabels();
          },
          "lock"
        );
        state.keyRows.push(lkRes.built);

        var curLvk = normalizeLockVisKey(getOpt("lockVisKey"));
        var lvkRes = h.addKeyCellRow(
          "CT_key_lockVis",
          meta.lockVisKeyName,
          meta.lockVisKeyHint,
          formatKeyLabel(curLvk),
          function () {
            if (state.listeningSlot === LOCK_VIS_KEY_SLOT) {
              state.stopListening(false);
              return;
            }
            state.listeningSlot = LOCK_VIS_KEY_SLOT;
            state.listenDelay = 2;
            state.restoreInputDelay = 0;
            state.setInputLock(true);
            h.ctx.showDetail(meta.lockVisKeyName, meta.lockVisKeyHint);
            if (state.refreshKeyLabels) state.refreshKeyLabels();
          },
          "lockVis"
        );
        state.keyRows.push(lvkRes.built);

        h.addKeyCellRow("CT_resetLock", meta.resetLockName, meta.resetLockHint, meta.resetBtn, function () {
          state.stopListening(true);
          setOpt("lockEnabled", DEFAULT_LOCK_ENABLED);
          setOpt("lockStyle", DEFAULT_LOCK_STYLE);
          setOpt("lockScale", DEFAULT_LOCK_SCALE);
          setOpt("lockOpacity", DEFAULT_LOCK_OPACITY);
          setOpt("lockRedDist", DEFAULT_LOCK_RED_DIST);
          setOpt("autoLock", DEFAULT_AUTO_LOCK);
          setOpt("lockKey", DEFAULT_LOCK_KEY);
          setOpt("lockVisKey", DEFAULT_LOCK_VIS_KEY);
          if (state.syncAll) state.syncAll();
          try { if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_levelup1"); } catch (eAu) { }
        });
      }
    });

    state.refreshKeyLabels = function () {
      var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
      var lockKeyStr = normalizeLockKey(getOpt("lockKey"));
      var lockVisKeyStr = normalizeLockVisKey(getOpt("lockVisKey"));
      var prefPair = resolvePrefixPair(getOpt("tagPrefixKey"), getOpt("assistPrefixKey"));
      for (var j = 0; j < state.keyRows.length; j++) {
        var kr = state.keyRows[j];
        if (!kr) continue;
        var slotId = (kr.keyKind === "lock") ? LOCK_KEY_SLOT
          : (kr.keyKind === "lockVis") ? LOCK_VIS_KEY_SLOT
          : (kr.keyKind === "tagPrefix") ? TAG_PREFIX_SLOT
          : (kr.keyKind === "assistPrefix") ? ASSIST_PREFIX_SLOT
          : (kr.tagSlotIdx !== undefined ? kr.tagSlotIdx : j);
        var listening = (state.listeningSlot === slotId);
        var displayTxt = "";
        if (kr.keyKind === "lock") {
          displayTxt = listening ? meta.keyListening : formatKeyLabel(lockKeyStr);
        } else if (kr.keyKind === "lockVis") {
          displayTxt = listening ? meta.keyListening : formatKeyLabel(lockVisKeyStr);
        } else if (kr.keyKind === "tagPrefix") {
          displayTxt = listening ? meta.prefixListening : formatPrefixLabel(prefPair.tag, meta);
        } else if (kr.keyKind === "assistPrefix") {
          displayTxt = listening ? meta.prefixListening : formatPrefixLabel(prefPair.assist, meta);
        } else {
          displayTxt = listening ? meta.keyListening : formatKeyLabel(stripKeyModifiers(keysArr[slotId]));
        }
        setText(kr.labelTr, displayTxt);
        try {
          if (aliveObj(kr.img)) {
            kr.img.color = listening ? kr.listenColor : kr.normalColor;
          }
        } catch (eCol) { }
      }
    };

    state.syncAll = function (resetTop) {
      for (var ti = 0; ti < state.tabContexts.length; ti++) {
        state.tabContexts[ti].syncAll(resetTop);
      }
      state.refreshKeyLabels();
    };

    state.syncAll(true);
    log("Cross Tag split into 3 tabs (TabCrossTag / TabCrossTagOpt / TabCrossTagLock)");
  }

  function handleDeferredFocusAndNav(st) {
    try {
      if (!st.pendingFocusTab) return;
      if (st.pendingFocusDelay > 0) {
        st.pendingFocusDelay--;
        return;
      }
      var pCtx = st.pendingFocusTab;
      st.pendingFocusTab = null;
      if (!pCtx.page || !aliveObj(pCtx.page) || !pCtx.page.activeInHierarchy) return;
      if (pCtx.refreshNav) pCtx.refreshNav(false);
      var firstSel = (pCtx.rowNavList && pCtx.rowNavList.length > 0 && aliveObj(pCtx.rowNavList[0].sel)) ? pCtx.rowNavList[0].sel : null;
      if (pCtx.inputGroup && aliveObj(pCtx.inputGroup) && firstSel) {
        try {
          pCtx.inputGroup.DefaultSelectable = firstSel;
          if (typeof pCtx.inputGroup.SetSelectableDirty === "function") pCtx.inputGroup.SetSelectableDirty();
          if (typeof pCtx.inputGroup.SetNavigationDirty === "function") pCtx.inputGroup.SetNavigationDirty();
          if (typeof pCtx.inputGroup.SetCurrentSelectable === "function") {
            pCtx.inputGroup.SetCurrentSelectable(firstSel, false, true);
          }
          log("focus[" + pCtx.tabName + "] via InputGroup(" + pCtx.inputGroup.gameObject.name + ") -> " + firstSel.gameObject.name);
          return;
        } catch (eIgSet) { log("focus[" + pCtx.tabName + "] InputGroup EXC " + eIgSet); }
      }
      var es = UE.EventSystems && UE.EventSystems.EventSystem && UE.EventSystems.EventSystem.current;
      if (es && aliveObj(pCtx.firstSelect) && pCtx.firstSelect.activeInHierarchy) {
        es.SetSelectedGameObject(pCtx.firstSelect);
        log("focus[" + pCtx.tabName + "] via EventSystem -> " + pCtx.firstSelect.name);
      }
    } catch (eFn) { }
  }

  function handleKeyCaptureFrame(win) {
    var st = win && win.__ctSetState;
    if (!st) return;
    handleDeferredFocusAndNav(st);
    if (st.restoreInputDelay > 0) {
      st.restoreInputDelay--;
      if (st.restoreInputDelay === 0) {
        st.setInputLock(false);
      }
    }
    if (st.listeningSlot < 0) return;
    if (st.listenDelay > 0) {
      st.listenDelay--;
      return;
    }

    var I = UE.Input, K = UE.KeyCode;
    if (!I || !K) return;
    if (K.Escape !== undefined && I.GetKeyDown(K.Escape)) {
      st.stopListening(false);
      return;
    }
    var slot = st.listeningSlot;
    if (slot === TAG_PREFIX_SLOT || slot === ASSIST_PREFIX_SLOT) {
      var picked = "";
      if (K.Backspace !== undefined && I.GetKeyDown(K.Backspace)) picked = "none";
      else if (K.Delete !== undefined && I.GetKeyDown(K.Delete)) picked = "disabled";
      else if ((K.LeftAlt !== undefined && I.GetKeyDown(K.LeftAlt)) || (K.RightAlt !== undefined && I.GetKeyDown(K.RightAlt))) picked = "Alt";
      else if ((K.LeftControl !== undefined && I.GetKeyDown(K.LeftControl)) || (K.RightControl !== undefined && I.GetKeyDown(K.RightControl))) picked = "Ctrl";
      else if ((K.LeftShift !== undefined && I.GetKeyDown(K.LeftShift)) || (K.RightShift !== undefined && I.GetKeyDown(K.RightShift))) picked = "Shift";
      else {
        for (var pi = 0; pi < CAPTURE_KEYS.length; pi++) {
          var pkn = CAPTURE_KEYS[pi];
          var pkc = K[pkn];
          if (pkc !== undefined && I.GetKeyDown(pkc)) { picked = pkn; break; }
        }
      }
      if (!picked) return;
      var pKey = (slot === TAG_PREFIX_SLOT) ? "tagPrefixKey" : "assistPrefixKey";
      var oKey = (slot === TAG_PREFIX_SLOT) ? "assistPrefixKey" : "tagPrefixKey";
      var oVal = normalizePrefixKey(getOpt(oKey), (slot === TAG_PREFIX_SLOT) ? DEFAULT_ASSIST_PREFIX : DEFAULT_TAG_PREFIX);
      if (picked !== "disabled" && oVal !== "disabled" && picked.toLowerCase() === oVal.toLowerCase()) {
        var metaC = metaTexts();
        var ctx0 = st.tabContexts && st.tabContexts[0];
        if (ctx0 && ctx0.showDetail) {
          ctx0.showDetail(slot === TAG_PREFIX_SLOT ? metaC.tagPrefixName : metaC.assistPrefixName, metaC.prefixConflict);
        }
        return;
      }
      setOpt(pKey, picked);
      st.stopListening(false);
      return;
    }

    var altHeld = !!(K.LeftAlt !== undefined && I.GetKey(K.LeftAlt)) || !!(K.RightAlt !== undefined && I.GetKey(K.RightAlt));
    var ctrlHeld = !!(K.LeftControl !== undefined && I.GetKey(K.LeftControl)) || !!(K.RightControl !== undefined && I.GetKey(K.RightControl));
    var shiftHeld = !!(K.LeftShift !== undefined && I.GetKey(K.LeftShift)) || !!(K.RightShift !== undefined && I.GetKey(K.RightShift));

    for (var i = 0; i < CAPTURE_KEYS.length; i++) {
      var kn = CAPTURE_KEYS[i];
      var kc = K[kn];
      if (kc !== undefined && I.GetKeyDown(kc)) {
        if (slot === LOCK_KEY_SLOT || slot === LOCK_VIS_KEY_SLOT) {
          var parts = [];
          if (ctrlHeld) parts.push("Ctrl");
          if (altHeld) parts.push("Alt");
          if (shiftHeld) parts.push("Shift");
          parts.push(kn);
          setOpt(slot === LOCK_VIS_KEY_SLOT ? "lockVisKey" : "lockKey", parts.join("+"));
          st.stopListening(false);
          return;
        }
        var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
        var prevKey = stripKeyModifiers(keysArr[slot]);
        for (var j = 0; j < MAX_SQUAD_SIZE; j++) {
          if (j !== slot && stripKeyModifiers(keysArr[j]) === kn) {
            keysArr[j] = prevKey || ("Alpha" + ((j + 1) % 10));
          }
        }
        keysArr[slot] = kn;
        setOpt("customKeys", keysArr);
        st.stopListening(false);
        return;
      }
    }
  }

  var origInit = C.prototype.InitWindow;
  C.prototype.InitWindow = function () {
    try { ensureCrossTagTab(this); } catch (e) { log("ensureCrossTagTab EXC " + e); }
    return origInit ? origInit.apply(this, arguments) : undefined;
  };

  var origUpdate = C.prototype.UpdateWindow;
  C.prototype.UpdateWindow = function () {
    try { handleKeyCaptureFrame(this); } catch (eU) { }
    return origUpdate ? origUpdate.apply(this, arguments) : undefined;
  };

  var origBack = C.prototype.BackWindow;
  C.prototype.BackWindow = function () {
    try {
      var st = this.__ctSetState;
      if (st && (st.listeningSlot >= 0 || st.restoreInputDelay > 0)) {
        if (st.listeningSlot >= 0) st.stopListening(false);
        return false;
      }
    } catch (eB) { }
    return origBack ? origBack.apply(this, arguments) : undefined;
  };

  var origUninit = C.prototype.UninitWindow;
  C.prototype.UninitWindow = function () {
    try {
      if (this.__ctSetState && this.__ctSetState.listeningSlot >= 0) {
        this.__ctSetState.stopListening(true);
      }
    } catch (eUn) { }
    return origUninit ? origUninit.apply(this, arguments) : undefined;
  };

  C.prototype.__lsSettingsHook = 1;
  log("GameSettings hooked (cross-tag)");
})();
