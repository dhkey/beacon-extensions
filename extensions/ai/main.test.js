// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const message = (text, fields) => ({ type: "message", content: [{ type: "output_text", text }], ...fields });
const CHAT = [
  { role: "user", text: "Hi" },
  { role: "assistant", text: "Hello!" },
  { role: "user", text: "How are you?" },
];

test("sends the whole chat and returns the answer", () => {
  const { answer, requests } = run({ output: [{ type: "reasoning", summary: [] }, message(" Fine.\n")] });
  assert.equal(answer, "Fine.");
  assert.equal(requests.length, 1);
  const [setting, { model, input, store }] = requests[0];
  assert.equal(setting, "chatgpt-address");
  assert.equal(model, "gpt-6.2-sol");
  assert.equal(store, false);
  assert.deepEqual(input, [
    { role: "user", content: "Hi" },
    { role: "assistant", content: "Hello!" },
    { role: "user", content: "How are you?" },
  ]);
});

test("uses the model in the settings", () => {
  const { requests } = run({ output: [message("Fine.")] }, { settings: { provider: "chatgpt", model: "gpt-6-luna" } });
  assert.equal(requests[0][1].model, "gpt-6-luna");
});

test("leaves out remarks before the answer", () => {
  const output = [message("Let me think.", { phase: "commentary" }), message("Fine.", { phase: "final_answer" })];
  assert.equal(run({ output }).answer, "Fine.");
});

test("shows a refusal as the answer", () => {
  const output = [{ type: "message", content: [{ type: "refusal", refusal: "I cannot help with that." }] }];
  assert.equal(run({ output }).answer, "I cannot help with that.");
});

test("says when the answer was cut off", () => {
  assert.match(run({ status: "incomplete", output: [message("Fi")] }).answer, /^Fi\n\n.*cut off/);
});

for (const [name, status, error, expected] of [
  ["a wrong key", 401, { message: "Incorrect API key provided: sk-1" }, /refused the API key/],
  ["an unknown model", 404, { code: "model_not_found" }, /“gpt-6.2-sol” does not exist/],
  ["an empty balance", 429, { code: "credit_balance_exhausted" }, /no credit left/],
  ["a chat that is too long", 400, { code: "context_length_exceeded" }, /too long/],
  ["another failure", 429, { message: "Slow down." }, /^Error: Slow down\.$/],
  ["a failure without a message", 503, undefined, /HTTP 503/],
]) {
  test(`explains ${name}`, () => {
    assert.throws(() => run({ error }, { status }), expected);
  });
}

test("refuses an answer without text", () => {
  for (const body of [{ output: [] }, {}, "not JSON"]) {
    assert.throws(() => run(body), /sent no answer/);
  }
});

// Runs the command with a stand-in for Beacon's script API.
function run(body, { status = 200, settings = { provider: "chatgpt" } } = {}) {
  let handler;
  const requests = [];
  const beacon = {
    settings,
    registerCommand: (_, registered) => (handler = registered),
    post: (...request) => {
      requests.push(request);
      return { status, headers: {}, text: typeof body === "string" ? body : JSON.stringify(body) };
    },
  };
  vm.runInNewContext(script, { beacon });
  const answer = handler(CHAT);
  return JSON.parse(JSON.stringify({ answer, requests }));
}
