for (const target of ["cs", "en"]) {
  beacon.registerCommand(`to-${target}`, (text) => {
    if (!beacon.post) throw new Error("Update Beacon to use this extension.");

    const translation = translate(text, target);
    return [{ title: translation, icon: { symbol: "translate" }, action: { type: "paste", text: translation } }];
  });
}

function translate(text, target) {
  const response = beacon.post("webhook", { text, target });
  if (response.status === 401 || response.status === 403) {
    throw new Error("The webhook refused the token. Check it in the settings of the extension.");
  }
  const translation = response.text.trim();
  // Services such as Make answer "Accepted" with status 200 when a scenario fails, so a translation has to say that
  // it is one.
  if (response.status !== 200 || !response.headers["beacon-translation"] || !translation) {
    throw new Error(`The webhook did not return a translation (HTTP ${response.status}).`);
  }
  return withTypedPunctuation(translation);
}

// Models like punctuation that people do not type.
function withTypedPunctuation(text) {
  return text
    .replace(/[^\S\r\n\t]/g, " ")
    .replace(/(\d)–(?=\d)/g, "$1-")
    .replace(/(\S) *[—–] *(?=\S)/g, "$1 - ")
    .replace(/[—–]/g, "-")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/…/g, "...");
}
