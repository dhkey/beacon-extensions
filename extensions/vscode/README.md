# Visual Studio Code

Opens your recent Visual Studio Code folders and workspaces.

## Commands

| Command | What it does |
| --- | --- |
| Open Recent Project | Lists the folders and workspaces that you opened recently in Visual Studio Code. |

- `Return` opens the folder or workspace in Visual Studio Code.
- `⌘K` offers **Show in Finder** and **Copy Path**.

## Permissions

| Permission | Why |
| --- | --- |
| Read `~/Library/Application Support/Code/User/globalStorage/state.vscdb` | Visual Studio Code keeps its list of recent projects in this database. |
| Read `~/Library/Application Support/Code/User/globalStorage/storage.json` | Holds a copy of the **File > Open Recent** menu, which is used when the database cannot be read or lists no projects. |
| Open items in Visual Studio Code | To open the project you choose. |

## Limits

- Remote projects, single files, and projects that no longer exist are left out.
- Only the regular version of Visual Studio Code is supported, not Insiders or other editors based on it.
- The list is empty, without an error, when neither file can be read.
