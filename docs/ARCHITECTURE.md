# Architecture

```
AI client ──stdio──> MCP server ──> queue ──> adapter ──files──> script ──> Media Encoder
```

A tool call is checked against its schema and the allowed folders, turned into one or more operations, and run one at a time.

## Connection to Media Encoder

`start_media_encoder` starts the program with a script, the way Adobe documents it:

```
"Adobe Media Encoder.exe" --console es.processFile <script>
```

Media Encoder accepts this only when it is not open yet. That is why the server cannot control a copy that you opened. Scripts that load by
themselves would have to be in the program folder, which needs administrator rights, so the server does not use them.

The script stays active in Media Encoder until it is closed. It and the server exchange files in `~/.media-encoder-mcp/app`:

| File | Written by | Purpose |
|---|---|---|
| `media-encoder-mcp.jsx` | Server | The script, with the path of this folder in it |
| `status.json` | Script, every 2 seconds | Shows that the script runs, and its protocol version |
| `requests/<id>.json` | Server | One operation with its arguments and an expiry time |
| `responses/<id>.json` | Script | The result or an error |

- The script looks for requests every 200 ms, also while Media Encoder encodes.
- Files are written under another name and renamed, so neither side reads half a file.
- The script deletes a request before it runs it. After a timeout the server deletes the request too. If that works, nothing has run
  (`APP_TIMEOUT`). If the script was faster, the result is not known (`OUTCOME_UNKNOWN`).
- Requests are parsed only when they are pure JSON, and only operations in the script's own list run.

The exchange folder is not in `AppData`, because Windows gives apps from the Microsoft Store their own copy of that folder.

## Presets

Every job gets its own copy of a preset, in `~/.media-encoder-mcp/presets`, with a new ID and the wanted size, frame rate and bitrate. Media Encoder
has scripting commands for these settings, but they change all jobs that use the same preset. Your presets are never changed. The copies are
deleted after a week.

A preset that matches the source stores what it matches as four bytes with a checksum. `src/media-encoder/presets.ts` turns off the parts that the
caller sets, and calculates the checksum.

## Jobs

Media Encoder cannot list its queue. The script keeps the items it added, and follows them through Media Encoder's events by the path of the output file.

## Code

| Path | Purpose |
|---|---|
| `src/index.ts` | Command line entry |
| `src/server.ts` | Builds the MCP server |
| `src/media-encoder/adapter.ts` | The operations the server may run, and the adapter interface |
| `src/media-encoder/script-adapter.ts` | Starts Media Encoder and talks to the script in it |
| `src/media-encoder/app.ts` | Finds installed versions, and whether Media Encoder is open |
| `src/media-encoder/formats.ts`, `presets.ts` | Formats, presets and their changes |
| `src/media-encoder/mock-adapter.ts` | Simulated Media Encoder for tests |
| `src/media-encoder/bridge.ts` | Runs one operation at a time |
| `src/mcp/` | Tools, resources and prompts |
| `src/schemas/` | Inputs shared by several tools |
| `src/config/` | Settings from the environment and `.env` |
| `src/utils/` | Errors, logging and the folder allowlist |
| `media-encoder-scripts/` | The script that runs inside Media Encoder |

## Results

A successful call returns `ok`, `tool`, `source` (`media-encoder` or `mock`), `data` and `warnings`. A failed call returns `ok: false` and an
`error` with a `code` from `src/utils/errors.ts` and a `message`. When some files of `encode_files` fail, `data` has the lists `jobs` and `failed`.
Logs go to stderr and `logs/`, because stdout carries the protocol.
