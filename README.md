# Media Encoder MCP

[![CI](https://github.com/axcel-blade/Media-Encoder-MCP/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/axcel-blade/Media-Encoder-MCP/actions/workflows/ci.yml)
[![CD](https://github.com/axcel-blade/Media-Encoder-MCP/actions/workflows/cd.yml/badge.svg)](https://github.com/axcel-blade/Media-Encoder-MCP/actions/workflows/cd.yml)
[![Latest release](https://img.shields.io/github/v/release/axcel-blade/Media-Encoder-MCP?display_name=tag&logo=github)](https://github.com/axcel-blade/Media-Encoder-MCP/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c4f82a)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-20.12%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/packaging-pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Media Encoder](https://img.shields.io/badge/Media%20Encoder-2023%2B-5B6EE1)](https://www.adobe.com/products/media-encoder.html)
[![MCP](https://img.shields.io/badge/protocol-MCP-555)](docs/ARCHITECTURE.md)
[![Local only](https://img.shields.io/badge/bridge-local%20files-555)](SECURITY.md)

An MCP server that lets AI assistants (Claude Desktop, Claude Code, Cursor, any MCP client) work in **Adobe Media Encoder**:
convert, trim, resize and join video and audio, make videos from numbered images, and follow the queue.

This project is not affiliated with Adobe.

```
AI client ──stdio──> MCP server ──files in ~/.media-encoder-mcp──> script in Media Encoder ──> Media Encoder
```

> **New.** Every tool works in Media Encoder 2027 (27.0.1) on Windows, but **macOS and older versions are not tested in Media Encoder**.
> See the [test report](docs/TEST_REPORT.md) and the [limitations](docs/LIMITATIONS.md).

## Install

You need Media Encoder 2023 (23.3) or later, Node.js 20.12+ and pnpm.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Media-Encoder-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Media-Encoder-MCP/install.sh | bash
```

You can also install [from source](docs/INSTALLATION.md#from-source).

The installer registers the server with the AI clients it finds, and changes nothing in Media Encoder. Then:

1. Close Media Encoder if it is open. The server can only control a copy that it started itself.
2. Restart your AI client and ask: *"Start Media Encoder and convert interview.mov in my Videos folder to an MP4 for YouTube."*

The server may use only your Videos folder (Movies on macOS). To allow others, set [`ALLOWED_PATHS`](docs/CONFIGURATION.md).

## Tools

| Area | Tools |
|---|---|
| Connect | `media_encoder_status`, `start_media_encoder` |
| Look up | `list_formats`, `list_presets`, `get_media_info` |
| Encode | `encode_files`, `join_files`, `encode_image_sequence` |
| Queue | `list_jobs`, `wait_for_jobs`, `start_queue`, `pause_queue`, `stop_queue`, `clear_queue` |

Every input is described in [docs/TOOLS.md](docs/TOOLS.md).

## Documentation

- **Start:** [Installation](docs/INSTALLATION.md), [Clients](docs/CLIENTS.md), [Configuration](docs/CONFIGURATION.md), [Examples](docs/EXAMPLES.md), [Troubleshooting](docs/TROUBLESHOOTING.md)
- **Reference:** [Tools](docs/TOOLS.md), [Supported features](docs/SUPPORTED_FEATURES.md), [Limitations](docs/LIMITATIONS.md)
- **Project:** [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Test report](docs/TEST_REPORT.md)
- **Community:** [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md), [Report a vulnerability](SECURITY.md)

## License

[MIT](LICENSE)
