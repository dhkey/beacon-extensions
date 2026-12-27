const PAGE_SIZE = 100;
const MAXIMUM_SCENARIOS = 1000;
const MAXIMUM_RECENT = 20;

beacon.registerCommand("run-scenario", () => {
  const scenarios = teams().flatMap((team) => activeScenarios(team));
  const recent = recentIDs();
  const rank = ({ id }) => (recent.includes(id) ? recent.indexOf(id) : recent.length);
  return scenarios
    .sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name))
    .map(({ id, name, team }) => ({
      title: name,
      subtitle: team,
      icon: { symbol: "play.circle" },
      action: { type: "run", action: "run-scenario", argument: JSON.stringify({ id, name }) },
    }));
});

beacon.registerAction?.("run-scenario", (argument) => {
  const { id, name } = JSON.parse(argument);
  beacon.save({ recent: [id, ...recentIDs().filter((recentID) => recentID !== id)].slice(0, MAXIMUM_RECENT) });
  let response;
  try {
    response = beacon.request("zone", {
      method: "POST",
      path: `api/v2/scenarios/${id}/run`,
      body: { responsive: false },
    });
  } catch (error) {
    throw new Error(`${error.message} Check in Make whether “${name}” started.`);
  }
  // The scenario runs even if the answer cannot be read, and an error would invite the person to run it again.
  if (!isSuccess(response)) read(response);
  return [
    {
      title: `Started “${name}”`,
      subtitle: "See how it goes in the history of the scenario in Make.",
      icon: { symbol: "checkmark.circle" },
      action: { type: "close" },
    },
  ];
});

function teams() {
  const organizations = get("organizations").organizations;
  const responses = organizations.map(({ id }) => request("teams", { organizationId: id }));
  // Make lists the organizations of every zone, but answers for the teams of only one.
  const available = responses.filter(isSuccess);
  if (available.length === 0 && responses.length > 0) read(responses[0]);
  return available.flatMap((response) => read(response).teams);
}

function activeScenarios(team) {
  const scenarios = [];
  while (scenarios.length < MAXIMUM_SCENARIOS) {
    const page = get("scenarios", {
      teamId: team.id,
      isActive: true,
      "pg[limit]": PAGE_SIZE,
      "pg[offset]": scenarios.length,
    });
    scenarios.push(...page.scenarios);
    if (page.scenarios.length === 0 || page.scenarios.length < (page.pg?.limit ?? PAGE_SIZE)) break;
  }
  return scenarios
    .filter(({ isActive, type }) => isActive !== false && type !== "tool")
    .map(({ id, name }) => ({ id, name, team: team.name }));
}

function recentIDs() {
  return beacon.load()?.recent ?? [];
}

function get(path, query) {
  return read(request(path, query));
}

function request(path, query = {}) {
  if (!beacon.request) throw new Error("Update Beacon to use this extension.");
  return beacon.request("zone", { path: `api/v2/${path}`, query });
}

function read(response) {
  const { status, text } = response;
  let answer;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new Error("The address is not that of Make. Check it in the settings of the extension.");
  }
  if (isSuccess(response)) return answer;

  const reason = [answer?.message, answer?.detail].filter((part) => typeof part === "string").join(" ");
  if (status === 401 || status === 403) {
    throw new Error(`Make refused the request. Check the token, its scopes, and the address in the settings. ${reason}`.trim());
  }
  throw new Error(`Make answered with an error (HTTP ${status}). ${reason}`.trim());
}

function isSuccess({ status }) {
  return status >= 200 && status < 300;
}
