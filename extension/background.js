const BACKEND_URL = "http://localhost:8787";
const CAPTURE_ALARM = "tradingview-copilot-capture";
const POLL_ALARM = "tradingview-copilot-poll";
const CAPTURE_PERIOD_MINUTES = 0.5;
const POLL_PERIOD_MINUTES = 0.5;

let lastNotificationKey = null;

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(CAPTURE_ALARM, { periodInMinutes: CAPTURE_PERIOD_MINUTES });
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_PERIOD_MINUTES });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(CAPTURE_ALARM, { periodInMinutes: CAPTURE_PERIOD_MINUTES });
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_PERIOD_MINUTES });
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === CAPTURE_ALARM) {
    await captureTradingViewTab();
  }

  if (alarm.name === POLL_ALARM) {
    await broadcastState();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "COPILOT_GET_STATE") {
    getState()
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "COPILOT_CAPTURE_NOW") {
    captureTradingViewTab()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "COPILOT_ANALYZE_NOW") {
    analyzeTradingViewTab(message.chartNotes || "", message.selectedTimeframe || "")
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "COPILOT_CHAT") {
    askTradingViewQuestion(message)
      .then((state) => sendResponse({ ok: true, state }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  return false;
});

async function captureTradingViewTab() {
  await sendTradingViewScreenshot("/api/screenshot", {});
  await broadcastState();
}

async function analyzeTradingViewTab(chartNotes, selectedTimeframe) {
  const state = await sendTradingViewScreenshot("/api/analyze-screenshot", { chartNotes, visibleTimeframe: selectedTimeframe });
  await broadcastState();
  return state;
}

async function askTradingViewQuestion(message) {
  const state = await sendTradingViewScreenshot("/api/chat", {
    chartNotes: message.chartNotes || "",
    visibleTimeframe: message.selectedTimeframe || "",
    question: message.question || ""
  });
  await broadcastState();
  return state;
}

async function sendTradingViewScreenshot(endpoint, extraPayload) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !isTradingViewUrl(tab.url)) {
    throw new Error("Open a TradingView chart tab before requesting analysis.");
  }

  await setCaptureMode(tab.id, true);
  await delay(120);

  let dataUrl;
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 70 });
  } finally {
    await setCaptureMode(tab.id, false);
  }

  const response = await fetch(`${BACKEND_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...extraPayload,
      tabId: tab.id,
      url: tab.url,
      title: tab.title,
      capturedAt: new Date().toISOString(),
      imageDataUrl: dataUrl
    })
  });

  if (!response.ok) {
    throw new Error(`Backend returned ${response.status}`);
  }

  const result = await response.json();
  return result.state;
}

async function setCaptureMode(tabId, active) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "COPILOT_CAPTURE_MODE", active });
  } catch {
    // The capture can still proceed if the content script is not ready.
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function broadcastState() {
  const state = await getState();
  await maybeNotify(state);

  const tabs = await chrome.tabs.query({ url: ["https://*.tradingview.com/*"] });
  await Promise.allSettled(
    tabs.map((tab) => chrome.tabs.sendMessage(tab.id, { type: "COPILOT_STATE", state }))
  );
}

async function getState() {
  const response = await fetch(`${BACKEND_URL}/api/state`);
  if (!response.ok) {
    throw new Error(`Backend returned ${response.status}`);
  }
  return response.json();
}

async function maybeNotify(state) {
  if (!state?.notification) {
    lastNotificationKey = null;
    return;
  }

  const notificationKey = `${state.notification.type}:${state.lastEventAt || ""}`;
  if (notificationKey === lastNotificationKey) {
    return;
  }

  lastNotificationKey = notificationKey;
  await chrome.notifications.create(notificationKey, {
    type: "basic",
    iconUrl: "icons/icon.svg",
    title: state.notification.title,
    message: state.notification.message
  });
}

function isTradingViewUrl(url) {
  try {
    return new URL(url).hostname.endsWith("tradingview.com");
  } catch {
    return false;
  }
}
