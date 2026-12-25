// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const TRANSLATED = { status: 200, headers: { "beacon-translation": "1" }, text: " Hi!\n" };

for (const target of ["cs", "en"]) {
  test(`translates to ${target} and shows nothing but the translation`, () => {
    const { items, requests } = run("Привет", {}, target);
    assert.deepEqual(items, [
      { title: "Hi!", icon: { symbol: "translate" }, action: { type: "paste", text: "Hi!" } },
    ]);
    assert.deepEqual(requests, [["webhook", { text: "Привет", target }]]);
  });
}

for (const [name, change] of Object.entries({
  "an answer that is not a translation": { headers: {}, text: "Accepted" },
  "a failed request": { status: 500 },
  "an empty translation": { text: "" },
})) {
  test(`refuses ${name}`, () => {
    assert.throws(() => run("Hello", { post: () => ({ ...TRANSLATED, ...change }) }), /did not return a translation/);
  });
}

test("uses the punctuation that people type", () => {
  const cases = {
    "I’m—I mean, he’s—ready…": "I'm - I mean, he's - ready...",
    "It works — “mostly”": 'It works - "mostly"',
    "„Uložit“ – 15–16 h": '"Uložit" - 15-16 h',
    "— one\n— two": "- one\n- two",
    "well-known --flag": "well-known --flag",
  };
  for (const [text, expected] of Object.entries(cases)) {
    assert.equal(run("Hello", { post: () => ({ ...TRANSLATED, text }) }).items[0].title, expected);
  }
});

test("says when the token is wrong", () => {
  assert.throws(() => run("Hello", { post: () => ({ ...TRANSLATED, status: 401 }) }), /refused the token/);
});

test("asks to update a Beacon that cannot send requests", () => {
  assert.throws(() => run("Hello", { post: undefined }), /Update Beacon/);
});

// Runs a command with a stand-in for Beacon's script API.
function run(query, changes = {}, target = "en") {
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
  const items = handlers[`to-${target}`](query);
  return JSON.parse(JSON.stringify({ items, requests }));
}
