// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const ARGUMENT = JSON.stringify({ id: 7, name: "Daily report" });
const RUN = "api/v2/scenarios/7/run";
const EXECUTION = "api/v2/scenarios/7/executions/abc";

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

test("runs the scenario once and shows its output", () => {
  const long = `${"a ".repeat(400)}end`;
  const outputs = {
    temperature: 4.2,
    summary: "Cold\nand windy",
    wind: { speed: 12, gusts: [18, 21], calm: false },
    report: long,
    note: null,
  };
  const { items, requests, saved } = runScenario([{ status: "RUNNING" }, { status: "SUCCESS", outputs }]);
  assert.deepEqual(requests, [
    { setting: "zone", options: { method: "POST", path: "api/v2/scenarios/7/run", body: { responsive: false } } },
    { setting: "zone", options: { path: EXECUTION, query: {} } },
    { setting: "zone", options: { path: EXECUTION, query: {} } },
  ]);
  assert.deepEqual(saved, { recent: [7, 3] });
  assert.deepEqual(items.map(({ title }) => title), ["temperature", "summary", "wind", "report", "note"]);
  const [temperature, summary, wind, report, note] = items;
  assert.equal(temperature.subtitle, "4.2");
  assert.deepEqual(temperature.action, { type: "copy", text: "4.2" });
  assert.equal(summary.subtitle, "Cold and windy");
  assert.equal(summary.action.text, "Cold\nand windy");
  assert.equal(wind.subtitle, "speed: 12, gusts: (18, 21), calm: false");
  assert.deepEqual(JSON.parse(wind.action.text), outputs.wind);
  assert.equal(report.subtitle.length, 300);
  assert.equal(report.action.text, long);
  assert.equal(note.subtitle, "Empty");
});

test("says when a scenario returned no output", () => {
  for (const execution of [{ status: "SUCCESS" }, { status: "SUCCESS", outputs: {} }]) {
    const { items } = runScenario([execution]);
    assert.deepEqual(items.map(({ title, subtitle }) => [title, subtitle]), [
      ["“Daily report” finished", "It returned no output."],
    ]);
  }
});

test("shows why a scenario failed or warned", () => {
  const error = { name: "DataError", message: "x".repeat(1000), causeModule: { name: "Get weather", appName: "HTTP" } };
  const [failure] = runScenario([{ status: "ERROR", error }]).items;
  assert.equal(failure.title.length, 300);
  assert.equal(failure.subtitle, "“Daily report” failed in HTTP");
  assert.equal(runScenario([{ status: "ERROR" }]).items[0].title, "Make gave no reason.");

  const { items } = runScenario([{ status: "WARNING", outputs: { count: 1 }, error: { message: "Skipped a row" } }]);
  assert.deepEqual(items.map(({ title, subtitle }) => [title, subtitle]), [
    ["count", "1"],
    ["“Daily report” finished with a warning", "Skipped a row"],
  ]);
});

test("checks a scenario that is still running again without a second run", () => {
  const first = runScenario([{ status: "RUNNING" }]);
  assert.equal(first.items[0].title, "“Daily report” is still running");
  assert.equal(first.requests.filter(({ options }) => options.method === "POST").length, 1);
  assert.equal(first.requests.length, 21);

  const { action, argument } = first.items[0].action;
  const second = run({ [EXECUTION]: () => json({ status: "SUCCESS", outputs: { count: 1 } }) }, action, argument);
  assert.equal(second.items[0].title, "count");
  assert.ok(second.requests.every(({ options }) => !options.method));

  assert.equal(runScenario([{ status: "PAUSED" }]).items[0].title, "“Daily report” is paused");
});

test("does not report a started scenario as failed when its output cannot be read", () => {
  const slow = () => { throw new Error("The answer took too long."); };
  const limited = () => json({ message: "Requests limit for organization exceeded." }, 429);
  const page = () => ({ status: 200, text: "<html>" });
  for (const answer of [slow, limited, page, () => json({})]) {
    const { items } = run({ [EXECUTION]: answer }, "run-scenario", ARGUMENT);
    assert.match(items[0].title, /^Started “Daily report”/);
    assert.equal(items[0].action.action, "show-output");
  }
  let checks = 0;
  const late = () => (checks++ === 0 ? json({ message: "Not found" }, 404) : json({ status: "SUCCESS" }));
  assert.equal(run({ [EXECUTION]: late }, "run-scenario", ARGUMENT).items[0].title, "“Daily report” finished");
});

test("does not claim that a scenario started without an answer from Make", () => {
  for (const text of ["", "<html>Sign in</html>", "{}", JSON.stringify({ executionId: "../../users/me" })]) {
    const { items, requests } = run({ [RUN]: () => ({ status: 200, text }) }, "run-scenario", ARGUMENT);
    assert.equal(items[0].title, "Make accepted the request");
    assert.match(items[0].subtitle, /whether “Daily report” started/);
    assert.equal(requests.length, 1);
  }
});

test("refuses a scenario without a proper ID", () => {
  for (const id of ["5/../../users/me", 1.5, null]) {
    const argument = JSON.stringify({ id, name: "Odd" });
    assert.throws(() => run({}, "run-scenario", argument), /cannot run/);
  }
});

test("says why Make did not run the scenario", () => {
  const refuse = () => json({ message: "Scenario is not active.", code: "IM005" }, 400);
  assert.throws(() => run({ [RUN]: refuse }, "run-scenario", ARGUMENT), /HTTP 400.*not active/);
  const fail = () => { throw new Error("The answer took too long."); };
  assert.throws(() => run({ [RUN]: fail }, "run-scenario", ARGUMENT), /whether “Daily report” started/);
  const gateway = () => ({ status: 502, text: "<html>" });
  assert.throws(() => run({ [RUN]: gateway }, "run-scenario", ARGUMENT), /HTTP 502.*whether “Daily report” started/);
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

function runScenario(executions) {
  const left = [...executions];
  const next = () => json(left.length > 1 ? left.shift() : left[0]);
  return run({ saved: { recent: [3, 7] }, [EXECUTION]: next }, "run-scenario", ARGUMENT);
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
    [RUN]: () => json({ executionId: "abc" }),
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
