/* =====================================================================
 * cross-tag / targetui.js — GvG-style Red Counter-Rotating Lock-On Reticle
 * ---------------------------------------------------------------------
 * Appended to data/js/window/battle/BattleUI. Read-only consumer of
 * globalThis.__lsTarget (runs via globalThis.BB_HUD_TICKS["cross-tag-target-ui"]).
 *
 * Visual design (procedural anti-aliased SDF RGBA Texture2D, zero bundle edits):
 *   - InnerRing: two bold opposing rounded-cap coral-red arcs + soft neon glow,
 *     rotating smoothly clockwise (+32 deg/s).
 *   - OuterRing: two thin opposing arcs + two short thick pill ticks + two
 *     top/bottom micro arcs with crisp gaps, counter-rotating (-48 deg/s).
 *   - Snap-in animation on lock/cycle: scale 1.48x -> 1.0x over 160ms with a
 *     brief bright coral-white peak.
 *   - Hold-Tab cancel feedback: smoothly shrinks & fades as cancelProgress -> 1.
 * ===================================================================== */
(function () {
  "use strict";

  var G = globalThis;
  var CS = null, IsNull = null;
  try { CS = csharp_1; IsNull = CSharpDefine_1.IsNull; } catch (e) { }
  if (!CS) { try { CS = require("csharp"); } catch (e) { CS = null; } }
  if (!IsNull) IsNull = function (o) { return o === null || o === undefined; };
  var UE = CS ? CS.UnityEngine : null;
  var UGUI = UE ? UE.UI : null;
  var PU = null;
  try { PU = G.puerts || require("puerts"); } catch (e) { PU = null; }
  function typeOf(x) {
    try { if (PU && PU.$typeof) return PU.$typeof(x); } catch (e) { }
    try { return $typeof(x); } catch (e) { }
    return null;
  }

  var LOGP = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squadui.log"; } catch (e0) { }
    try { var pd = CS && CS.UnityEngine && CS.UnityEngine.Application && CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squadui.log"; } catch (e1) { }
    return "@ROOT@/local_only/squadui.log";
  })();
  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " [targetui] " + m + "\n"); } catch (e) { }
  }
  var S = {
    ui: null,
    root: null,
    rootRt: null,
    parentRt: null,
    innerImg: null,
    innerRt: null,
    outerImg: null,
    outerRt: null,
    texInner: null,
    texOuter: null,
    angleIn: 0,
    angleOut: 0,
    lastMs: 0,
    shownSaid: 0,
    err: {},
    ready: false
  };
  function oops(stage, e) {
    if (S.err[stage]) return;
    S.err[stage] = 1;
    log("fail stage=" + stage + " e=" + String((e && (e.stack || e.message || e)) || e));
  }

  var TEX_SIZE = 128;          // crisp with bilinear filtering; fast one-time SDF bake
  var BASE_SIZE_1080P = 158;   // bold readable GvG reticle size at 1080p
  var SPEED_INNER_DEG = 32;    // clockwise (negative Z in Unity 2D)
  var SPEED_OUTER_DEG = -48;   // counter-clockwise (positive Z in Unity 2D)
  var SNAP_MS = 160;
  var DEG2RAD = Math.PI / 180;

  function V2(x, y) { return new UE.Vector2(x, y); }
  function V3(x, y, z) { return new UE.Vector3(x, y, z); }

  function sdArc(px, py, radius, halfThick, centerDeg, halfSpanDeg) {
    var rad = centerDeg * DEG2RAD;
    var ca = Math.cos(rad), sa = Math.sin(rad);
    var rx = px * ca + py * sa;
    var ry = Math.abs(-px * sa + py * ca);
    var hs = halfSpanDeg * DEG2RAD;
    var scx = Math.cos(hs), scy = Math.sin(hs);
    if (rx * scy - ry * scx > 0) {
      return Math.abs(Math.sqrt(rx * rx + ry * ry) - radius) - halfThick;
    }
    var dx = rx - radius * scx;
    var dy = ry - radius * scy;
    return Math.sqrt(dx * dx + dy * dy) - halfThick;
  }

  function buildLayerTexture(drawFn) {
    var tex = new UE.Texture2D(TEX_SIZE, TEX_SIZE);
    try { tex.wrapMode = UE.TextureWrapMode.Clamp; } catch (eW) { }
    try { tex.filterMode = UE.FilterMode.Bilinear; } catch (eF) { }
    var empty = new UE.Color(0, 0, 0, 0);
    var aa = 2.0 / TEX_SIZE;
    var aaSpan = aa * 1.35;
    for (var iy = 0; iy < TEX_SIZE; iy++) {
      var y = (iy + 0.5) * 2.0 / TEX_SIZE - 1.0;
      for (var ix = 0; ix < TEX_SIZE; ix++) {
        var x = (ix + 0.5) * 2.0 / TEX_SIZE - 1.0;
        var d = drawFn(x, y);
        if (d > 0.22) {
          tex.SetPixel(ix, iy, empty);
          continue;
        }
        var core = Math.max(0, Math.min(1, (0 - d) / aaSpan + 0.5));
        var glow = d > 0 ? Math.exp(-d * 22.0) * 0.36 : 0;
        var a = Math.min(1, core * 0.96 + glow);
        if (a < 0.008) {
          tex.SetPixel(ix, iy, empty);
          continue;
        }
        /* Bake pure white alpha SDF so RawImage.color smoothly tints coral-red -> flash white */
        tex.SetPixel(ix, iy, new UE.Color(1.0, 1.0, 1.0, a));
      }
    }
    tex.Apply();
    return tex;
  }

  function innerSdf(x, y) {
    var a1 = sdArc(x, y, 0.57, 0.056, 132, 54);
    var a2 = sdArc(x, y, 0.57, 0.056, 312, 54);
    return a1 < a2 ? a1 : a2;
  }

  function outerSdf(x, y) {
    var d = sdArc(x, y, 0.78, 0.022, 165, 42);
    var d2 = sdArc(x, y, 0.78, 0.022, 345, 42);
    if (d2 < d) d = d2;
    var t1 = sdArc(x, y, 0.78, 0.036, 48, 10);
    if (t1 < d) d = t1;
    var t2 = sdArc(x, y, 0.78, 0.036, 228, 10);
    if (t2 < d) d = t2;
    var m1 = sdArc(x, y, 0.78, 0.020, 92, 16);
    if (m1 < d) d = m1;
    var m2 = sdArc(x, y, 0.78, 0.020, 272, 16);
    if (m2 < d) d = m2;
    return d;
  }

  function makeNode(name, parent) {
    var go = new UE.GameObject(name);
    var rt = go.AddComponent(typeOf(UE.RectTransform));
    try { go.layer = parent.gameObject.layer; } catch (e) { }
    rt.SetParent(parent, false);
    rt.localScale = V3(1, 1, 1);
    return rt;
  }

  function ensureReticle(ui) {
    if (!ui || IsNull(ui)) return false;
    if (S.ready && S.ui === ui && S.root && !IsNull(S.root)) return true;

    try {
      var uiRt = null;
      try { if (ui.CsObj && !IsNull(ui.CsObj)) uiRt = ui.CsObj.transform; } catch (eC) { }
      if (!uiRt || IsNull(uiRt)) { try { uiRt = ui.transform; } catch (eT) { } }
      if (!uiRt || IsNull(uiRt)) { oops("no-parent", "ui.CsObj.transform missing"); return false; }
      /* Reuse textures across BattleUI rebuilds */
      if (!S.texInner || IsNull(S.texInner)) S.texInner = buildLayerTexture(innerSdf);
      if (!S.texOuter || IsNull(S.texOuter)) S.texOuter = buildLayerTexture(outerSdf);

      var rootRt = makeNode("CrossTagTargetReticle", uiRt);
      /* Keep reticle behind HUD buttons / modals so menus always stay readable */
      try { rootRt.SetAsFirstSibling(); } catch (eS) { }
      rootRt.anchorMin = V2(0, 0);
      rootRt.anchorMax = V2(0, 0);
      rootRt.pivot = V2(0.5, 0.5);
      rootRt.sizeDelta = V2(BASE_SIZE_1080P, BASE_SIZE_1080P);
      rootRt.anchoredPosition = V2(-1000, -1000);

      var outRt = makeNode("OuterRing", rootRt);
      outRt.anchorMin = V2(0, 0);
      outRt.anchorMax = V2(1, 1);
      outRt.offsetMin = V2(0, 0);
      outRt.offsetMax = V2(0, 0);
      outRt.pivot = V2(0.5, 0.5);
      var outImg = outRt.gameObject.AddComponent(typeOf(UGUI.RawImage));
      outImg.texture = S.texOuter;
      outImg.raycastTarget = false;
      outImg.color = new UE.Color(1, 1, 1, 0.92);

      var inRt = makeNode("InnerRing", rootRt);
      inRt.anchorMin = V2(0, 0);
      inRt.anchorMax = V2(1, 1);
      inRt.offsetMin = V2(0, 0);
      inRt.offsetMax = V2(0, 0);
      inRt.pivot = V2(0.5, 0.5);
      var inImg = inRt.gameObject.AddComponent(typeOf(UGUI.RawImage));
      inImg.texture = S.texInner;
      inImg.raycastTarget = false;
      inImg.color = new UE.Color(1, 1, 1, 0.96);

      rootRt.gameObject.SetActive(false);

      S.ui = ui;
      S.parentRt = uiRt;
      S.root = rootRt.gameObject;
      S.rootRt = rootRt;
      S.innerImg = inImg;
      S.innerRt = inRt;
      S.outerImg = outImg;
      S.outerRt = outRt;
      S.ready = true;
      log("reticle ready tex=" + TEX_SIZE + "x" + TEX_SIZE);
      return true;
    } catch (e) {
      oops("mount", e);
      return false;
    }
  }

  function nowMs() {
    try {
      if (UE && UE.Time && typeof UE.Time.realtimeSinceStartup === "number") {
        return UE.Time.realtimeSinceStartup * 1000;
      }
    } catch (e) { }
    return Date.now();
  }

  function resolveWorldCamera() {
    try { if (UE && UE.Camera && UE.Camera.main && !IsNull(UE.Camera.main)) return UE.Camera.main; } catch (e0) { }
    try {
      var bt = CS.GamePlay && CS.GamePlay.BattleBase && CS.GamePlay.BattleBase.Cur;
      if (bt && bt.BattleCamera && !IsNull(bt.BattleCamera)) return bt.BattleCamera;
    } catch (e1) { }
    return null;
  }

  function tick(ui, dt) {
    try {
      var T = G.__lsTarget;
      if (!T || typeof T.hasMark !== "function" || !T.hasMark()) {
        if (S.root && !IsNull(S.root) && S.root.activeSelf) S.root.SetActive(false);
        S.lastMs = nowMs();
        return;
      }
      if (!ensureReticle(ui)) return;

      var pos = T.getPos();
      var cam = resolveWorldCamera();
      if (!pos || !cam || IsNull(cam)) {
        if (S.root.activeSelf) S.root.SetActive(false);
        return;
      }

      var vp = cam.WorldToViewportPoint(V3(pos.x, pos.y, 0));
      if (!vp || vp.z < 0 || !isFinite(vp.x) || !isFinite(vp.y)) {
        if (S.root.activeSelf) S.root.SetActive(false);
        return;
      }

      var rect = S.parentRt.rect;
      var rw = rect ? rect.width : 1920;
      var rh = rect ? rect.height : 1080;
      if (!(rw > 10 && rh > 10)) { rw = 1920; rh = 1080; }

      var px = vp.x * rw;
      var py = vp.y * rh;
      /* Hide if well off-screen */
      if (px < -120 || px > rw + 120 || py < -120 || py > rh + 120) {
        if (S.root.activeSelf) S.root.SetActive(false);
        return;
      }

      var clk = nowMs();
      var stepSec = S.lastMs > 0 ? Math.min(0.1, Math.max(0, (clk - S.lastMs) / 1000)) : 0.016;
      S.lastMs = clk;

      /* Counter-rotating GvG rings */
      S.angleIn = (S.angleIn - SPEED_INNER_DEG * stepSec) % 360;
      S.angleOut = (S.angleOut - SPEED_OUTER_DEG * stepSec) % 360;

      /* Base scale matches canvas height cleanly */
      var baseSz = Math.max(110, Math.min(220, BASE_SIZE_1080P * (rh / 1080)));

      /* Snappy lock/switch pop (1.48x -> 1.0x cubic ease-out over 160ms) */
      var snapAge = T.getSnapAge ? T.getSnapAge() : 9999;
      var snapScale = 1;
      var flash = 0;
      if (snapAge < SNAP_MS) {
        var u = Math.max(0, Math.min(1, snapAge / SNAP_MS));
        var inv = 1 - u;
        var ease = inv * inv * inv;
        snapScale = 1 + 0.48 * ease;
        flash = ease;
      }

      /* Hold-Tab cancel shrink & fade feedback */
      var cancelP = T.getCancelProgress ? T.getCancelProgress() : 0;
      var cancelScale = 1 - 0.28 * cancelP;
      var cancelAlpha = 1 - 0.55 * cancelP;

      /* Subtle alive breathing pulse */
      var breathe = 1 + 0.025 * Math.sin(clk * 0.006);
      var finalScale = snapScale * cancelScale * breathe;

      S.rootRt.sizeDelta = V2(baseSz, baseSz);
      S.rootRt.anchoredPosition = V2(px, py);
      S.rootRt.localScale = V3(finalScale, finalScale, 1);
      S.innerRt.localEulerAngles = V3(0, 0, S.angleIn);
      S.outerRt.localEulerAngles = V3(0, 0, S.angleOut);

      /* Vivid GvG coral-red (#FF4856) with hot white-coral flash peak on lock/cycle */
      var fg = 0.28 + 0.56 * flash;
      var fb = 0.34 + 0.52 * flash;
      S.innerImg.color = new UE.Color(1.0, fg, fb, 0.96 * cancelAlpha);
      S.outerImg.color = new UE.Color(1.0, Math.min(1, fg + 0.04), Math.min(1, fb + 0.04), 0.90 * cancelAlpha);

      if (!S.root.activeSelf) {
        S.root.SetActive(true);
        if (!S.shownSaid) {
          S.shownSaid = 1;
          log("reticle show pos=" + pos.x.toFixed(2) + "," + pos.y.toFixed(2) +
              " vp=" + vp.x.toFixed(3) + "," + vp.y.toFixed(3) +
              " canvas=" + rw.toFixed(0) + "x" + rh.toFixed(0) +
              " sz=" + baseSz.toFixed(0));
        }
      }
    } catch (e) {
      oops("tick", e);
    }
  }

  try {
    var HT = G.BB_HUD_TICKS = G.BB_HUD_TICKS || {};
    if (!HT["cross-tag-target-ui"]) {
      HT["cross-tag-target-ui"] = tick;
      log("hook: BB_HUD_TICKS[cross-tag-target-ui] registered");
    }
  } catch (e) {
    oops("register", e);
  }
})();
