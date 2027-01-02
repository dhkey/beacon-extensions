# Beacon Extensions

Extensions add new commands to [Beacon](https://github.com/beacon-macos/Beacon), the keyboard-first application launcher for macOS. This repository is the official extension catalog: every extension listed in Beacon Settings comes from here.

## Available extensions

| Extension | Command | What it does |
| --- | --- | --- |
| [Visual Studio Code](extensions/vscode/README.md) | Open Recent Project | Search your recent Visual Studio Code folders and workspaces, then open one in Visual Studio Code. |
| [Zed](extensions/zed/README.md) | Open Recent Project | Search your recent Zed folders, then open one in Zed. |
| [Translate](extensions/translate/README.md) | Translate to Czech, Translate to English | Translate Russian text as you type, then paste the translation with `Return`. Needs [your own webhook](extensions/translate/README.md#webhook). |
| [Make](extensions/make/README.md) | Run Scenario | Search your active Make scenarios, then run one and see its output. Needs [an API token](extensions/make/README.md#setup). |
| [AI](extensions/ai/README.md) | AI Chat | Chat with ChatGPT in the launcher. Needs [an API key](extensions/ai/README.md#setup). |
| [Speed Test](extensions/speed-test/README.md) | Test Internet Speed | Measure your download speed, upload speed, and ping. |

The README of each extension describes its commands, settings, permissions, and limits.

## Install an extension

1. Open **Beacon Settings** from the launcher or the menu-bar icon.
2. In the **Extensions** section, click **Install** next to the extension.
3. Open Beacon and search for one of the extension's commands, such as **Open Recent Project**.

When a newer version is published, Beacon shows an **Update** button next to the extension. **Uninstall** removes it.

## Use an extension command

Select a command and press `Return`. Its results replace the launcher list:

- Type to filter the results. Live commands, such as those of Translate, work with the text you type instead.
- Use `↑` and `↓` to move through them.
- Press `Return` to use the selected result, such as to open a project or paste a translation.
- Press `⌘K` to see what else you can do with it.
- Press `Esc` to go back.

Commands are regular launcher results, so you can also add them to your favorites with `⌘K`.

## How extensions work

An extension is a small folder with a manifest that describes its commands and a JavaScript file that implements them. When you install one, Beacon downloads these two files from this repository and stores them in `~/Library/Application Support/Beacon/Extensions`.

When you run a command, Beacon runs the extension's script with the JavaScriptCore engine built into macOS. The script can read files and SQLite databases and returns a list of results. Each result opens a path in an application or a link, copies or pastes text, or runs another part of the script. Extensions cannot run other programs or access the network, except to exchange data with the addresses in their settings, which you enter unless the extension comes with one.

## Security

Each extension declares the files it reads, the applications it opens items in, the sites it links to, and the servers it comes with. Beacon shows this list before you install or update the extension and refuses everything else. Every change is checked automatically and reviewed before it is merged, and Beacon installs only files that match the digests in `catalog.json`.

Beacon versions that do not show permissions on the Extensions page do not enforce them, so update Beacon first. [SECURITY.md](SECURITY.md) describes the limits and how to report a problem.

## Repository layout

```text
catalog.json        Extensions that Beacon lists, generated from their manifests
extensions/
├── ai/
├── make/
├── speed-test/
├── translate/
├── vscode/         One folder per extension, named after its identifier, with its own README
└── zed/
scripts/            Checks for extensions and the catalog
CONTRIBUTING.md     How to write, test, and submit an extension
SECURITY.md         What extensions can do and how to report a problem
```

## Contributing

New extensions and improvements are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the extension format, the API available to scripts, how to test an extension locally, and how to submit it.
