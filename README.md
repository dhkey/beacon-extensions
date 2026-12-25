# Beacon Extensions

Extensions add new commands to [Beacon](https://github.com/beacon-macos/Beacon), the keyboard-first application launcher for macOS. This repository is the official extension catalog: every extension listed in Beacon Settings comes from here.

## Available extensions

| Extension | Command | What it does |
| --- | --- | --- |
| [Visual Studio Code](extensions/vscode) | Open Recent Project | Search your recent Visual Studio Code folders and workspaces, then open one in Visual Studio Code. |
| [Zed](extensions/zed) | Open Recent Project | Search your recent Zed folders, then open one in Zed. |
| [Translate](extensions/translate) | Translate | Translate text into English, or English into Czech, as you type, then paste the translation with `Return`. Start with `cs:` or `en:` to choose the language, and add how it should sound, such as `cs, formal: text`. Needs [your own webhook](#translate). |

## Install an extension

1. Open **Beacon Settings** from the launcher or the menu-bar icon.
2. In the **Extensions** section, click **Install** next to the extension.
3. Open Beacon and search for one of the extension's commands, such as **Open Recent Project**.

When a newer version is published, Beacon shows an **Update** button next to the extension. **Uninstall** removes it.

## Use an extension command

Select a command and press `Return`. Its results replace the launcher list:

- Type to filter the results.
- Use `↑` and `↓` to move through them.
- Press `Return` to open the selected result.
- Press `Esc` to go back to all results.

Commands are regular launcher results, so you can also add them to your favorites with `⌘K`.

## How extensions work

An extension is a small folder with a manifest that describes its commands and a JavaScript file that implements them. When you install one, Beacon downloads the folder from this repository and stores it in `~/Library/Application Support/Beacon/Extensions`.

When you run a command, Beacon runs the extension's script with the JavaScriptCore engine built into macOS. The script can read files and SQLite databases and returns a list of results. Each result opens a path in an application or a link. Extensions cannot access the network, except to send data to the addresses that you enter in their settings, or run other programs.

## Translate

The Translate extension sends each text to a webhook that you enter in its settings, such as a scenario in [Make](https://www.make.com) or a server of your own:

```json
{ "text": "Привет", "target": "en", "fallback": "cs", "style": "" }
```

The webhook translates the text into `target`, or into `fallback` if the text already is in that language. `style` says in words how the translation should sound. It answers with status 200, the header `Beacon-Translation: 1`, and nothing but the translation as plain text.

## Security

Each extension declares the files it reads, the applications it opens items in, and the sites it links to. Beacon shows this list before you install or update the extension and refuses everything else. Every change is checked automatically and reviewed before it is merged, and Beacon installs only files that match the digests in `catalog.json`.

Beacon versions that do not show permissions on the Extensions page do not enforce them, so update Beacon first. [SECURITY.md](SECURITY.md) describes the limits and how to report a problem.

## Repository layout

```text
catalog.json        Extensions that Beacon lists, generated from their manifests
extensions/
├── translate/
├── vscode/         One folder per extension, named after its identifier
└── zed/
scripts/            Checks for extensions and the catalog
CONTRIBUTING.md     How to write, test, and submit an extension
SECURITY.md         What extensions can do and how to report a problem
```

## Contributing

New extensions and improvements are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the extension format, the API available to scripts, how to test an extension locally, and how to submit it.
