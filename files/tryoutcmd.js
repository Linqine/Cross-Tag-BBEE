/* =====================================================================
 * cross-tag: Lobby TV dialog commands for:
 *   1) "联合试用" (EnterSquadTryout)
 *   2) "联合意识挑战" (EnterSquadChallenge)
 * Appended to data/js/window/dialog/TsDialogCmdHandler.
 * Clears squad flags whenever stock single-player entries are opened.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var LOGP = "@ROOT@/local_only/squad.log";

  function detectLang() {
    try {
      var U = (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) ? Util_1.U : null;
      var fn = (U && typeof U.GetLocale === "function") ? function (k) { return U.GetLocale(k); } : null;
      if (!fn) {
        var LM = CS && CS.Localization && CS.Localization.LocalizationManager && CS.Localization.LocalizationManager.Instance;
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

  function need4Msg(modeKey, needN) {
    var n = needN || getSquadSize();
    var lg = detectLang();
    var m = {
      tryout: {
        chs: "\u9700\u8981\u81f3\u5c11 " + n + " \u4e2a\u4e0d\u540c\u89d2\u8272\u7684\u6570\u636e\u4f53\u624d\u80fd\u5f00\u542f\u8054\u5408\u8bd5\u7528",
        cht: "\u9700\u8981\u81f3\u5c11 " + n + " \u500b\u4e0d\u540c\u89d2\u8272\u7684\u6578\u64da\u9ad4\u624d\u80fd\u958b\u555f\u806f\u5408\u8a66\u7528",
        jpn: "\u30c1\u30fc\u30e0\u8a66\u7528\u3092\u958b\u59cb\u3059\u308b\u306b\u306f\u3001\u7570\u306a\u308b" + n + "\u4eba\u306e\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u304c\u5fc5\u8981\u3067\u3059",
        kor: "\uc2a4\ucf70\ub4dc \uccb4\ud5d8\uc744 \uc2dc\uc791\ud558\ub824\uba74 \uc11c\ub85c \ub2e4\ub978 " + n + "\uba85\uc758 \ud504\ub85c\ud1a0\ud0c0\uc785\uc774 \ud544\uc694\ud569\ub2c8\ub2e4",
        enu: "At least " + n + " Evotypes of different heroes are required for Squad Tryout"
      },
      challenge: {
        chs: "\u9700\u8981\u81f3\u5c11 " + n + " \u4e2a\u4e0d\u540c\u89d2\u8272\u7684\u6570\u636e\u4f53\u624d\u80fd\u5f00\u542f\u8054\u5408\u610f\u8bc6\u6311\u6218",
        cht: "\u9700\u8981\u81f3\u5c11 " + n + " \u500b\u4e0d\u540c\u89d2\u8272\u7684\u6578\u64da\u9ad4\u624d\u80fd\u958b\u555f\u806f\u5408\u610f\u8b58\u6311\u6230",
        jpn: "\u30c1\u30fc\u30e0\u610f\u8b58\u6311\u6226\u3092\u958b\u59cb\u3059\u308b\u306b\u306f\u3001\u7570\u306a\u308b" + n + "\u4eba\u306e\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u304c\u5fc5\u8981\u3067\u3059",
        kor: "\uc2a4\ucf70\ub4dc \uc758\uc2dd \ub3c4\uc804\uc744 \uc2dc\uc791\ud558\ub824\uba74 \uc11c\ub85c \ub2e4\ub978 " + n + "\uba85\uc758 \ud504\ub85c\ud1a0\ud0c0\uc785\uc774 \ud544\uc694\ud569\ub2c8\ub2e4",
        enu: "At least " + n + " Evotypes of different heroes are required for Squad Challenge"
      },
      bossrush: {
        chs: "\u9700\u8981\u81f3\u5c11 " + n + " \u4e2a\u4e0d\u540c\u89d2\u8272\u7684\u6570\u636e\u4f53\u624d\u80fd\u5f00\u542f\u8054\u5408\u610f\u8bc6\u8bd5\u70bc",
        cht: "\u9700\u8981\u81f3\u5c11 " + n + " \u500b\u4e0d\u540c\u89d2\u8272\u7684\u6578\u64da\u9ad4\u624d\u80fd\u958b\u555f\u806f\u5408\u610f\u8b58\u8a66\u7149",
        jpn: "\u30c1\u30fc\u30e0\u610f\u8b58\u8a66\u7df4\u3092\u958b\u59cb\u3059\u308b\u306b\u306f\u3001\u7570\u306a\u308b" + n + "\u4eba\u306e\u30d7\u30ed\u30c8\u30bf\u30a4\u30d7\u304c\u5fc5\u8981\u3067\u3059",
        kor: "\uc2a4\ucf70\ub4dc \ubcf4\uc2a4 \ub7ec\uc2dc\ub97c \uc2dc\uc791\ud558\ub824\uba74 \uc11c\ub85c \ub2e4\ub978 " + n + "\uba85\uc758 \ud504\ub85c\ud1a0\ud0c0\uc785\uc774 \ud544\uc694\ud569\ub2c8\ub2e4",
        enu: "At least " + n + " Evotypes of different heroes are required for Squad BossRush"
      }
    };
    var ent = m[modeKey] || m.tryout;
    return ent[lg] || ent.enu;
  }

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " tv cmd: " + m + "\n"); } catch (e) { }
  }

  function clearAllPickStates() {
    G.__lsTryoutPickActive = false;
    G.__lsTryoutSquad = null;
    G.__lsChallengePickActive = false;
    G.__lsChallengeSquad = null;
    G.__lsBossRushPickActive = false;
    G.__lsBossRushSquad = null;
    G.__lsSquadIntent = 0;
  }

  function countUniqueFesHeroes(DB) {
    var list = (DB && DB.FesActor && DB.FesActor.Values) ? DB.FesActor.Values() : [];
    var heroSet = {};
    var uniq = 0;
    if (list) {
      for (var i = 0; i < list.length; i++) {
        var fa = list[i];
        var id = fa && fa.server ? Number(fa.server.id) : 0;
        if (id > 0 && !heroSet[id]) { heroSet[id] = 1; uniq++; }
      }
    }
    return uniq;
  }

  try {
    var H = exports && exports.TsDialog && exports.TsDialog.CmdHandler;
    if (!H) { log("CmdHandler missing"); return; }

    if (!H.__lsTryoutOpenHook && typeof H.Open === "function") {
      var origOpen = H.Open;
      H.Open = async function (winName) {
        try {
          if (String(winName || "").indexOf("BattlePrepareFesActor") === 0 && !G.__lsTryoutOpeningFromCmd) {
            clearAllPickStates();
            log("stock Open(" + winName + ") -> cleared squad pick states");
          }
        } catch (e) { }
        return await origOpen.apply(this, arguments);
      };
      H.__lsTryoutOpenHook = 1;
    }

    if (!H.__lsChallengeOrigHook) {
      var origEnterCh = H.EnterChallenge;
      if (typeof origEnterCh === "function") {
        H.EnterChallenge = function () {
          clearAllPickStates();
          return origEnterCh.apply(this, arguments);
        };
      }
      var origEnterChTv = H.EnterChallengeFromTv;
      if (typeof origEnterChTv === "function") {
        H.EnterChallengeFromTv = function () {
          clearAllPickStates();
          return origEnterChTv.apply(this, arguments);
        };
      }
      var origEnterBr = H.EnterBossRush;
      if (typeof origEnterBr === "function") {
        H.EnterBossRush = async function () {
          clearAllPickStates();
          return await origEnterBr.apply(this, arguments);
        };
      }
      H.__lsChallengeOrigHook = 1;
    }

    if (!H.EnterSquadTryout) {
      H.EnterSquadTryout = async function () {
        try {
          var DB = require("DataBinding").DB;
          var WU = require("Core/WindowUtil").default;
          var UI = require("Core/UIUtil").default;
          var uniq = countUniqueFesHeroes(DB);
          var needTry = getSquadSize();
          if (uniq < needTry) {
            var msg = need4Msg("tryout", needTry);
            if (WU && WU.QueueMessages) WU.QueueMessages(msg);
            log("EnterSquadTryout blocked unique=" + uniq + " need=" + needTry);
            return;
          }
          clearAllPickStates();
          G.__lsTryoutPickActive = true;
          G.__lsTryoutOpeningFromCmd = 1;
          var winName = "BattlePrepareFesActor";
          try {
            var cs = require("csharp");
            if (cs && cs.NOAH && cs.NOAH.Criteria && cs.NOAH.Criteria.UseMobileUI) winName = "BattlePrepareFesActor_Mobile";
          } catch (eMob) { }
          log("EnterSquadTryout open=" + winName + " unique=" + uniq);
          try {
            await UI.AcquireWindowAsyncByName(winName);
          } finally {
            G.__lsTryoutOpeningFromCmd = 0;
          }
        } catch (e) {
          G.__lsTryoutOpeningFromCmd = 0;
          log("EnterSquadTryout EXC " + e);
        }
      };
      log("registered TsDialog.CmdHandler.EnterSquadTryout");
    }

    if (!H.EnterSquadChallenge) {
      H.EnterSquadChallenge = async function () {
        try {
          var DB = require("DataBinding").DB;
          var WU = require("Core/WindowUtil").default;
          var UI = require("Core/UIUtil").default;
          var U = require("Core/Util").U;
          var PlatformUtil = require("Core/PlatformUtil").default;
          var BCRMod = require("GamePlay/BattleChanlenge/BattleChallengeRun");
          var BCR = BCRMod && (BCRMod.default || BCRMod);
          var BCHMod = require("GamePlay/BattleChanlenge/BattleChallengeHandler");
          var BCH = BCHMod && (BCHMod.default || BCHMod);

          var uniq = countUniqueFesHeroes(DB);
          var needCh = getSquadSize();
          if (uniq < needCh) {
            var msg = need4Msg("challenge", needCh);
            if (WU && WU.QueueMessages) WU.QueueMessages(msg);
            log("EnterSquadChallenge blocked unique=" + uniq + " need=" + needCh);
            return;
          }

          try {
            if (DB && DB.Challenge && DB.Challenge.RecordMap && (!DB.Challenge.RecordMap.Size || DB.Challenge.RecordMap.Size() === 0)) {
              if (BCH && typeof BCH.RequestBattleChallenge === "function") await BCH.RequestBattleChallenge();
            }
          } catch (eRec) { log("RequestBattleChallenge fallback err " + eRec); }

          clearAllPickStates();
          G.__lsChallengePickActive = true;
          if (BCR && BCR.entryInfo) {
            BCR.entryInfo.scene = U ? U.LobbyName() : "Lobby";
            BCR.entryInfo.stage = PlatformUtil ? PlatformUtil.GetPlatformVal("MapF1") : "MapF1";
            BCR.entryInfo.target = "ScreenPoint";
            BCR.entryInfo.exitAction = "stand";
          }
          var lvName = "BattleChallengeLevel";
          try {
            var cs2 = require("csharp");
            if (cs2 && cs2.NOAH && cs2.NOAH.Criteria && cs2.NOAH.Criteria.UseMobileUI) lvName = "BattleChallengeLevel_Mobile";
          } catch (eMob2) { }
          log("EnterSquadChallenge open=" + lvName + " unique=" + uniq + " unlocked=" + (DB && DB.Challenge && DB.Challenge.RecordMap && DB.Challenge.RecordMap.Size ? DB.Challenge.RecordMap.Size() : "?"));
          await UI.AcquireWindowAsyncByName(lvName);
        } catch (e) {
          log("EnterSquadChallenge EXC " + e);
        }
      };
      log("registered TsDialog.CmdHandler.EnterSquadChallenge");
    }

    if (!H.EnterSquadBossRush) {
      H.EnterSquadBossRush = async function () {
        try {
          var DB = require("DataBinding").DB;
          var WU = require("Core/WindowUtil").default;
          var UI = require("Core/UIUtil").default;
          var AudioUtil = require("Core/AudioUtil").default;

          var uniq = countUniqueFesHeroes(DB);
          var needBr = getSquadSize();
          if (uniq < needBr) {
            var msg = need4Msg("bossrush", needBr);
            if (WU && WU.QueueMessages) WU.QueueMessages(msg);
            log("EnterSquadBossRush blocked unique=" + uniq + " need=" + needBr);
            return;
          }

          clearAllPickStates();
          G.__lsBossRushPickActive = true;
          try { if (AudioUtil && AudioUtil.PlayFuncCue) AudioUtil.PlayFuncCue("ace_sfx_zhucheng_amb_pause"); } catch (eAu) { }
          try {
            if (DB && DB.BossRushMatch && DB.BossRushMatch.SelectActor) DB.BossRushMatch.SelectActor.Value = null;
          } catch (eSel) { }
          var selName = "GamePlay/BossRush/BossRushSelectActor";
          var Mod = require(selName);
          try {
            var cs3 = require("csharp");
            if (cs3 && cs3.NOAH && cs3.NOAH.Criteria && cs3.NOAH.Criteria.UseMobileUI) {
              Mod = require("GamePlay/BossRush/BossRushSelectActor_Mobile");
            }
          } catch (eMob3) { }
          var Cls = Mod && (Mod.default || Mod);
          log("EnterSquadBossRush open unique=" + uniq);
          if (Cls && UI && typeof UI.AcquireWindow === "function") {
            var win = UI.AcquireWindow(Cls);
            if (win && typeof win.SetSingle === "function") win.SetSingle(true, true);
          }
        } catch (e) {
          log("EnterSquadBossRush EXC " + e);
        }
      };
      log("registered TsDialog.CmdHandler.EnterSquadBossRush");
    }
  } catch (eOuter) {
    log("init EXC " + eOuter);
  }
})();
