import test from "node:test";
import assert from "node:assert/strict";
import { buildInitialState, evaluateRules, applyStaleness, mergeAnalysisRequest, mergeVisionAnalysis } from "../backend/copilotEngine.js";
import { buildVisionPrompt } from "../backend/strategyProfile.js";

test("initial state waits for setup", () => {
  const state = buildInitialState();
  assert.equal(state.grade, "No Trade");
  assert.equal(state.guidance, "Waiting for setup");
  assert.equal(state.paperExecutionEnabled, false);
});

test("all configured rules pass as A+", () => {
  const state = evaluateRules({
    symbol: "CME_MINI:NQ1!",
    timeframe: "5",
    price: 18250.25,
    conditions: {
      session_valid: true,
      trend_aligned: true,
      near_vwap_pullback: true,
      setup_present: true,
      entry_trigger: true,
      risk_valid: true
    }
  }, Date.UTC(2026, 4, 9, 12, 0, 0));

  assert.equal(state.grade, "A+");
  assert.equal(state.status, "green");
  assert.equal(state.notification.type, "green_light");
  assert.deepEqual(state.missingRules, []);
});

test("missing a required rule blocks trade", () => {
  const state = evaluateRules({
    conditions: {
      session_valid: true,
      trend_aligned: true,
      near_vwap_pullback: true,
      setup_present: true,
      entry_trigger: false,
      risk_valid: true
    }
  });

  assert.equal(state.grade, "No Trade");
  assert.equal(state.status, "blocked");
  assert.match(state.guidance, /Entry trigger/);
});

test("level interest creates notification", () => {
  const state = evaluateRules({
    conditions: {
      session_valid: true,
      trend_aligned: true,
      setup_present: false,
      entry_trigger: false,
      risk_valid: true,
      level_interest: true
    }
  });

  assert.equal(state.notification.type, "level_interest");
  assert.match(state.guidance, /Level of interest/);
});

test("stale state resets to no trade", () => {
  const state = evaluateRules({
    conditions: {
      session_valid: true,
      trend_aligned: true,
      near_vwap_pullback: true,
      setup_present: true,
      entry_trigger: true,
      risk_valid: true
    }
  }, 1000);

  const stale = applyStaleness(state, 1000 + 120000);
  assert.equal(stale.grade, "No Trade");
  assert.equal(stale.status, "stale");
  assert.equal(stale.score, 0);
  assert.equal(stale.passedRules.length, 0);
  assert.ok(stale.missingRules.includes("Entry trigger"));
  assert.equal(stale.stale, true);
});

test("manual analysis request stores chart notes", () => {
  const state = mergeAnalysisRequest(buildInitialState(), {
    chartNotes: "white line is overnight high, cyan zone is value area"
  }, Date.UTC(2026, 4, 9, 12, 0, 0));

  assert.equal(state.status, "watch");
  assert.equal(state.label, "Analysis");
  assert.match(state.guidance, /Screenshot captured/);
  assert.match(state.analysis.chartNotes, /overnight high/);
  assert.equal(state.lastAnalysisAt, "2026-05-09T12:00:00.000Z");
});

