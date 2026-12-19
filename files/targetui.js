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
  function readLockOpacity() {
    try {
      var cache = G.__lsSquadOptsCache;
      if (cache && cache.lockOpacity !== undefined) {
        var nv = Number(cache.lockOpacity);
        if (isFinite(nv)) return Math.max(0, Math.min(1, nv / 100));
      }
      if (!__cfgHydrated) {
        __cfgHydrated = 1;
        var IO = CS && CS.System && CS.System.IO;
        if (IO && IO.File && IO.File.Exists && IO.File.Exists(CFG_PATH)) {
          var o = JSON.parse(String(IO.File.ReadAllText(CFG_PATH) || "{}"));
          if (o && o.lockOpacity !== undefined) {
            if (!G.__lsSquadOptsCache) G.__lsSquadOptsCache = {};
            G.__lsSquadOptsCache.lockOpacity = String(o.lockOpacity);
            var nv2 = Number(o.lockOpacity);
            if (isFinite(nv2)) return Math.max(0, Math.min(1, nv2 / 100));
          }
        }
      }
    } catch (eOp) { }
    return 1.0;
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
  var SPEED_ROT_DEG = 34;      // clockwise cohesive rotation (negative Z in Unity 2D)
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

  function buildLayerTexture(drawFn) {
    var tex = new UE.Texture2D(TEX_SIZE, TEX_SIZE);
    try { tex.wrapMode = UE.TextureWrapMode.Clamp; } catch (eW) { }
    try { tex.filterMode = UE.FilterMode.Bilinear; } catch (eF) { }
    var empty = new UE.Color(0, 0, 0, 0);
    var aa = 2.0 / TEX_SIZE;
    var aaSpan = aa * 1.25;
    for (var iy = 0; iy < TEX_SIZE; iy++) {
      var y = (iy + 0.5) * 2.0 / TEX_SIZE - 1.0;
      for (var ix = 0; ix < TEX_SIZE; ix++) {
        var x = (ix + 0.5) * 2.0 / TEX_SIZE - 1.0;
        var rad = Math.sqrt(x * x + y * y);
        if (rad < 0.44 || rad > 1.0) {
          tex.SetPixel(ix, iy, empty);
          continue;
        }
        var d = drawFn(x, y);
        if (d > 0.18) {
          tex.SetPixel(ix, iy, empty);
          continue;
        }
        var core = Math.max(0, Math.min(1, (0 - d) / aaSpan + 0.5));
        var glow = d > 0 ? Math.exp(-d * 28.0) * 0.25 : 0;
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
      if (!S.texInner || IsNull(S.texInner)) S.texInner = buildLayerTexture(mainSdf);
      if (!S.texOuter || IsNull(S.texOuter)) S.texOuter = buildLayerTexture(pillSdf);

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
      var opacityMul = readLockOpacity();
      if (opacityMul <= 0.001) {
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

      /* Cohesive clockwise GvG rotation (pills stay locked inside the two U-notches) */
      S.angleIn = (S.angleIn - SPEED_ROT_DEG * stepSec) % 360;

      /* Base scale matches canvas height cleanly */
      var baseSz = Math.max(118, Math.min(240, BASE_SIZE_1080P * (rh / 1080)));

      /* Snappy lock/switch pop (1.45x -> 1.0x cubic ease-out over 160ms) */
      var snapAge = T.getSnapAge ? T.getSnapAge() : 9999;
      var snapScale = 1;
      var flash = 0;
      if (snapAge < SNAP_MS) {
        var u = Math.max(0, Math.min(1, snapAge / SNAP_MS));
        var inv = 1 - u;
        var ease = inv * inv * inv;
        snapScale = 1 + 0.45 * ease;
        flash = ease;
      }

      /* Hold-E cancel shrink & fade feedback */
      var cancelP = T.getCancelProgress ? T.getCancelProgress() : 0;
      var cancelScale = 1 - 0.28 * cancelP;
      var cancelAlpha = 1 - 0.55 * cancelP;

      /* Subtle alive breathing pulse + pulsing outer notch pills (matches both reference frames) */
      var breathe = 1 + 0.022 * Math.sin(clk * 0.006);
      var finalScale = snapScale * cancelScale * breathe;
      var pillPulse = 0.52 + 0.48 * (0.5 + 0.5 * Math.sin(clk * 0.0052));
      var pillScale = 1 + 0.04 * flash;

      S.rootRt.sizeDelta = V2(baseSz, baseSz);
      S.rootRt.anchoredPosition = V2(px, py);
      S.rootRt.localScale = V3(finalScale, finalScale, 1);
      S.innerRt.localEulerAngles = V3(0, 0, S.angleIn);
      S.outerRt.localEulerAngles = V3(0, 0, S.angleIn);
      S.outerRt.localScale = V3(pillScale, pillScale, 1);

      /* Vivid GvG coral-red (#FF4856) with hot white-coral flash peak on lock/cycle */
      var fg = 0.28 + 0.56 * flash;
      var fb = 0.34 + 0.52 * flash;
      var alphaMul = cancelAlpha * opacityMul;
      S.innerImg.color = new UE.Color(1.0, fg, fb, 0.96 * alphaMul);
      S.outerImg.color = new UE.Color(1.0, Math.min(1, fg + 0.03), Math.min(1, fb + 0.03), (0.35 + 0.63 * Math.max(pillPulse, flash)) * alphaMul);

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
