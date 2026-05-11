# TradingAgent Project Handoff

## 1. What This Project Does
TradingAgent is a local-first TradingView copilot for discretionary NQ futures trading. It runs a local Node backend and a Brave/Chrome extension. The extension overlays a draggable assistant panel on TradingView, captures the visible chart screenshot on demand, sends it to the backend, and uses an OpenAI vision-capable model to return strategy-aware trading discipline guidance.

The copilot is advisory only. It does not place real trades, manage orders, or connect to a broker.

## 2. Current Folder/File Structure
- `backend/` - Local Node backend, OpenAI calls, strategy prompt, state normalization, optional journal.
- `extension/` - Chromium extension loaded unpacked in Brave/Chrome.
- `pinescript/` - Experimental TradingView Pine scripts, not central to the current workflow.
- `scripts/` - Local helper scripts.
- `test/` - Node test suite.
- `.env` - Local secrets/config, not safe to share.
- `.env.example` - Example environment variables.
- `package.json` - Node scripts and project metadata.
- `README.md` - Current project documentation.
- `PROJECT_HANDOFF.md` - This handoff file.

## 3. Important Files
- `backend/server.js` - HTTP server with health, state, screenshot analysis, chat, webhook, and paper-order endpoints.
- `backend/openaiVisionClient.js` - Calls OpenAI Responses API for chart analysis and chart chat.
- `backend/strategyProfile.js` - Main NQ strategy brain: VWAP/profile rules, setup grading, pressure, scalp-call, and risk instructions.
- `backend/copilotEngine.js` - Normalizes model output into UI state: grade, pressure, trade call, entry quality, action timing, confidence, scalp plan, and warnings.
- `backend/runtimeStatus.js` - Runtime/config status helpers.
- `backend/journal.js` - Optional JSONL journal logging.
- `backend/env.js` - Loads `.env` into `process.env`.
- `backend/executionAdapter.js` - Disabled/paper execution placeholder.
- `backend/strategyConfig.json` - Older structured Pine/webhook checklist config, not actively used by screenshot workflow.
- `extension/manifest.json` - Manifest V3 extension definition and permissions.
- `extension/background.js` - Extension service worker; captures screenshots and talks to backend.
- `extension/content.js` - TradingView overlay UI: draggable glass panel, bubble mode, compact mode, analyze button, scalp plan, pressure meter, and chat.
- `extension/overlay.css` - Overlay styling: transparent glass panel, pressure bar, decision badges, compact mode, bubble, chat.
- `scripts/set-openai-key.ps1` - Helper to write `.env` without exposing the key in chat.
- `test/copilotEngine.test.js` - Tests for grading, stale state, analysis merge, prompt contents.
- `pinescript/nq-copilot-alerts.pine` - Early Pine webhook experiment.
- `pinescript/nq-session-vwap-profile.pine` - Experimental custom VWAP/profile indicator.

## 4. Current Working Features
- Local backend runs on `http://localhost:8787`.
- Brave/Chrome extension loads unpacked from `extension/`.
- Extension appears only on TradingView pages.
- Overlay is draggable and can collapse into a small `NQ` bubble.
- Compact/full mode is available from the panel header.
- Transparent/glass panel lets chart show through.
- `Analyze Chart` captures the visible TradingView tab and sends it to the backend.
- Backend sends screenshot to configured OpenAI model.
- Copilot returns:
  - grade
  - next-candle pressure score/label
  - bias
  - current location read
  - trade call: `Long Watch`, `Short Watch`, `Wait`, or `No Trade`
  - entry quality: `early`, `good`, `late`, or `chase`
  - action timing: `now`, `wait`, or `too_late`
  - confidence score
  - scalp plan with direction, trigger, invalidation, target, confidence
  - warnings/missing confirmation
  - guidance/next best action
- User can ask follow-up questions in the extension chat.
- Optional local journal logging can save analysis/chat entries.
- Backend strategy understands:
  - curved/sloping white line = COMEX VWAP
  - dotted/dashed horizontal white lines = VAH/VAL
  - red horizontal line = POC/reaction level
  - cyan/blue profile = HVNs/LVNs/value
  - blue curved bands = VWAP deviations
