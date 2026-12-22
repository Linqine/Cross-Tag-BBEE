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
    "Alt+Alpha1", "Alt+Alpha2", "Alt+Alpha3", "Alt+Alpha4", "Alt+Alpha5",
    "Alt+Alpha6", "Alt+Alpha7", "Alt+Alpha8", "Alt+Alpha9", "Alt+Alpha0"
  ];
  var MIN_SQUAD_SIZE = 2;
  var MAX_SQUAD_SIZE = 10;
  var DEFAULT_SQUAD_SIZE = 4;
  var LOCK_KEY_SLOT = MAX_SQUAD_SIZE;
  var DEFAULT_LOCK_KEY = "E";
  var LOCK_OPACITY_VALUES = ["100", "80", "60", "40", "20", "0"];
  function normalizeLockOpacity(v) {
    var s = String(v === undefined || v === null ? "100" : v).trim();
    return LOCK_OPACITY_VALUES.indexOf(s) >= 0 ? s : "100";
  }
  function normalizeLockKey(v) {
    var s = (v != null) ? String(v).trim() : "";
    return s || DEFAULT_LOCK_KEY;
  }
  function normalizeSquadSize(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < MIN_SQUAD_SIZE) return DEFAULT_SQUAD_SIZE;
    if (n > MAX_SQUAD_SIZE) return MAX_SQUAD_SIZE;
    return n;
  }
  var LEGACY_SCHEME_KEYS = {
    alt1234: ["Alt+Alpha1", "Alt+Alpha2", "Alt+Alpha3", "Alt+Alpha4"],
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
      cache = G.__lsSquadOptsCache = {
        squadKeys: sk,
        customKeys: normalizeCustomKeys(hasExplicitKeys ? o.customKeys : null, sk),
        customKeysExplicit: hasExplicitKeys,
        tagSlow: (String(o.tagSlow) === "on") ? "on" : "off",
        optMode: (String(o.optMode) === "on") ? "on" : "off",
        quickSell: (String(o.quickSell) === "on") ? "on" : "off",
        skipHold: (String(o.skipHold) === "on") ? "on" : "off",
        jointMult: normalizeJointMult(o.jointMult),
        squadSize: normalizeSquadSize(o.squadSize),
        slotSquadSizes: sss,
        slotJointMults: sjm,
        squadHud: (String(o.squadHud) === "off") ? "off" : "on",
        lockOpacity: normalizeLockOpacity(o.lockOpacity),
        lockKey: normalizeLockKey(o.lockKey)
      };
    } else {
      /* Hydrate new squad-size / lock-on options if squad.js created the shared cache first */
      if (cache.squadSize == null || cache.lockOpacity === undefined || cache.lockKey === undefined) {
        var o2 = readCfgObj() || {};
        if (cache.squadSize == null) cache.squadSize = normalizeSquadSize(o2.squadSize);
        if (cache.lockOpacity === undefined) cache.lockOpacity = normalizeLockOpacity(o2.lockOpacity);
        if (cache.lockKey === undefined) cache.lockKey = normalizeLockKey(o2.lockKey);
      }
      if (!cache.slotSquadSizes || typeof cache.slotSquadSizes !== "object") cache.slotSquadSizes = {};
      if (!cache.slotJointMults || typeof cache.slotJointMults !== "object") cache.slotJointMults = {};
      if (!Array.isArray(cache.customKeys) || cache.customKeys.length < MAX_SQUAD_SIZE) {
        cache.customKeys = normalizeCustomKeys(cache.customKeys, cache.squadKeys);
      }
    }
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
    } else if (key === "squadHud") {
      var sh = (val === "off" || val === false || val === "0") ? "off" : "on";
      cache.squadHud = sh;
      cur.squadHud = sh;
    } else if (key === "tagSlow") {
      var ts = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.tagSlow = ts;
      cur.tagSlow = ts;
    } else if (key === "optMode") {
      var om = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.optMode = om;
      cur.optMode = om;
    } else if (key === "quickSell") {
      var qs = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.quickSell = qs;
      cur.quickSell = qs;
    } else if (key === "skipHold") {
      var skh = (val === "on" || val === true || val === "1") ? "on" : "off";
      cache.skipHold = skh;
      cur.skipHold = skh;
    } else if (key === "lockOpacity") {
      var lo = normalizeLockOpacity(val);
      cache.lockOpacity = lo;
      cur.lockOpacity = lo;
    } else if (key === "lockKey") {
      var lk = normalizeLockKey(val);
      cache.lockKey = lk;
      cur.lockKey = lk;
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

  function metaTexts() {
    var lg = detectLang();
    if (lg === "chs") {
      return {
        tab: "\u8054\u5408",
        multName: "\u8054\u5408\u500d\u7387",
        multHint: "\u8c03\u6574\u8054\u5408\u6a21\u5f0f\u4e0b\u7684\u654c\u4eba\u8840\u91cf\u3001\u623f\u95f4\u5012\u8ba1\u65f6\u3001\u5404\u7c7b\u5956\u52b1\u4e0e\u751f\u547d\u5408\u5242/\u989d\u5916\u65f6\u95f4\u500d\u7387\uff081~10\uff0c\u6b65\u957f 0.25\uff0c\u9ed8\u8ba4 4\uff09\u3002\u4ec5\u5141\u8bb8\u5728\u6218\u6597\u5916\u4fee\u6539\u3002",
        sizeName: "\u5c0f\u961f\u4eba\u6570",
        sizeHint: "\u8bbe\u7f6e\u65b0\u5f00\u5bf9\u5c40\u7684\u8054\u5408\u5c0f\u961f\u4eba\u6570\uff082~10\uff0c\u9ed8\u8ba4 4\uff09\u3002\u4ec5\u5141\u8bb8\u5728\u6218\u6597\u5916\u4fee\u6539\uff0c\u5df2\u8fdb\u884c\u4e2d\u7684\u5b58\u6863\u4fdd\u6301\u539f\u4eba\u6570\u4e0d\u53d8\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u9501\u5b9a)",
        hudName: "\u5de6\u4e0a\u89d2\u72b6\u6001UI",
        hudLabels: ["\u663e\u793a\uff08\u9ed8\u8ba4\uff09", "\u9690\u85cf"],
        hudHint: "\u63a7\u5236\u6218\u6597\u4e2d\u5de6\u4e0a\u89d2\u56db\u4eba\u5c0f\u961f\u72b6\u6001\u9762\u677f\uff08\u5934\u50cf\u3001HP/MP \u6761\uff09\u7684\u663e\u793a\u4e0e\u9690\u85cf\uff0c\u4fee\u6539\u540e\u7acb\u5373\u751f\u6548\u3002",
        slowName: "\u5207\u4eba\u6162\u52a8\u4f5c",
        slowLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        slowHint: "\u624b\u52a8\u5207\u6362\u89d2\u8272\u5165\u573a\u65f6\u89e6\u53d1\u77ed\u6682\u5b50\u5f39\u65f6\u95f4\u6162\u52a8\u4f5c\uff0c\u65b9\u4fbf\u89c2\u5bdf\u4e0e\u63a5\u62db\u3002",
        optName: "\u4f18\u5316\u6a21\u5f0f",
        optLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        optHint: "\u5b9e\u9a8c\u6027\u529f\u80fd\uff1a\u5f00\u542f\u540e\uff0c\u90e8\u5206\u62db\u5f0f\u4e0e\u5927\u62db\u5728\u5207\u4eba\u79bb\u573a\u671f\u95f4\u5c06\u81ea\u52a8\u8865\u5168\u84c4\u529b\u6216\u6d3e\u751f\u653b\u51fb\uff08\u524d\u63d0\u4e3a\u5177\u5907\u5bf9\u5e94\u6f5c\u80fd\u4e14\u8d44\u6e90\u6ee1\u8db3\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        quickSellName: "\u7b80\u5316\u51fa\u552e\u786e\u8ba4",
        quickSellLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        quickSellHint: "\u5f00\u542f\u540e\uff0c\u51fa\u552e/\u653e\u5f03\u6f5c\u80fd\u4e0e\u7b56\u7565\u65f6\u65e0\u9700\u957f\u6309\uff0c\u4e5f\u514d\u9664\u4e8c\u6b21\u786e\u8ba4\u5f39\u7a97\uff0c\u7acb\u5373\u751f\u6548\u3002",
        skipHoldName: "\u8df3\u8fc7\u5176\u4ed6\u957f\u6309",
        skipHoldLabels: ["\u5173\u95ed\uff08\u9ed8\u8ba4\uff09", "\u5f00\u542f"],
        skipHoldHint: "\u5f00\u542f\u540e\uff0c\u5728\u5404\u4e2a\u6a21\u5f0f\u4e2d\u9009\u5b8c\u89d2\u8272/\u6570\u636e\u4f53\u540e\u7684\u786e\u8ba4\u51fa\u51fb\u7b49\u957f\u6309\u6309\u94ae\u5747\u7f29\u77ed\u4e3a\u6781\u77ed\u957f\u6309\u5373\u53ef\u89e6\u53d1\uff08\u4e0d\u542b\u5220\u9664\u4e0e\u89e3\u9501\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockOpacityName: "\u9501\u5b9a\u6807\u8bb0\u53ef\u89c1\u5ea6",
        lockOpacityLabels: ["100%\uff08\u9ed8\u8ba4\uff09", "80%", "60%", "40%", "20%", "\u9690\u85cf (0%)"],
        lockOpacityHint: "\u8c03\u6574\u624b\u52a8\u9501\u5b9a\u51c6\u661f\u7684\u4e0d\u900f\u660e\u5ea6\uff0c\u9009 0% \u53ef\u4fdd\u7559\u9501\u5b9a\u903b\u8f91\u4f46\u9690\u85cf\u6807\u8bb0\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockKeyName: "\u9501\u5b9a\u6807\u8bb0\u952e",
        lockKeyHint: "\u77ed\u6309\u9501\u5b9a / \u5207\u6362\u4e0b\u4e00\u4e2a\u53ef\u89c1\u654c\u4eba\uff0c\u957f\u6309\u53d6\u6d88\u9501\u5b9a\u3002\u70b9\u51fb\u53f3\u4fa7\u6309\u952e\u6846\u540e\u6309\u4e0b\u65b0\u6309\u952e\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyPrefix: "\u8054\u5408\u5207\u4eba\u952e ",
        keyHint: "\u70b9\u51fb\u53f3\u4fa7\u6309\u952e\u6846\u540e\u6309\u4e0b\u65b0\u6309\u952e\uff08\u652f\u6301 Alt / Ctrl / Shift \u7ec4\u5408\u952e\u4e0e\u9f20\u6807\u4fa7\u952e\uff09\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyListening: "\u8bf7\u6309\u952e... (Esc\u53d6\u6d88)",
        resetName: "\u6062\u590d\u8054\u5408\u9ed8\u8ba4\u8bbe\u7f6e",
        resetBtn: "\u6062\u590d\u9ed8\u8ba4",
        resetHint: "\u5c06\u8054\u5408\u500d\u7387\u3001\u5c0f\u961f\u4eba\u6570\u3001\u72b6\u6001UI\u3001\u5207\u4eba\u6162\u52a8\u4f5c\u3001\u4f18\u5316\u6a21\u5f0f\u3001\u7b80\u5316\u51fa\u552e\u786e\u8ba4\u3001\u8df3\u8fc7\u5176\u4ed6\u957f\u6309\u4e0e\u5207\u4eba\u952e\u6062\u590d\u4e3a\u9ed8\u8ba4\u503c\u3002"
      };
    }
    if (lg === "cht") {
      return {
        tab: "\u806f\u5408",
        multName: "\u806f\u5408\u500d\u7387",
        multHint: "\u8abf\u6574\u806f\u5408\u6a21\u5f0f\u4e0b\u7684\u6575\u4eba\u8840\u91cf\u3001\u623f\u9593\u5012\u6578\u3001\u5404\u985e\u734e\u52f5\u8207\u751f\u547d\u5408\u5291/\u984d\u5916\u6642\u9593\u500d\u7387\uff081~10\uff0c\u6b65\u9577 0.25\uff0c\u9810\u8a2d 4\uff09\u3002\u50c5\u5141\u8a31\u5728\u6230\u9b25\u5916\u4fee\u6539\u3002",
        sizeName: "\u5c0f\u968a\u4eba\u6578",
        sizeHint: "\u8a2d\u5b9a\u65b0\u958b\u5c0d\u5c40\u7684\u806f\u5408\u5c0f\u968a\u4eba\u6578\uff082~10\uff0c\u9810\u8a2d 4\uff09\u3002\u50c5\u5141\u8a31\u5728\u6230\u9b25\u5916\u4fee\u6539\uff0c\u5df2\u9032\u884c\u4e2d\u7684\u5b58\u6a94\u4fdd\u6301\u539f\u4eba\u6578\u4e0d\u8b8a\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u9396\u5b9a)",
        hudName: "\u5de6\u4e0a\u89d2\u72c0\u614bUI",
        hudLabels: ["\u986f\u793a\uff08\u9810\u8a2d\uff09", "\u96b1\u85cf"],
        hudHint: "\u63a7\u5236\u6230\u9b25\u4e2d\u5de6\u4e0a\u89d2\u56db\u4eba\u5c0f\u968a\u72c0\u614b\u9762\u677f\uff08\u982d\u50cf\u3001HP/MP \u689d\uff09\u7684\u986f\u793a\u8207\u96b1\u85cf\uff0c\u4fee\u6539\u5f8c\u7acb\u5373\u751f\u6548\u3002",
        slowName: "\u5207\u4eba\u6162\u52d5\u4f5c",
        slowLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        slowHint: "\u624b\u52d5\u5207\u63db\u89d2\u8272\u5165\u5834\u6642\u89f8\u767c\u77ed\u66ab\u5b50\u5f48\u6642\u9593\u6162\u52d5\u4f5c\uff0c\u65b9\u4fbf\u89c0\u5bdf\u8207\u63a5\u62db\u3002",
        optName: "\u512a\u5316\u6a21\u5f0f",
        optLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        optHint: "\u5be6\u9a57\u6027\u529f\u80fd\uff1a\u958b\u555f\u5f8c\uff0c\u90e8\u5206\u62db\u5f0f\u8207\u5927\u62db\u5728\u5207\u4eba\u96e2\u5834\u671f\u9593\u5c07\u81ea\u52d5\u88dc\u5168\u84c4\u529b\u6216\u6d3e\u751f\u653b\u64ca\uff08\u524d\u63d0\u70ba\u5177\u5099\u5c0d\u61c9\u6f5b\u80fd\u4e14\u8cc7\u6e90\u8db3\u5920\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        quickSellName: "\u7c21\u5316\u51fa\u552e\u78ba\u8a8d",
        quickSellLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        quickSellHint: "\u958b\u555f\u5f8c\uff0c\u51fa\u552e/\u653e\u68c4\u6f5b\u80fd\u8207\u7b56\u7565\u6642\u7121\u9700\u9577\u6309\uff0c\u4e5f\u514d\u9664\u4e8c\u6b21\u78ba\u8a8d\u5f48\u7a97\uff0c\u7acb\u5373\u751f\u6548\u3002",
        skipHoldName: "\u8df3\u904e\u5176\u4ed6\u9577\u6309",
        skipHoldLabels: ["\u95dc\u9589\uff08\u9810\u8a2d\uff09", "\u958b\u555f"],
        skipHoldHint: "\u958b\u555f\u5f8c\uff0c\u5728\u5404\u500b\u6a21\u5f0f\u4e2d\u9078\u5b8c\u89d2\u8272/\u6578\u64da\u9ad4\u5f8c\u7684\u78ba\u8a8d\u51fa\u64ca\u7b49\u9577\u6309\u6309\u9215\u5747\u7e2e\u77ed\u70ba\u6975\u77ed\u9577\u6309\u5373\u53ef\u89f8\u767c\uff08\u4e0d\u542b\u522a\u9664\u8207\u89e3\u9396\uff09\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockOpacityName: "\u9396\u5b9a\u6a19\u8a18\u53ef\u898b\u5ea6",
        lockOpacityLabels: ["100%\uff08\u9810\u8a2d\uff09", "80%", "60%", "40%", "20%", "\u96b1\u85cf (0%)"],
        lockOpacityHint: "\u8abf\u6574\u624b\u52d5\u9396\u5b9a\u6e96\u661f\u7684\u4e0d\u900f\u660e\u5ea6\uff0c\u9078 0% \u53ef\u4fdd\u7559\u9396\u5b9a\u908f\u8f2f\u4f46\u96b1\u85cf\u6a19\u8a18\uff0c\u7acb\u5373\u751f\u6548\u3002",
        lockKeyName: "\u9396\u5b9a\u6a19\u8a18\u9375",
        lockKeyHint: "\u77ed\u6309\u9396\u5b9a / \u5207\u63db\u4e0b\u4e00\u500b\u53ef\u898b\u6575\u4eba\uff0c\u9577\u6309\u53d6\u6d88\u9396\u5b9a\u3002\u9ede\u64ca\u53f3\u5074\u6309\u9375\u6846\u5f8c\u6309\u4e0b\u65b0\u6309\u9375\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyPrefix: "\u806f\u5408\u5207\u4eba\u9375 ",
        keyHint: "\u9ede\u64ca\u53f3\u5074\u6309\u9375\u6846\u5f8c\u6309\u4e0b\u65b0\u6309\u9375\uff08\u652f\u63f4 Alt / Ctrl / Shift \u7d44\u5408\u9375\u8207\u6ed1\u9f20\u5074\u9375\uff09\uff0c\u6309 Esc \u53d6\u6d88\u3002",
        keyListening: "\u8acb\u6309\u9375... (Esc\u53d6\u6d88)",
        resetName: "\u6062\u5fa9\u806f\u5408\u9810\u8a2d\u8a2d\u5b9a",
        resetBtn: "\u6062\u5fa9\u9810\u8a2d",
        resetHint: "\u5c07\u806f\u5408\u500d\u7387\u3001\u72c0\u614bUI\u3001\u5207\u4eba\u6162\u52d5\u4f5c\u3001\u512a\u5316\u6a21\u5f0f\u3001\u7c21\u5316\u51fa\u552e\u78ba\u8a8d\u3001\u8df3\u904e\u5176\u4ed6\u9577\u6309\u8207\u56db\u500b\u5207\u4eba\u9375\u6062\u5fa9\u70ba\u9810\u8a2d\u503c\u3002"
      };
    }
    if (lg === "jpn") {
      return {
        tab: "\u30c1\u30fc\u30e0",
        multName: "\u30c1\u30fc\u30e0\u500d\u7387",
        multHint: "\u30c1\u30fc\u30e0\u30e2\u30fc\u30c9\u6642\u306e\u6575HP\u3001\u5236\u9650\u6642\u9593\u3001\u5831\u916c\u3001\u30d5\u30e9\u30b9\u30b3/\u8ffd\u52a0\u6642\u9593\u306e\u500d\u7387\uff081~10\u30010.25\u523b\u307f\u3001\u65e2\u5b9a 4\uff09\u3002\u6226\u95d8\u5916\u306e\u307f\u5909\u66f4\u53ef\u80fd\u3002",
        sizeName: "\u30c1\u30fc\u30e0\u4eba\u6570",
        sizeHint: "\u65b0\u898f\u30e9\u30f3\u306e\u30c1\u30fc\u30e0\u4eba\u6570\uff082~10\u3001\u65e2\u5b9a 4\uff09\u3002\u6226\u95d8\u5916\u306e\u307f\u5909\u66f4\u53ef\u80fd\u3002\u9032\u884c\u4e2d\u306e\u30bb\u30fc\u30d6\u306f\u5143\u306e\u4eba\u6570\u3092\u7dad\u6301\u3057\u307e\u3059\u3002",
        sizeUnit: "\u4eba",
        multLockedSuffix: " (\u30ed\u30c3\u30af)",
        hudName: "\u5de6\u4e0a\u30b9\u30af\u30ef\u30c3\u30c9HUD",
        hudLabels: ["\u8868\u793a\uff08\u65e2\u5b9a\uff09", "\u975e\u8868\u793a"],
        hudHint: "\u6226\u95d8\u4e2d\u306e\u5de6\u4e0a4\u4eba\u30b9\u30c6\u30fc\u30bf\u30b9HUD\uff08\u30a2\u30a4\u30b3\u30f3\u30fbHP/MP\u30d0\u30fc\uff09\u306e\u8868\u793a\u3092\u5207\u308a\u66ff\u3048\u307e\u3059\uff08\u5373\u6642\u53cd\u6620\uff09\u3002",
        slowName: "\u4ea4\u4ee3\u30b9\u30ed\u30fc\u30e2\u30fc\u30b7\u30e7\u30f3",
        slowLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        slowHint: "\u624b\u52d5\u3067\u30ad\u30e3\u30e9\u3092\u4ea4\u4ee3\u3059\u308b\u969b\u306b\u77ed\u3044\u30b9\u30ed\u30fc\u6f14\u51fa\u3092\u767a\u751f\u3055\u305b\u307e\u3059\u3002",
        optName: "\u6700\u9069\u5316\u30e2\u30fc\u30c9",
        optLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        optHint: "\u5b9f\u9a13\u7684\u6a5f\u80fd\uff1a\u6709\u52b9\u6642\u3001\u4ea4\u4ee3\u3057\u3066\u6b8b\u3063\u305f\u30ad\u30e3\u30e9\u304c\u5bfe\u5fdc\u6280\u3084\u8d85\u5fc5\u6bba\u6280\u306e\u30c1\u30e3\u30fc\u30b8\u30fb\u6d3e\u751f\u3092\u81ea\u52d5\u5b8c\u4e86\u3057\u307e\u3059\uff08\u89e3\u653e\u6e08\u307f\u30fb\u8cc7\u6e90\u5341\u5206\u6642\u3001\u5373\u6642\u53cd\u6620\uff09\u3002",
        quickSellName: "\u58f2\u5374\u78ba\u8a8d\u3092\u7701\u7565",
        quickSellLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        quickSellHint: "\u6709\u52b9\u6642\u3001\u30dd\u30c6\u30f3\u30b7\u30e3\u30eb\u30fb\u6226\u7565\u306e\u58f2\u5374/\u653e\u68c4\u6642\u306b\u9577\u62bc\u3057\u3084\u4e8c\u91cd\u78ba\u8a8d\u30c0\u30a4\u30a2\u30ed\u30b0\u3092\u7701\u7565\u3057\u307e\u3059\uff08\u5373\u6642\u53cd\u6620\uff09\u3002",
        skipHoldName: "\u305d\u306e\u4ed6\u9577\u62bc\u3057\u3092\u7701\u7565",
        skipHoldLabels: ["\u30aa\u30d5\uff08\u65e2\u5b9a\uff09", "\u30aa\u30f3"],
        skipHoldHint: "\u6709\u52b9\u6642\u3001\u5404\u30e2\u30fc\u30c9\u3067\u30ad\u30e3\u30e9\u30fb\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u9078\u629e\u5f8c\u306e\u51fa\u6483\u78ba\u5b9a\u306a\u3069\u306e\u9577\u62bc\u3057\u6642\u9593\u3092\u6975\u77ed\u306b\u77ed\u7e2e\u3057\u307e\u3059\uff08\u524a\u9664\u30fb\u89e3\u653e\u3092\u9664\u304f\u3001\u5373\u6642\u53cd\u6620\uff09\u3002",
        lockOpacityName: "\u30ed\u30c3\u30af\u30de\u30fc\u30ab\u30fc\u900f\u660e\u5ea6",
        lockOpacityLabels: ["100% (\u65e2\u5b9a)", "80%", "60%", "40%", "20%", "\u975e\u8868\u793a (0%)"],
        lockOpacityHint: "\u624b\u52d5\u30ed\u30c3\u30af\u30aa\u30f3\u30de\u30fc\u30ab\u30fc\u306e\u4e0d\u900f\u660e\u5ea6\u3092\u8abf\u6574\u3057\u307e\u3059\u30020% \u3067\u30ed\u30c3\u30af\u306f\u7dad\u6301\u3057\u305f\u307e\u307e\u975e\u8868\u793a\u3002",
        lockKeyName: "\u30ed\u30c3\u30af\u30aa\u30f3\u30ad\u30fc",
        lockKeyHint: "\u77ed\u62bc\u3057\u3067\u30ed\u30c3\u30af / \u5207\u308a\u66ff\u3048\u3001\u9577\u62bc\u3057\u3067\u89e3\u9664\u3002\u30ad\u30fc\u67a0\u3092\u30af\u30ea\u30c3\u30af\u3057\u3066\u65b0\u3057\u3044\u30ad\u30fc\u3092\u5165\u529b\uff08Esc\u3067\u30ad\u30e3\u30f3\u30bb\u30eb\uff09\u3002",
        keyPrefix: "\u30bf\u30c3\u30b0\u4ea4\u4ee3\u30ad\u30fc ",
        keyHint: "\u53f3\u5074\u306e\u30ad\u30fc\u67a0\u3092\u30af\u30ea\u30c3\u30af\u3057\u3066\u65b0\u3057\u3044\u30ad\u30fc\uff08Alt/Ctrl/Shift\u7d44\u5408\u305b\u30fb\u30de\u30a6\u30b9\u30b5\u30a4\u30c9\u53ef\uff09\u3092\u5165\u529b\u3002Esc\u3067\u30ad\u30e3\u30f3\u30bb\u30eb\u3002",
        keyListening: "\u30ad\u30fc\u5165\u529b... (Esc)",
        resetName: "\u30c1\u30fc\u30e0\u8a2d\u5b9a\u3092\u521d\u671f\u5316",
        resetBtn: "\u521d\u671f\u5316",
        resetHint: "\u500d\u7387\u3001\u30b9\u30af\u30ef\u30c3\u30c9HUD\u3001\u30b9\u30ed\u30fc\u6f14\u51fa\u3001\u6700\u9069\u5316\u30e2\u30fc\u30c9\u3001\u58f2\u5374\u78ba\u8a8d\u7701\u7565\u3001\u9577\u62bc\u3057\u7701\u7565\u30014\u3064\u306e\u4ea4\u4ee3\u30ad\u30fc\u3092\u521d\u671f\u5024\u306b\u623b\u3057\u307e\u3059\u3002"
      };
    }
    if (lg === "kor") {
      return {
        tab: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8",
        multName: "\ud569\ub3d9 \ubc30\uc728",
        multHint: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8 \ubaa8\ub4dc\uc758 \uc801 HP, \uc81c\ud55c \uc2dc\uac04, \ubcf4\uc0c1 \ubc0f \uc0dd\uba85 \ud50c\ub77c\uc2a4\ud06c/\ucd94\uac00 \uc2dc\uac04 \ubc30\uc728(1~10, 0.25 \ub2e8\uc704, \uae30\ubcf8 4)\uc744 \uc870\uc815\ud569\ub2c8\ub2e4. \uc804\ud22c \uc678\uc5d0\uc11c\ub9cc \ubcc0\uacbd \uac00\ub2a5.",
        sizeName: "\uc2a4\ucf70\ub4dc \uc778\uc6d0",
        sizeHint: "\uc0c8 \ub7f0\uc758 \uc2a4\ucf70\ub4dc \uc778\uc6d0(2~10, \uae30\ubcf8 4)\uc744 \uc124\uc815\ud569\ub2c8\ub2e4. \uc804\ud22c \uc678\uc5d0\uc11c\ub9cc \ubcc0\uacbd \uac00\ub2a5\ud558\uba70, \uc9c4\ud589 \uc911\uc778 \uc138\uc774\ube0c\ub294 \uae30\uc874 \uc778\uc6d0\uc744 \uc720\uc9c0\ud569\ub2c8\ub2e4.",
        sizeUnit: "\uba85",
        multLockedSuffix: " (\uc7a0\uae40)",
        hudName: "\uc88c\uc0c1\ub2e8 \uc2a4\ucf70\ub4dc HUD",
        hudLabels: ["\ud45c\uc2dc (\uae30\ubcf8)", "\uc228\uae40"],
        hudHint: "\uc804\ud22c \uc911 \uc88c\uc0c1\ub2e8 4\uc778 \uc2a4\ucf70\ub4dc \uc0c1\ud0dc HUD(\ucd08\uc0c1\ud654, HP/MP \ubc14) \ud45c\uc2dc\ub97c \uc804\ud658\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        slowName: "\uad50\ub300 \uc2ac\ub85c\uc6b0 \ubaa8\uc158",
        slowLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        slowHint: "\uc218\ub3d9\uc73c\ub85c \uce90\ub9ad\ud130\ub97c \uad50\ub300\ud560 \ub54c \uc9e7\uc740 \uc2ac\ub85c\uc6b0 \ubaa8\uc158\uc774 \ubc1c\ub3d9\ud569\ub2c8\ub2e4.",
        optName: "\ucd5c\uc801\ud654 \ubaa8\ub4dc",
        optLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        optHint: "\uc2e4\ud5d8\uc801 \uae30\ub2a5: \ucf1c\uba74 \uad50\ub300\ud558\uc5ec \ub0a8\uc544 \uc788\ub294 \uce90\ub9ad\ud130\uac00 \uc9c0\uc6d0\ub418\ub294 \ucc28\uc9c0 \uad81\uadf9\uae30\ub098 \ud30c\uc0dd \uae30\uc220\uc744 \uc790\ub3d9 \uc644\ub8cc\ud569\ub2c8\ub2e4(\ud574\uae08 \ubc0f \uc790\uc6d0 \ucda9\ubd84 \uc2dc, \uc989\uc2dc \uc801\uc6a9).",
        quickSellName: "\ud310\ub9e4 \ud655\uc778 \uac04\uc18c\ud654",
        quickSellLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        quickSellHint: "\ucf1c\uba74 \uc7a0\uc7ac\ub825/\uc804\ub7b5\uc744 \ud310\ub9e4\ud558\uac70\ub098 \ud3ec\uae30\ud560 \ub54c \uae38\uac8c \ub204\ub974\uae30\uc640 \uc7ac\ud655\uc778 \ud31d\uc5c5\uc744 \uc0dd\ub7b5\ud569\ub2c8\ub2e4. \uc989\uc2dc \uc801\uc6a9.",
        skipHoldName: "\uae30\ud0c0 \uae38\uac8c \ub204\ub974\uae30 \uac74\ub108\ub6f0\uae30",
        skipHoldLabels: ["\ub044\uae30 (\uae30\ubcf8)", "\ucf1c\uae30"],
        skipHoldHint: "\ucf1c\uba74 \uac01 \ubaa8\ub4dc\uc5d0\uc11c \uce90\ub9ad\ud130/\ud504\ub85c\ud1a0\ud0c0\uc785 \uc120\ud0dd \ud6c4 \ucd9c\uaca9 \ud655\uc815 \ub4f1\uc758 \uae38\uac8c \ub204\ub974\uae30 \uc2dc\uac04\uc744 \ub9e4\uc6b0 \uc9e7\uac8c \ub2e8\ucd95\ud569\ub2c8\ub2e4(\uc0ad\uc81c/\ud574\uc81c \uc81c\uc678, \uc989\uc2dc \uc801\uc6a9).",
        lockOpacityName: "\ub85d\uc628 \ub9c8\ucee4 \ud22c\uba85\ub3c4",
        lockOpacityLabels: ["100% (\uae30\ubcf8)", "80%", "60%", "40%", "20%", "\uc228\uae40 (0%)"],
        lockOpacityHint: "\uc218\ub3d9 \ub85d\uc628 \ub9c8\ucee4\uc758 \ubd88\ud22c\uba85\ub3c4\ub97c \uc870\uc815\ud569\ub2c8\ub2e4. 0% \uc120\ud0dd \uc2dc \ub85d\uc628 \uae30\ub2a5\uc740 \uc720\uc9c0\ud558\uace0 \ub9c8\ucee4\ub9cc \uc228\uae41\ub2c8\ub2e4.",
        lockKeyName: "\ub85d\uc628 \ub9c8\ucee4 \ud0a4",
        lockKeyHint: "\uc9e7\uac8c \ub20c\ub7ec \ub85d\uc628 / \ub2e4\uc74c \uc801\uc73c\ub85c \uc804\ud658, \uae38\uac8c \ub20c\ub7ec \ud574\uc81c. \ud0a4 \uce78\uc744 \ud074\ub9ad\ud574 \uc0c8 \ud0a4 \uc785\ub825 (Esc \ucde8\uc18c).",
        keyPrefix: "\ud0dc\uadf8 \uad50\ub300 \ud0a4 ",
        keyHint: "\uc624\ub978\ucabd \ud0a4 \uce78\uc744 \ud074\ub9ad\ud55c \ub4a4 \uc0c8 \ud0a4(Alt/Ctrl/Shift \uc870\ud569 \ubc0f \ub9c8\uc6b0\uc2a4 \uce21\uba74 \ubc84\ud2bc \uac00\ub2a5)\ub97c \ub204\ub974\uc138\uc694. Esc\ub85c \ucde8\uc18c.",
        keyListening: "\ud0a4 \uc785\ub825... (Esc)",
        resetName: "\ud06c\ub85c\uc2a4 \ud0dc\uadf8 \uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetBtn: "\uae30\ubcf8\uac12 \ubcf5\uc6d0",
        resetHint: "\ubc30\uc728, \uc2a4\ucf70\ub4dc HUD, \uc2ac\ub85c\uc6b0 \ubaa8\uc158, \ucd5c\uc801\ud654 \ubaa8\ub4dc, \ud310\ub9e4 \ud655\uc778 \uac04\uc18c\ud654, \uae38\uac8c \ub204\ub974\uae30 \uac74\ub108\ub6f0\uae30, 4\uac1c\uc758 \uad50\ub300 \ud0a4\ub97c \uae30\ubcf8\uac12\uc73c\ub85c \ub418\ub3cc\ub9bd\ub2c8\ub2e4."
      };
    }
    return {
      tab: "Cross Tag",
      multName: "Joint Multiplier",
      multHint: "Scales enemy HP, stage timer, room rewards, and flasks/extra time in Cross Tag mode (1 to 10, step 0.25, default 4). Editable only outside battle.",
      sizeName: "Squad Size",
      sizeHint: "Sets the squad size for new runs (2 to 10, default 4). Editable only outside battle; existing in-progress saves keep their original size.",
      sizeUnit: "",
      multLockedSuffix: " (Locked)",
      hudName: "Top-Left Squad HUD",
      hudLabels: ["Show (Default)", "Hide"],
      hudHint: "Show or hide the top-left 4-slot squad status HUD during battle. Takes effect immediately.",
      slowName: "Tag-Switch Slow Motion",
      slowLabels: ["Off (Default)", "On"],
      slowHint: "Triggers brief slow motion when manually tagging in another hero.",
      optName: "Optimization Mode",
      optLabels: ["Off (Default)", "On"],
      optHint: "Experimental: when enabled, lingering switched-out heroes automatically complete supported charge ultimates and skill follow-ups when unlocked and resources allow. Takes effect immediately.",
      quickSellName: "Quick Sell Rewards",
      quickSellLabels: ["Off (Default)", "On"],
      quickSellHint: "When enabled, selling/skipping Potentials and Tactics skips the hold-to-confirm delay and secondary confirmation dialog. Takes effect immediately.",
      skipHoldName: "Skip Other Hold Prompts",
      skipHoldLabels: ["Off (Default)", "On"],
      skipHoldHint: "When enabled, hold-to-confirm deploy buttons after selecting characters/Evotypes across modes require only a tiny brief hold instead of a full hold (excludes delete/unlock). Takes effect immediately.",
      lockOpacityName: "Lock-On Marker Opacity",
      lockOpacityLabels: ["100% (Default)", "80%", "60%", "40%", "20%", "Hidden (0%)"],
      lockOpacityHint: "Adjusts the opacity of the manual lock-on reticle. Choose 0% to keep locking active while hiding the visual marker. Takes effect immediately.",
      lockKeyName: "Lock-On Key",
      lockKeyHint: "Short press to lock / cycle visible enemies, hold to unlock. Click the key cell and press a new key or combo (Esc to cancel).",
      keyPrefix: "Tag Key ",
      keyHint: "Click the key cell and press a new key or Alt/Ctrl/Shift combo (or mouse side button). Press Esc to cancel.",
      keyListening: "Press key... (Esc)",
      resetName: "Reset Cross Tag Defaults",
      resetBtn: "Reset Defaults",
      resetHint: "Restore multiplier, squad size, squad HUD, slow motion, optimization mode, quick sell rewards, skip other hold prompts, and all tag keys to default values."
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
    var have = tabs.Find("TabCrossTag");
    if (aliveObj(have)) {
      if (state && typeof state.syncAll === "function") state.syncAll();
      return;
    }

    var UI = (typeof UIUtil_1 !== "undefined" && UIUtil_1 && UIUtil_1.default) ? UIUtil_1.default : null;
    var AU = (typeof AudioUtil_1 !== "undefined" && AudioUtil_1 && AudioUtil_1.default) ? AudioUtil_1.default : null;
    var srcTab = tabs.Find("TabMisc");
    var srcPage = pages.Find("MiscSettingsWidget");
    if (!aliveObj(srcTab) || !aliveObj(srcPage)) return;

    var wasOn = srcPage.gameObject.activeSelf;
    srcPage.gameObject.SetActive(false);
    var page = UE.Object.Instantiate(srcPage.gameObject, pages, false);
    page.name = "CrossTagSettingsWidget";
    srcPage.gameObject.SetActive(wasOn);
    killType(page, "JsBehaviour");
    killType(page, "JsInjector");

    var pt = page.transform;
    var content = pt.Find("Scroll View/Viewport/Content");
    var btnBottom = pt.Find("Buttons");
    if (btnBottom) btnBottom.gameObject.SetActive(false);
    var tplSwitch = content ? content.Find("DashSettings") : null;
    if (!content || !tplSwitch) return;

    // Grab official WidgetStyle slider row & Controller1 key cell BEFORE pruning Content children
    var styleListTr = content.Find("StyleList");
    var tplWidgetStyle = (styleListTr && styleListTr.childCount > 0) ? styleListTr.GetChild(0) : findChildDeep(content, "WidgetStyle");
    var ctrl1Page = pages.Find("Controller1");
    var remapBtnTpl = ctrl1Page ? findChildDeep(ctrl1Page, "ButtonElement1") : null;

    var meta = metaTexts();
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

    state = win.__ctSetState = {
      listeningSlot: -1,
      listenDelay: 0,
      restoreInputDelay: 0,
      allRowSels: [],
      activeRowSel: null,
      keyRows: [],
      keyRowObjs: [],
      multCtrl: null,
      sizeCtrl: null,
      switchers: {},
      syncAll: null,
      refreshNav: null,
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
    function sameObj(a, b) {
      if (!a || !b) return false;
      if (a === b) return true;
      try { return typeof a.Equals === "function" && !!a.Equals(b); } catch (e) { return false; }
    }
    function registerRowSel(selTr) {
      if (!aliveObj(selTr)) return;
      for (var ri = 0; ri < state.allRowSels.length; ri++) {
        if (sameObj(state.allRowSels[ri], selTr)) return;
      }
      state.allRowSels.push(selTr);
    }
    function setSelectedRowVisual(selTr) {
      state.activeRowSel = aliveObj(selTr) ? selTr : null;
      for (var rsi = 0; rsi < state.allRowSels.length; rsi++) {
        var s = state.allRowSels[rsi];
        setActiveSafe(s, !!(state.activeRowSel && sameObj(s, state.activeRowSel)));
      }
    }
    function clearRowSelIfActive(selTr) {
      if (!selTr) return;
      if (sameObj(state.activeRowSel, selTr)) state.activeRowSel = null;
      setActiveSafe(selTr, false);
    }

    var swType = tyOf(cs.NOAH.UI.Switcher);
    var rtType = tyOf(UE.RectTransform);
    var sliderType = tyOf(UE.UI.Slider);
    var selType = tyOf(UE.UI.Selectable);
    var layoutElemType = tyOf(UE.UI.LayoutElement);
    var scrollRectType = tyOf(UE.UI.ScrollRect);
    var tmpType = tyOf(TMP.TMP_Text);
    var strListType = null;
    try { strListType = pu.$generic(cs.System.Collections.Generic.List$1, cs.System.String); } catch (eG) { }
    var firstSelect = null;
    var rowNavList = [];
    var scrollViewTr = pt.Find("Scroll View");
    var scrollRect = scrollViewTr ? scrollViewTr.GetComponent(scrollRectType) : null;
    // Disable native NavigationSnap on our cloned Scroll View so it doesn't fight manual scrolling/layout growth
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
    // Place ScrollbarVertical cleanly at the right edge of Scroll View (prefab has x=-575 behind the rows!)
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
            if (maxY > 0) {
              var vnp = 1 - (clampedY / maxY);
              scrollRect.verticalNormalizedPosition = Math.max(0, Math.min(1, vnp));
            } else {
              scrollRect.verticalNormalizedPosition = 1;
            }
          } catch (eVn) { }
        }
        var sbInfo = "";
        try {
          var sb = scrollRect ? scrollRect.verticalScrollbar : null;
          if (sb && aliveObj(sb)) {
            var sbRt = sb.GetComponent ? sb.GetComponent(rtType) : null;
            sbInfo = " sbAct=" + (sb.gameObject.activeSelf ? 1 : 0) + " sbVal=" + Number(sb.value).toFixed(2) + " sbSz=" + Number(sb.size).toFixed(2) + (sbRt ? (" sbX=" + Math.round(sbRt.anchoredPosition.x)) : "");
          }
        } catch (eSbI) { }
        var srW = 0;
        try { var srRt = scrollViewTr ? scrollViewTr.GetComponent(rtType) : null; if (srRt) srW = Math.round(srRt.rect.width); } catch (eSrW) { }
        log("scroll vis=" + visCount + " srW=" + srW + " vpW=" + Math.round(viewportRt.rect.width) + " vpH=" + Math.round(vpH) + " ctH=" + Math.round(ctH) + " expH=" + Math.round(expH) + " y=" + Math.round(clampedY) + " maxY=" + Math.round(maxY) + sbInfo);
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
        rowNavList.push({ sel: s, row: rowTr });
      } catch (eRg) { }
    }

    // 1) Joint Multiplier Slider — prefer official MiscSettings WidgetStyle ("通用字号") slider row
    var multRowGo = null;
    (function buildMultRow() {
      var multSlider = null, multTextVal = null, multSelect = null;

      if (aliveObj(tplWidgetStyle)) {
        multRowGo = UE.Object.Instantiate(tplWidgetStyle.gameObject, content, false);
        multRowGo.name = "CT_jointMult";
        multRowGo.SetActive(true);
        killType(multRowGo, "JsBehaviour");
        killType(multRowGo, "JsInjector");
        var mt = multRowGo.transform;

        setActiveSafe(findChildDeep(mt, "NodeSample"), false);
        setActiveSafe(findChildDeep(mt, "Line"), false);
        setText(findChildDeep(mt, "TextName"), meta.multName);
        multSelect = findChildDeep(mt, "ValSelect");
        setActiveSafe(multSelect, false);

        multTextVal = findChildDeep(mt, "TextTierValue");
        if (aliveObj(multTextVal)) {
          killType(multTextVal.gameObject, "UILocale");
          var tvRt = multTextVal.GetComponent(rtType);
          if (tvRt) {
            tvRt.anchorMin = new UE.Vector2(1, 0.5);
            tvRt.anchorMax = new UE.Vector2(1, 0.5);
            tvRt.pivot = new UE.Vector2(1, 0.5);
            tvRt.anchoredPosition = new UE.Vector2(-26, 0);
            tvRt.sizeDelta = new UE.Vector2(170, 44);
          }
          var tvTmp = multTextVal.GetComponent(tmpType);
          if (tvTmp) {
            try { tvTmp.alignment = TMP.TextAlignmentOptions.Right; } catch (eAl) { }
          }
        }

        var slTr = findChildDeep(mt, "SliderStyleTier");
        multSlider = slTr ? slTr.GetComponent(sliderType) : null;
      } else {
        // Fallback: AudioSettingsWidget TemplateValue
        var audioPage = pages.Find("AudioSettingsWidget");
        var tplVal = audioPage ? findChildDeep(audioPage, "TemplateValue") : null;
        if (aliveObj(tplVal)) {
          multRowGo = UE.Object.Instantiate(tplVal.gameObject, content, false);
          multRowGo.name = "CT_jointMult";
          multRowGo.SetActive(true);
          killType(multRowGo, "JsBehaviour");
          killType(multRowGo, "JsInjector");
          var mt2 = multRowGo.transform;
          setText(findChildDeep(mt2, "TextName"), meta.multName);
          multTextVal = findChildDeep(mt2, "TextVal");
          multSelect = findChildDeep(mt2, "Select");
          setActiveSafe(multSelect, false);
          setActiveSafe(findChildDeep(mt2, "Handle"), false);
          var slTr2 = findChildDeep(mt2, "Slider");
          multSlider = slTr2 ? slTr2.GetComponent(sliderType) : null;
        }
      }

      if (multSlider) {
        try { multSlider.onValueChanged.RemoveAllListeners(); } catch (eRl) { }
        multSlider.minValue = 4;
        multSlider.maxValue = 40;
        multSlider.wholeNumbers = true;
        var curMult = normalizeJointMult(getDisplayOpt("jointMult"));
        multSlider.value = Math.round(curMult * 4);
        multSlider.onValueChanged.AddListener(function (tickVal) {
          var outOk = isOutOfBattle();
          if (!outOk) {
            var curM = normalizeJointMult(getDisplayOpt("jointMult"));
            var lockTick = Math.round(curM * 4);
            try {
              if (typeof multSlider.SetValueWithoutNotify === "function") multSlider.SetValueWithoutNotify(lockTick);
              else multSlider.value = lockTick;
            } catch (eRev) { }
            setText(multTextVal, formatMultVal(curM) + meta.multLockedSuffix);
            return;
          }
          var m = normalizeJointMult(Number(tickVal) / 4);
          setOpt("jointMult", m);
          setText(multTextVal, formatMultVal(m));
        });
        registerRowSel(multSelect);
        if (UI && typeof UI.BindSelectEvent === "function") {
          UI.BindSelectEvent(multSlider, function () {
            showDetail(meta.multName, meta.multHint);
            setSelectedRowVisual(multSelect);
            scrollRowIntoView(multRowGo.transform);
          });
        }
        if (UI && typeof UI.BindDeselectEvent === "function") {
          UI.BindDeselectEvent(multSlider, function () {
            clearRowSelIfActive(multSelect);
          });
        }
        if (!firstSelect) firstSelect = multSlider.gameObject;
        normalizeRowSize(multRowGo);
        registerNavRow(multSlider, multRowGo.transform);

        state.multCtrl = {
          sync: function () {
            var outOk = isOutOfBattle();
            var m = normalizeJointMult(getDisplayOpt("jointMult"));
            var targetTick = Math.round(m * 4);
            try { multSlider.interactable = outOk; } catch (eI) { }
            try {
              if (typeof multSlider.SetValueWithoutNotify === "function") multSlider.SetValueWithoutNotify(targetTick);
              else multSlider.value = targetTick;
            } catch (eSv) { try { multSlider.value = targetTick; } catch (eSv2) { } }
            setText(multTextVal, formatMultVal(m) + (outOk ? "" : meta.multLockedSuffix));
          }
        };
      }
    })();

    // Clean out all original Misc rows except DashSettings template and our new CT_jointMult row
    for (var i = content.childCount - 1; i >= 0; i--) {
      var ch = content.GetChild(i);
      if (ch && !ch.Equals(tplSwitch) && (!multRowGo || !ch.Equals(multRowGo.transform))) {
        UE.Object.DestroyImmediate(ch.gameObject);
      }
    }
    if (multRowGo) multRowGo.transform.SetSiblingIndex(0);

    // Fallback switcher only if neither WidgetStyle nor TemplateValue slider existed
    if (!state.multCtrl) {
      var fbRow = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
      fbRow.name = "CT_jointMult";
      fbRow.SetSiblingIndex(0);
      fbRow.gameObject.SetActive(true);
      setText(fbRow.Find("Name"), meta.multName);
      var fbVals = [], fbLabels = [];
      for (var tv = 4; tv <= 40; tv++) { fbVals.push(tv / 4); fbLabels.push(formatMultVal(tv / 4)); }
      var fbSwT = null;
      for (var k = 0; k < fbRow.childCount; k++) {
        var kc = fbRow.GetChild(k);
        if (kc && swType && kc.GetComponent(swType)) { fbSwT = kc; break; }
      }
      if (fbSwT) {
        var fbSw = fbSwT.GetComponent(swType);
        if (strListType) { var lstF = new strListType(); fbLabels.forEach(function (lb) { lstF.Add(lb); }); fbSw.Options = lstF; }
        if (UI && typeof UI.BindSwitchEvent === "function") {
          UI.BindSwitchEvent(fbSw, function (idxV) {
            if (!isOutOfBattle()) {
              var oldIdx = fbVals.indexOf(normalizeJointMult(getDisplayOpt("jointMult")));
              fbSw.ValueNoSeedCallBack = oldIdx < 0 ? 12 : oldIdx;
              return;
            }
            setOpt("jointMult", fbVals[idxV] || 4);
          });
        }
        if (UI && typeof UI.BindSelectEvent === "function") {
          UI.BindSelectEvent(fbSw, function () { showDetail(meta.multName, meta.multHint); scrollRowIntoView(fbRow); });
        }
        state.multCtrl = {
          sync: function () {
            var outOk = isOutOfBattle();
            var idxC = fbVals.indexOf(normalizeJointMult(getDisplayOpt("jointMult")));
            fbSw.ValueNoSeedCallBack = idxC < 0 ? 12 : idxC;
            try { fbSw.interactable = outOk; } catch (eIf) { }
          }
        };
        if (!firstSelect) firstSelect = fbSwT.gameObject;
        registerNavRow(fbSw, fbRow);
      }
    }

    // 2) Switcher rows helper (squadHud, tagSlow)
    function addSwitcherRow(key, nameStr, values, labels, hintStr, reuseTpl) {
      var row = reuseTpl ? tplSwitch : UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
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
      if (!swT) return;
      var sw = swT.GetComponent(swType);
      swT.name = "Switcher_" + key;

      sw.ValueNoSeedCallBack = 0;
      if (strListType) {
        var lst = new strListType();
        labels.forEach(function (lb) { lst.Add(lb); });
        sw.Options = lst;
      }
      var curIdx = values.indexOf(String(getOpt(key)));
      sw.ValueNoSeedCallBack = curIdx < 0 ? 0 : curIdx;

      if (UI && typeof UI.BindSwitchEvent === "function") {
        UI.BindSwitchEvent(sw, function (v) { setOpt(key, values[v] || values[0]); });
      }
      if (UI && typeof UI.BindSelectEvent === "function") {
        UI.BindSelectEvent(sw, function () { showDetail(nameStr, hintStr); setSelectedRowVisual(rowSel); scrollRowIntoView(row); });
      }
      if (UI && typeof UI.BindDeselectEvent === "function") {
        UI.BindDeselectEvent(sw, function () { clearRowSelIfActive(rowSel); });
      }
      normalizeRowSize(row.gameObject);
      registerNavRow(sw, row);
      state.switchers[key] = {
        sw: sw,
        values: values,
        sync: function () {
          var idx = values.indexOf(String(getOpt(key)));
          sw.ValueNoSeedCallBack = idx < 0 ? 0 : idx;
        }
      };
      if (!firstSelect) firstSelect = swT.gameObject;
    }

    addSwitcherRow("squadHud", meta.hudName, ["on", "off"], meta.hudLabels, meta.hudHint, true);
    addSwitcherRow("tagSlow", meta.slowName, ["off", "on"], meta.slowLabels, meta.slowHint, false);
    addSwitcherRow("optMode", meta.optName, ["off", "on"], meta.optLabels, meta.optHint, false);
    addSwitcherRow("quickSell", meta.quickSellName, ["off", "on"], meta.quickSellLabels, meta.quickSellHint, false);
    addSwitcherRow("skipHold", meta.skipHoldName, ["off", "on"], meta.skipHoldLabels, meta.skipHoldHint, false);
    addSwitcherRow("lockOpacity", meta.lockOpacityName, LOCK_OPACITY_VALUES, meta.lockOpacityLabels, meta.lockOpacityHint, false);

    // 2b) Squad Size row (2..10, editable outside battle only — same locked pattern as jointMult)
    (function buildSquadSizeRow() {
      var szRow = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
      szRow.name = "CT_squadSize";
      szRow.SetSiblingIndex(1);
      szRow.gameObject.SetActive(true);
      setText(szRow.Find("Name"), meta.sizeName);
      var szSel = szRow.Find("Select");
      setActiveSafe(szSel, false);
      registerRowSel(szSel);
      var szSwT = null;
      for (var k = 0; k < szRow.childCount; k++) {
        var kc = szRow.GetChild(k);
        if (kc && swType && kc.GetComponent(swType)) { szSwT = kc; break; }
      }
      if (!szSwT) return;
      var szSw = szSwT.GetComponent(swType);
      var szVals = [], szLabels = [];
      for (var n = MIN_SQUAD_SIZE; n <= MAX_SQUAD_SIZE; n++) {
        szVals.push(n);
        szLabels.push(String(n) + (meta.sizeUnit ? (" " + meta.sizeUnit) : ""));
      }
      var szLabelsLocked = szLabels.map(function (lb) { return lb + meta.multLockedSuffix; });
      function applySzOptions(outOk) {
        if (!strListType) return;
        var arr = outOk ? szLabels : szLabelsLocked;
        var lstS = new strListType();
        arr.forEach(function (lb) { lstS.Add(lb); });
        szSw.Options = lstS;
      }
      var curOk0 = isOutOfBattle();
      applySzOptions(curOk0);
      var curSz0 = normalizeSquadSize(getDisplayOpt("squadSize"));
      szSw.ValueNoSeedCallBack = Math.max(0, szVals.indexOf(curSz0));
      if (UI && typeof UI.BindSwitchEvent === "function") {
        UI.BindSwitchEvent(szSw, function (idxV) {
          if (!isOutOfBattle()) {
            var oldIdx = szVals.indexOf(normalizeSquadSize(getDisplayOpt("squadSize")));
            szSw.ValueNoSeedCallBack = oldIdx < 0 ? 2 : oldIdx;
            return;
          }
          var newSz = szVals[idxV] || DEFAULT_SQUAD_SIZE;
          setOpt("squadSize", newSz);
          if (state.refreshNav) state.refreshNav(false);
        });
      }
      if (UI && typeof UI.BindSelectEvent === "function") {
        UI.BindSelectEvent(szSw, function () { showDetail(meta.sizeName, meta.sizeHint); setSelectedRowVisual(szSel); scrollRowIntoView(szRow); });
      }
      if (UI && typeof UI.BindDeselectEvent === "function") {
        UI.BindDeselectEvent(szSw, function () { clearRowSelIfActive(szSel); });
      }
      normalizeRowSize(szRow.gameObject);
      rowNavList.splice(Math.min(1, rowNavList.length), 0, { sel: szSw, row: szRow });
      state.sizeCtrl = {
        sync: function () {
          var outOk = isOutOfBattle();
          applySzOptions(outOk);
          var idxC = szVals.indexOf(normalizeSquadSize(getDisplayOpt("squadSize")));
          szSw.ValueNoSeedCallBack = idxC < 0 ? 2 : idxC;
          try { szSw.interactable = outOk; } catch (eIs) { }
        }
      };
    })();

    // 3) Up to MAX_SQUAD_SIZE (10) Custom Switch Key rows — show first squadSize rows
    for (var sIdx = 0; sIdx < MAX_SQUAD_SIZE; sIdx++) {
      (function (slotIdx) {
        var row = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
        row.name = "CT_key_" + slotIdx;
        // Keep active during build so Button/Awake/BindSelectEvent initialize identically for slots 0..9;
        // state.refreshNav(true) immediately hides slots >= squadSize afterwards.
        row.gameObject.SetActive(true);
        var rowTitle = meta.keyPrefix + (slotIdx + 1);
        setText(row.Find("Name"), rowTitle);
        var rowSel = row.Find("Select");
        setActiveSafe(rowSel, false);
        registerRowSel(rowSel);

        var swT = null;
        for (var k = 0; k < row.childCount; k++) {
          var kc = row.GetChild(k);
          if (kc && swType && kc.GetComponent(swType)) { swT = kc; break; }
        }
        var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
        var built = buildKeyCellInRow(
          row,
          swT,
          remapBtnTpl,
          formatKeyLabel(keysArr[slotIdx]),
          function () {
            setSelectedRowVisual(rowSel);
            if (state.listeningSlot === slotIdx) {
              state.stopListening(false);
              return;
            }
            state.listeningSlot = slotIdx;
            state.listenDelay = 2;
            state.restoreInputDelay = 0;
            state.setInputLock(true);
            showDetail(rowTitle, meta.keyHint);
            if (state.refreshKeyLabels) state.refreshKeyLabels();
          },
          function () {
            showDetail(rowTitle, meta.keyHint);
            setSelectedRowVisual(rowSel);
            scrollRowIntoView(row);
          },
          function () {
            clearRowSelIfActive(rowSel);
          },
          UI
        );
        normalizeRowSize(row.gameObject);
        registerNavRow(built && built.btn, row);
        state.keyRows.push(built);
        state.keyRowObjs.push(row.gameObject);
      })(sIdx);
    }

    // 3b) Lock-On Key row (slotIdx = 4)
    (function buildLockKeyRow() {
      var row = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
      row.name = "CT_key_lock";
      row.gameObject.SetActive(true);
      setText(row.Find("Name"), meta.lockKeyName);
      var rowSel = row.Find("Select");
      setActiveSafe(rowSel, false);
      registerRowSel(rowSel);
      var swT = null;
      for (var k = 0; k < row.childCount; k++) {
        var kc = row.GetChild(k);
        if (kc && swType && kc.GetComponent(swType)) { swT = kc; break; }
      }
      var curLk = normalizeLockKey(getOpt("lockKey"));
      var built = buildKeyCellInRow(
        row,
        swT,
        remapBtnTpl,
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
          showDetail(meta.lockKeyName, meta.lockKeyHint);
          if (state.refreshKeyLabels) state.refreshKeyLabels();
        },
        function () { showDetail(meta.lockKeyName, meta.lockKeyHint); setSelectedRowVisual(rowSel); scrollRowIntoView(row); },
        function () { clearRowSelIfActive(rowSel); },
        UI
      );
      if (built) built.isLockKey = true;
      normalizeRowSize(row.gameObject);
      registerNavRow(built && built.btn, row);
      state.keyRows.push(built);
    })();

    // 4) Reset Defaults row
    (function buildResetRow() {
      var row = UE.Object.Instantiate(tplSwitch.gameObject, content, false).transform;
      row.name = "CT_reset";
      row.gameObject.SetActive(true);
      setText(row.Find("Name"), meta.resetName);
      var rowSel = row.Find("Select");
      setActiveSafe(rowSel, false);
      registerRowSel(rowSel);
      var swT = null;
      for (var k = 0; k < row.childCount; k++) {
        var kc = row.GetChild(k);
        if (kc && swType && kc.GetComponent(swType)) { swT = kc; break; }
      }
      var resetBuilt = buildKeyCellInRow(
        row,
        swT,
        remapBtnTpl,
        meta.resetBtn,
        function () {
          setSelectedRowVisual(rowSel);
          state.stopListening(true);
          if (isOutOfBattle()) {
            setOpt("jointMult", 4);
            setOpt("squadSize", DEFAULT_SQUAD_SIZE);
          }
          setOpt("squadHud", "on");
          setOpt("tagSlow", "off");
          setOpt("optMode", "off");
          setOpt("quickSell", "off");
          setOpt("skipHold", "off");
          setOpt("lockOpacity", "100");
          setOpt("lockKey", DEFAULT_LOCK_KEY);
          setOpt("customKeys", DEFAULT_CUSTOM_KEYS.slice());
          setOpt("squadKeys", "alt1234");
          if (state.syncAll) state.syncAll();
          try { if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_levelup1"); } catch (eAu) { }
        },
        function () {
          showDetail(meta.resetName, meta.resetHint);
          setSelectedRowVisual(rowSel);
          scrollRowIntoView(row);
          log("sel CT_reset");
        },
        function () {
          clearRowSelIfActive(rowSel);
        },
        UI
      );
      normalizeRowSize(row.gameObject);
      registerNavRow(resetBuilt && resetBuilt.btn, row);
    })();

    // Wire explicit vertical Navigation across VISIBLE rows so Up/Down never lands on hidden key rows
    state.refreshNav = function (resetTop) {
      var visCount = 0;
      try {
        var curSz = normalizeSquadSize(getDisplayOpt("squadSize"));
        for (var ki = 0; ki < state.keyRowObjs.length; ki++) {
          if (aliveObj(state.keyRowObjs[ki])) state.keyRowObjs[ki].SetActive(ki < curSz);
        }
        var vis = [];
        for (var vi = 0; vi < rowNavList.length; vi++) {
          var it = rowNavList[vi];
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
      } catch (eNav) { log("wireRowNavigation EXC " + eNav); }
      refreshScrollBounds(visCount, !!resetTop);
    };
    state.refreshNav(true);

    state.refreshKeyLabels = function () {
      var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
      var lockKeyStr = normalizeLockKey(getOpt("lockKey"));
      for (var j = 0; j < state.keyRows.length; j++) {
        var kr = state.keyRows[j];
        if (!kr) continue;
        var slotId = kr.isLockKey ? LOCK_KEY_SLOT : j;
        var listening = (state.listeningSlot === slotId);
        var labelVal = kr.isLockKey ? lockKeyStr : keysArr[j];
        setText(kr.labelTr, listening ? meta.keyListening : formatKeyLabel(labelVal));
        try {
          if (aliveObj(kr.img)) {
            kr.img.color = listening ? kr.listenColor : kr.normalColor;
          }
        } catch (eCol) { }
      }
    };

    state.syncAll = function (resetTop) {
      if (state.multCtrl) state.multCtrl.sync();
      if (state.sizeCtrl) state.sizeCtrl.sync();
      var kList = Object.keys(state.switchers);
      for (var ki = 0; ki < kList.length; ki++) state.switchers[kList[ki]].sync();
      if (state.refreshNav) state.refreshNav(resetTop);
      state.refreshKeyLabels();
    };

    state.syncAll(true);
    showDetail(meta.multName, meta.multHint);

    var tab = UE.Object.Instantiate(srcTab.gameObject, tabs, false);
    tab.name = "TabCrossTag";
    killType(tab, "UIToggleObjects");
    killType(tab, "ToggleChangeHandler");
    tab.transform.SetSiblingIndex(srcTab.GetSiblingIndex() + 1);
    setText(tab.transform.Find("Label"), meta.tab);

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
        try { state.syncAll(true); } catch (eSync) { }
        try {
          if (aliveObj(firstSelect) && UE.EventSystems && UE.EventSystems.EventSystem && UE.EventSystems.EventSystem.current) {
            UE.EventSystems.EventSystem.current.SetSelectedGameObject(firstSelect);
          }
        } catch (eEv) { }
      });
      try { if (win.tabMap && typeof win.tabMap.set === "function") win.tabMap.set("TabCrossTag", tg); } catch (eMap) { }
    }

    page.SetActive(false);
    log("Cross Tag tab added to GameSettings (native WidgetStyle + Controller1 cell)");
  }

  function handleKeyCaptureFrame(win) {
    var st = win && win.__ctSetState;
    if (!st) return;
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
    var altHeld = !!(K.LeftAlt !== undefined && I.GetKey(K.LeftAlt)) || !!(K.RightAlt !== undefined && I.GetKey(K.RightAlt));
    var ctrlHeld = !!(K.LeftControl !== undefined && I.GetKey(K.LeftControl)) || !!(K.RightControl !== undefined && I.GetKey(K.RightControl));
    var shiftHeld = !!(K.LeftShift !== undefined && I.GetKey(K.LeftShift)) || !!(K.RightShift !== undefined && I.GetKey(K.RightShift));

    for (var i = 0; i < CAPTURE_KEYS.length; i++) {
      var kn = CAPTURE_KEYS[i];
      var kc = K[kn];
      if (kc !== undefined && I.GetKeyDown(kc)) {
        var parts = [];
        if (ctrlHeld) parts.push("Ctrl");
        if (altHeld) parts.push("Alt");
        if (shiftHeld) parts.push("Shift");
        parts.push(kn);
        var newCombo = parts.join("+");
        var slot = st.listeningSlot;
        if (slot === LOCK_KEY_SLOT) {
          setOpt("lockKey", newCombo);
          st.stopListening(false);
          return;
        }
        var keysArr = normalizeCustomKeys(getOpt("customKeys"), getOpt("squadKeys"));
        var prevCombo = keysArr[slot];
        for (var j = 0; j < MAX_SQUAD_SIZE; j++) {
          if (j !== slot && keysArr[j] === newCombo) {
            keysArr[j] = prevCombo;
          }
        }
        keysArr[slot] = newCombo;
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
