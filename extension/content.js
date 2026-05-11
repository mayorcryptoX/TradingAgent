const PANEL_ID = "tradingview-copilot-panel";
const POSITION_KEY = "tradingviewCopilot.position";
const COLLAPSED_KEY = "tradingviewCopilot.collapsed";
const COMPACT_KEY = "tradingviewCopilot.compact";

const defaultState = {
  grade: "No Trade",
  label: "Waiting",
  status: "waiting",
  guidance: "Waiting for setup",
  missingRules: [],
  passedRules: [],
  score: 0,
  stale: true
};

let currentState = defaultState;
let isThinking = false;

init();

function init() {
  if (document.getElementById(PANEL_ID)) {
    return;
  }

  const panel = document.createElement("aside");
  panel.id = PANEL_ID;
  panel.innerHTML = `
    <div class="tvc-header" data-role="drag-handle" title="Drag to move">
      <span class="tvc-dot"></span>
      <div class="tvc-heading">
        <div class="tvc-title">NQ Copilot</div>
        <div class="tvc-subtitle" data-role="subtitle">Local backend</div>
      </div>
      <button class="tvc-icon-button" type="button" title="Compact mode" data-role="compact">C</button>
      <button class="tvc-icon-button" type="button" title="Collapse" data-role="collapse">-</button>
    </div>
    <div class="tvc-grade-row">
      <div class="tvc-grade" data-role="grade">No Trade</div>
      <div class="tvc-score" data-role="score">0%</div>
    </div>
    <div class="tvc-pressure">
      <div class="tvc-pressure-top">
        <span>Next-candle pressure</span>
        <strong data-role="pressure-label">Neutral</strong>
      </div>
      <div class="tvc-pressure-track">
        <span class="tvc-pressure-mid"></span>
        <span class="tvc-pressure-fill" data-role="pressure-fill"></span>
        <span class="tvc-pressure-pin" data-role="pressure-pin"></span>
      </div>
    </div>
    <div class="tvc-thinking" data-role="thinking" hidden>
      <span></span><span></span><span></span>
      <strong>Thinking</strong>
    </div>
    <div class="tvc-guidance" data-role="guidance">Waiting for setup</div>
    <div class="tvc-section">
      <div class="tvc-rule-title">Bias</div>
      <div class="tvc-small-text" data-role="bias">Unknown</div>
    </div>
    <div class="tvc-analysis-grid">
      <div>
        <div class="tvc-rule-title">Location</div>
        <div class="tvc-small-text" data-role="location">Unclear</div>
      </div>
      <div>
        <div class="tvc-rule-title">Call</div>
        <div class="tvc-small-text" data-role="trade-call">Wait</div>
      </div>
    </div>
    <div class="tvc-decision-row">
      <div class="tvc-decision-badge" data-role="action-timing">WAIT</div>
      <div class="tvc-decision-badge" data-role="entry-quality">LATE</div>
      <div class="tvc-decision-badge" data-role="confidence-score">50%</div>
    </div>
    <div class="tvc-section" data-role="scalp-plan-section" hidden>
      <div class="tvc-rule-title">Scalp Plan</div>
      <div class="tvc-scalp-plan" data-role="scalp-plan"></div>
    </div>
    <div class="tvc-section" data-role="warnings-section" hidden>
      <div class="tvc-rule-title">Warnings</div>
      <div class="tvc-small-text" data-role="warnings"></div>
    </div>
    <button class="tvc-analyze-button" type="button" data-role="analyze">Analyze Chart</button>
    <div class="tvc-section tvc-chat">
      <div class="tvc-rule-title">Ask about chart</div>
      <div class="tvc-chat-log" data-role="chat-log"></div>
      <textarea class="tvc-chat-input" data-role="chat-input" rows="2" spellcheck="false" placeholder="Ask: is this a chase? what confirmation is missing?"></textarea>
      <button class="tvc-chat-button" type="button" data-role="chat-send">Ask Copilot</button>
    </div>
    <div class="tvc-footer" data-role="footer">Waiting for TradingView event</div>
  `;

  document.documentElement.appendChild(panel);

  const bubble = document.createElement("button");
  bubble.id = "tradingview-copilot-bubble";
  bubble.type = "button";
  bubble.title = "Open NQ Copilot";
  bubble.innerHTML = `<span></span><strong>NQ</strong>`;
  document.documentElement.appendChild(bubble);

  restorePosition(panel);
  restoreCollapsed(panel, bubble);
  restoreCompactMode(panel);
  makeDraggable(panel);

  panel.querySelector("[data-role='analyze']").addEventListener("click", requestAnalysis);
  panel.querySelector("[data-role='chat-send']").addEventListener("click", requestChat);
  panel.querySelector("[data-role='compact']").addEventListener("click", () => setCompact(panel.dataset.compact !== "true"));
  panel.querySelector("[data-role='collapse']").addEventListener("click", () => setCollapsed(true));
  bubble.addEventListener("click", () => setCollapsed(false));

  render(defaultState);
  requestState();
  window.setInterval(requestState, 3000);
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "COPILOT_CAPTURE_MODE") {
    document.documentElement.dataset.tvcCapturing = message.active ? "true" : "false";
    return;
  }

  if (message?.type === "COPILOT_STATE") {
    render(message.state || defaultState);
  }
});

