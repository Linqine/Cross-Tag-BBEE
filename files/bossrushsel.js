/* =====================================================================
 * cross-tag: 4-slot unrestricted Evotype picker in BossRushSelectActor
 * Appended to:
 *   - data/js/gameplay/bossrush/BossRushSelectActor
 *   - data/js/gameplay/bossrush/BossRushSelectActor_Mobile
 * Only activates when globalThis.__lsBossRushPickActive === true.
 * - Clears single-player battleBossRushFinishCount locks (all Evotypes usable).
 * - Disallows duplicate character/Evotype picks in the 4-member squad.
 * - Hides first-pass reward / recover cost / clear time UI (zero-reward mode).
 * - Launches single-player ScenePvpBoss with G.__lsBossRushSquad.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var M = exports;
  var C = M && M.default;
  var LOGP = "@ROOT@/local_only/squad.log";

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " bossrush sel: " + m + "\n"); } catch (e) { }
  }
  function es(e) { try { return (e && (e.message || e.Message)) || String(e); } catch (x) { return "?"; } }
  if (!C || !C.prototype || Object.prototype.hasOwnProperty.call(C.prototype, "__lsBrSelHook")) return;

  var cs = CS, UE = cs.UnityEngine, UGUI = UE.UI;
  var pu = null;
  try { pu = (typeof puerts !== "undefined" && puerts && puerts.$typeof) ? puerts : require("puerts"); } catch (e) { pu = null; }
  var T = (pu && typeof pu.$typeof === "function") ? function (t) { return pu.$typeof(t); } : null;
  var TMPNS = null;
  try { TMPNS = cs.TMPro || null; } catch (e1) { TMPNS = null; }

  function num(v) { var n = Number(v); return isFinite(n) ? (n | 0) : 0; }
  function V2(x, y) { return new UE.Vector2(x, y); }
  function V3(x, y, z) { return new UE.Vector3(x, y, z); }
  function rc(t) { try { if (!t || (t.Equals && t.Equals(null))) return false; return true; } catch (e) { return false; } }
  function req(id) { try { return require(id); } catch (e) { return null; } }

  function UtilU() { var m = req("Core/Util"); return (m && (m.U || m.default)) || null; }
  function WindowUtil() { var m = req("Core/WindowUtil"); return (m && (m.default || m)) || null; }
  function AudioUtil() { var m = req("Core/AudioUtil"); return (m && (m.default || m)) || null; }
  function ActorUtil() { var m = req("Core/ActorUtil"); return (m && (m.default || m)) || null; }
  function DBRef() { var m = req("DataBinding"); return m && m.DB; }

  function tyOf(ns, name) {
    try { return (T && ns && ns[name]) ? (T(ns[name]) || null) : null; }
    catch (e) { return null; }
  }
  function tmpTy() {
    var c = null;
    try { c = (TMPNS && TMPNS.TextMeshProUGUI) || (cs.TMPro && cs.TMPro.TextMeshProUGUI); } catch (e) { }
    return (T && c) ? T(c) : null;
  }
  function alignCenter() {
    try { if (TMPNS && TMPNS.TextAlignmentOptions && TMPNS.TextAlignmentOptions.Center !== undefined) return TMPNS.TextAlignmentOptions.Center; } catch (e) { }
    return 514;
  }

  function heroNameOf(id) {
    try {
      var U = UtilU();
      if (U && U.GetLocale) {
        var nm = U.GetLocale("BaseActor_chs_" + id);
        if (nm && String(nm).indexOf("BaseActor_chs_") < 0) return String(nm);
      }
      var X = req("Gen/Xlsx");
      var conf = X && X.Xlsx && X.Xlsx.BaseActorConf ? X.Xlsx.BaseActorConf.Get(id) : null;
      if (conf && conf.name && U && U.GetLocale) {
        var ln = U.GetLocale(conf.name);
        if (ln && String(ln) !== String(conf.name)) return String(ln);
      }
      if (conf && conf.name) return String(conf.name);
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
  function tr(k, a, b) {
    var lg = detectLang();
    var sn = getSquadSize();
    if (k === "title") {
      if (lg === "chs") return "\u8054\u5408\u610f\u8bc6\u8bd5\u70bc (" + a + "/" + sn + ") \u00b7 \u8bf7\u9009\u4e2d\u7b2c " + b + " \u4f4d\u6570\u636e\u4f53\u540e\u786e\u8ba4\uff08\u65e0\u51fa\u6218\u9650\u5236\u00b7\u65e0\u5c40\u5916\u5956\u52b1\uff09";
      if (lg === "cht") return "\u806f\u5408\u610f\u8b58\u8a66\u7149 (" + a + "/" + sn + ") \u00b7 \u8acb\u9078\u4e2d\u7b2c " + b + " \u4f4d\u6578\u64da\u9ad4\u5f8c\u78ba\u8a8d\uff08\u7121\u51fa\u6230\u9650\u5236\u00b7\u7121\u5c40\u5916\u734e\u52f5\uff09";
      if (lg === "jpn") return "\u30c1\u30fc\u30e0\u610f\u8b58\u8a66\u7df4 (" + a + "/" + sn + ") \u00b7 " + b + "\u4eba\u76ee\u3092\u9078\u629e\u3057\u3066\u78ba\u5b9a\uff08\u51fa\u6226\u5236\u9650\u306a\u3057\u30fb\u5c40\u5916\u5831\u916c\u306a\u3057\uff09";
      if (lg === "kor") return "\uc2a4\ucf70\ub4dc \ubcf4\uc2a4 \ub7ec\uc2dc (" + a + "/" + sn + ") \u00b7 " + b + "\ubc88\uc9f8 \ud504\ub85c\ud1a0\ud0c0\uc785 \uc120\ud0dd \ud6c4 \ud655\uc815 (\ucd9c\uc804 \uc81c\ud55c \uc5c6\uc74c\u00b7\uba54\ud0c0 \ubcf4\uc0c1 \uc5c6\uc74c)";
      return "Squad BossRush (" + a + "/" + sn + ") - Select Evotype #" + b + " and confirm (No limits / No meta rewards)";
    }
    if (k === "slot1") {
      if (lg === "chs") return "1 \u9996\u53d1";
      if (lg === "cht") return "1 \u5148\u767c";
      if (lg === "jpn") return "1 \u5148\u767a";
      if (lg === "kor") return "1 \uc120\ubc1c";
      return "1 Starter";
    }
    if (k === "dupLock") {
      if (lg === "chs") return "\u8be5\u89d2\u8272\u5df2\u5728\u8054\u5408\u610f\u8bc6\u8bd5\u70bc\u5c0f\u961f\u4e2d\uff0c\u4e0d\u53ef\u91cd\u590d\u9009\u62e9";
      if (lg === "cht") return "\u8a72\u89d2\u8272\u5df2\u5728\u806f\u5408\u610f\u8b58\u8a66\u7149\u5c0f\u968a\u4e2d\uff0c\u4e0d\u53ef\u91cd\u8907\u9078\u64c7";
      if (lg === "jpn") return "\u3053\u306e\u30ad\u30e3\u30e9\u306f\u65e2\u306b\u30c1\u30fc\u30e0\u610f\u8b58\u8a66\u7df4\u30e1\u30f3\u30d0\u30fc\u306b\u3044\u308b\u305f\u3081\u91cd\u8907\u9078\u629e\u3067\u304d\u307e\u305b\u3093";
      if (lg === "kor") return "\uc774\ubbf8 \uc2a4\ucf70\ub4dc \ubcf4\uc2a4 \ub7ec\uc2dc\uc5d0 \ud3ec\ud568\ub418\uc5b4 \uc911\ubcf5 \uc120\ud0dd\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4";
      return "Already in Squad BossRush; cannot duplicate";
    }
    if (k === "dupPick") {
      if (lg === "chs") return "\u8be5\u89d2\u8272\u5df2\u5728\u8054\u5408\u610f\u8bc6\u8bd5\u70bc\u5c0f\u961f\u4e2d\uff0c\u8bf7\u9009\u62e9\u5176\u4ed6\u89d2\u8272";
      if (lg === "cht") return "\u8a72\u89d2\u8272\u5df2\u5728\u806f\u5408\u610f\u8b58\u8a66\u7149\u5c0f\u968a\u4e2d\uff0c\u8acb\u9078\u64c7\u5176\u4ed6\u89d2\u8272";
      if (lg === "jpn") return "\u3053\u306e\u30ad\u30e3\u30e9\u306f\u65e2\u306b\u30c1\u30fc\u30e0\u610f\u8b58\u8a66\u7df4\u30e1\u30f3\u30d0\u30fc\u306b\u3044\u307e\u3059\u3002\u5225\u306e\u30ad\u30e3\u30e9\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return "\uc774\ubbf8 \uc2a4\ucf70\ub4dc \ubcf4\uc2a4 \ub7ec\uc2dc\uc5d0 \ud3ec\ud568\ub41c \uce90\ub9ad\ud130\uc785\ub2c8\ub2e4. \ub2e4\ub978 \uce90\ub9ad\ud130\ub97c \uc120\ud0dd\ud558\uc138\uc694";
      return "Already in Squad BossRush; choose a different hero";
    }
    if (k === "undo") {
      if (lg === "chs") return "\u5df2\u53d6\u6d88\u7b2c " + a + "/" + sn + " \u4f4d\u6570\u636e\u4f53\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9";
      if (lg === "cht") return "\u5df2\u53d6\u6d88\u7b2c " + a + "/" + sn + " \u4f4d\u6578\u64da\u9ad4\uff0c\u8acb\u91cd\u65b0\u9078\u62e9";
      if (lg === "jpn") return a + "/" + sn + " \u4eba\u76ee\u306e\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u3092\u53d6\u308a\u6d88\u3057\u307e\u3057\u305f\u3002\u9078\u3073\u76f4\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return a + "/" + sn + "\ubc88\uc9f8 \ud504\ub85c\ud1a0\ud0c0\uc785\uc744 \ucde8\uc18c\ud588\uc2b5\ub2c8\ub2e4. \ub2e4\uc2dc \uc120\ud0dd\ud558\uc138\uc694";
      return "Cleared slot " + a + "/" + sn + "; please reselect";
    }
    if (k === "picked") {
      if (lg === "chs") return "\u5df2\u9009\u7b2c " + a + "/" + sn + " \u4f4d\uff1a" + b + "\uff0c\u8bf7\u7ee7\u7eed\u9009\u62e9\u7b2c " + (a + 1) + " \u4f4d";
      if (lg === "cht") return "\u5df2\u9078\u7b2c " + a + "/" + sn + " \u4f4d\uff1a" + b + "\uff0c\u8acb\u7e7c\u7e8c\u9078\u64c7\u7b2c " + (a + 1) + " \u4f4d";
      if (lg === "jpn") return a + "/" + sn + " \u4eba\u76ee\u3092\u9078\u629e\uff1a" + b + "\u3002" + (a + 1) + "\u4eba\u76ee\u3092\u9078\u629e\u3057\u3066\u304f\u3060\u3055\u3044";
      if (lg === "kor") return a + "/" + sn + "\ubc88\uc9f8 \uc120\ud0dd: " + b + " (" + (a + 1) + "\ubc88\uc9f8\ub97c \uc120\ud0dd\ud558\uc138\uc694)";
      return "Picked " + a + "/" + sn + ": " + b + ". Select hero #" + (a + 1);
    }
    return "";
  }

  // Unlock single-player finishCount locks, while syncing picked duplicate locks cleanly to DB
  function buildBossRushLockSets() {
    var uidSet = new Set();
    var idSet = new Set();
    try {
      var arr = (_shared && Array.isArray(_shared.picked)) ? _shared.picked : [];
      for (var i = 0; i < arr.length; i++) {
        var p = arr[i];
        if (!p) continue;
        if (p.id) idSet.add(num(p.id));
        if (p.rawUid !== undefined && p.rawUid !== null) uidSet.add(p.rawUid);
        if (p.uid) {
          uidSet.add(String(p.uid));
          var nUid = Number(p.uid);
          if (isFinite(nUid) && nUid > 0) uidSet.add(nUid);
        }
      }
    } catch (eB) { }
    return { uidSet: uidSet, idSet: idSet };
  }

  function syncPickedLocksToDB() {
    try {
      if (!G.__lsBossRushPickActive) return;
      var DB0 = DBRef();
      if (!DB0 || !DB0.FesSelection) return;
      var sets = buildBossRushLockSets();
      if (DB0.FesSelection.LockedActorUids) {
        DB0.FesSelection.LockedActorUids.Value = sets.uidSet;
        if (typeof DB0.FesSelection.LockedActorUids.Notify === "function") DB0.FesSelection.LockedActorUids.Notify();
      }
      if (DB0.FesSelection.LockedActorIds) {
        DB0.FesSelection.LockedActorIds.Value = sets.idSet;
        if (typeof DB0.FesSelection.LockedActorIds.Notify === "function") DB0.FesSelection.LockedActorIds.Notify();
      }
    } catch (eSync) { }
  }

  try {
    var WFAS = req("Widget/WidgetFesActorSelect");
    var WP = WFAS && (WFAS.default || WFAS);
    if (WP && WP.prototype && typeof WP.prototype.ShowAsync === "function" && !WP.prototype.__lsBrUnlockHook) {
      var origShowAsync = WP.prototype.ShowAsync;
      WP.prototype.ShowAsync = async function () {
        try {
          if (G.__lsBossRushPickActive) syncPickedLocksToDB();
        } catch (eU0) { }
        return await origShowAsync.apply(this, arguments);
      };
      WP.prototype.__lsBrUnlockHook = 1;
    }
  } catch (eW0) { }
  try {
    var WPFM = req("Widget/WidgetPagedFesActorMatrix_Mobile");
    var WM = WPFM && (WPFM.default || WPFM);
    if (WM && WM.prototype && typeof WM.prototype.InitDataFromLocal === "function" && !WM.prototype.__lsBrUnlockHookM) {
      var origInitLocal = WM.prototype.InitDataFromLocal;
      WM.prototype.InitDataFromLocal = function () {
        try {
          if (G.__lsBossRushPickActive) syncPickedLocksToDB();
        } catch (eU1) { }
        return origInitLocal.apply(this, arguments);
      };
      WM.prototype.__lsBrUnlockHookM = 1;
    }
  } catch (eW1) { }

  var _wTex = null, _wSp = null;
  function whiteTex() {
    if (_wTex && rc(_wTex)) return _wTex;
    try { if (UE.Texture2D && UE.Texture2D.whiteTexture) { _wTex = UE.Texture2D.whiteTexture; return _wTex; } } catch (e) { }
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
    var rty = tyOf(UE, "RectTransform");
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
  function solid(rt, r, g, b, a, raycast) {
    if (!rt) return null;
    var wty = tyOf(UGUI, "RawImage");
    if (!wty) return null;
    var im = rt.gameObject.GetComponent ? rt.gameObject.GetComponent(wty) : null;
    if (!im) im = rt.gameObject.AddComponent(wty);
    if (!im) return null;
    var tx = whiteTex();
    if (tx) im.texture = tx;
    im.color = new UE.Color(r, g, b, a);
    im.raycastTarget = !!raycast;
    return im;
  }
  function label(rt, text, size, w, h, srcTmp) {
    if (!rt) return null;
    var tty = tmpTy();
    if (!tty) return null;
    var tx = rt.gameObject.AddComponent(tty);
    if (!tx) return null;
    if (srcTmp) {
      try { if (srcTmp.font) tx.font = srcTmp.font; } catch (eF) { }
      try { if (srcTmp.fontSharedMaterial) tx.fontSharedMaterial = srcTmp.fontSharedMaterial; } catch (eM) { }
    }
    tx.text = String(text);
    tx.fontSize = size;
    tx.alignment = alignCenter();
    try { tx.enableWordWrapping = false; } catch (eW) { }
    if (w) tx.rectTransform.sizeDelta = V2(w, h || 20);
    tx.raycastTarget = false;
    return tx;
  }
  function clearNode(rt) { try { if (rc(rt)) UE.Object.Destroy(rt.gameObject); } catch (e) { } }

  function loadHeadSpriteDirect(id) {
    try {
      var nm = "HeroHead_" + id, atlas = "UI/Atlas/EvoCharacter/EvoCharacter";
      try {
        var A = require("Example").ModRegistry.spriteAlias, al = A && A[nm];
        if (al) {
          if (String(al).indexOf("tex:") === 0) {
            var U0 = UtilU();
            var am0 = U0 && U0.GetSingleton ? U0.GetSingleton(cs.NOAH.Asset.AssetManagerBase) : null;
            var tx0 = am0 ? am0.LoadAssetByType(tyOf(UE, "Texture2D"), String(al).slice(4)) : null;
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
      var sty = tyOf(UE, "Sprite");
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
    var sp = loadHeadSpriteDirect(id);
    if (sp && rc(sp) && sl.headImg) {
      try {
        sl.headImg.sprite = sp;
        sl.headImg.gameObject.SetActive(true);
        if (sl.portImg) sl.portImg.gameObject.SetActive(false);
        return;
      } catch (eH) { }
    }
    try { if (sl.headImg) sl.headImg.gameObject.SetActive(false); } catch (e3) { }
    try { if (sl.portImg) sl.portImg.gameObject.SetActive(false); } catch (e4) { }
  }

  var _shared = G.__lsBrSelShared || (G.__lsBrSelShared = { picked: [], pickBar: null, starting: false, curWin: null });

  function dropPickBar() {
    if (_shared.pickBar && _shared.pickBar.root) clearNode(_shared.pickBar.root);
    _shared.pickBar = null;
  }

  function findSrcTmp(win) {
    try {
      var tty = tmpTy();
      if (!tty || !win || !win.CsObj) return null;
      var arr = win.CsObj.GetComponentsInChildren(tty, true);
      if (arr && arr.Length > 0) {
        for (var i = 0; i < arr.Length; i++) {
          var t = arr.get_Item ? arr.get_Item(i) : arr[i];
          if (t && t.font) return t;
        }
      }
    } catch (e) { }
    return null;
  }

  function findPickedDup(sv) {
    if (!sv) return false;
    var hid = num(sv.id);
    var uid = String(sv.uid || "");
    for (var i = 0; i < _shared.picked.length; i++) {
      var p = _shared.picked[i];
      if (p && ((uid && p.uid === uid) || p.id === hid)) return true;
    }
    return false;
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
    if (!_shared.pickBar) return;
    var n = _shared.pickBar.slots ? _shared.pickBar.slots.length : getSquadSize();
    var step = Math.min(_shared.picked.length + 1, n);
    try {
      _shared.pickBar.title.text = tr("title", _shared.picked.length, step);
    } catch (eT) { }
    for (var i = 0; i < n; i++) {
      var sl = _shared.pickBar.slots[i];
      if (!sl) continue;
      var pk = _shared.picked[i] || null;
      var id = pk ? pk.id : 0;
      var isCur = (i === _shared.picked.length);
      setDiamondHero(sl, id);
      try {
        sl.border.color = id
          ? new UE.Color(0.45, 0.90, 1.0, 0.96)
          : (isCur ? new UE.Color(1.0, 0.80, 0.24, 0.98) : new UE.Color(0.32, 0.34, 0.44, 0.80));
      } catch (e1) { }
      try {
        var scoreStr = (pk && pk.fa && pk.fa.score > 0) ? (" " + pk.fa.score) : "";
        sl.sub.text = id ? (heroNameOf(id) + scoreStr) : (i === 0 ? tr("slot1") : String(i + 1));
        sl.sub.color = id
          ? new UE.Color(0.96, 0.97, 1.0, 1)
          : (isCur ? new UE.Color(1.0, 0.84, 0.38, 1) : new UE.Color(0.55, 0.57, 0.65, 1));
      } catch (e2) { }
    }
  }

  function hideMetaUI(win) {
    try { if (win.R && win.R.RewardBox) win.R.RewardBox.gameObject.SetActive(false); } catch (e1) { }
    try { if (win.R && win.R.ButtonRecoverFes) win.R.ButtonRecoverFes.gameObject.SetActive(false); } catch (e2) { }
    try { if (win.R && win.R.RecoverBossBox) win.R.RecoverBossBox.gameObject.SetActive(false); } catch (e3) { }
    try { if (win.R && win.R.FinishTime) win.R.FinishTime.gameObject.SetActive(false); } catch (e4) { }
  }

  function getSelectedFa(win) {
    if (!win) return null;
    if (win.fesActor && win.fesActor.server) return win.fesActor;
    if (win.selectFesWidget && win.selectFesWidget.selectFesActor && win.selectFesWidget.selectFesActor.server) {
      return win.selectFesWidget.selectFesActor;
    }
    return null;
  }

  function setBtnDimmed(btn, enabled) {
    try {
      if (!btn) return;
      btn.Interactable = enabled;
      if (typeof btn.interactable === "boolean") btn.interactable = enabled;
      var UIU = req("Core/UIUtil");
      var UDef = UIU && (UIU.default || UIU);
      if (UDef && typeof UDef.SetGrayLerp === "function") {
        var gfx = btn.targetGraphic || (btn.gameObject ? btn.gameObject.GetComponentInChildren(tyOf(UGUI, "Graphic"), true) : null);
        if (gfx) UDef.SetGrayLerp(gfx, enabled ? 0 : 1);
      }
      var cg = btn.gameObject ? (btn.gameObject.GetComponent(tyOf(UE, "CanvasGroup")) || btn.gameObject.AddComponent(tyOf(UE, "CanvasGroup"))) : null;
      if (cg) cg.alpha = enabled ? 1.0 : 0.45;
    } catch (eDim) { }
  }

  function refreshConfirmDupState(win) {
    try {
      if (!G.__lsBossRushPickActive || !win) return;
      var faWrap = getSelectedFa(win);
      var hasFa = !!(faWrap && faWrap.server);
      var isDup = hasFa && findPickedDup(faWrap.server);
      var dupTip = isDup ? tr("dupLock") : null;
      var canPick = hasFa && !isDup;
      if (win.R && win.R.ButtonConfirmSingle) setBtnDimmed(win.R.ButtonConfirmSingle, canPick);
      if (win.R && win.R.ButtonConfirmEffect) setBtnDimmed(win.R.ButtonConfirmEffect, canPick);
      hideMetaUI(win);
      var DB0 = DBRef();
      if (DB0 && DB0.FesSelection && DB0.FesSelection.SelectionStatus) {
        DB0.FesSelection.SelectionStatus.Value = { valid: canPick, tips: dupTip };
      }
    } catch (eRf) { }
  }

  function removeSlotAt(idx) {
    if (idx < 0 || idx >= _shared.picked.length || _shared.starting) return;
    var rem = _shared.picked.splice(idx, 1)[0];
    try {
      var AU = AudioUtil();
      if (AU && AU.PlaySoundUI) AU.PlaySoundUI("sfx_ui_57");
    } catch (eS) { }
    paintPickBar();
    syncPickedLocksToDB();
    refreshConfirmDupState(_shared.curWin);
    log("unpick slot=" + idx + " id=" + (rem ? rem.id : "?"));
  }

  function buildPickBar(win) {
    dropPickBar();
    var parentTr = win && win.CsObj ? win.CsObj.transform : null;
    if (!rc(parentTr)) return;
    var srcTmp = findSrcTmp(win);

    var nSlots = getSquadSize();
    var stepX = nSlots <= 4 ? 114 : Math.max(76, Math.floor(940 / nSlots));
    var rootW = Math.max(560, nSlots * stepX + 36);
    var holderW = Math.min(92, stepX - 6);
    var dScale = nSlots <= 4 ? 1.0 : (nSlots <= 6 ? 0.90 : (nSlots <= 8 ? 0.80 : 0.72));

    var root = node(parentTr, "LSBossRushPickBar", rootW, 96);
    if (!root) return;
    root.anchoredPosition = V2(0, 496);
    try { root.SetAsLastSibling(); } catch (eZ) { }

    var titlePill = node(root, "TitlePill", Math.max(548, Math.min(720, rootW - 12)), 24);
    titlePill.anchoredPosition = V2(0, 30);
    solid(titlePill, 0.03, 0.04, 0.08, 0.84, false);
    var titleTxtNode = node(titlePill, "TitleTxt", Math.max(538, Math.min(710, rootW - 22)), 22);
    var titleTx = label(titleTxtNode, "", 16, Math.max(538, Math.min(710, rootW - 22)), 22, srcTmp);
    try { if (titleTx) titleTx.color = new UE.Color(0.65, 0.94, 1.0, 1); } catch (eTC) { }

    var ity = tyOf(UGUI, "Image");
    var mty = tyOf(UGUI, "Mask");
    var wty = tyOf(UGUI, "RawImage");
    var bty = tyOf(UGUI, "Button");
    var wsp = whiteSprite();

    var slots = [];
    for (var i = 0; i < nSlots; i++) {
      var holder = node(root, "Slot" + i, holderW, 74);
      holder.anchoredPosition = V2((i - (nSlots - 1) / 2) * stepX, -14);
      solid(holder, 0.0, 0.0, 0.0, 0.01, true);
      if (bty) {
        try {
          var btn = holder.gameObject.AddComponent(bty);
          if (btn && btn.onClick) {
            (function (slotIdx) {
              btn.onClick.AddListener(function () { removeSlotAt(slotIdx); });
            })(i);
          }
        } catch (eBtn) { }
      }

      var borderRt = node(holder, "DiamondBorder", 42, 42);
      borderRt.anchoredPosition = V2(0, 8);
      try { borderRt.localEulerAngles = V3(0, 0, 45); borderRt.localScale = V3(dScale, dScale, 1); } catch (eR1) { }
      var borderIm = solid(borderRt, 0.32, 0.34, 0.44, 0.80, false);

      var maskRt = node(borderRt, "DiamondMask", 36, 36);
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

      var wrapRt = node(maskRt, "HeadWrap", 54, 54);
      try { wrapRt.localEulerAngles = V3(0, 0, -45); } catch (eR2) { }

      var headImg = null, portImg = null;
      if (ity && wrapRt) {
        var hNode = node(wrapRt, "Head", 54, 54);
        headImg = hNode.gameObject.AddComponent(ity);
        if (headImg) {
          try { headImg.preserveAspect = true; } catch (ePA) { }
          headImg.raycastTarget = false;
          hNode.gameObject.SetActive(false);
        }
      }
      if (wty && wrapRt) {
        var pNode = node(wrapRt, "Port", 54, 54);
        portImg = pNode.gameObject.AddComponent(wty);
        if (portImg) {
          portImg.color = new UE.Color(1, 1, 1, 1);
          portImg.raycastTarget = false;
          pNode.gameObject.SetActive(false);
        }
      }

      var subRt = node(holder, "Sub", 108, 18);
      subRt.anchoredPosition = V2(0, -28);
      var subTx = label(subRt, String(i + 1), 12, 108, 18, srcTmp);

      slots.push({ border: borderIm, headImg: headImg, portImg: portImg, sub: subTx });
    }
    _shared.pickBar = { root: root, title: titleTx, slots: slots };
    paintPickBar();
  }

  function handleBossRushPick(win, faWrap) {
    if (!faWrap || !faWrap.server) return false;
    var sv = faWrap.server;
    var hid = num(sv.id);
    var uid = String(sv.uid || "");
    var AU = ActorUtil();
    var WU = WindowUtil();
    var U = UtilU();
    var Aud = AudioUtil();

    if (AU && typeof AU.IsDlcLock === "function" && AU.IsDlcLock(hid)) {
      if (WU && WU.QueueMessages && U && U.GetLocale) WU.QueueMessages(U.GetLocale("EErrorCode.EErrorCode_Dlclimit"));
      return true;
    }

    if (findPickedDup(sv)) {
      if (WU && WU.QueueMessages) WU.QueueMessages(tr("dupPick"));
      if (Aud && Aud.PlaySoundUI) { try { Aud.PlaySoundUI("sfx_ui_error"); } catch (eSfx0) { } }
      log("pick dup id=" + hid + " uid=" + uid);
      return true;
    }

    var needN = getSquadSize();
    if (_shared.picked.length >= needN) return true;
    var faCopy = (U && U.DeepCopy) ? U.DeepCopy(sv) : sv;
    if (AU && typeof AU.FixOldFesActorMaxHp === "function") faCopy = AU.FixOldFesActorMaxHp(faCopy);
    _shared.picked.push({ uid: uid, rawUid: sv.uid, id: hid, fa: faCopy });
    paintPickBar();
    syncPickedLocksToDB();
    refreshConfirmDupState(win);
    if (Aud && Aud.PlaySoundUI) { try { Aud.PlaySoundUI("sfx_ui_18"); } catch (eSfx1) { } }
    log("pick bossrush slot=" + _shared.picked.length + "/" + needN + " id=" + hid + " uid=" + uid);

    if (_shared.picked.length < needN) {
      if (WU && WU.QueueMessages) {
        WU.QueueMessages(tr("picked", _shared.picked.length, heroNameOf(hid)));
      }
      return true;
    }

    var fas = [], ids = [];
    for (var k = 0; k < needN; k++) {
      fas.push(_shared.picked[k].fa);
      ids.push(_shared.picked[k].id);
    }
    var DB0 = DBRef();
    _shared.starting = true;
    G.__lsBossRushSquad = { active: true, fesActors: fas, ids: ids };
    G.__lsSquadIntent = 1;
    dropPickBar();
    if (DB0 && DB0.BossRushMatch) {
      if (DB0.BossRushMatch.Actor) DB0.BossRushMatch.Actor.Value = fas[0];
      if (DB0.BossRushMatch.CachedFesActorUid) DB0.BossRushMatch.CachedFesActorUid.Value = fas[0].uid;
    }
    var PB = req("ProtobufTools");
    var fd = win.singlePlayerFakeDataInit(fas[0]);
    var encoded = PB && PB.PBEncode ? PB.PBEncode(fd) : null;
    if (encoded) {
      var bytes = cs.Js.JsUtil.ToBytes(encoded);
      var protoBytes = cs.ProtoExtension.CopyFromUnsafe(bytes);
      cs.ScenePvpBoss.InitFakeSinglePlayerFighterInfo(protoBytes);
    }
    if (WU && WU.ClearMessages) WU.ClearMessages();
    log("starting Squad BossRush ids=" + ids.join(","));
    if (U && typeof U.LoadSceneAsync === "function") U.LoadSceneAsync("ScenePvpBoss");
    return true;
  }

  var P = C.prototype;
  var origInit = Object.prototype.hasOwnProperty.call(P, "InitWindow") ? P.InitWindow : null;
  var origUninit = Object.prototype.hasOwnProperty.call(P, "UninitWindow") ? P.UninitWindow : null;
  var origSelect = Object.prototype.hasOwnProperty.call(P, "OnSelectIndexChanged") ? P.OnSelectIndexChanged : null;
  var origSelectFes = Object.prototype.hasOwnProperty.call(P, "SelectFes") ? P.SelectFes : null;
  var origCheckLock = Object.prototype.hasOwnProperty.call(P, "CheckFesLocked") ? P.CheckFesLocked : null;
  var origSetReward = Object.prototype.hasOwnProperty.call(P, "SetReward") ? P.SetReward : null;
  var origSetRecover = Object.prototype.hasOwnProperty.call(P, "SetRecoverFesCount") ? P.SetRecoverFesCount : null;
  var origSetFinishTime = Object.prototype.hasOwnProperty.call(P, "SetFinishTime") ? P.SetFinishTime : null;
  var origPress = Object.prototype.hasOwnProperty.call(P, "OnConfirmPress") ? P.OnConfirmPress : null;
  var origStart = Object.prototype.hasOwnProperty.call(P, "StartBossRush") ? P.StartBossRush : null;
  var origConfirmFes = Object.prototype.hasOwnProperty.call(P, "ConfirmFes") ? P.ConfirmFes : null;
  var origBack = Object.prototype.hasOwnProperty.call(P, "OnBackClick") ? P.OnBackClick : null;
  var origTryout = Object.prototype.hasOwnProperty.call(P, "OnTryoutClick") ? P.OnTryoutClick : null;
  var origTryoutFes = Object.prototype.hasOwnProperty.call(P, "TryoutFes") ? P.TryoutFes : null;

  if (origInit) {
    P.InitWindow = async function () {
      _shared.picked = [];
      _shared.starting = false;
      _shared.curWin = this;
      var r = await origInit.apply(this, arguments);
      try {
        if (G.__lsBossRushPickActive) {
          syncPickedLocksToDB();
          hideMetaUI(this);
          buildPickBar(this);
          refreshConfirmDupState(this);
          log("open bossrush squad picker");
        } else {
          dropPickBar();
        }
      } catch (e) { log("InitWindow EXC " + es(e)); }
      return r;
    };
  }

  if (origUninit) {
    P.UninitWindow = function () {
      try {
        dropPickBar();
        if (!_shared.starting) _shared.picked = [];
      } catch (e) { }
      return origUninit.apply(this, arguments);
    };
  }

  if (origCheckLock) {
    P.CheckFesLocked = function () {
      if (G.__lsBossRushPickActive) return false;
      return origCheckLock.apply(this, arguments);
    };
  }
  if (origSetReward) {
    P.SetReward = function () {
      var r = origSetReward.apply(this, arguments);
      if (G.__lsBossRushPickActive) hideMetaUI(this);
      return r;
    };
  }
  if (origSetRecover) {
    P.SetRecoverFesCount = function () {
      var r = origSetRecover.apply(this, arguments);
      if (G.__lsBossRushPickActive) hideMetaUI(this);
      return r;
    };
  }
  if (origSetFinishTime) {
    P.SetFinishTime = function () {
      var r = origSetFinishTime.apply(this, arguments);
      if (G.__lsBossRushPickActive) hideMetaUI(this);
      return r;
    };
  }

  if (origSelect) {
    P.OnSelectIndexChanged = function () {
      _shared.curWin = this;
      var r = origSelect.apply(this, arguments);
      try {
        if (G.__lsBossRushPickActive) refreshConfirmDupState(this);
      } catch (eSel) { }
      return r;
    };
  }

  if (origSelectFes) {
    P.SelectFes = function () {
      _shared.curWin = this;
      var r = origSelectFes.apply(this, arguments);
      try {
        if (G.__lsBossRushPickActive) refreshConfirmDupState(this);
      } catch (eSf) { }
      return r;
    };
  }

  if (origPress) {
    P.OnConfirmPress = function () {
      if (G.__lsBossRushPickActive) {
        var faWrap = getSelectedFa(this);
        if (!faWrap || !faWrap.server || findPickedDup(faWrap.server)) return;
      }
      return origPress.apply(this, arguments);
    };
  }

  if (origBack) {
    P.OnBackClick = function () {
      try {
        if (G.__lsBossRushPickActive) {
          if (_shared.picked.length > 0 && !_shared.starting) {
            removeSlotAt(_shared.picked.length - 1);
            var WU = WindowUtil();
            if (WU && WU.QueueMessages) {
              WU.QueueMessages(tr("undo", _shared.picked.length + 1));
            }
            log("back click -> undo last bossrush pick remain=" + _shared.picked.length);
            return;
          }
          G.__lsBossRushPickActive = false;
          G.__lsBossRushSquad = null;
          G.__lsSquadIntent = 0;
          _shared.picked = [];
          _shared.starting = false;
          dropPickBar();
          log("back click -> cleared bossrush pick state");
        }
      } catch (e) { }
      return origBack.apply(this, arguments);
    };
  }

  if (origTryout) {
    P.OnTryoutClick = function () {
      if (G.__lsBossRushPickActive) {
        G.__lsTryoutPickActive = false;
        G.__lsTryoutSquad = null;
        G.__lsSquadIntent = 0;
      }
      return origTryout.apply(this, arguments);
    };
  }

  if (origTryoutFes) {
    P.TryoutFes = function () {
      if (G.__lsBossRushPickActive) {
        G.__lsTryoutPickActive = false;
        G.__lsTryoutSquad = null;
        G.__lsSquadIntent = 0;
      }
      return origTryoutFes.apply(this, arguments);
    };
  }

  if (origStart) {
    P.StartBossRush = function () {
      if (!G.__lsBossRushPickActive) return origStart.apply(this, arguments);
      try {
        handleBossRushPick(this, getSelectedFa(this));
      } catch (e) { log("StartBossRush EXC " + es(e)); }
    };
  }

  if (origConfirmFes) {
    P.ConfirmFes = function (e) {
      if (!G.__lsBossRushPickActive) return origConfirmFes.apply(this, arguments);
      try {
        handleBossRushPick(this, e || getSelectedFa(this));
      } catch (ex) { log("ConfirmFes EXC " + es(ex)); }
    };
  }

  P.__lsBrSelHook = 1;
  log("hooked BossRushSelectActor for unrestricted 4-slot Squad BossRush picker");
})();
