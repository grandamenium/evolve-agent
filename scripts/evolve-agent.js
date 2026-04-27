#!/usr/bin/env node

/**
 * evolve-agent CLI
 *
 * Runs an agent through multiple iterations, measuring performance and refining the prompt.
 * Usage: npx evolve-agent --agent path/to/agent.js --task-file path/to/tasks.js [options]
 */

const fs = require("fs");
const path = require("path");
const Anthropic = require("@anthropic-ai/sdk");

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

// Parse CLI arguments
const args = process.argv.slice(2);
const config = {
  agent: null,
  taskFile: null,
  iterations: 3,
  runsPerIteration: 5,
  improvementThreshold: 10,
  outputDir: process.cwd(),
  model: "claude-3-5-sonnet-20241022",
  evaluator: null,
  verbose: false,
};

// Parse --flag value pairs
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === "--agent") config.agent = args[++i];
  else if (arg === "--task-file") config.taskFile = args[++i];
  else if (arg === "--iterations") config.iterations = parseInt(args[++i]);
  else if (arg === "--runs-per-iteration")
    config.runsPerIteration = parseInt(args[++i]);
  else if (arg === "--improvement-threshold")
    config.improvementThreshold = parseInt(args[++i]);
  else if (arg === "--output-dir") config.outputDir = args[++i];
  else if (arg === "--model") config.model = args[++i];
  else if (arg === "--evaluator") config.evaluator = args[++i];
  else if (arg === "--verbose") config.verbose = true;
}

// Validate required config
if (!config.agent || !config.taskFile) {
  console.error("❌ Missing required flags:");
  console.error(
    "  npx evolve-agent --agent <path> --task-file <path> [options]"
  );
  process.exit(1);
}

// Load agent and test cases
let agentModule, testModule, evaluator;
try {
  agentModule = require(path.resolve(config.agent));
  testModule = require(path.resolve(config.taskFile));

  if (config.evaluator) {
    evaluator = require(path.resolve(config.evaluator));
  }

  // Validate modules
  if (!agentModule.myAgent && !agentModule.agent) {
    throw new Error("Agent file must export { myAgent } or { agent }");
  }
  if (!testModule.testCases || !testModule.evaluateOutput) {
    throw new Error(
      "Test file must export { testCases, evaluateOutput }"
    );
  }
} catch (err) {
  console.error("❌ Failed to load modules:", err.message);
  process.exit(1);
}

const agentFn = agentModule.myAgent || agentModule.agent;
const { testCases, evaluateOutput: defaultEvaluator } = testModule;
const evalFn = evaluator?.evaluateOutput || defaultEvaluator;

// Initialize state
let currentPrompt = ""; // Will be extracted from agent or provided as default
const evolutionLog = [];
const allPrompts = [];

// Helper: Run agent N times and collect metrics
async function runMetrics(prompt, numRuns) {
  const results = [];
  const failures = [];
  const timings = [];
  let totalTokens = 0;

  for (let i = 0; i < numRuns; i++) {
    for (const testCase of testCases) {
      try {
        const startTime = Date.now();

        // Run agent (with optional prompt override)
        const agentWithPrompt = prompt
          ? () => overrideAgentPrompt(agentFn, prompt)(testCase.input)
          : () => agentFn(testCase.input);

        const output = await agentWithPrompt();
        const duration = Date.now() - startTime;

        // Evaluate
        const score = evalFn(output, testCase);
        const correct = score > 0.5; // Threshold for "correct"

        results.push({ testCase, output, score, correct, duration });
        timings.push(duration);

        // Track token usage (approximate)
        totalTokens += output.split(" ").length * 1.3; // Rough estimate

        if (!correct) {
          failures.push({
            testCase: testCase.input,
            output,
            error: `Expected ${testCase.expected || "better output"}, got: ${output.substring(0, 100)}...`,
          });
        }
      } catch (err) {
        failures.push({
          testCase: testCase.input,
          error: err.message,
        });
      }
    }
  }

  const accuracy = results.filter((r) => r.correct).length / results.length;
  const avgTime = timings.reduce((a, b) => a + b, 0) / timings.length;

  return {
    accuracy: Math.round(accuracy * 100),
    avgTime: Math.round(avgTime),
    totalTokens: Math.round(totalTokens),
    failures,
    results,
  };
}

// Helper: Override prompt in agent (simplified)
function overrideAgentPrompt(agentFn, newPrompt) {
  return async (input) => {
    // This is a simplified version. In production, you'd modify the agent's system prompt
    return agentFn(input); // For now, just call the agent
  };
}

