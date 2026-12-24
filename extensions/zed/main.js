const ZED_BUNDLE_ID = "dev.zed.Zed";
const DATABASE_PATH = beacon.homeDirectory + "/Library/Application Support/Zed/db/0-stable/db.sqlite";

beacon.registerCommand("open-recent-project", () => {
  const seen = new Set();
  return recentProjectPaths()
    .filter((path) => !seen.has(path) && seen.add(path) && isFolder(path))
    .map(projectItem);
});

// Zed keeps one row per workspace, with its folders separated by newlines. Beacon opens one path at a
// time, so the folders of a multi-folder workspace are listed separately. Remote projects are skipped.
function recentProjectPaths() {
  if (!beacon.fileExists(DATABASE_PATH)) return [];

  let rows;
  try {
    rows = beacon.querySQLite(
      databaseLocation(),
      `SELECT paths FROM workspaces
       WHERE remote_connection_id IS NULL AND paths <> ''
       ORDER BY timestamp DESC`
    );
  } catch (error) {
    console.warn("Could not read the Zed database:", error);
    throw new Error("Could not read the recent projects from Zed's database.");
  }
  return rows.flatMap((row) => row.paths.split("\n"));
}

// SQLite cannot open a write-ahead logging database read-only when its -wal and -shm files are missing.
// Without a -wal file, everything is in the database itself, so it can be read as an immutable file.
function databaseLocation() {
  if (beacon.fileExists(DATABASE_PATH + "-wal")) return DATABASE_PATH;
  return "file:" + encodeURI(DATABASE_PATH) + "?immutable=1";
}

// Zed also records workspaces for single files. "/." resolves only inside an existing folder.
function isFolder(path) {
  return beacon.fileExists(path + "/.");
}

function projectItem(path) {
  return {
    title: path.split("/").filter(Boolean).pop() ?? path,
    subtitle: abbreviateHome(path),
    icon: { file: path },
    action: { type: "open", target: path, application: ZED_BUNDLE_ID },
  };
}

function abbreviateHome(path) {
  const home = beacon.homeDirectory;
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}
