const express = require("express");
const router = express.Router();
const { runBenchmark, getResults } = require("../controllers/benchmark.controller");

// POST /api/run-benchmark — Execute the full benchmark loop
router.post("/run-benchmark", runBenchmark);

// GET /api/benchmark-results — Retrieve saved results
router.get("/benchmark-results", getResults);

module.exports = router;
