// Checks every extension and catalog.json. Needs only Node.js 22.13 or later.
//
//   node scripts/validate.mjs              Check the repository.
//   node scripts/validate.mjs --write      Rewrite catalog.json from the manifests, then check.
//   node scripts/validate.mjs --base <dir> Also check that changed extensions have a higher version than in <dir>.
//   node scripts/validate.mjs <dir>        Check another copy of the repository.
//
// Files are only read, never run, so a pull request from a stranger is safe to check.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ALLOWED_FILES = new Set(["manifest.json", "main.js", "main.test.js", "README.md"]);
const MAXIMUM_FILE_SIZE = 100_000;
const MAXIMUM_LINE_LENGTH = 200;
const MAXIMUM_LABEL_LENGTH = 200;
const IDENTIFIER = /^[a-z0-9][a-z0-9-]*$/;
const HEADER = /^[A-Za-z0-9-]{1,50}$/;
const RESERVED_HEADERS = new Set(["connection", "content-length", "content-type", "host", "transfer-encoding"]);
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

// The permission rules are the same as in Beacon's ExtensionPermissions.swift, which enforces them on every Mac.
const MAXIMUM_PERMISSION_COUNT = 10;
const READABLE_ROOT = "~/Library/Application Support/";
const PRIVATE_NAMES = new Set([
  "cookies", "cookies-journal", "cookies.sqlite", "indexeddb", "key4.db", "keychains", "local storage",
  "login data", "login data for account", "logins.json", "session storage", "web data",
]);
const PRIVATE_SUPPORT_FOLDERS = new Set([
  // Browsers
  "arc", "bravesoftware", "chromium", "com.operasoftware.opera", "dia", "firefox", "google", "librewolf",
  "microsoft edge", "orion", "torbrowser-data", "vivaldi", "waterfox", "zen",
  // Passwords and wallets
  "1password", "atomic", "bitcoin", "bitwarden", "dashlane", "electrum", "enpass", "ethereum", "exodus",
  "keepassxc", "lastpass", "ledger live", "ledger wallet", "nordpass", "proton pass",
  // Messages, calls, and contacts
  "addressbook", "callhistorydb", "discord", "signal", "slack", "telegram desktop", "whatsapp",
  // The system and Beacon itself
  "beacon", "com.apple.tcc", "mobilesync",
]);
const APPLICATIONS_THAT_RUN_FILES = new Set([
  "co.zeit.hyper", "com.apple.archiveutility", "com.apple.automator", "com.apple.diskimagemounter",
  "com.apple.finder", "com.apple.installer", "com.apple.scripteditor2", "com.apple.shortcuts",
  "com.apple.systempreferences", "com.apple.terminal", "com.github.wez.wezterm", "com.googlecode.iterm2",
  "com.mitchellh.ghostty", "dev.warp.warp-stable", "net.kovidgoyal.kitty", "org.alacritty",
]);

