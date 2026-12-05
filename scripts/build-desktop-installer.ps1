param([string]$PluginSource = $env:PS_PLUGIN_SOURCE)
$ErrorActionPreference = 'Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$npm=(Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if(!$npm -and (Test-Path -LiteralPath 'C:\Program Files\nodejs\npm.cmd')){$npm='C:\Program Files\nodejs\npm.cmd'}
if(!$npm){throw 'Node.js/npm was not found.'}
$nodeBin=Split-Path -Parent $npm
if(($env:Path -split ';') -notcontains $nodeBin){$env:Path=$nodeBin+';'+$env:Path}
# Keep the tested cross-platform integration together with the desktop app.
# voice-server.cjs is embedded in the app, not launched as a standalone helper.
$integration=Join-Path $root 'desktop\integration'
if(!(Test-Path -LiteralPath (Join-Path $integration 'ps-plugin\manifest.json'))){throw 'Bundled Photoshop plugin was not found.'}
if(!(Test-Path -LiteralPath (Join-Path $integration 'ps-companion\scripts\voice-server.cjs'))){throw 'Bundled Photoshop connection service was not found.'}
& $npm run build
if($LASTEXITCODE -ne 0){throw 'Frontend build failed.'}
& (Join-Path $root 'node_modules\.bin\electron-builder.cmd') --win nsis
if($LASTEXITCODE -ne 0){throw 'Desktop installer build failed.'}

