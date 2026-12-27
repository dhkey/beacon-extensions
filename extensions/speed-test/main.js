const REQUEST_SIZE = 1_000_000;
const SMALLEST_BATCH = 50_000;
const LARGEST_BATCH = beacon.requestAll ? 16 * REQUEST_SIZE : REQUEST_SIZE;
const BATCH_TIME = 500;
const TRANSFER_TIME = 5000;
const MAXIMUM_TRANSFER_TIME = 11_000;
const PING_TIMEOUT = 2;
const TRANSFER_TIMEOUT = 1;
const MAXIMUM_DATA = 200_000_000;
const PING_COUNT = 5;
const DEFAULT_SAVED_TESTS = 10;
const MAXIMUM_SAVED_TESTS = 100;

beacon.registerCommand("test-speed", () => [
  testItem("Start Test"),
  ...savedTests().slice(0, savedTestLimit()).map(savedTestItem),
]);

beacon.registerAction?.("run-test", () => {
  const result = {};
  const show = (field, value) => {
    result[field] = value;
    beacon.show?.(resultItems(result, field));
  };

  // The first request also opens the connection, so it says nothing about the ping.
  show("ping");
  download(0, PING_TIMEOUT);
  const pings = [];
  for (let count = 0; count < PING_COUNT; count += 1) {
    const batch = download(0, PING_TIMEOUT);
    if (!batch.isComplete) continue;
    pings.push(batch);
    show("ping", median(pings.map(({ time, serverTime }) => Math.max(time - serverTime, 1))));
  }
  if (pings.length === 0) throw unstable();
  // A longer one would exceed the time of some transfers when the ping varies, and make them look too fast.
  const delay = Math.min(...pings.map(({ time }) => time));
  measure(download, delay, (value) => show("download", value));
  measure(upload, delay, (value) => show("upload", value));

  beacon.save([{ ...result, date: Date.now() }, ...savedTests()].slice(0, savedTestLimit()));
  return [...resultItems(result), testItem("Test Again")];
});

/** The newest test comes first. */
function savedTests() {
  // The first version saved only the last test.
  return [beacon.load() ?? []].flat();
}

function savedTestLimit() {
  const text = beacon.settings?.["saved-tests"] ?? "";
  const limit = /^\d+$/.test(text) ? Number(text) : 0;
  return limit > 0 ? Math.min(limit, MAXIMUM_SAVED_TESTS) : DEFAULT_SAVED_TESTS;
}

