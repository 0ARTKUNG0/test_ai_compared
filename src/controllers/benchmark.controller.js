const axios = require("axios");
const { performance } = require("perf_hooks");
const BenchmarkResult = require("../models/benchmarkResult.model");
const {
  loadModelConfigs,
  RUNS_PER_MODEL,
  DELAY_BETWEEN_CALLS_MS,
  API_TIMEOUT_MS,
  PROMPT_VERSION,
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_INPUT_TEXT,
} = require("../config/benchmark.config");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Try to parse the AI content as a JSON array of issues.
 * Returns the parsed array on success, or [] on failure.
 */
function tryExtractIssues(content) {
  if (!content || typeof content !== "string") return [];
  try {
    // Strip markdown code fences if present
    let cleaned = content.trim();
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    }
    const parsed = JSON.parse(cleaned);
    // V2 format: { issues: [...] }
    if (parsed && Array.isArray(parsed.issues)) return parsed.issues;
    // V1 format: plain array
    if (Array.isArray(parsed)) return parsed;
    return [];
  } catch {
    return [];
  }
}

/**
 * Call a single AI model using the OpenAI chat completions format.
 */
async function callModel({ modelName, provider, baseURL, apiKey, systemPrompt, inputText }) {
  const startTime = performance.now();

  const requestBody = {
    model: modelName,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: inputText },
    ],
    temperature: 0,
  };

  // Typhoon API requires max_tokens (default 150, max 8192)
  if (provider === "typhoon") {
    requestBody.max_tokens = 4096;
  }

  const response = await axios.post(
    `${baseURL}/chat/completions`,
    requestBody,
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      timeout: API_TIMEOUT_MS,
    }
  );

  const endTime = performance.now();
  const responseTimeMs = Math.round(endTime - startTime);

  return { rawResponse: response.data, responseTimeMs };
}

/**
 * POST /api/run-benchmark
 *
 * Accepts optional body overrides:
 *   { inputText, systemPrompt, promptVersion, models }
 *
 * Runs each configured model RUNS_PER_MODEL times,
 * saves every result to MongoDB, and returns a summary.
 */
