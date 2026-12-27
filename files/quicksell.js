/* =====================================================================
 * cross-tag: Quick Sell Rewards & Auto-Sell ("简化出售确认 / 满潜自动出售 / 自动出售策略")
 * Appended to:
 *   - data/js/window/battle/BattleChooseStrategy
 *   - data/js/window/battle/BattleChoosePotential
 *   - data/js/window/battle/BattleChoosePotential_Standard
 * Options:
 *   - "quickSell"        === "on": skip hold-to-confirm & secondary confirmation dialog.
 *   - "autoSellFullPot"  === "on": auto-sell excess damage-bonus Potentials when full-potential.
 *   - "autoSellStrategy" === "on": auto-sell obtained Tactics & upgrades (excludes Black Market).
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

  function isOptOn(key) {
    try {
      if (G.__lsSquadOptsCache && G.__lsSquadOptsCache[key] !== undefined) {
        return G.__lsSquadOptsCache[key] === "on";
      }
      if (typeof G.__lsSquad_getOpt === "function") {
        return G.__lsSquad_getOpt(key) === "on";
      }
      if (cs && cs.System && cs.System.IO && cs.System.IO.File) {
        var cfgPath = resolveCfgPath();
        if (cs.System.IO.File.Exists(cfgPath)) {
          var txt = cs.System.IO.File.ReadAllText(cfgPath);
          var obj = txt ? JSON.parse(String(txt)) : null;
          if (obj) {
            G.__lsSquadOptsCache = G.__lsSquadOptsCache || {};
            var keys = ["quickSell", "autoSellFullPot", "autoSellStrategy"];
            for (var i = 0; i < keys.length; i++) {
              var k = keys[i];
              if (obj[k] !== undefined) G.__lsSquadOptsCache[k] = (String(obj[k]) === "on") ? "on" : "off";
            }
            return G.__lsSquadOptsCache[key] === "on";
          }
        }
      }
    } catch (e) { }
    return false;
  }
  function isQuickSellOn() { return isOptOn("quickSell"); }

  function getXlsx() {
    if (typeof Xlsx_1 !== "undefined" && Xlsx_1 && Xlsx_1.Xlsx) return Xlsx_1.Xlsx;
    try { var m = require("Gen/Xlsx"); return m && m.Xlsx; } catch (e) { return null; }
  }
  function getUtil() {
    if (typeof Util_1 !== "undefined" && Util_1 && Util_1.U) return Util_1.U;
    try { var m = require("../../Core/Util") || require("Core/Util"); return m && m.U; } catch (e) { return null; }
  }
  function getBattleJs() {
    if (typeof BattleJs_1 !== "undefined" && BattleJs_1 && BattleJs_1.default) return BattleJs_1.default;
    try { var m = require("GamePlay/Battle/BattleJs"); return m && m.default; } catch (e) { return null; }
  }
  function getBreedRunBase() {
    if (typeof BattleBreedRunBase_1 !== "undefined" && BattleBreedRunBase_1 && BattleBreedRunBase_1.default) return BattleBreedRunBase_1.default;
    try { var m = require("GamePlay/BattleBreedRun/BattleBreedRunBase"); return m && m.default; } catch (e) { return null; }
  }
  function isBlackMarketStrategy(win) {
    try {
      // EBreedDungeonRoomType.HpShop === 17 ("黑市空间")
      var bjs = getBattleJs();
      var dun = (bjs && bjs.Instance && typeof bjs.Instance.TryGetBreedDungeon === "function") ? bjs.Instance.TryGetBreedDungeon() : null;
      if (dun && dun.currentRoom && Number(dun.currentRoom.roomType) === 17) return true;
      var brb = getBreedRunBase();
      var bbr = brb && brb.SilentInstance;
      if (bbr && bbr.currentRoom && Number(bbr.currentRoom.roomType) === 17) return true;
      // EBreedDungeonDeviceType.AttrToRes === 20 (Black Market HP-max exchange devices, incl. 2016 GetSpecialBlessCount)
      var devId = Number((win && (win.interactDeviceId || (win.strategy && win.strategy.fromDeviceId))) || 0);
      if (devId > 0) {
        var X = getXlsx();
        var dConf = (X && X.BreedDungeonDeviceConf && typeof X.BreedDungeonDeviceConf.Get === "function") ? X.BreedDungeonDeviceConf.Get(devId, 3) : null;
        if (dConf && Number(dConf.type) === 20) return true;
      }
    } catch (e) { }
    return false;
  }
  function shouldAutoSellStrategy(win) {
    if (!isOptOn("autoSellStrategy")) return false;
    if (!win || !win.strategy || !Array.isArray(win.strategy.rewards) || win.strategy.rewards.length === 0) return false;
    var Def = getBreedDefine();
    var EMode = Def && Def.EChooseStragetyMode;
    if (EMode && win.mode == EMode.Pvp) return false;
    // Auto-sell obtained Tactics (PreferedBless === 1) and Tactic Upgrades (UpgradeBless === 6)
    var rt = Number(win.strategy.rewardType);
    if (rt !== 1 && rt !== 6) return false;
    if (isBlackMarketStrategy(win)) return false;
    return true;
  }
  function isPotentialFullDamageOnly(win) {
    if (!win || !win.strategy || !Array.isArray(win.strategy.rewards) || win.strategy.rewards.length === 0) return false;
    var Def = getBreedDefine();
    var EMode = Def && Def.EChooseStragetyMode;
    if (EMode && (win.mode == EMode.Pvp || win.mode == EMode.DeadCells)) return false;
    // EBreedDungeonStageSelectRewardType.Potential === 3
    if (Number(win.strategy.rewardType) !== 3) return false;
    var X = getXlsx();
    if (!X || !X.BaseActorPotentialConf || typeof X.BaseActorPotentialConf.Get !== "function") return false;
    var unlocked = 0, dmgCount = 0;
    for (var i = 0; i < win.strategy.rewards.length; i++) {
      var r = win.strategy.rewards[i];
      if (!r) continue;
      // ERewardLockType.None === 0
      var lk = Number(r.lockType || 0);
      if (lk !== 0) continue;
      unlocked++;
      var pid = (r.skill && r.skill.id) ? Number(r.skill.id) : 0;
      if (!(pid > 0)) return false;
      var conf = X.BaseActorPotentialConf.Get(pid);
      if (conf && conf.isDamageSkill) dmgCount++;
      else return false;
    }
    return unlocked > 0 && unlocked === dmgCount;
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

    var origWaitStr = C.prototype.WaitSelectConfirm;
    C.prototype.WaitSelectConfirm = async function () {
      if (shouldAutoSellStrategy(this) && this.ShopDataSrc) {
        try {
          if (this.R && this.R.Buttons && this.R.Buttons.gameObject) this.R.Buttons.gameObject.SetActive(false);
          var sellIdx = (typeof this.m_selectedIndex === "number" && this.m_selectedIndex >= 0) ? this.m_selectedIndex : 0;
          var dataIdx = sellIdx;
          try {
            if (typeof this.GetDataIndex === "function") {
              var di = this.GetDataIndex(sellIdx);
              if (typeof di === "number" && di >= 0) dataIdx = di;
            }
          } catch (eDi) { }
          this.__lsQuitBusy = true;
          this.confirming = true;
          this.m_skip = true;
          var WU = getWindowUtil(), TU = getTextUtil(), AU = getAudioUtil();
          if (WU && TU && typeof TU.GetGiveupResLocale === "function") {
            WU.QueueMessages(TU.GetGiveupResLocale("Input_QuitStrategySuccess", this.strategy, true), 4, true);
          }
          if (typeof G.__lsSquadLog === "function") {
            try { G.__lsSquadLog("autoSell strategy rt=" + (this.strategy ? this.strategy.rewardType : "?") + " idx=" + dataIdx); } catch (eLogS) { }
          }
          if (AU && typeof AU.PlaySoundUI === "function") AU.PlaySoundUI("sfx_ui_09");
          await this.ShopDataSrc.FuncRequestConfirmSelect(this, dataIdx, true);
          this.m_confirmSelectIndex = dataIdx;
          try { var U0 = getUtil(); if (U0 && typeof U0.SetUIActionLock === "function") U0.SetUIActionLock(false); } catch (eUl) { }
          return dataIdx;
        } catch (eAs) {
          this.__lsQuitBusy = false;
          this.confirming = false;
          this.m_skip = false;
        }
      }
      return origWaitStr ? await origWaitStr.apply(this, arguments) : -1;
    };
  } else if (clsName === "BattleChoosePotential") {
    var origSetContentPot = C.prototype.SetContent;
    C.prototype.SetContent = async function () {
      this.__lsQuitBusy = false;
      return origSetContentPot ? await origSetContentPot.apply(this, arguments) : undefined;
    };

    var origWaitPot = C.prototype.WaitSelectConfirm;
    C.prototype.WaitSelectConfirm = async function () {
      if (isOptOn("autoSellFullPot") && isPotentialFullDamageOnly(this) && this.ShopDataSrc) {
        try {
          var sellIdxP = (typeof this.m_selectedIndex === "number" && this.m_selectedIndex >= 0) ? this.m_selectedIndex : 0;
          this.m_selectedIndex = sellIdxP;
          this.__lsQuitBusy = true;
          this.confirming = true;
          var WUp = getWindowUtil(), TUp = getTextUtil(), AUp = getAudioUtil();
          if (WUp && TUp && typeof TUp.GetGiveupResLocale === "function") {
            WUp.QueueMessages(TUp.GetGiveupResLocale("Input_QuitPotentialSuccess", this.strategy, true), 4, true);
          }
          if (typeof G.__lsSquadLog === "function") {
            try { G.__lsSquadLog("autoSell potential idx=" + sellIdxP); } catch (eLogP) { }
          }
          if (AUp && typeof AUp.PlaySoundUI === "function") AUp.PlaySoundUI("sfx_ui_09");
          await this.ShopDataSrc.FuncRequestConfirmSelect(null, sellIdxP, true);
          this.m_confirmSelectIndex = sellIdxP;
          try { var U1 = getUtil(); if (U1 && typeof U1.SetUIActionLock === "function") U1.SetUIActionLock(false); } catch (eUlp) { }
          return sellIdxP;
        } catch (eAp) {
          this.__lsQuitBusy = false;
          this.confirming = false;
        }
      }
      return origWaitPot ? await origWaitPot.apply(this, arguments) : -1;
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
