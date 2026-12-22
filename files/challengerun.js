/* =====================================================================
 * cross-tag: Runtime / Preloader / Zero-Reward & Zero-Progress guards
 * for "联合意识挑战" (Squad Challenge).
 * Appended to:
 *   - data/js/gameplay/battlechanlenge/BattleChallengeRun
 *   - data/js/gameplay/battlechanlenge/BattleChallengeHandler
 *   - data/js/gameplay/battle/BattleChallenge
 *   - data/js/server/model/BattleChallenge
 * Guarantees:
 *   1) Preloads all 4 heroes, skins, TeacherSkills, potentials, blesses, talents.
 *   2) NEVER calls ApiBattleChallengeEnter or ApiBattleChallengeBalance (no rewards,
 *      no record/progress/quest/task/achievement/actor-usage modifications).
 *   3) Cleans up G.__lsChallengeSquad on DestroyInstance / BattleExit, keeping
 *      G.__lsChallengePickActive alive only when returning to Challenge Level/Actor UI.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var LOGP = "@ROOT@/local_only/squad.log";

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " challenge run: " + m + "\n"); } catch (e) { }
  }
  function num(v) { var n = Number(v); return isFinite(n) ? (n | 0) : 0; }
  function req(id) { try { return require(id); } catch (e) { return null; } }
  function isChallengeActive() { return !!(G.__lsChallengeSquad && G.__lsChallengeSquad.active); }

  function installPreloaderHook() {
    try {
      var BPmod = req("GamePlay/Battle/BattlePreloader");
      var BP = BPmod && (BPmod.default || BPmod);
      var HeroIdAndSkin = BPmod && BPmod.HeroIdAndSkin;
      if (BP && typeof BP.CreateBattleEx === "function" && !BP.__lsChPreHook) {
        var origCreate = BP.CreateBattleEx;
        BP.CreateBattleEx = async function (ctx, reqObj, sceneName) {
          try {
            var cls = ctx ? String(ctx.BattleJsClass || "") : "";
            var cs = G.__lsChallengeSquad;
            if (cls.indexOf("BattleChallenge") >= 0 && cs && cs.active && cs.fesActors && cs.fesActors.length >= 2 && cs.fesActors.length <= 10 && reqObj) {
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
              for (var k = 0; k < cs.fesActors.length; k++) {
                var fa = cs.fesActors[k];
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
              log("preloading challenge squad heroes=" + Object.keys(haveHeroes).join(",") + " teacherSkills=" + reqObj.TeacherSkills.length);
            }
          } catch (ePre) { log("CreateBattleEx hook EXC " + ePre); }
          return await origCreate.apply(this, arguments);
        };
        BP.__lsChPreHook = 1;
      }
    } catch (eBp) { }
  }

  function installHandlerHooks(BCH) {
    if (!BCH || BCH.__lsChHandlerHook) return;
    if (typeof BCH.RequestBattleChallengeEnter === "function") {
      var origEnter = BCH.RequestBattleChallengeEnter;
      BCH.RequestBattleChallengeEnter = async function () {
        if (isChallengeActive()) {
          log("skip RequestBattleChallengeEnter (zero-record mode)");
          return true;
        }
        return await origEnter.apply(this, arguments);
      };
    }
    if (typeof BCH.RequestBattleChallengeBalance === "function") {
      var origBal = BCH.RequestBattleChallengeBalance;
      BCH.RequestBattleChallengeBalance = async function () {
        if (isChallengeActive()) {
          log("skip RequestBattleChallengeBalance (zero-reward/zero-progress mode)");
          return null;
        }
        return await origBal.apply(this, arguments);
      };
    }
    BCH.__lsChHandlerHook = 1;
    log("hooked BattleChallengeHandler");
  }

  function installModelHooks(MBC) {
    if (!MBC || !MBC.prototype || MBC.prototype.__lsChModelHook) return;
    var SUmod = req("Server/ServerUtils");
    var SU = SUmod && SUmod.ServerUtils;
    if (typeof MBC.prototype.Enter === "function") {
      var origMEnt = MBC.prototype.Enter;
      MBC.prototype.Enter = function () {
        if (isChallengeActive()) {
          log("blocked ModelBattleChallenge.Enter");
          return SU ? SU.MakeRet(true, 0, "") : { success: true, code: 0, msg: "" };
        }
        return origMEnt.apply(this, arguments);
      };
    }
    if (typeof MBC.prototype.Balance === "function") {
      var origMBal = MBC.prototype.Balance;
      MBC.prototype.Balance = function () {
        if (isChallengeActive()) {
          log("blocked ModelBattleChallenge.Balance");
          return { ret: (SU ? SU.MakeRet(true, 0, "") : { success: true, code: 0, msg: "" }), resChg: { list: [] } };
        }
        return origMBal.apply(this, arguments);
      };
    }
    MBC.prototype.__lsChModelHook = 1;
    log("hooked ModelBattleChallenge safety net");
  }

  function installRunHooks(BCR) {
    if (!BCR || BCR.__lsChRunHook) return;
    var origDestroy = BCR.DestroyInstance;
    BCR.DestroyInstance = function () {
      try {
        if (G.__lsChallengeSquad) log("DestroyInstance -> clear challenge squad state");
        G.__lsChallengeSquad = null;
        G.__lsSquadIntent = 0;
        G.__lsSquadOwns = false;
      } catch (e) { }
      return origDestroy ? origDestroy.apply(this, arguments) : undefined;
    };

    var origQuit = BCR.QuitToLobby;
    if (typeof origQuit === "function") {
      BCR.QuitToLobby = async function () {
        var wasCh = isChallengeActive();
        var res = await origQuit.apply(this, arguments);
        try {
          if (wasCh) {
            var UIUmod = req("Core/UIUtil");
            var UIU = UIUmod && (UIUmod.default || UIUmod);
            var lvlWin = req("Window/BattleChallengeLevel")?.default;
            var fesWin = req("Window/BattleChallengeFesActor")?.default;
            var lvlWinM = req("Window/BattleChallengeLevel_Mobile")?.default;
            var fesWinM = req("Window/BattleChallengeFesActor_Mobile")?.default;
            var stayingInUi = false;
            try {
              stayingInUi = !!(UIU && UIU.FindWindow && (
                (lvlWin && UIU.FindWindow(lvlWin)) ||
                (fesWin && UIU.FindWindow(fesWin)) ||
                (lvlWinM && UIU.FindWindow(lvlWinM)) ||
                (fesWinM && UIU.FindWindow(fesWinM))
              ));
            } catch (eFw) { stayingInUi = false; }
            if (!stayingInUi) {
              G.__lsChallengePickActive = false;
              log("QuitToLobby -> exited to Lobby, cleared challenge pick state");
            }
          }
        } catch (eQ) { }
        return res;
      };
    }

    var origNext = BCR.TryChooseNextLevel;
    if (typeof origNext === "function") {
      BCR.TryChooseNextLevel = function () {
        if (G.__lsChallengePickActive || isChallengeActive()) return;
        return origNext.apply(this, arguments);
      };
    }

    BCR.__lsChRunHook = 1;
    log("hooked BattleChallengeRun");
  }

  function installBattleHooks(BC) {
    if (!BC || !BC.prototype || BC.prototype.__lsChBattleHook) return;
    var origDie = BC.prototype.NotifyPlayerDie;
    if (typeof origDie === "function") {
      BC.prototype.NotifyPlayerDie = function () {
        if (!isChallengeActive()) return origDie.apply(this, arguments);
        var TaskMod = req("Server/Module/Task");
        var TU = TaskMod && TaskMod.TaskUtil;
        var origTask = TU ? TU.CheckTask : null;
        if (TU && typeof origTask === "function") TU.CheckTask = function () { };
        try { return origDie.apply(this, arguments); }
        finally { if (TU && origTask) TU.CheckTask = origTask; }
      };
    }
    var origExit = BC.prototype.BattleExit;
    if (typeof origExit === "function") {
      BC.prototype.BattleExit = function () {
        try {
          if (isChallengeActive()) {
            G.__lsChallengeSquad = null;
            G.__lsSquadIntent = 0;
            G.__lsSquadOwns = false;
          }
        } catch (eEx) { }
        return origExit.apply(this, arguments);
      };
    }
    BC.prototype.__lsChBattleHook = 1;
    log("hooked BattleChallenge");
  }

  // Attach ONLY to the currently evaluating module (no cross-requires at module-eval time, avoiding circularity)
  try {
    var M = (typeof exports !== "undefined" && exports) ? exports : null;
    if (M && M.default) {
      if (M.default.Start && typeof M.default.QuitToLobby === "function") {
        installPreloaderHook();
        installRunHooks(M.default);
      } else if (M.default.RequestBattleChallengeBalance) {
        installHandlerHooks(M.default);
      } else if (M.default.prototype && typeof M.default.prototype.challengeSelfPlayerLoad === "function") {
        installBattleHooks(M.default);
      }
    }
    if (M && M.ModelBattleChallenge) installModelHooks(M.ModelBattleChallenge);
  } catch (eCur) { log("hook cur EXC " + eCur); }
})();
