/* =====================================================================
 * cross-tag: Skip Other Hold Prompts ("跳过其他长按")
 * Appended to:
 *   - data/js/gameplay/battlebreedprepare/SceneUIFesSelect
 *   - data/js/window/BattleChallengeFesActor
 *   - data/js/window/BattleChallengeFesActor_Mobile
 *   - data/js/gameplay/bossrush/BossRushSelectActor
 *   - data/js/gameplay/bossrush/BossRushSelectActor_Mobile
 *   - data/js/gameplay/bossrush/BossRushCoopSelectActor
 *   - data/js/window/FinalBossSelectFes
 *
 * When enabled via Cross Tag settings ("skipHold" === "on"), hold-to-confirm
 * deploy/start buttons after selecting Evotypes use an ultra-short hold
 * (0.08s) instead of long holds (excludes destructive delete/unlock holds,
 * and on SceneUIFesSelect keeps BtnFight at full hold time until required
 * Evotypes are selected so picking the 1st Evotype never jumps to hero #2).
 * ===================================================================== */
(function () {
  "use strict";
  var G = globalThis;
  var C = (typeof exports !== "undefined" && exports && exports.default) ? exports.default : null;
  if (!C || !C.prototype || Object.prototype.hasOwnProperty.call(C.prototype, "__lsQuickHoldHook")) return;

  var cs = (typeof csharp_1 !== "undefined" && csharp_1) ? csharp_1 : null;
  if (!cs) { try { cs = require("csharp"); } catch (e0) { } }

  function resolveCfgPath() {
    try {
      var r = "@ROOT@";
      if (r && r.indexOf("@ROOT") !== 0) return r.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_only/squad_select.json";
    } catch (eR) { }
    try {
      var UE = cs && cs.UnityEngine;
      var pd = UE && UE.Application && UE.Application.persistentDataPath ? String(UE.Application.persistentDataPath) : "";
      if (pd) return pd.replace(/\\/g, "/").replace(/\/+$/, "") + "/local_squad_select.json";
    } catch (eP) { }
    return "@ROOT@/local_only/squad_select.json";
  }

  function isSkipHoldOn() {
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.skipHold !== undefined) {
        return G.__lsSquadOptsCache.skipHold === "on";
      }
      if (typeof G.__lsSquad_getOpt === "function") {
        return G.__lsSquad_getOpt("skipHold") === "on";
      }
      if (cs && cs.System && cs.System.IO && cs.System.IO.File) {
        var cfgPath = resolveCfgPath();
        if (cs.System.IO.File.Exists(cfgPath)) {
          var txt = cs.System.IO.File.ReadAllText(cfgPath);
          var obj = txt ? JSON.parse(String(txt)) : null;
          if (obj) {
            G.__lsSquadOptsCache = G.__lsSquadOptsCache || {};
            G.__lsSquadOptsCache.skipHold = (String(obj.skipHold) === "on") ? "on" : "off";
            return G.__lsSquadOptsCache.skipHold === "on";
          }
        }
      }
    } catch (e) { }
    return false;
  }

  function getFesPickedInfo(w) {
    var picked = 0;
    try {
      var dbMod = (typeof DataBinding_1 !== "undefined" && DataBinding_1) ? DataBinding_1 : require("DataBinding");
      var fac = dbMod && dbMod.DB && dbMod.DB.TeamData && dbMod.DB.TeamData.Value && dbMod.DB.TeamData.Value.factors;
      if (fac) picked = (typeof fac.size === "number") ? (fac.size | 0) : 0;
    } catch (eP) { }
    var need = 2;
    try {
      if (w && typeof w.CanChooseFesCount === "function") need = Math.min(2, Math.max(0, w.CanChooseFesCount() | 0));
    } catch (eN) { }
    return { picked: picked, need: need };
  }

  function canShortConfirmFes(w) {
    if (!isSkipHoldOn() || !w) return false;
    if (Date.now() < (w.__lsQhWaitUntil || 0)) return false;
    var info = getFesPickedInfo(w);
    return info.picked >= info.need;
  }

  function resolveButtonAction(btn) {
    if (!btn) return null;
    if (typeof btn.HoldTime === "number") return btn;
    try {
      var U = (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) ? Util_1.U : null;
      if (U && typeof U.GetComponent === "function" && cs && cs.GamePlay && cs.GamePlay.ButtonAction) {
        return U.GetComponent(btn, cs.GamePlay.ButtonAction) || btn;
      }
    } catch (e) { }
    return btn;
  }

  var SHORT_HOLD_SEC = 0.08; // ultra-short native hold (~80ms) for pointer and keyboard/gamepad HoldInputTag

  function syncHoldButtonMode(owner, btn, condFn) {
    if (!owner || !btn) return;
    try {
      var act = resolveButtonAction(btn);
      if (!act || typeof act.HoldTime !== "number") return;
      var shouldShort = condFn ? !!condFn(owner) : isSkipHoldOn();
      if (shouldShort) {
        if (act.HoldTime > SHORT_HOLD_SEC + 0.02) {
          act.__lsQhOrigHoldTime = act.HoldTime;
        } else if (act.__lsQhOrigHoldTime === undefined) {
          act.__lsQhOrigHoldTime = act.HoldTime;
        }
        act.HoldTime = SHORT_HOLD_SEC;
      } else {
        if (act.HoldTime > SHORT_HOLD_SEC + 0.02) {
          act.__lsQhOrigHoldTime = act.HoldTime;
        } else if (typeof act.__lsQhOrigHoldTime === "number" && act.__lsQhOrigHoldTime > SHORT_HOLD_SEC + 0.02) {
          act.HoldTime = act.__lsQhOrigHoldTime;
        }
      }
    } catch (e) { }
  }

  function wrapPressRelease(proto, pressName, releaseName) {
    if (pressName && typeof proto[pressName] === "function") {
      var origP = proto[pressName];
      proto[pressName] = function () {
        this.__lsQhPressActive = true;
        this.__lsQhFiredInPress = false;
        return origP.apply(this, arguments);
      };
    }
    if (releaseName && typeof proto[releaseName] === "function") {
      var origR = proto[releaseName];
      proto[releaseName] = function () {
        this.__lsQhPressActive = false;
        var self = this;
        try {
          if (typeof setTimeout === "function") {
            setTimeout(function () { self.__lsQhFiredInPress = false; }, 100);
          } else {
            self.__lsQhFiredInPress = false;
          }
        } catch (eT) { this.__lsQhFiredInPress = false; }
        return origR.apply(this, arguments);
      };
    }
  }

  function guardTriggerMethod(proto, methodName, releaseMethodName, condFn, afterArmFn) {
    var orig = proto[methodName];
    if (typeof orig !== "function") return;
    var guardKey = "__lsQhLast_" + methodName;
    proto[methodName] = function () {
      if (isSkipHoldOn()) {
        if (this.__lsQhFiredInPress) return;
        var now = Date.now();
        var prev = this[guardKey] || 0;
        if (now - prev < 260) return;
        if (condFn && now < (this.__lsQhWaitUntil || 0)) return;
        this[guardKey] = now;
        this.__lsQhFiredInPress = true;
        if (afterArmFn) { try { afterArmFn(this); } catch (eA) { } }
        if (!this.__lsQhPressActive) {
          var self = this;
          try {
            if (typeof setTimeout === "function") {
              setTimeout(function () { self.__lsQhFiredInPress = false; }, 100);
            } else {
              this.__lsQhFiredInPress = false;
            }
          } catch (eT2) { this.__lsQhFiredInPress = false; }
        }
        if (releaseMethodName && typeof this[releaseMethodName] === "function") {
          try { this[releaseMethodName](); } catch (eR) { }
        }
      }
      return orig.apply(this, arguments);
    };
  }

  function wrapSync(proto, methodName, getBtn, condFn, extraBeforeFn) {
    var orig = proto[methodName];
    if (typeof orig !== "function") return;
    proto[methodName] = function () {
      if (extraBeforeFn) { try { extraBeforeFn(this); } catch (eB) { } }
      var r = orig.apply(this, arguments);
      var self = this;
      try { syncHoldButtonMode(this, getBtn(this), condFn); } catch (e) { }
      if (r && typeof r.then === "function") {
        r.then(function () {
          try { syncHoldButtonMode(self, getBtn(self), condFn); } catch (e2) { }
        }, function () { });
      }
      return r;
    };
  }

  var P = C.prototype;
  var clsName = String(C.name || "");

  if (clsName === "SceneUIFesSelect") {
    var getFesBtn = function (w) { return w && w.R && w.R.BtnFight; };
    var armFesCooldown = function (w, ms) {
      if (!w) return;
      var waitMs = ms || 250;
      w.__lsQhWaitUntil = Date.now() + waitMs;
      try { syncHoldButtonMode(w, getFesBtn(w), canShortConfirmFes); } catch (eNow) { }
      try {
        if (typeof setTimeout === "function") {
          setTimeout(function () {
            try { syncHoldButtonMode(w, getFesBtn(w), canShortConfirmFes); } catch (eS) { }
          }, waitMs + 25);
        }
      } catch (eT) { }
    };
    wrapPressRelease(P, "OnFightPress", "OnFightRelease");
    wrapSync(P, "Init", getFesBtn, canShortConfirmFes, function (w) { armFesCooldown(w, 300); });
    wrapSync(P, "InitUI", getFesBtn, canShortConfirmFes);
    wrapSync(P, "ChangeHoldTime", getFesBtn, canShortConfirmFes);
    wrapSync(P, "UpdateButtonShow", getFesBtn, canShortConfirmFes);
    wrapSync(P, "ChangeStartBtn", getFesBtn, canShortConfirmFes);
    wrapSync(P, "OnBackClick", getFesBtn, canShortConfirmFes);
    if (typeof P.OnFactorConfirmClick2 === "function") {
      var origFc2 = P.OnFactorConfirmClick2;
      P.OnFactorConfirmClick2 = function () {
        armFesCooldown(this, 250);
        var r = origFc2.apply(this, arguments);
        try { syncHoldButtonMode(this, getFesBtn(this), canShortConfirmFes); } catch (eF2) { }
        return r;
      };
    }
    if (typeof P.OnFactorConfirmClick === "function") {
      var origFc = P.OnFactorConfirmClick;
      P.OnFactorConfirmClick = async function () {
        armFesCooldown(this, 250);
        try { syncHoldButtonMode(this, getFesBtn(this), canShortConfirmFes); } catch (eF0) { }
        var r = await origFc.apply(this, arguments);
        try { syncHoldButtonMode(this, getFesBtn(this), canShortConfirmFes); } catch (eF1) { }
        return r;
      };
    }
    guardTriggerMethod(P, "OnFightClick", "OnFightRelease", canShortConfirmFes, function (w) {
      armFesCooldown(w, 300);
    });
    G.__lsQuickHold_onFesAdvance = function (w) {
      if (!w) return;
      w.__lsQhLast_OnFightClick = Date.now();
      w.__lsQhFiredInPress = true;
      if (!w.__lsQhPressActive) {
        try {
          if (typeof setTimeout === "function") {
            setTimeout(function () { w.__lsQhFiredInPress = false; }, 100);
          } else {
            w.__lsQhFiredInPress = false;
          }
        } catch (eT3) { w.__lsQhFiredInPress = false; }
      }
      armFesCooldown(w, 350);
      try { syncHoldButtonMode(w, getFesBtn(w), canShortConfirmFes); } catch (eAdv) { }
    };
  } else if (clsName === "BattleChallengeFesActor") {
    var getChBtn = function (w) { return w && w.R && w.R.ButtonConfirm; };
    wrapPressRelease(P, "OnConfirmPress", "OnConfirmRelease");
    wrapSync(P, "SetupWindow", getChBtn);
    wrapSync(P, "InitWindow", getChBtn);
    wrapSync(P, "OnSelectIndexChanged", getChBtn);
    guardTriggerMethod(P, "OnConfirmClick", "OnConfirmRelease");
  } else if (clsName === "BossRushSelectActor") {
    var getBrBtn = function (w) { return w && w.R && w.R.ButtonConfirmSingle; };
    wrapPressRelease(P, "OnConfirmPress", "OnConfirmRelease");
    wrapSync(P, "SetupWindow", getBrBtn);
    wrapSync(P, "SetSingle", getBrBtn);
    wrapSync(P, "InitWindow", getBrBtn);
    wrapSync(P, "OnSelectIndexChanged", getBrBtn);
    guardTriggerMethod(P, "StartBossRush", "OnConfirmRelease");
  } else if (clsName === "BossRushCoopSelectActor") {
    var getBrcBtn = function (w) { return w && w.R && w.R.ButtonEnter; };
    wrapSync(P, "SetupWindow", getBrcBtn);
    wrapSync(P, "InitWindow", getBrcBtn);
    wrapSync(P, "UpdateStatus", getBrcBtn);
    guardTriggerMethod(P, "StartBossRush", null);
  } else if (clsName === "FinalBossSelectFes") {
    var getFbBtn = function (w) { return w && w.R && w.R.ButtonConfirm; };
    wrapSync(P, "SetupWindow", getFbBtn);
    wrapSync(P, "InitWindow", getFbBtn);
    guardTriggerMethod(P, "OnButtonConfirm", null);
  }

  P.__lsQuickHoldHook = 1;
})();
