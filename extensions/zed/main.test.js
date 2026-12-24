// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");

test("lists recent folders, newest first, and opens them in Zed", (t) => {
  const home = temporaryHome(t);
  const [older, newer] = makeFolders(home, "older", "newer");
  createDatabase(home, [
    { paths: older, timestamp: "2026-01-01 10:00:00" },
    { paths: newer, timestamp: "2026-01-02 10:00:00" },
  ]);

  assert.deepEqual(runCommand(home), [
    {
      title: "newer",
      subtitle: "~/newer",
      icon: { file: newer },
      action: { type: "open", target: newer, application: "dev.zed.Zed" },
    },
    {
      title: "older",
      subtitle: "~/older",
      icon: { file: older },
      action: { type: "open", target: older, application: "dev.zed.Zed" },
    },
  ]);
});

test("lists each folder of a multi-folder workspace once", (t) => {
  const home = temporaryHome(t);
  const [api, app] = makeFolders(home, "api", "app");
  createDatabase(home, [
    { paths: app, timestamp: "2026-01-01 10:00:00" },
    { paths: `${api}\n${app}`, timestamp: "2026-01-02 10:00:00" },
  ]);

  assert.deepEqual(titles(home), ["api", "app"]);
});

test("skips empty, remote, missing, and single-file workspaces", (t) => {
  const home = temporaryHome(t);
  const [project, remote] = makeFolders(home, "project", "remote");
  const file = path.join(home, "notes.txt");
  fs.writeFileSync(file, "");
  createDatabase(home, [
    { paths: null },
    { paths: "" },
    { paths: remote, remote: 1 },
    { paths: path.join(home, "deleted") },
    { paths: file },
    { paths: project },
  ]);

  assert.deepEqual(titles(home), ["project"]);
});

test("returns nothing when Zed has no data", (t) => {
  assert.deepEqual(runCommand(temporaryHome(t)), []);
});

test("reports a database it cannot read", (t) => {
  const home = temporaryHome(t);
  new DatabaseSync(databasePath(home)).exec("CREATE TABLE other (id INTEGER)");

  assert.throws(() => runCommand(home), /Could not read the recent projects/);
});

test("reads the database as immutable only without a write-ahead log", (t) => {
  const home = temporaryHome(t);
  createDatabase(home, []);
  const locations = [];
  runCommand(home, locations);
  fs.writeFileSync(databasePath(home) + "-wal", "");
  runCommand(home, locations);

  assert.deepEqual(locations, [`file:${encodeURI(databasePath(home))}?immutable=1`, databasePath(home)]);
});

// Runs the command with a stand-in for Beacon's script API.
function runCommand(home, locations = []) {
  const handlers = {};
  const beacon = {
    homeDirectory: home,
    registerCommand: (id, handler) => (handlers[id] = handler),
    fileExists: (file) => fs.existsSync(file),
    querySQLite: (location, sql) => {
      locations.push(location);
      const database = new DatabaseSync(databasePath(home), { readOnly: true });
      try {
        return database.prepare(sql).all();
      } finally {
        database.close();
      }
    },
  };
  vm.runInNewContext(script, { beacon, console: { warn() {} } });
  return JSON.parse(JSON.stringify(handlers["open-recent-project"]()));
}

function titles(home) {
  return runCommand(home).map((item) => item.title);
}

function temporaryHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "beacon-zed-"));
  t.after(() => fs.rmSync(home, { recursive: true }));
  fs.mkdirSync(path.dirname(databasePath(home)), { recursive: true });
  return home;
}

function makeFolders(home, ...names) {
  return names.map((name) => {
    const folder = path.join(home, name);
    fs.mkdirSync(folder);
    return folder;
  });
}

function databasePath(home) {
  return path.join(home, "Library/Application Support/Zed/db/0-stable/db.sqlite");
}

function createDatabase(home, workspaces) {
  const database = new DatabaseSync(databasePath(home));
  database.exec("CREATE TABLE workspaces (paths TEXT, remote_connection_id INTEGER, timestamp TEXT)");
  const insert = database.prepare("INSERT INTO workspaces VALUES (?, ?, ?)");
  for (const { paths, remote = null, timestamp = "2026-01-01 10:00:00" } of workspaces) {
    insert.run(paths, remote, timestamp);
  }
  database.close();
}