test("vision analysis updates grade and guidance", () => {
  const state = mergeVisionAnalysis(buildInitialState(), {
    grade: "B",
    vwapStatus: "not_visible",
    currentLocation: "upper_first_deviation",
    tradeCall: "Long Watch",
    entryQuality: "good",
    actionTiming: "now",
    confidenceScore: 64,
    scalpPlan: {
      direction: "long",
      trigger: "Engulfing 1m candle holds above VWAP.",
      invalidation: "Lose VWAP and fail to reclaim.",
      target: "Recent high or upper value edge.",
      confidence: "medium"
    },
    bias: "long only above value",
    pressureScore: 44,
    pressureLabel: "Bullish",
    situation: "Price is near a reaction zone but confirmation is weak.",
    keyLevels: [
      {
        label: "POC",
        price: "29300",
        type: "POC",
        yPercent: 42,
        importance: "Main magnet below price.",
        confidence: "high"
      }
    ],
    warnings: ["Do not enter before candle close."],
    missingConfirmation: ["Need reclaim and retest hold."],
    nextBestAction: "Watch the VWAP hold before acting.",
    needsMoreContext: {
      needed: true,
      request: "Show me the 15m chart.",
      reason: "Need HTF acceptance context."
    },
    reminder: "Your edge comes from patience."
  }, {
    chartNotes: "white line = VWAP"
  }, Date.UTC(2026, 4, 9, 12, 5, 0));

  assert.equal(state.grade, "B");
  assert.equal(state.status, "watch");
  assert.equal(state.score, 62);
  assert.match(state.guidance, /VWAP is not visible/);
  assert.equal(state.analysis.status, "complete");
  assert.equal(state.analysis.vwapStatus, "not_visible");
  assert.equal(state.analysis.currentLocation, "upper_first_deviation");
  assert.equal(state.analysis.tradeCall, "Long Watch");
  assert.equal(state.analysis.entryQuality, "good");
  assert.equal(state.analysis.actionTiming, "now");
  assert.equal(state.analysis.confidenceScore, 64);
  assert.equal(state.analysis.scalpPlan.direction, "long");
  assert.match(state.analysis.scalpPlan.trigger, /Engulfing/);
  assert.match(state.analysis.nextBestAction, /VWAP is not visible/);
  assert.equal(state.analysis.pressureScore, 44);
  assert.equal(state.analysis.pressureLabel, "Bullish");
  assert.equal(state.analysis.keyLevels[0].label, "POC");
  assert.equal(state.analysis.keyLevels[0].yPercent, 42);
  assert.equal(state.analysis.keyLevels[0].confidence, "high");
  assert.equal(state.analysis.needsMoreContext.needed, true);
});

test("vision prompt includes previous-day profile and acceptance rules", () => {
  const prompt = buildVisionPrompt("previous day was double distribution");

  assert.match(prompt, /Previous-day profile shape playbook/);
  assert.match(prompt, /doubleDistribution/);
  assert.match(prompt, /Open location rules/);
  assert.match(prompt, /Acceptance means holding above or below a key area/);
  assert.match(prompt, /Use visible key levels internally/);
  assert.match(prompt, /Analyze only the current screenshot/);
  assert.match(prompt, /Curved\/sloping white line = VWAP/);
  assert.match(prompt, /Do not invent exact price numbers/);
  assert.match(prompt, /VWAP deviation bands can be traded/);
  assert.match(prompt, /Read the active timeframe directly from the TradingView chart header/);
  assert.match(prompt, /Backend timeframe fallback hint/);
  assert.match(prompt, /currentLocation must be at_vwap/);
  assert.match(prompt, /closest blue band above VWAP is upper first deviation/);
  assert.match(prompt, /VWAP visibility rule/);
  assert.match(prompt, /vwapStatus to not_visible/);
  assert.match(prompt, /do not use phrases like VWAP test/);
  assert.match(prompt, /Do not classify price as at_vwap/);
  assert.match(prompt, /vwap_not_visible/);
  assert.match(prompt, /upper_first_deviation/);
  assert.match(prompt, /tradeCall is required/);
  assert.match(prompt, /Long Watch \| Short Watch \| Wait \| No Trade/);
  assert.match(prompt, /fast in-and-out scalps/);
  assert.match(prompt, /valid confirmation can be a strong engulfing candle/);
  assert.match(prompt, /choose Long Watch or Short Watch even if confidence is low/);
  assert.match(prompt, /entryQuality/);
  assert.match(prompt, /actionTiming/);
  assert.match(prompt, /confidenceScore/);
  assert.match(prompt, /scalpPlan/);
  assert.match(prompt, /pressureScore from -100 to 100/);
});
