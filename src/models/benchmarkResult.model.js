const mongoose = require("mongoose");

const benchmarkResultSchema = new mongoose.Schema({
  modelName: {
    type: String,
    required: true,
    index: true,
  },
  provider: {
    type: String,
    required: true,
  },
  promptVersion: {
    type: String,
    required: true,
    default: "V1",
  },
  inputText: {
    type: String,
    required: true,
  },
  systemPrompt: {
    type: String,
    required: true,
  },
  rawResponse: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  extractedIssues: {
    type: [mongoose.Schema.Types.Mixed],
    default: [],
  },
  responseTimeMs: {
    type: Number,
    required: true,
  },
  runIndex: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    enum: ["success", "failed"],
    default: "success",
  },
  errorMessage: {
    type: String,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model("BenchmarkResult4", benchmarkResultSchema);
