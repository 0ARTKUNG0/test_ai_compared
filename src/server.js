require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");

const benchmarkRoutes = require("./routes/benchmark.routes");

const app = express();
const PORT = process.env.PORT || 4000;
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/ai-benchmark";

// Middleware
app.use(express.json({ limit: "5mb" }));

// Routes
app.use("/api", benchmarkRoutes);

// Health check
app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "AI Model Benchmark System" });
});

// Connect to MongoDB, then start server
mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log("[DB] Connected to MongoDB");
    app.listen(PORT, () => {
      console.log(`[SERVER] Running on http://localhost:${PORT}`);
      console.log(`[SERVER] POST /api/run-benchmark  — Start a benchmark run`);
      console.log(`[SERVER] GET  /api/benchmark-results — View saved results`);
    });
  })
  .catch((err) => {
    console.error("[DB] MongoDB connection failed:", err.message);
    process.exit(1);
  });
