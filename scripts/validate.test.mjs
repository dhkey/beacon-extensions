// Run with `node --test "scripts/*.test.mjs"`.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { makeCatalog, validate } from "./validate.mjs";

const SCRIPT = 'beacon.registerCommand("open", () => []);\n';
const MANIFEST = {
  id: "sample",
  name: "Sample",
  description: "A sample.",
  version: "1.0.0",
  icon: { app: "com.example.editor" },
  main: "main.js",
  commands: [{ id: "open", title: "Open" }],
  permissions: {
    read: ["~/Library/Application Support/Sample/recent.json"],
    applications: ["com.example.editor"],
    hosts: ["example.com"],
  },
};

test("accepts a valid extension", (t) => {
  assert.deepEqual(validate(repository(t)), []);
});

const SETTING = { id: "webhook", title: "Webhook", type: "url" };
const SECRET = { id: "token", title: "Token", type: "secret", header: "X-Token" };

test("accepts a live command that sends data", (t) => {
  const change = {
    commands: [{ id: "open", title: "Open", live: true, liveDelay: 1.5, resumable: true }],
    settings: [SETTING, SECRET],
    permissions: { send: true },
  };
  assert.deepEqual(validate(repository(t, { manifest: { ...MANIFEST, ...change } })), []);
});

test("accepts the permission for every kind of request", (t) => {
  for (const permissions of [{ request: true }, { send: true, request: true }]) {
    const manifest = { ...MANIFEST, settings: [SETTING, SECRET], permissions };
    assert.deepEqual(validate(repository(t, { manifest })), []);
  }
});

test("accepts text settings, optional settings, and authentication schemes", (t) => {
  const text = { id: "name", title: "Name", type: "text", optional: true };
  const secret = { ...SECRET, header: "Authorization", scheme: "Bearer" };
  for (const change of [
    { settings: [text], permissions: {} },
    { settings: [SETTING, secret, text], permissions: { send: true } },
  ]) {
    assert.deepEqual(validate(repository(t, { manifest: { ...MANIFEST, ...change } })), []);
  }
});

const CHOICE = { id: "provider", title: "Provider", type: "choice", options: [{ id: "one", title: "One" }] };

test("accepts a chat with a choice in its settings", (t) => {
  const change = { commands: [{ id: "open", title: "Open", chat: true }], settings: [CHOICE], permissions: {} };
  assert.deepEqual(validate(repository(t, { manifest: { ...MANIFEST, ...change } })), []);
});

test("accepts a default address on a declared server", (t) => {
  for (const address of ["https://api.example.com", "https://api.example.com/v1"]) {
    const settings = [{ ...SETTING, default: address }];
    const permissions = { servers: ["api.example.com"], request: true };
    assert.deepEqual(validate(repository(t, { manifest: { ...MANIFEST, settings, permissions } })), []);
  }
});

test("accepts the extensions in this repository", () => {
  assert.deepEqual(validate(path.dirname(import.meta.dirname)), []);
});

for (const [name, script] of Object.entries({
  "eval": 'eval("1");',
  "the Function constructor": "(() => {}).constructor('return 1')();",
  "a computed API name": 'beacon["read" + "File"]("x");',
  "a copy of the API": "const api = beacon;",
  "decoded strings": "String.fromCharCode(47);",
  "hexadecimal escapes": 'const a = "\\x2f";',
  "unicode escapes": 'const a = "\\u002f";',
  "a dynamic import": 'import("x");',
  "minified code": "x;".repeat(200),
  "a direction override": "// \u202e hidden",
  "a zero-width character": "const a\u200b = 1;",
  "an invisible letter": "const \u3164 = 1;",
})) {
  test(`refuses ${name}`, (t) => {
    assert.notDeepEqual(validate(repository(t, { script: SCRIPT + script + "\n" })), []);
  });
}

