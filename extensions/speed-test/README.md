# Speed Test

Measures the speed of your internet connection.

## Commands

| Command | What it does |
| --- | --- |
| Test Internet Speed | Offers to start a test and lists the last ones. |

- `Return` on **Start Test** measures the ping, the download speed, and the upload speed, and shows them while it measures. It takes about 15 seconds, or up to 25 when the connection pauses. You can close Beacon meanwhile: when you open it again, the test is still there.
- `Return` on a result copies it.
- `Esc` goes back.

## Setup

The extension works without any setup in versions of Beacon that support default addresses. Older ones ask for the address when you run the command: enter `https://speed.cloudflare.com`.

| Setting | Value |
| --- | --- |
| Server | Optional. The extension uses `https://speed.cloudflare.com`, the public speed test of Cloudflare, until you enter another address. |
| Saved tests | Optional. How many tests to keep, from 1 to 100. Without a number, the extension keeps 10. A lower number removes older tests after the next one. |

To change them, open **Beacon Settings**, then the settings of Speed Test under **Extensions**. Another server has to answer in the same way:

- `GET __down?bytes=<number>` with status 200 and that many bytes of ASCII text or zeros, up to 1,000,000
- `POST __up` with status 200 after it receives the data

## Permissions

| Permission | Why |
| --- | --- |
| Send every kind of request to `speed.cloudflare.com`, or to the address you enter instead | To download and upload test data. It contains nothing about you, but the server sees your IP address, as with every request. |

## Limits

- Versions of Beacon that cannot show progress show the result only at the end.
- A faster connection uses more data: about 65 MB in each direction at 100 Mbps, and at most about 200 MB.
- The test downloads or uploads up to 16 parts of 1 MB at once and shows the speed that nine of ten such batches do not exceed. While it measures, it shows the speed of the last batch. It leaves out batches that stop for a second, so pauses of a weak connection change the result little, even when you notice them.
- Beacon itself limits downloads to several hundred Mbps, so a faster connection shows less than it can do. Versions of Beacon that send one request at a time show less than that.
- The result includes everything else that uses the connection during the test.