// Ways to hide what a script does from the person who reviews it. None of them gets past Beacon's own limits.
const HIDDEN_CODE = [
  [/\beval\b/, "eval"],
  [/\bFunction\b/, "Function"],
  [/\bconstructor\b/, "constructor"],
  [/\bimport\b/, "import"],
  [/\b(globalThis|Reflect|Proxy|WebAssembly|Atomics|SharedArrayBuffer)\b/, "globalThis, Reflect, Proxy, or low-level globals"],
  [/\b(atob|fromCharCode|fromCodePoint|unescape)\b/, "decoded strings"],
  [/\\(x[0-9a-f]{2}|u[0-9a-f{])/i, "character escapes"],
  [/\bbeacon\s*(\?\.)?\s*\[/, "beacon[…]; name the API directly"],
  [/[=(,:[]\s*beacon\s*[;,)}\]\n]/, "a copy of the beacon object"],
];

export function validate(root, { base } = {}) {
  const problems = [];
  const report = (place, message) => problems.push(`${place}: ${message}`);
  const extensionsFolder = path.join(root, "extensions");

  for (const entry of readFolder(extensionsFolder)) {
    const place = `extensions/${entry.name}`;
    if (!entry.isDirectory() || !IDENTIFIER.test(entry.name)) {
      report(place, "only folders named with lowercase letters, digits, and hyphens are allowed");
      continue;
    }
    const folder = path.join(extensionsFolder, entry.name);
    const texts = readTexts(folder, place, report);
    const manifest = parseJSON(texts["manifest.json"], `${place}/manifest.json`, report);
    if (texts["main.js"] === undefined) report(place, "main.js is missing");
    else checkScript(texts["main.js"], `${place}/main.js`, report);
    if (texts["README.md"] === undefined) report(place, "README.md is missing");
    if (!manifest) continue;

    const problemCount = problems.length;
    checkManifest(manifest, entry.name, `${place}/manifest.json`, report);
    const isManifestValid = problems.length === problemCount;
    if (base && isManifestValid) checkVersion(manifest, folder, path.join(base, "extensions", entry.name), place, report);
  }

  const catalogText = readRegularFile(path.join(root, "catalog.json"));
  if (problems.length === 0 && catalogText !== makeCatalog(root)) {
    report("catalog.json", "does not match the extensions; run `node scripts/validate.mjs --write`");
  }
  return problems;
}

/** The catalog that describes the extensions as they are now, with a digest of each file Beacon downloads. */
export function makeCatalog(root) {
  const folder = path.join(root, "extensions");
  const extensions = readFolder(folder)
    .map(({ name }) => name)
    .sort()
    .map((name) => {
      const read = (file) => fs.readFileSync(path.join(folder, name, file));
      const { id, name: title, description, version, icon, permissions } = JSON.parse(read("manifest.json"));
      const sha256 = { manifest: digest(read("manifest.json")), main: digest(read("main.js")) };
      return { id, name: title, description, version, icon, permissions, sha256 };
    });
  return JSON.stringify({ extensions }, null, 2) + "\n";
}

function readTexts(folder, place, report) {
  const texts = {};
  for (const entry of readFolder(folder)) {
    const file = `${place}/${entry.name}`;
    if (!entry.isFile() || !ALLOWED_FILES.has(entry.name)) {
      report(file, `only ${[...ALLOWED_FILES].join(", ")} are allowed`);
      continue;
    }
    const data = fs.readFileSync(path.join(folder, entry.name));
    const text = data.toString("utf8");
    texts[entry.name] = text;
    checkText(text, data, file, report);
  }
  return texts;
}

function checkText(text, data, place, report) {
  if (data.length > MAXIMUM_FILE_SIZE) report(place, `is larger than ${MAXIMUM_FILE_SIZE} bytes`);
  if (!Buffer.from(text, "utf8").equals(data)) report(place, "is not valid UTF-8");
  // Letters of any language are fine; invisible and direction-changing characters make code look like other code.
  const hidden = text.match(/[^\P{C}\n\t]|[\u2028\u2029\u115f\u1160\u3164\uffa0]/u);
  if (hidden) report(place, `contains the invisible character U+${hidden[0].codePointAt(0).toString(16).padStart(4, "0")}`);
}

function checkScript(text, place, report) {
  text.split("\n").forEach((line, index) => {
    if (line.length > MAXIMUM_LINE_LENGTH) {
      report(`${place}:${index + 1}`, `is longer than ${MAXIMUM_LINE_LENGTH} characters; minified code cannot be reviewed`);
    }
    for (const [pattern, name] of HIDDEN_CODE) {
      if (pattern.test(line + "\n")) report(`${place}:${index + 1}`, `must not use ${name}`);
    }
  });
}

function checkManifest(manifest, folderName, place, report) {
  const fields = {
    id: (value) => value === folderName,
    name: isLabel,
    description: isLabel,
    version: (value) => typeof value === "string" && VERSION.test(value),
    author: optional(isLabel),
    icon: optional(isIcon),
    main: (value) => value === "main.js",
    commands: (value) => Array.isArray(value) && value.length > 0 && value.every(isCommand)
      && new Set(value.map(({ id }) => id)).size === value.length,
    settings: optional((value) => Array.isArray(value) && value.length > 0 && value.length <= 10
      && value.every(isSetting) && new Set(value.map(({ id }) => id)).size === value.length),
    permissions: isObject,
  };
  checkFields(manifest, fields, place, report);
  if (!isObject(manifest.permissions)) return;

  const list = (isValid) => optional((value) =>
    Array.isArray(value) && value.length > 0 && value.length <= MAXIMUM_PERMISSION_COUNT && value.every(isValid)
      && new Set(value).size === value.length);
  checkFields(manifest.permissions, {
    read: list(isReadablePath),
    applications: list(isAllowedApplication),
    hosts: list(isHost),
    servers: list(isHost),
    send: optional((value) => value === true),
    request: optional((value) => value === true),
  }, `${place} permissions`, report);
  const settings = Array.isArray(manifest.settings) ? manifest.settings : [];
  const servers = Array.isArray(manifest.permissions.servers) ? manifest.permissions.servers : [];
  const defaultHosts = new Set(settings.map((setting) => defaultHost(setting?.default)).filter(Boolean));
  if (defaultHosts.size !== servers.length || !servers.every((host) => defaultHosts.has(host))) {
    report(place, "“servers” must name the hosts of the default addresses in the settings, and no others");
  }
  const hasAddress = settings.some((setting) => setting?.type === "url");
  const usesAddresses = manifest.permissions.send !== undefined || manifest.permissions.request !== undefined;
  if (hasAddress !== usesAddresses) {
    report(place, "a setting with an address and the “send” or “request” permission need each other");
  }
  if (!hasAddress && settings.some((setting) => setting?.type === "secret")) {
    report(place, "a secret needs a setting with an address to send it to");
  }
}

function checkFields(object, fields, place, report) {
  if (!isObject(object)) return report(place, "must be an object");
  for (const key of unknownKeys(object, fields)) report(place, `has the unknown field “${key}”`);
  for (const key of invalidKeys(object, fields)) report(place, `“${key}” is missing or not allowed`);
}

function checkVersion(manifest, folder, baseFolder, place, report) {
  const previous = readRegularFile(path.join(baseFolder, "manifest.json"));
  if (previous === undefined) return;
  const isUnchanged = ["manifest.json", "main.js"].every((file) =>
    readRegularFile(path.join(folder, file)) === readRegularFile(path.join(baseFolder, file)));
  if (!isUnchanged && !isNewer(manifest.version, JSON.parse(previous).version)) {
    report(place, "changed, so its version must be higher; otherwise nobody receives the update");
  }
}

function isNewer(version, previous) {
  const [left, right] = [version, previous].map((value) => value.split(".").map(Number));
  const index = left.findIndex((part, position) => part !== right[position]);
  return index >= 0 && left[index] > right[index];
}

function isReadablePath(value) {
  if (typeof value !== "string" || !value.startsWith(READABLE_ROOT) || /\p{Cc}/u.test(value)) return false;
  const components = value.slice(READABLE_ROOT.length).split("/");
  const names = components.map((component) => component.toLowerCase());
  return components.length >= 2
    && components.every((component) => component !== "" && component !== "." && component !== "..")
    && !PRIVATE_SUPPORT_FOLDERS.has(names[0])
    && !names.some((name) => PRIVATE_NAMES.has(name));
}

function isAllowedApplication(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]+$/.test(value) && value.includes(".")
    && !APPLICATIONS_THAT_RUN_FILES.has(value.toLowerCase());
}

