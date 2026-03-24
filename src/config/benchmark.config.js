/**
 * Benchmark Configuration
 *
 * Loads model list and provider base URLs from models.json.
 * API keys are resolved from .env using each provider's envKey.
 */

const path = require("path");
const fs = require("fs");

const MODELS_JSON_PATH = path.resolve(__dirname, "../../models.json");

/**
 * Read models.json and resolve each model to { modelName, baseURL, apiKey }.
 * Skips models whose provider API key is missing from .env.
 */
function loadModelConfigs() {
  if (!fs.existsSync(MODELS_JSON_PATH)) {
    console.error(`[CONFIG] models.json not found at ${MODELS_JSON_PATH}`);
    return [];
  }

  const raw = JSON.parse(fs.readFileSync(MODELS_JSON_PATH, "utf-8"));
  const { providers = {}, models = [] } = raw;

  if (models.length === 0) {
    console.warn("[CONFIG] models.json has an empty models array");
    return [];
  }

  const configs = [];

  for (const model of models) {
    const provider = providers[model.provider];

    if (!provider) {
      console.warn(
        `[CONFIG] Skipping "${model.id}" — provider "${model.provider}" not defined in models.json`
      );
      continue;
    }

    const apiKey = process.env[provider.envKey];

    if (!apiKey) {
      console.warn(
        `[CONFIG] Skipping "${model.id}" — missing env var ${provider.envKey}`
      );
      continue;
    }

    configs.push({
      modelName: model.id,
      provider: model.provider,
      baseURL: provider.baseURL,
      apiKey,
    });
  }

  console.log(
    `[CONFIG] Loaded ${configs.length}/${models.length} model(s) from models.json`
  );

  return configs;
}

// Number of runs per model
const RUNS_PER_MODEL = 2;

// Delay between API calls (ms)
const DELAY_BETWEEN_CALLS_MS = 3000;

// API request timeout (ms)
const API_TIMEOUT_MS = 120_000;

// Prompt version tag
const PROMPT_VERSION = "V4";

// Default system prompt
const DEFAULT_SYSTEM_PROMPT = `You are an expert Thai contextual spelling checker. You MUST read and understand the ENTIRE sentence context before making any corrections.
FIND AND FIX THESE ERRORS:
- Contextual typos (CRITICAL): Typos that change the meaning or don't fit the sentence. Always choose the replacement that makes logical sense in the context (e.g., "ไปเที่ยวนันไหม" -> "ไปเที่ยวกันไหม").
- Missing characters: "ไท" -> "ไทย", "อาหร" -> "อาหาร"
- Missing tone marks: "เทียง" -> "เที่ยง"
- Wrong characters: "กิด" -> "กิน"
- Wrong tone marks: "ข่าว" -> "ข้าว"
DO NOT:
- Do NOT rewrite the entire sentence or change the core meaning.
- Do NOT choose a visually similar word if it makes no sense in the context (Context is more important than visual similarity).
- Do NOT correct or remove the string "[---PAGE_BREAK---]". It is a page separator and must remain exactly as is in the original text.
- Rules: 0-based index, max 30 issues, order by start. If the text has "[---PAGE_BREAK---]", ignore those segments when finding errors.
OUTPUT JSON:
{
  "language": "th",
  "issues": [
    {"start": 0, "end": 2, "span": "ไท", "replacement": "ไทย", "reason": "ขาดตัว ย"}
  ]
}
Rules: 0-based index, max 20 issues, order by start
If no errors: {"language":"th","issues":[]}`;

// Default input text (placeholder — replace with your real text)
const DEFAULT_INPUT_TEXT = `โอ๊ยแกร๊! วันนี้ฉันขี้เกลียดอยู่บ้านมาก อากาศมันร้อนแถบจะบ้าตาย ว่าจะไปกดสิวที่คลีนิคซะหน่อย หล่อนเห็นโปรโมชันในเว็ปไซต์ร้านรึยัง รีบแต่งตัวตามมาเลยน๊ะ`;

module.exports = {
  loadModelConfigs,
  RUNS_PER_MODEL,
  DELAY_BETWEEN_CALLS_MS,
  API_TIMEOUT_MS,
  PROMPT_VERSION,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_INPUT_TEXT,
};
