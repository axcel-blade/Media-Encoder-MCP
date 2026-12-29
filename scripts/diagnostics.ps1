<# Checks the runtime, Media Encoder, the connection, the build, the Claude Desktop config and the latest log. #>
. "$PSScriptRoot\common.ps1"
$ErrorActionPreference = 'Continue'

Write-Step 'Runtime'
Test-Node | Out-Null; Test-Pnpm | Out-Null
Write-Ok "Windows: $([Environment]::OSVersion.VersionString), PowerShell $($PSVersionTable.PSVersion)"

Write-Step 'Media Encoder'
$exes = @(Get-ChildItem (Join-Path $env:ProgramFiles 'Adobe\Adobe Media Encoder *\Adobe Media Encoder.exe') -ErrorAction SilentlyContinue)
if ($exes) { $exes | ForEach-Object { Write-Ok "Installed: $($_.Directory.Name), version $($_.VersionInfo.ProductVersion)" } }
else { Write-Warn2 "Not found in $(Join-Path $env:ProgramFiles 'Adobe')" }
if (Get-Process 'Adobe Media Encoder' -ErrorAction SilentlyContinue) { Write-Ok 'Running' } else { Write-Warn2 'Not running' }

Write-Step 'Connection'
$status = Join-Path $env:USERPROFILE '.media-encoder-mcp\app\status.json'
if (Test-Path $status) {
  $age = ([DateTime]::UtcNow - (Get-Item $status).LastWriteTimeUtc).TotalSeconds
  if ($age -lt 15) { Write-Ok 'Connected' }
  else { Write-Warn2 'Not connected. Close Media Encoder, then let your AI client call start_media_encoder.' }
} else { Write-Warn2 'Never connected. Let your AI client call start_media_encoder.' }

Write-Step 'Server'
$entry = Join-Path $ProjectRoot 'dist\index.js'
if (Test-Path $entry) { Write-Ok (& node $entry --version) } else { Write-Fail 'dist\index.js is missing - run: pnpm build' }

Write-Step 'Claude Desktop config'
$cfg = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
if (Test-Path $cfg) {
  $server = (Get-Content $cfg -Raw | ConvertFrom-Json).mcpServers.'media-encoder'
  if ($server) { Write-Ok "media-encoder: $($server.args -join ' ')" } else { Write-Warn2 'No "media-encoder" server entry' }
} else { Write-Warn2 "$cfg not found" }

Write-Step 'Logs'
$latest = Get-ChildItem (Join-Path $ProjectRoot 'logs') -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) { Write-Ok $latest.FullName; Get-Content $latest.FullName -Tail 5 } else { Write-Warn2 'No logs yet' }
