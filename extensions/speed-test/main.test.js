// Run with `node --test` (Node.js 22.13 or later).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "main.js"), "utf8");
const LAST_TEST = { download: 93.42, upload: 21.96, ping: 20.4, date: 0 };
const TITLES = ["100 Mbps", "20.0 Mbps", "20 ms", "Test Again"];

test("offers a test without starting it", () => {
  const { items, requests } = run({ name: "test-speed" });
  assert.deepEqual(items.map(({ title }) => title), ["Start Test"]);
  assert.deepEqual(items[0].action, { type: "run", action: "run-test" });
  assert.equal(requests.length, 0);
});

test("shows the saved tests", () => {
  const saved = [LAST_TEST, { ...LAST_TEST, download: 101 }];
  const { items } = run({ name: "test-speed", saved });
  assert.deepEqual(items.slice(1).map(({ title }) => title), [
    "93.4 Mbps down, 22.0 Mbps up, 20 ms ping", "101 Mbps down, 22.0 Mbps up, 20 ms ping",
  ]);
  assert.match(items[1].subtitle, /19(69|70)/);
  assert.deepEqual(items[1].action, { type: "copy", text: items[1].title });
});

test("keeps the newest 10 tests, or as many as the person chooses", () => {
  const saved = Array.from({ length: 150 }, (_, index) => ({ ...LAST_TEST, download: index + 1 }));
  const limits = { 3: 3, 1: 1, 100: 100, 5000: 100, 0: 10, "-2": 10, 2.5: 10, many: 10, "": 10 };
  for (const [value, count] of [[undefined, 10], ...Object.entries(limits)]) {
    const settings = { "saved-tests": value };
    const kept = run({ saved, settings }).saved;
    assert.deepEqual([kept.length, kept[0].download, kept[1]?.download], [count, 100, count > 1 ? 1 : undefined]);
    assert.equal(run({ name: "test-speed", saved, settings }).items.length, count + 1);
  }
});

test("keeps the test that the first version saved", () => {
  assert.equal(run({ name: "test-speed", saved: LAST_TEST }).items.length, 2);
  assert.deepEqual(run({ saved: LAST_TEST }).saved.map(({ download }) => download), [100, 93.42]);
});

test("keeps the saved tests when a test fails", () => {
  let saves = 0;
  const offline = () => { throw new Error("offline"); };
  assert.throws(() => run({ saved: [LAST_TEST], delay: offline, save: () => { saves += 1; } }));
  assert.equal(saves, 0);
});

test("measures the speed without the delay of the requests", () => {
  const { items, saved } = run();
  assert.deepEqual(items.map(({ title }) => title), TITLES);
  assert.deepEqual(items.map(({ subtitle }) => subtitle).slice(0, 3), ["Download", "Upload", "Ping"]);
  assert.deepEqual(items[0].action, { type: "copy", text: "100 Mbps" });
  assert.deepEqual(saved.map(({ download, upload, ping }) => [download, upload, ping]), [[100, 20, 20]]);
});

test("shows the speeds while it measures them", () => {
  const { shown } = run();
  const rows = shown.map((items) => items.map(({ title, subtitle }) => `${subtitle}: ${title}`));
  assert.deepEqual(rows[0], ["Download: …", "Upload: …", "Ping, measuring…: …"]);
  assert.ok(rows.some((row) => row.join() === "Download, measuring…: 100 Mbps,Upload: …,Ping: 20 ms"));
  assert.ok(rows.some((row) => row.join() === "Download: 100 Mbps,Upload, measuring…: 20.0 Mbps,Ping: 20 ms"));
  assert.deepEqual(shown[0][0].action, { type: "close" });
  assert.deepEqual(shown.at(-1)[1].action, { type: "copy", text: "20.0 Mbps" });
});

test("measures without progress in versions of Beacon that cannot show it", () => {
  assert.deepEqual(run({ show: undefined }).items.map(({ title }) => title), TITLES);
});

test("does not overstate the speed when the ping varies", () => {
  const delays = [300, 200, 30, 200, 200, 200];
  const { items } = run({ delay: () => delays.shift() ?? 30 });
  assert.equal(items[0].title, "100 Mbps");
});

test("ignores pauses of the connection", () => {
  let batches = 0;
  const { items } = run({ delay: () => (batches++ % 3 === 0 ? 1500 : 30) });
  assert.equal(items[0].title, "100 Mbps");
});

test("goes on after a request without an answer", () => {
  let batches = 0;
  const stalls = () => (batches++ % 4 === 0 ? 60_000 : 30);
  assert.deepEqual(run({ delay: stalls }).items.map(({ title }) => title), TITLES);
  assert.throws(() => run({ delay: () => 60_000 }), /too slow or unstable/);
  const offline = () => { throw new Error("The Internet connection appears to be offline."); };
  assert.throws(() => run({ delay: offline }), /appears to be offline/);
});

test("shows the current speed and goes on when one of several requests stalls", () => {
  let batches = 0;
  const { items, shown } = run({ download: 900, upload: 900, losesOne: () => batches++ % 4 === 3 });
  assert.equal(items[0].title, "900 Mbps");
  const speeds = shown.filter(([{ subtitle }]) => subtitle.endsWith("measuring…")).map(([{ title }]) => title);
  assert.ok(new Set(speeds.slice(1)).size > 1);
  assert.ok(!speeds.slice(1).includes("0.0 Mbps"));
});

