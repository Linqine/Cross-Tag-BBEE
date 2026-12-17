/* =====================================================================
 * cross-tag: BattleChallengeLevel (& _Mobile) hooks for "联合意识挑战"
 * Appended to data/js/window/BattleChallengeLevel and BattleChallengeLevel_Mobile.
 * - Uses single-player DB.Challenge.RecordMap so stage unlock progress stays
 *   100% aligned with single-player 意识挑战.
 * - Suppresses GuideNotifier side-effects when G.__lsChallengePickActive is true.
 * - Clears G.__lsChallengePickActive cleanly on OnBackClick to Lobby.
 * ===================================================================== */
(function () {
  var G = globalThis;
  var C = (typeof exports !== "undefined" && exports && exports.default) ? exports.default : null;
  if (!C || !C.prototype || C.prototype.__lsChLevelHook) return;

  var LOGP = "@ROOT@/local_only/squad.log";
  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " challenge lvl: " + m + "\n"); } catch (e) { }
  }
  function req(id) { try { return require(id); } catch (e) { return null; } }

  function withMutedGuide(fn) {
    if (!G.__lsChallengePickActive) return fn();
    var GNMod = req("GamePlay/Guide/GuideNotifier");
    var GN = GNMod && GNMod.GuideNotifier;
    if (!GN || typeof GN.NotifyGuideEvent !== "function") return fn();
    var origNotify = GN.NotifyGuideEvent;
    GN.NotifyGuideEvent = function () { return; };
    try { return fn(); }
    finally { GN.NotifyGuideEvent = origNotify; }
  }

  var P = C.prototype;
  var origInit = P.InitWindow;
  var origConfirm = P.ConfirmLevelSelect;
  var origBack = P.OnBackClick;

  P.InitWindow = function () {
    return withMutedGuide(function () {
      return origInit ? origInit.apply(this, arguments) : undefined;
    }.bind(this));
  };

  if (typeof origConfirm === "function") {
    P.ConfirmLevelSelect = function () {
      var self = this;
      var args = arguments;
      return withMutedGuide(function () {
        return origConfirm.apply(self, args);
      });
    };
  }

  P.OnBackClick = function () {
    try {
      if (G.__lsChallengePickActive) {
        G.__lsChallengePickActive = false;
        G.__lsChallengeSquad = null;
        G.__lsSquadIntent = 0;
        log("level back -> cleared challenge pick state");
      }
    } catch (e) { }
    return origBack ? origBack.apply(this, arguments) : undefined;
  };

  P.__lsChLevelHook = 1;
  log("hooked BattleChallengeLevel for Squad Challenge");
})();