function requestState() {
  if (isThinking) return;

  chrome.runtime.sendMessage({ type: "COPILOT_GET_STATE" }, (response) => {
    if (chrome.runtime.lastError || !response?.ok) {
      render({
        ...currentState,
        status: "offline",
        label: "Offline",
        guidance: "Start the local backend: npm start",
        stale: true
      });
      return;
    }

    render(response.state);
  });
}

function requestAnalysis() {
  setThinking(true, "Analyzing chart...");
  chrome.runtime.sendMessage({ type: "COPILOT_ANALYZE_NOW", chartNotes: "", selectedTimeframe: "" }, (response) => {
    setThinking(false);
    if (chrome.runtime.lastError || !response?.ok) {
      showLocalError(response?.error || chrome.runtime.lastError?.message || "Analysis failed");
      return;
    }
    render(response.state || defaultState);
  });
}

function render(state) {
  currentState = { ...defaultState, ...state };
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;

  panel.dataset.status = currentState.status || "waiting";
  panel.querySelector("[data-role='grade']").textContent = currentState.grade || "No Trade";
  panel.querySelector("[data-role='score']").textContent = `${currentState.score || 0}%`;
  panel.querySelector("[data-role='guidance']").textContent = currentState.guidance || "Waiting for setup";
  panel.querySelector("[data-role='subtitle']").textContent = subtitleFor(currentState);
  panel.querySelector("[data-role='footer']").textContent = footerText(currentState);
  panel.querySelector("[data-role='bias']").textContent = currentState.analysis?.bias || "Unknown";
  panel.querySelector("[data-role='location']").textContent = formatLocation(currentState.analysis?.currentLocation, currentState.analysis?.vwapStatus);
  panel.querySelector("[data-role='trade-call']").textContent = currentState.analysis?.tradeCall || "Wait";
  renderDecisionBadges(currentState.analysis);
  renderScalpPlan(currentState.analysis?.scalpPlan);
  renderPressure(currentState.analysis?.pressureScore, currentState.analysis?.pressureLabel);
  renderWarnings(currentState.analysis?.warnings || [], currentState.analysis?.missingConfirmation || []);
  renderChat(currentState.chat || []);
}

function requestChat() {
  const input = document.querySelector(`#${PANEL_ID} [data-role='chat-input']`);
  const question = input?.value.trim() || "";
  if (!question) return;

  setThinking(true, "Asking copilot...");
  chrome.runtime.sendMessage({ type: "COPILOT_CHAT", question, chartNotes: "", selectedTimeframe: "" }, (response) => {
    setThinking(false);
    if (chrome.runtime.lastError || !response?.ok) {
      showLocalError(response?.error || chrome.runtime.lastError?.message || "Chat failed");
      return;
    }
    input.value = "";
    render(response.state || defaultState);
  });
}

function setCollapsed(collapsed) {
  const panel = document.getElementById(PANEL_ID);
  const bubble = document.getElementById("tradingview-copilot-bubble");
  panel.hidden = collapsed;
  bubble.hidden = !collapsed;
  window.localStorage.setItem(COLLAPSED_KEY, collapsed ? "true" : "false");
}