function isHost(value) {
  if (typeof value !== "string") return false;
  const labels = value.split(".");
  return labels.length >= 2 && /[a-z]/.test(labels.at(-1))
    && labels.every((label) => IDENTIFIER.test(label) && !label.endsWith("-"));
}

function isCommand(value) {
  const fields = {
    id: (id) => typeof id === "string" && IDENTIFIER.test(id),
    title: isLabel,
    subtitle: optional(isLabel),
    placeholder: optional(isLabel),
    live: optional((live) => typeof live === "boolean"),
    liveDelay: optional((delay) => value.live === true && typeof delay === "number" && delay >= 0.3 && delay <= 5),
    resumable: optional((resumable) => typeof resumable === "boolean"),
    chat: optional((chat) => typeof chat === "boolean"
      && !(chat && (value.live || value.liveDelay !== undefined || value.resumable))),
  };
  return isObject(value) && hasOnly(value, fields);
}

function isSetting(value) {
  return isObject(value) && hasOnly(value, {
    id: (id) => typeof id === "string" && IDENTIFIER.test(id),
    title: isLabel,
    description: optional(isLabel),
    type: (type) => ["url", "secret", "text", "choice"].includes(type),
    optional: optional((isOptional) => typeof isOptional === "boolean"),
    secret: optional((secret) => value.type === "url" && typeof secret === "boolean"),
    default: optional((address) => value.type === "url" && value.secret !== true && defaultHost(address) !== undefined),
    scheme: optional((scheme) => value.type === "secret" && typeof scheme === "string" && HEADER.test(scheme)),
    header: value.type === "secret"
      ? (header) => typeof header === "string" && HEADER.test(header) && !RESERVED_HEADERS.has(header.toLowerCase())
      : (header) => header === undefined,
    options: value.type === "choice" ? areOptions : (options) => options === undefined,
  });
}

