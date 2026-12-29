# Configuration

## Settings

All are optional. Set them in your MCP client's `env` block, or in a `.env` file in the project folder (see `.env.example`).
The client's values win.

| Variable | Default | Purpose |
|---|---|---|
| `MEDIA_ENCODER_ADAPTER` | `auto` | `auto` uses the real Media Encoder. `mock` simulates it, for testing. |
| `MEDIA_ENCODER_TIMEOUT_MS` | `60000` | How long to wait for Media Encoder to answer a call |
| `MEDIA_ENCODER_PATH` | | The Media Encoder program, if it is not in the usual folder. On macOS, the file in `Contents/MacOS` of the app. |
| `ALLOWED_PATHS` | `~/Videos`, on macOS `~/Movies` | Folders the server may read and write, separated by `;`. Use full paths. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `LOG_DIR` | `logs` | Log folder, relative to the project folder |

If OneDrive or another service moved your Videos folder, set `ALLOWED_PATHS` to its real place.

To add the server to a client, see [CLIENTS.md](CLIENTS.md).

## Installer options

| Windows | macOS | Environment variable | Effect |
|---|---|---|---|
| `-Version 1.0.0` | `--version 1.0.0` | `MEDIA_ENCODER_MCP_VERSION` | Install that version |
| `-InstallDir D:\Tools\MediaEncoderMCP` | `--dir ~/tools/media-encoder` | `MEDIA_ENCODER_MCP_DIR` | Install folder |
| `-Archive file.zip` | `--archive file.zip` | | Install from a local release ZIP |
| `-NoClients` | `--no-clients` | `MEDIA_ENCODER_MCP_CONFIGURE_CLIENTS=0` | Leave MCP client configs alone |
| `-Uninstall` | `--uninstall` | `MEDIA_ENCODER_MCP_UNINSTALL=1` | [Uninstall](INSTALLATION.md#uninstall) |

The install folder's contents are replaced on every run, except `.env`, `output` and `logs`. Use a folder of its own.

`node dist/index.js --version` in the project or install folder shows the installed version.
