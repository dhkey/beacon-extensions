// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const ARGUMENT = JSON.stringify({ id: 7, name: "Daily report" });

test("lists the active scenarios of every team, the last used first", () => {
  const { items } = run({ saved: { recent: [3] } });
  assert.deepEqual(items.map(({ title, subtitle }) => [title, subtitle]), [
    ["Sync contacts", "Sales"],
    ["Backup", "Marketing"],
    ["Daily report", "Marketing"],
  ]);
  assert.deepEqual(items[2].action, { type: "run", action: "run-scenario", argument: ARGUMENT });
});

test("lists scenarios without running any", () => {
  const { requests } = run();
  assert.ok(requests.every(({ setting, options }) => setting === "zone" && !options.method && !options.body));
});

test("reads every page of scenarios", () => {
  const all = Array.from({ length: 120 }, (_, id) => ({ id, name: `Scenario ${id}`, isActive: true }));
  const { items } = run({
    "api/v2/scenarios": ({ teamId, "pg[offset]": offset }) =>
      json({ scenarios: teamId === 1 ? all.slice(offset, offset + 50) : [], pg: { limit: 50 } }),
  });
  assert.equal(items.length, 120);
});

test("runs the scenario once and does not wait for it", () => {
  const { items, requests, saved } = run({ saved: { recent: [3, 7] } }, "run-scenario", ARGUMENT);
  assert.deepEqual(requests, [
    { setting: "zone", options: { method: "POST", path: "api/v2/scenarios/7/run", body: { responsive: false } } },
  ]);
  assert.equal(items[0].title, "Started “Daily report”");
  assert.deepEqual(items[0].action, { type: "close" });
  assert.deepEqual(saved, { recent: [7, 3] });
});

test("does not report a started scenario as failed", () => {
  const { items } = run({ "api/v2/scenarios/7/run": () => ({ status: 202, text: "" }) }, "run-scenario", ARGUMENT);
  assert.equal(items[0].title, "Started “Daily report”");
});

test("says why Make did not run the scenario", () => {
  const refuse = () => json({ message: "Scenario is not active.", code: "IM005" }, 400);
  assert.throws(() => run({ "api/v2/scenarios/7/run": refuse }, "run-scenario", ARGUMENT), /HTTP 400.*not active/);
  const fail = () => { throw new Error("The answer took too long."); };
  assert.throws(() => run({ "api/v2/scenarios/7/run": fail }, "run-scenario", ARGUMENT), /whether “Daily report” started/);
});

test("leaves out the organizations of other zones, but not a token without permission", () => {
  const refuse = () => json({ message: "Permission denied" }, 403);
  const teams = ({ organizationId }) => (organizationId === 10 ? json({ teams: [{ id: 1, name: "Marketing" }] }) : refuse());
  assert.equal(run({ "api/v2/teams": teams }).items.length, 2);
  assert.throws(() => run({ "api/v2/teams": refuse }), /Check the token.*Permission denied/);
});

test("explains a wrong address and an old version of Beacon", () => {
  assert.throws(() => run({ "api/v2/organizations": () => ({ status: 404, text: "<html>" }) }), /address is not that of Make/);
  assert.throws(() => run({ request: undefined, registerAction: undefined }), /Update Beacon/);
});

function json(value, status = 200) {
  return { status, headers: {}, text: JSON.stringify(value) };
}

function run({ saved = null, ...changes } = {}, name = "run-scenario", argument) {
  const answers = {
    "api/v2/organizations": () => json({ organizations: [{ id: 10 }, { id: 20 }] }),
    "api/v2/teams": ({ organizationId }) =>
      json({ teams: [organizationId === 10 ? { id: 1, name: "Marketing" } : { id: 2, name: "Sales" }] }),
    "api/v2/scenarios": ({ teamId }) =>
      json({
        scenarios: teamId === 1
          ? [
            { id: 7, name: "Daily report", isActive: true, type: "scenario" },
            { id: 8, name: "Backup", isActive: true, type: "scenario" },
            { id: 9, name: "Lookup", isActive: true, type: "tool" },
            { id: 6, name: "Draft", isActive: false, type: "scenario" },
          ]
          : [{ id: 3, name: "Sync contacts", isActive: true, type: "scenario" }],
      }),
    "api/v2/scenarios/7/run": () => json({ executionId: "abc" }),
    ...changes,
  };
  const handlers = { command: {}, action: {} };
  const requests = [];
  const beacon = {
    registerCommand: (id, handler) => { handlers.command[id] = handler; },
    registerAction: (id, handler) => { handlers.action[id] = handler; },
    load: () => saved,
    save: (value) => { saved = JSON.parse(JSON.stringify(value)); },
    request: (setting, options) => {
      requests.push(JSON.parse(JSON.stringify({ setting, options })));
      return answers[options.path](options.query);
    },
    ...("request" in changes ? { request: changes.request, registerAction: changes.registerAction } : {}),
  };
  vm.runInNewContext(script, { beacon });
  const items = argument === undefined ? handlers.command[name]() : handlers.action[name](argument);
  return { items: JSON.parse(JSON.stringify(items)), requests, saved };
}
