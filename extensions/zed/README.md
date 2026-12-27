# Zed

Opens your recent Zed folders.

## Commands

| Command | What it does |
| --- | --- |
| Open Recent Project | Lists the folders that you opened recently in Zed, newest first. |

- `Return` opens the folder in Zed.
- `⌘K` offers **Show in Finder** and **Copy Path**.

## Permissions

| Permission | Why |
| --- | --- |
| Read `~/Library/Application Support/Zed/db/0-stable/db.sqlite` | Zed keeps its recent projects in this database. |
| Open items in Zed | To open the folder you choose. |

## Limits

- The folders of a project with several folders are listed separately, and each opens on its own.
- Remote projects, single files, and folders that no longer exist are left out.
- Only the stable version of Zed is supported, not Zed Preview.
