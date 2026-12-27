const PAGE_SIZE = 100;
const MAXIMUM_SCENARIOS = 1000;
const MAXIMUM_RECENT = 20;
const MAXIMUM_CHECKS = 20;
const MAXIMUM_TEXT = 300;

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
  if (!Number.isSafeInteger(id)) throw new Error("Make sent a scenario that Beacon cannot run.");
  beacon.save({ recent: [id, ...recentIDs().filter((recentID) => recentID !== id)].slice(0, MAXIMUM_RECENT) });
  const checkInMake = `Check in Make whether “${name}” started.`;
  let response;
  try {
    // Waiting for the scenario here could take too long for Beacon, and then nobody would know the execution's ID.
    response = beacon.request("zone", {
      method: "POST",
      path: `api/v2/scenarios/${id}/run`,
      body: { responsive: false },
    });
  } catch (error) {
    throw new Error(`${error.message} ${checkInMake}`);
  }
  const answer = parse(response.text);
  if (!isSuccess(response)) {
    if (!answer) throw new Error(`Make answered with an error (HTTP ${response.status}). ${checkInMake}`);
    read(response);
  }
  const executionId = answer?.executionId;
  if (typeof executionId !== "string" || !/^[\w-]{1,100}$/.test(executionId)) {
    return [message("Make accepted the request", checkInMake, "questionmark.circle")];
  }
  return output({ id, name, executionId });
});

beacon.registerAction?.("show-output", (argument) => output(JSON.parse(argument)));

function output(execution) {
  const { id, name, executionId } = execution;
  let problem;
  for (let check = 0; check < MAXIMUM_CHECKS; check += 1) {
    let response;
    try {
      response = request(`scenarios/${id}/executions/${executionId}`);
    } catch (error) {
      problem = error.message;
      break;
    }
    const answer = parse(response.text);
    if (isSuccess(response) && answer) {
      problem = undefined;
      if (answer.status === "PAUSED") return [again(execution, `“${name}” is paused`)];
      if (["SUCCESS", "WARNING", "ERROR"].includes(answer.status)) return finished(name, answer);
      if (answer.status !== "RUNNING") problem = "Make gave no status.";
    } else {
      problem = `Make answered with an error (HTTP ${response.status}). ${reason(answer)}`.trim();
      // Make may not know the execution yet right after it started.
      if (response.status !== 404) break;
    }
  }
  if (problem) return [again(execution, `Started “${name}”, but could not read its output`, problem)];
  return [again(execution, `“${name}” is still running`)];
}

function finished(name, { status, outputs, error }) {
  const details = shorten(error?.message ?? "");
  if (status === "ERROR") {
    const place = error?.causeModule?.appName ?? error?.causeModule?.name;
    return [
      {
        title: details || "Make gave no reason.",
        subtitle: `“${name}” failed${place ? ` in ${place}` : ""}`,
        icon: { symbol: "exclamationmark.triangle" },
        action: details ? { type: "copy", text: details } : { type: "close" },
      },
    ];
  }
  const items = Object.entries(outputs ?? {}).map(([field, value]) => ({
    title: field,
    subtitle: shorten(readable(value)),
    icon: { symbol: "text.alignleft" },
    action: { type: "copy", text: copyable(value) },
  }));
  if (status === "WARNING") {
    items.push(message(`“${name}” finished with a warning`, details, "exclamationmark.triangle"));
  } else if (items.length === 0) {
    items.push(message(`“${name}” finished`, "It returned no output.", "checkmark.circle"));
  }
  return items;
}

function message(title, subtitle, symbol) {
  return { title, subtitle, icon: { symbol }, action: { type: "close" } };
}

function again(execution, title, problem = "") {
  return {
    title,
    subtitle: `Press Return to check again. ${problem}`.trim(),
    icon: { symbol: "hourglass" },
    action: { type: "run", action: "show-output", argument: JSON.stringify(execution) },
  };
}

function readable(value, isNested = false) {
  if (value === null || value === "") return "Empty";
  if (typeof value !== "object") return String(value);
  const parts = Array.isArray(value)
    ? value.map((part) => readable(part, true))
    : Object.entries(value).map(([key, part]) => `${key}: ${readable(part, true)}`);
  if (parts.length === 0) return "Empty";
  return isNested ? `(${parts.join(", ")})` : parts.join(", ");
}

function copyable(value) {
  if (value === null) return "";
  return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
}

function shorten(text) {
  const characters = [...String(text).slice(0, 4 * MAXIMUM_TEXT).replace(/\s+/g, " ").trim()];
  return characters.length > MAXIMUM_TEXT ? `${characters.slice(0, MAXIMUM_TEXT - 1).join("")}…` : characters.join("");
}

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
  const answer = parse(text);
  if (!answer) throw new Error("The address is not that of Make. Check it in the settings of the extension.");
  if (isSuccess(response)) return answer;

  if (status === 401 || status === 403) {
    throw new Error(
      `Make refused the request. Check the token, its scopes, and the address in the settings. ${reason(answer)}`.trim(),
    );
  }
  throw new Error(`Make answered with an error (HTTP ${status}). ${reason(answer)}`.trim());
}

function parse(text) {
  try {
    const answer = JSON.parse(text);
    return typeof answer === "object" && answer !== null ? answer : undefined;
  } catch {
    return undefined;
  }
}

function reason(answer) {
  return shorten([answer?.message, answer?.detail].filter((part) => typeof part === "string").join(" "));
}

function isSuccess({ status }) {
  return status >= 200 && status < 300;
}
