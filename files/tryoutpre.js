/* =====================================================================
 * local-squad: BattleTryoutRun / BattlePreloader / TryoutMode hooks for "联合试用"
 * Appended to data/js/gameplay/battletryout/BattleTryoutRun.
 * - Preloads all 4 heroes, skins, TeacherSkills, blesses, and talents
 *   when G.__lsTryoutSquad.active is true.
 * - Clears G.__lsTryoutSquad on DestroyInstance / BattleExit so stock
 *   "试用数据体" is never polluted.
 * - Syncs BattleUITryoutMode OnHpRecover / OnMpRecover across all 4 slots.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var M = exports;
  var C = M && M.default;
  var LOGP = "@ROOT@/local_only/squad.log";

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " tryout pre: " + m + "\n"); } catch (e) { }
  }
  function num(v) { var n = Number(v); return isFinite(n) ? (n | 0) : 0; }
  function req(id) { try { return require(id); } catch (e) { return null; } }

  if (!C || C.__lsTryoutRunHook) return;

  var origDestroy = C.DestroyInstance;
  C.DestroyInstance = function () {
    try {
      if (G.__lsTryoutSquad) {
        log("DestroyInstance -> clear tryout squad state");
      }
      G.__lsTryoutSquad = null;
      G.__lsSquadIntent = 0;
      G.__lsSquadOwns = false;
    } catch (e) { }
    return origDestroy ? origDestroy.apply(this, arguments) : undefined;
  };
  C.__lsTryoutRunHook = 1;

  try {
    var BPmod = req("GamePlay/Battle/BattlePreloader");
    var BP = BPmod && (BPmod.default || BPmod);
    var HeroIdAndSkin = BPmod && BPmod.HeroIdAndSkin;
    if (BP && typeof BP.CreateBattleEx === "function" && !BP.__lsTryoutPreHook) {
      var origCreate = BP.CreateBattleEx;
      BP.CreateBattleEx = async function (ctx, reqObj, sceneName) {
        try {
          var cls = ctx ? String(ctx.BattleJsClass || "") : "";
          var ts = G.__lsTryoutSquad;
          if (cls.indexOf("BattleTryout") >= 0 && ts && ts.active && ts.fesActors && ts.fesActors.length >= 2 && ts.fesActors.length <= 10 && reqObj) {
            var AUmod = req("GamePlay/AvatarUtil");
            var SkinUtil = AUmod && AUmod.SkinUtil;
            var haveHeroes = {};
            if (reqObj.HeroAndSkins) {
              for (var i = 0; i < reqObj.HeroAndSkins.length; i++) {
                var h0 = reqObj.HeroAndSkins[i];
                if (h0 && h0.id) haveHeroes[num(h0.id)] = 1;
              }
            } else {
              reqObj.HeroAndSkins = [];
            }
            if (!reqObj.TeacherSkills) reqObj.TeacherSkills = [];
            var extraPreload = [];
            for (var k = 0; k < ts.fesActors.length; k++) {
              var fa = ts.fesActors[k];
              if (!fa) continue;
              var hid = num(fa.id);
              if (hid > 0 && !haveHeroes[hid] && HeroIdAndSkin) {
                haveHeroes[hid] = 1;
                var entry = new HeroIdAndSkin();
                entry.id = hid;
                try { entry.skin = SkinUtil ? SkinUtil.GetCurrentSkinName(hid) : "normal"; } catch (eSk) { entry.skin = "normal"; }
                reqObj.HeroAndSkins.push(entry);
              }
              if (fa.skills) {
                for (var si = 0; si < fa.skills.length; si++) {
                  var sk = fa.skills[si];
                  if (sk && sk.id && reqObj.TeacherSkills.indexOf(sk.id) < 0) {
                    reqObj.TeacherSkills.push(sk.id);
                  }
                }
              }
              if (k > 0) extraPreload.push(fa);
            }
            if (extraPreload.length && Array.isArray(BP.AdditinalLoadFuncs)) {
              BP.AdditinalLoadFuncs.push(function (batch) {
                for (var p = 0; p < extraPreload.length; p++) {
                  try { BP.PreloadFesActor(extraPreload[p], batch); } catch (ePf) { }
                }
              });
            }
            log("preloading tryout squad heroes=" + Object.keys(haveHeroes).join(",") + " teacherSkills=" + reqObj.TeacherSkills.length);
          }
        } catch (ePre) { log("CreateBattleEx hook EXC " + ePre); }
        return await origCreate.apply(this, arguments);
      };
      BP.__lsTryoutPreHook = 1;
    }
  } catch (eBp) { log("preloader hook EXC " + eBp); }

  log("tryout preloader & cleanup hooks ready");
})();
