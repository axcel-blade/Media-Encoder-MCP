# Security

Tool inputs come from an AI model, which may have read untrusted content, such as the name or metadata of a video. The server therefore limits what any call can do.

- It runs a fixed list of operations (`src/media-encoder/adapter.ts`). No tool runs code or shell commands from the client, and the script in Media Encoder
  has its own list. It evaluates a request only after checking that it is pure JSON.
- The only program it starts is Media Encoder, from its usual folder or `MEDIA_ENCODER_PATH`. A client cannot choose another one.
- Every input is checked against a schema.
- Files can be read and written only inside `ALLOWED_PATHS`. Paths that leave it through `..`, links or network shares are refused.
- No tool replaces or deletes a file.
- `stop_queue` and `clear_queue` need `confirm: true`. The AI client sets it, so let the client ask you before it runs such a tool.
- The queue is shared with you. Starting it also encodes items you have waiting there, to the places you chose.
- The server uses stdio and opens no network port. It talks to Media Encoder through files in `~/.media-encoder-mcp` in your user folder. Other programs that run as you
  could write there too, but they can already change your files.
- It changes nothing in Media Encoder's settings, presets or program folder.
- Results from the mock are labelled as simulated.

To report a vulnerability, follow the [security policy](../SECURITY.md).
