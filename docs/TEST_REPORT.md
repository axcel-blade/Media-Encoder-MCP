# Test report

- **Date:** 2026-12-29
- **Environment:** Windows 11 Pro, Adobe Media Encoder 2027 (27.0.1), Node.js 26.3.1

## Automated checks

| Check | Result |
|---|---|
| Type check, lint and build | Pass |
| 97 tests against a simulated Media Encoder ([TESTING.md](TESTING.md)) | Pass |
| Installer: install, upgrade and uninstall in a user folder named `Müller home` | Pass |

## In Media Encoder

`tests/e2e/live.mjs` ran through the built server against the real Media Encoder: **all 29 checks passed, and every tool was used.** The size, frame rate,
length, bitrate and codec of the results were checked with `ffprobe`. The names had spaces, letters such as `ü` and `é`, and `%` signs. Each of the 30 formats was
encoded once with its default preset, and wrote a file.

Sample file: [Sintel trailer, 480p](https://download.blender.org/durian/trailer/), © Blender Foundation, CC BY 3.0. The test made a tone, an image and a broken file itself.

## Problems found in Media Encoder and fixed

| Problem | Now |
|---|---|
| `getSourceMediaInfo` gave the facts of the first file for every later one | Another command is used, and an answer without a description is not trusted |
| For sound, Media Encoder makes up a picture of 720 x 480 | Left out |
| A new job took over the range of the last job with the same source | The range is always set |
| The commands for size and frame rate also changed other jobs | Each job gets its own copy of the preset |
| The connection was lost when a batch started | A repeating task keeps it |
| Media Encoder crashed once, after the queue was started while it was running | A running queue is not started again |
| Windows Media had only sound with the preset that Media Encoder picks | A 1080p preset is the default |
| A failed last job was reported as stopped | Media Encoder's log decides |

## Not tested

- Media Encoder on macOS. CI runs the installer and the simulated tests there.
- Media Encoder 2023 to 2026.
- Presets that a user saved, network drives, videos longer than a minute, and sizes above 8K.
- Other formats than MP4, WAV and PNG as a source.
