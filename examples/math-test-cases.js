/**
 * Example: Math Test Cases
 *
 * Test cases for the math agent example.
 */

const testCases = [
  { input: "What is 15 + 27?", expected: "42" },
  { input: "What is 100 - 35?", expected: "65" },
  { input: "What is 12 * 8?", expected: "96" },
  { input: "What is 144 / 12?", expected: "12" },
  { input: "What is the square root of 64?", expected: "8" },
  { input: "If a rectangle has width 5 and height 8, what is its area?", expected: "40" },
  { input: "Solve: 2x + 5 = 15. What is x?", expected: "5" },
  { input: "What is 25% of 200?", expected: "50" },
];

function evaluateOutput(output, testCase) {
  try {
    // Try to parse JSON response
    const result = JSON.parse(output);
    const answer = result.answer.toString().trim();
    const expected = testCase.expected.toString().trim();

    // Check if answer matches (exactly or as substring)
    const matches =
      answer === expected ||
      answer.includes(expected) ||
      expected.includes(answer);

    return matches ? 1.0 : 0.0;
  } catch (e) {
    // If not valid JSON, try to find the expected answer in the response
    const responseStr = output.toString().toLowerCase();
    const expectedStr = testCase.expected.toString().toLowerCase();

    return responseStr.includes(expectedStr) ? 0.5 : 0.0;
  }
}

module.exports = { testCases, evaluateOutput };
