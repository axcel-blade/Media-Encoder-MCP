# Troubleshooting

Run `scripts\diagnostics.ps1` (macOS: `bash scripts/diagnostics.sh`) first. It checks Media Encoder, the connection and the build. For more detail, set
`LOG_LEVEL=debug` and read the newest file in `logs/`.

| Problem | What to do |
|---|---|
| The client does not list the server | Use full paths in its config, check that `dist/index.js` exists, and restart the client |
| `APP_NOT_RUNNING` | Ask your assistant to start Media Encoder |
| `APP_UNAVAILABLE` | Media Encoder was opened by you or by another program. Close it, then ask your assistant to start it. Items in its queue are kept. |
| `APP_TIMEOUT` | Media Encoder did not start the work, and nothing was changed. Look for an open dialog or sign-in window, or raise `MEDIA_ENCODER_TIMEOUT_MS`. |
| `OUTCOME_UNKNOWN` | The work started but did not finish in time. Look at the queue before trying again. |
| `PATH_NOT_ALLOWED` | Add the folder to `ALLOWED_PATHS` ([CONFIGURATION.md](CONFIGURATION.md)) |
| `FILE_EXISTS` | Choose another name or folder. The server never replaces a file. |
| Media Encoder was not found | Set `MEDIA_ENCODER_PATH` ([CONFIGURATION.md](CONFIGURATION.md)) |
| A job failed | Its `error` has the reason. Media Encoder's own log is under **File > Show Log**. |
| Results say `MOCK` | Remove `MEDIA_ENCODER_ADAPTER=mock` from the client's `env` and from `.env` |
