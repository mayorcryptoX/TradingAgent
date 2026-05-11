import { appendFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isJournalEnabled } from "./runtimeStatus.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const rootDir = resolve(__dirname, "..");
const journalPath = join(rootDir, "data", "journal.jsonl");

export async function writeJournalEntry(type, payload) {
  if (!isJournalEnabled()) {
    return;
  }

  const entry = {
    type,
    at: new Date().toISOString(),
    ...payload
  };

  await mkdir(join(rootDir, "data"), { recursive: true });
  await appendFile(journalPath, `${JSON.stringify(entry)}\n`, "utf8");
}
