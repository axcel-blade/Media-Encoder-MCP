# Installation

## Requirements

| Component | Version |
|---|---|
| Adobe Media Encoder | 2023 (23.3) or later. Tested with 2027 (27.0.1) on Windows. |
| Windows or macOS | Any version your Media Encoder supports |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it.

Windows (PowerShell):

```powershell
irm https://axcel-blade.github.io/Media-Encoder-MCP/install.ps1 | iex
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Media-Encoder-MCP/install.sh | bash
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\MediaEncoderMCP` or
`~/Library/Application Support/MediaEncoderMCP`. It then adds the server to the [MCP clients it finds](CLIENTS.md).

On Windows, the installer also installs Node.js and pnpm if they are missing, with winget and npm. On macOS, it installs Node.js with Homebrew, and pnpm.

## From source

```powershell
git clone https://github.com/axcel-blade/Media-Encoder-MCP.git
cd Media-Encoder-MCP
corepack enable
pnpm install
pnpm build
```

Then add the server to your [MCP client](CLIENTS.md).

## Set up Media Encoder

There is nothing to install in Media Encoder. Close it before you start: the server can only control a copy that it started itself
([why](ARCHITECTURE.md#connection-to-media-encoder)). Your assistant opens it with `start_media_encoder`.

## Check it

Restart your MCP client and ask: *"Start Media Encoder and check its status."* It should name your Media Encoder version. If not, run `scripts\diagnostics.ps1`
(macOS: `bash scripts/diagnostics.sh`) and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Uninstall

Quit your AI clients first. The installer also removes what it installed.

Windows (PowerShell):

```powershell
& ([scriptblock]::Create((irm https://axcel-blade.github.io/Media-Encoder-MCP/install.ps1))) -Uninstall
```

macOS (Terminal):

```bash
curl -fsSL https://axcel-blade.github.io/Media-Encoder-MCP/install.sh | bash -s -- --uninstall
```

This removes the install folder, its `media-encoder` entries in your MCP clients and `~/.media-encoder-mcp`. Client entries that start
another copy of the server stay, and so do your videos, files in the install folder's `output`, Node.js and pnpm. For a custom folder, add
`-InstallDir` (macOS: `--dir`).

If you installed from source, remove the `media-encoder` entry from your clients, and delete the project folder and `~/.media-encoder-mcp`.
