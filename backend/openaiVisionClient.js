import { buildVisionPrompt } from "./strategyProfile.js";
import { getActiveModel } from "./runtimeStatus.js";

const OPENAI_API_URL = "https://api.openai.com/v1/responses";

export async function analyzeChartWithVision({ imageDataUrl, chartNotes, visibleTimeframe }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = getActiveModel();

  if (!apiKey) {
    return {
      status: "placeholder",
      analysis: {
        grade: "No Trade",
        bias: "unknown",
        situation: "Vision model is not connected because OPENAI_API_KEY is not set.",
        warnings: ["Screenshot capture works, but no model call was made."],
        missingConfirmation: ["Set OPENAI_API_KEY and OPENAI_MODEL, then restart the backend."],
        nextBestAction: "Add your chart notes, set the API key, and run Analyze Chart again.",
        reminder: "Your edge comes from patience."
      }
    };
  }

  if (!imageDataUrl) {
    return {
      status: "placeholder",
      analysis: {
        grade: "No Trade",
        bias: "unknown",
        situation: "No screenshot was supplied for analysis.",
        warnings: ["Analysis requires a visible TradingView chart screenshot."],
        missingConfirmation: ["Open the chart tab and press Analyze Chart again."],
        nextBestAction: "Open TradingView and capture the chart.",
        reminder: "A missed trade is cheaper than a bad trade."
      }
    };
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: buildVisionPrompt(chartNotes, { visibleTimeframe })
            },
            {
              type: "input_image",
              image_url: imageDataUrl
            }
          ]
        }
      ],
      text: {
        format: {
          type: "json_object"
        }
      }
    })
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = body?.error?.message || `OpenAI API returned ${response.status}`;
    const imageProblem = message.toLowerCase().includes("valid image") || message.toLowerCase().includes("image data");
    return {
      status: "error",
      analysis: {
        grade: "No Trade",
        bias: "unknown",
        situation: message,
        warnings: ["Vision analysis failed."],
        missingConfirmation: [
          imageProblem
            ? "Capture a real TradingView screenshot from the extension."
            : "Check OPENAI_API_KEY, OPENAI_MODEL, and model vision access."
        ],
        nextBestAction: imageProblem
          ? "Open TradingView and press Analyze Chart again."
          : "Fix the model/API configuration, then analyze again.",
        reminder: "Protect capital first."
      }
    };
  }

  return {
    status: "complete",
    analysis: parseResponseJson(body)
  };
}

export async function askChartQuestion({ imageDataUrl, chartNotes, visibleTimeframe, question, lastAnalysis }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = getActiveModel();
  const trimmedQuestion = String(question || "").trim();

  if (!apiKey) {
    return {
      answer: "Vision chat is not connected because OPENAI_API_KEY is not set."
    };
  }

  if (!trimmedQuestion) {
    return {
      answer: "Ask a specific question about the current chart."
    };
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: buildChartQuestionPrompt({
                chartNotes,
                visibleTimeframe,
                question: trimmedQuestion,
                lastAnalysis
              })
            },
            ...(imageDataUrl
              ? [{
                  type: "input_image",
                  image_url: imageDataUrl
                }]
              : [])
          ]
        }
      ]
    })
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      answer: body?.error?.message || `OpenAI API returned ${response.status}`
    };
  }

  return {
    answer: body?.output_text || collectOutputText(body) || "I could not read a clear answer from the model."
  };
}

function parseResponseJson(body) {
  const text = body?.output_text || collectOutputText(body);
  if (!text) {
    return {
      grade: "No Trade",
      bias: "unknown",
      situation: "Model returned no readable analysis.",
      warnings: ["No model text found in response."],
      missingConfirmation: ["Try analysis again."],
      nextBestAction: "Wait for a clearer setup.",
      reminder: "Patience over activity."
    };
  }

  try {
    return JSON.parse(text);
  } catch {
    return {
      grade: "No Trade",
      bias: "unknown",
      situation: text.slice(0, 800),
      warnings: ["Model response was not valid JSON."],
      missingConfirmation: ["Try again or simplify chart notes."],
      nextBestAction: "Use the text analysis cautiously.",
      reminder: "Reaction over prediction."
    };
  }
}

function collectOutputText(body) {
  const chunks = [];
  for (const item of body?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === "output_text" && content.text) {
        chunks.push(content.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

function buildChartQuestionPrompt({ chartNotes, visibleTimeframe, question, lastAnalysis }) {
  return [
    "You are an NQ futures trading discipline copilot.",
    "Answer the trader's follow-up question about the current TradingView screenshot.",
    "Use the trader's strategy: reaction over prediction, patience, traps/reclaims/confirmation, no chasing.",
    "Line identity matters: curved white line is VWAP; blue curved bands are VWAP deviations, not VWAP. If white VWAP is not visible, say VWAP is not visible and do not talk about VWAP hold/reclaim/loss.",
    "Do not provide financial guarantees or automatic order instructions.",
    "Be concise: 2-5 short sentences or bullets.",
    `Selected timeframe: ${visibleTimeframe || "unknown"}`,
    `Line notes: ${chartNotes || "none"}`,
    `Last analysis summary: ${lastAnalysis ? JSON.stringify(lastAnalysis).slice(0, 1200) : "none"}`,
    "",
    `Trader question: ${question}`
  ].join("\n");
}
