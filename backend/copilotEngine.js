import strategyConfig from "./strategyConfig.json" with { type: "json" };

export const DEFAULT_STATE = Object.freeze({
  grade: "No Trade",
  label: "Waiting",
  status: "waiting",
  guidance: "Waiting for setup",
  missingRules: [],
  passedRules: [],
  score: 0,
  symbol: strategyConfig.symbol,
  timeframe: null,
  price: null,
  lastEventAt: null,
  lastScreenshotAt: null,
  lastAnalysisAt: null,
  notification: null,
  stale: true,
  paperExecutionEnabled: false
});

export function buildInitialState() {
  return {
    ...DEFAULT_STATE,
    missingRules: strategyConfig.rules.map((rule) => rule.name),
    passedRules: []
  };
}

export function evaluateRules(event, now = Date.now()) {
  const conditions = event && typeof event.conditions === "object" && event.conditions
    ? event.conditions
    : {};
  const invalidated = Boolean(conditions.invalidated);

  const passedRules = [];
  const missingRules = [];
  const missingRequired = [];
  let score = 0;
  let maxScore = 0;

  for (const rule of strategyConfig.rules) {
    maxScore += rule.weight;
    if (conditions[rule.key] === true) {
      score += rule.weight;
      passedRules.push(rule.name);
    } else {
      missingRules.push(rule.name);
      if (rule.required) {
        missingRequired.push(rule);
      }
    }
  }

  const normalizedScore = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
  const gradeDefinition = invalidated || missingRequired.length > 0
    ? strategyConfig.grades.find((grade) => grade.grade === "No Trade")
    : strategyConfig.grades.find((grade) => normalizedScore >= grade.minScore)
      || strategyConfig.grades.at(-1);

  const notification = buildNotification(event, conditions, gradeDefinition);

  return {
    grade: gradeDefinition.grade,
    label: gradeDefinition.label,
    status: statusForGrade(gradeDefinition.grade),
    guidance: buildGuidance(gradeDefinition, missingRequired, missingRules, invalidated, notification),
    missingRules,
    passedRules,
    score: normalizedScore,
    symbol: event.symbol || strategyConfig.symbol,
    timeframe: event.timeframe || null,
    price: event.price ?? null,
    lastEventAt: new Date(now).toISOString(),
    notification,
    stale: false,
    paperExecutionEnabled: false
  };
}

export function applyStaleness(state, now = Date.now()) {
  if (!state.lastEventAt) {
    return { ...state, stale: true };
  }

  const eventTime = Date.parse(state.lastEventAt);
  if (Number.isNaN(eventTime) || now - eventTime <= strategyConfig.staleAfterMs) {
    return { ...state, stale: false };
  }

  return {
    ...state,
    grade: "No Trade",
    label: "Stale",
    status: "stale",
    guidance: "Signal is stale. Wait for fresh TradingView data.",
    missingRules: strategyConfig.rules.map((rule) => rule.name),
    passedRules: [],
    score: 0,
    stale: true,
    notification: null
  };
}

export function mergeScreenshot(state, screenshotEvent, now = Date.now()) {
  const visionNote = screenshotEvent?.visionNote || "Chart screenshot received. Vision analysis is not connected yet.";
  return {
    ...state,
    lastScreenshotAt: new Date(now).toISOString(),
    vision: {
      status: "placeholder",
      note: visionNote
    }
  };
}

export function mergeAnalysisRequest(state, screenshotEvent, now = Date.now()) {
  const chartNotes = typeof screenshotEvent?.chartNotes === "string"
    ? screenshotEvent.chartNotes.trim()
    : "";
  const noteSuffix = chartNotes
    ? ` I saved your chart notes for the next vision step: ${chartNotes.slice(0, 220)}`
    : " Add notes for what your drawn lines mean, then press Analyze Chart again.";

  return {
    ...mergeScreenshot(state, {
      ...screenshotEvent,
      visionNote: "Manual analysis requested from the overlay."
    }, now),
    status: "watch",
    label: "Analysis",
    guidance: `Screenshot captured. Vision model is not connected yet.${noteSuffix}`,
    lastAnalysisAt: new Date(now).toISOString(),
    analysis: {
      status: "placeholder",
      chartNotes,
      summary: "Screenshot capture works. The next implementation step is sending this image and your notes to a cloud vision model."
    }
  };
}

