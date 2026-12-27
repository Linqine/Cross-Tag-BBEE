/* =====================================================================
 * cross-tag / targetui.js — GvG-style Red Counter-Rotating Lock-On Reticle
 * ---------------------------------------------------------------------
 * Appended to data/js/window/battle/BattleUI. Read-only consumer of
 * globalThis.__lsTarget (runs via globalThis.BB_HUD_TICKS["cross-tag-target-ui"]).
 *
 * Visual design (procedural anti-aliased SDF RGBA Texture2D, zero bundle edits):
 *   - MainRing: faithful stepped GvG notched caliper frame + two bold opposing
 *     rounded-cap inner arcs + recessed notch bars, rotating smoothly clockwise.
 *   - PillRing: two glowing outer rounded pills centered inside the two U-notches,
 *     co-rotating with subtle GvG pulse and lock-on expansion snap.
 *   - Snap-in animation on lock/cycle: scale 1.45x -> 1.0x over 160ms with a
 *     brief bright coral-white peak.
 *   - Hold-E cancel feedback: smoothly shrinks & fades as cancelProgress -> 1.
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
  var CFG_PATH = (function () {
    try { var r = "@ROOT@"; if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad_select.json"; } catch (e0) { }
    try { var pd = CS && CS.UnityEngine && CS.UnityEngine.Application && CS.UnityEngine.Application.persistentDataPath; if (pd) return String(pd).replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad_select.json"; } catch (e1) { }
    return "@ROOT@/local_only/squad_select.json";
  })();
  var __cfgHydrated = 0;
  function hydrateUiCfg() {
    if (__cfgHydrated) return;
    __cfgHydrated = 1;
    try {
      var IO = CS && CS.System && CS.System.IO;
      if (IO && IO.File && IO.File.Exists && IO.File.Exists(CFG_PATH)) {
        var o = JSON.parse(String(IO.File.ReadAllText(CFG_PATH) || "{}"));
        if (o && typeof o === "object") {
          if (!G.__lsSquadOptsCache) G.__lsSquadOptsCache = {};
          var c = G.__lsSquadOptsCache;
          if (c.lockOpacity === undefined && o.lockOpacity !== undefined) c.lockOpacity = String(o.lockOpacity);
          if (c.lockScale === undefined && o.lockScale !== undefined) c.lockScale = String(o.lockScale);
          if (c.lockStyle === undefined && o.lockStyle !== undefined) c.lockStyle = String(o.lockStyle).trim();
        }
      }
    } catch (eHyd) { }
  }
  function readLockOpacity() {
    try {
      hydrateUiCfg();
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockOpacity !== undefined) {
        var nv = Number(cache.lockOpacity);
        if (isFinite(nv)) return Math.max(0, Math.min(1, nv / 100));
      }
    } catch (eOp) { }
    return 1.0;
  }
  function readLockScale() {
    try {
      hydrateUiCfg();
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockScale !== undefined) {
        var nv = Number(cache.lockScale);
        if (isFinite(nv)) return Math.max(0.5, Math.min(1.5, nv / 100));
      }
    } catch (eSc) { }
    return 1.0;
  }
  function readLockStyle() {
    try {
      hydrateUiCfg();
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockStyle !== undefined) {
        var s = String(cache.lockStyle).trim();
        if (s === "tri_up" || s === "tri_down" || s === "starwing") return s;
      }
    } catch (eSt) { }
    return "starwing";
  }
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
    texGreenInner: null,
    texGreenOuter: null,
    texYellow: null,
    texTriangle: null,
    texEmpty: null,
    curKey: "",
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

  var TEX_SIZE = 192;          // razor-sharp at 1080p/1440p with fast radial-band skip
  var BASE_SIZE_1080P = 166;   // bold readable GvG reticle size at 1080p
  var TRI_BASE_SIZE_1080P = 54; // clean crisp indicator triangle size at 1080p
  var SPEED_ROT_DEG = 0;         // static diagonal angle matching reference (no idle rotation)
  var SDF_SCALE = 0.84;        // keeps outer glow inside texture bounds without clipping
  var SNAP_MS = 160;
  var DEG2RAD = Math.PI / 180;

  function V2(x, y) { return new UE.Vector2(x, y); }
  function V3(x, y, z) { return new UE.Vector3(x, y, z); }

  function sdSeg(px, py, ax, ay, bx, by) {
    var pax = px - ax, pay = py - ay;
    var bax = bx - ax, bay = by - ay;
    var denom = bax * bax + bay * bay + 1e-12;
    var h = (pax * bax + pay * bay) / denom;
    if (h < 0) h = 0;
    else if (h > 1) h = 1;
    var dx = pax - bax * h, dy = pay - bay * h;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function pt(r, deg) {
    var a = deg * DEG2RAD;
    return [r * Math.cos(a), r * Math.sin(a)];
  }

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

  function buildLayerTexture(drawFn, minRad, label) {
    var rMin = (minRad === undefined || minRad === null) ? 0.44 : minRad;
    var tex = null;
    try {
      tex = new UE.Texture2D(TEX_SIZE, TEX_SIZE, UE.TextureFormat.RGBA32, false);
    } catch (eFmt) {
      tex = new UE.Texture2D(TEX_SIZE, TEX_SIZE);
    }
    try { tex.wrapMode = UE.TextureWrapMode.Clamp; } catch (eW) { }
    try { tex.filterMode = UE.FilterMode.Bilinear; } catch (eF) { }
    var aa = 2.0 / TEX_SIZE;
    var aaSpan = aa * 1.25;
    var nPx = TEX_SIZE * TEX_SIZE;
    var buf = new Uint8Array(nPx * 4);
    for (var iy = 0; iy < TEX_SIZE; iy++) {
      var y = (iy + 0.5) * 2.0 / TEX_SIZE - 1.0;
      var rowOff = iy * TEX_SIZE * 4;
      for (var ix = 0; ix < TEX_SIZE; ix++) {
        var x = (ix + 0.5) * 2.0 / TEX_SIZE - 1.0;
        var rad = Math.sqrt(x * x + y * y);
        if (rad < rMin || rad > 1.0) continue;
        var d = drawFn(x, y);
        if (d > 0.18) continue;
        var core = Math.max(0, Math.min(1, (0 - d) / aaSpan + 0.5));
        var glow = d > 0 ? Math.exp(-d * 28.0) * 0.25 : 0;
        var a = Math.min(1, core * 0.96 + glow);
        if (a < 0.008) continue;
        var oi = rowOff + ix * 4;
        /* Bake pure white alpha SDF so RawImage.color smoothly tints coral-red -> flash white */
        buf[oi] = 255;
        buf[oi + 1] = 255;
        buf[oi + 2] = 255;
        buf[oi + 3] = (a * 255 + 0.5) | 0;
      }
    }
    var uploaded = false;
    try {
      if (typeof tex.LoadRawTextureData === "function") {
        tex.LoadRawTextureData(buf);
        uploaded = true;
      }
    } catch (eRaw1) { uploaded = false; }
    if (!uploaded) {
      var empty = new UE.Color(0, 0, 0, 0);
      for (var fy = 0; fy < TEX_SIZE; fy++) {
        var fRow = fy * TEX_SIZE * 4;
        for (var fx = 0; fx < TEX_SIZE; fx++) {
          var fa = buf[fRow + fx * 4 + 3];
          if (fa === 0) tex.SetPixel(fx, fy, empty);
          else tex.SetPixel(fx, fy, new UE.Color(1.0, 1.0, 1.0, fa / 255.0));
        }
      }
    }
    try { tex.Apply(false, true); } catch (eAp) { tex.Apply(); }
    if (label && !S["__texLogged_" + label]) {
      S["__texLogged_" + label] = 1;
      log("tex built name=" + label + " sz=" + TEX_SIZE + " bulk=" + (uploaded ? 1 : 0));
    }
    return tex;
  }

  function warmOneTexture() {
    try {
      if (!S.texInner || IsNull(S.texInner)) { S.texInner = buildLayerTexture(mainSdf, 0.44, "inner"); return true; }
      if (!S.texOuter || IsNull(S.texOuter)) { S.texOuter = buildLayerTexture(pillSdf, 0.44, "outer"); return true; }
      if (!S.texGreenInner || IsNull(S.texGreenInner)) { S.texGreenInner = buildLayerTexture(greenMainSdf, 0.44, "gInner"); return true; }
      if (!S.texGreenOuter || IsNull(S.texGreenOuter)) { S.texGreenOuter = buildLayerTexture(greenPillSdf, 0.44, "gOuter"); return true; }
      if (!S.texYellow || IsNull(S.texYellow)) { S.texYellow = buildLayerTexture(yellowSdf, 0.0, "yellow"); return true; }
      if (!S.texTriangle || IsNull(S.texTriangle)) { S.texTriangle = buildLayerTexture(triUpSdf, 0.0, "tri"); return true; }
    } catch (eWarm) { oops("warm", eWarm); }
    return false;
  }

  function smin(a, b, k) {
    if (k <= 0) return a < b ? a : b;
    var h = (k - Math.abs(a - b)) / k;
    if (h < 0) h = 0;
    return (a < b ? a : b) - h * h * k * 0.25;
  }

  /* Smooth-filleted polar-measured GvG reticle (v6):
   * - Two bold opposing rounded-cap inner arcs (128° each, centered at 135° / 315°)
   * - Outer caliper frame: 3 thin arcs per half (25° wing - 18.5° gap - 60° center - 18.5° gap - 25° wing)
   * - U-notches (c ± 15° -> 16.5° slight bevel) blended with SDF smin fillets so corners flow smoothly */
  function mainSdf(x, y) {
    var RO = 0.990 * SDF_SCALE;
    var RI = 0.805 * SDF_SCALE;
    var HW_INNER = 0.070 * SDF_SCALE;
    var HW_THIN = 0.019 * SDF_SCALE;
    var HW_TAB = 0.030 * SDF_SCALE;
    var d = sdArc(x, y, 0.790 * SDF_SCALE, HW_INNER, 135.0, 64.0);
    var d2 = sdArc(x, y, 0.790 * SDF_SCALE, HW_INNER, 315.0, 64.0);
    if (d2 < d) d = d2;

    var centers = [45.0, 225.0];
    for (var ci = 0; ci < centers.length; ci++) {
      var c = centers[ci];
      var dn = sdArc(x, y, RI, HW_TAB, c, 15.0);
      for (var si = 0; si < 2; si++) {
        var sgn = si === 0 ? -1.0 : 1.0;
        var pa = pt(RI, c + sgn * 15.0);
        var pb = pt(RO, c + sgn * 16.5);
        var wall = sdSeg(x, y, pa[0], pa[1], pb[0], pb[1]) - HW_THIN;
        var wing = sdArc(x, y, RO, HW_THIN, c + sgn * 29.0, 12.5);
        dn = smin(dn, wall, 0.022 * SDF_SCALE);
        dn = smin(dn, wing, 0.016 * SDF_SCALE);
      }
      if (dn < d) d = dn;
      var mid = sdArc(x, y, RO, HW_THIN, c + 90.0, 30.0);
      if (mid < d) d = mid;
    }
    return d;
  }

  /* Two bold glowing rounded pills centered inside the two ±15° U-notches */
  function pillSdf(x, y) {
    var RO = 0.990 * SDF_SCALE;
    var HW = 0.043 * SDF_SCALE;
    var p1 = sdArc(x, y, RO, HW, 45.0, 7.5);
    var p2 = sdArc(x, y, RO, HW, 225.0, 7.5);
    return p1 < p2 ? p1 : p2;
  }

  /* Green Lock (GvG far / steep pitch reticle, polar-measured from reference):
   * - Continuous thin outer circle with two opposing INWARD stepped U-notches (at 45° / 225°)
   * - Bold flat-bottomed inner bar, smooth smin corner fillets, no heavy double inner arcs */
  function greenMainSdf(x, y) {
    var RO = 0.990 * SDF_SCALE;
    var RI = 0.818 * SDF_SCALE;
    var HW_OUT = 0.028 * SDF_SCALE;
    var HW_IN = 0.058 * SDF_SCALE;
    var HW_WALL = 0.028 * SDF_SCALE;
    var d = sdArc(x, y, RO, HW_OUT, 135.0, 72.5);
    var d2 = sdArc(x, y, RO, HW_OUT, 315.0, 72.5);
    if (d2 < d) d = d2;

    var centers = [45.0, 225.0];
    for (var ci = 0; ci < centers.length; ci++) {
      var c = centers[ci];
      var dn = sdArc(x, y, RI, HW_IN, c, 11.8);
      for (var si = 0; si < 2; si++) {
        var sgn = si === 0 ? -1.0 : 1.0;
        var pa = pt(RI, c + sgn * 15.0);
        var pb = pt(RO, c + sgn * 16.5);
        var wall = sdSeg(x, y, pa[0], pa[1], pb[0], pb[1]) - HW_WALL;
        dn = smin(dn, wall, 0.018 * SDF_SCALE);
      }
      d = smin(d, dn, 0.018 * SDF_SCALE);
    }
    return d;
  }

  /* Short floating capsule bar aligned along the outer ring gap above each inward notch */
  function greenPillSdf(x, y) {
    var RP = 0.972 * SDF_SCALE;
    var HW = 0.048 * SDF_SCALE;
    var p1 = sdArc(x, y, RP, HW, 45.0, 5.6);
    var p2 = sdArc(x, y, RP, HW, 225.0, 5.6);
    return p1 < p2 ? p1 : p2;
  }

  /* Yellow Lock (GvG blocked / invulnerable / un-hittable reticle):
   * - Two thin open quarter-arc brackets (0..90° and 180..270°)
   * - Tilted diagonal I-beam crossbar (135° <-> 315°) with perpendicular rounded T-caps */
  function yellowSdf(x, y) {
    var R = 0.900 * SDF_SCALE;
    var HW_ARC = 0.027 * SDF_SCALE;
    var HW_BAR = 0.032 * SDF_SCALE;
    var HW_CAP = 0.028 * SDF_SCALE;
    var d = sdArc(x, y, R, HW_ARC, 45.0, 44.0);
    var d2 = sdArc(x, y, R, HW_ARC, 225.0, 44.0);
    if (d2 < d) d = d2;

    var len = 0.76 * SDF_SCALE;
    var capHalf = 0.145 * SDF_SCALE;
    var a1 = pt(len, 135.0);
    var a2 = pt(len, 315.0);
    var bar = sdSeg(x, y, a1[0], a1[1], a2[0], a2[1]) - HW_BAR;
    /* Perpendicular unit vector to 135° (cos=-s, sin=s) is 45° (cos=s, sin=s) */
    var invS = Math.SQRT1_2;
    var c1 = sdSeg(x, y, a1[0] - invS * capHalf, a1[1] - invS * capHalf, a1[0] + invS * capHalf, a1[1] + invS * capHalf) - HW_CAP;
    var c2 = sdSeg(x, y, a2[0] - invS * capHalf, a2[1] - invS * capHalf, a2[0] + invS * capHalf, a2[1] + invS * capHalf) - HW_CAP;
    var cross = smin(bar, c1, 0.026 * SDF_SCALE);
    cross = smin(cross, c2, 0.026 * SDF_SCALE);
    return cross < d ? cross : d;
  }

  /* Crisp rounded-corner upward equilateral triangle SDF (rotated 180° for tri_down) */
  function triUpSdf(x, y) {
    var r = 0.60;
    var k = Math.sqrt(3.0);
    var px = Math.abs(x);
    var py = y + 0.14;
    px -= r;
    py += r / k;
    if (px + k * py > 0.0) {
      var nx = (px - k * py) * 0.5;
      var ny = (-k * px - py) * 0.5;
      px = nx;
      py = ny;
    }
    var cl = Math.max(-2.0 * r, Math.min(0.0, px));
    px -= cl;
    var d = -Math.sqrt(px * px + py * py) * (py < 0 ? -1.0 : 1.0);
    return d - 0.055; // clean subtle corner bevel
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
      /* Reuse textures across BattleUI rebuilds (pre-warmed 1/frame while idle) */
      if (!S.texInner || IsNull(S.texInner)) S.texInner = buildLayerTexture(mainSdf, 0.44, "inner");
      if (!S.texOuter || IsNull(S.texOuter)) S.texOuter = buildLayerTexture(pillSdf, 0.44, "outer");
      if (!S.texGreenInner || IsNull(S.texGreenInner)) S.texGreenInner = buildLayerTexture(greenMainSdf, 0.44, "gInner");
      if (!S.texGreenOuter || IsNull(S.texGreenOuter)) S.texGreenOuter = buildLayerTexture(greenPillSdf, 0.44, "gOuter");
      if (!S.texYellow || IsNull(S.texYellow)) S.texYellow = buildLayerTexture(yellowSdf, 0.0, "yellow");
      if (!S.texTriangle || IsNull(S.texTriangle)) S.texTriangle = buildLayerTexture(triUpSdf, 0.0, "tri");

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
        warmOneTexture();
        S.lastMs = nowMs();
        return;
      }
      var opacityMul = readLockOpacity();
      if (opacityMul <= 0.001 || (typeof T.isUiHidden === "function" && T.isUiHidden())) {
        if (S.root && !IsNull(S.root) && S.root.activeSelf) S.root.SetActive(false);
        S.lastMs = nowMs();
        return;
      }
      if (!ensureReticle(ui)) return;

      var style = readLockStyle();
      var scaleMul = readLockScale();
      var bounds = (typeof T.getBounds === "function") ? T.getBounds() : null;
      var pos = bounds ? bounds.center : T.getPos();
      var cam = resolveWorldCamera();
      if (!pos || !cam || IsNull(cam)) {
        if (S.root.activeSelf) S.root.SetActive(false);
        return;
      }

      var anchorWorld = pos;
      if (style === "tri_up" && bounds && bounds.bottom) anchorWorld = bounds.bottom;
      else if (style === "tri_down" && bounds && bounds.top) anchorWorld = bounds.top;

      var vz = (anchorWorld && isFinite(anchorWorld.z)) ? anchorWorld.z : (pos && isFinite(pos.z) ? pos.z : 0);
      var vp = cam.WorldToViewportPoint(V3(anchorWorld.x, anchorWorld.y, vz));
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

      /* Resolve current lock state: red (close & clear) / green (far or steep angle) / yellow (invuln or wall-blocked) */
      var mode = (typeof T.getLockColor === "function") ? T.getLockColor() : "red";
      if (mode !== "green" && mode !== "yellow") mode = "red";
      var key = style + ":" + mode;
      if (S.curKey !== key) {
        S.curKey = key;
        if (style === "tri_up" || style === "tri_down") {
          S.innerImg.texture = S.texTriangle;
          S.outerImg.gameObject.SetActive(false);
        } else if (mode === "green") {
          S.innerImg.texture = S.texGreenInner;
          S.outerImg.texture = S.texGreenOuter;
          S.outerImg.gameObject.SetActive(true);
        } else if (mode === "yellow") {
          S.innerImg.texture = S.texYellow;
          S.outerImg.gameObject.SetActive(false);
        } else {
          S.innerImg.texture = S.texInner;
          S.outerImg.texture = S.texOuter;
          S.outerImg.gameObject.SetActive(true);
        }
      }

      var isTri = (style === "tri_up" || style === "tri_down");

      /* Base scale matches canvas height and user lockScale (50%..150%) cleanly */
      var rhRatio = rh / 1080;
      var baseSz = isTri
        ? (Math.max(36, Math.min(84, TRI_BASE_SIZE_1080P * rhRatio)) * scaleMul)
        : (Math.max(118, Math.min(240, BASE_SIZE_1080P * rhRatio)) * scaleMul);

      /* Snappy lock/switch pop (1.45x -> 1.0x over 160ms) + crisp state-switch micro-pop */
      var snapAge = T.getSnapAge ? T.getSnapAge() : 9999;
      var chgAge = T.getStateChangeAge ? T.getStateChangeAge() : 9999;
      var snapScale = 1;
      var flash = 0;
      if (snapAge < SNAP_MS) {
        var u = Math.max(0, Math.min(1, snapAge / SNAP_MS));
        var inv = 1 - u;
        var ease = inv * inv * inv;
        snapScale = 1 + 0.45 * ease;
        flash = ease;
      } else if (chgAge < 120) {
        var u2 = Math.max(0, Math.min(1, chgAge / 120));
        var inv2 = 1 - u2;
        var ease2 = inv2 * inv2;
        snapScale = 1 + 0.16 * ease2;
        flash = 0.65 * ease2;
      }

      /* Hold-E cancel shrink & fade feedback */
      var cancelP = T.getCancelProgress ? T.getCancelProgress() : 0;
      var cancelScale = 1 - 0.28 * cancelP;
      var cancelAlpha = 1 - 0.55 * cancelP;

      /* Steady reticle in high-speed combat: only snap-in/state-change pop & hold-cancel feedback */
      var finalScale = snapScale * cancelScale;
      var pillScale = 1 + 0.04 * flash;

      var drawX = px;
      var drawY = py;
      if (isTri) {
        var gap = (18 * rhRatio) + baseSz * 0.46;
        if (style === "tri_up") drawY = py - gap;
        else drawY = py + gap;
      }

      S.rootRt.sizeDelta = V2(baseSz, baseSz);
      S.rootRt.anchoredPosition = V2(drawX, drawY);
      S.rootRt.localScale = V3(finalScale, finalScale, 1);
      var rotZ = isTri ? (style === "tri_down" ? 180 : 0) : 0;
      S.innerRt.localEulerAngles = V3(0, 0, rotZ);
      S.outerRt.localEulerAngles = V3(0, 0, rotZ);
      S.outerRt.localScale = V3(pillScale, pillScale, 1);

      /* Tint pure-white alpha SDF according to active GvG lock state */
      var alphaMul = cancelAlpha * opacityMul;
      var cr = 1.0, cg = 0.28, cb = 0.34;
      if (mode === "green") {
        cr = 0.32; cg = 1.0; cb = 0.04;
      } else if (mode === "yellow") {
        cr = 1.0; cg = 0.89; cb = 0.24;
      }
      var fr = cr + (1.0 - cr) * 0.65 * flash;
      var fg = cg + (1.0 - cg) * 0.65 * flash;
      var fb = cb + (1.0 - cb) * 0.65 * flash;
      S.innerImg.color = new UE.Color(fr, fg, fb, 0.96 * alphaMul);
      if (!isTri && mode !== "yellow") {
        S.outerImg.color = new UE.Color(Math.min(1, fr + 0.03), Math.min(1, fg + 0.03), Math.min(1, fb + 0.03), 0.96 * alphaMul);
      }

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