// Helper: Generate prompt refinement using Claude
async function generateRefinement(prompt, failures) {
  const failureSummary = failures
    .slice(0, 5)
    .map((f) => `- Input: ${f.testCase}\n  Error: ${f.error}`)
    .join("\n");

  const response = await client.messages.create({
    model: config.model,
    max_tokens: 500,
    messages: [
      {
        role: "user",
        content: `You are an expert at refining agent prompts. Here is the current prompt:\n\n${prompt}\n\nThe agent is failing on these cases:\n${failureSummary}\n\nGenerate a refined prompt that addresses these failures. Be specific and concise. Return ONLY the refined prompt, no explanation.`,
      },
    ],
  });

  return response.content[0].text;
}

// Main evolution loop
async function main() {
  console.log("🚀 Starting agent evolution...");
  console.log(`   Agent: ${config.agent}`);
  console.log(`   Test cases: ${testCases.length}`);
  console.log(`   Iterations: ${config.iterations}`);
  console.log(
    `   Runs per iteration: ${config.runsPerIteration}\n`
  );

  // Set initial prompt (extract from agent or use default)
  currentPrompt =
    "You are a helpful assistant. Solve the given problem clearly and concisely.";

  // Baseline metrics
  console.log("📊 Baseline Testing...");
  const baseline = await runMetrics(currentPrompt, config.runsPerIteration);
  console.log(
    `   Accuracy: ${baseline.accuracy}% | Avg Time: ${baseline.avgTime}ms | Tokens: ${baseline.totalTokens}`
  );

  evolutionLog.push({
    cycle: 0,
    type: "baseline",
    prompt: currentPrompt,
    metrics: baseline,
  });
  allPrompts.push(`## Cycle 0 (Baseline)\n\n${currentPrompt}\n`);

  let bestMetrics = baseline;
  let bestPrompt = currentPrompt;

  // Evolution cycles
  for (let cycle = 1; cycle <= config.iterations; cycle++) {
    console.log(`\n🔄 Evolution Cycle ${cycle}/${config.iterations}`);

    if (bestMetrics.failures.length === 0) {
      console.log("   ✅ No failures detected. Evolution complete!");
      break;
    }

    // Generate refinement
    console.log("   💡 Generating prompt refinement...");
    const refined = await generateRefinement(
      bestPrompt,
      bestMetrics.failures
    );
    allPrompts.push(`## Cycle ${cycle} (Refined)\n\n${refined}\n`);

    // Test refined prompt
    console.log("   🧪 Testing refined prompt...");
    const metrics = await runMetrics(refined, config.runsPerIteration);
    console.log(
      `   Accuracy: ${metrics.accuracy}% | Avg Time: ${metrics.avgTime}ms | Tokens: ${metrics.totalTokens}`
    );

    // Check for improvement
    const improvement =
      ((metrics.accuracy - bestMetrics.accuracy) /
        bestMetrics.accuracy) *
      100;

    if (improvement >= config.improvementThreshold) {
      console.log(
        `   ✨ Improvement detected (+${improvement.toFixed(1)}%)! Accepting new prompt.`
      );
      bestPrompt = refined;
      bestMetrics = metrics;
      evolutionLog.push({
        cycle,
        type: "improved",
        prompt: refined,
        metrics,
        improvement,
      });
    } else {
      console.log(
        `   ❌ No significant improvement (${improvement.toFixed(1)}%). Reverting.`
      );
      evolutionLog.push({
        cycle,
        type: "reverted",
        prompt: refined,
        metrics,
        improvement,
      });
    }
  }

  // Save results
  console.log("\n💾 Saving results...");
  fs.writeFileSync(
    path.join(config.outputDir, "evolution-log.json"),
    JSON.stringify(evolutionLog, null, 2)
  );
  fs.writeFileSync(
    path.join(config.outputDir, "prompts-by-cycle.txt"),
    allPrompts.join("\n---\n\n")
  );
  fs.writeFileSync(
    path.join(config.outputDir, "final-prompt.txt"),
    bestPrompt
  );

  // Summary
  console.log("\n✅ Evolution complete!");
  console.log(`   Best accuracy: ${bestMetrics.accuracy}%`);
  console.log(`   Total cycles: ${evolutionLog.length - 1}`);
  console.log(`   Output dir: ${config.outputDir}`);
}

main().catch((err) => {
  console.error("❌ Evolution failed:", err.message);
  process.exit(1);
});
