# TradingView NQ Copilot

TradingView NQ Copilot is a local-first browser extension and Node backend for discretionary NQ futures trading. It adds a small draggable assistant panel on TradingView, captures the visible chart when requested, sends the screenshot to a local backend, and returns trading-discipline guidance from a configured OpenAI vision-capable model.

The copilot is advisory only. It does not place trades, manage orders, or connect to a broker.

## What It Does

- Watches the TradingView chart you are currently viewing through on-demand screenshots.
- Sends screenshots to a local backend at `http://localhost:8787`.
- Uses your NQ strategy profile to analyze the chart.
- Returns a grade, next-candle pressure, bias, warnings, and practical guidance.
- Lets you ask follow-up questions about the current screenshot from inside the extension.
- Keeps your OpenAI API key on the backend, never in the browser extension.

## Features

- Brave/Chrome Manifest V3 extension.
- Local Node backend with no external npm dependencies.
- Draggable glass-style overlay on TradingView.
- Collapse-to-bubble mode.
- Compact/full panel mode.
- Panel transparency control.
- `Analyze Chart` button for screenshot-based analysis.
- Next-candle pressure meter from bearish to bullish.
- Strategy-aware guidance for NQ futures.
- Follow-up chat inside the extension.
- Optional local journal logging.
- Disabled/paper execution adapter placeholder only.

## Strategy Context

The backend strategy profile teaches the model the current chart language:

- Curved/sloping white line = COMEX VWAP.
- Dotted/dashed horizontal white lines = VAH / VAL.
- Red horizontal line = POC or key reaction level.
- Cyan/blue volume profile = HVNs, LVNs, value, and acceptance areas.
- Blue curved bands = VWAP deviations.
- Upper VWAP deviations = premium/overextended zones.
- Lower VWAP deviations = discount/overextended zones.

The strategy favors:

- reaction over prediction
- patience over activity
- liquidity sweeps and reclaims
- confirmation after traps
- avoiding chase/FOMO entries
- respecting value, VWAP, POC, VAH/VAL, HVN/LVN, and deviation zones

## Project Structure

```text
TradingAgent/
  backend/
    copilotEngine.js
    env.js
    executionAdapter.js
    journal.js
    openaiVisionClient.js
    runtimeStatus.js
    server.js
    strategyConfig.json
    strategyProfile.js
  extension/
    background.js
    content.js
    manifest.json
    overlay.css
    icons/
      icon.svg
  pinescript/
    nq-copilot-alerts.pine
    nq-session-vwap-profile.pine
  scripts/
    set-openai-key.ps1
  test/
    copilotEngine.test.js
  .env.example
  package.json
  PROJECT_HANDOFF.md
  README.md
```

## Important Files

- `backend/server.js` - Local HTTP API for state, screenshot analysis, chat, TradingView webhooks, health, and paper-order placeholder.
- `backend/openaiVisionClient.js` - Sends chart screenshots and prompts to the OpenAI Responses API.
- `backend/strategyProfile.js` - Main strategy prompt and NQ trading rules.
- `backend/copilotEngine.js` - Normalizes model output into overlay state.
- `backend/runtimeStatus.js` - Runtime/config status helpers.
- `backend/journal.js` - Optional local journal logging.
- `extension/manifest.json` - Browser extension permissions and content script setup.
- `extension/background.js` - Captures screenshots and calls the backend.
- `extension/content.js` - Injects and controls the TradingView overlay.
- `extension/overlay.css` - Glass panel, bubble, pressure meter, and chat styling.
- `scripts/set-openai-key.ps1` - Writes `.env` locally.
- `PROJECT_HANDOFF.md` - Current handoff summary for continuing development later.

## Requirements

- Windows PowerShell
- Node.js `>=20`
- Brave or Chrome
- TradingView account/session
- OpenAI API key with billing/quota enabled

## Installation

Open PowerShell:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm test
```

There are currently no npm package dependencies to install.

## Backend Setup

Create a `.env` file in the project root:

```text
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-5.4-mini
```

Do not put the real API key in extension files. The key must stay server-side.

You can also use the helper:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
.\scripts\set-openai-key.ps1
```

