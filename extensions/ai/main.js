const INSTRUCTIONS =
  "You are a helpful assistant in a small chat window. Answer briefly, in the language of the person. "
  + "Use only simple Markdown: bold, italic, lists, and code. Do not use tables.";

const PROVIDERS = {
  chatgpt: { defaultModel: "gpt-6.2-sol", answer: askChatGPT },
};

beacon.registerCommand("chat", (messages) => {
  const provider = PROVIDERS[beacon.settings.provider];
  if (!provider) throw new Error("Choose a provider in the settings of the extension.");
  return provider.answer(messages, beacon.settings.model ?? provider.defaultModel);
});

function askChatGPT(messages, model) {
  const response = beacon.post("chatgpt-address", {
    model,
    instructions: INSTRUCTIONS,
    input: messages.map(({ role, text }) => ({ role, content: text })),
    store: false,
  });
  const body = parse(response.text);
  if (response.status !== 200) throw new Error(describeFailure(response.status, body?.error, model));

  // The output also has the reasoning of the model, and remarks it makes before the answer.
  const text = (body?.output ?? [])
    .filter(({ type, phase }) => type === "message" && phase !== "commentary")
    .flatMap(({ content }) => content ?? [])
    .map((part) => part.text ?? part.refusal ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("ChatGPT sent no answer.");
  return body.status === "incomplete" ? `${text}\n\n*The answer was cut off.*` : text;
}

function describeFailure(status, error, model) {
  if (status === 401) return "ChatGPT refused the API key. Check it in the settings of the extension.";
  if (error?.code === "model_not_found") return `The model “${model}” does not exist, or your API key cannot use it.`;
  if (error?.code === "context_length_exceeded") return "The chat is too long for the model. Start a new one.";
  if (error?.code === "credit_balance_exhausted" || error?.type === "insufficient_quota") {
    return "Your OpenAI account has no credit left. A ChatGPT subscription does not include the API.";
  }
  return error?.message || `ChatGPT did not answer (HTTP ${status}).`;
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
