# Contributing to Beacon Extensions

This guide explains how to write a Beacon extension, test it locally, and submit it to the catalog.

## Extension structure

Each extension lives in `extensions/<id>/`, where `<id>` is the extension identifier:

```text
extensions/vscode/
├── manifest.json    Describes the extension and its commands
├── main.js          Implements the commands
├── main.test.js     Unit tests, optional
└── README.md        Explains the extension to the people who use it
```

### `manifest.json`

```json
{
  "id": "vscode",
  "name": "Visual Studio Code",
  "description": "Open recent Visual Studio Code projects.",
  "version": "1.0.0",
  "author": "beacon-macos",
  "icon": { "app": "com.microsoft.VSCode" },
  "main": "main.js",
  "commands": [
    {
      "id": "open-recent-project",
      "title": "Open Recent Project",
      "subtitle": "Visual Studio Code",
      "placeholder": "Search recent projects"
    }
  ],
  "permissions": {
    "read": ["~/Library/Application Support/Code/User/globalStorage/state.vscdb"],
    "applications": ["com.microsoft.VSCode"]
  }
}
```

| Field | Description |
| --- | --- |
| `id` | Lowercase letters, digits, and hyphens. Must match the folder name. |
| `name`, `description` | Shown in Beacon Settings. |
| `version` | Three numbers, such as `1.2.0`. Beacon offers an update when `catalog.json` lists a newer one. |
| `author` | Optional. |
| `icon` | Optional. One of `{ "app": "<bundle identifier>" }`, `{ "file": "<path>" }`, or `{ "symbol": "<SF Symbol name>" }`. |
| `main` | Always `main.js`. |
| `commands` | The commands that appear in the launcher. Each needs an `id` (same rules as the extension `id`) and a `title`. `subtitle` defaults to the extension name, and `placeholder` is the search field placeholder while the command is open. With `"live": true`, the command runs for the text the person types; see [Live commands](#live-commands). With `"resumable": true`, closing the launcher does not leave the command; see [Actions](#actions). With `"chat": true`, the command is a chat; see [Chats](#chats). |
| `settings` | Optional. Addresses, secrets, texts, and choices that the person enters for the extension; see [Settings and requests](#settings-and-requests). |
| `permissions` | What the extension may read, open, and send. See below. |

### Permissions

Beacon shows the permissions before the extension is installed and refuses everything else. Leave out the kinds the extension does not use.

| Permission | Description |
| --- | --- |
| `read` | Files, or folders with everything in them, inside `~/Library/Application Support/<application>/`. Name the exact file when you can. The data of browsers, password managers, wallets, and messengers cannot be read. |
| `applications` | Bundle identifiers of the applications that results open paths in. Terminals and other applications that run files are not allowed. |
| `hosts` | Hosts that results link to, such as `github.com`. Subdomains are listed separately. |
| `servers` | Hosts of the default addresses in the settings, such as `api.example.com`, and no others. Beacon shows them before the person installs the extension. |
| `send` | `true` if the script only calls `beacon.post`, which sends data to the exact addresses in the settings. |
| `request` | `true` if the script calls `beacon.request`, which can read, change, and delete data at these addresses and below them. Also allows `beacon.post`. |

A setting with an address needs `send` or `request`, and the other way around.

[SECURITY.md](SECURITY.md) explains the reasons for these limits.

### The script

The script registers a handler for each command in the manifest. A handler is synchronous and returns an array of results:

```js
beacon.registerCommand("open-recent-project", () => [
  {
    title: "project",
    subtitle: "~/project",
    icon: { file: "/Users/me/project" },
    action: { type: "open", target: "/Users/me/project", application: "com.microsoft.VSCode" },
    options: [
      { title: "Open on GitHub", icon: { symbol: "globe" }, action: { type: "open", target: "https://github.com/me/project" } },
    ],
  },
]);
```

| Result field | Description |
| --- | --- |
| `title`, `subtitle` | The row text. Beacon searches both. `subtitle` is optional. |
| `icon` | Optional, in the same format as the manifest icon. |
| `action` | `{ "type": "open", "target": "<path or URL>", "application": "<bundle identifier>" }`. A target that starts with `/` or `~` is a path, which opens in an application from `permissions.applications`; only a folder can leave `application` out. Anything else must be an `https` URL on a host from `permissions.hosts`, without an `application`. If one result is not allowed, the whole command fails. |
| `options` | Optional. Up to eight other things to do with the result, which `⌘K` lists. Each has a `title`, an optional `icon`, and an `action` with the same rules as the result's own. Beacon adds **Show in Finder** and **Copy Path**, or **Copy Link**, for the target of `action`. |

An `action` can also be one of these, which need no permission:

| Action | Description |
| --- | --- |
| `{ "type": "copy", "text": "<text>" }` | Copies the text. |
| `{ "type": "run", "action": "<id>", "argument": "<text>" }` | Runs an action of the script; see [Actions](#actions). `argument` is optional. |
| `{ "type": "close" }` | Closes Beacon. Suits an item that only tells something. |
| `{ "type": "paste", "text": "<text>" }` | Copies the text, and pastes it into the field that the person opened Beacon from, if there is one. The text must be the same as the `title`, so that nobody pastes what they have not seen. |

Beacon keeps the order of the results until the user types, then ranks them by how well they match.

### Live commands

A command with `"live": true` in the manifest gets the typed text, without spaces around it, as the argument of its handler. Beacon runs it once the person stops typing for 0.6 seconds, or for the `liveDelay` of the command, from 0.3 to 5 seconds: `"liveDelay": 1.5` suits slow or paid services. In Beacon Settings, people can choose to run the live commands of an extension only when they press Return. Beacon shows its results as they are, without filtering or ranking them, and does not run it while the search field is empty.

```js
beacon.registerCommand("shout", (query) => [
  { title: query.toUpperCase(), action: { type: "paste", text: query.toUpperCase() } },
]);
```

### Chats

A command with `"chat": true` in the manifest opens a chat. When the person sends a message, Beacon runs the handler with the messages so far, the newest last, and shows the text that it returns as the answer:

```js
beacon.registerCommand("chat", (messages) => {
  // [{ role: "user", text: "Hi" }, { role: "assistant", text: "Hello!" }, { role: "user", text: "How are you?" }]
  const response = beacon.post("server", { messages });
  if (response.status !== 200) throw new Error("The server did not answer.");
  return response.text;
});
```

The answer must not be empty. Beacon renders bold, italic, and code in Markdown, and shows the address of a link without making it clickable. If the handler throws, the person can try again. The requests of one answer may take 120 seconds together instead of 30.

Beacon keeps at most the last 200 messages and 1 MB of text, starting with one from the person, in memory until the person starts a new chat or quits Beacon, and never saves them. A chat cannot be `live` or `resumable`, and does not use `beacon.show` or actions. Versions of Beacon before 1.20 do not support chats.

### Actions

An action is a part of the script that runs when the person chooses a result, such as to start something or to open a list inside a list. It gets the `argument` of the result, which is text, and returns results like a command. Beacon shows them in place of the list, and `Esc` goes back to it.

```js
beacon.registerCommand("list-jobs", () => [
  { title: "Backup", action: { type: "run", action: "start-job", argument: "backup" } },
]);

beacon.registerAction("start-job", (id) => {
  const response = beacon.request("server", { method: "POST", path: `jobs/${id}/start` });
  if (response.status !== 200) throw new Error("The job did not start.");
  return [{ title: "Started", action: { type: "close" } }];
});
```

A script that takes long can show results before it returns the last ones:

```js
beacon.registerAction("count", () => {
  beacon.show?.([{ title: "Counting…", action: { type: "close" } }]);
  return [{ title: String(countEverything()), action: { type: "close" } }];
});
```

Beacon starts on its home page each time it opens, so a person who closes it loses sight of a long action. Add `"resumable": true` to the command in the manifest to bring them back to it as it was, with everything that its actions have shown meanwhile, until they use a result after the action has ended or go back with Escape. Quitting Beacon ends the command. Older versions of Beacon ignore the field.

A command runs as soon as the person opens it or types, so it must only read. Put everything that changes something into an action.

### Script API

Beacon evaluates the script in a fresh JavaScriptCore context each time a command or an action runs. The global `beacon` object provides:

| API | Description |
| --- | --- |
| `beacon.registerCommand(id, handler)` | Registers the handler for a command in the manifest. |
| `beacon.registerAction(id, handler)` | Registers the handler for an [action](#actions). |
| `beacon.show(results)` | Shows results while the handler still runs, in place of those it showed before. They follow the same rules as those that it returns. Keep their number and order, so that the selection stays in place. Older versions of Beacon do not have it, so call `beacon.show?.(…)`. |
| `beacon.homeDirectory` | The user's home directory. |
| `beacon.fileExists(path)` | Whether a file or folder exists. |
| `beacon.readFile(path)` | A UTF-8 file's contents, or `null` if it cannot be read. Throws if `permissions.read` does not include it. |
| `beacon.querySQLite(path, sql)` | Rows from a SQLite database opened read-only, as objects keyed by column name. Throws on failure or if `permissions.read` does not include the database. Only `SELECT` is allowed. The path can also be `file:<encoded path>?immutable=1`. |
| `beacon.request(setting, options)` | Sends a request to the address in the setting with this identifier, and returns `{ status, headers, text, time }`; see [Settings and requests](#settings-and-requests). The names of the headers are lowercase, and `time` is how many milliseconds the whole answer took. Throws without `permissions.request`, without an answer, or when the requests of one run take more than 30 seconds, or 120 in a [chat](#chats). |
| `beacon.requestAll(requests)` | Sends up to 16 requests at the same time and returns their answers in the same order. Each request has the options of `beacon.request` and the identifier of its `setting`. A request without an answer has `{ error }` in place of its answer and does not affect the others. Older versions of Beacon do not have it. |
| `beacon.post(setting, data)` | Short for a `POST` request with a body to the address itself. Sends the data as JSON. Needs only `permissions.send`. |
| `beacon.settings` | The values of the settings of the types `text` and `choice` by identifier. A setting without a value is `undefined`. |
| `beacon.save(value)` | Keeps a JSON value of up to 1 MB for the next runs, in place of the last one. Do not save secrets. |
| `beacon.load()` | The saved value, or `null`. |
| `console.log(...)` | Writes to Beacon's standard output. |

Paths may start with `~`. The usual JavaScript built-ins, such as `JSON` and `decodeURIComponent`, are available, but browser and Node.js APIs such as `fetch` and `require` are not. Beacon stops a script that runs for more than five seconds and shows at most 1,000 results.

Reviewers must be able to see what a script does, so `node scripts/validate.mjs` refuses minified code, `eval`, character escapes, and other ways to hide it.

### Settings and requests

An extension that needs something from the person declares settings. One that uses a service, such as a webhook or an API, has a setting for its address and asks for `permissions.request`, or for `permissions.send` if `beacon.post` is enough:

```json
"settings": [
  { "id": "webhook", "title": "Webhook", "description": "Answers with the translation.", "type": "url" },
  { "id": "token", "title": "Token", "type": "secret", "header": "Authorization", "scheme": "Bearer" },
  { "id": "language", "title": "Language", "type": "text", "optional": true }
],
"permissions": { "request": true }
```

Beacon shows the settings under **Extensions** in Beacon Settings, and opens them when the person runs a command before every setting has a value, except those with `"optional": true`. Scripts see only the values of texts and choices. There are four types:

| Type | Description |
| --- | --- |
| `url` | An `https` address. Scripts can send requests only to it and the paths below it. Add `"secret": true` if the address works like a password, as those of many webhooks do. With `"default": "https://api.example.com"`, the extension uses that address until the person enters another one, so it works right after it is installed. Its host has to be in `permissions.servers`. It cannot have a port or be secret. |
| `secret` | A password or token, which Beacon sends in the header named in `header` with every request of the extension, after `scheme` and a space if there is one. Needs a `url` setting. |
| `text` | Up to 512 characters, which the script reads from `beacon.settings`. Not for secrets. |
| `choice` | One of up to ten `options`, such as `"options": [{ "id": "fast", "title": "Fast" }]`. The script reads the `id` of the chosen one from `beacon.settings`. The first is the default. Versions of Beacon before 1.20 refuse to install an extension that has a choice. |

Beacon encrypts settings of the type `secret` and addresses with `"secret": true`, and does not show them again. It saves and shows everything else as plain text, so mark every address that others must not see.

```js
const response = beacon.request("webhook", {
  method: "POST",
  path: "messages/7",
  query: { language: beacon.settings.language ?? "en" },
  body: { text: "Hello" },
});
if (response.status !== 200) throw new Error("The webhook failed.");
```

| Option | Description |
| --- | --- |
| `method` | `GET`, which is the default, `POST`, `PUT`, `PATCH`, or `DELETE`. |
| `path` | Names separated by `/` that are added to the address, without `/` at the start or the end. Beacon encodes them and refuses `..`. |
| `query` | An object with texts, numbers, and booleans. Beacon encodes it. |
| `body` | Any JSON value. Not for `GET`. |
| `timeout` | How many seconds to wait for the answer before the call throws, so that the script can go on. The limit of 30 seconds for a run, or 120 in a chat, still applies. |

To send several requests at the same time, also to different addresses, name the setting in each:

```js
const answers = beacon.requestAll([
  { setting: "api", path: "projects" },
  { setting: "status", path: "summary", timeout: 5 },
]);
const failed = answers.filter(({ error }) => error);
```

Beacon follows redirects only within the same server. For any other, the script gets the answer with the status of the redirect, without its `location`. An answer can have up to 1 MB. A request that gets no answer in time may still have arrived, so do not report that it failed.

Versions of Beacon without support for `default` ask the person for the address.

Versions of Beacon without `beacon.request` refuse to install an extension that asks for `request` without `send`. They install others, but have no actions, so register actions with `beacon.registerAction?.(…)`.

### `README.md`

Every extension needs a README. Keep it short, state only what the extension really does, and use the same sections in the same order as the other extensions:

1. The name of the extension as the title, and one sentence on what it does.
2. **Commands**: what each command does, and what `Return` and the options in `⌘K` do with a result.
3. **Setup**: the settings and how to get their values, including what a webhook receives and must answer. Leave it out if there are no settings.
4. **Permissions**: each permission and why the extension needs it.
5. **Limits**: what does not work or is left out.

Beacon does not download the README. Update it together with the commands, settings, and permissions that it describes.

## Guidelines

- Keep handlers fast. They run every time the command opens.
- Read only the files the command needs.
- Return an empty list when the application the extension supports is not installed or has no data, rather than throwing.
- Throw an `Error` with a short, readable message for real failures; Beacon shows it in the launcher.
- Prefer the application's documented data files, and fall back gracefully when their format changes.

## Test an extension locally

1. Copy the extension folder to `~/Library/Application Support/Beacon/Extensions/<id>`.
2. Quit and reopen Beacon. Beacon loads installed extensions when it starts.
3. Search for the command and run it.

If the script throws, Beacon shows the error in place of the results. Run Beacon from Xcode to see `console.log` output in the Xcode console.

Unit tests live next to the script they cover, in `extensions/<id>/main.test.js`, and run it against a stand-in for the script API. Beacon does not install them. Run them with Node.js 22.13 or later:

```sh
node --test
```

## Submit an extension

1. Add the extension folder, with its [README](#readmemd), under `extensions/`.
2. Run `node scripts/validate.mjs --write` to check the extension and add it to `catalog.json`. Do not edit `catalog.json` by hand.
3. Add the extension to the table in the root [README.md](README.md), with a link to its own README.
4. Open a pull request that follows the conventions below.

The folder must contain `manifest.json`, `main.js`, and `README.md`. It can also contain `main.test.js`, and nothing else.

To publish an update, raise `version` in `manifest.json` and run the same command. Installed copies update only when the catalog version is newer. A change to only `README.md` or `main.test.js` needs no new version.

## Branch and commit naming

This repository follows the same conventions as [Beacon](https://github.com/dhkey/Beacon/blob/master/CONTRIBUTING.md).

Create a focused branch from `master`. Use a short, lowercase, kebab-case name prefixed with the commit type the work belongs to:

- `feat/zed-extension`
- `fix/vscode-missing-workspaces`
- `docs/script-api`

Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org/) format:

```text
type(optional-scope): short imperative summary
```

Use one of these commit types:

- `feat`: a user-facing feature
- `fix`: a bug fix
- `docs`: documentation only
- `refactor`: an internal change without new behavior or a bug fix
- `test`: adding or correcting tests
- `perf`: a performance improvement
- `style`: formatting that does not change behavior
- `build`: build system or dependency changes
- `ci`: continuous-integration changes
- `chore`: repository maintenance not covered above

Use the extension identifier as the scope, such as `vscode`. Omit the scope when a change is not about a single extension.

Examples:

```text
feat(vscode): add a command to open recent files
fix(vscode): list workspaces saved outside the home folder
docs: explain how to test an extension locally
```

Keep the summary concise, start it with a lowercase imperative verb, and do not end it with a period. Keep commits focused on one logical change; avoid messages such as `update`, `changes`, `fix stuff`, or `WIP` in the final pull request history.

Use the commit body to explain why a non-obvious change is needed. Reference related issues with `Refs #123` or close them with `Closes #123`. Mark an incompatible change with a `BREAKING CHANGE:` footer.

## Pull requests

### Title

Title every pull request in the same Conventional Commits format used for commits, including the scope whenever the change belongs to one extension. The title must stand on its own in the `master` history.

Keep it under roughly 72 characters, start the summary with a lowercase imperative verb, and do not end it with a period. Do not prefix the title with an issue number, a branch name, or `WIP`; mark work in progress by opening the pull request as a draft instead.

### Description

- Explain what changed and why.
- Link any related issue.
- Include screenshots or a short recording for visible interface changes.
- Keep each pull request focused on one concern.
- Confirm that you ran the affected commands in Beacon.