test("shows the speed about twice a second", () => {
  const { shownAt } = run();
  assert.ok(shownAt.every((time, index) => index === 0 || time - shownAt[index - 1] <= 600));
});

test("measures a connection that is too slow for the smallest batch", () => {
  assert.equal(run({ download: 0.2, upload: 0.2 }).items[0].title, "0.2 Mbps");
});

test("sends up to 16 requests at once over a fast connection", () => {
  const { batches, items } = run({ download: 900, upload: 900 });
  assert.equal(items[0].title, "900 Mbps");
  assert.equal(Math.max(...batches.map((batch) => batch.length)), 16);
  assert.ok(batches.flat().every(({ query, body }) => (query?.bytes ?? body.length) <= 1_000_000));
});

test("sends one request at a time in versions of Beacon without parallel requests", () => {
  const { batches, items } = run({ requestAll: undefined });
  assert.deepEqual(items.map(({ title }) => title), TITLES);
  assert.ok(batches.every((batch) => batch.length === 1));
});

test("leaves out the ping of the request that opens the connection", () => {
  const delays = [900];
  assert.equal(run({ delay: () => delays.shift() ?? 30 }).items[2].title, "20 ms");
});

test("sends little data over a slow connection", () => {
  const { items, requests, elapsed } = run({ download: 0.5, upload: 0.5 });
  assert.equal(items[0].title, "0.5 Mbps");
  assert.ok(requests.every(({ query, body }) => (query?.bytes ?? body.length) <= 50_000));
  assert.ok(elapsed < 30_000);
  assert.throws(() => run({ download: 0.01 }), /too slow or unstable/);
});

test("limits the data over a fast connection", () => {
  const { requests } = run({ download: 10_000, upload: 10_000, delay: () => 5 });
  const total = requests.reduce((sum, { query, body }) => sum + (query?.bytes ?? body.length), 0);
  assert.ok(total <= 432_100_000);
});

test("explains a wrong address and a server that refuses", () => {
  assert.throws(() => run({ answer: { status: 404 } }), /address is not that of a speed test/);
  assert.throws(() => run({ answer: { status: 200, text: "<html>" } }), /address is not that of a speed test/);
  assert.throws(() => run({ answer: { status: 429 } }), /Try again later/);
  assert.throws(() => run({ answer: { status: 503 } }), /HTTP 503/);
});

test("measures the ping of a server that does not say how long it worked", () => {
  assert.equal(run({ headers: {} }).items[2].title, "30 ms");
});

function run({
  name = "run-test",
  saved = null,
  download = 100,
  upload = 20,
  delay = () => 30,
  losesOne = () => false,
  headers = { "server-timing": "cfSpeedEdge;dur=3, cfSpeedWorker;dur=7, cfL4;desc=\"?rtt=21480\"" },
  answer,
  ...changes
} = {}) {
  const handlers = {};
  const requests = [];
  const shown = [];
  const shownAt = [];
  let now = 0;
  const batches = [];
  let start = 0;
  const respond = (setting, list) => {
    assert.equal(setting, "server");
    requests.push(...list);
    batches.push(list);
    start = now;
    const isUpload = list[0].path === "__up";
    const sizes = list.map(({ query, body }) => (isUpload ? body.length : query.bytes));
    assert.ok(list.every(({ method }) => method === (isUpload ? "POST" : undefined)));
    const time = delay() + (sizes.reduce((sum, size) => sum + size, 0) * 8) / 1000 / (isUpload ? upload : download);
    now += Math.min(time, list[0].timeout * 1000);
    if (list.length > 1 && losesOne()) {
      now = start + list[0].timeout * 1000;
      const answers = sizes.map((size) => ({ status: 200, headers, text: isUpload ? "" : "0".repeat(size) }));
      return [...answers.slice(1), { error: "The answer took too long." }];
    }
    if (time > list[0].timeout * 1000) return list.map(() => ({ error: "The answer took too long." }));
    return sizes.map((size) => ({ status: 200, headers, text: isUpload ? "" : "0".repeat(size), ...answer }));
  };
  const beacon = {
    registerCommand: (id, handler) => { handlers[id] = handler; },
    registerAction: (id, handler) => { handlers[id] = handler; },
    show: (items) => {
      shown.push(JSON.parse(JSON.stringify(items)));
      shownAt.push(now);
    },
    load: () => saved,
    save: (value) => { saved = JSON.parse(JSON.stringify(value)); },
    request: (setting, options) => {
      const [answer] = respond(setting, [options]);
      if (answer.error) throw new Error(answer.error);
      return answer;
    },
    requestAll: (list) => {
      assert.ok(list.every(({ setting }) => setting === "server"));
      return respond("server", list).map((answer) => ({ ...answer, time: now - start }));
    },
    ...changes,
  };
  class FakeDate extends Date {
    static now() { return now; }
  }
  vm.runInNewContext(script, { beacon, Date: FakeDate });
  const items = JSON.parse(JSON.stringify(handlers[name]()));
  return { items, requests, batches, shown, shownAt, saved, elapsed: now };
}
