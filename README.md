# evolve-agent

Build agents that improve their own prompts through automated iteration and testing. Instead of manually tweaking prompts, let your agent learn from failures and refine itself.

## Quick Start

```bash
# Install the skill
git clone https://github.com/<username>/evolve-agent ~/.claude/skills/evolve-agent
cd ~/.claude/skills/evolve-agent
npm install

# Run it
npx evolve-agent --agent test-agent.js --task-file test-cases.js --iterations 3
```

## What It Does

1. **Baseline Testing** — Runs your agent N times against test cases, measures accuracy, speed, and cost
2. **Failure Analysis** — Collects all failures and identifies patterns
3. **Prompt Refinement** — Uses Claude to generate improved prompts based on failure patterns
4. **A/B Testing** — Tests the refined prompt and compares to baseline
5. **Auto-Accept** — If improved, saves the new prompt; if not, reverts
6. **Iteration** — Repeats for N cycles until improvements plateau

## Requirements

- Node.js 18+
- npm 9+
- `@anthropic-ai/sdk` (installed by npm)
- `ANTHROPIC_API_KEY` environment variable set

## Installation

```bash
git clone https://github.com/<username>/evolve-agent ~/.claude/skills/evolve-agent
cd ~/.claude/skills/evolve-agent
npm install
```

## Usage

### Basic Usage

```bash
npx evolve-agent \
  --agent my-agent.js \
  --task-file test-cases.js \
  --iterations 3 \
  --runs-per-iteration 5
```

### All Options

```bash
npx evolve-agent \
  --agent <path>                    # Agent file (required)
  --task-file <path>                # Test cases file (required)
  --iterations 3                     # Evolution cycles (default: 3)
  --runs-per-iteration 5             # Runs per cycle (default: 5)
  --improvement-threshold 10         # Min % improvement to accept (default: 10)
  --output-dir ./results             # Output directory (default: current dir)
  --model claude-3-5-sonnet-20241022 # Claude model (default: sonnet)
  --evaluator custom-eval.js         # Custom evaluator (optional)
  --verbose                          # Show detailed logs
```

## How to Structure Your Files

### Agent File

```javascript
// my-agent.js
const Anthropic = require("@anthropic-ai/sdk");
const client = new Anthropic();

async function myAgent(input) {
  const response = await client.messages.create({
    model: "claude-3-5-sonnet-20241022",
    max_tokens: 500,
    messages: [
      {
        role: "user",
        content: `Solve this: ${input}. Return JSON: { "answer": "...", "reasoning": "..." }`,
      },
    ],
  });

  return response.content[0].text;
}

module.exports = { myAgent };
```

### Test Cases File

```javascript
// test-cases.js
const testCases = [
  { input: "What is 10 + 5?", expected: "15" },
  { input: "What is 20 * 3?", expected: "60" },
  { input: "What is 100 / 4?", expected: "25" },
];

function evaluateOutput(output, testCase) {
  try {
    const result = JSON.parse(output);
    return result.answer === testCase.expected ? 1 : 0;
  } catch (e) {
    return 0;
  }
}

module.exports = { testCases, evaluateOutput };
```

### Custom Evaluator (Optional)

```javascript
// custom-eval.js
function evaluateOutput(output, testCase) {
  // Return a score between 0 and 1
  // Or a percentage (0-100)
  const isCorrect = output.includes(testCase.expected);
  const hasReasoning = output.split(" ").length > 20;

  return (isCorrect ? 0.7 : 0) + (hasReasoning ? 0.3 : 0);
}

module.exports = { evaluateOutput };
```

Then use it:

```bash
npx evolve-agent --agent my-agent.js --task-file test-cases.js --evaluator custom-eval.js
```

## Output Files

After running, you'll get:

- **evolution-log.json** — Detailed metrics for each cycle (accuracy, speed, tokens, failures)
- **prompts-by-cycle.txt** — Full text of prompts at each evolution stage
- **final-prompt.txt** — The best prompt found (or original if no improvement)

## Examples

See the `examples/` directory for working examples:

- **math-agent.js** + **math-test-cases.js** — Evolving a math problem solver
- **code-agent.js** + **code-test-cases.js** — Evolving a code generator

## License

MIT