function renderPressure(score = 0, label = "Neutral") {
  const panel = document.getElementById(PANEL_ID);
  const numeric = Number.isFinite(Number(score)) ? clamp(Number(score), -100, 100) : 0;
  const percent = ((numeric + 100) / 200) * 100;
  panel.dataset.pressure = pressureSide(numeric);
  panel.querySelector("[data-role='pressure-fill']").style.width = `${percent}%`;
  panel.querySelector("[data-role='pressure-pin']").style.left = `${percent}%`;
  panel.querySelector("[data-role='pressure-label']").textContent = label || pressureLabel(numeric);
}

function pressureSide(score) {
  if (score > 10) return "bullish";
  if (score < -10) return "bearish";
  return "neutral";
}

function pressureLabel(score) {
  if (score <= -75) return "Mega Bearish";
  if (score <= -35) return "Bearish";
  if (score < -10) return "Slight Bearish";
  if (score <= 10) return "Neutral";
  if (score < 35) return "Slight Bullish";
  if (score < 75) return "Bullish";
  return "Mega Bullish";
}

function setThinking(active, message = "Thinking") {
  isThinking = active;
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;

  panel.dataset.thinking = active ? "true" : "false";
  panel.querySelector("[data-role='thinking']").hidden = !active;
  panel.querySelector("[data-role='thinking'] strong").textContent = message;
  panel.querySelector("[data-role='analyze']").disabled = active;
  panel.querySelector("[data-role='chat-send']").disabled = active;
}

function showLocalError(message) {
  render({
    ...currentState,
    status: "offline",
    label: "Error",
    guidance: message
  });
}

function makeDraggable(panel) {
  const handle = panel.querySelector("[data-role='drag-handle']");
  let drag = null;

  handle.addEventListener("pointerdown", (event) => {
    if (event.target.closest("button")) return;

    const rect = panel.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    handle.setPointerCapture(event.pointerId);
    panel.dataset.dragging = "true";
  });

  handle.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;

    const nextLeft = clamp(event.clientX - drag.offsetX, 8, window.innerWidth - panel.offsetWidth - 8);
    const nextTop = clamp(event.clientY - drag.offsetY, 8, window.innerHeight - panel.offsetHeight - 8);
    panel.style.left = `${nextLeft}px`;
    panel.style.top = `${nextTop}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  });

  handle.addEventListener("pointerup", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;

    drag = null;
    panel.dataset.dragging = "false";
    savePosition(panel);
  });
}

function restorePosition(panel) {
  try {
    const position = JSON.parse(window.localStorage.getItem(POSITION_KEY) || "null");
    if (!position) return;
    panel.style.left = `${clamp(position.left, 8, window.innerWidth - 80)}px`;
    panel.style.top = `${clamp(position.top, 8, window.innerHeight - 80)}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  } catch {
    window.localStorage.removeItem(POSITION_KEY);
  }
}

function savePosition(panel) {
  const rect = panel.getBoundingClientRect();
  window.localStorage.setItem(POSITION_KEY, JSON.stringify({
    left: Math.round(rect.left),
    top: Math.round(rect.top)
  }));
}

function restoreCollapsed(panel, bubble) {
  const collapsed = window.localStorage.getItem(COLLAPSED_KEY) === "true";
  panel.hidden = collapsed;
  bubble.hidden = !collapsed;
}

function renderWarnings(warnings, missingConfirmation) {
  const panel = document.getElementById(PANEL_ID);
  const section = panel.querySelector("[data-role='warnings-section']");
  const container = panel.querySelector("[data-role='warnings']");
  const items = [...warnings, ...missingConfirmation].filter(Boolean).slice(0, 5);

  section.hidden = items.length === 0;
  container.innerHTML = "";
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "tvc-warning-item";
    row.textContent = item;
    container.appendChild(row);
  }
}

function renderScalpPlan(plan) {
  const panel = document.getElementById(PANEL_ID);
  const section = panel.querySelector("[data-role='scalp-plan-section']");
  const container = panel.querySelector("[data-role='scalp-plan']");

  if (!plan || typeof plan !== "object") {
    section.hidden = true;
    container.innerHTML = "";
    return;
  }

  section.hidden = false;
  container.innerHTML = "";
  const rows = [
    ["Dir", formatScalpDirection(plan.direction)],
    ["Trigger", plan.trigger],
    ["Invalid", plan.invalidation],
    ["Target", plan.target],
    ["Conf", plan.confidence]
  ];

  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.className = "tvc-scalp-row";
    row.innerHTML = `<span>${escapeHtml(label)}</span><strong>${escapeHtml(value || "-")}</strong>`;
    container.appendChild(row);
  }
}