- The model is instructed to analyze only the current screenshot and not ask for other timeframe screenshots.
- No real trading execution exists.

## 5. Current Bugs / Problems
- Vision model can still misread chart details, especially exact price levels or similar-looking lines.
- Exact price/level detection from screenshots is approximate.
- `gpt-5.4-mini` is cost-efficient but less reliable than stronger models for nuanced chart reading.
- Pine scripts are experimental and not part of the preferred workflow.
- The old Pine/webhook checklist still exists in backend config but is not actively used by screenshot analysis.
- Browser extension must be manually reloaded after extension file changes.
- Backend must be restarted after backend/prompt changes.
- The UI has evolved quickly; verify README and handoff stay in sync after future changes.

## 6. Exact Commands To Run
From project root:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm.cmd start
```

Run tests:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm.cmd test
```

If port `8787` is already in use:

```powershell
$conn = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($conn) { Stop-Process -Id $conn.OwningProcess -Force }
npm.cmd start
```

Load/reload extension:
1. Open `brave://extensions`.
2. Enable Developer Mode.
3. Load unpacked folder: `C:\Users\MSI\Documents\TradingAgent\extension`.
4. After extension code changes, click reload on `TradingView NQ Copilot`.
5. Refresh TradingView.

## 7. Environment Variables
Required in `.env`:

```text
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-5.4-mini
```

Optional:

```text
TRADING_AGENT_JOURNAL=true
```

Do not commit or share real API keys.

`.env.example` currently shows:

```text
OPENAI_API_KEY=
OPENAI_MODEL=gpt-5.5
```

Current preferred testing model is `gpt-5.4-mini` for lower cost.

## 8. What Changed In This Session
- Created local backend and Chromium extension scaffold.
- Added TradingView overlay panel.
- Added screenshot capture and OpenAI vision analysis.
- Added NQ strategy profile based on the user's rules.
- Added previous-day profile logic: D-shape, P-shape, b-shape, trend day, double distribution.
- Added open location and acceptance rules.
- Added next-candle bullish/bearish pressure meter.
- Added trade-call, entry-quality, action-timing, confidence, and scalp-plan output.
- Added extension bubble/collapse mode.
- Added compact/full mode.
- Added follow-up chat about the current screenshot.
- Added optional local journal logging.
- Removed unreliable chart marks and key-level cards.
- Removed manual line-notes box from UI.
- Removed manual timeframe selector after it confused the model.
- Removed old confusing `R` capture button.
- Removed old `Missing` checklist UI from extension.
- Made panel more transparent/glass-like.
- Rewrote `README.md` as a complete project README.
- Updated `PROJECT_HANDOFF.md` to reflect the current workflow.

## 9. Next 5 Tasks
1. Add visible model/status display in the overlay or health output, including active `OPENAI_MODEL` and journal on/off.
2. Add cost/usage guardrails such as daily analysis count and optional warning after a user-defined limit.
3. Improve screenshot cropping to focus the chart area and reduce browser/extension UI noise.
4. Add a local journal viewer or export command for reviewing saved analysis/chat entries.
5. Add optional `Deep Analyze` mode using a stronger model while keeping `gpt-5.4-mini` as the default.

## 10. Warnings / Things Not To Break
- Do not expose `OPENAI_API_KEY` in frontend extension code.
- Keep OpenAI calls server-side only.
- Do not add real order execution without explicit confirmation and safety design.
- Do not re-enable automatic chart marks unless a reliable price-to-pixel mapping exists.
- Do not rely on Pine/webhook checklist UI unless TradingView alerts are actively feeding it.
- Do not ask the model to request other timeframes by default; user wants analysis of the current screenshot.
- Do not make the extension panel solid/opaque again; user wants to see the chart behind it.
- Keep the extension workflow simple: current screenshot, analyze, optional chat follow-up.
- After extension changes, Brave must reload the unpacked extension.
- After backend changes, restart `npm.cmd start`.
