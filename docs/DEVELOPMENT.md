# Development

```powershell
pnpm install
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the server from source, with reload |
| `pnpm build` | Compile `src/` to `dist/` |
| `pnpm typecheck`, `pnpm lint` | Static checks |
| `pnpm test` | All tests that do not need Media Encoder |
| `pnpm test:e2e <empty folder> <video>` | Live test in the real Media Encoder ([TESTING.md](TESTING.md)) |
| `pnpm docs:tools` | Regenerate [TOOLS.md](TOOLS.md). CI fails if it is out of date. |
| `pnpm pack:release` | Build the release ZIP in `release/`. Run `pnpm build` first. |
| `pnpm smoke` | Check that the built server starts |
| `pnpm --dir site install`, then `pnpm --dir site dev` | Run the install site |

The folders are described in [ARCHITECTURE.md](ARCHITECTURE.md#code).

## Adding a tool

1. Add the operation to `Operations` in `src/media-encoder/adapter.ts`. TypeScript then asks for it in the mock.
2. Implement it in `media-encoder-scripts/media-encoder-mcp.jsx` and in `mock-adapter.ts`. A unit test checks that both lists match.
3. Add the tool with `defineTool` in `src/mcp/tools/`. Pick `READ_ONLY`, `WRITE` or `DESTRUCTIVE`. Pass file paths through
   `existingFile` or `ctx.paths`, and call `requireConfirm` before anything that loses work.
4. Add a test to `tests/integration/` and a check to `tests/e2e/live.mjs`, and run it in Media Encoder.
5. Run `pnpm docs:tools`, add the tool to the README table, and update `CHANGELOG.md`.

## Writing code for Media Encoder

The script runs as ExtendScript, which is ES3. After a change, run `pnpm build`, close Media Encoder and call `start_media_encoder`. Adobe describes the
objects in the [Media Encoder scripting guide](https://ame-scripting.docsforadobe.dev/). Things to know:

- Make paths into objects with `toFile` and `toFolder`. ExtendScript decodes `%20` in a path, which would name another file.
- Escape `/` inside brackets in regular expressions, and put brackets around mixed `&&` and `||`.
- Media Encoder delivers events only after a script run has ended. That is why `add_errors` is an operation of its own.
- `exporter.getSourceMediaInfo` repeats its first answer until Media Encoder is closed. Use `host.getSourceInfo`. For files it cannot read, it repeats the last
  numbers without a description.
- `setWorkArea` must be called for every item. Otherwise a new item takes over the range of the last one with the same source.
- `setOutputFrameSize`, `setFrameRate`, `setRotation` and the crop commands change other jobs too. Change the copy of the preset instead.
- Use a repeating task. A task that plans the next one stopped for good when a batch started.
- Do not call `runBatch` while the queue runs. Media Encoder crashed after that.
- A new format needs a line in `src/media-encoder/formats.ts`. Encode it once to learn its type and extension.
