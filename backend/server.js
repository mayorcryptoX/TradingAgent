import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./env.js";
import { buildInitialState, evaluateRules, applyStaleness, mergeScreenshot, mergeAnalysisRequest, mergeVisionAnalysis } from "./copilotEngine.js";
import { createPaperExecutionAdapter } from "./executionAdapter.js";
import { analyzeChartWithVision, askChartQuestion } from "./openaiVisionClient.js";
import { writeJournalEntry } from "./journal.js";
import { getRuntimeStatus } from "./runtimeStatus.js";

loadEnvFile();

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const rootDir = resolve(__dirname, "..");
const extensionDir = join(rootDir, "extension");
const port = Number(process.env.PORT || 8787);
const paperExecution = createPaperExecutionAdapter();

let copilotState = buildInitialState();

const server = http.createServer(async (req, res) => {
  try {
    setCorsHeaders(res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "tradingview-copilot", ...getRuntimeStatus(), paperExecution });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/state") {
      copilotState = applyStaleness(copilotState);
      sendJson(res, 200, withRuntimeStatus(copilotState));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/webhook/tradingview") {
      const payload = await readJson(req);
      copilotState = {
        ...copilotState,
        ...evaluateRules(payload)
      };
      sendJson(res, 200, { ok: true, state: copilotState });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/screenshot") {
      const payload = await readJson(req, 8_000_000);
      copilotState = mergeScreenshot(copilotState, payload);
      sendJson(res, 200, { ok: true, state: copilotState });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/analyze-screenshot") {
      const payload = await readJson(req, 8_000_000);
      copilotState = mergeAnalysisRequest(copilotState, payload);
      const visionResult = await analyzeChartWithVision(payload);
      if (visionResult.status === "complete" || visionResult.status === "error" || visionResult.status === "placeholder") {
        copilotState = mergeVisionAnalysis(copilotState, visionResult.analysis, payload);
      }
      await writeJournalEntry("analysis", {
        capturedAt: payload.capturedAt || null,
        url: payload.url || null,
        title: payload.title || null,
        grade: copilotState.grade,
        pressureScore: copilotState.analysis?.pressureScore ?? null,
        pressureLabel: copilotState.analysis?.pressureLabel ?? null,
        analysis: copilotState.analysis || null
      });
      sendJson(res, 200, { ok: true, state: withRuntimeStatus(copilotState) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/chat") {
      const payload = await readJson(req, 8_000_000);
      const result = await askChartQuestion({
        ...payload,
        lastAnalysis: copilotState.analysis || null
      });
      copilotState = {
        ...copilotState,
        chat: [
          ...(copilotState.chat || []).slice(-5),
          {
            question: String(payload.question || "").slice(0, 500),
            answer: result.answer,
            at: new Date().toISOString()
          }
        ]
      };
      await writeJournalEntry("chat", {
        question: String(payload.question || "").slice(0, 500),
        answer: result.answer,
        grade: copilotState.grade,
        pressureScore: copilotState.analysis?.pressureScore ?? null,
        pressureLabel: copilotState.analysis?.pressureLabel ?? null
      });
      sendJson(res, 200, { ok: true, answer: result.answer, state: withRuntimeStatus(copilotState) });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/paper-order") {
      const payload = await readJson(req);
      sendJson(res, 200, await paperExecution.placeOrder(payload));
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/extension/")) {
      await serveStatic(res, extensionDir, url.pathname.replace("/extension/", ""));
      return;
    }

    sendJson(res, 404, { ok: false, error: "Not found" });
  } catch (error) {
    const status = error.statusCode || 500;
    sendJson(res, status, {
      ok: false,
      error: status === 500 ? "Internal server error" : error.message
    });
  }
});

server.listen(port, () => {
  console.log(`TradingView copilot backend running on http://localhost:${port}`);
});

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

async function readJson(req, maxBytes = 1_000_000) {
  const body = await readBody(req, maxBytes);
  if (!body.trim()) {
    return {};
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
}

function readBody(req, maxBytes) {
  return new Promise((resolveBody, rejectBody) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) {
        const error = new Error("Request body is too large");
        error.statusCode = 413;
        rejectBody(error);
        req.destroy();
      }
    });
    req.on("end", () => resolveBody(body));
    req.on("error", rejectBody);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload, null, 2));
}

function withRuntimeStatus(state) {
  return {
    ...state,
    runtime: getRuntimeStatus()
  };
}

async function serveStatic(res, baseDir, requestedPath) {
  const safePath = requestedPath.replaceAll("\\", "/").replace(/^\/+/, "");
  const filePath = resolve(baseDir, safePath || "index.html");

  if (!filePath.startsWith(resolve(baseDir))) {
    sendJson(res, 403, { ok: false, error: "Forbidden" });
    return;
  }

  const contents = await readFile(filePath);
  res.writeHead(200, { "Content-Type": contentTypeFor(filePath) });
  res.end(contents);
}

function contentTypeFor(filePath) {
  const types = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml"
  };
  return types[extname(filePath)] || "application/octet-stream";
}