function areOptions(value) {
  const fields = { id: (id) => typeof id === "string" && IDENTIFIER.test(id), title: isLabel };
  return Array.isArray(value) && value.length > 0 && value.length <= 10
    && value.every((option) => isObject(option) && hasOnly(option, fields))
    && new Set(value.map(({ id }) => id)).size === value.length;
}

function defaultHost(address) {
  if (typeof address !== "string" || !URL.canParse(address)) return undefined;
  const { protocol, username, password, port, host, href } = new URL(address);
  // The address has to be written the way it is read, so the reviewer sees the host that gets the requests.
  const isPlain = href === address || href === `${address}/`;
  return isPlain && protocol === "https:" && !username && !password && !port && isHost(host) ? host : undefined;
}

function isIcon(value) {
  return isObject(value) && Object.keys(value).length === 1
    && hasOnly(value, { app: optional(isLabel), file: optional(isLabel), symbol: optional(isLabel) });
}

function hasOnly(object, fields) {
  return unknownKeys(object, fields).length === 0 && invalidKeys(object, fields).length === 0;
}

function unknownKeys(object, fields) {
  return Object.keys(object).filter((key) => !Object.hasOwn(fields, key));
}

function invalidKeys(object, fields) {
  return Object.keys(fields).filter((key) => !fields[key](object[key]));
}

function isLabel(value) {
  return typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= MAXIMUM_LABEL_LENGTH
    && !/\p{C}/u.test(value);
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optional(isValid) {
  return (value) => value === undefined || isValid(value);
}

function parseJSON(text, place, report) {
  if (text === undefined) return void report(place, "is missing");
  try {
    const value = JSON.parse(text);
    // A repeated key could show the reviewer one value and Beacon another.
    if (JSON.stringify(value, null, 2) + "\n" === text || !hasRepeatedKey(text)) return value;
    report(place, "repeats a key");
  } catch {
    report(place, "is not valid JSON");
  }
}

function hasRepeatedKey(text) {
  const scopes = [];
  for (const [token, colon] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (token === "{") scopes.push(new Set());
    else if (token === "}") scopes.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length));
      if (scopes.at(-1).has(key)) return true;
      scopes.at(-1).add(key);
    }
  }
  return false;
}

function readFolder(folder) {
  return fs.existsSync(folder) ? fs.readdirSync(folder, { withFileTypes: true }) : [];
}

function readRegularFile(file) {
  return fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() ? fs.readFileSync(file, "utf8") : undefined;
}

function digest(data) {
  return createHash("sha256").update(data).digest("hex");
}

function main(options) {
  const baseIndex = options.indexOf("--base");
  const base = baseIndex >= 0 ? options.splice(baseIndex, 2)[1] : undefined;
  const isWriting = options.includes("--write");
  const root = options.find((option) => !option.startsWith("--"))
    ?? path.dirname(path.dirname(fileURLToPath(import.meta.url)));

  if (isWriting) fs.writeFileSync(path.join(root, "catalog.json"), makeCatalog(root));
  const problems = validate(root, { base });
  // Names come from the pull request; without this they could forge workflow commands in the log.
  for (const problem of problems) console.error("✗ " + problem.replace(/[\p{C}]/gu, "�").replaceAll("::", ": :"));
  if (problems.length > 0) process.exit(1);
  console.log("All extensions are valid.");
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
