/**
 * Example: Math Agent
 *
 * A simple agent that solves math problems.
 * Used to demonstrate the evolve-agent skill.
 */

const Anthropic = require("@anthropic-ai/sdk");

const client = new Anthropic();

async function myAgent(input) {
  const response = await client.messages.create({
    model: "claude-3-5-sonnet-20241022",
    max_tokens: 300,
    messages: [
      {
        role: "user",
        content: `Solve this math problem: ${input}

Return your answer in this JSON format:
{
  "answer": "<the numerical answer>",
  "reasoning": "<explain your steps>"
}

Only return the JSON, no other text.`,
      },
    ],
  });

  return response.content[0].text;
}

module.exports = { myAgent };
