// People often type the code of the country instead of the language.
const LANGUAGES = { en: "en", cs: "cs", cz: "cs" };

beacon.registerCommand("translate", (query) => {
  if (!beacon.post) throw new Error("Update Beacon to use this extension.");

  const request = parse(query);
  if (!request.text) return [];

  const translation = translate(request);
  return [{ title: translation, icon: { symbol: "translate" }, action: { type: "paste", text: translation } }];
});

// "cs: text" chooses the language, and "cs, formal: text" also says how it should sound. Without a language, text
// becomes English, and English text becomes Czech.
function parse(query) {
  const match = query.match(/^(en|cs|cz)(?:,([^:\n]{1,60}))?:(.*)$/is);
  if (!match) return { text: query.trim(), target: "en", fallback: "cs", style: "" };
  const [, code, style = "", text] = match;
  return { text: text.trim(), target: LANGUAGES[code.toLowerCase()], fallback: "", style: style.trim() };
}

function translate(request) {
  const response = beacon.post("webhook", request);
  const translation = response.text.trim();
  // Services such as Make answer "Accepted" with status 200 when a scenario fails, so a translation has to say that
  // it is one.
  if (response.status !== 200 || !response.headers["beacon-translation"] || !translation) {
    throw new Error(`The webhook did not return a translation (HTTP ${response.status}).`);
  }
  return translation;
}
