/* cross-tag squadui 0.12.0 — top-left Co-op style 4-slot squad HUD for cross-tag (read-only).

   Appended to data/js/window/battle/BattleUI (module scope: csharp_1, Util_1, TransUtil_1,
   BattleJs_1, CSharpDefine_1). Runs from globalThis.BB_HUD_TICKS["cross-tag-ui"], which
   BattleUI.LateUpdateWindow calls once a frame.

   Data: globalThis.__squadApi.snapshot() -> [{slot,id,name,hp,maxHp,mp,maxMp,alive,active}]
   (squad.js contract). This mod only reads it; it never writes squad state and
   never patches anything.

   Visual note: in this game's UGUI pipeline, an Image with sprite=null does not render a solid
   fill. All solid boxes and bars (card background, accent bar, HP track/fill, MP track/fill,
   dead cross) therefore use RawImage + whiteTexture (falling back to Image + whiteSprite),
   matching BattlePrepareFesActor / ActorUtil.

   Place: top-left of the battle window, directly below the stage/timer header (scaled cleanly
   from canvas height). 4 stacked Co-op style horizontal cards with large portrait
   (HeroAvatar PVE_HeroPortraitFull_<id>_H with EvoCharacter HeroHead_<id> fallback),
   slot+name label, bright white HP bar, and vivid blue MP bar directly underneath HP.
*/
(function () {
  "use strict";
  var G = globalThis;
  var CS = null, U = null, TQ = null, IsNull = null;
  try { CS = csharp_1; U = Util_1.U; TQ = TransUtil_1.default; IsNull = CSharpDefine_1.IsNull } catch (e) {}
  if (!CS) { try { CS = require("csharp") } catch (e) { CS = null } }
  if (!IsNull) IsNull = function (o) { return o === null || o === undefined };
  var UE = CS ? CS.UnityEngine : null, UGUI = UE ? UE.UI : null;
  if (!U && CS) U = { GetComponent: function (go, T) { try { return go.GetComponent(T) } catch (e) { return null } } };
  var PU = null;
  try { PU = G.puerts || require("puerts") } catch (e) { PU = null }
  function typeOf(x) {
    try { if (PU && PU.$typeof) return PU.$typeof(x) } catch (e) {}
    try { return $typeof(x) } catch (e) {}
    return null;
  }

  var LOGP = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squadui.log"; } catch (e0) {}
    try { var pd = CS && CS.UnityEngine && CS.UnityEngine.Application && CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squadui.log"; } catch (e1) {}
    return "@ROOT@/local_only/squadui.log";
  })();
  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " " + m + "\n") } catch (e) {}
  }
  function oops(stage, e) {
    if (S.err[stage]) return;
    S.err[stage] = 1;
    var m = "";
    try { m = (e && (e.stack || e.message || e)) || String(e) } catch (x) { m = "?" }
    log("squadui: fail stage=" + stage + " e=" + m);
  }

  var ATLAS_COOP = "UI/Atlas/HeroAvatar/HeroAvatar";
  var ATLAS = "UI/Atlas/EvoCharacter/EvoCharacter";
  var HOLDER = "SquadUI4";
  var CELLS = 10;

  /* Base 1080p dimensions; scaled linearly by (canvasHeight / 1080) up to 1.5x (e.g. 1.333x on 1440p) */
  var BASE_ROW_W = 242, BASE_ROW_H = 58, BASE_ROW_GAP = 6;
  var BASE_PORTRAIT_X = 6, BASE_PORTRAIT_Y = 3, BASE_PORTRAIT_SZ = 52;
  var BASE_BAR_X = 64, BASE_BAR_W = 168;
  var BASE_NAME_Y = 4, BASE_NAME_H = 20, BASE_NAME_SIZE = 15;
  var BASE_HP_Y = 27, BASE_HP_H = 9;
  var BASE_MP_Y = 40, BASE_MP_H = 6;
  var BASE_LEFT = 18;
  var BASE_GAP_BELOW_STAGE = 10;
  var BASE_FALLBACK_TOP_Y = 62;

  var S = {
    ui: null, ready: false, mode: "none", cells: null, holder: null, fb: null,
    frame: 0, tries: 0, sig: "", ids: "", activeSlot: -1, dead: {},
    sprites: {}, missed: {}, err: {}, mountSaid: 0, placeY: BASE_FALLBACK_TOP_Y, placeSrc: "fixed",
    scale: 1, barW: BASE_BAR_W, hpH: BASE_HP_H, mpH: BASE_MP_H, nameSize: BASE_NAME_SIZE,
    waitSaid: 0, emptySaid: 0, readySaid: 0, rowSaid: 0, srcTmp: null, noFont: 0, textSaid: {},
    wTex: null, wSp: null
  };

  var P = null;
  function pal() {
    if (P) return P;
    try {
      P = {
        white: new UE.Color(1, 1, 1, 1),
        gold: new UE.Color(1, 0.85, 0.25, 1),
        grey: new UE.Color(0.86, 0.89, 0.94, 1),
        slate: new UE.Color(0.45, 0.50, 0.58, 0.78),
        deadTint: new UE.Color(0.38, 0.38, 0.40, 0.90),
        deadCross: new UE.Color(0.92, 0.18, 0.16, 0.95),
        cardBg: new UE.Color(0.05, 0.07, 0.11, 0.68),
        cardBgAct: new UE.Color(0.14, 0.12, 0.06, 0.82),
        cardBgDead: new UE.Color(0.04, 0.04, 0.06, 0.54),
        headBg: new UE.Color(0.02, 0.03, 0.05, 0.72),
        hpWhite: new UE.Color(0.97, 0.98, 1.0, 1),
        hpBack: new UE.Color(0.05, 0.07, 0.11, 0.86),
        mpBlue: new UE.Color(0.20, 0.62, 1.0, 1),
        mpBack: new UE.Color(0.04, 0.08, 0.16, 0.86),
        hit: new UE.Color(1, 0.85, 0.25, 0.18),
        onFieldAccent: new UE.Color(0.22, 0.85, 1.0, 0.95),
        tagCdVeil: new UE.Color(0.02, 0.03, 0.06, 0.56),
        tagCdTxt: new UE.Color(1.0, 0.90, 0.45, 1.0),
        assistPillBg: new UE.Color(0.03, 0.11, 0.18, 0.90),
        assistCdBg: new UE.Color(0.04, 0.10, 0.18, 0.85),
        assistCdBar: new UE.Color(0.24, 0.86, 1.0, 0.95),
        assistCdTxt: new UE.Color(0.45, 0.92, 1.0, 1.0),
        cross: new UE.Color(0.90, 0.14, 0.12, 0.95),
        line: new UE.Color(1, 0.82, 0.35, 1)
      };
    } catch (e) { P = {}; oops("palette", e) }
    return P;
  }
  function tint(im, c) { if (!c || !im) return; try { im.color = c } catch (e) {} }

  function V2(x, y) { return new UE.Vector2(x, y) }
  function V3(x, y, z) { return new UE.Vector3(x, y, z) }

  function whiteTex() {
    if (S.wTex && !IsNull(S.wTex)) return S.wTex;
    try {
      if (UE && UE.Texture2D && UE.Texture2D.whiteTexture) {
        S.wTex = UE.Texture2D.whiteTexture;
        return S.wTex;
      }
    } catch (e0) {}
    try {
      if (UE && UE.Texture2D) {
        var t = new UE.Texture2D(2, 2);
        var c = new UE.Color(1, 1, 1, 1);
        for (var x = 0; x < 2; x++) for (var y = 0; y < 2; y++) t.SetPixel(x, y, c);
        t.Apply();
        S.wTex = t;
        return S.wTex;
      }
    } catch (e1) {}
    return null;
  }
  function whiteSprite() {
    if (S.wSp && !IsNull(S.wSp)) return S.wSp;
    try {
      var tx = whiteTex();
      if (tx && UE && UE.Sprite && UE.Sprite.Create) {
        S.wSp = UE.Sprite.Create(tx, new UE.Rect(0, 0, tx.width || 2, tx.height || 2), V2(0.5, 0.5), 100);
        return S.wSp;
      }
    } catch (e) {}
    return null;
  }

  function node(name, parent) {
    var go = new UE.GameObject(name);
    var rt = go.AddComponent(typeOf(UE.RectTransform));
    try { go.layer = parent.gameObject.layer } catch (e) {}
    rt.SetParent(parent, false);
    rt.localScale = V3(1, 1, 1);
    return rt;
  }
  function img(name, parent, w, h, col, preserveAspect) {
    var rt = node(name, parent);
    rt.sizeDelta = V2(w, h);
    var im = rt.gameObject.AddComponent(typeOf(UGUI.Image));
    im.raycastTarget = false;
    im.preserveAspect = !!preserveAspect;
    if (col) im.color = col;
    return im;
  }
  function solid(name, parent, w, h, col) {
    var rt = node(name, parent);
    rt.sizeDelta = V2(w, h);
    if (UGUI && UGUI.RawImage) {
      var ri = null;
      try { ri = rt.gameObject.AddComponent(typeOf(UGUI.RawImage)) } catch (eR) { ri = null }
      if (ri && !IsNull(ri)) {
        var tx = whiteTex();
        if (tx) ri.texture = tx;
        ri.raycastTarget = false;
        if (col) ri.color = col;
        return ri;
      }
    }
    var im = rt.gameObject.AddComponent(typeOf(UGUI.Image));
    im.raycastTarget = false;
    im.preserveAspect = false;
    var sp = whiteSprite();
    if (sp) im.sprite = sp;
    if (col) im.color = col;
    return im;
  }
  function atTopLeft(rt, x, yDown, w, h) {
    rt.anchorMin = rt.anchorMax = V2(0, 1);
    rt.pivot = V2(0, 1);
    rt.sizeDelta = V2(w, h);
    rt.anchoredPosition = V2(x, -yDown);
    return rt;
  }
  function clearNamed(parent, name) {
    try {
      for (var i = parent.childCount - 1; i >= 0; i--) {
        var ch = parent.GetChild(i);
        if (ch && ch.name === name) UE.Object.Destroy(ch.gameObject);
      }
    } catch (e) {}
  }

  /* ---- text: three levels - clone template TMP, else build TMP, else invisible ---- */
  function textOnce(k, msg) { if (S.textSaid[k]) return; S.textSaid[k] = 1; log(msg) }
  function finishText(t) {
    var hasFont = false;
    try { hasFont = !!(t && t.font) } catch (e) {}
    if (!hasFont && !S.noFont) { S.noFont = 1; log("squadui: text font=none (cells only)") }
    return t;
  }
  function srcTmp(ui) {
    if (S.srcTmp && !IsNull(S.srcTmp)) return S.srcTmp;
    var cands = ["TextBlessTalentCount", "TextAutoRun", "RefreshCount", "TextHashProg", "FpsCounter"];
    for (var i = 0; i < cands.length; i++) {
      var nd = null;
      try { nd = ui.R[cands[i]] } catch (e) { nd = null }
      if (!nd || IsNull(nd)) continue;
      var go = null;
      try { go = nd.gameObject || nd } catch (e) { go = nd }
      if (!go) continue;
      var t = null;
      try { t = U.GetComponent(go, CS.TMPro.TextMeshProUGUI) } catch (e) { t = null }
      if (t && !IsNull(t) && t.font) { S.srcTmp = t; log("squadui: text src=" + cands[i]); return t }
    }
    try {
      var row = TQ.Query(ui.CsObj.transform, "TanlentIcons");
      var src = row ? TQ.Query(row.transform, "TextCount", CS.TMPro.TextMeshProUGUI) : null;
      if (src && !IsNull(src) && src.font) { S.srcTmp = src; log("squadui: text src=TanlentIcons/TextCount"); return src }
    } catch (e) {}
    return null;
  }
  function cloneText(src, parent, name, fsize) {
    var go = null;
    try { go = UE.Object.Instantiate(src.gameObject, parent, false) } catch (e) { go = null }
    if (!go) return null;
    var t = null;
    try { t = U.GetComponent(go, CS.TMPro.TextMeshProUGUI) } catch (e) { t = null }
    if (!t || IsNull(t)) {
      try { UE.Object.Destroy(go) } catch (e) {}
      return null;
    }
    try { go.name = name } catch (e) {}
    try { var loc = U.GetComponent(go, CS.NOAH.UI.UILocale); if (loc) UE.Object.Destroy(loc) } catch (e) {}
    try { var le = U.GetComponent(go, UGUI.LayoutElement); if (le) UE.Object.Destroy(le) } catch (e) {}
    try { var cg = U.GetComponent(go, UE.CanvasGroup); if (cg) cg.alpha = 1 } catch (e) {}
    try { go.SetActive(true) } catch (e) {}
    try {
      t.enableWordWrapping = false;
      t.overflowMode = 0;
      t.enableAutoSizing = false;
      t.raycastTarget = false;
      t.fontSize = fsize;
      t.alignment = CS.TMPro.TextAlignmentOptions.Left;
    } catch (e) {}
    return t;
  }
  function addText(parent, name, fsize) {
    var rt = node(name, parent);
    var t = null;
    try { t = rt.gameObject.AddComponent(typeOf(CS.TMPro.TextMeshProUGUI)) } catch (e) { t = null }
    if (!t || IsNull(t)) {
      try { UE.Object.Destroy(rt.gameObject) } catch (e) {}
      return null;
    }
    try {
      t.enableWordWrapping = false;
      t.overflowMode = 0;
      t.enableAutoSizing = false;
      t.raycastTarget = false;
      t.fontSize = fsize;
      t.alignment = CS.TMPro.TextAlignmentOptions.Left;
    } catch (e) {}
    return t;
  }
  function borrowFont(t, src) {
    if (!src || IsNull(src)) return;
    try {
      if (src.font) {
        t.font = src.font;
        if (src.fontSharedMaterial) t.fontSharedMaterial = src.fontSharedMaterial;
      }
    } catch (e) {}
  }
  function newText(ui, parent, name, fsize) {
    var src = null;
    try { src = (S.srcTmp && !IsNull(S.srcTmp)) ? S.srcTmp : srcTmp(ui) } catch (e) { src = null }
    if (src) {
      var ct = null;
      try { ct = cloneText(src, parent, name, fsize) } catch (e) { ct = null }
      if (ct) { textOnce("clone", "squadui: text path=clone"); return finishText(ct) }
    }
    var t = addText(parent, name, fsize);
    if (!t) { oops("text", new Error("AddComponent(TMP) failed")); return null }
    borrowFont(t, src);
    textOnce("add", "squadui: text path=add");
    return finishText(t);
  }

  /* ---- container + top-left placement ---- */
  function mount(ui) {
    var p = null, src = "none";
    try { if (ui.CsObj) { p = ui.CsObj.transform; src = "window" } } catch (e) {}
    if (!p) { try { p = ui.transform; src = "ui" } catch (e) {} }
    if (!p) return null;
    var r = null;
    try { r = p.rect } catch (e) {}
    var w = r ? Math.round(r.width) : -1, h = r ? Math.round(r.height) : -1;
    if (!S.mountSaid) { S.mountSaid = 1; log("squadui: mount src=" + src + " rect=" + w + "x" + h) }
    if (w < 100 || h < 60) {
      var cur = p, i, hops = 0;
      for (i = 0; i < 8 && cur; i++) {
        var rr = null;
        try { rr = cur.rect } catch (e) {}
        if (rr && rr.width >= 100 && rr.height >= 60) break;
        var par = null;
        try { par = cur.parent } catch (e) {}
        if (!par) break;
        cur = par; hops++;
      }
      if (cur && cur !== p) {
        p = cur;
        log("squadui: climb n=" + hops + " rect=" + Math.round(p.rect.width) + "x" + Math.round(p.rect.height))
      }
    }
    return p;
  }
  function topHeaderBottomOffset(ui, parent) {
    try {
      var pr = parent.rect;
      if (!pr || pr.height < 60) return null;
      var names = ["StageNumLayout", "BattleTimePanel", "TextPhase", "TextStageIndex"];
      var maxDown = 0;
      var arr = CS.System.Array.CreateInstance(typeOf(UE.Vector3), 4);
      if (!arr) return null;
      for (var i = 0; i < names.length; i++) {
        var nd = null;
        try { if (ui.R && ui.R[names[i]]) nd = ui.R[names[i]] } catch (e0) { nd = null }
        if ((!nd || IsNull(nd)) && TQ && TQ.Query) {
          try { nd = TQ.Query(parent, names[i]) } catch (e1) { nd = null }
        }
        if (!nd || IsNull(nd)) continue;
        var rt = null;
        try { rt = nd.rectTransform || nd.transform } catch (e2) { rt = null }
        if (!rt || IsNull(rt)) continue;
        try {
          if (rt.gameObject && rt.gameObject.activeInHierarchy === false) continue;
        } catch (e3) {}
        rt.GetWorldCorners(arr);
        var a0 = arr.get_Item(0), a2 = arr.get_Item(2);
        if (Math.abs(a2.x - a0.x) < 10 || Math.abs(a2.y - a0.y) < 6) continue;
        var localBot = parent.InverseTransformPoint(a0);
        var distFromTop = Math.round(pr.yMax - localBot.y);
        if (distFromTop > 16 && distFromTop < pr.height * 0.25 && distFromTop > maxDown) {
          maxDown = distFromTop;
        }
      }
      if (maxDown > 0) return { y: maxDown, h: Math.round(pr.height) };
      return null;
    } catch (e) { oops("measure", e); return null }
  }
  function placeTopY(ui, parent, sc) {
    var m = topHeaderBottomOffset(ui, parent);
    var gap = Math.round(BASE_GAP_BELOW_STAGE * sc);
    if (m && m.y > 20) {
      S.placeSrc = "stage";
      S.placeY = Math.max(Math.round(54 * sc), Math.min(m.y + gap, Math.round(m.h * 0.25)));
    } else {
      S.placeSrc = "fixed";
      S.placeY = Math.round(BASE_FALLBACK_TOP_Y * sc);
    }
    return S.placeY;
  }

  /* ---- Co-op style horizontal cards ---- */
  function buildCells(ui, parent) {
    var rectH = 1080;
    try { if (parent.rect && parent.rect.height > 100) rectH = parent.rect.height } catch (eR) {}
    var sc = Math.max(1.0, Math.min(1.5, rectH / 1080));
    S.scale = sc;
    function px(v) { return Math.round(v * sc) }

    var rowW = px(BASE_ROW_W), rowH = px(BASE_ROW_H), rowGap = px(BASE_ROW_GAP);
    var ptX = px(BASE_PORTRAIT_X), ptY = px(BASE_PORTRAIT_Y), ptSz = px(BASE_PORTRAIT_SZ);
    var barX = px(BASE_BAR_X), barW = px(BASE_BAR_W);
    var nameY = px(BASE_NAME_Y), nameH = px(BASE_NAME_H), nameSize = px(BASE_NAME_SIZE);
    var hpY = px(BASE_HP_Y), hpH = px(BASE_HP_H);
    var mpY = px(BASE_MP_Y), mpH = px(BASE_MP_H);
    var left = px(BASE_LEFT);
    var accentW = Math.max(3, px(4));

    S.barW = barW; S.hpH = hpH; S.mpH = mpH; S.nameSize = nameSize;
    S.lastLayoutN = 0;

    var totalH = CELLS * rowH + (CELLS - 1) * rowGap;
    var holder = node(HOLDER, parent);
    var topY = placeTopY(ui, parent, sc);
    atTopLeft(holder, left, topY, rowW, totalH);
    try { holder.gameObject.SetActive(false) } catch (eAct0) {}
    S.holder = holder;
    log("squadui: place topLeft x=" + left + " topY=" + topY + " src=" + S.placeSrc + " sc=" + sc.toFixed(2) + " pt=" + ptSz);

    var cells = [];
    for (var i = 0; i < CELLS; i++) {
      var cell = node("Row" + i, holder);
      atTopLeft(cell, 0, i * (rowH + rowGap), rowW, rowH);

      var bg = solid("Bg", cell, rowW, rowH, pal().cardBg);
      atTopLeft(bg.rectTransform, 0, 0, rowW, rowH);

      var accent = solid("Accent", cell, accentW, rowH, pal().slate);
      atTopLeft(accent.rectTransform, 0, 0, accentW, rowH);

      var headBg = solid("HeadBg", cell, ptSz, ptSz, pal().headBg);
      atTopLeft(headBg.rectTransform, ptX, ptY, ptSz, ptSz);

      var head = img("Head", cell, ptSz, ptSz, pal().white, true);
      atTopLeft(head.rectTransform, ptX, ptY, ptSz, ptSz);
      head.gameObject.SetActive(false);

      var hit = solid("Hit", cell, ptSz, ptSz, pal().hit);
      atTopLeft(hit.rectTransform, ptX, ptY, ptSz, ptSz);
      hit.gameObject.SetActive(false);

      /* On-field (assist / lingering) crisp 2px cyan bottom indicator on portrait (keeps face sharp) */
      var onFieldBar = solid("OnFieldBar", cell, ptSz, Math.max(2, px(2)), pal().onFieldAccent);
      atTopLeft(onFieldBar.rectTransform, ptX, ptY + ptSz - Math.max(2, px(2)), ptSz, Math.max(2, px(2)));
      onFieldBar.gameObject.SetActive(false);

      /* Tag-In CD: bottom-anchored vertical wipe veil over portrait + crisp centered gold countdown */
      var tagVeil = solid("TagCdVeil", cell, ptSz, ptSz, pal().tagCdVeil);
      atTopLeft(tagVeil.rectTransform, ptX, ptY, ptSz, ptSz);
      tagVeil.gameObject.SetActive(false);

      var tagTxt = null;
      try { tagTxt = newText(ui, cell, "TagCdTxt", Math.max(11, px(15))); } catch (eTt) {}
      if (tagTxt) {
        tagTxt.rectTransform.SetParent(cell, false);
        atTopLeft(tagTxt.rectTransform, ptX, ptY, ptSz, ptSz);
        try { tagTxt.margin = new UE.Vector4(0, 0, 0, 0); } catch (eTm) {}
        try { tagTxt.alignment = (CS.TMPro.TextAlignmentOptions.Center !== undefined) ? CS.TMPro.TextAlignmentOptions.Center : 514; } catch (eTa) {}
        tint(tagTxt, pal().tagCdTxt);
        tagTxt.text = "";
        tagTxt.gameObject.SetActive(false);
      }

      var hpBack = solid("HpBack", cell, barW, hpH, pal().hpBack);
      atTopLeft(hpBack.rectTransform, barX, hpY, barW, hpH);

      var fill = solid("HpFill", cell, barW, hpH, pal().hpWhite);
      atTopLeft(fill.rectTransform, barX, hpY, barW, hpH);

      var mpBack = solid("MpBack", cell, barW, mpH, pal().mpBack);
      atTopLeft(mpBack.rectTransform, barX, mpY, barW, mpH);

      var mpFill = solid("MpFill", cell, barW, mpH, pal().mpBlue);
      atTopLeft(mpFill.rectTransform, barX, mpY, barW, mpH);

      var dx = node("DeadX", cell);
      atTopLeft(dx, ptX, ptY, ptSz, ptSz);
      var crossLen = ptSz - 8;
      var crossThk = Math.max(3, px(4));
      var b1 = solid("B1", dx, crossLen, crossThk, pal().cross);
      b1.rectTransform.anchorMin = b1.rectTransform.anchorMax = V2(0.5, 0.5);
      b1.rectTransform.pivot = V2(0.5, 0.5);
      b1.rectTransform.sizeDelta = V2(crossLen, crossThk);
      b1.rectTransform.anchoredPosition = V2(0, 0);
      b1.rectTransform.localEulerAngles = V3(0, 0, 45);
      var b2 = solid("B2", dx, crossLen, crossThk, pal().cross);
      b2.rectTransform.anchorMin = b2.rectTransform.anchorMax = V2(0.5, 0.5);
      b2.rectTransform.pivot = V2(0.5, 0.5);
      b2.rectTransform.sizeDelta = V2(crossLen, crossThk);
      b2.rectTransform.anchoredPosition = V2(0, 0);
      b2.rectTransform.localEulerAngles = V3(0, 0, -45);
      dx.gameObject.SetActive(false);

      var txt = null;
      try { txt = newText(ui, cell, "Name", nameSize) } catch (e) { oops("text", e) }
      if (txt) {
        var trt = txt.rectTransform;
        trt.SetParent(cell, false);
        atTopLeft(trt, barX, nameY, barW, nameH);
        txt.fontSize = nameSize;
        try { txt.alignment = CS.TMPro.TextAlignmentOptions.Left } catch (e) {}
        tint(txt, pal().grey);
        txt.text = "";
      }

      /* Assist CD: dedicated slim cyan bottom gauge + top-right pill badge (zero overlap with portrait or bars) */
      var assistBarH = Math.max(2, px(3));
      var assistBg = solid("AssistCdBg", cell, rowW, assistBarH, pal().assistCdBg);
      atTopLeft(assistBg.rectTransform, 0, rowH - assistBarH, rowW, assistBarH);
      assistBg.gameObject.SetActive(false);

      var assistFill = solid("AssistCdFill", cell, rowW, assistBarH, pal().assistCdBar);
      atTopLeft(assistFill.rectTransform, 0, rowH - assistBarH, rowW, assistBarH);
      assistFill.gameObject.SetActive(false);

      var pillW = px(38), pillH = px(16);
      var assistPill = solid("AssistCdPill", cell, pillW, pillH, pal().assistPillBg);
      atTopLeft(assistPill.rectTransform, rowW - pillW - px(6), nameY + px(2), pillW, pillH);
      assistPill.gameObject.SetActive(false);

      var assistTxt = null;
      try { assistTxt = newText(ui, cell, "AssistCdTxt", Math.max(9, px(11))); } catch (eAt) {}
      if (assistTxt) {
        assistTxt.rectTransform.SetParent(cell, false);
        atTopLeft(assistTxt.rectTransform, rowW - pillW - px(6), nameY + px(2), pillW, pillH);
        try { assistTxt.margin = new UE.Vector4(0, 0, 0, 0); } catch (eAm) {}
        try { assistTxt.alignment = (CS.TMPro.TextAlignmentOptions.Center !== undefined) ? CS.TMPro.TextAlignmentOptions.Center : 514; } catch (eAa) {}
        tint(assistTxt, pal().assistCdTxt);
        assistTxt.text = "";
        assistTxt.gameObject.SetActive(false);
      }

      cells.push({
        root: cell.gameObject, rt: cell, bg: bg, accent: accent, headBg: headBg, head: head, hit: hit,
        onFieldBar: onFieldBar, tagVeil: tagVeil, tagTxt: tagTxt,
        assistBg: assistBg, assistFill: assistFill, assistPill: assistPill, assistTxt: assistTxt,
        hpBack: hpBack, fill: fill, mpBack: mpBack, mpFill: mpFill, deadx: dx, deadB1: b1, deadB2: b2, txt: txt,
        id: null, dead: null, label: null, active: null, spriteSrc: "", stateSig: "",
        tagTxtStr: "", assistTxtStr: ""
      });
    }
    return cells;
  }

  function sprite(ui, atlas, key) {
    var ck = atlas + "|" + key;
    var sp = S.sprites[ck];
    if (sp !== undefined) return sp;
    sp = null;
    try { sp = ui.LoadSprite(atlas, key) || null } catch (e) { oops("sprite", e) }
    S.sprites[ck] = sp;
    if (!sp && !S.missed[ck]) { S.missed[ck] = 1; log("squadui: sprite miss key=" + key) }
    return sp;
  }
  function setHead(ui, id, dead, c) {
    var coopKey = "PVE_HeroPortraitFull_" + id + "_H";
    var sp = sprite(ui, ATLAS_COOP, coopKey);
    var srcKind = "coop";
    if (!sp) {
      srcKind = "head";
      var key = dead ? ("HeroHead_" + id + "_Off") : ("HeroHead_" + id);
      sp = sprite(ui, ATLAS, key);
      if (!sp && dead) sp = sprite(ui, ATLAS, "HeroHead_" + id);
    }
    if (!sp) { c.head.gameObject.SetActive(false); c.spriteSrc = "none"; return false }
    c.head.sprite = sp;
    c.spriteSrc = srcKind;
    tint(c.head, dead ? pal().deadTint : pal().white);
    c.head.gameObject.SetActive(true);
    return true;
  }

  /* ---- one-line fallback ---- */
  function lineText(rows) {
    var parts = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      parts.push((i + 1) + (r.alive === false ? "\u2718" : "\u2714") + (r.active ? "*" : ""));
    }
    return parts.join(" ");
  }
  function buildLine(ui, parent, why) {
    if (!parent) { try { parent = ui.CsObj.transform } catch (e) { parent = null } }
    if (!parent) { S.mode = "dead"; oops("text", new Error("no parent for fallback")); return false }
    try {
      clearNamed(parent, "SquadUIFallback");
      var t = newText(ui, parent, "SquadUIFallback", S.nameSize);
      if (!t) { S.mode = "dead"; return false }
      atTopLeft(t.rectTransform, Math.round(BASE_LEFT * S.scale), S.placeY, 420, 22);
      t.fontSize = S.nameSize;
      t.alignment = CS.TMPro.TextAlignmentOptions.Left;
      tint(t, pal().line);
      S.fb = t;
      S.mode = "line";
      log("squadui: fallback line reason=" + why);
      return true;
    } catch (e) { S.mode = "dead"; oops("text", e); return false }
  }

  /* ---- build ---- */
  function build(ui) {
    if (S.tries++ > 60) { log("squadui: giveup tries=" + S.tries); S.mode = "dead"; return true }
    var parent = mount(ui);
    if (!parent) { if (S.tries > 3) { S.mode = "dead"; oops("build", new Error("no parent")) } return false }
    try {
      clearNamed(parent, HOLDER);
      S.holder = null;
      S.cells = buildCells(ui, parent);
      S.ready = true;
      S.mode = "cells";
      log("squadui: build ok cells=" + S.cells.length);
      return true;
    } catch (e) {
      oops("build", e);
      try { clearNamed(parent, HOLDER) } catch (x) {}
      S.holder = null; S.cells = null;
      S.ready = true;
      return buildLine(ui, parent, "build");
    }
  }

  /* ---- refresh ---- */
  function isChildOf(trt, rt) {
    try { return trt.parent === rt || (trt.parent && rt && trt.parent.Equals && trt.parent.Equals(rt)) } catch (e) { return false }
  }
  function apiActive(api) {
    if (!api) return null;
    try { if (api.active !== undefined && api.active !== null) return api.active } catch (e) {}
    try { if (api.activeSlot !== undefined && api.activeSlot !== null) return api.activeSlot } catch (e) {}
    return null;
  }
  function rowOn(r, act) {
    if (!r) return false;
    if (r.active === true || r.isActive === true) return true;
    if (act !== null && act !== undefined && r.slot === act) return true;
    return false;
  }
  function layoutCellsForCount(n) {
    if (!S.cells || !S.holder) return;
    var sc = S.scale || 1;
    function px(v) { return Math.round(v * sc); }
    var use2Col = (n >= 6);
    var colRows = use2Col ? Math.ceil(n / 2) : Math.max(1, n);
    var bW = use2Col ? 198 : (n === 5 ? 234 : BASE_ROW_W);
    var bH = use2Col ? 46 : (n === 5 ? 50 : BASE_ROW_H);
    var bGap = (n >= 5) ? 5 : BASE_ROW_GAP;
    var colGap = 6;
    var ptSz = bH - 6;
    var ptX = 5, ptY = 3;
    var barX = ptX + ptSz + 6;
    var barW = bW - barX - 8;
    var nameY = use2Col ? 2 : 4;
    var nameH = use2Col ? 17 : 20;
    var nameSize = use2Col ? 13 : (n === 5 ? 14 : BASE_NAME_SIZE);
    var hpY = use2Col ? 22 : (n === 5 ? 24 : BASE_HP_Y);
    var hpH = use2Col ? 8 : BASE_HP_H;
    var mpY = use2Col ? 33 : (n === 5 ? 36 : BASE_MP_Y);
    var mpH = use2Col ? 5 : BASE_MP_H;

    var rowW = px(bW), rowH = px(bH), rowGap = px(bGap), cGap = px(colGap);
    var pPtX = px(ptX), pPtY = px(ptY), pPtSz = px(ptSz);
    var pBarX = px(barX), pBarW = px(barW);
    var pNameY = px(nameY), pNameH = px(nameH), pNameSize = px(nameSize);
    var pHpY = px(hpY), pHpH = px(hpH), pMpY = px(mpY), pMpH = px(mpH);
    var accentW = Math.max(3, px(4));

    S.barW = pBarW; S.hpH = pHpH; S.mpH = pMpH; S.nameSize = pNameSize;
    S.ptX = pPtX; S.ptY = pPtY; S.ptSz = pPtSz; S.rowW = rowW; S.rowH = rowH;
    S.assistBarH = Math.max(2, px(use2Col ? 3 : 4));
    var totalW = use2Col ? (2 * rowW + cGap) : rowW;
    var totalH = colRows * rowH + (colRows - 1) * rowGap;
    try { S.holder.sizeDelta = V2(totalW, totalH); } catch (eHsz) {}

    for (var i = 0; i < S.cells.length; i++) {
      var c = S.cells[i];
      if (!c) continue;
      var col = use2Col ? Math.floor(i / colRows) : 0;
      var row = use2Col ? (i % colRows) : i;
      atTopLeft(c.rt, col * (rowW + cGap), row * (rowH + rowGap), rowW, rowH);
      atTopLeft(c.bg.rectTransform, 0, 0, rowW, rowH);
      atTopLeft(c.accent.rectTransform, 0, 0, accentW, rowH);
      if (c.headBg) atTopLeft(c.headBg.rectTransform, pPtX, pPtY, pPtSz, pPtSz);
      atTopLeft(c.head.rectTransform, pPtX, pPtY, pPtSz, pPtSz);
      atTopLeft(c.hit.rectTransform, pPtX, pPtY, pPtSz, pPtSz);
      var ofH = Math.max(2, px(2));
      if (c.onFieldBar) atTopLeft(c.onFieldBar.rectTransform, pPtX, pPtY + pPtSz - ofH, pPtSz, ofH);
      if (c.tagVeil) atTopLeft(c.tagVeil.rectTransform, pPtX, pPtY, pPtSz, pPtSz);
      if (c.tagTxt) {
        atTopLeft(c.tagTxt.rectTransform, pPtX, pPtY, pPtSz, pPtSz);
        try { c.tagTxt.fontSize = Math.max(10, px(use2Col ? 12 : 15)); } catch (eTf) {}
      }
      if (c.assistBg) atTopLeft(c.assistBg.rectTransform, 0, rowH - S.assistBarH, rowW, S.assistBarH);
      if (c.assistFill) atTopLeft(c.assistFill.rectTransform, 0, rowH - S.assistBarH, rowW, S.assistBarH);
      var pW = px(use2Col ? 34 : 38), pH = px(use2Col ? 14 : 16);
      var pX = rowW - pW - px(6), pY = pNameY + px(use2Col ? 1 : 2);
      if (c.assistPill) atTopLeft(c.assistPill.rectTransform, pX, pY, pW, pH);
      if (c.assistTxt) {
        atTopLeft(c.assistTxt.rectTransform, pX, pY, pW, pH);
        try { c.assistTxt.fontSize = Math.max(8, px(use2Col ? 9 : 11)); } catch (eAf) {}
      }
      if (c.hpBack) atTopLeft(c.hpBack.rectTransform, pBarX, pHpY, pBarW, pHpH);
      atTopLeft(c.fill.rectTransform, pBarX, pHpY, pBarW, pHpH);
      if (c.mpBack) atTopLeft(c.mpBack.rectTransform, pBarX, pMpY, pBarW, pMpH);
      atTopLeft(c.mpFill.rectTransform, pBarX, pMpY, pBarW, pMpH);
      atTopLeft(c.deadx, pPtX, pPtY, pPtSz, pPtSz);
      var crossLen = Math.max(12, pPtSz - px(8));
      var crossThk = Math.max(2, px(use2Col ? 3 : 4));
      if (c.deadB1) c.deadB1.rectTransform.sizeDelta = V2(crossLen, crossThk);
      if (c.deadB2) c.deadB2.rectTransform.sizeDelta = V2(crossLen, crossThk);
      if (c.txt) {
        atTopLeft(c.txt.rectTransform, pBarX, pNameY, pBarW, pNameH);
        try { c.txt.fontSize = pNameSize; } catch (eFs) {}
      }
    }
    S.lastLayoutN = n;
    log("squadui: layout n=" + n + " cols=" + (use2Col ? 2 : 1) + " colRows=" + colRows + " card=" + bW + "x" + bH);
  }
  function applyCells(ui, rows, act) {
    if (S.holder) {
      try { S.holder.gameObject.SetActive(rows && rows.length > 0) } catch (eH) {}
    }
    var n = (rows && rows.length) ? Math.min(S.cells.length, rows.length) : 0;
    if (n > 0 && n !== S.lastLayoutN) layoutCellsForCount(n);
    var barW = S.barW, hpH = S.hpH, mpH = S.mpH;
    for (var k = 0; k < S.cells.length; k++) {
      var c = S.cells[k], r = rows[k];
      if (!r) { c.root.SetActive(false); continue }
      c.root.SetActive(true);
      var dead = (r.alive === false);
      if (c.id !== r.id || c.dead !== dead) {
        c.id = r.id; c.dead = dead;
        var ok = setHead(ui, r.id, c.dead, c);
        log("squadui: cell i=" + k + " bound=1 src=" + r.id + " sprite=" + (ok ? c.spriteSrc : "miss") + " tint=" + (c.dead ? "grey" : "normal") + " dead=" + (c.dead ? 1 : 0));
      }
      var on = rowOn(r, act);
      if (c.active !== on) {
        var wasActive = (c.active === true);
        c.active = on;
        if (on || wasActive) log("squadui: cell i=" + k + " active=" + (on ? 1 : 0));
      }
      var onField = !c.dead && !on && !!r.onField;
      c.hit.gameObject.SetActive(on);
      if (c.onFieldBar) c.onFieldBar.gameObject.SetActive(onField);
      try { c.rt.localScale = on ? V3(1.03, 1.03, 1) : V3(1, 1, 1) } catch (e) {}
      c.deadx.gameObject.SetActive(!!c.dead);
      tint(c.bg, c.dead ? pal().cardBgDead : (on ? pal().cardBgAct : pal().cardBg));
      tint(c.accent, c.dead ? pal().deadCross : (on ? pal().gold : (onField ? pal().onFieldAccent : pal().slate)));
      try { tint(c.head, c.dead ? pal().deadTint : pal().white) } catch (e) {}

      /* Tag-In CD: bottom-anchored vertical wipe veil over portrait + crisp centered gold countdown.
       * Single source of truth: show only when tagCdMax > 0 and tagCdRem > 0.04 (never shows "0.0"). */
      var tMax = (r.tagCdMax > 0) ? r.tagCdMax : 0;
      var tRem = (!c.dead && !on && tMax > 0 && r.tagCdRem > 0.04) ? r.tagCdRem : 0;
      var tDec = (tRem > 0) ? Math.min(99, Math.ceil(tRem * 10)) : 0;
      var ptSzNow = S.ptSz || 52;
      var ptXNow = S.ptX || 5;
      var ptYNow = S.ptY || 3;
      if (c.tagVeil) {
        c.tagVeil.gameObject.SetActive(tDec > 0);
        if (tDec > 0) {
          var tPct = Math.max(0, Math.min(1, tRem / tMax));
          var veilH = Math.max(1, Math.round(ptSzNow * tPct));
          atTopLeft(c.tagVeil.rectTransform, ptXNow, ptYNow + ptSzNow - veilH, ptSzNow, veilH);
        }
      }
      if (c.tagTxt) {
        c.tagTxt.gameObject.SetActive(tDec > 0);
        if (tDec > 0) {
          var tStr = (tDec / 10).toFixed(1);
          if (c.tagTxtStr !== tStr) { c.tagTxtStr = tStr; c.tagTxt.text = tStr; }
        } else if (c.tagTxtStr) { c.tagTxtStr = ""; c.tagTxt.text = ""; }
      }

      /* Assist CD: slim cyan bottom gauge + top-right pill badge (never shows "0.0"). */
      var aMax = (r.assistCdMax > 0) ? r.assistCdMax : 0;
      var aRem = (!c.dead && aMax > 0 && r.assistCdRem > 0.04) ? r.assistCdRem : 0;
      var aDec = (aRem > 0) ? Math.min(99, Math.ceil(aRem * 10)) : 0;
      var aBarH = S.assistBarH || 4;
      if (c.assistBg) c.assistBg.gameObject.SetActive(aDec > 0);
      if (c.assistFill) {
        c.assistFill.gameObject.SetActive(aDec > 0);
        if (aDec > 0) {
          var aPct = Math.max(0, Math.min(1, aRem / aMax));
          atTopLeft(c.assistFill.rectTransform, 0, (S.rowH || 58) - aBarH, Math.max(1, Math.round((S.rowW || 242) * aPct)), aBarH);
        }
      }
      if (c.assistPill) c.assistPill.gameObject.SetActive(aDec > 0);
      if (c.assistTxt) {
        c.assistTxt.gameObject.SetActive(aDec > 0);
        if (aDec > 0) {
          var aStr = (aDec / 10).toFixed(1);
          if (c.assistTxtStr !== aStr) { c.assistTxtStr = aStr; c.assistTxt.text = aStr; }
        } else if (c.assistTxtStr) { c.assistTxtStr = ""; c.assistTxt.text = ""; }
      }

      var hpPct = (!c.dead && r.maxHp > 0) ? Math.max(0, Math.min(1, r.hp / r.maxHp)) : 0;
      c.fill.rectTransform.sizeDelta = V2(Math.max(0, barW * hpPct), hpH);
      tint(c.fill, c.dead ? pal().deadTint : pal().hpWhite);

      var mpMax = (r.maxMp > 0) ? r.maxMp : 0;
      var mpCur = (!c.dead && r.mp > 0) ? r.mp : 0;
      var mpPct = (!c.dead && mpMax > 0) ? Math.max(0, Math.min(1, mpCur / mpMax)) : 0;
      c.mpFill.rectTransform.sizeDelta = V2(Math.max(0, barW * mpPct), mpH);
      tint(c.mpFill, c.dead ? pal().deadTint : pal().mpBlue);

      if (c.txt) {
        var heroNm = (r.name && !/^\d+$/.test(String(r.name))) ? (" " + String(r.name)) : "";
        var txtStr = (c.dead ? "\u2718 " : "") + String(r.slot + 1) + heroNm;
        if (c.label !== txtStr) {
          c.label = txtStr;
          c.txt.text = txtStr;
          try {
            var trt = c.txt.rectTransform;
            log("squadui: name slot=" + k + " text=" + txtStr + " size=" + S.nameSize + " parent=" + (isChildOf(trt, c.rt) ? "cell" : "other") + " pos=" + Math.round(trt.anchoredPosition.x) + "," + Math.round(trt.anchoredPosition.y));
          } catch (e) {}
        }
        tint(c.txt, c.dead ? pal().deadTint : (on ? pal().gold : pal().grey));
      }

      var hAct = 1, sc = 1, col = null;
      try { var hg = c.head.gameObject; hAct = (typeof hg.activeSelf === "boolean") ? (hg.activeSelf ? 1 : 0) : (hg.active === false ? 0 : 1) } catch (e) {}
      try { sc = c.rt.localScale.x } catch (e) {}
      try { col = c.head.color } catch (e) {}
      var ca = col ? col.a : 1;
      var cr = col ? Math.round(col.r * 255) : 255;
      var cg2 = col ? Math.round(col.g * 255) : 255;
      var cb = col ? Math.round(col.b * 255) : 255;
      var st = "i=" + k + " dead=" + (c.dead ? 1 : 0) + " headActive=" + hAct +
        " colA=" + ca.toFixed(2) + " rgb=" + cr + "," + cg2 + "," + cb + " scale=" + sc.toFixed(2);
      if (c.stateSig !== st) { c.stateSig = st; log("squadui: state " + st) }
    }
  }
  function readRows() {
    var api = G.__squadApi;
    if (!api || typeof api.snapshot !== "function") return null;
    try { return api.snapshot() || null } catch (e) { oops("api", e); return null }
  }
  function reset(ui) {
    S.ui = ui; S.ready = false; S.mode = "none"; S.cells = null; S.holder = null; S.fb = null;
    S.frame = 0; S.tries = 0; S.sig = ""; S.ids = ""; S.activeSlot = -1; S.dead = {};
    S.sprites = {}; S.missed = {}; S.err = {}; S.mountSaid = 0; S.placeY = BASE_FALLBACK_TOP_Y; S.placeSrc = "fixed";
    S.scale = 1; S.barW = BASE_BAR_W; S.hpH = BASE_HP_H; S.mpH = BASE_MP_H; S.nameSize = BASE_NAME_SIZE;
    S.waitSaid = 0; S.emptySaid = 0; S.readySaid = 0; S.rowSaid = 0; S.srcTmp = null; S.noFont = 0; S.textSaid = {};
    S.hudOptHidden = 0;
    S.lastLayoutN = 0;
  }
  function isHudEnabled() {
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.squadHud !== undefined) return G.__lsSquadOptsCache.squadHud !== "off";
      if (typeof G.__lsSquad_getOpt === "function") return G.__lsSquad_getOpt("squadHud") !== "off";
    } catch (eHud) {}
    return true;
  }
  function tick(ui, dt) {
    if (!ui) { oops("none", new Error("no ui")); return }
    if (S.ui !== ui) reset(ui);
    if (S.mode === "dead") return;
    if (!S.ready) { if (!build(ui)) return }
    if (S.mode === "dead") return;
    if ((++S.frame % (S.cdActive ? 2 : 6)) !== 0) return;

    if (!isHudEnabled()) {
      if (S.holder) { try { S.holder.gameObject.SetActive(false); } catch (eOff) {} }
      if (S.fb) { try { S.fb.gameObject.SetActive(false); } catch (eOffFb) {} }
      S.hudOptHidden = 1;
      S.sig = "";
      return;
    }
    if (S.hudOptHidden) {
      S.hudOptHidden = 0;
    S.lastLayoutN = 0;
      if (S.holder) { try { S.holder.gameObject.SetActive(true); } catch (eOn) {} }
      if (S.fb) { try { S.fb.gameObject.SetActive(true); } catch (eOnFb) {} }
      S.sig = "";
    }

    var rows = readRows();
    if (!rows) {
      if (!S.waitSaid) { S.waitSaid = 1; log("squadui: wait api") }
      return;
    }
    S.waitSaid = 0;
    if (!rows.length) {
      if (S.holder) { try { S.holder.gameObject.SetActive(false) } catch (eH0) {} }
      if (S.fb) { try { S.fb.gameObject.SetActive(false) } catch (eFb0) {} }
      S.sig = "";
      if (!S.emptySaid) { S.emptySaid = 1; log("squadui: api empty rows=0") }
      return;
    }
    S.emptySaid = 0;
    if (!S.readySaid) {
      S.readySaid = 1;
      log("squadui: ready rows=" + rows.length);
      var ids = [];
      for (var a = 0; a < rows.length; a++) ids.push(rows[a].id);
      S.ids = ids.join(",");
      log("squadui: rows ids=" + S.ids);
    }
    var act = apiActive(G.__squadApi);
    if (!S.rowSaid) {
      S.rowSaid = 1;
      try { log("squadui: row0=" + JSON.stringify(rows[0]) + " apiActive=" + act) } catch (e) { log("squadui: row0=<unserializable> apiActive=" + act) }
    }

    var sig = "", actSlot = -1, i, anyCd = false;
    for (i = 0; i < rows.length; i++) {
      var r = rows[i];
      var on = rowOn(r, act);
      var hpP = (r.maxHp > 0) ? Math.round(r.hp * 100 / r.maxHp) : -1;
      var mpP = (r.maxMp > 0) ? Math.round((r.mp || 0) * 100 / r.maxMp) : -1;
      var tTick = (!on && r.tagCdMax > 0 && r.tagCdRem > 0.04) ? Math.max(1, Math.ceil(r.tagCdRem * 20)) : 0;
      var aTick = (r.assistCdMax > 0 && r.assistCdRem > 0.04) ? Math.max(1, Math.ceil(r.assistCdRem * 20)) : 0;
      var onF = (!on && r.onField) ? 1 : 0;
      if (tTick > 0 || aTick > 0) anyCd = true;
      sig += r.id + ":" + (r.alive === false ? 0 : 1) + ":" + (on ? 1 : 0) + ":" + hpP + ":" + mpP + ":" + tTick + ":" + aTick + ":" + onF + "|";
      if (on) actSlot = r.slot;
    }
    S.cdActive = anyCd;
    if (S.activeSlot !== actSlot && S.activeSlot >= 0) log("squadui: active " + S.activeSlot + "->" + actSlot);
    S.activeSlot = actSlot;
    for (i = 0; i < rows.length; i++) {
      var d = rows[i], was = S.dead[d.slot], now = (d.alive === false);
      if (now && was !== true) log("squadui: dead slot=" + d.slot);
      if (!now && was === true) log("squadui: alive slot=" + d.slot);
      S.dead[d.slot] = now;
    }
    if (sig === S.sig) return;
    S.sig = sig;

    try {
      if (S.mode === "cells" && S.cells) applyCells(ui, rows, act);
      else if (S.mode === "line" && S.fb) {
        try { S.fb.gameObject.SetActive(true); } catch (eFbOn) {}
        S.fb.text = lineText(rows);
      }
    } catch (e) { oops("refresh", e); return }
    log("squadui: refresh n=" + rows.length + " changed=1");
  }

  try {
    var BUI = (typeof exports !== "undefined" && exports && exports.default) ? exports.default : null;
    if (BUI && BUI.prototype && typeof BUI.prototype.LateUpdateWindow !== "function") {
      BUI.prototype.LateUpdateWindow = function (t) {
        var H = G.BB_HUD_TICKS;
        if (!H) return;
        for (var k in H) {
          var f = H[k];
          if (typeof f === "function") try { f(this, t); } catch (e) {}
        }
      };
      log("squadui: installed BattleUI.LateUpdateWindow fallback");
    }
  } catch (eL) {}

  try {
    var T = (G.BB_HUD_TICKS = G.BB_HUD_TICKS || {});
    T["cross-tag-ui"] = tick;
    log("squadui: tick registered v0.12.0");
  } catch (e) { log("squadui: register fail e=" + e) }
})();
