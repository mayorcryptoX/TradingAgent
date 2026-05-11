export function getActiveModel() {
  return process.env.OPENAI_MODEL || "gpt-5.5";
}

export function getRuntimeStatus() {
  return {
    model: getActiveModel(),
    apiKeyConfigured: Boolean(process.env.OPENAI_API_KEY),
    journalEnabled: isJournalEnabled()
  };
}

export function isJournalEnabled() {
  return /^(1|true|yes)$/i.test(String(process.env.TRADING_AGENT_JOURNAL || ""));
}