export function mergeVisionAnalysis(state, analysis, screenshotEvent, now = Date.now()) {
  const grade = normalizeAnalysisGrade(analysis?.grade);
  const keyLevels = normalizeKeyLevels(analysis?.keyLevels);
  const needsMoreContext = normalizeMoreContext(analysis?.needsMoreContext);
  const pressure = normalizePressure(analysis?.pressureScore, analysis?.pressureLabel);
  const vwapStatus = normalizeVwapStatus(analysis?.vwapStatus);
  const currentLocation = normalizeCurrentLocation(analysis?.currentLocation);
  const tradeCall = normalizeTradeCall(analysis?.tradeCall);
  const entryQuality = normalizeEntryQuality(analysis?.entryQuality);
  const actionTiming = normalizeActionTiming(analysis?.actionTiming);
  const confidenceScore = normalizeConfidenceScore(analysis?.confidenceScore, scalpConfidenceToScore(analysis?.scalpPlan?.confidence));
  const scalpPlan = normalizeScalpPlan(analysis?.scalpPlan, tradeCall);
  const nextBestAction = refineNextBestAction(analysis?.nextBestAction, currentLocation, tradeCall, vwapStatus);
  const guidance = nextBestAction
    || analysis?.situation
    || "Analysis complete. Wait for a clean, confirmed setup.";

  return {
    ...state,
    grade: grade === "FOMO" ? "No Trade" : grade,
    label: grade,
    status: statusForAnalysisGrade(grade),
    guidance,
    score: scoreForAnalysisGrade(grade),
    lastScreenshotAt: new Date(now).toISOString(),
    lastAnalysisAt: new Date(now).toISOString(),
    analysis: {
      status: "complete",
      chartNotes: screenshotEvent?.chartNotes || "",
      ...analysis,
      vwapStatus,
      currentLocation,
      tradeCall,
      entryQuality,
      actionTiming,
      confidenceScore,
      scalpPlan,
      nextBestAction,
      pressureScore: pressure.score,
      pressureLabel: pressure.label,
      keyLevels,
      needsMoreContext
    },
    vision: {
      status: "complete",
      note: analysis?.situation || "Vision analysis complete."
    }
  };
}

function normalizeVwapStatus(value) {
  const normalized = String(value || "unclear").trim().toLowerCase().replaceAll(" ", "_").replaceAll("-", "_");
  if (normalized === "visible" || normalized === "not_visible" || normalized === "unclear") {
    return normalized;
  }
  return "unclear";
}

function normalizeEntryQuality(value) {
  const normalized = String(value || "late").trim().toLowerCase();
  if (normalized === "early" || normalized === "good" || normalized === "late" || normalized === "chase") {
    return normalized;
  }
  return "late";
}

function normalizeActionTiming(value) {
  const normalized = String(value || "wait").trim().toLowerCase().replaceAll(" ", "_").replaceAll("-", "_");
  if (normalized === "now" || normalized === "wait" || normalized === "too_late") {
    return normalized;
  }
  return "wait";
}

function normalizeConfidenceScore(value, fallback = 50) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.min(Math.max(Math.round(numeric), 0), 100);
}

function scalpConfidenceToScore(value) {
  const confidence = String(value || "").trim().toLowerCase();
  if (confidence === "high") return 78;
  if (confidence === "medium") return 55;
  if (confidence === "low") return 32;
  return 50;
}

function normalizeScalpPlan(value, tradeCall) {
  const plan = value && typeof value === "object" ? value : {};
  return {
    direction: normalizeScalpDirection(plan.direction, tradeCall),
    trigger: String(plan.trigger || "Wait for a clear 1m trigger.").slice(0, 180),
    invalidation: String(plan.invalidation || "Invalid if the reaction level fails.").slice(0, 180),
    target: String(plan.target || "Nearest visible liquidity or value level.").slice(0, 180),
    confidence: normalizeConfidence(plan.confidence)
  };
}