for (const [name, change] of Object.entries({
  "no permissions field": { permissions: undefined },
  "an unknown permission": { permissions: { network: true } },
  "a send permission that is not true": { settings: [SETTING], permissions: { send: "yes" } },
  "a default address on an undeclared server": {
    settings: [{ ...SETTING, default: "https://api.example.com" }], permissions: { request: true },
  },
  "a server without a default address": { settings: [SETTING], permissions: { servers: ["api.example.com"], request: true } },
  ...Object.fromEntries(
    [
      "http://api.example.com", "https://api.example.com:8443", "https://me@api.example.com", "https://API.example.com",
      "https://api.example.com/../a", "https://127.0.0.1", "api.example.com", 7,
    ].map((address) => [`the default address ${address}`, {
      settings: [
        { ...SETTING, default: "https://api.example.com" },
        { ...SETTING, id: "other", default: address },
      ],
      permissions: { servers: ["api.example.com"], request: true },
    }]),
  ),
  "a secret default address": {
    settings: [{ ...SETTING, secret: true, default: "https://api.example.com" }],
    permissions: { servers: ["api.example.com"], request: true },
  },
  "a send permission without settings": { permissions: { send: true } },
  "a request permission that is not true": { settings: [SETTING], permissions: { request: "yes" } },
  "a request permission without settings": { permissions: { request: true } },
  "settings without the send permission": { settings: [SETTING] },
  "two settings with one identifier": { settings: [SETTING, SETTING], permissions: { send: true } },
  "a setting of an unknown type": { settings: [{ ...SETTING, type: "text" }], permissions: { send: true } },
  "a secret without an address": { settings: [SECRET], permissions: { send: true } },
  "a secret without a header": { settings: [SETTING, { ...SECRET, header: undefined }], permissions: { send: true } },
  "a secret in a reserved header": { settings: [SETTING, { ...SECRET, header: "Host" }], permissions: { send: true } },
  "an address with a header": { settings: [{ ...SETTING, header: "X-Token" }], permissions: { send: true } },
  "a live command that is not a boolean": { commands: [{ id: "open", title: "Open", live: "yes" }] },
  "a resumable command that is not a boolean": { commands: [{ id: "open", title: "Open", resumable: "yes" }] },
  "a chat that is not a boolean": { commands: [{ id: "open", title: "Open", chat: "yes" }] },
  "a live chat": { commands: [{ id: "open", title: "Open", chat: true, live: true }] },
  "a resumable chat": { commands: [{ id: "open", title: "Open", chat: true, resumable: true }] },
  "a choice without options": { settings: [{ ...CHOICE, options: undefined }] },
  "a choice with an empty list of options": { settings: [{ ...CHOICE, options: [] }] },
  "a choice with two equal options": { settings: [{ ...CHOICE, options: [CHOICE.options[0], CHOICE.options[0]] }] },
  "a choice with an untitled option": { settings: [{ ...CHOICE, options: [{ id: "one" }] }] },
  "a text with options": { settings: [{ ...CHOICE, type: "text" }] },
  "a delay that is too short": { commands: [{ id: "open", title: "Open", live: true, liveDelay: 0 }] },
  "a delay of a command that is not live": { commands: [{ id: "open", title: "Open", liveDelay: 1 }] },
  "an unknown field": { postinstall: "x" },
  "another folder's identifier": { id: "other" },
  "another script": { main: "../main.js" },
  "a loose version": { version: "1.0" },
  "a title with a line break": { commands: [{ id: "open", title: "Open\nSafari" }] },
  "reading the home folder": { permissions: { read: ["~"] } },
  "reading SSH keys": { permissions: { read: ["~/.ssh/id_ed25519"] } },
  "reading all application data": { permissions: { read: ["~/Library/Application Support/"] } },
  "reading through ..": { permissions: { read: ["~/Library/Application Support/Sample/../Google"] } },
  "reading a browser's data": { permissions: { read: ["~/Library/Application Support/google/Chrome"] } },
  "reading cookies": { permissions: { read: ["~/Library/Application Support/Sample/Cookies"] } },
  "opening files in Terminal": { permissions: { applications: ["com.apple.terminal"] } },
  "a wildcard host": { permissions: { hosts: ["*.example.com"] } },
  "an IP address": { permissions: { hosts: ["127.0.0.1"] } },
})) {
  test(`refuses ${name}`, (t) => {
    assert.notDeepEqual(validate(repository(t, { manifest: { ...MANIFEST, ...change } })), []);
  });
}

test("refuses other files, folders, and symbolic links", (t) => {
  for (const add of [
    (folder) => fs.writeFileSync(path.join(folder, "payload.sh"), ""),
    (folder) => fs.mkdirSync(path.join(folder, "lib")),
    (folder) => fs.symlinkSync("/etc/passwd", path.join(folder, "main.test.js")),
  ]) {
    const root = repository(t);
    add(path.join(root, "extensions/sample"));
    assert.equal(validate(root).length, 1);
  }
});

test("refuses an extension without a README", (t) => {
  const root = repository(t);
  fs.rmSync(path.join(root, "extensions/sample/README.md"));
  assert.deepEqual(validate(root), ["extensions/sample: README.md is missing"]);
});

test("refuses invisible characters in a README", (t) => {
  const root = repository(t);
  fs.appendFileSync(path.join(root, "extensions/sample/README.md"), "a\u200bb\n");
  assert.match(validate(root)[0], /README\.md: contains the invisible character U\+200b/);
});

test("refuses repeated manifest keys", (t) => {
  const root = repository(t);
  const file = path.join(root, "extensions/sample/manifest.json");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"name"', '"n\\u0061me": "Other", "name"'));
  assert.match(validate(root)[0], /repeats a key/);
});

test("refuses a script that changed without its catalog digest", (t) => {
  const root = repository(t);
  fs.appendFileSync(path.join(root, "extensions/sample/main.js"), "// changed\n");
  assert.match(validate(root)[0], /catalog.json/);
});

test("requires a higher version when an extension changes", (t) => {
  const base = repository(t);
  const change = (version) => repository(t, { script: SCRIPT + "// changed\n", manifest: { ...MANIFEST, version } });
  assert.deepEqual(validate(repository(t), { base }), []);
  assert.match(validate(change("1.0.0"), { base })[0], /version/);
  assert.match(validate(change("0.9.0"), { base })[0], /version/);
  assert.deepEqual(validate(change("1.0.1"), { base }), []);
});

test("requires neither a higher version nor a new catalog when only the README changes", (t) => {
  const base = repository(t);
  const root = repository(t);
  fs.appendFileSync(path.join(root, "extensions/sample/README.md"), "Changed.\n");
  assert.deepEqual(validate(root, { base }), []);
});

function repository(t, { script = SCRIPT, manifest = MANIFEST } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "beacon-validate-"));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const folder = path.join(root, "extensions/sample");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "main.js"), script);
  fs.writeFileSync(path.join(folder, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  fs.writeFileSync(path.join(folder, "README.md"), "# Sample\n");
  fs.writeFileSync(path.join(root, "catalog.json"), makeCatalog(root));
  return root;
}
