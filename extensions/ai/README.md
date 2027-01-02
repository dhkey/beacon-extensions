# AI

Chats with ChatGPT in the launcher, using your own API key.

## Commands

| Command | What it does |
| --- | --- |
| AI Chat | Opens a chat. Type a message and press `Return` to send it. |

- `Esc` goes back. The chat stays until you start a new one or quit Beacon.
- `⌘N` starts a new chat.
- `⌘K` offers **Copy Last Answer** and **New Chat**.

## Setup

Needs Beacon 1.20 or later. Open **Beacon Settings**, then the settings of AI under **Extensions**:

| Setting | Value |
| --- | --- |
| Provider | The service that answers. ChatGPT is the only one so far. |
| API key | Required. Create it on the [OpenAI platform](https://platform.openai.com/api-keys). |
| Model | Optional. The [identifier of a model](https://developers.openai.com/api/docs/models), such as `gpt-6-luna`. Without it, `gpt-6.2-sol` answers. |
| ChatGPT address | Already filled in. Change it only for a proxy of your own that accepts the same requests; it also receives your API key. |

OpenAI bills the API by use. A ChatGPT subscription does not include it.

## Permissions

| Permission | Why |
| --- | --- |
| Exchange data with `api.openai.com` | It answers your messages. |
| Send data to the address in its settings | To send the chat to ChatGPT. Every message sends the whole chat again, so that the model knows what was said. |

The extension asks OpenAI not to store the answers, and saves nothing on your Mac.

## Limits

- Text only: no images, files, or web search.
- An answer appears when it is complete, and has up to two minutes.
- Beacon keeps one chat, with its last 200 messages and at most 1 MB of text.
