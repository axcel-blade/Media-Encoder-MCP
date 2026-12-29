# Testing

`pnpm test` runs everything that does not need Media Encoder:

| Folder | What it covers |
|---|---|
| `tests/unit/` | Settings, presets and their changes, finding Media Encoder, the file exchange, the script with stand-ins for Media Encoder's objects, and the installers |
| `tests/integration/` | Tools, resources and prompts, from an MCP client to the mock |
| `tests/security/` | The folder allowlist |

## In Media Encoder

The mock cannot show how Media Encoder behaves, so test every new or changed tool in the real application too. You need `ffmpeg` and `ffprobe`, a video of at
least 25 seconds with sound, and an empty folder. **Finish or note what is in Media Encoder's queue first: the test encodes it, and empties the queue at the end.**
Close Media Encoder, then run:

```powershell
pnpm build
pnpm test:e2e "C:\path\to\empty folder" "C:\path\to\video.mp4"
```

It takes about a minute. It starts Media Encoder, encodes short parts of the video in every format, and checks the files with `ffprobe`. Delete the
folder afterwards. Write the results in [TEST_REPORT.md](TEST_REPORT.md).
