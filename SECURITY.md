# Security

## Report a problem

Report a malicious extension or a way around these limits privately, through [a security advisory](https://github.com/dhkey/beacon-extensions/security/advisories/new). Do not open a public issue.

## What an extension can do

An extension declares its `permissions` in `manifest.json`. Beacon shows them before the extension is installed or updated and enforces them while it runs:

| An extension can | Limits |
| --- | --- |
| Read files and SQLite databases | Only the declared paths, inside `~/Library/Application Support/<application>/`. Never the data of browsers, password managers, wallets, messengers, or Beacon. |
| Check whether a path exists | Any path. The answer can leave the Mac only in a link to a declared host, or, with `send` or `request`, to the addresses in the settings. |
| Offer items that open a path | Only in a declared application, which cannot be a terminal, the Finder, or another application that runs files. Without an application, only folders. |
| Offer items that open a link | Only `https` links to a declared host. |
| Offer items that copy or paste text | Pasted text must be the same as the title of the item. |
| Offer items that run an action of its own script | The action has the same limits as a command, and runs only when the person chooses the item. |
| Keep data between runs | One JSON value of up to 1 MB, which only this extension and the person's own account can read. Beacon deletes it with the extension. |
| Read what the person types | Only while one of its own live commands is open, or when the person sends a message in one of its own chats. It gets the whole chat with each message. |
| Exchange data | Only with the addresses in the extension's settings: those that the person entered, or defaults on the declared `servers`. With `send`, only `POST` requests to exactly these addresses; with `request`, every kind of request, also to the paths below them. Beacon follows no redirects to other servers. The script sees the answers, but not the addresses or the secrets that Beacon sends with each request. It can do whatever the secret allows, so ask for a token with as few rights as possible. |
| Read its text settings | Only settings of the types `text` and `choice`, which are not meant for secrets. |

It cannot otherwise use the network, write files, start programs, or keep running: Beacon stops a script or query after five seconds, and stops waiting for its requests after thirty, or after two minutes in a chat. Nothing opens or runs an action until the person chooses the item. A command itself runs as soon as it is opened, so it must only read.

These limits are part of Beacon versions that show an extension's permissions on the Extensions page. Older versions ignore `permissions` and let extensions read every file, so the review below is their only protection.

## What protects the catalog

- `scripts/validate.mjs` checks every pull request with the rules of the target branch. It refuses undeclared or excessive permissions, unexpected files, and code that hides what it does.
- `catalog.json` holds a SHA-256 digest of every file that Beacon downloads, and Beacon refuses files that differ.
- Every change needs the review of a code owner.

The digests are in the same repository as the extensions, so they do not protect against someone who can push to `master`.

## Review an extension

1. Read all of `main.js`. Do not merge what you do not understand.
2. Check that commands only read, and that every request that changes something is in an action.
3. Compare `permissions` with what the commands need. A declared host or server can receive everything the extension reads.
4. For an update, look for new permissions first.
5. Read `main.test.js` before you run it: tests run in Node.js with full access to your Mac, without any of the limits above.
6. Treat changes to `scripts/` and `.github/` in the same pull request as an extension as suspicious, and ask for a separate one.
