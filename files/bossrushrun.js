/* =====================================================================
 * cross-tag: Runtime / Preloader / Reward-Sync / No-Damage / Zero-Meta
 * guards for "联合意识试炼（BossRush）" (Squad BossRush).
 * Appended to:
 *   - data/js/gameplay/battleteambossrush/BattleTeamBossRushRun
 *   - data/js/gameplay/battleteambossrush/BattleTeamBossRushRunUtil
 *   - data/js/gameplay/battle/BattleTeamBossRush
 *   - data/js/gameplay/bossrush/BossRushChooseReward
 *   - data/js/window/battle/BattleUIFinishBossRush
 *   - data/js/server/model/BattlelBossRush
 * Guarantees:
 *   1) Preloads all 4 heroes, skins, TeacherSkills, potentials, blesses, talents.
 *   2) Scales BossRush monsters once by jointMult (never 16x).
 *   3) Checks stage-clear No-Damage ("无伤") across ALL 4 squad members.
 *   4) Propagates mid-run BossRush rewards (HpRecover, SpRecover, Buff,
 *      Reborn, HealthFlask) cleanly to all 4 squad members & shared pool.
 *   5) NEVER grants meta rewards, records, Evotype usage count/time locks,
 *      inherit skill unlocks, skin drops, tasks, quests, or analytics.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var LOGP = "@ROOT@/local_only/squad.log";

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " bossrush run: " + m + "\n"); } catch (e) { }
  }
  function num(v) { var n = Number(v); return isFinite(n) ? (n | 0) : 0; }
  function req(id) { try { return require(id); } catch (e) { return null; } }
  function isBossRushActive() { return !!(G.__lsBossRushSquad && G.__lsBossRushSquad.active); }

  function clearBossRushRuntime(keepPick) {
    try {
      if (G.__lsBossRushSquad) log("clear squad bossrush state keepPick=" + (keepPick ? 1 : 0));
      G.__lsBossRushSquad = null;
      G.__lsSquadIntent = 0;
      G.__lsSquadOwns = false;
      G.__lsBossRushCurPerfect = undefined;
      if (!keepPick) G.__lsBossRushPickActive = false;
    } catch (e) { }
  }

  function squadMembersList() {
    try {
      return (G.__lsSquad && G.__lsSquad.state && Array.isArray(G.__lsSquad.state.members)) ? G.__lsSquad.state.members : [];
    } catch (e) { return []; }
  }

  function syncBossRushStageCamera(b, self, why) {
    var sqT = G.__lsSquad && G.__lsSquad.__t;
    if (self) {
      try { if (typeof self.SetLogicActive === "function") self.SetLogicActive(true, false); } catch (eLaS) { }
      try { if (typeof self.SetRenderActive === "function") self.SetRenderActive(true); } catch (eRaS) { }
    }
    if (b && b.CameraDirector) {
      try { if (typeof b.CameraDirector.ReleaseAnimControl === "function") b.CameraDirector.ReleaseAnimControl(); } catch (eRa) { }
      try { if (typeof b.CameraDirector.ResetToAutoMode === "function") b.CameraDirector.ResetToAutoMode(true); } catch (eRm) { }
      try {
        var fp = b.CameraDirector.FollowPlayer;
        if (fp) {
          if (fp.gameObject && typeof fp.gameObject.SetActive === "function") fp.gameObject.SetActive(true);
          if (typeof fp.enabled === "boolean") fp.enabled = true;
        }
      } catch (eFp) { }
      try {
        var CPM = req("GamePlay/Camera/CameraParamMgr");
        var cpm = CPM && CPM.default && CPM.default.Instance;
        var lbc = cpm && cpm.LogicBoundsCur;
        if (b.MapMgr && typeof b.MapMgr.FindLogicRegionByName === "function" && (!lbc || !lbc.Enabled) && typeof b.SetCamAndPlayerBoundsRegion === "function") {
          var bb = b.MapMgr.FindLogicRegionByName("BoundsBase");
          if (bb && typeof bb.GetGlobalRectFp === "function") b.SetCamAndPlayerBoundsRegion(bb.GetGlobalRectFp(), true);
        }
      } catch (eBb) { }
    }
    if (self && sqT && typeof sqT.retargetCamera === "function") {
      sqT.retargetCamera(self, why);
    }
    if (b && b.CameraDirector && typeof b.CameraDirector.TeleportToTarget === "function") {
      try { b.CameraDirector.TeleportToTarget(); } catch (eTp) { }
    }
  }

  function squadAllHpMax() {
    var ms = squadMembersList();
    if (!ms.length) return true;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (!m || !m.actor || !m.actor.Attr) continue;
      if (m.dead || m.actor.Attr.IsHPZero) return false;
      if (!m.actor.Attr.IsHpMax) return false;
    }
    return true;
  }

  function squadAllSpMax() {
    var ms = squadMembersList();
    if (!ms.length) return true;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (!m || !m.actor || !m.actor.Attr) continue;
      if (!m.actor.Attr.IsSpMax) return false;
    }
    return true;
  }

  function installRunHooks(BTBR) {
    if (!BTBR || BTBR.__lsBrRunHook) return;

    if (BTBR.prototype && typeof BTBR.prototype.PreStartPreload === "function") {
      var origPre = BTBR.prototype.PreStartPreload;
      BTBR.prototype.PreStartPreload = async function () {
        var bs = G.__lsBossRushSquad;
        var BPmod = req("GamePlay/Battle/BattlePreloader");
        var BP = BPmod && (BPmod.default || BPmod);
        var HeroIdAndSkin = BPmod && BPmod.HeroIdAndSkin;
        var AUmod = req("GamePlay/AvatarUtil");
        var SkinUtil = AUmod && AUmod.SkinUtil;
        if (bs && bs.active && bs.fesActors && bs.fesActors.length >= 2 && bs.fesActors.length <= 10 && BP && typeof BP.PreloadBattle === "function") {
          var origPB = BP.PreloadBattle;
          BP.PreloadBattle = async function (reqObj) {
            try {
              if (reqObj) {
                var haveHeroes = {};
                if (!reqObj.HeroAndSkins) reqObj.HeroAndSkins = [];
                for (var hi = 0; hi < reqObj.HeroAndSkins.length; hi++) {
                  var h0 = reqObj.HeroAndSkins[hi];
                  if (h0 && h0.id) haveHeroes[num(h0.id)] = 1;
                }
                if (!reqObj.TeacherSkills) reqObj.TeacherSkills = [];
                var extraPreload = [];
                for (var k = 0; k < bs.fesActors.length; k++) {
                  var fa = bs.fesActors[k];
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
                log("preloading bossrush squad heroes=" + Object.keys(haveHeroes).join(",") + " teacherSkills=" + reqObj.TeacherSkills.length);
              }
            } catch (ePre) { log("PreloadBattle inject EXC " + ePre); }
            return await origPB.apply(this, arguments);
          };
          try {
            return await origPre.apply(this, arguments);
          } finally {
            BP.PreloadBattle = origPB;
          }
        }
        return await origPre.apply(this, arguments);
      };
    }

    if (BTBR.prototype && typeof BTBR.prototype.StartEnter === "function") {
      var origStartEnter = BTBR.prototype.StartEnter;
      BTBR.prototype.StartEnter = function () {
        var resSe = origStartEnter.apply(this, arguments);
        try {
          if (isBossRushActive()) {
            var BJM = req("GamePlay/Battle/BattleJs");
            var bj = BJM && BJM.default && BJM.default.Instance;
            var b = bj && bj.Battle;
            var self = b && b.PlayerSelf;
            var ms = squadMembersList();
            for (var mi = 0; mi < ms.length; mi++) {
              try {
                if (ms[mi] && ms[mi].actor && ms[mi].actor.BuffMgr && typeof ms[mi].actor.BuffMgr.Remove === "function") {
                  ms[mi].actor.BuffMgr.Remove("2103");
                }
              } catch (eBfR) { }
            }
            syncBossRushStageCamera(b, self, "bossrush-stage");
            log("StartEnter camera & active sync complete");
          }
        } catch (eSe) { log("StartEnter sync EXC " + eSe); }
        return resSe;
      };
    }

    if (BTBR.prototype && typeof BTBR.prototype.FinishStage === "function") {
      var origFinStage = BTBR.prototype.FinishStage;
      BTBR.prototype.FinishStage = async function () {
        if (!isBossRushActive()) return await origFinStage.apply(this, arguments);
        var sqT = G.__lsSquad && G.__lsSquad.__t;
        var squadPerfect = true;
        try {
          if (sqT && typeof sqT.sampleRoomBehit === "function") {
            squadPerfect = !sqT.sampleRoomBehit();
          }
        } catch (eBh) { squadPerfect = true; }
        G.__lsBossRushCurPerfect = squadPerfect;

        var BJMod = req("GamePlay/Battle/BattleJs");
        var BJI = BJMod && BJMod.default && BJMod.default.Instance;
        var uiInfo = BJI && BJI.UIMain && BJI.UIMain.BattleUIInfo;
        var origShowSC = uiInfo && typeof uiInfo.ShowStageClearOrHashEnough === "function" ? uiInfo.ShowStageClearOrHashEnough : null;
        if (origShowSC) {
          uiInfo.ShowStageClearOrHashEnough = function (a0, a1, _perf, a3) {
            return origShowSC.call(this, a0, a1, squadPerfect, a3);
          };
        }
        try {
          log("FinishStage perfect=" + (squadPerfect ? 1 : 0));
          var resFs = await origFinStage.apply(this, arguments);
          try { if (this.CurRoom) this.CurRoom.perfect = squadPerfect; } catch (eCrp) { }
          return resFs;
        } finally {
          if (origShowSC && uiInfo) uiInfo.ShowStageClearOrHashEnough = origShowSC;
        }
      };
    }

    if (typeof BTBR.UploadBatteLog === "function") {
      var origUpload = BTBR.UploadBatteLog;
      BTBR.UploadBatteLog = async function () {
        if (isBossRushActive()) return;
        return await origUpload.apply(this, arguments);
      };
    }

    var origDestroy = BTBR.DestroyInstance;
    if (typeof origDestroy === "function") {
      BTBR.DestroyInstance = function () {
        var r = origDestroy.apply(this, arguments);
        clearBossRushRuntime(G.__lsBossRushKeepPickOnDestroy ? true : false);
        G.__lsBossRushKeepPickOnDestroy = 0;
        return r;
      };
    }

    BTBR.__lsBrRunHook = 1;
    log("hooked BattleTeamBossRushRun");
  }

  function installRunUtilHooks(RU) {
    if (!RU || RU.__lsBrUtilHook) return;
    if (typeof RU.RestoreBossRush === "function") {
      var origRestore = RU.RestoreBossRush;
      RU.RestoreBossRush = async function () {
        try {
          var MBRmod = req("Server/Model/BattlelBossRush");
          var MBR = MBRmod && MBRmod.ModelBattleBossRush && MBRmod.ModelBattleBossRush.Instance;
          if (MBR && MBR.data && MBR.data.__lsSquadRun) {
            MBR.clear();
            log("skipped RestoreBossRush on squad run residue");
            return false;
          }
        } catch (eR) { }
        return await origRestore.apply(this, arguments);
      };
    }
    RU.__lsBrUtilHook = 1;
    log("hooked BattleTeamBossRushRunUtil");
  }

  function installBattleHooks(BTB) {
    if (!BTB || !BTB.prototype || BTB.prototype.__lsBrBattleHook) return;
    var P = BTB.prototype;

    var origInit = P.BattleInit;
    P.BattleInit = function () {
      try {
        if (isBossRushActive() && typeof CS !== "undefined" && CS && CS.PvpBossLogic && !CS.PvpBossLogic.__lsBrScaleMobHook) {
          var pbl = CS.PvpBossLogic;
          if (typeof pbl.CreateMonster === "function") {
            var origCM = pbl.CreateMonster;
            pbl.CreateMonster = function () {
              var mob = origCM.apply(this, arguments);
              try {
                var sqT = G.__lsSquad && G.__lsSquad.__t;
                var BJM = req("GamePlay/Battle/BattleJs");
                var b = (BJM && BJM.default && BJM.default.Instance && BJM.default.Instance.Battle) || null;
                if (mob && sqT && typeof sqT.scaleMonsterHp4x === "function") sqT.scaleMonsterHp4x(mob, b);
              } catch (eSm) { }
              return mob;
            };
            pbl.__lsBrScaleMobHook = 1;
          }
        }
      } catch (eCm) { }
      return origInit ? origInit.apply(this, arguments) : undefined;
    };

    var origBorn = P.NotifyPlayerBornOK;
    P.NotifyPlayerBornOK = function (player) {
      try {
        var sqT = G.__lsSquad && G.__lsSquad.__t;
        if (isBossRushActive() && player && sqT && typeof sqT.scaleMonsterHp4x === "function") {
          sqT.scaleMonsterHp4x(player, this.Battle);
        }
      } catch (eBn) { }
      return origBorn ? origBorn.apply(this, arguments) : undefined;
    };

    if (typeof P.rushStageInit === "function") {
      var origRsi = P.rushStageInit;
      P.rushStageInit = async function () {
        var r = await origRsi.apply(this, arguments);
        try {
          if (isBossRushActive()) {
            var sqT = G.__lsSquad && G.__lsSquad.__t;
            if (sqT && typeof sqT.resetRoomBehit === "function") {
              sqT.resetRoomBehit();
              log("resetRoomBehit on BossRush rushStageInit");
            }
            var b = this.Battle;
            var self = b && b.PlayerSelf;
            syncBossRushStageCamera(b, self, "bossrush-init");
          }
        } catch (eRsi) { }
        return r;
      };
    }

    if (typeof P.applyBuffsOnBattleStart === "function") {
      var origBuffs = P.applyBuffsOnBattleStart;
      P.applyBuffsOnBattleStart = function () {
        var r = origBuffs.apply(this, arguments);
        try {
          if (isBossRushActive() && typeof CS !== "undefined" && CS && CS.PvpBossLogic && CS.EBossRushRewardType) {
            var sqT = G.__lsSquad && G.__lsSquad.__t;
            var br = sqT && typeof sqT.bossRushRunInst === "function" ? sqT.bossRushRunInst() : null;
            var buffs = br && Array.isArray(br.buffs) ? br.buffs : [];
            var ms = squadMembersList();
            for (var i = 0; i < ms.length; i++) {
              var m = ms[i];
              if (!m || !m.actor) continue;
              m.actor.__lsBrBuffs = m.actor.__lsBrBuffs || {};
              for (var bi = 0; bi < buffs.length; bi++) {
                var bfId = buffs[bi];
                if (!m.actor.__lsBrBuffs[bfId]) {
                  CS.PvpBossLogic.ApplyReward(CS.EBossRushRewardType.Buff, bfId, m.actor);
                  m.actor.__lsBrBuffs[bfId] = 1;
                }
              }
            }
          }
        } catch (eBf) { }
        return r;
      };
    }

    if (typeof P.NotifyPlayerDie === "function") {
      var origDie = P.NotifyPlayerDie;
      P.NotifyPlayerDie = function (dead, killer) {
        try {
          if (isBossRushActive()) {
            var sqT = G.__lsSquad && G.__lsSquad.__t;
            var dd = dead || (this.Battle && this.Battle.PlayerSelf);
            var isHero = false;
            try {
              isHero = !!(dd && (
                (sqT && typeof sqT.samePlayer === "function" && sqT.samePlayer(dd, this.Battle && this.Battle.PlayerSelf)) ||
                (num(dd.PlayerObjType) === num(CS.GamePlay.PlayerObjType.MainHero) && dd.RootCaster === dd)
              ));
            } catch (eH) { }
            if (isHero && sqT && typeof sqT.trySwitchOnDie === "function") {
              var alive = typeof sqT.countAliveHeroes === "function" ? sqT.countAliveHeroes() : 0;
              if (alive > 0 && sqT.trySwitchOnDie(dd, killer)) return;
            }
          }
        } catch (eDie) { log("NotifyPlayerDie EXC " + eDie); }
        return origDie.apply(this, arguments);
      };
    }

    if (typeof P.NotifyBattleWin === "function") {
      var origWin = P.NotifyBattleWin;
      P.NotifyBattleWin = function () {
        var r = origWin.apply(this, arguments);
        try {
          if (isBossRushActive()) {
            var ms = squadMembersList();
            var sqT = G.__lsSquad && G.__lsSquad.__t;
            for (var i = 0; i < ms.length; i++) {
              var m = ms[i];
              if (!m || !m.actor) continue;
              if (m.dead || !m.alive || (m.actor.Attr && m.actor.Attr.IsHPZero)) {
                if (sqT && typeof sqT.reviveAtOneHp === "function" && !(G.__lsSquad && G.__lsSquad.state && m.idx === G.__lsSquad.state.active)) {
                  sqT.reviveAtOneHp(m);
                } else {
                  m.dead = false;
                  m.alive = true;
                  try {
                    if (m.actor.Attr && m.actor.Attr.IsHPZero && typeof m.actor.Attr.SetHP === "function") {
                      m.actor.Attr.SetHP(sqT && sqT.f2 ? sqT.f2(1) : 1);
                    }
                  } catch (eHp) { }
                  try { m.hp = 1; m.lastHp = 1; if (m.record) m.record.hp = 1; if (m.st) m.st.hp = 1; } catch (eH2) { }
                }
                log("revived dead squad slot=" + m.idx + " id=" + m.id + " on stage clear");
              }
            }
          }
        } catch (eW) { }
        return r;
      };
    }

    if (typeof P.Quit === "function") {
      var origQuit = P.Quit;
      P.Quit = async function () {
        try { if (isBossRushActive()) G.__lsBossRushKeepPickOnDestroy = 1; } catch (e) { }
        return await origQuit.apply(this, arguments);
      };
    }

    var origExit = P.BattleExit;
    P.BattleExit = function () {
      var r = origExit ? origExit.apply(this, arguments) : undefined;
      return r;
    };

    P.__lsBrBattleHook = 1;
    log("hooked BattleTeamBossRush");
  }

  function installChooseRewardHooks(BCRW) {
    if (!BCRW || !BCRW.prototype || BCRW.prototype.__lsBrRewardHook) return;
    var origTryFinish = BCRW.prototype.TryFinishReward;
    if (typeof origTryFinish === "function") {
      BCRW.prototype.TryFinishReward = async function () {
        if (!isBossRushActive() || typeof CS === "undefined" || !CS || !CS.PvpBossLogic || typeof CS.PvpBossLogic.ApplyReward !== "function") {
          return await origTryFinish.apply(this, arguments);
        }
        var origApply = CS.PvpBossLogic.ApplyReward;
        var sqT = G.__lsSquad && G.__lsSquad.__t;
        CS.PvpBossLogic.ApplyReward = function (rType, rVal, targetActor) {
          var tNum = num(rType);
          // HealthFlask (5) & Reborn (4): apply once to active PlayerSelf and sync across shared pool
          if (tNum === 4 || tNum === 5) {
            try {
              if (sqT && typeof sqT.initSharedRes === "function") sqT.initSharedRes(targetActor, false);
            } catch (eI) { }
            var res = origApply.call(this, rType, rVal, targetActor);
            try {
              var ms = squadMembersList();
              var curM = null;
              for (var mi = 0; mi < ms.length; mi++) {
                if (ms[mi] && (ms[mi].actor === targetActor || (sqT && sqT.samePlayer && sqT.samePlayer(ms[mi].actor, targetActor)))) {
                  curM = ms[mi];
                  break;
                }
              }
              if (curM && sqT && typeof sqT.syncSharedResFromActive === "function") {
                sqT.syncSharedResFromActive(curM, "bossrush-reward");
              }
              if (sqT && typeof sqT.applySharedResAll === "function") sqT.applySharedResAll("bossrush-reward", curM);
              if (sqT && typeof sqT.refreshResHud === "function") sqT.refreshResHud();
              log("shared bossrush reward type=" + tNum + " val=" + rVal);
            } catch (eSr) { log("shared reward sync EXC " + eSr); }
            return res;
          }
          // HpRecover (1), SpRecover (2), Buff (3): apply to all 4 squad members
          var msAll = squadMembersList();
          if (msAll.length > 0) {
            var lastRes;
            for (var i = 0; i < msAll.length; i++) {
              var m = msAll[i];
              if (!m || !m.actor) continue;
              if (tNum === 3) {
                m.actor.__lsBrBuffs = m.actor.__lsBrBuffs || {};
                if (m.actor.__lsBrBuffs[rVal]) continue;
                m.actor.__lsBrBuffs[rVal] = 1;
              }
              lastRes = origApply.call(this, rType, rVal, m.actor);
              if (tNum === 1 && sqT && typeof sqT.fp === "function" && m.actor.Attr) {
                try {
                  var newHp = sqT.fp(m.actor.Attr.HP);
                  if (isFinite(newHp) && newHp > 0) {
                    m.hp = newHp;
                    m.lastHp = newHp;
                    if (m.record) m.record.hp = newHp;
                    if (m.st) m.st.hp = newHp;
                  }
                } catch (eHr) { }
              }
              if (tNum === 2 && sqT && typeof sqT.mpSnapSeed === "function") {
                try { sqT.mpSnapSeed(m, "bossrush-sp-reward"); } catch (eMp) { }
              }
            }
            log("squad bossrush reward type=" + tNum + " val=" + rVal + " applied=" + msAll.length);
            return lastRes;
          }
          return origApply.apply(this, arguments);
        };
        try {
          return await origTryFinish.apply(this, arguments);
        } finally {
          CS.PvpBossLogic.ApplyReward = origApply;
        }
      };
    }
    BCRW.prototype.__lsBrRewardHook = 1;
    log("hooked BossRushChooseReward");
  }

  function installFinishUiHooks(BFR) {
    if (!BFR || !BFR.prototype || BFR.prototype.__lsBrFinUiHook) return;
    var origShowFinish = BFR.prototype.ShowFinish;
    if (typeof origShowFinish === "function") {
      BFR.prototype.ShowFinish = async function (data) {
        if (isBossRushActive() && data) {
          try {
            data.reward = [];
            data.isWinAndNewRecord = false;
            if (data.fesActor) {
              data.fesActor = Object.assign({}, data.fesActor, {
                battleBossRushUseTime: 0,
                inheritSkillLevel: Math.max(1, num(data.fesActor.inheritSkillLevel))
              });
            }
            log("masked BattleUIFinishBossRush rewards & inherit prompt");
          } catch (eF) { }
        }
        return await origShowFinish.apply(this, arguments);
      };
    }

    var origContinue = BFR.prototype.OnContinueClick;
    if (typeof origContinue === "function") {
      BFR.prototype.OnContinueClick = async function () {
        if (isBossRushActive() && this.finishData) {
          try {
            this.finishData.reward = [];
            if (this.finishData.fesActor) {
              this.finishData.fesActor.battleBossRushUseTime = 0;
              this.finishData.fesActor.inheritSkillLevel = Math.max(1, num(this.finishData.fesActor.inheritSkillLevel));
            }
          } catch (eC) { }
        }
        return await origContinue.apply(this, arguments);
      };
    }

    var origQuitClick = BFR.prototype.OnQuitClick;
    if (typeof origQuitClick === "function") {
      BFR.prototype.OnQuitClick = function () {
        if (isBossRushActive()) clearBossRushRuntime(false);
        return origQuitClick.apply(this, arguments);
      };
    }

    var origSingleClick = BFR.prototype.OnConfirmSingleClick;
    if (typeof origSingleClick === "function") {
      BFR.prototype.OnConfirmSingleClick = function () {
        if (isBossRushActive()) G.__lsBossRushKeepPickOnDestroy = 1;
        return origSingleClick.apply(this, arguments);
      };
    }

    BFR.prototype.__lsBrFinUiHook = 1;
    log("hooked BattleUIFinishBossRush");
  }

  function installModelHooks(MBR) {
    if (!MBR || !MBR.prototype || MBR.prototype.__lsBrModelHook) return;
    var SUmod = req("Server/ServerUtils");
    var SU = SUmod && SUmod.ServerUtils;

    if (typeof MBR.prototype.InitBossRush === "function") {
      var origInitBr = MBR.prototype.InitBossRush;
      MBR.prototype.InitBossRush = function () {
        if (!isBossRushActive()) return origInitBr.apply(this, arguments);
        var MPmod = req("Server/Model/Player");
        var MP = MPmod && MPmod.ModelPlayer && MPmod.ModelPlayer.Instance;
        var fa0 = MP && typeof MP.GetFesActor === "function" ? MP.GetFesActor(arguments[0]) : null;
        var savedCnt = fa0 ? fa0.battleBossRushFinishCount : 0;
        var savedTime = fa0 ? fa0.battleBossRushUseTime : 0;
        var origMakeChange = MP ? MP.MakeChange : null;
        if (fa0) { fa0.battleBossRushFinishCount = 0; fa0.battleBossRushUseTime = 0; }
        if (MP && origMakeChange) MP.MakeChange = function () {};
        try {
          var res = origInitBr.apply(this, arguments);
          if (this.data) this.data.__lsSquadRun = 1;
          var bs = G.__lsBossRushSquad;
          if (bs && Array.isArray(bs.fesActors) && typeof this.CalcSpReward === "function") {
            for (var k = 0; k < bs.fesActors.length; k++) {
              var fa = bs.fesActors[k];
              if (fa && Array.isArray(fa.potentials)) {
                this.CalcSpReward(fa.potentials.map(function (p) { return p.id; }));
              }
            }
          }
          if (res) res.resChg = { list: [] };
          log("ModelBattleBossRush.InitBossRush zero-mutation count=" + savedCnt + " hasSpReward=" + !!(this.data && this.data.hasSpReward));
          return res;
        } finally {
          if (fa0) { fa0.battleBossRushFinishCount = savedCnt; fa0.battleBossRushUseTime = savedTime; }
          if (MP && origMakeChange) MP.MakeChange = origMakeChange;
        }
      };
    }

    if (typeof MBR.prototype.Finish === "function") {
      var origFin = MBR.prototype.Finish;
      MBR.prototype.Finish = function (dead, useTime, bossKillCount, perfect) {
        if (!isBossRushActive()) return origFin.apply(this, arguments);
        var realPerf = (typeof G.__lsBossRushCurPerfect === "boolean") ? G.__lsBossRushCurPerfect : perfect;
        G.__lsBossRushCurPerfect = undefined;
        var MPmod = req("Server/Model/Player");
        var MP = MPmod && MPmod.ModelPlayer && MPmod.ModelPlayer.Instance;
        var origUpdBoss = MP ? MP.UpdateBossRushBossRecord : null;
        if (MP && origUpdBoss) MP.UpdateBossRushBossRecord = function () {};
        try {
          return origFin.call(this, dead, useTime, bossKillCount, realPerf);
        } finally {
          if (MP && origUpdBoss) MP.UpdateBossRushBossRecord = origUpdBoss;
        }
      };
    }

    if (typeof MBR.prototype.GenerateReward === "function") {
      var origGen = MBR.prototype.GenerateReward;
      MBR.prototype.GenerateReward = async function (isHpMax, teammateBuffs, isSpMax) {
        if (!isBossRushActive()) return await origGen.apply(this, arguments);
        var realHpMax = isHpMax && squadAllHpMax();
        var realSpMax = isSpMax && squadAllSpMax();
        log("ModelBattleBossRush.GenerateReward realHpMax=" + realHpMax + " realSpMax=" + realSpMax);
        return await origGen.call(this, realHpMax, teammateBuffs, realSpMax);
      };
    }

    if (typeof MBR.prototype.Balance === "function") {
      var origBal = MBR.prototype.Balance;
      MBR.prototype.Balance = function () {
        if (!isBossRushActive()) return origBal.apply(this, arguments);
        log("blocked ModelBattleBossRush.Balance (zero-reward/zero-record/zero-progress mode)");
        return { ret: (SU ? SU.MakeRet(true, 0, "") : { success: true, code: 0, msg: "" }), resChg: { list: [] } };
      };
    }

    MBR.prototype.__lsBrModelHook = 1;
    log("hooked ModelBattleBossRush safety net");
  }

  try {
    var exp = (typeof exports !== "undefined") ? exports : null;
    if (exp) {
      if (exp.default && typeof exp.default.CreateInstanceFreshStart === "function") installRunHooks(exp.default);
      if (exp.BattleTeamBossRushRunUtil) installRunUtilHooks(exp.BattleTeamBossRushRunUtil);
      if (exp.default && exp.default.prototype && typeof exp.default.prototype.teamBreedStageFirstStart === "function") installBattleHooks(exp.default);
      if (exp.default && exp.default.prototype && typeof exp.default.prototype.TryFinishReward === "function") installChooseRewardHooks(exp.default);
      if (exp.default && exp.default.prototype && typeof exp.default.prototype.ShowFinish === "function") installFinishUiHooks(exp.default);
      if (exp.ModelBattleBossRush) installModelHooks(exp.ModelBattleBossRush);
    }
  } catch (e) { log("init EXC " + e); }
})();