function normalizeScalpDirection(value, tradeCall) {
  const direction = String(value || "").trim().toLowerCase();
  if (direction === "long" || direction === "short" || direction === "wait") {
    return direction;
  }
  if (tradeCall === "Long Watch") return "long";
  if (tradeCall === "Short Watch") return "short";
  return "wait";
}

function normalizeCurrentLocation(value) {
  const normalized = String(value || "unclear").trim().toLowerCase().replaceAll(" ", "_").replaceAll("-", "_");
  const allowed = new Set([
    "at_vwap",
    "above_vwap",
    "below_vwap",
    "upper_first_deviation",
    "upper_second_deviation",
    "lower_first_deviation",
    "lower_second_deviation",
    "vwap_not_visible",
    "value_high",
    "value_low",
    "middle_of_range",
    "unclear"
  ]);
  if (normalized === "upper_deviation") return "upper_first_deviation";
  if (normalized === "lower_deviation") return "lower_first_deviation";
  return allowed.has(normalized) ? normalized : "unclear";
}

function normalizeTradeCall(value) {
  const normalized = String(value || "Wait").trim().toLowerCase();
  if (normalized === "long" || normalized === "long watch" || normalized === "buy watch") return "Long Watch";
  if (normalized === "short" || normalized === "short watch" || normalized === "sell watch") return "Short Watch";
  if (normalized === "no trade" || normalized === "notrade") return "No Trade";
  return "Wait";
}

function refineNextBestAction(nextBestAction, currentLocation, tradeCall, vwapStatus = "unclear") {
  const action = typeof nextBestAction === "string" ? nextBestAction.trim() : "";
  const mentionsVwapAction = /\bVWAP\b.*\b(test|hold|reclaim|loss|lose|lost|fails|failed)|\b(test|hold|reclaim|loss|lose|lost|fails|failed)\b.*\bVWAP\b/i.test(action);
  if ((vwapStatus === "not_visible" || currentLocation === "vwap_not_visible") && mentionsVwapAction) {
    if (tradeCall === "Long Watch") {
      return "VWAP is not visible in this screenshot. Long watch only if visible price structure holds and buyers reclaim the nearest shown reaction level.";
    }
    if (tradeCall === "Short Watch") {
      return "VWAP is not visible in this screenshot. Short watch only if price rejects the nearest shown reaction level or loses the visible deviation/support area.";
    }
    return "VWAP is not visible in this screenshot. Use the visible deviation bands, profile, red levels, and candle reaction for the scalp read.";
  }

  const asksForVwapPullback = /pullback\s+to\s+vwap|pull\s+back\s+to\s+vwap/i.test(action);
  if (currentLocation === "at_vwap" && asksForVwapPullback) {
    if (tradeCall === "Long Watch") {
      return "Price is already at VWAP. Watch for a clean VWAP hold/reclaim with buyer follow-through before considering a long.";
    }
    if (tradeCall === "Short Watch") {
      return "Price is already at VWAP. Watch for VWAP loss and failed reclaim before considering a short.";
    }
    return "Price is already at VWAP. Wait for the VWAP reaction: hold/reclaim favors long watch, loss/rejection favors short watch.";
  }

  return action;
}

function buildGuidance(gradeDefinition, missingRequired, missingRules, invalidated, notification) {
  if (invalidated) {
    return "Setup invalidated. Step off and wait for a reset.";
  }

  if (notification?.type === "level_interest") {
    return "Level of interest reached. Recheck the full rule stack before acting.";
  }

  if (missingRequired.length > 0) {
    return missingRequired[0].missingGuidance;
  }

  if (missingRules.includes("Pullback near VWAP")) {
    return "Wait for pullback to VWAP or value. No chasing.";
  }

  return gradeDefinition.tone;
}

