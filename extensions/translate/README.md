# Translate

Translates Russian text into Czech or English as you type, with a webhook of your own.

## Commands

| Command | What it does |
| --- | --- |
| Translate to Czech | Shows the Czech translation of the text you type. |
| Translate to English | Shows the English translation of the text you type. |

The translation appears 1.5 seconds after you stop typing. To translate only when you press `Return`, set **Run commands** to **On Return** in the settings of the extension.

- `Return` copies the translation and pastes it into the field that you opened Beacon from, if there is one.
- `⌘K` offers **Copy**, which copies the translation without pasting it.

## Setup

Open **Beacon Settings**, then the settings of Translate under **Extensions**. Both values are required:

| Setting | Value |
| --- | --- |
| Webhook | The `https` address that translates the text, such as a scenario in [Make](https://www.make.com) or a server of your own. |
| Token | A secret that proves to the webhook that the request is yours. Beacon sends it in the header `x-make-apikey`. |

### Webhook

The extension sends each text in a `POST` request with this JSON:

```json
{ "text": "Привет", "target": "en" }
```

The webhook translates `text` into `target`, which is `cs` or `en`, and answers with:

- status 200
- the header `Beacon-Translation: 1`, because services such as Make answer `Accepted` with status 200 when a scenario fails
- nothing but the translation, as plain text

It should refuse requests without the token with status 401. In Make, add the token under **API Key authentication** in the settings of the webhook.

## Permissions

| Permission | Why |
| --- | --- |
| Send data to the address in its settings | To send the text you type, and the language to translate it into, to your webhook. |

## Limits

- The request does not name the source language. The commands are meant for Russian; what happens to other languages depends on your webhook.
- Dashes, quotation marks, and ellipses in the translation are replaced with the ones people type, such as `-`, `"`, and `...`.
- The webhook has 30 seconds to answer.