async function runBenchmark(req, res) {
  const modelConfigs = loadModelConfigs();
  if (modelConfigs.length === 0) {
    return res.status(400).json({
      error: "No models configured. Check models.json and API keys in .env",
    });
  }

  // Allow body overrides (body may be undefined if no Content-Type header)
  const body = req.body || {};
  const inputText = body.inputText || DEFAULT_INPUT_TEXT;
  const systemPrompt = body.systemPrompt || DEFAULT_SYSTEM_PROMPT;
  const promptVersion = body.promptVersion || PROMPT_VERSION;

  // Optionally filter to specific models from body
  let configs = modelConfigs;
  if (body.models && Array.isArray(body.models)) {
    const requested = new Set(body.models);
    configs = modelConfigs.filter((c) => requested.has(c.modelName));
    if (configs.length === 0) {
      return res.status(400).json({
        error: "None of the requested models are configured in models.json",
        available: modelConfigs.map((c) => c.modelName),
      });
    }
  }

  const totalCalls = configs.length * RUNS_PER_MODEL;
  console.log(`\n${"=".repeat(60)}`);
  console.log(`[BENCHMARK] Starting — ${configs.length} model(s), ${RUNS_PER_MODEL} run(s) each = ${totalCalls} total calls`);
  console.log(`[BENCHMARK] Prompt version: ${promptVersion}`);
  console.log(`[BENCHMARK] Input text length: ${inputText.length} chars`);
  console.log(`${"=".repeat(60)}\n`);

  const results = [];
  let callIndex = 0;

  for (const config of configs) {
    for (let run = 1; run <= RUNS_PER_MODEL; run++) {
      callIndex++;
      const label = `[${callIndex}/${totalCalls}] ${config.modelName} — Run ${run}`;

      try {
        console.log(`${label} — calling...`);

        const { rawResponse, responseTimeMs } = await callModel({
          ...config,
          systemPrompt,
          inputText,
        });

        // Extract the assistant's message content
        const content = rawResponse?.choices?.[0]?.message?.content || "";
        const extractedIssues = tryExtractIssues(content);

        const record = await BenchmarkResult.create({
          modelName: config.modelName,
          provider: config.provider,
          promptVersion,
          inputText,
          systemPrompt,
          rawResponse,
          extractedIssues,
          responseTimeMs,
          runIndex: run,
          status: "success",
        });

        console.log(`${label} — done in ${responseTimeMs}ms (${extractedIssues.length} issues found)`);
        results.push({
          _id: record._id,
          modelName: config.modelName,
          runIndex: run,
          responseTimeMs,
          issuesCount: extractedIssues.length,
          status: "success",
        });
      } catch (err) {
        const errorMessage =
          err.response?.data?.error?.message ||
          err.response?.data?.message ||
          err.message ||
          "Unknown error";

        console.error(`${label} — FAILED: ${errorMessage}`);

        const failRecord = await BenchmarkResult.create({
          modelName: config.modelName,
          provider: config.provider,
          promptVersion,
          inputText,
          systemPrompt,
          rawResponse: {
            error: errorMessage,
            status: err.response?.status || null,
          },
          extractedIssues: [],
          responseTimeMs: -1,
          runIndex: run,
          status: "failed",
          errorMessage,
        });

        results.push({
          _id: failRecord._id,
          modelName: config.modelName,
          runIndex: run,
          responseTimeMs: -1,
          issuesCount: 0,
          status: "failed",
          error: errorMessage,
        });
      }

      // Sleep between calls (skip after last call)
      if (callIndex < totalCalls) {
        console.log(`   ...waiting ${DELAY_BETWEEN_CALLS_MS / 1000}s before next call`);
        await sleep(DELAY_BETWEEN_CALLS_MS);
      }
    }
  }

  // Build summary
  const summary = buildSummary(results);

  console.log(`\n${"=".repeat(60)}`);
  console.log(`[BENCHMARK] Complete. ${results.length} results saved to MongoDB.`);
  console.log(`${"=".repeat(60)}\n`);

  return res.json({
    message: "Benchmark complete",
    totalCalls: results.length,
    promptVersion,
    summary,
    results,
  });
}

/**
 * Build a per-model average summary from raw results.
 */
function buildSummary(results) {
  const byModel = {};

  for (const r of results) {
    if (!byModel[r.modelName]) {
      byModel[r.modelName] = { times: [], issues: [], failed: 0 };
    }
    if (r.status === "success") {
      byModel[r.modelName].times.push(r.responseTimeMs);
      byModel[r.modelName].issues.push(r.issuesCount);
    } else {
      byModel[r.modelName].failed++;
    }
  }

  return Object.entries(byModel).map(([modelName, data]) => {
    const avgTime =
      data.times.length > 0
        ? Math.round(data.times.reduce((a, b) => a + b, 0) / data.times.length)
        : null;
    const avgIssues =
      data.issues.length > 0
        ? +(data.issues.reduce((a, b) => a + b, 0) / data.issues.length).toFixed(1)
        : null;

    return {
      modelName,
      avgResponseTimeMs: avgTime,
      avgIssuesFound: avgIssues,
      successfulRuns: data.times.length,
      failedRuns: data.failed,
    };
  });
}

/**
 * GET /api/benchmark-results
 *
 * Query params: ?promptVersion=V1&modelName=gpt-4o-mini
 */
async function getResults(req, res) {
  const filter = {};
  if (req.query.promptVersion) filter.promptVersion = req.query.promptVersion;
  if (req.query.modelName) filter.modelName = req.query.modelName;

  const results = await BenchmarkResult.find(filter)
    .sort({ createdAt: -1 })
    .lean();

  return res.json({ count: results.length, results });
}

module.exports = { runBenchmark, getResults };
