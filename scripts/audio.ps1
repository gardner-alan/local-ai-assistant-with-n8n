# Optional speech services that run on the host, outside Docker:
#   Whisper (speech to text)    POST http://localhost:18084/transcribe  (form field "file")
#   Pocket TTS (text to speech) POST http://localhost:18083/tts         (form field "text")
# Usage: powershell -File scripts/audio.ps1 start|stop|remove
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('start', 'stop', 'remove')][string]$Action)

$Root = Split-Path $PSScriptRoot -Parent
$Dir = Join-Path $Root 'audio'
$Run = Join-Path $Dir '.run'
$Venv = Join-Path $Dir '.venv'
$Python = Join-Path $Venv 'Scripts\python.exe'
$TtsPort = 18083
$SttPort = 18084

function Healthy($Port) {
    try { Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 2 | Out-Null; $true } catch { $false }
}

function Launch($Name, $Port, $FilePath, $Arguments) {
    if (Healthy $Port) { Write-Host "Already running: $Name"; return }
    $Process = Start-Process $FilePath -ArgumentList $Arguments -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $Run "$Name.log") -RedirectStandardError (Join-Path $Run "$Name.err.log")
    $Process.Id | Set-Content (Join-Path $Run "$Name.pid")
}

function WaitFor($Name, $Port) {
    foreach ($i in 1..90) {
        if (Healthy $Port) { Write-Host "Ready: $Name"; return $true }
        Start-Sleep -Seconds 2
    }
    Write-Host "$Name did not start. See $Run\$Name.log" -ForegroundColor Red
    $false
}

function Stop-Speech {
    Get-ChildItem (Join-Path $Run '*.pid') -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id ([int](Get-Content $_)) -Force -ErrorAction SilentlyContinue
        Remove-Item $_
    }
}

switch ($Action) {
    'start' {
        if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
            Write-Host 'Install uv to add speech: https://docs.astral.sh/uv/getting-started/installation/'
            exit 1
        }
        New-Item -ItemType Directory -Force $Run | Out-Null
        if (-not (Test-Path $Python)) { uv venv --python 3.12 $Venv -q; if ($LASTEXITCODE -ne 0) { exit 1 } }
        uv pip install -q --python $Python -r (Join-Path $Dir 'requirements.txt')
        if ($LASTEXITCODE -ne 0) { exit 1 }
        Launch 'pocket-tts' $TtsPort (Join-Path $Venv 'Scripts\pocket-tts.exe') @('serve', '--port', $TtsPort)
        Launch 'whisper' $SttPort $Python @((Join-Path $Dir 'whisper_server.py'), '--port', $SttPort)
        Write-Host 'Loading speech models (the first run downloads them)'
        if (-not ((WaitFor 'pocket-tts' $TtsPort) -and (WaitFor 'whisper' $SttPort))) { exit 1 }
    }
    'stop' { Stop-Speech }
    'remove' { Stop-Speech; Remove-Item -Recurse -Force $Venv, $Run -ErrorAction SilentlyContinue }
}
exit 0
