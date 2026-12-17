/* =====================================================================
 * cross-tag: Quick Sell Rewards ("简化出售确认")
 * Appended to:
 *   - data/js/window/battle/BattleChooseStrategy
 *   - data/js/window/battle/BattleChoosePotential
 *   - data/js/window/battle/BattleChoosePotential_Standard
 * When enabled via Cross Tag settings ("quickSell" === "on"), selling/
 * giving up Potentials and Tactics skips hold-to-confirm and the
 * secondary confirmation dialog.
 * ===================================================================== */
(function () {
  "use strict";
  var G = globalThis;
  var C = (typeof exports !== "undefined" && exports && exports.default) ? exports.default : null;
  if (!C || !C.prototype || Object.prototype.hasOwnProperty.call(C.prototype, "__lsQuickSellHook")) return;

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

  function isQuickSellOn() {
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache.quickSell !== undefined) {
        return G.__lsSquadOptsCache.quickSell === "on";
      }
      if (typeof G.__lsSquad_getOpt === "function") {
        return G.__lsSquad_getOpt("quickSell") === "on";
      }
      if (cs && cs.System && cs.System.IO && cs.System.IO.File) {
        var cfgPath = resolveCfgPath();
        if (cs.System.IO.File.Exists(cfgPath)) {
          var txt = cs.System.IO.File.ReadAllText(cfgPath);
          var obj = txt ? JSON.parse(String(txt)) : null;
          if (obj) {
            G.__lsSquadOptsCache = G.__lsSquadOptsCache || {};
            G.__lsSquadOptsCache.quickSell = (String(obj.quickSell) === "on") ? "on" : "off";
            return G.__lsSquadOptsCache.quickSell === "on";
          }
        }
      }
    } catch (e) { }
    return false;
  }

  function getUI() {
    if (typeof UIUtil_1 !== "undefined" && UIUtil_1 && UIUtil_1.default) return UIUtil_1.default;
    try { var m = require("../../Core/UIUtil") || require("Core/UIUtil"); return m && m.default; } catch (e) { return null; }
  }
  function getWindowUtil() {
    if (typeof WindowUtil_1 !== "undefined" && WindowUtil_1 && WindowUtil_1.default) return WindowUtil_1.default;
    try { var m = require("../../Core/WindowUtil") || require("Core/WindowUtil"); return m && m.default; } catch (e) { return null; }
  }
  function getTextUtil() {
    if (typeof TextUtil_1 !== "undefined" && TextUtil_1 && TextUtil_1.TextUtil) return TextUtil_1.TextUtil;
    try { var m = require("../../Core/TextUtil") || require("Core/TextUtil"); return m && m.TextUtil; } catch (e) { return null; }
  }
  function getAudioUtil() {
    if (typeof AudioUtil_1 !== "undefined" && AudioUtil_1 && AudioUtil_1.default) return AudioUtil_1.default;
    try { var m = require("../../Core/AudioUtil") || require("Core/AudioUtil"); return m && m.default; } catch (e) { return null; }
  }
  function getBreedDefine() {
    if (typeof BattleBreedRunDefine_1 !== "undefined" && BattleBreedRunDefine_1) return BattleBreedRunDefine_1;
    try { return require("GamePlay/BattleBreedRun/BattleBreedRunDefine"); } catch (e) { return null; }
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

  function syncQuitButtonMode(btn, onTrigger) {
    if (!btn) return;
    try {
      var act = resolveButtonAction(btn);
      var bindTarget = (btn.gameObject) ? btn : act;
      if (!act) return;
      if (act.__lsOrigHoldTime === undefined) {
        act.__lsOrigHoldTime = (typeof act.HoldTime === "number") ? act.HoldTime : 0;
        act.__lsOrigShowHold = (typeof act.ShowHoldProgress === "boolean") ? act.ShowHoldProgress : true;
      }
      if (!act.__lsQuickClickBound) {
        var UI = getUI();
        if (UI && typeof UI.BindButtonEvent === "function" && bindTarget && bindTarget.gameObject) {
          UI.BindButtonEvent(bindTarget, function () {
            if (isQuickSellOn()) onTrigger();
          });
          act.__lsQuickClickBound = 1;
        }
      }
      if (isQuickSellOn()) {
        if (typeof act.HoldTime === "number") act.HoldTime = 0;
        if (typeof act.ShowHoldProgress === "boolean") act.ShowHoldProgress = false;
        if (typeof act.SetMaxClickDelay === "function") act.SetMaxClickDelay(0);
      } else {
        if (typeof act.HoldTime === "number" && act.__lsOrigHoldTime !== undefined) act.HoldTime = act.__lsOrigHoldTime;
        if (typeof act.ShowHoldProgress === "boolean" && act.__lsOrigShowHold !== undefined) act.ShowHoldProgress = act.__lsOrigShowHold;
      }
    } catch (e) { }
  }

  var clsName = String(C.name || "");

  if (clsName === "BattleChooseStrategy") {
    var origSetupStr = C.prototype.SetupWindow;
    C.prototype.SetupWindow = function () {
      var r = origSetupStr ? origSetupStr.apply(this, arguments) : undefined;
      var self = this;
      try { syncQuitButtonMode(this.R && this.R.BtnQuitStrategy, function () { self.OnBtnQuit(); }); } catch (e) { }
      return r;
    };

    var origSetContentStr = C.prototype.SetContent;
    C.prototype.SetContent = function () {
      this.__lsQuitBusy = false;
      var r = origSetContentStr ? origSetContentStr.apply(this, arguments) : undefined;
      var self = this;
      try { syncQuitButtonMode(this.R && this.R.BtnQuitStrategy, function () { self.OnBtnQuit(); }); } catch (e) { }
      return r;
    };

    var origActiveStr = C.prototype.ActiveStrategyList;
    C.prototype.ActiveStrategyList = function () {
      var r = origActiveStr ? origActiveStr.apply(this, arguments) : undefined;
      var self = this;
      try { syncQuitButtonMode(this.R && this.R.BtnQuitStrategy, function () { self.OnBtnQuit(); }); } catch (e) { }
      return r;
    };

    var origOnBtnQuit = C.prototype.OnBtnQuit;
    C.prototype.OnBtnQuit = async function () {
      if (this.__lsQuitBusy || this.m_skip || this.confirming) return;
      this.__lsQuitBusy = true;
      try {
        return await origOnBtnQuit.apply(this, arguments);
      } catch (eQ) {
        this.__lsQuitBusy = false;
        throw eQ;
      }
    };
  } else if (clsName === "BattleChoosePotential") {
    var origSetContentPot = C.prototype.SetContent;
    C.prototype.SetContent = async function () {
      this.__lsQuitBusy = false;
      return origSetContentPot ? await origSetContentPot.apply(this, arguments) : undefined;
    };

    var origOnQuitPot = C.prototype.OnQuitClick;
    C.prototype.OnQuitClick = async function () {
      if (this.confirming || this.__lsQuitBusy || (typeof this.m_confirmSelectIndex === "number" && this.m_confirmSelectIndex >= 0)) return;
      if (!isQuickSellOn()) {
        return origOnQuitPot ? await origOnQuitPot.apply(this, arguments) : undefined;
      }
      this.__lsQuitBusy = true;
      this.confirming = true;
      try {
        var Def = getBreedDefine();
        var EMode = Def && Def.EChooseStragetyMode;
        var isPvpOrDc = EMode && (this.mode == EMode.Pvp || this.mode == EMode.DeadCells);
        if (!isPvpOrDc) {
          var WU = getWindowUtil();
          var TU = getTextUtil();
          var AU = getAudioUtil();
          if (WU && TU && typeof TU.GetGiveupResLocale === "function") {
            WU.QueueMessages(TU.GetGiveupResLocale("Input_QuitPotentialSuccess", this.strategy, true), 4);
          }
          if (AU && typeof AU.PlaySoundUI === "function") {
            AU.PlaySoundUI("sfx_ui_09");
          }
        }
        return await this.doQuit();
      } catch (eQp) {
        this.confirming = false;
        this.__lsQuitBusy = false;
        throw eQp;
      }
    };
  } else if (clsName === "BattleChoosePotential_Standard") {
    var origSetupStd = C.prototype.SetupWindow;
    C.prototype.SetupWindow = function () {
      var r = origSetupStd ? origSetupStd.apply(this, arguments) : undefined;
      var self = this;
      try { syncQuitButtonMode(this.R && (this.R.BtnActionQuitPotentail || this.R.BtnQuitPotentail), function () { self.OnQuitClick(); }); } catch (e) { }
      return r;
    };

    var origRefBtnStd = C.prototype.RefreshButtonState;
    C.prototype.RefreshButtonState = async function () {
      var self = this;
      try { syncQuitButtonMode(this.R && (this.R.BtnActionQuitPotentail || this.R.BtnQuitPotentail), function () { self.OnQuitClick(); }); } catch (e) { }
      return origRefBtnStd ? await origRefBtnStd.apply(this, arguments) : undefined;
    };
  }

  C.prototype.__lsQuickSellHook = 1;
})();
