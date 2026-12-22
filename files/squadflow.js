/* =====================================================================
 * local-squad 0.10.2 -- PrepRoom同级入口 ([T] 四人小队) + 4人独立选角
 *   appended to data/js/window/BreedPrepareUI (exports.default = the class)
 *
 * UI
 *   1. PrepRoom bottom bar: standalone [T] 四人小队 keycap + label aligned to
 *      WindowOverlay/Instructions (no ButtonAction cloning).
 *   2. Hero select 4-pick HUD: centered above the character stage portrait
 *      with title + 4 rotated diamond portrait slots (HeroHead_ / crop fallback).
 * ===================================================================== */
(function () {
  var G = globalThis;
  var M = exports;
  var C = M && M.default;
  var LOGP = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad.log"; } catch (e0) { }
    try { var pd = CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad.log"; } catch (e1) { }
    return "@ROOT@/local_only/squad.log";
  })();
  function log(m) { try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " squad flow " + m + "\n"); } catch (e) { } }
  function es(e) { try { return (e && (e.message || e.Message)) || String(e); } catch (x) { return "?"; } }
  try { log("load module def=" + (C ? (C.name || "anon") : "none") + " proto=" + (C && C.prototype ? "1" : "0")); } catch (e0) { }
  if (!C || !C.prototype) return;

  var cs = CS, UE = cs.UnityEngine, UGUI = UE.UI, IN = UE.Input, KC = UE.KeyCode;
  var pu = null;
  try { pu = (typeof puerts !== "undefined" && puerts && puerts.$typeof) ? puerts : require("puerts"); } catch (e) { pu = null; }
  var T = (pu && typeof pu.$typeof === "function") ? function (t) { return pu.$typeof(t); } : null;
  var TMPNS = null;
  try { TMPNS = cs.TMPro || null; } catch (e1) { TMPNS = null; }
  var TMP_LOGGED = 0;

  function num(v) { var n = Number(v); return isFinite(n) ? (n | 0) : 0; }
  function V2(x, y) { return new UE.Vector2(x, y); }
  function V3(x, y, z) { return new UE.Vector3(x, y, z); }
  function rc(t) { try { if (!t || (t.Equals && t.Equals(null))) return false; return true; } catch (e) { return false; } }
  function req(id) { try { return require(id); } catch (e) { return null; } }

  function tyOf(ns, name, tag) {
    try {
      if (!T) return null;
      var raw = ns ? ns[name] : null;
      if (!raw) return null;
      return T(raw) || null;
    } catch (e) { log("type-exc tag=" + tag + " " + es(e)); return null; }
  }
  function tmpTy() {
    if (!T) { if (!TMP_LOGGED) { TMP_LOGGED = 1; log("skip reason=no-typeof"); } return null; }
    var cands = [];
    try { if (TMPNS) cands.push(TMPNS.TextMeshProUGUI); } catch (e) { }
    try { if (cs && cs.TMPro) cands.push(cs.TMPro.TextMeshProUGUI); } catch (e) { }
    for (var i = 0; i < cands.length; i++) {
      if (!cands[i]) continue;
      try { var t = T(cands[i]); if (t) return t; } catch (e3) { }
    }
    if (!TMP_LOGGED) { TMP_LOGGED = 1; log("skip reason=no-tmp-type"); }
    return null;
  }
  function alignCenter() {
    try { if (TMPNS && TMPNS.TextAlignmentOptions && TMPNS.TextAlignmentOptions.Center !== undefined) return TMPNS.TextAlignmentOptions.Center; } catch (e) { }
    return 514;
  }
  function alignLeft() {
    try { if (TMPNS && TMPNS.TextAlignmentOptions && TMPNS.TextAlignmentOptions.Left !== undefined) return TMPNS.TextAlignmentOptions.Left; } catch (e) { }
    return 513;
  }

  function UtilU() { var m = req("Core/Util"); return (m && (m.U || m.default)) || null; }
  function UIUtil() { var m = req("Core/UIUtil"); return (m && (m.default || m.UIUtil || m)) || null; }
  function WindowUtil() { var m = req("Core/WindowUtil"); return (m && (m.default || m)) || null; }
  function AudioUtil() { var m = req("Core/AudioUtil"); return (m && (m.default || m)) || null; }
  function BattleJsInst() {
    try { var m = req("GamePlay/Battle/BattleJs"); var BJ = m && (m.default || m); return BJ && BJ.Instance ? BJ.Instance : null; }
    catch (e) { return null; }
  }

  function heroIdOf(fa) {
    try {
      if (!fa) return 0;
      var s = fa.server || fa.Server;
      if (s && s.id) return num(s.id);
      if (fa.id) return num(fa.id);
    } catch (e) { }
    return 0;
  }
  function heroNameOf(id) {
    try {
      var U = UtilU();
      if (U && U.GetLocale) {
        var nm = U.GetLocale("BaseActor_chs_" + id);
        if (nm && String(nm).indexOf("BaseActor_chs_") < 0) return String(nm);
      }
    } catch (e) { }
    return String(id);
  }

  function detectLang() {
    try {
      var U = UtilU();
      var fn = (U && U.GetLocale) ? function (k) { return U.GetLocale(k); } : null;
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
    } catch (eL) { }
    return "enu";
  }
  function estWidthScale(s) {
    return /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(String(s || "")) ? 1.05 : 0.62;
  }
  function tr(k, a, b) {
    var lg = detectLang();
    if (k === "prepEntry") {
      if (lg === "chs") return "\u8054\u5408\u610f\u8bc6\u8bad\u7ec3";
      if (lg === "cht") return "\u806f\u5408\u610f\u8b58\u8a13\u7df4";
      if (lg === "jpn") return "\u30c1\u30fc\u30e0\u610f\u8b58\u8a13\u7df4";
      if (lg === "kor") return "\uc2a4\ucf70\ub4dc \uc758\uc2dd \ud6c8\ub828";
      return "Squad Training";
    }
    if (k === "pickTitle") {
      var sn = getSquadSize();
      if (lg === "chs") return "\u8054\u5408\u610f\u8bc6\u8bad\u7ec3 (" + a + "/" + sn + ") \u00b7 \u8bf7\u9009\u62e9\u7b2c " + a + " \u4f4d\u89d2\u8272";
      if (lg === "cht") return "\u806f\u5408\u610f\u8b58\u8a13\u7df4 (" + a + "/" + sn + ") \u00b7 \u8acb\u9078\u64c7\u7b2c " + a + " \u4f4d\u89d2\u8272";
      if (lg === "jpn") return "\u30c1\u30fc\u30e0\u610f\u8b58\u8a13\u7df4 (" + a + "/" + sn + ") \u00b7 " + a + "\u4eba\u76ee\u306e\u30ad\u30e3\u30e9\u3092\u9078\u629e";
      if (lg === "kor") return "\uc2a4\ucf70\ub4dc \uc758\uc2dd \ud6c8\ub828 (" + a + "/" + sn + ") \u00b7 " + a + "\ubc88\uc9f8 \uce90\ub9ad\ud130 \uc120\ud0dd";
      return "Squad Training (" + a + "/" + sn + ") - Select hero #" + a;
    }
    if (k === "slot1") {
      if (lg === "chs") return "1 \u9996\u53d1";
      if (lg === "cht") return "1 \u5148\u767c";
      if (lg === "jpn") return "1 \u5148\u767a";
      if (lg === "kor") return "1 \uc120\ubc1c";
      return "1 Starter";
    }
    if (k === "undo") {
      if (lg === "chs") return "\u5df2\u53d6\u6d88\u7b2c " + a + " \u4f4d\uff1a" + b;
      if (lg === "cht") return "\u5df2\u53d6\u6d88\u7b2c " + a + " \u4f4d\uff1a" + b;
      if (lg === "jpn") return a + "\u4eba\u76ee\u3092\u53d6\u308a\u6d88\u3057\u307e\u3057\u305f\uff1a" + b;
      if (lg === "kor") return a + "\ubc88\uc9f8 \uc120\ud0dd \ucde8\uc18c: " + b;
      return "Removed slot " + a + ": " + b;
    }
    if (k === "dupLong") {
      if (lg === "chs") return "\u8be5\u89d2\u8272\u5df2\u5728\u5c0f\u961f\u4e2d\uff0c\u8bf7\u9009\u62e9\u5176\u4ed6\u89d2\u8272";
      if (lg === "cht") return "\u8a72\u89d2\u8272\u5df2\u5728\u5c0f\u968a\u4e2d\uff0c\u8acb\u9078\u64c7\u5176\u4ed6\u89d2\u8272";
      if (lg === "jpn") return "\u3053\u306e\u30ad\u30e3\u30e9\u306f\u65e2\u306b\u30c1\u30fc\u30e0\u306b\u3044\u307e\u3059\u3002\u5225\u306e\u30ad\u30e3\u30e9\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return "\uc774\ubbf8 \uc2a4\ucf70\ub4dc\uc5d0 \ud3ec\ud568\ub41c \uce90\ub9ad\ud130\uc785\ub2c8\ub2e4. \ub2e4\ub978 \uce90\ub9ad\ud130\ub97c \uc120\ud0dd\ud558\uc138\uc694";
      return "Already in squad; choose a different hero";
    }
    if (k === "dupShort") {
      if (lg === "chs") return "\u8be5\u89d2\u8272\u5df2\u5728\u5c0f\u961f\u4e2d";
      if (lg === "cht") return "\u8a72\u89d2\u8272\u5df2\u5728\u5c0f\u968a\u4e2d";
      if (lg === "jpn") return "\u3053\u306e\u30ad\u30e3\u30e9\u306f\u65e2\u306b\u30c1\u30fc\u30e0\u306b\u3044\u307e\u3059";
      if (lg === "kor") return "\uc774\ubbf8 \uc2a4\ucf70\ub4dc\uc5d0 \ud3ec\ud568\ub41c \uce90\ub9ad\ud130\uc785\ub2c8\ub2e4";
      return "Hero is already in the squad";
    }
    if (k === "pickedNext") {
      if (lg === "chs") return "\u5df2\u9009\u7b2c " + a + " \u4f4d\uff1a" + b + "\uff0c\u8bf7\u9009\u62e9\u7b2c " + (a + 1) + " \u4f4d";
      if (lg === "cht") return "\u5df2\u9078\u7b2c " + a + " \u4f4d\uff1a" + b + "\uff0c\u8acb\u9078\u64c7\u7b2c " + (a + 1) + " \u4f4d";
      if (lg === "jpn") return a + "\u4eba\u76ee\u3092\u9078\u629e\uff1a" + b + "\u3002" + (a + 1) + "\u4eba\u76ee\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return a + "\ubc88\uc9f8 \uc120\ud0dd: " + b + " (" + (a + 1) + "\ubc88\uc9f8\ub97c \uc120\ud0dd\ud558\uc138\uc694)";
      return "Picked #" + a + ": " + b + ". Select hero #" + (a + 1);
    }
    if (k === "evoNext") {
      if (lg === "chs") return "\u5df2\u786e\u8ba4\u7b2c " + a + " \u4f4d\u4f20\u627f\u4f53\uff0c\u8bf7\u4e3a\u7b2c " + (a + 1) + " \u4f4d\uff08" + b + "\uff09\u9009\u62e9\u4f20\u627f\u4f53";
      if (lg === "cht") return "\u5df2\u78ba\u8a8d\u7b2c " + a + " \u4f4d\u50b3\u627f\u9ad4\uff0c\u8acb\u70ba\u7b2c " + (a + 1) + " \u4f4d\uff08" + b + "\uff09\u9078\u64c7\u50b3\u627f\u9ad4";
      if (lg === "jpn") return a + "\u4eba\u76ee\u306e\u7d99\u627f\u4f53\u3092\u78ba\u5b9a\u3057\u307e\u3057\u305f\u3002" + (a + 1) + "\u4eba\u76ee\uff08" + b + "\uff09\u306e\u7d99\u627f\u4f53\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return a + "\ubc88\uc9f8 \uacc4\uc2b9\uccb4 \ud655\uc815. " + (a + 1) + "\ubc88\uc9f8(" + b + ")\uc758 \uacc4\uc2b9\uccb4\ub97c \uc120\ud0dd\ud558\uc138\uc694";
      return "Confirmed legacy for #" + a + ". Select legacy for #" + (a + 1) + " (" + b + ")";
    }
    if (k === "fesTitleBanner") {
      var sn2 = getSquadSize();
      if (lg === "chs") return "\u8054\u5408 [" + a + "/" + sn2 + "] \u00b7 \u4e3a\u3010" + b + "\u3011\u9009\u62e9\u4f20\u627f\u4f53";
      if (lg === "cht") return "\u806f\u5408 [" + a + "/" + sn2 + "] \u00b7 \u70ba\u3010" + b + "\u3011\u9078\u64c7\u50b3\u627f\u9ad4";
      if (lg === "jpn") return "\u5408\u540c [" + a + "/" + sn2 + "] \u00b7 \u3010" + b + "\u3011\u306e\u7d99\u627f\u4f53\u3092\u9078\u629e";
      if (lg === "kor") return "\ud569\ub3d9 [" + a + "/" + sn2 + "] \u00b7 [" + b + "] \uacc4\uc2b9\uccb4 \uc120\ud0dd";
      return "Joint [" + a + "/" + sn2 + "] - Select Evotypes for " + b;
    }
    return "";
  }

  /* ------------------------------- widgets ------------------------------ */
  var _wTex = null, _wSp = null;
  function whiteTex() {
    if (_wTex && rc(_wTex)) return _wTex;
    try {
      if (UE.Texture2D && UE.Texture2D.whiteTexture) { _wTex = UE.Texture2D.whiteTexture; return _wTex; }
    } catch (e) { }
    try {
      var t = new UE.Texture2D(2, 2);
      var c = new UE.Color(1, 1, 1, 1);
      for (var x = 0; x < 2; x++) for (var y = 0; y < 2; y++) t.SetPixel(x, y, c);
      t.Apply();
      _wTex = t;
      return _wTex;
    } catch (e2) { return null; }
  }
  function whiteSprite() {
    if (_wSp && rc(_wSp)) return _wSp;
    try {
      var tx = whiteTex();
      if (tx && UE.Sprite && UE.Sprite.Create) {
        _wSp = UE.Sprite.Create(tx, new UE.Rect(0, 0, tx.width || 2, tx.height || 2), V2(0.5, 0.5), 100);
        return _wSp;
      }
    } catch (e) { }
    return null;
  }

  function node(parent, name, w, h) {
    var rty = tyOf(UE, "RectTransform", "rect");
    if (!rty) return null;
    var go = new UE.GameObject(name);
    try { if (parent && parent.gameObject) go.layer = parent.gameObject.layer; } catch (eL) { }
    var rt = go.AddComponent(rty);
    if (!rt) return null;
    rt.SetParent(parent, false);
    try {
      rt.anchorMin = V2(0.5, 0.5); rt.anchorMax = V2(0.5, 0.5); rt.pivot = V2(0.5, 0.5);
      rt.anchoredPosition = V2(0, 0);
    } catch (eA) { }
    rt.sizeDelta = V2(w, h); rt.localScale = V3(1, 1, 1);
    return rt;
  }
  function solid(rt, r, g, b, a) {
    if (!rt) return null;
    var wty = tyOf(UGUI, "RawImage", "rawimage");
    if (!wty) return null;
    var im = rt.gameObject.GetComponent ? rt.gameObject.GetComponent(wty) : null;
    if (!im) im = rt.gameObject.AddComponent(wty);
    if (!im) return null;
    var tx = whiteTex();
    if (tx) im.texture = tx;
    im.color = new UE.Color(r, g, b, a);
    im.raycastTarget = false;
    return im;
  }
  function label(rt, text, size, align, w, h, srcTmp) {
    if (!rt) return null;
    var tty = tmpTy();
    if (!tty) return null;
    var tx = rt.gameObject.AddComponent(tty);
    if (!tx) return null;
    if (srcTmp) {
      try { if (srcTmp.font) tx.font = srcTmp.font; } catch (eF) { }
      try { if (srcTmp.fontSharedMaterial) tx.fontSharedMaterial = srcTmp.fontSharedMaterial; } catch (eM) { }
    }
    tx.text = String(text); tx.fontSize = size; tx.alignment = align;
    try { tx.enableWordWrapping = false; } catch (eW) { }
    if (w) tx.rectTransform.sizeDelta = V2(w, h || 20);
    tx.raycastTarget = false; return tx;
  }
  function clearNode(rt) { try { if (rc(rt)) UE.Object.Destroy(rt.gameObject); } catch (e) { } }

  /* --------------------------- input helpers ---------------------------- */
  var _edgePrev = {};
  function keyDownEdge(name) {
    var now = false;
    try {
      var k = KC ? KC[name] : undefined;
      if (k !== undefined && k !== null) {
        if (typeof IN.GetKey === "function") now = !!IN.GetKey(k);
        else if (typeof IN.GetKeyDown === "function") now = !!IN.GetKeyDown(k);
      }
    } catch (e) { now = false; }
    var was = !!_edgePrev[name];
    _edgePrev[name] = now;
    return now && !was;
  }
  function mouseClicked() {
    try { return typeof IN.GetMouseButtonDown === "function" ? !!IN.GetMouseButtonDown(0) : false; }
    catch (e) { return false; }
  }
  function mousePos() { try { return IN.mousePosition; } catch (e) { return null; } }
  function hitRt(rt, mp) {
    try {
      if (!rc(rt) || !mp) return false;
      var sp = UE.RectTransformUtility.WorldToScreenPoint(null, rt.position);
      var rs = null; try { rs = rt.rect ? rt.rect.size : null; } catch (eR) { rs = null; }
      var sd = rs || rt.sizeDelta || { x: 0, y: 0 };
      var ls = rt.lossyScale || rt.localScale || { x: 1, y: 1 };
      var w = Math.abs(num(sd.x) * (num(ls.x) || 1));
      var h = Math.abs(num(sd.y) * (num(ls.y) || 1));
      var mx = num(mp.x), my = num(mp.y);
      return mx >= num(sp.x) - w / 2 && mx <= num(sp.x) + w / 2 && my >= num(sp.y) - h / 2 && my <= num(sp.y) + h / 2;
    } catch (e) { return false; }
  }

  /* ======================== 1. PrepRoom 同级提示 ======================== */
  var _prepPrompt = null;     /* { root, lb, layoutParent } */
  var _prepBtns = null;
  var _cachedMapRoot = null;
  var _prepPollCnt = 0;
  var _insLogged = false;

  function findPrepBtnsCached() {
    try {
      var bj = BattleJsInst();
      var b = bj && bj.Battle;
      var mr = b && b.MapMgr && b.MapMgr.RootObj;
      if (!rc(mr)) { _cachedMapRoot = null; _prepBtns = null; return null; }
      if (_cachedMapRoot !== mr) {
        _cachedMapRoot = mr;
        _prepBtns = null;
        _prepPollCnt = 0;
      }
      if (!rc(_prepBtns) && ((_prepPollCnt++ % 15) === 0)) {
        var prep = cs.TransQuery.Query(mr.transform, "PrepRoomPreSelectBtns");
        _prepBtns = (prep && cs.TransQuery.Query(prep, "BtnPve")) || cs.TransQuery.Query(mr.transform, "BtnPve") || prep;
      }
      return _prepBtns;
    } catch (e) { return null; }
  }
  function findBattleMapElem(name) {
    try {
      var bj = BattleJsInst();
      var b = bj && bj.Battle;
      if (!b || !b.MapMgr || !b.MapMgr.RootObj) return null;
      return cs.TransQuery.Query(b.MapMgr.RootObj.transform, name);
    } catch (e) { return null; }
  }
  function isActiveInHierarchy(tr) {
    try {
      if (!rc(tr) || !tr.gameObject) return false;
      if (tr.gameObject.activeInHierarchy !== undefined) return !!tr.gameObject.activeInHierarchy;
      return !!tr.gameObject.activeSelf;
    } catch (e) { return false; }
  }
  function findInstructionsGo() {
    try {
      return UE.GameObject.Find("SingletonOrganizer/(Singleton)_UIManager/CanvasRoot/WindowOverlay/Instructions");
    } catch (e) { return null; }
  }
  function isUnderNode(tr, anc) {
    try {
      var p = tr;
      for (var d = 0; d < 8 && rc(p); d++) {
        if (p === anc || (p.Equals && anc && p.Equals(anc)) || p.name === "LSSquadPrepPrompt") return true;
        p = p.parent;
      }
    } catch (e) { }
    return false;
  }
  function findPromptRefTmp(insGo) {
    var best = null, bestScore = -999999;
    try {
      var tty = tmpTy();
      if (!tty || !insGo || !insGo.GetComponentsInChildren) return null;
      var arr = insGo.GetComponentsInChildren(tty, true);
      var cnt = arr ? (arr.Length !== undefined ? arr.Length : (arr.length || 0)) : 0;
      for (var i = 0; i < cnt; i++) {
        var tx = arr.get_Item ? arr.get_Item(i) : arr[i];
        if (!tx || (tx.gameObject && !tx.gameObject.activeInHierarchy)) continue;
        if (_prepPrompt && rc(_prepPrompt.root) && isUnderNode(tx.transform, _prepPrompt.root)) continue;
        var s = ""; try { s = String(tx.text || "").trim(); } catch (e1) { }
        if (!s || s.length < 2) continue;
        var sc = 0;
        if (s.indexOf("\u8bad\u7ec3") >= 0) sc += 10000;
        if (s.indexOf("\u8fd4\u56de") >= 0) sc += 5000;
        try {
          var rt = tx.rectTransform || tx.transform;
          sc += rt && rt.position ? Number(rt.position.x) : 0;
        } catch (e2) { }
        if (!best || sc > bestScore) { best = tx; bestScore = sc; }
      }
    } catch (e) { }
    return best;
  }

  function dropPrepPrompt() {
    if (_prepPrompt && _prepPrompt.root) clearNode(_prepPrompt.root);
    _prepPrompt = null;
  }

  function findHLayoutParent(tr) {
    try {
      var hty = tyOf(UGUI, "HorizontalLayoutGroup", "hlg");
      if (!hty) return null;
      var p = tr;
      for (var d = 0; d < 5 && rc(p); d++) {
        if (p.gameObject && p.gameObject.GetComponent(hty)) return p;
        p = p.parent;
      }
    } catch (e) { }
    return null;
  }

  function findChildTmpWith(ch, substrs) {
    try {
      var tty = tmpTy();
      if (!tty || !ch || !ch.gameObject || !ch.gameObject.GetComponentsInChildren) return null;
      var arr = ch.gameObject.GetComponentsInChildren(tty, true);
      var n2 = arr ? (arr.Length !== undefined ? arr.Length : (arr.length || 0)) : 0;
      for (var j = 0; j < n2; j++) {
        var t2 = arr.get_Item ? arr.get_Item(j) : arr[j];
        var st2 = ""; try { st2 = String((t2 && t2.text) || ""); } catch (eT) { }
        for (var k = 0; k < substrs.length; k++) {
          if (st2.indexOf(substrs[k]) >= 0) return t2;
        }
      }
    } catch (e) { }
    return null;
  }

  function findSingleChildRef(parent, skipRoot) {
    try {
      if (!rc(parent)) return null;
      var cnt = num(parent.childCount);
      for (var i = 0; i < cnt; i++) {
        var ch = parent.GetChild ? parent.GetChild(i) : null;
        if (!rc(ch) || (skipRoot && (ch === skipRoot || (ch.Equals && ch.Equals(skipRoot))))) continue;
        if (!isActiveInHierarchy(ch)) continue;
        var tx = findChildTmpWith(ch, ["\u5355\u4eba", "Solo", "Single"]);
        if (tx) return { idx: i, tmp: tx };
      }
    } catch (e) { }
    return null;
  }

  function placePromptSibling(root, parent) {
    try {
      if (!rc(root) || !rc(parent)) return { tag: "none", moved: false };
      var cnt = num(parent.childCount);
      var curIdx = typeof root.GetSiblingIndex === "function" ? num(root.GetSiblingIndex()) : -1;
      var single = findSingleChildRef(parent, root);
      if (single && single.idx >= 0 && typeof root.SetSiblingIndex === "function") {
        if (curIdx === single.idx + 1) return { tag: "single", moved: false, single: single };
        var targetAfter = (curIdx >= 0 && curIdx < single.idx) ? single.idx : Math.min(cnt, single.idx + 1);
        root.SetSiblingIndex(targetAfter);
        return { tag: "single", moved: true, single: single };
      }
      var quitIdx = -1;
      for (var i = 0; i < cnt; i++) {
        var ch = parent.GetChild ? parent.GetChild(i) : null;
        if (!rc(ch) || ch === root || (ch.Equals && ch.Equals(root))) continue;
        if (!isActiveInHierarchy(ch)) continue;
        if (findChildTmpWith(ch, ["\u8fd4\u56de", "Back", "Return"])) { quitIdx = i; break; }
      }
      if (quitIdx >= 0 && typeof root.SetSiblingIndex === "function") {
        var wantQuit = (curIdx >= 0 && curIdx < quitIdx) ? Math.max(0, quitIdx - 1) : quitIdx;
        if (curIdx === wantQuit) return { tag: "quit", moved: false };
        root.SetSiblingIndex(wantQuit);
        return { tag: "quit", moved: true };
      } else if (typeof root.SetAsLastSibling === "function") {
        if (curIdx === cnt - 1) return { tag: "last", moved: false };
        root.SetAsLastSibling();
        return { tag: "last", moved: true };
      }
      return { tag: "last", moved: false };
    } catch (eP) {
      try { if (typeof root.SetAsLastSibling === "function") root.SetAsLastSibling(); } catch (e2) { }
      return { tag: "err", moved: true };
    }
  }

  function resolvePromptFs(refTmp, hlgParent) {
    var fs = (refTmp && num(refTmp.fontSize) > 0) ? num(refTmp.fontSize) : 26;
    try {
      if (refTmp && refTmp.transform && refTmp.transform.lossyScale && hlgParent && hlgParent.lossyScale) {
        var sy = Number(refTmp.transform.lossyScale.y || 1) / Math.max(0.01, Number(hlgParent.lossyScale.y || 1));
        if (sy > 0.5 && sy < 2.5 && Math.abs(sy - 1) > 0.03) fs = Math.round(fs * sy * 10) / 10;
      }
    } catch (eSc) { }
    if (fs > 0 && fs < 26) fs = Math.max(27, Math.round(fs * 1.125 * 10) / 10);
    return Math.max(26, fs);
  }

  function applyPromptSizing(p, refTmp, hlgParent) {
    if (!p || !rc(p.root) || !p.lb) return;
    var labelStr = tr("prepEntry");
    var fs = resolvePromptFs(refTmp, hlgParent);
    var keyBox = Math.max(26, Math.min(34, Math.round(fs * 1.08)));
    var padL = 16, padR = 16, gapX = 8;
    var rowH = Math.max(34, Math.ceil(fs * 1.45));
    var estTextW = Math.ceil(labelStr.length * fs * estWidthScale(labelStr));
    try {
      try { if (p.lb.enableAutoSizing !== undefined) p.lb.enableAutoSizing = false; } catch (eAs) { }
      p.lb.fontSize = fs;
      if (refTmp) {
        if (refTmp.font) p.lb.font = refTmp.font;
        if (refTmp.fontSharedMaterial) p.lb.fontSharedMaterial = refTmp.fontSharedMaterial;
        if (refTmp.color) p.lb.color = refTmp.color;
        if (refTmp.fontStyle !== undefined) p.lb.fontStyle = refTmp.fontStyle;
        if (refTmp.fontWeight !== undefined) p.lb.fontWeight = refTmp.fontWeight;
        if (refTmp.characterSpacing !== undefined) p.lb.characterSpacing = refTmp.characterSpacing;
      }
      if (typeof p.lb.GetPreferredValues === "function") {
        var pv = p.lb.GetPreferredValues(labelStr);
        var pw = Math.ceil(Number((pv && pv.x) || 0));
        if (pw > 40 && pw < 420) estTextW = pw + 2;
      }
    } catch (eLb) { }
    var totalW = padL + keyBox + gapX + estTextW + padR;
    try { p.root.sizeDelta = V2(totalW, rowH); } catch (eR) { }
    try {
      if (p.bOuter) {
        p.bOuter.sizeDelta = V2(keyBox, keyBox);
        p.bOuter.anchoredPosition = V2(-totalW / 2 + padL + keyBox / 2, 0);
      }
      if (p.bInner) p.bInner.sizeDelta = V2(keyBox - 4, keyBox - 4);
      if (p.bTxtNode) p.bTxtNode.sizeDelta = V2(keyBox - 4, keyBox - 4);
      if (p.keyTx) p.keyTx.fontSize = Math.max(14, Math.round(keyBox * 0.54));
      if (p.lbNode) {
        p.lbNode.sizeDelta = V2(estTextW, rowH);
        p.lbNode.anchoredPosition = V2(-totalW / 2 + padL + keyBox + gapX + estTextW / 2, 0);
      }
      if (p.le) { p.le.preferredWidth = totalW; p.le.preferredHeight = rowH; p.le.minWidth = totalW; }
    } catch (eSz) { }
    if (UGUI.LayoutRebuilder && UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate) {
      try { UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate(p.root); } catch (eLRa) { }
      if (hlgParent) try { UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate(hlgParent); } catch (eLRb) { }
    }
  }

  function ensurePrepPrompt() {
    try {
      var prepBtns = findPrepBtnsCached();
      var selectOpen = (G.BB4UI && G.BB4UI.isOpen) || (_activeHS && isActiveInHierarchy(_activeHS.CsObj && _activeHS.CsObj.transform));
      var shouldShow = isActiveInHierarchy(prepBtns) && !selectOpen;

      if (!shouldShow) {
        if (_prepPrompt && rc(_prepPrompt.root) && _prepPrompt.root.gameObject.activeSelf) {
          _prepPrompt.root.gameObject.SetActive(false);
          if (_prepPrompt.layoutParent && UGUI.LayoutRebuilder && UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate) {
            try { UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate(_prepPrompt.layoutParent); } catch (eLR) { }
          }
        }
        return false;
      }

      if (_prepPrompt && rc(_prepPrompt.root)) {
        var lp = _prepPrompt.layoutParent || _prepPrompt.root.parent;
        var wasHidden = !_prepPrompt.root.gameObject.activeSelf;
        var placeRes = placePromptSibling(_prepPrompt.root, lp);
        var needSizeSync = !_prepPrompt.syncedSingle || (placeRes.single && placeRes.single.tmp && placeRes.single.tmp !== _prepPrompt.refTmp);
        if (needSizeSync && placeRes.tag === "single") {
          var sgNow = placeRes.single || findSingleChildRef(lp, _prepPrompt.root);
          if (sgNow && sgNow.tmp) {
            applyPromptSizing(_prepPrompt, sgNow.tmp, _prepPrompt.layoutParent);
            _prepPrompt.refTmp = sgNow.tmp;
            _prepPrompt.syncedSingle = true;
            log("preproom prompt synced-single fs=" + (_prepPrompt.lb ? num(_prepPrompt.lb.fontSize) : "?"));
          }
        }
        if (wasHidden) _prepPrompt.root.gameObject.SetActive(true);
        if ((wasHidden || placeRes.moved || (needSizeSync && placeRes.tag === "single")) && lp && UGUI.LayoutRebuilder && UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate) {
          try { UGUI.LayoutRebuilder.ForceRebuildLayoutImmediate(lp); } catch (eLR2) { }
        }
        return true;
      }

      var insGo = findInstructionsGo();
      if (!insGo || !insGo.transform) return false;

      var refTmp = findPromptRefTmp(insGo);
      var hlgParent = refTmp ? findHLayoutParent(refTmp.transform) : null;
      var sgInit = hlgParent ? findSingleChildRef(hlgParent, null) : null;
      if (sgInit && sgInit.tmp) refTmp = sgInit.tmp;
      var fs = resolvePromptFs(refTmp, hlgParent);
      if (!_insLogged) {
        _insLogged = true;
        log("preproom instructions found ref=" + (refTmp ? String(refTmp.text || "") : "none") + " fs=" + fs + " hlg=" + (hlgParent ? 1 : 0));
      }

      var labelStr = tr("prepEntry");
      var estTextW = Math.ceil(labelStr.length * fs * estWidthScale(labelStr));
      var keyBox = Math.max(26, Math.min(34, Math.round(fs * 1.15)));
      var padL = 16, padR = 16, gapX = 8;
      var totalW = padL + keyBox + gapX + estTextW + padR;
      var rowH = Math.max(34, Math.ceil(fs * 1.45));

      var parent = hlgParent || insGo.transform;
      var root = node(parent, "LSSquadPrepPrompt", totalW, rowH);
      if (!root) return false;

      /* Crisp white-bordered [T] keycap: RawImage and TMP MUST be on separate GameObjects */
      var bOuter = node(root, "KeyBorder", keyBox, keyBox);
      bOuter.anchoredPosition = V2(-totalW / 2 + padL + keyBox / 2, 0);
      solid(bOuter, 0.78, 0.78, 0.82, 0.88);
      var bInner = node(bOuter, "KeyInner", keyBox - 4, keyBox - 4);
      solid(bInner, 0.06, 0.07, 0.10, 0.96);
      var bTxtNode = node(bInner, "KeyTxt", keyBox - 4, keyBox - 4);
      var keyTx = label(bTxtNode, "T", Math.max(14, Math.round(keyBox * 0.56)), alignCenter(), keyBox - 4, keyBox - 4, refTmp);
      try { if (keyTx) keyTx.color = new UE.Color(0.95, 0.95, 0.98, 1); } catch (eKT) { }

      var lbNode = node(root, "Text", estTextW, rowH);
      lbNode.anchoredPosition = V2(-totalW / 2 + padL + keyBox + gapX + estTextW / 2, 0);
      var lb = label(lbNode, labelStr, fs, alignLeft(), estTextW, rowH, refTmp);

      var le = null;
      var placedInit = "none";
      if (hlgParent) {
        try {
          var hty = tyOf(UGUI, "HorizontalLayoutGroup", "hlg");
          if (hty) {
            var hlgSelf = root.gameObject.AddComponent(hty);
            if (hlgSelf) {
              hlgSelf.spacing = gapX;
              try { hlgSelf.childAlignment = UE.TextAnchor.MiddleLeft; } catch (eTA) { }
              try { hlgSelf.childControlWidth = false; hlgSelf.childControlHeight = false; } catch (eCW) { }
              try { hlgSelf.childForceExpandWidth = false; hlgSelf.childForceExpandHeight = false; } catch (eFE) { }
              try {
                if (UE.RectOffset) hlgSelf.padding = new UE.RectOffset(padL, padR, 0, 0);
                else if (hlgSelf.padding) { hlgSelf.padding.left = padL; hlgSelf.padding.right = padR; }
              } catch (ePD) { }
            }
          }
          var leTy = tyOf(UGUI, "LayoutElement", "le");
          if (leTy) {
            le = root.gameObject.AddComponent(leTy);
            if (le) { le.preferredWidth = totalW; le.preferredHeight = rowH; le.minWidth = totalW; }
          }
          placedInit = placePromptSibling(root, hlgParent);
        } catch (eHL) { }
      } else {
        try {
          if (refTmp && refTmp.rectTransform) {
            var rrt = refTmp.rectTransform;
            var rc0 = rrt.rect ? rrt.rect.center : V2(0, 0);
            var wc = rrt.TransformPoint(V3(rc0.x || 0, rc0.y || 0, 0));
            root.position = wc;
            var refW = rrt.rect ? Math.abs(Number(rrt.rect.width) || 90) : 90;
            var curAp = root.anchoredPosition || { x: 0, y: 0 };
            root.anchoredPosition = V2(Number(curAp.x || 0) + refW / 2 + totalW / 2 + 16, Number(curAp.y || 0));
          } else {
            root.anchorMin = V2(0.5, 0); root.anchorMax = V2(0.5, 0); root.pivot = V2(0.5, 0.5);
            root.anchoredPosition = V2(460, 56);
          }
          placedInit = placePromptSibling(root, parent);
        } catch (ePos) {
          root.anchoredPosition = V2(460, -484);
        }
      }

      _prepPrompt = {
        root: root, lb: lb, lbNode: lbNode, bOuter: bOuter, bInner: bInner, bTxtNode: bTxtNode,
        keyTx: keyTx, le: le, layoutParent: hlgParent, refTmp: (sgInit && sgInit.tmp) || null,
        syncedSingle: !!(sgInit && sgInit.tmp && placedInit && placedInit.tag === "single")
      };
      applyPromptSizing(_prepPrompt, refTmp, hlgParent);
      log("preproom prompt ready");
      return true;
    } catch (e) {
      log("preproom prompt EXC " + es(e));
      return false;
    }
  }

  function startSquadFromPrep(src) {
    try {
      var UI = UIUtil();
      if (!UI) { log("preproom start fail reason=no-uiutil"); return; }
      var prepBtns = findBattleMapElem("PrepRoomPreSelectBtns");
      if (prepBtns && prepBtns.gameObject) prepBtns.gameObject.SetActive(false);
      var ovr = findBattleMapElem("OverrideBtnStateObj");
      if (ovr && ovr.gameObject) ovr.gameObject.SetActive(false);
      if (_prepPrompt && rc(_prepPrompt.root)) _prepPrompt.root.gameObject.SetActive(false);

      G.__lsSquadIntent = 1;
      G.__lsSquadEntering = 1;
      G.__lsSquadSelection = { confirmed: false, ids: [] };
      log("preproom fork=squad src=" + (src || "key"));

      var w = UI.AcquireWindow ? UI.AcquireWindow(C) : null;
      if (w && w.OpenSingleBreedHeroSelect) {
        w.OpenSingleBreedHeroSelect();
      } else {
        G.__lsSquadEntering = 0;
        log("preproom start fail reason=no-window");
      }
    } catch (e) {
      G.__lsSquadEntering = 0;
      log("preproom start EXC " + es(e));
    }
  }

  function hookEnterPrepare() {
    try {
      var m = req("GamePlay/Battle/BattleModule/ModuleEnterPrepare") || req("gameplay/battle/battlemodule/ModuleEnterPrepare");
      var MEP = m && (m.default || m.ModuleEnterPrepare || m);
      if (!MEP || !MEP.prototype) return false;
      if (MEP.prototype.__lsEnterPrepHook) return true;
      var origEndRun = MEP.prototype.BreedPrepareEndRun;
      if (typeof origEndRun !== "function") return false;
      MEP.prototype.BreedPrepareEndRun = async function () {
        var r = await origEndRun.apply(this, arguments);
        try {
          if (!G.__lsSquadEntering) {
            G.__lsSquadIntent = 0;
            if (G.__LS_SQUAD) { G.__LS_SQUAD.intentRunDungeon = null; G.__LS_SQUAD.intentBattle = null; }
          }
          ensurePrepPrompt();
        } catch (e) { log("preproom post EXC " + es(e)); }
        return r;
      };
      MEP.prototype.__lsEnterPrepHook = 1;
      log("enterprep hook installed");
      return true;
    } catch (e) {
      log("enterprep hook EXC " + es(e));
      return false;
    }
  }

  /* ================== 2. 4人独立选角 (菱形头像HUD + 双路径) =============== */
  var _picked = [];
  var _pickedEvos = [];
  var _pickedEvosRaw = [];
  var _savedEvos = null;
  var _pickBar = null;
  var _activeHS = null;
  var _suppressErrSfx = false;
  var _pendingToast = "";

  function loadHeadSpriteDirect(id) {
    try {
      var nm = "HeroHead_" + id, atlas = "UI/Atlas/EvoCharacter/EvoCharacter";
      try {
        var A = require("Example").ModRegistry.spriteAlias, al = A && A[nm];
        if (al) {
          if (String(al).indexOf("tex:") === 0) {
            var U0 = UtilU();
            var am0 = U0 && U0.GetSingleton ? U0.GetSingleton(cs.NOAH.Asset.AssetManagerBase) : null;
            var tx0 = am0 ? am0.LoadAssetByType(tyOf(UE, "Texture2D", "tex"), String(al).slice(4)) : null;
            if (tx0 && rc(tx0)) return UE.Sprite.Create(tx0, new UE.Rect(0, 0, tx0.width, tx0.height), V2(0.5, 0.5), 100);
          } else if (String(al).indexOf("|") >= 0) {
            var q = String(al).split("|"); atlas = q[0]; nm = q[1];
          } else {
            nm = String(al);
          }
        }
      } catch (eAl) { }
      var U = UtilU();
      var am = U && U.GetSingleton ? U.GetSingleton(cs.NOAH.Asset.AssetManagerBase) : null;
      var sty = tyOf(UE, "Sprite", "sprite");
      if (am && sty) {
        var sp = am.LoadAssetByType(sty, atlas, nm);
        if (sp && rc(sp)) return sp;
      }
    } catch (e) { }
    return null;
  }

  function setDiamondHero(sl, id) {
    if (!sl) return;
    if (!id) {
      try { if (sl.headImg) sl.headImg.gameObject.SetActive(false); } catch (e1) { }
      try { if (sl.portImg) sl.portImg.gameObject.SetActive(false); } catch (e2) { }
      return;
    }
    var sp = null, tex = null;
    var C5 = G.BB4S5 && G.BB4S5.C;
    if (C5) {
      try { if (C5.headSprite) sp = C5.headSprite(id); } catch (eS) { sp = null; }
      if (!sp && C5.heroTexture) {
        try { tex = C5.heroTexture(id, C5.skinOf ? C5.skinOf(id) : 0); } catch (eT) { tex = null; }
      }
    }
    if (!sp && !tex) sp = loadHeadSpriteDirect(id);

    if (sp && rc(sp) && sl.headImg) {
      try {
        sl.headImg.sprite = sp;
        sl.headImg.gameObject.SetActive(true);
        if (sl.portImg) sl.portImg.gameObject.SetActive(false);
        return;
      } catch (eH) { }
    }
    if (tex && rc(tex) && sl.portImg) {
      try {
        sl.portImg.texture = tex;
        if (C5 && C5.measure) {
          var ms = C5.measure(tex), s2 = 0.42, hv = s2 * tex.width / Math.max(1, tex.height);
          var ux = Math.max(0, Math.min(1 - s2, ms.cx - s2 / 2));
          var uy = Math.max(0, Math.min(1 - hv, 1 - ms.top - hv + 0.02));
          sl.portImg.uvRect = new UE.Rect(ux, uy, s2, hv);
        } else {
          sl.portImg.uvRect = new UE.Rect(0.2, 0.45, 0.6, 0.5);
        }
        sl.portImg.gameObject.SetActive(true);
        if (sl.headImg) sl.headImg.gameObject.SetActive(false);
        return;
      } catch (eP) { }
    }
    try { if (sl.headImg) sl.headImg.gameObject.SetActive(false); } catch (e3) { }
    try { if (sl.portImg) sl.portImg.gameObject.SetActive(false); } catch (e4) { }
  }

  function dropPickBar() {
    if (_pickBar && _pickBar.root) clearNode(_pickBar.root);
    _pickBar = null;
  }

  function getSquadSize() {
    try {
      if (typeof G.__lsSquad_getOpt === "function") {
        var n1 = Math.round(Number(G.__lsSquad_getOpt("squadSize")));
        if (isFinite(n1) && n1 >= 2 && n1 <= 10) return n1;
      }
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.slotSquadSizes) {
        var sl = (typeof G.__lsSquad_getActiveSlot === "function") ? Number(G.__lsSquad_getActiveSlot()) : 0;
        var sk = sl > 0 ? ("slot:" + sl) : "default";
        var sv = G.__lsSquadOptsCache.slotSquadSizes[sk];
        if (sv != null) {
          var n0 = Math.round(Number(sv));
          if (isFinite(n0) && n0 >= 2 && n0 <= 10) return n0;
        }
      }
    } catch (e) { }
    return 4;
  }

  function paintPickBar() {
    if (!_pickBar) return;
    var n = _pickBar.slots ? _pickBar.slots.length : getSquadSize();
    var step = Math.min(_picked.length + 1, n);
    try {
      _pickBar.title.text = tr("pickTitle", step);
    } catch (eT) { }
    for (var i = 0; i < n; i++) {
      var sl = _pickBar.slots[i];
      if (!sl) continue;
      var id = _picked[i] || 0;
      var isCur = (i === _picked.length);
      setDiamondHero(sl, id);
      try {
        sl.border.color = id
          ? new UE.Color(0.88, 0.94, 1.0, 0.95)
          : (isCur ? new UE.Color(1.0, 0.80, 0.24, 0.98) : new UE.Color(0.32, 0.34, 0.44, 0.80));
      } catch (e1) { }
      try {
        var evN = (_pickedEvos[i] && _pickedEvos[i].length) ? _pickedEvos[i].length : 0;
        sl.sub.text = id ? (heroNameOf(id) + (evN > 0 ? (" [" + evN + "]") : "")) : (i === 0 ? tr("slot1") : String(i + 1));
        sl.sub.color = id
          ? new UE.Color(0.96, 0.97, 1.0, 1)
          : (isCur ? new UE.Color(1.0, 0.84, 0.38, 1) : new UE.Color(0.55, 0.57, 0.65, 1));
      } catch (e2) { }
    }
  }

  function resolvePickBarParent(fallbackTr) {
    try {
      if (G.BB4S5 && G.BB4S5.st && rc(G.BB4S5.st.root)) return G.BB4S5.st.root;
    } catch (e) { }
    return fallbackTr;
  }

  function buildPickBar(fallbackTr) {
    dropPickBar();
    var parentTr = resolvePickBarParent(fallbackTr);
    if (!rc(parentTr)) return;

    var srcTmp = null;
    try { if (G.BB4S5 && G.BB4S5.st && G.BB4S5.st.name) srcTmp = G.BB4S5.st.name; } catch (eF) { }

    var nSlots = getSquadSize();
    var stepX = nSlots <= 4 ? 104 : Math.max(76, Math.floor(900 / nSlots));
    var rootW = Math.max(480, nSlots * stepX + 36);
    var holderW = Math.min(86, stepX - 6);
    var bSz = nSlots <= 4 ? 64 : (nSlots <= 6 ? 54 : (nSlots <= 8 ? 46 : 42));
    var mSz = bSz - 8;
    var wSz = Math.round(bSz * 1.28);

    /* Centered at top of the center stage (completely above the center hero's head) */
    var root = node(parentTr, "LSSquadPickBar", rootW, 148);
    if (!root) return;
    root.anchoredPosition = V2(0, 444);
    try { root.SetAsLastSibling(); } catch (eZ) { }

    var titlePill = node(root, "TitlePill", Math.max(420, Math.min(620, rootW - 20)), 32);
    titlePill.anchoredPosition = V2(0, 56);
    solid(titlePill, 0.03, 0.03, 0.06, 0.78);
    var titleTxtNode = node(titlePill, "TitleTxt", Math.max(410, Math.min(610, rootW - 30)), 30);
    var titleTx = label(titleTxtNode, "", 20, alignCenter(), Math.max(410, Math.min(610, rootW - 30)), 30, srcTmp);
    try { if (titleTx) titleTx.color = new UE.Color(1.0, 0.90, 0.58, 1); } catch (eTC) { }

    var ity = tyOf(UGUI, "Image", "image");
    var mty = tyOf(UGUI, "Mask", "mask");
    var wty = tyOf(UGUI, "RawImage", "rawimage");
    var wsp = whiteSprite();

    var slots = [];
    for (var i = 0; i < nSlots; i++) {
      var holder = node(root, "Slot" + i, holderW, 100);
      holder.anchoredPosition = V2((i - (nSlots - 1) / 2) * stepX, -14);

      /* Outer rotated diamond border */
      var borderRt = node(holder, "DiamondBorder", bSz, bSz);
      borderRt.anchoredPosition = V2(0, 12);
      try { borderRt.localEulerAngles = V3(0, 0, 45); } catch (eR1) { }
      var borderIm = solid(borderRt, 0.32, 0.34, 0.44, 0.80);

      /* Inner rotated diamond mask */
      var maskRt = node(borderRt, "DiamondMask", mSz, mSz);
      var maskBg = null;
      if (ity && maskRt) {
        maskBg = maskRt.gameObject.AddComponent(ity);
        if (maskBg) {
          if (wsp) maskBg.sprite = wsp;
          maskBg.color = new UE.Color(0.06, 0.07, 0.11, 0.98);
          maskBg.raycastTarget = false;
        }
      }
      if (mty && maskRt && maskBg) {
        try {
          var mk = maskRt.gameObject.AddComponent(mty);
          if (mk) mk.showMaskGraphic = true;
        } catch (eMk) { }
      }

      /* Counter-rotated portrait container inside the diamond mask */
      var wrapRt = node(maskRt, "HeadWrap", wSz, wSz);
      try { wrapRt.localEulerAngles = V3(0, 0, -45); } catch (eR2) { }

      var headImg = null, portImg = null;
      if (ity && wrapRt) {
        var hNode = node(wrapRt, "Head", 82, 82);
        headImg = hNode.gameObject.AddComponent(ity);
        if (headImg) {
          try { headImg.preserveAspect = true; } catch (ePA) { }
          headImg.raycastTarget = false;
          hNode.gameObject.SetActive(false);
        }
      }
      if (wty && wrapRt) {
        var pNode = node(wrapRt, "Port", 82, 82);
        portImg = pNode.gameObject.AddComponent(wty);
        if (portImg) {
          portImg.color = new UE.Color(1, 1, 1, 1);
          portImg.raycastTarget = false;
          pNode.gameObject.SetActive(false);
        }
      }

      var subRt = node(holder, "Sub", 96, 22);
      subRt.anchoredPosition = V2(0, -44);
      var subTx = label(subRt, String(i + 1), 14, alignCenter(), 96, 22, srcTmp);

      slots.push({ border: borderIm, headImg: headImg, portImg: portImg, sub: subTx });
    }
    _pickBar = { root: root, title: titleTx, slots: slots, fallbackTr: fallbackTr };
    paintPickBar();
  }

  function syncPickBarParent() {
    try {
      if (!_pickBar || !rc(_pickBar.root)) return;
      var want = resolvePickBarParent(_pickBar.fallbackTr);
      if (rc(want) && _pickBar.root.parent !== want) {
        _pickBar.root.SetParent(want, false);
        _pickBar.root.anchoredPosition = V2(0, 444);
        _pickBar.root.SetAsLastSibling();
      }
    } catch (e) { }
  }

  /* ---- Path A: redux-menus (BB4UI / BB4SEL) ---- */
  function hookReduxMenus() {
    try {
      var S = G.BB4UI, X = G.BB4SEL;
      if (!S || !X || !X.go || !S.openSolo) return false;
      if (X.__lsReduxHook) return true;

      var origOpenSolo = S.openSolo;
      S.openSolo = function (o) {
        var r = origOpenSolo.apply(this, arguments);
        try {
          if (G.__lsSquadIntent === 1) {
            _picked = [];
            _pickedEvos = [];
            _pickedEvosRaw = [];
            _savedEvos = (S.pick && S.pick.evos) ? S.pick.evos.slice() : [];
            if (S.pick) { S.pick.evo = null; S.pick.evo2 = null; }
            var fb = (S.root && S.root.transform && S.root.transform.parent) ? S.root.transform.parent : (S.root && S.root.transform);
            buildPickBar(fb);
            setTimeout(syncPickBarParent, 0);
            log("redux pick begin mode=squad evos=" + (_savedEvos ? _savedEvos.length : 0));
          } else {
            _picked = [];
            _pickedEvos = [];
            _pickedEvosRaw = [];
            _savedEvos = null;
            dropPickBar();
          }
        } catch (e) { log("redux openSolo EXC " + es(e)); }
        return r;
      };

      var origSoloBack = S.soloBack;
      if (typeof origSoloBack === "function") {
        S.soloBack = function () {
          try {
            if (G.__lsSquadIntent === 1 && S.pick) {
              S.pick.step = "hero";
              S.pick.evo = null;
              S.pick.evo2 = null;
              if (_savedEvos) S.pick.evos = _savedEvos;
              if (S.pick.tabs && S.pick.tabs.length) {
                var tIdx = (S.pick.tab != null && S.pick.tabs[S.pick.tab]) ? S.pick.tab : 0;
                S.pick.tab = tIdx;
                if (S.pick.tabs[tIdx] && S.pick.tabs[tIdx].ids) {
                  S.pick.list = S.pick.tabs[tIdx].ids;
                  S.pick.i = 0;
                }
              }
              if (S.rulesOpen && S.rtab === "legacy") S.rulesOpen = false;
            }
          } catch (eSb) { }
          var r = origSoloBack.apply(this, arguments);
          try {
            if (G.__lsSquadIntent === 1) {
              syncPickBarParent();
              if (_pickBar && rc(_pickBar.root)) _pickBar.root.SetAsLastSibling();
              if (_pendingToast) {
                var msg = _pendingToast;
                _pendingToast = "";
                setTimeout(function () {
                  try { if (S.toast) { S.toast.text = msg; S.toastUntil = (UE.Time.unscaledTime || 0) + 3; } } catch (eT) { }
                }, 0);
              }
            }
          } catch (e) { }
          return r;
        };
      }

      var origSfx = X.sfx;
      if (typeof origSfx === "function") {
        X.sfx = function (id) {
          if (_suppressErrSfx && id === "sfx_ui_13") { _suppressErrSfx = false; return; }
          return origSfx.apply(this, arguments);
        };
      }

      /* Esc / Back on hero step undoes the previous picked slot instead of leaving to PrepRoom */
      var origBack = S.back;
      if (typeof origBack === "function") {
        S.back = function () {
          try {
            var panOn = !!(G.BB4PAN && typeof G.BB4PAN.on === "function" && G.BB4PAN.on());
            if (G.__lsSquadIntent === 1 && S.solo && S.pick && S.pick.step === "hero" && _picked.length > 0 && !panOn) {
              var removed = _picked.pop();
              _pickedEvos.pop();
              _pickedEvosRaw.pop();
              if (S.pick) { S.pick.evo = null; S.pick.evo2 = null; if (_savedEvos) S.pick.evos = _savedEvos; }
              paintPickBar();
              if (typeof origSfx === "function") origSfx("sfx_ui_51");
              if (S.toast) {
                S.toast.text = tr("undo", _picked.length + 1, heroNameOf(removed));
                S.toastUntil = (UE.Time.unscaledTime || 0) + 2.5;
              }
              log("redux pick undo remaining=" + _picked.length);
              return;
            }
          } catch (eBk) { log("redux back EXC " + es(eBk)); }
          return origBack.apply(this, arguments);
        };
      }

      var origLeave = X.leave;
      if (typeof origLeave === "function") {
        X.leave = function () {
          dropPickBar();
          _picked = [];
          _pickedEvos = [];
          _pickedEvosRaw = [];
          _savedEvos = null;
          G.__lsSquadIntent = 0;
          return origLeave.apply(this, arguments);
        };
      }

      var origGo = X.go;
      X.go = function (id, evos) {
        if (G.__lsSquadIntent !== 1) return origGo.apply(this, arguments);
        try {
          var hid = num(id);
          if (_picked.indexOf(hid) >= 0) {
            _pendingToast = tr("dupLong");
            log("redux pick dup id=" + hid);
            return Promise.resolve(false);
          }

          var rawArr = [];
          var uidArr = [];
          if (Array.isArray(evos)) {
            for (var ei = 0; ei < evos.length; ei++) {
              var ev = evos[ei];
              if (!ev || (ev.uid == null && ev.id == null)) continue;
              rawArr.push(ev);
              if (ev.uid != null) uidArr.push(String(ev.uid));
            }
          }
          _picked.push(hid);
          _pickedEvos.push(uidArr);
          _pickedEvosRaw.push(rawArr);
          if (S.pick) { S.pick.evo = null; S.pick.evo2 = null; if (_savedEvos) S.pick.evos = _savedEvos; }
          log("pick slot=" + _picked.length + " id=" + hid + " factors=[" + uidArr.join(",") + "]");
          if (_picked.length < getSquadSize()) {
            paintPickBar();
            if (typeof origSfx === "function") origSfx("sfx_ui_53");
            _suppressErrSfx = true;
            _pendingToast = tr("pickedNext", _picked.length, heroNameOf(hid));
            return Promise.resolve(false);
          }

          var ids = _picked.slice();
          var factorsBySlot = _pickedEvos.slice();
          var hasAnyEvos = !!(S.pick && _savedEvos && _savedEvos.length);
          var evosSlot0 = (_pickedEvosRaw[0] && _pickedEvosRaw[0].length) ? _pickedEvosRaw[0] : (hasAnyEvos ? [] : null);
          var ok = 0, fok = 0;
          try { ok = num(G.__lsSquad_setRoster(ids, "ui")); } catch (eW) { log("pick write EXC " + es(eW)); }
          try { if (typeof G.__lsSquad_setFactors === "function") fok = num(G.__lsSquad_setFactors(factorsBySlot, "ui")); } catch (eWf) { log("pick factors write EXC " + es(eWf)); }
          log("pick done ids=" + ids.join(",") + " write=" + ok + " factors=" + fok);
          dropPickBar();
          if (S.pick && _savedEvos) S.pick.evos = _savedEvos;
          G.__lsSquadSelection = { confirmed: true, ids: ids, factors: factorsBySlot };
          return origGo.call(this, ids[0], evosSlot0);
        } catch (e) {
          log("redux go EXC " + es(e));
          return origGo.apply(this, arguments);
        }
      };

      X.__lsReduxHook = 1;
      log("redux hook installed");
      return true;
    } catch (e) {
      log("redux hook EXC " + es(e));
      return false;
    }
  }

  /* ---- Path B: Stock SceneUIHeroSelect (when redux-menus is off) ---- */
  function isReduxSelectActive() {
    try { return !!(G.BB4SEL && typeof G.BB4SEL.enabled === "function" && G.BB4SEL.enabled()); }
    catch (e) { return false; }
  }
  function hookHeroSelect() {
    try {
      var m = req("GamePlay/BattleBreedPrepare/SceneUIHeroSelect") || req("gameplay/battlebreedprepare/SceneUIHeroSelect");
      var HS = m && (m.default || m.SceneUIHeroSelect || m);
      if (!HS || !HS.prototype) return false;
      if (HS.prototype.__lsSquadPickHook) return true;

      var origInit = HS.prototype.Init;
      var origConfirm = HS.prototype.OnConfirmClick;
      var origBack = HS.prototype.OnBackClick;
      var origClose = HS.prototype.CloseHeroSelect;

      HS.prototype.Init = function () {
        var r = origInit ? origInit.apply(this, arguments) : undefined;
        try {
          if (isReduxSelectActive()) return r;
          if (G.__lsSquadIntent === 1) {
            _activeHS = this;
            _picked = [];
            buildPickBar(this.CsObj && this.CsObj.transform);
            log("pick begin mode=squad");
          } else {
            _activeHS = null;
            _picked = [];
            dropPickBar();
          }
        } catch (e) { log("hs init EXC " + es(e)); }
        return r;
      };

      HS.prototype.OnConfirmClick = function () {
        try {
          if (isReduxSelectActive() || G.__lsSquadIntent !== 1) return origConfirm ? origConfirm.apply(this, arguments) : undefined;
          if (this.nav && this.nav.movRemainTime > 0) return;
          if (this.retAnimLock) return;

          var refCls = m.HeroSelectRefHero;
          var idx = refCls ? refCls.selectHeroIndex : 0;
          var hero = (this.listHero && this.listHero[idx]) ? this.listHero[idx] : null;
          var id = heroIdOf(hero);
          if (!id) return origConfirm ? origConfirm.apply(this, arguments) : undefined;

          try {
            var bpu = req("GamePlay/BattleBreedPrepare/BattlePrepareUtil");
            var BPU = bpu && (bpu.default || bpu);
            if (BPU && BPU.GetBaseActorUnlockState) {
              var st = BPU.GetBaseActorUnlockState(id);
              if (st && st.locked) return origConfirm ? origConfirm.apply(this, arguments) : undefined;
            }
          } catch (eLock) { }

          if (_picked.indexOf(id) >= 0) {
            var WU = WindowUtil();
            if (WU && WU.QueueMessages) WU.QueueMessages(tr("dupShort"));
            var AU0 = AudioUtil();
            if (AU0 && AU0.PlaySoundUI) AU0.PlaySoundUI("sfx_ui_13");
            return;
          }

          _picked.push(id);
          log("pick slot=" + _picked.length + " id=" + id);
          if (_picked.length < getSquadSize()) {
            paintPickBar();
            var AU = AudioUtil();
            if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_53");
            return;
          }

          var ids = _picked.slice();
          var ok = 0;
          var emptyFac = ids.map(function () { return []; });
          try { ok = num(G.__lsSquad_setRoster(ids, "ui")); } catch (eW) { log("pick write EXC " + es(eW)); }
          try { if (typeof G.__lsSquad_setFactors === "function") G.__lsSquad_setFactors(emptyFac, "ui"); } catch (eWf) { }
          log("pick done ids=" + ids.join(",") + " write=" + ok);

          if (refCls && this.listHero) {
            for (var k = 0; k < this.listHero.length; k++) {
              if (heroIdOf(this.listHero[k]) === ids[0]) { refCls.selectHeroIndex = k; break; }
            }
          }
          dropPickBar();
          G.__lsSquadStockQueue = { ids: ids, slot: 0, factors: ids.map(function () { return []; }) };
          G.__lsSquadSelection = { confirmed: true, ids: ids };
          return origConfirm ? origConfirm.apply(this, arguments) : undefined;
        } catch (e) {
          log("hs confirm EXC " + es(e));
          return origConfirm ? origConfirm.apply(this, arguments) : undefined;
        }
      };

      function handleBack(self, origFn, args) {
        try {
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1 && _picked.length > 0) {
            _picked.pop();
            paintPickBar();
            var AU = AudioUtil();
            if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_51");
            log("pick undo remaining=" + _picked.length);
            return;
          }
          dropPickBar();
          G.__lsSquadStockQueue = null;
          if (G.__lsSquadIntent === 1 && _picked.length === 0) G.__lsSquadIntent = 0;
        } catch (e) { log("hs back EXC " + es(e)); }
        return origFn ? origFn.apply(self, args) : undefined;
      }

      if (origBack) HS.prototype.OnBackClick = function () { return handleBack(this, origBack, arguments); };
      if (origClose) HS.prototype.CloseHeroSelect = function () { return handleBack(this, origClose, arguments); };

      HS.prototype.__lsSquadPickHook = 1;
      log("hs hook installed");
      return true;
    } catch (e) {
      log("hs hook EXC " + es(e));
      return false;
    }
  }

  function hookFesSelect() {
    try {
      var m = req("GamePlay/BattleBreedPrepare/SceneUIFesSelect") || req("gameplay/battlebreedprepare/SceneUIFesSelect");
      var FS = m && (m.default || m.SceneUIFesSelect || m);
      if (!FS || !FS.prototype) return false;
      if (FS.prototype.__lsSquadFesHook) return true;

      var origInit = FS.prototype.Init;
      var origFight = FS.prototype.OnFightClick;
      var origFightRel = FS.prototype.OnFightRelease;
      var origBack = FS.prototype.BackToUpper;
      var origSetTip = FS.prototype.SetFesSelectTip;
      var origFactorConfirm = FS.prototype.OnFactorConfirmClick;
      var origFactorConfirm2 = FS.prototype.OnFactorConfirmClick2;

      function settleCardIntro(rcItem, isReset) {
        if (!rcItem) return;
        if (isReset) {
          rcItem.skipAnim = false;
          rcItem.pressed = false;
          rcItem.pressTime = -1;
          try { if (rcItem.R && rcItem.R.EffectHold && typeof rcItem.R.EffectHold.StopEffect === "function") rcItem.R.EffectHold.StopEffect(); } catch (eEh) { }
          try { if (rcItem.R && rcItem.R.AnimConfirm && rcItem.R.AnimConfirm.gameObject) rcItem.R.AnimConfirm.gameObject.SetActive(false); } catch (eAc) { }
          try { if (rcItem.R && rcItem.R.ImgSelect && rcItem.R.ImgSelect.gameObject) rcItem.R.ImgSelect.gameObject.SetActive(false); } catch (eIs) { }
        }
        try {
          if (rcItem.animation) {
            var clips = isReset
              ? ["Prep_WFS_UnConfirm", rcItem.factor ? "Prep_WFS_Intro_NotEmpty" : "Prep_WFS_Intro_Empty"]
              : [rcItem.factor ? "Prep_WFS_Intro_NotEmpty" : "Prep_WFS_Intro_Empty"];
            for (var ci = 0; ci < clips.length; ci++) {
              var st = (typeof rcItem.animation.get_Item === "function") ? rcItem.animation.get_Item(clips[ci]) : null;
              if (st) { st.enabled = true; st.weight = 1; st.normalizedTime = 1; rcItem.animation.Sample(); st.enabled = false; }
            }
            if (typeof rcItem.animation.Stop === "function") rcItem.animation.Stop();
          }
        } catch (eAn) { }
        try {
          if (rcItem.R) {
            if (rcItem.R.ImgQuality && typeof rcItem.R.ImgQuality.SetAlpha === "function") rcItem.R.ImgQuality.SetAlpha(1);
            if (rcItem.R.MaskContent) {
              if (typeof rcItem.R.MaskContent.SetWidth === "function") rcItem.R.MaskContent.SetWidth(140.6);
              if (typeof rcItem.R.MaskContent.SetHeight === "function") rcItem.R.MaskContent.SetHeight(140.6);
            }
            if (rcItem.R.Empty) {
              if (typeof rcItem.R.Empty.SetWidth === "function") rcItem.R.Empty.SetWidth(140.6);
              if (typeof rcItem.R.Empty.SetHeight === "function") rcItem.R.Empty.SetHeight(140.6);
            }
          }
        } catch (eSz) { }
      }

      if (origFightRel) {
        FS.prototype.OnFightRelease = function () {
          try {
            if (!this.__lsSyntheticRel && (this.__lsAdvBlockConfirm2Until || 0) > Date.now()) {
              this.__lsAdvBlockConfirm2Until = Math.min(this.__lsAdvBlockConfirm2Until, Date.now() + 60);
            }
          } catch (eFr) { }
          return origFightRel.apply(this, arguments);
        };
      }
      if (origFactorConfirm2) {
        FS.prototype.OnFactorConfirmClick2 = function () {
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1) {
            if (this.inEnterAnim) return;
            if (Date.now() < (this.__lsAdvBlockConfirm2Until || 0)) {
              log("fes skip stale confirm2 after advance");
              return;
            }
          }
          return origFactorConfirm2.apply(this, arguments);
        };
      }
      if (origFactorConfirm) {
        FS.prototype.OnFactorConfirmClick = async function (card, canCancel) {
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1) {
            if (this.inEnterAnim) return;
            if (canCancel === false && Date.now() < (this.__lsAdvBlockConfirm2Until || 0)) {
              log("fes skip stale confirm after advance");
              return;
            }
            try {
              if (card && card.animation && typeof card.animation.IsPlaying === "function") {
                if (card.animation.IsPlaying("Prep_WFS_Intro_NotEmpty") || card.animation.IsPlaying("Prep_WFS_Intro_Empty")) {
                  settleCardIntro(card, false);
                }
              }
            } catch (eIso) { }
          }
          return origFactorConfirm.apply(this, arguments);
        };
      }

      if (origSetTip) {
        FS.prototype.SetFesSelectTip = function () {
          var q = G.__lsSquadStockQueue;
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1 && q && q.ids && q.ids.length >= 2 && q.ids.length <= 10) {
            var curId = q.ids[q.slot] || 0;
            var msg = tr("fesTitleBanner", (q.slot | 0) + 1, heroNameOf(curId));
            try {
              if (this.R && this.R.title && typeof this.R.title.TextAuto === "function") {
                this.R.title.TextAuto(msg);
                return;
              }
            } catch (eTip) { }
          }
          return origSetTip.apply(this, arguments);
        };
      }

      if (origInit) {
        FS.prototype.Init = function () {
          var q = G.__lsSquadStockQueue;
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1 && q && q.ids && q.ids.length >= 2 && q.ids.length <= 10) {
            q.slot = 0;
            q.factors = q.ids.map(function () { return []; });
          }
          return origInit.apply(this, arguments);
        };
      }
      if (origFight) {
        FS.prototype.OnFightClick = async function () {
          var q = G.__lsSquadStockQueue;
          if (!isReduxSelectActive() && G.__lsSquadIntent === 1 && q && q.ids && q.ids.length >= 2 && q.ids.length <= 10) {
            try {
              var DBM = req("DataBinding");
              var DB = DBM && DBM.DB;
              var td = DB && DB.TeamData && DB.TeamData.Value;
              var uids = [];
              if (td && td.factors) {
                td.factors.forEach(function (v) {
                  if (v && v.server && v.server.uid != null) uids.push(String(v.server.uid));
                });
              }
              q.factors[q.slot] = uids;
              if (q.slot < q.ids.length - 1) {
                q.slot++;
                var nextId = q.ids[q.slot];
                try { if (td && td.factors) td.factors.clear(); } catch (eC) { }
                try { if (td) td.realSelectFactorList = []; } catch (eR) { }
                var nextIdNum = num(nextId);
                try {
                  var nextSeed = (DB && DB.BaseActor && typeof DB.BaseActor.GetData === "function")
                    ? DB.BaseActor.GetData(nextIdNum) : null;
                  if (!nextSeed && td && Array.isArray(td.seedList)) {
                    for (var si = 0; si < td.seedList.length; si++) {
                      var sc = td.seedList[si];
                      if (sc && ((sc.server && num(sc.server.id) === nextIdNum) || num(sc.id) === nextIdNum)) {
                        nextSeed = sc;
                        break;
                      }
                    }
                  }
                  if (!nextSeed) {
                    try {
                      var auM = req("Core/ActorUtil");
                      var AU2 = auM && (auM.default || auM);
                      if (AU2 && typeof AU2.GetListSeedHero === "function") {
                        var listH = AU2.GetListSeedHero() || [];
                        for (var hi = 0; hi < listH.length; hi++) {
                          if (listH[hi] && listH[hi].server && num(listH[hi].server.id) === nextIdNum) {
                            nextSeed = listH[hi];
                            break;
                          }
                        }
                      }
                    } catch (eAuS) { }
                  }
                  if (!nextSeed) nextSeed = { server: { id: nextIdNum } };
                  if (td) td.seed = nextSeed;
                } catch (eSeed) { log("fes nextSeed EXC " + es(eSeed)); }
                try {
                  this.__lsSyntheticRel = 1;
                  if (typeof this.OnFightRelease === "function") this.OnFightRelease();
                } catch (eRel) { }
                this.__lsSyntheticRel = 0;
                try {
                  var UIU = UIUtil();
                  if (UIU && typeof UIU.RewindAllTween === "function" && this.CsObj && this.CsObj.transform) {
                    var tws = ["L_Fes_Confirm", "R_Fes_Confirm", "L_Fes_Unconfirm", "R_Fes_Unconfirm", "L_Hold", "R_Hold", "L_Fes_InvalidConfirm", "R_Fes_InvalidConfirm", "L_Fes_Out", "R_Fes_Out"];
                    for (var ti = 0; ti < tws.length; ti++) {
                      try { UIU.RewindAllTween(this.CsObj.transform, tws[ti]); } catch (eTw) { }
                    }
                  }
                } catch (eRw) { }
                try {
                  if (Array.isArray(this.listFactorRef)) {
                    for (var rci = 0; rci < this.listFactorRef.length; rci++) {
                      settleCardIntro(this.listFactorRef[rci], true);
                    }
                  }
                } catch (eRcAll) { }
                var RF = m && m.RefFactor;
                try {
                  if (RF) { RF.seedHeroId = nextIdNum; RF.secondSeedHeroId = 0; RF.selectTransIndex = 0; }
                } catch (eRfId) { }
                this.inEnterAnim = false;
                this.__lsAdvBlockConfirm2Until = Date.now() + 450;
                this.attrAttackPre = 0; this.attrAttackCur = 0; this.attrHpPre = 0; this.attrHpCur = 0;
                try { if (typeof this.InitData === "function") this.InitData(); } catch (eId) { log("fes InitData EXC " + es(eId)); }
                try {
                  if (RF) { RF.seedHeroId = nextIdNum; RF.secondSeedHeroId = 0; }
                } catch (eRfId2) { }
                try { if (typeof this.InitUI === "function") this.InitUI(); else if (typeof this.Refresh === "function") this.Refresh(null); } catch (eUi) { log("fes InitUI EXC " + es(eUi)); }
                try {
                  if (Array.isArray(this.listFactorRef)) {
                    for (var sri = 0; sri < this.listFactorRef.length; sri++) {
                      settleCardIntro(this.listFactorRef[sri], false);
                      if (this.listFactorRef[sri] && this.listFactorRef[sri].R && this.listFactorRef[sri].R.ImgSelect && this.listFactorRef[sri].R.ImgSelect.gameObject) {
                        this.listFactorRef[sri].R.ImgSelect.gameObject.SetActive(!!this.listFactorRef[sri].select);
                      }
                    }
                    var selCard = this.listFactorRef[RF ? RF.selectTransIndex : 0];
                    if (selCard && typeof this.OnFactorSelectClick === "function") this.OnFactorSelectClick(selCard, true);
                  }
                } catch (eStAll) { }
                this.inEnterAnim = false;
                this.__lsAdvBlockConfirm2Until = Date.now() + 450;
                try { if (typeof this.SetLeftStatus === "function") this.SetLeftStatus(true); } catch (eSl) { }
                try { if (typeof this.SetRightStatus === "function") this.SetRightStatus(true); } catch (eSr) { }
                try { if (typeof this.ChangeHoldTime === "function") this.ChangeHoldTime(); } catch (eHt) { }
                try { if (typeof this.UpdateButtonShow === "function") this.UpdateButtonShow(); } catch (eUb) { }
                try { if (typeof this.SetFesSelectTip === "function") this.SetFesSelectTip(); } catch (eFt) { }
                try { if (typeof G.__lsQuickHold_onFesAdvance === "function") G.__lsQuickHold_onFesAdvance(this); } catch (eQhA) { }
                try { if (DB && DB.TeamData && typeof DB.TeamData.Notify === "function") DB.TeamData.Notify(); } catch (eTn) { }
                log("fes advance slot=" + q.slot + " next=" + nextIdNum +
                    " tdSeed=" + (td && td.seed && td.seed.server ? td.seed.server.id : "?") +
                    " rfSeed=" + (RF ? RF.seedHeroId : "?") +
                    " fac=" + (td && td.factors ? td.factors.size : "?"));
                var WU = WindowUtil();
                if (WU && WU.QueueMessages) {
                  WU.QueueMessages(tr("evoNext", q.slot, heroNameOf(nextId)));
                }
                var AU = AudioUtil();
                if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_53");
                return;
              }
              /* Final slot confirmed: persist all member factor sets, then restore Slot 1's seed + factors into DB.TeamData before BreedDungeonEnter */
              try { if (typeof G.__lsSquad_setFactors === "function") G.__lsSquad_setFactors(q.factors, "ui"); } catch (eSf) { }
              G.__lsSquadSelection = { confirmed: true, ids: q.ids.slice(), factors: q.factors.slice() };
              try {
                if (td && DB && DB.BaseActor && typeof DB.BaseActor.GetData === "function") {
                  var firstSeed = DB.BaseActor.GetData(q.ids[0]);
                  if (firstSeed) td.seed = firstSeed;
                  var RF0 = m && m.RefFactor;
                  if (RF0) { RF0.seedHeroId = num(q.ids[0]); RF0.secondSeedHeroId = 0; }
                }
              } catch (eRSeed) { }
              try {
                if (td && td.factors && DB && DB.FesActor) {
                  td.factors.clear();
                  td.realSelectFactorList = [];
                  var firstUids = q.factors[0] || [];
                  var fi = 0;
                  firstUids.forEach(function (uidStr) {
                    var foundFa = null;
                    DB.FesActor.Values().forEach(function (x) {
                      if (!foundFa && x && x.server && String(x.server.uid) === String(uidStr)) foundFa = x;
                    });
                    if (foundFa) {
                      td.factors.set(fi, foundFa);
                      td.realSelectFactorList.push(foundFa.server.uid);
                      fi++;
                    }
                  });
                }
              } catch (eRest) { }
              G.__lsSquadStockQueue = null;
            } catch (eF) { log("fes fight hook EXC " + es(eF)); }
          }
          return origFight.apply(this, arguments);
        };
      }
      if (origBack) {
        FS.prototype.BackToUpper = function () {
          try {
            var qB = G.__lsSquadStockQueue;
            var DBM2 = req("DataBinding");
            var DB2 = DBM2 && DBM2.DB;
            var td2 = DB2 && DB2.TeamData && DB2.TeamData.Value;
            if (td2) {
              try { if (td2.factors && typeof td2.factors.clear === "function") td2.factors.clear(); } catch (eFc) { }
              td2.realSelectFactorList = [];
            }
            if (qB && qB.ids && qB.ids.length) {
              var s0 = (DB2 && DB2.BaseActor && typeof DB2.BaseActor.GetData === "function")
                ? DB2.BaseActor.GetData(qB.ids[0]) : null;
              if (td2 && s0) td2.seed = s0;
              var RFB = m && m.RefFactor;
              if (RFB) { RFB.seedHeroId = num(qB.ids[0]); RFB.secondSeedHeroId = 0; }
            }
            _picked = [];
            G.__lsSquadStockQueue = null;
            if (!_pickBar && _activeHS && !isReduxSelectActive() && G.__lsSquadIntent === 1) {
              buildPickBar(_activeHS.CsObj && _activeHS.CsObj.transform);
            } else {
              paintPickBar();
            }
            log("fes back to hero select pickBar=" + (_pickBar ? 1 : 0));
          } catch (eBk) { }
          G.__lsSquadStockQueue = null;
          return origBack.apply(this, arguments);
        };
      }

      FS.prototype.__lsSquadFesHook = 1;
      log("fes select hook installed");
      return true;
    } catch (e) { return false; }
  }

  /* ==================== 3. BreedPrepareUI & Lobby Hooks ================= */
  var MEP_HOOKED = false;
  var HS_HOOKED = false;
  var FS_HOOKED = false;
  var REDUX_HOOKED = false;
  var QUIT_HOOKED = false;
  var _lastPrepFc = -1;

  function hookBreedQuit() {
    try {
      var m = req("GamePlay/BattleBreedRun/BattleBreedRun");
      var B = m && (m.default || m.BattleBreedRun || m);
      if (!B || typeof B.Quit !== "function") return false;
      if (B.__lsQuitHook) return true;
      var origQuit = B.Quit;
      B.Quit = function (quitMode) {
        try {
          if (quitMode === 0 || quitMode === 1 || quitMode === 2 || quitMode === 3) {
            if (typeof G.__lsSquad_clearActiveRun === "function") G.__lsSquad_clearActiveRun("breed-quit:" + quitMode);
          }
        } catch (e) { }
        return origQuit.apply(this, arguments);
      };
      B.__lsQuitHook = 1;
      log("breed quit hook installed");
      return true;
    } catch (e) { return false; }
  }

  function tickPrep() {
    try {
      var fc = (UE.Time && UE.Time.frameCount) ? num(UE.Time.frameCount) : 0;
      if (fc > 0) {
        if (_lastPrepFc === fc) return;
        _lastPrepFc = fc;
      }
    } catch (eFc) { }
    if (!MEP_HOOKED) MEP_HOOKED = hookEnterPrepare();
    if (!HS_HOOKED) HS_HOOKED = hookHeroSelect();
    if (!FS_HOOKED) FS_HOOKED = hookFesSelect();
    if (!REDUX_HOOKED) REDUX_HOOKED = hookReduxMenus();
    if (!QUIT_HOOKED) QUIT_HOOKED = hookBreedQuit();

    if (_pickBar && G.__lsSquadIntent === 1 && !_pickBar.synced) {
      syncPickBarParent();
      if (resolvePickBarParent(_pickBar.fallbackTr) === _pickBar.root.parent) _pickBar.synced = true;
    }

    var shown = ensurePrepPrompt();
    if (shown) {
      if (keyDownEdge("T")) { startSquadFromPrep("key"); return; }
      if (_prepPrompt && mouseClicked() && hitRt(_prepPrompt.root, mousePos())) {
        startSquadFromPrep("click");
      }
    }
  }

  function hookPrepareUI() {
    try {
      var P = C.prototype;
      if (!P.__lsPrepHook) {
        var origOpen = P.OpenSingleBreedHeroSelect;
        P.__lsOrigOpen = origOpen;
        P.OpenSingleBreedHeroSelect = function () {
          try {
            if (G.__lsSquadEntering) {
              G.__lsSquadEntering = 0;
              G.__lsSquadIntent = 1;
            } else {
              G.__lsSquadIntent = 0;
              G.__lsSquadOwns = false;
              if (G.__LS_SQUAD) { G.__LS_SQUAD.intentRunDungeon = null; G.__LS_SQUAD.intentBattle = null; }
              if (typeof G.__lsSquad_clearActiveRun === "function") G.__lsSquad_clearActiveRun("solo-enter");
            }
            if (_prepPrompt && rc(_prepPrompt.root)) _prepPrompt.root.gameObject.SetActive(false);
            log("open single squad=" + (G.__lsSquadIntent ? 1 : 0));
          } catch (e) { }
          return origOpen ? origOpen.apply(this, arguments) : undefined;
        };

        var origBack = P.OnHeroSelectBack;
        if (typeof origBack === "function") {
          P.OnHeroSelectBack = function () {
            dropPickBar();
            G.__lsSquadIntent = 0;
            G.__lsSquadEntering = 0;
            return origBack.apply(this, arguments);
          };
        }

        var origUpdate = P.UpdateWindow;
        P.UpdateWindow = function () {
          try { tickPrep(); } catch (eU) { }
          return origUpdate ? origUpdate.apply(this, arguments) : undefined;
        };

        var origDestroy = P.__OnDestroy;
        P.__OnDestroy = function () {
          dropPickBar();
          _activeHS = null;
          return origDestroy ? origDestroy.apply(this, arguments) : undefined;
        };

        P.__lsPrepHook = 1;
        log("prep hook installed");
      }
    } catch (e) { log("prep hook EXC " + es(e)); }
  }

  function hookLobby() {
    try {
      var m = req("Window/Lobby") || req("window/Lobby");
      var L = m && (m.default || m.Lobby || m);
      if (!L || !L.prototype) return false;
      if (L.prototype.__lsLobbyHook) return true;
      var o = L.prototype.UpdateWindow;
      L.prototype.UpdateWindow = function () {
        try { tickPrep(); } catch (e2) { }
        return o ? o.apply(this, arguments) : undefined;
      };
      L.prototype.__lsLobbyHook = 1;
      log("lobby hook installed");
      return true;
    } catch (e) { return false; }
  }

  try { hookPrepareUI(); } catch (eP) { }
  try { MEP_HOOKED = hookEnterPrepare(); } catch (eM) { }
  try { HS_HOOKED = hookHeroSelect(); } catch (eH) { }
  try { FS_HOOKED = hookFesSelect(); } catch (eF) { }
  try { REDUX_HOOKED = hookReduxMenus(); } catch (eR) { }
  try { hookLobby(); } catch (eL) { }

  try {
    G.__lsFlow = {
      ensurePrepPrompt: ensurePrepPrompt,
      startSquadFromPrep: startSquadFromPrep,
      hookReduxMenus: hookReduxMenus,
      get picked() { return _picked.slice(); },
      get ready() { return true; }
    };
  } catch (eFL) { }

  return "LSSQUADFLOW ready";
})();
