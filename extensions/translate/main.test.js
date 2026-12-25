// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");

test("pastes the translation and shows nothing else", () => {
  const { items } = run("Привет");
  assert.deepEqual(items, [
    { title: "translated", icon: { symbol: "translate" }, action: { type: "paste", text: "translated" } },
  ]);
});

for (const [query, text, options] of [
  ["Привет", "Привет", { to: "en", fallback: "uk" }],
  ["de: Привет", "Привет", { to: "de", style: "" }],
  ["CS:Привет", "Привет", { to: "cs", style: "" }],
  ["cz: Привет", "Привет", { to: "cs", style: "" }],
  ["ua, коротко: Hello", "Hello", { to: "uk", style: "коротко" }],
  ["de: first\nsecond: third", "first\nsecond: third", { to: "de", style: "" }],
  ["to: everyone", "to: everyone", { to: "en", fallback: "uk" }],
  ["hi: there", "hi: there", { to: "en", fallback: "uk" }],
  ["Note: this", "Note: this", { to: "en", fallback: "uk" }],
]) {
  test(`understands ${JSON.stringify(query)}`, () => {
    assert.deepEqual(run(query).requests, [{ text, options }]);
  });
}

test("has no other language to offer when the person uses only English", () => {
  assert.deepEqual(run("Hello", { languages: ["en"] }).requests[0].options, { to: "en", fallback: "" });
});

test("waits for the text after a language", () => {
  assert.deepEqual(run("de: "), { items: [], requests: [] });
});

test("asks to update a Beacon that cannot translate", () => {
  assert.throws(() => run("Hello", { translate: undefined }), /Update Beacon/);
});

// Runs the command with a stand-in for Beacon's script API.
function run(query, changes = {}) {
  const handlers = {};
  const requests = [];
  const beacon = {
    registerCommand: (id, handler) => (handlers[id] = handler),
    languages: ["en", "uk"],
    translate: (text, options) => {
      requests.push({ text, options });
      return "translated";
    },
    ...changes,
  };
  vm.runInNewContext(script, { beacon });
  const items = handlers.translate(query);
  return JSON.parse(JSON.stringify({ items, requests }));
}