function buildNotification(event, conditions, gradeDefinition) {
  if (conditions.level_interest === true) {
    return {
      type: "level_interest",
      title: "NQ level reached",
      message: "Price reached a configured level of interest. Recheck your rules."
    };
  }

  if (gradeDefinition.grade === "A+") {
    return {
      type: "green_light",
      title: "A+ setup",
      message: "All configured rules are passing."
    };
  }

  if (event?.mockNotification === true) {
    return {
      type: "mock",
      title: "Copilot notification",
      message: "Mock notification event received."
    };
  }

  return null;
}

function statusForGrade(grade) {
  if (grade === "A+") return "green";
  if (grade === "A" || grade === "B") return "watch";
  if (grade === "C") return "caution";
  return "blocked";
}

function normalizeAnalysisGrade(grade) {
  const value = typeof grade === "string" ? grade.trim().toUpperCase() : "NO TRADE";
  if (value === "A+") return "A+";
  if (value === "A") return "A";
  if (value === "B") return "B";
  if (value === "FOMO") return "FOMO";
  return "No Trade";
}

function statusForAnalysisGrade(grade) {
  if (grade === "A+") return "green";
  if (grade === "A" || grade === "B") return "watch";
  if (grade === "FOMO") return "blocked";
  return "blocked";
}

function scoreForAnalysisGrade(grade) {
  if (grade === "A+") return 100;
  if (grade === "A") return 82;
  if (grade === "B") return 62;
  return 0;
}

function normalizeKeyLevels(keyLevels) {
  if (!Array.isArray(keyLevels)) {
    return [];
  }

  return keyLevels
    .slice(0, 5)
    .map((level) => ({
      label: String(level?.label || "Level").slice(0, 28),
      price: String(level?.price || "unknown").slice(0, 28),
      type: String(level?.type || "level").slice(0, 24),
      yPercent: shouldMarkLevel(level) ? normalizeYPercent(level?.yPercent) : null,
      importance: String(level?.importance || "").slice(0, 160),
      confidence: normalizeConfidence(level?.confidence)
    }))
    .filter((level) => level.label || level.importance);
}

function normalizeYPercent(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.min(Math.max(numeric, 0), 100);
}

function normalizeMoreContext(value) {
  if (!value || typeof value !== "object") {
    return {
      needed: false,
      request: "",
      reason: ""
    };
  }

  return {
    needed: Boolean(value.needed),
    request: String(value.request || "").slice(0, 180),
    reason: String(value.reason || "").slice(0, 220)
  };
}

function normalizePressure(score, label) {
  const numeric = Number(score);
  const clampedScore = Number.isFinite(numeric)
    ? Math.min(Math.max(Math.round(numeric), -100), 100)
    : 0;

  return {
    score: clampedScore,
    label: normalizePressureLabel(label, clampedScore)
  };
}

function normalizePressureLabel(label, score) {
  const allowed = new Set([
    "Mega Bearish",
    "Bearish",
    "Slight Bearish",
    "Neutral",
    "Slight Bullish",
    "Bullish",
    "Mega Bullish"
  ]);
  if (allowed.has(label)) {
    return label;
  }

  if (score <= -75) return "Mega Bearish";
  if (score <= -35) return "Bearish";
  if (score < -10) return "Slight Bearish";
  if (score <= 10) return "Neutral";
  if (score < 35) return "Slight Bullish";
  if (score < 75) return "Bullish";
  return "Mega Bullish";
}

function normalizeConfidence(value) {
  const confidence = String(value || "medium").toLowerCase();
  if (confidence === "high" || confidence === "medium" || confidence === "low") {
    return confidence;
  }
  return "medium";
}

function shouldMarkLevel(level) {
  const confidence = normalizeConfidence(level?.confidence);
  const price = String(level?.price || "").toLowerCase();
  if (confidence !== "high") {
    return false;
  }

  if (!price || price === "unknown" || price.includes("unknown") || price.includes("approx")) {
    return false;
  }

  return Number.isFinite(Number(level?.yPercent));
}
