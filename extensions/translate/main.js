// Only these codes choose a language, because "to:", "hi:", or "id:" can also start an ordinary text.
const LANGUAGES = new Set([
  "ar", "bg", "cs", "da", "de", "el", "en", "es", "et", "fi", "fr", "he", "hr", "hu", "it", "ja", "ko",
  "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi", "zh",
]);
// People often type the code of the country instead.
const ALIASES = { cz: "cs", ua: "uk" };

beacon.registerCommand("translate", (query) => {
  if (!beacon.translate) throw new Error("Update Beacon to use this extension.");

  const { text, options } = parse(query);
  if (!text) return [];

  const translation = beacon.translate(text, options);
  return [{ title: translation, icon: { symbol: "translate" }, action: { type: "paste", text: translation } }];
});

// "de: text" chooses the language, and "de, formal: text" also says how it should sound. Without a language, text
// becomes English, and English text becomes the first other language the person uses.
function parse(query) {
  const match = query.match(/^([a-z]{2})(?:,([^:\n]{1,60}))?:(.*)$/is);
  const code = match?.[1].toLowerCase();
  const to = ALIASES[code] ?? code;
  if (LANGUAGES.has(to)) {
    return { text: match[3].trim(), options: { to, style: (match[2] ?? "").trim() } };
  }
  const fallback = beacon.languages.find((language) => language !== "en") ?? "";
  return { text: query.trim(), options: { to: "en", fallback } };
}
