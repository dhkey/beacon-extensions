// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const TRANSLATED = { status: 200, headers: { "beacon-translation": "1" }, text: " Hi!\n" };

test("pastes the translation and shows nothing else", () => {
  assert.deepEqual(run("Привет").items, [
    { title: "Hi!", icon: { symbol: "translate" }, action: { type: "paste", text: "Hi!" } },
  ]);
});

for (const [query, text, target, fallback, style] of [
  ["Привет", "Привет", "en", "cs", ""],
  ["cs: Привет", "Привет", "cs", "", ""],
  ["CZ:Привет", "Привет", "cs", "", ""],
  ["en, коротко: Ahoj", "Ahoj", "en", "", "коротко"],
  ["cs: first\nsecond: third", "first\nsecond: third", "cs", "", ""],
  ["de: Hallo", "de: Hallo", "en", "cs", ""],
  ["Note: this", "Note: this", "en", "cs", ""],
]) {
  test(`understands ${JSON.stringify(query)}`, () => {
    assert.deepEqual(run(query).requests, [["webhook", { text, target, fallback, style }]]);
  });
}

test("waits for the text after a language", () => {
  assert.deepEqual(run("cs: "), { items: [], requests: [] });
});

for (const [name, change] of Object.entries({
  "an answer that is not a translation": { headers: {}, text: "Accepted" },
  "a failed request": { status: 500 },
  "an empty translation": { text: "" },
})) {
  test(`refuses ${name}`, () => {
    assert.throws(() => run("Hello", { post: () => ({ ...TRANSLATED, ...change }) }), /did not return a translation/);
  });
}

test("asks to update a Beacon that cannot send requests", () => {
  assert.throws(() => run("Hello", { post: undefined }), /Update Beacon/);
});

// Runs the command with a stand-in for Beacon's script API.
function run(query, changes = {}) {
  const handlers = {};
  const requests = [];
  const beacon = {
    registerCommand: (id, handler) => (handlers[id] = handler),
    post: (...request) => {
      requests.push(request);
      return TRANSLATED;
    },
    ...changes,
  };
  vm.runInNewContext(script, { beacon });
  const items = handlers.translate(query);
  return JSON.parse(JSON.stringify({ items, requests }));
}