function savedTestItem(test) {
  const summary = `${speed(test.download)} down, ${speed(test.upload)} up, ${ping(test.ping)} ping`;
  return {
    title: summary,
    subtitle: new Date(test.date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
    icon: { symbol: "clock.arrow.circlepath" },
    action: { type: "copy", text: summary },
  };
}

function resultItems(result, running) {
  return [
    resultItem("Download", "arrow.down.circle", result.download, speed, running === "download"),
    resultItem("Upload", "arrow.up.circle", result.upload, speed, running === "upload"),
    resultItem("Ping", "timer", result.ping, ping, running === "ping"),
  ];
}

function resultItem(name, symbol, value, format, isRunning) {
  const text = value === undefined ? "…" : format(value);
  return {
    title: text,
    subtitle: isRunning ? `${name}, measuring…` : name,
    icon: { symbol },
    action: value === undefined ? { type: "close" } : { type: "copy", text },
  };
}

function testItem(title) {
  return {
    title,
    subtitle: "Takes about 15 seconds and uses up to 400 MB",
    icon: { symbol: "play.circle" },
    action: { type: "run", action: "run-test" },
  };
}

/**
 * Reports the speed of every batch in megabits per second, and at the end the one that about nine of ten do not exceed.
 * Whatever disturbs a batch, such as a pause of the Wi-Fi, makes it slower, so an average would say less about the
 * connection than its best batches.
 */
function measure(transfer, delay, report) {
  // On a connection with a long delay, even a small batch takes longer.
  const timeout = TRANSFER_TIMEOUT + (2 * delay) / 1000;
  const speedOf = ({ size, time }) => (size * 8) / 1000 / Math.max(time - delay, 1);
  report();
  // The first batch is too small to be exact and only tells how large the next one should be.
  const first = transfer(SMALLEST_BATCH, timeout);
  let best = first.isComplete ? speedOf(first) : 0;
  const start = Date.now();
  const speeds = [];
  let share = 1;
  let lostTime = 0;
  let data = 0;
  let elapsed;
  do {
    const wanted = (best * 1000 * BATCH_TIME) / 8;
    const size = Math.round(Math.min(Math.max(wanted, SMALLEST_BATCH), LARGEST_BATCH) * share);
    const batch = transfer(size, timeout);
    if (batch.isComplete) {
      speeds.push(speedOf(batch));
      best = speeds.sort((left, right) => left - right)[Math.round((speeds.length - 1) * 0.9)];
      share = Math.min(share * 2, 1);
    } else {
      lostTime += batch.time;
      share = Math.max(share / 2, 1 / 8);
    }
    if (batch.size > 0) report(speedOf(batch));
    data += size;
    elapsed = Date.now() - start;
  } while (elapsed - lostTime < TRANSFER_TIME && elapsed < MAXIMUM_TRANSFER_TIME && data < MAXIMUM_DATA);
  if (speeds.length === 0) throw unstable();
  report(best);
}

function unstable() {
  return new Error("The connection is too slow or unstable to measure. Try again.");
}

function download(size, timeout) {
  const parts = split(size);
  const batch = send(parts.map((bytes) => ({ path: "__down", query: { bytes } })), timeout);
  if (batch.answers.some(({ text }, index) => text !== undefined && text.length !== parts[index])) throw wrongServer();
  return summary(batch, parts);
}

function upload(size, timeout) {
  const parts = split(size);
  return summary(send(parts.map((bytes) => ({ method: "POST", path: "__up", body: "0".repeat(bytes) })), timeout), parts);
}

function split(size) {
  const count = Math.max(Math.ceil(size / REQUEST_SIZE), 1);
  return Array.from({ length: count }, (_, index) => Math.floor((size + index) / count));
}

/** Requests that get no answer in time have an `error`. Any other problem ends the test. */
function send(requests, timeout) {
  const start = Date.now();
  const answers = beacon.requestAll?.(requests.map((options) => ({ setting: "server", timeout, ...options })))
    ?? requests.map((options) => request({ timeout, ...options }));
  const time = Date.now() - start;
  for (const { status, error } of answers) {
    if (error && time < timeout * 1000) throw new Error(error);
    if (error) continue;
    if (status === 429) throw new Error("The server allows no more tests for now. Try again later.");
    if (status >= 500) throw new Error(`The server answered with an error (HTTP ${status}).`);
    if (status !== 200) throw wrongServer();
  }
  return { answers, time };
}

function request(options) {
  try {
    return beacon.request("server", options);
  } catch (error) {
    return { error: error.message };
  }
}

/** The requests start together, so the longest one takes as long as all of them. */
function summary({ answers, time }, parts) {
  const isComplete = answers.every(({ error }) => !error);
  return {
    isComplete,
    size: parts.reduce((total, bytes, index) => (answers[index].error ? total : total + bytes), 0),
    time: isComplete ? Math.max(...answers.map((answer) => answer.time ?? time)) : time,
    serverTime: serverTime(answers[0].headers?.["server-timing"] ?? ""),
  };
}

function serverTime(header) {
  return [...header.matchAll(/cfSpeed\w+;dur=([\d.]+)/g)].reduce((total, [, time]) => total + Number(time), 0);
}

function wrongServer() {
  return new Error("The address is not that of a speed test. Check it in the settings of the extension.");
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function speed(value) {
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} Mbps`;
}

function ping(value) {
  return `${Math.round(value)} ms`;
}