function renderDecisionBadges(analysis = {}) {
  const panel = document.getElementById(PANEL_ID);
  const timing = analysis?.actionTiming || "wait";
  const quality = analysis?.entryQuality || "late";
  const confidence = Number.isFinite(Number(analysis?.confidenceScore))
    ? Math.min(Math.max(Math.round(Number(analysis.confidenceScore)), 0), 100)
    : 50;

  panel.dataset.actionTiming = timing;
  panel.dataset.entryQuality = quality;
  panel.querySelector("[data-role='action-timing']").textContent = formatActionTiming(timing);
  panel.querySelector("[data-role='entry-quality']").textContent = formatEntryQuality(quality);
  panel.querySelector("[data-role='confidence-score']").textContent = `${confidence}%`;
}

function formatActionTiming(value) {
  if (value === "now") return "NOW";
  if (value === "too_late") return "TOO LATE";
  return "WAIT";
}

function formatEntryQuality(value) {
  if (value === "early") return "EARLY";
  if (value === "good") return "GOOD";
  if (value === "chase") return "CHASE";
  return "LATE";
}

function formatScalpDirection(value) {
  if (value === "long") return "Long";
  if (value === "short") return "Short";
  return "Wait";
}

function renderChat(chat) {
  const log = document.querySelector(`#${PANEL_ID} [data-role='chat-log']`);
  if (!log) return;

  log.innerHTML = "";
  for (const item of chat.slice(-3)) {
    const row = document.createElement("div");
    row.className = "tvc-chat-item";
    row.innerHTML = `
      <div class="tvc-chat-q">${escapeHtml(item.question || "")}</div>
      <div class="tvc-chat-a">${escapeHtml(item.answer || "")}</div>
    `;
    log.appendChild(row);
  }
}

function subtitleFor(state) {
  const model = state.runtime?.model;
  if (state.symbol && state.timeframe) {
    return `${state.symbol} / ${state.timeframe}${model ? ` / ${model}` : ""}`;
  }

  return model ? `Model: ${model}` : state.symbol || "NQ strategy";
}

function footerText(state) {
  const journal = state.runtime?.journalEnabled ? " / journal on" : "";
  if (state.lastAnalysisAt) {
    return `Last analysis ${new Date(state.lastAnalysisAt).toLocaleTimeString()}${journal}`;
  }

  if (state.lastEventAt) {
    return `Last event ${new Date(state.lastEventAt).toLocaleTimeString()}${journal}`;
  }

  if (state.lastScreenshotAt) {
    return `Last screenshot ${new Date(state.lastScreenshotAt).toLocaleTimeString()}${journal}`;
  }

  return `Waiting for TradingView event${journal}`;
}

function formatLocation(value, vwapStatus) {
  const labels = {
    at_vwap: "At VWAP",
    above_vwap: "Above VWAP",
    below_vwap: "Below VWAP",
    upper_first_deviation: "Upper 1st Dev",
    upper_second_deviation: "Upper 2nd Dev",
    lower_first_deviation: "Lower 1st Dev",
    lower_second_deviation: "Lower 2nd Dev",
    vwap_not_visible: "VWAP not visible",
    value_high: "Value high",
    value_low: "Value low",
    middle_of_range: "Middle range",
    unclear: "Unclear"
  };
  if (value === "unclear" && vwapStatus === "not_visible") {
    return "VWAP not visible";
  }
  return labels[value] || "Unclear";
}

function restoreCompactMode(panel) {
  setCompact(window.localStorage.getItem(COMPACT_KEY) === "true");
}

function setCompact(compact) {
  const panel = document.getElementById(PANEL_ID);
  if (!panel) return;

  panel.dataset.compact = compact ? "true" : "false";
  panel.querySelector("[data-role='compact']").textContent = compact ? "F" : "C";
  panel.querySelector("[data-role='compact']").title = compact ? "Full mode" : "Compact mode";
  window.localStorage.setItem(COMPACT_KEY, compact ? "true" : "false");
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
