/* =====================================================================
 * local-squad / tagtriggers.js — appended to PlayerTriggerFuncs
 * ---------------------------------------------------------------------
 * 1. trLS_lingerBehit (Behit_2 / Idx 980001):
 *    Keeps lingering A's BehitBoxes active (so guard/parry stances like
 *    Hakumen's counter can detect incoming hits and trigger counters),
 *    while zeroing HP/Shield damage and disabling passive hitstun.
 * 2. trLS_hitNum (BoxHit_3 / Idx 980002):
 *    Displays floating damage numbers via DamageNumUIRoot.Cur when hits
 *    are dealt by a lingering/off-field squad teammate whose numbers
 *    BattleUtils.ShouldShowDamageNumber suppresses after switching away.
 * 3. trLS_masterDmg (BoxHit_2 / Idx 980004):
 *    Scales total damage in Master Mode using a pure multiplicative
 *    channel: K(r, N) = ((1 + 0.2 * min(N, r)) / (1 + 0.2 * N)) ^ 2.
 * ===================================================================== */
(function () {
  if (typeof trigFuncs === "undefined") return;

  function num(v) {
    if (v === undefined || v === null) return 0;
    if (typeof v === "number") return v;
    if (typeof v === "object" && typeof v.value__ === "number") return v.value__;
    var x = Number(v);
    return isFinite(x) ? x : 0;
  }

  function fpToFloat(v) {
    if (typeof v === "number") return v;
    try { if (typeof Util_1 !== "undefined" && Util_1.U && Util_1.U.FpToFloat) return Number(Util_1.U.FpToFloat(v)); } catch (e) { }
    var x = Number(v);
    return isFinite(x) ? x : NaN;
  }

  function floatToFp(v) {
    try { if (typeof Util_1 !== "undefined" && Util_1.U && Util_1.U.FloatToFp) return Util_1.U.FloatToFp(v); } catch (e) { }
    return v;
  }

  function sameActor(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    try { if (a.Pointer && b.Pointer && typeof a.Pointer.Equals === "function" && a.Pointer.Equals(b.Pointer)) return true; } catch (e) { }
    try { var ua = num(a.UniqueId), ub = num(b.UniqueId); if (ua > 0 && ua === ub) return true; } catch (e2) { }
    return false;
  }

  function isBenchedSquadActor(actor) {
    try {
      var st = globalThis.__LS_SQUAD;
      if (!st || !st.members || !st.members.length) return false;
      var self = null;
      try {
        if (typeof csharp_1 !== "undefined" && csharp_1.GamePlay && csharp_1.GamePlay.BattleBase && csharp_1.GamePlay.BattleBase.Cur) {
          self = csharp_1.GamePlay.BattleBase.Cur.PlayerSelf;
        }
      } catch (e0) { }
      if (!self && st.battle) self = st.battle.PlayerSelf;
      if (!self || sameActor(actor, self)) return false;
      for (var i = 0; i < st.members.length; i++) {
        var m = st.members[i];
        if (m && m.actor && !m.dead && m.idx !== st.active && sameActor(m.actor, actor)) return true;
      }
    } catch (e1) { }
    return false;
  }

  trigFuncs.trLS_lingerBehit = function (actor, node, paramSet, hitRes) {
    try {
      if (!actor || !hitRes) return false;
      if (!globalThis.__lsSquadOwns) return false;
      var tag = globalThis.__lsTag;
      var lingering = !!(tag && typeof tag.isLingeringActor === "function" && tag.isLingeringActor(actor));
      var benched = !lingering && isBenchedSquadActor(actor);
      if (!lingering && !benched) return false;

      /* Option A invulnerability: 0 damage + no passive hitstun, while keeping lingering BehitBox active for parry/guard */
      try { hitRes.IncomingDamageScale = floatToFp(0); } catch (e0) { }
      try { if (typeof hitRes.MultiplyTotalDamageScaleBy === "function") hitRes.MultiplyTotalDamageScaleBy(floatToFp(0)); } catch (e1) { }
      try { hitRes.DestPassiveActionEnable = false; } catch (e2) { }
      try { hitRes.DamageNumberEnable = false; } catch (e3) { }
      try { hitRes.SkipDamageStatistics = true; } catch (e4) { }

      /* Preserve hit VFX if lingering Block/Parry (BattleActorBehitType.Block == 4); suppress hurt flashes */
      try {
        var blk = 4;
        if (typeof csharp_1 !== "undefined" && csharp_1.GamePlay && csharp_1.GamePlay.BattleActorBehitType &&
            csharp_1.GamePlay.BattleActorBehitType.Block !== undefined) {
          blk = num(csharp_1.GamePlay.BattleActorBehitType.Block);
        }
        if (benched || num(hitRes.BeHitType) !== blk) hitRes.HitEffEnable = false;
      } catch (e5) { }
      return true;
    } catch (e) { return false; }
  };

  trigFuncs.trLS_hitNum = function (actor, node, paramSet, hitRes) {
    try {
      if (!actor || !hitRes || !hitRes.Target) return false;
      if (!globalThis.__lsSquadOwns) return false;
      var CS = (typeof csharp_1 !== "undefined") ? csharp_1 : null;
      if (!CS || !CS.GamePlay) return false;

      /* Respect user setting if player explicitly hid all damage numbers */
      try {
        var sm = CS.SettingsManager && CS.SettingsManager.Instance;
        if (sm && sm.MiscSettings && sm.MiscSettings.HideDamageNum) return false;
      } catch (eSm) { }

      var dmg = fpToFloat(hitRes.DamageTotal);
      if (!(dmg > 0)) return false;

      var att = hitRes.Attacker || actor;
      var battle = null;
      try {
        if (typeof BattleJs_1 !== "undefined" && BattleJs_1.default && BattleJs_1.default.Instance) {
          battle = BattleJs_1.default.Instance.Battle;
        }
      } catch (eB) { }
      var ps = battle ? battle.PlayerSelf : null;
      var rc = att;
      try { if (att && att.RootCaster) rc = att.RootCaster; } catch (eRc) { }

      /* Do not double-draw hits belonging to the currently active PlayerSelf */
      if (ps && (sameActor(rc, ps) || sameActor(actor, ps))) return false;
      var bu = CS.GamePlay.BattleUtils;
      try {
        if (bu && typeof bu.ShouldShowDamageNumber === "function" && bu.ShouldShowDamageNumber(att, hitRes.Target)) {
          return false;
        }
      } catch (eSh) { }

      /* Resolve enemy hit display world position */
      var posV2 = null;
      try {
        if (typeof hitRes.Target.GetGlobalPosByBindPosType === "function" && Util_1 && Util_1.U && Util_1.U.Fp2ToVector2) {
          var centerEnum = (CS.GamePlay.ActorBindPos && CS.GamePlay.ActorBindPos.Center !== undefined)
            ? CS.GamePlay.ActorBindPos.Center : 1;
          posV2 = Util_1.U.Fp2ToVector2(hitRes.Target.GetGlobalPosByBindPosType(centerEnum));
        }
      } catch (ePos1) { posV2 = null; }
      if (!posV2) {
        try {
          var tp = hitRes.Target.Position;
          if (tp && CS.UnityEngine && CS.UnityEngine.Vector2) {
            posV2 = new CS.UnityEngine.Vector2(num(tp.x), num(tp.y) + 0.9);
          }
        } catch (ePos2) { }
      }
      if (!posV2) return false;

      var root = CS.GamePlay.DamageNumUIRoot && CS.GamePlay.DamageNumUIRoot.Cur;
      if (root) {
        var dt = num(hitRes.DamageType);
        var isCrit = (dt === 2 || String(hitRes.DamageType) === "Critical");
        var elem = 0; try { elem = hitRes.DamageElement; } catch (eEl) { elem = 0; }
        var elemN = num(elem);
        var cat = isCrit ? root.Critical : (elemN > 0 ? root.Element : root.Normal);
        if (!cat) cat = root.Normal;
        if (cat && typeof cat.ShowNumber === "function") {
          var face = num(hitRes.AttackFace) || 1;
          var uid = 0; try { uid = num(hitRes.Target.UniqueId) || 0; } catch (eU) { }
          cat.ShowNumber(dmg, face, posV2, false, uid, elem);
          return true;
        }
      }
      if (bu && typeof bu.ShowDamageNumber === "function") {
        bu.ShowDamageNumber(dmg, posV2);
        return true;
      }
      return false;
    } catch (e) { return false; }
  };

  trigFuncs.trLS_masterDmg = function (actor, node, paramSet, hitRes) {
    try {
      if (!actor || !hitRes) return false;
      var G = globalThis;
      if (!G.__lsSquadOwns || !G.__lsMasterModeOn) return false;
      if (typeof G.__lsMasterDmgScale !== "function") return false;
      var att = hitRes.Attacker || actor;
      var rc = att;
      try { if (att && att.RootCaster) rc = att.RootCaster; } catch (eRc) { }
      var heroId = 0;
      try { heroId = num(rc && rc.BaseID) || num(actor.BaseID) || 0; } catch (eId) { }
      if (!(heroId > 0)) return false;
      var k = Number(G.__lsMasterDmgScale(heroId));
      if (!isFinite(k) || k <= 0 || k >= 0.9999) return false;
      if (typeof hitRes.MultiplyTotalDamageScaleBy === "function") {
        var dBefore = NaN, dAfter = NaN;
        try { dBefore = fpToFloat(hitRes.DamageTotal); } catch (eDb) { }
        hitRes.MultiplyTotalDamageScaleBy(floatToFp(k));
        try { dAfter = fpToFloat(hitRes.DamageTotal); } catch (eDa) { }
        try {
          if (typeof G.__lsSquadLog === "function") {
            var rLog = (typeof G.__lsMasterRoomIndex === "function") ? G.__lsMasterRoomIndex() : 0;
            var nLog = (typeof G.__lsMasterNonDmgCount === "function") ? G.__lsMasterNonDmgCount(heroId) : 0;
            var seen = (G.__lsMasterHitLogSeen = G.__lsMasterHitLogSeen || {});
            var lk = heroId + "@" + rLog;
            if (seen[lk] !== k.toFixed(4)) {
              seen[lk] = k.toFixed(4);
              G.__lsSquadLog("master hit applied id=" + heroId + " r=" + rLog + " N=" + nLog + " K=" + k.toFixed(4) +
                " dmg=" + (isFinite(dBefore) ? dBefore.toFixed(1) : "?") + "->" + (isFinite(dAfter) ? dAfter.toFixed(1) : "?"));
            }
          }
        } catch (eLog) { }
        return true;
      }
      return false;
    } catch (e) { return false; }
  };
})();
