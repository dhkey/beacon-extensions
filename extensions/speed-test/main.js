const REQUEST_SIZE = 1_000_000;
const SMALLEST_BATCH = 50_000;
const LARGEST_BATCH = beacon.requestAll ? 16 * REQUEST_SIZE : REQUEST_SIZE;
const BATCH_TIME = 500;
const TRANSFER_TIME = 5000;
const MAXIMUM_TRANSFER_TIME = 11_000;
const TIMEOUT = 2;
const MAXIMUM_DATA = 200_000_000;
const PING_COUNT = 5;

beacon.registerCommand("test-speed", () => {
  const last = beacon.load();
  const items = [testItem("Start Test")];
  if (last) {
    const summary = `${speed(last.download)} down, ${speed(last.upload)} up, ${ping(last.ping)} ping`;
    const date = new Date(last.date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    items.push({
      title: summary,
      subtitle: `Last test, ${date}`,
      icon: { symbol: "clock.arrow.circlepath" },
      action: { type: "copy", text: summary },
    });
  }
  return items;
});

beacon.registerAction?.("run-test", () => {
  const result = {};
  const show = (field, value) => {
    result[field] = value;
    beacon.show?.(resultItems(result, field));
  };

  // The first request also opens the connection, so it says nothing about the ping.
  show("ping");
  attempt(() => download(0));
  const pings = [];
  for (let count = 0; count < PING_COUNT; count += 1) {
    const answer = attempt(() => download(0));
    if (!answer) continue;
    pings.push(answer);
    show("ping", median(pings.map(({ time, serverTime }) => Math.max(time - serverTime, 1))));
  }
  if (pings.length === 0) throw unstable();
  // A longer one would exceed the time of some transfers when the ping varies, and make them look too fast.
  const delay = Math.min(...pings.map(({ time }) => time));
  measure(download, delay, (value) => show("download", value));
  measure(upload, delay, (value) => show("upload", value));

  beacon.save({ ...result, date: Date.now() });
  return [...resultItems(result), testItem("Test Again")];
});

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
 * Reports the speed in megabits per second that about nine of ten batches do not exceed. Whatever disturbs a batch, such as
 * a pause of the Wi-Fi, makes it slower, so an average would say less about the connection than its best batches.
 */
function measure(transfer, delay, report) {
  const batchSpeed = (size) => {
    const answer = attempt(() => transfer(size));
    return answer && (size * 8) / 1000 / Math.max(answer.time - delay, 1);
  };
  report();
  // The first batch is too small to be exact and only tells how large the next one should be.
  let current = batchSpeed(SMALLEST_BATCH) ?? 0;
  const start = Date.now();
  const speeds = [];
  let lostTime = 0;
  let data = 0;
  let elapsed;
  do {
    const size = Math.round(Math.min(Math.max((current * 1000 * BATCH_TIME) / 8, SMALLEST_BATCH), LARGEST_BATCH));
    const batchStart = Date.now();
    const result = batchSpeed(size);
    if (result === undefined) {
      lostTime += Date.now() - batchStart;
    } else {
      speeds.push(result);
      current = speeds.sort((left, right) => left - right)[Math.round((speeds.length - 1) * 0.9)];
      report(current);
    }
    data += size;
    elapsed = Date.now() - start;
  } while (elapsed - lostTime < TRANSFER_TIME && elapsed < MAXIMUM_TRANSFER_TIME && data < MAXIMUM_DATA);
  if (speeds.length === 0) throw unstable();
}

/** Returns nothing when the connection paused for so long that the test should go on without the answer. */
function attempt(transfer) {
  const start = Date.now();
  try {
    return transfer();
  } catch (error) {
    if (Date.now() - start < TIMEOUT * 1000) throw error;
    return undefined;
  }
}

function unstable() {
  return new Error("The connection is too slow or unstable to measure. Try again.");
}

function download(size) {
  const parts = split(size);
  const answers = send(parts.map((bytes) => ({ path: "__down", query: { bytes }, timeout: TIMEOUT })));
  if (answers.some(({ text }, index) => text.length !== parts[index])) throw wrongServer();
  return summary(answers);
}

function upload(size) {
  return summary(send(split(size).map((bytes) => ({ method: "POST", path: "__up", body: "0".repeat(bytes), timeout: TIMEOUT }))));
}

function split(size) {
  const count = Math.max(Math.ceil(size / REQUEST_SIZE), 1);
  return Array.from({ length: count }, (_, index) => Math.floor((size + index) / count));
}

function send(requests) {
  const start = Date.now();
  const answers = beacon.requestAll?.(requests.map((options) => ({ setting: "server", ...options })))
    ?? requests.map((options) => beacon.request("server", options));
  const time = Date.now() - start;
  for (const { status, error } of answers) {
    if (error) throw new Error(error);
    if (status === 429) throw new Error("The server allows no more tests for now. Try again later.");
    if (status >= 500) throw new Error(`The server answered with an error (HTTP ${status}).`);
    if (status !== 200) throw wrongServer();
  }
  return answers.map((answer) => ({ time, ...answer }));
}

/** The requests start together, so the longest one takes as long as all of them. */
function summary(answers) {
  return {
    time: Math.max(...answers.map(({ time }) => time)),
    serverTime: serverTime(answers[0].headers["server-timing"] ?? ""),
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