Start the backend:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm start
```

The backend runs at:

```text
http://localhost:8787
```

Check health:

```powershell
Invoke-RestMethod http://localhost:8787/health
```

If port `8787` is already in use:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
$conn = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($conn) { Stop-Process -Id $conn.OwningProcess -Force }
npm start
```

## Extension Setup

1. Open `brave://extensions` or `chrome://extensions`.
2. Enable `Developer mode`.
3. Click `Load unpacked`.
4. Select:

```text
C:\Users\MSI\Documents\TradingAgent\extension
```

5. Open or refresh TradingView.

After extension file changes:

1. Go back to `brave://extensions`.
2. Click reload on `TradingView NQ Copilot`.
3. Refresh TradingView.

## Usage

1. Start the backend with `npm start`.
2. Open an NQ TradingView chart.
3. Make sure your chart drawings are visible.
4. Click `Analyze Chart` in the copilot overlay.
5. Read:
   - grade
   - next-candle pressure
   - bias
   - guidance
   - warnings
6. Use `Ask about chart` for follow-up questions like:
   - `Is this a chase?`
   - `What confirmation is missing?`
   - `Would this be A-grade?`
   - `What should I wait for?`

The model should analyze the current screenshot only. If you want another timeframe analyzed, switch TradingView to that timeframe and click `Analyze Chart` again.

## Overlay Controls

- Drag the header to move the panel.
- Click `Analyze Chart` to capture and analyze the current chart.
- Use the chat box for follow-up questions.
- Use compact/full mode if enabled in the panel.
- Use the glass/transparency control if enabled in the panel.
- Click `-` to collapse the panel into the `NQ` bubble.
- Click the `NQ` bubble to reopen the panel.

## Optional Journal Logging

Journal logging is off by default.

Enable it in `.env`:

```text
TRADING_AGENT_JOURNAL=true
```

Restart the backend.

Journal entries are written to:

```text
data\journal.jsonl
```

Entries may include analysis snapshots, pressure, grade, warnings, and chat Q/A.

## Testing

Run:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm test
```

Validate extension syntax:

```powershell
node -c extension\content.js
node -c extension\background.js
```

## Troubleshooting

### Extension Does Not Update

Reload it manually:

1. Open `brave://extensions`.
2. Click reload on `TradingView NQ Copilot`.
3. Refresh TradingView.

### Backend Does Not Update

Restart it:

```powershell
cd C:\Users\MSI\Documents\TradingAgent
npm start
```

### Port 8787 Is Busy

```powershell
$conn = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if ($conn) { Stop-Process -Id $conn.OwningProcess -Force }
npm start
```

### API Key Or Quota Error

- Confirm `.env` contains `OPENAI_API_KEY`.
- Confirm OpenAI API billing/quota is enabled.
- Confirm `OPENAI_MODEL` is available to your API account.
- Restart backend after editing `.env`.

### Model Misreads Chart

Vision analysis is approximate. It can confuse visually similar levels or exact prices. Keep chart drawings visually distinct:

- VWAP should be a curved/sloping white line.
- VAH/VAL should be dotted or dashed horizontal white lines.
- POC should be a red horizontal line.
- Volume profile should remain cyan/blue.

## Current Limits

- No broker connection.
- No real order placement.
- Screenshot analysis is approximate.
- Exact price reading from screenshots is unreliable.
- Pine scripts are experimental and not part of the main workflow.
- Extension reload is manual after code changes.
- Backend restart is manual after backend or prompt changes.

## Future Improvements

- Clean model/status display in the overlay.
- Optional stronger-model `Deep Analyze` button.
- Cost/usage guardrails for daily API calls.
- Transparency slider polish.
- Better compact/full layout.
- Local journal viewer.
- Session recap and trade review mode.
- Safer structured strategy checklist if TradingView alerts are reintroduced.
- Better screenshot cropping to focus the chart area and ignore browser/UI noise.
- Optional user-defined visual legend stored in backend config.
