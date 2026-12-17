/* =====================================================================
 * cross-tag: Lobby TV ("IOTV") menu entries & 4-item sliding scroll list
 * Appended to data/js/manager/TsDialogManager.
 * - Inserts "EnterSquadTryout" below "Open_BattlePrepareFesActor"
 * - Inserts "EnterSquadChallenge" below "EnterChallengeFromTv"
 * - Inserts "EnterSquadBossRush" below "EnterBossRush"
 * - When a dialog choice list exceeds 5 entries (e.g. IOTV options),
 *   renders a clean 4-row sliding window navigable by mouse wheel,
 *   W/S / Up/Down keys, controller D-pad, and direct click, with scroll
 *   hint placed below the footer prompt so it never overlaps text.
 * ===================================================================== */
(function () {
  var ENTRIES = [
    { func: "EnterSquadTryout", anchor: "Open_BattlePrepareFesActor", locKey: "EntryDialog_IOTV_EnterSquadTryout" },
    { func: "EnterSquadChallenge", anchor: "EnterChallengeFromTv", locKey: "EntryDialog_IOTV_EnterSquadChallenge" },
    { func: "EnterSquadBossRush", anchor: "EnterBossRush", locKey: "EntryDialog_IOTV_EnterSquadBossRush" }
  ];
  var LOGP = "@ROOT@/local_only/squad.log";

  function log(m) {
    try { CS.System.IO.File.AppendAllText(LOGP, new Date().toISOString() + " tv: " + m + "\n"); } catch (e) { }
  }

  function insertBelow(list, func, anchor) {
    if (!list || typeof list.indexOf !== "function") return;
    if (list.indexOf(func) >= 0) return;
    var i = list.indexOf(anchor);
    if (i >= 0) {
      list.splice(i + 1, 0, func);
      return;
    }
    var backIdx = list.indexOf("Back");
    if (backIdx >= 0) list.splice(backIdx, 0, func);
    else list.push(func);
  }

  function findEntryByFunc(funcName) {
    for (var i = 0; i < ENTRIES.length; i++) {
      if (ENTRIES[i].func === funcName) return ENTRIES[i];
    }
    return null;
  }

  try {
    var C = exports && exports.default;
    var P = C && C.prototype;
    if (!P || typeof P.ShowIObjEntries !== "function" || P.__lsTryoutTvHook) return;

    var stockShow = P.ShowIObjEntries;
    P.ShowIObjEntries = function (row) {
      try {
        if (row && row.tag === "IOTV") {
          for (var i = 0; i < ENTRIES.length; i++) {
            insertBelow(row.funcs, ENTRIES[i].func, ENTRIES[i].anchor);
            insertBelow(row.mobileFuncs, ENTRIES[i].func, ENTRIES[i].anchor);
          }
        }
      } catch (e) { log("ShowIObjEntries EXC " + e); }
      return stockShow.apply(this, arguments);
    };

    if (typeof P.CheckExcludeFunc === "function") {
      var stockExcl = P.CheckExcludeFunc;
      P.CheckExcludeFunc = function (funcName, id) {
        var ent = findEntryByFunc(funcName);
        if (ent) {
          try { return stockExcl.call(this, ent.anchor, id); } catch (e) { return false; }
        }
        return stockExcl.apply(this, arguments);
      };
    }

    P.__lsTryoutTvHook = 1;
    log("hooked TsDialogManager for IOTV EnterSquadTryout & EnterSquadChallenge");
  } catch (eOuter) {
    log("init EXC " + eOuter);
  }

  /* 4-option sliding window + mouse wheel / Up-Down scroll when >5 choices */
  try {
    var dm = null, dmb = null, pd = null;
    try { dm = require("Window/Dialog/DialogModule"); } catch (e0) { }
    try { dmb = require("Window/Dialog/DialogModuleBase"); } catch (e1) { }
    try { pd = require("Window/Dialog/PlotDialogue"); } catch (e2) { }

    var StdChoice = dm && dm.Standard && dm.Standard.Choice;
    var BaseRefSel = dmb && dmb.Base && dmb.Base.RefSelection;
    var PDCls = pd && pd.default;

    function resolveSelIndex() {
      try {
        if (dm && dm.Standard && dm.Standard.RefSelectionS && dm.Standard.RefSelectionS.SelectIndex !== undefined) {
          return dm.Standard.RefSelectionS.SelectIndex;
        }
        if (BaseRefSel && BaseRefSel.SelectIndex !== undefined) return BaseRefSel.SelectIndex;
      } catch (e) { }
      return 0;
    }

    function hideHintLabel(choiceInst) {
      try {
        if (choiceInst && choiceInst.__lsScrollHint && choiceInst.__lsScrollHint.gameObject) {
          choiceInst.__lsScrollHint.gameObject.SetActive(false);
        }
      } catch (e) { }
    }

    function paintWindow(choiceInst) {
      var w = choiceInst && choiceInst.__lsWin;
      if (!w) return;
      var list = choiceInst.listChoiceRef;
      if (!list) return;
      for (var i = 0; i < w.win && i < list.length; i++) {
        var ref = list[i];
        if (!ref) continue;
        var itemTxt = w.items[w.offset + i] || "";
        try {
          if (ref.R && ref.R.TextNormal) {
            if (typeof ref.R.TextNormal.TextAuto === "function") ref.R.TextNormal.TextAuto(itemTxt);
            else ref.R.TextNormal.text = itemTxt;
          }
        } catch (eT) { }
      }
      var visIdx = w.idx - w.offset;
      if (visIdx < 0) visIdx = 0;
      if (visIdx >= w.win) visIdx = w.win - 1;
      try {
        if (resolveSelIndex() !== visIdx && typeof choiceInst.OnSelect === "function") {
          choiceInst.OnSelect(visIdx);
        }
      } catch (eS) { }
    }

    if (StdChoice && StdChoice.prototype && !StdChoice.prototype.__lsWinChoiceHook) {
      var origPrepare = StdChoice.prototype.Prepare;
      StdChoice.prototype.Prepare = function () {
        this.__lsWin = null;
        hideHintLabel(this);
        return origPrepare ? origPrepare.apply(this, arguments) : undefined;
      };

      var origShowUI = StdChoice.prototype.showUI;
      StdChoice.prototype.showUI = function (e) {
        if (e && e.length > 5 && this.listChoiceRef && this.listChoiceRef.length >= 4) {
          this.__lsWin = { items: e.slice(), offset: 0, idx: 0, win: 4, total: e.length };
          var sliced = e.slice(0, 4);
          var r = origShowUI.call(this, sliced);
          hideHintLabel(this);
          log("windowed choices active total=" + e.length + " vis=4");
          return r;
        }
        this.__lsWin = null;
        hideHintLabel(this);
        return origShowUI.apply(this, arguments);
      };

      var origUpdate = StdChoice.prototype.Update;
      StdChoice.prototype.Update = function (dt) {
        if (origUpdate) origUpdate.apply(this, arguments);
        var w = this.__lsWin;
        if (!w || !this.Interactive) return;
        try {
          var I = (typeof CS !== "undefined" && CS && CS.UnityEngine && CS.UnityEngine.Input) ? CS.UnityEngine.Input : null;
          var sy = (I && I.mouseScrollDelta) ? Number(I.mouseScrollDelta.y) : 0;
          if (!sy || Math.abs(sy) < 0.05) return;
          var step = sy < 0 ? 1 : -1;
          var maxOff = Math.max(0, w.total - w.win);
          var newOff = Math.max(0, Math.min(maxOff, w.offset + step));
          if (newOff !== w.offset) {
            w.offset = newOff;
            if (w.idx < w.offset) w.idx = w.offset;
            else if (w.idx >= w.offset + w.win) w.idx = w.offset + w.win - 1;
            paintWindow(this);
          } else {
            var nextIdx = Math.max(0, Math.min(w.total - 1, w.idx + step));
            if (nextIdx !== w.idx) {
              w.idx = nextIdx;
              paintWindow(this);
            }
          }
        } catch (eU) { }
      };

      var origClick = StdChoice.prototype.onOptionClick;
      StdChoice.prototype.onOptionClick = function (refObj) {
        var w = this.__lsWin;
        if (!w || !refObj) return origClick ? origClick.apply(this, arguments) : undefined;
        var visIdx = refObj.index;
        var realIdx = w.offset + visIdx;
        if (realIdx < 0 || realIdx >= w.total) return;
        try {
          if (!this.window.isDialog && this.window.liteData && this.window.liteData[1] &&
              this.window.liteData[1].choices && this.window.liteData[1].choices[realIdx] &&
              this.window.liteData[1].choices[realIdx].locked) {
            var op = this.window.liteData[1].choices[realIdx].opr;
            var WU = require("Core/WindowUtil").default;
            var U0 = Util_1 && Util_1.U;
            if (WU && U0) WU.QueueMessages(U0.GetLocale("FuncLocked_" + op));
            return;
          }
        } catch (eLk) { }
        w.idx = realIdx;
        if (visIdx === resolveSelIndex()) {
          if (this.window.isDialog && this.window.KeyPoint) return;
          this.OnChoiceConfirm();
          return;
        }
        if (typeof this.OnSelect === "function") this.OnSelect(visIdx);
      };

      var origConfirm = StdChoice.prototype.OnChoiceConfirm;
      StdChoice.prototype.OnChoiceConfirm = function () {
        var w = this.__lsWin;
        if (!w) return origConfirm ? origConfirm.apply(this, arguments) : undefined;
        var visIdx = resolveSelIndex();
        if (visIdx < 0) visIdx = 0;
        var realIdx = w.offset + visIdx;
        if (realIdx < 0 || realIdx >= w.total) return;
        try {
          if (!this.window.isDialog && this.window.liteData && this.window.liteData[1] &&
              this.window.liteData[1].choices && this.window.liteData[1].choices[realIdx] &&
              this.window.liteData[1].choices[realIdx].locked) {
            var op = this.window.liteData[1].choices[realIdx].opr;
            var WU = require("Core/WindowUtil").default;
            var U0 = Util_1 && Util_1.U;
            if (WU && U0) WU.QueueMessages(U0.GetLocale("FuncLocked_" + op));
            return;
          }
        } catch (eLk2) { }
        this.__lsPendingRealIdx = realIdx;
        this.__lsWin = null;
        hideHintLabel(this);
        return origConfirm ? origConfirm.apply(this, arguments) : undefined;
      };

      var origGoNext = StdChoice.prototype.goNext;
      StdChoice.prototype.goNext = function (visIdx) {
        if (typeof this.__lsPendingRealIdx === "number") {
          var ri = this.__lsPendingRealIdx;
          this.__lsPendingRealIdx = undefined;
          return origGoNext.call(this, ri);
        }
        return origGoNext.apply(this, arguments);
      };

      if (PDCls && PDCls.prototype && typeof PDCls.prototype.OnNavigationMove === "function" && !PDCls.prototype.__lsNavWinHook) {
        var origNav = PDCls.prototype.OnNavigationMove;
        PDCls.prototype.OnNavigationMove = function (val) {
          var mc = this.moduleChoice;
          var w = mc && mc.__lsWin;
          if (!w) return origNav.apply(this, arguments);
          var dir = (val > 0.5) ? 1 : (val < -0.5 ? -1 : 0);
          if (!dir) return;
          var nextIdx = (w.idx - dir + w.total) % w.total;
          if (nextIdx === w.idx) return;
          w.idx = nextIdx;
          if (nextIdx < w.offset) w.offset = nextIdx;
          else if (nextIdx >= w.offset + w.win) w.offset = nextIdx - w.win + 1;
          paintWindow(mc);
        };
        PDCls.prototype.__lsNavWinHook = 1;
      }

      StdChoice.prototype.__lsWinChoiceHook = 1;
      log("hooked DialogModule 4-item sliding scroll menu for >5 choices");
    }
  } catch (eWin) { log("choice window hook EXC " + eWin); }

  /* Standalone localization fallback if localization_*.ab is not patched */
  try {
    var U = Util_1 && Util_1.U;
    if (U && !U.__lsTryoutLocaleHook) {
      function fallbackLabel(k) {
        var lang = "enu";
        try {
          var s0 = (typeof origGet === "function") ? String(origGet.call(U, "BaseActor_chs_100101") || "") : "";
          if (s0.indexOf("\u7d0d") >= 0) lang = "cht";
          else if (/[\u4e00-\u9fff]/.test(s0)) lang = "chs";
          else if (/[\u3040-\u30ff]/.test(s0)) lang = "jpn";
          else if (/[\uac00-\ud7af]/.test(s0)) lang = "kor";
        } catch (eL) { }
        if (k === "EntryDialog_IOTV_EnterSquadChallenge") {
          if (lang === "chs") return "\u8054\u5408\u610f\u8bc6\u6311\u6218";
          if (lang === "cht") return "\u806f\u5408\u610f\u8b58\u6311\u6230";
          if (lang === "jpn") return "\u30c1\u30fc\u30e0\u610f\u8b58\u6311\u6226";
          if (lang === "kor") return "\uc2a4\ucf70\ub4dc \uc758\uc2dd \ub3c4\uc804";
          return "Squad Challenge";
        }
        if (k === "EntryDialog_IOTV_EnterSquadBossRush") {
          if (lang === "chs") return "\u8054\u5408\u610f\u8bc6\u8bd5\u70bc\uff08BossRush\uff09";
          if (lang === "cht") return "\u806f\u5408\u610f\u8b58\u8a66\u7149\uff08BossRush\uff09";
          if (lang === "jpn") return "\u30c1\u30fc\u30e0\u610f\u8b58\u8a66\u7df4\uff08BossRush\uff09";
          if (lang === "kor") return "\uc2a4\ucf70\ub4dc \ubcf4\uc2a4 \ub7ec\uc2dc (BossRush)";
          return "Squad BossRush";
        }
        if (lang === "chs") return "\u8054\u5408\u8bd5\u7528";
        if (lang === "cht") return "\u806f\u5408\u8a66\u7528";
        if (lang === "jpn") return "\u30c1\u30fc\u30e0\u8a66\u7528";
        if (lang === "kor") return "\uc2a4\ucf70\ub4dc \uccb4\ud5d8";
        return "Squad Tryout";
      }
      function isOurKey(k) {
        return k === "EntryDialog_IOTV_EnterSquadTryout" || k === "EntryDialog_IOTV_EnterSquadChallenge" || k === "EntryDialog_IOTV_EnterSquadBossRush";
      }
      var origGet = U.GetLocale;
      if (typeof origGet === "function") {
        U.GetLocale = function (k) {
          var res = origGet.apply(this, arguments);
          if (isOurKey(k) && (!res || String(res) === k)) return fallbackLabel(k);
          return res;
        };
      }
      var origShowTag = U.GetLocaleShowTag;
      if (typeof origShowTag === "function") {
        U.GetLocaleShowTag = function (k) {
          var res = origShowTag.apply(this, arguments);
          if (isOurKey(k) && (!res || String(res) === k)) return fallbackLabel(k);
          return res;
        };
      }
      var origExist = U.ExistLocale;
      if (typeof origExist === "function") {
        U.ExistLocale = function (k) {
          if (isOurKey(k)) return true;
          return origExist.apply(this, arguments);
        };
      }
      U.__lsTryoutLocaleHook = 1;
    }
  } catch (eLoc) { }
})();
