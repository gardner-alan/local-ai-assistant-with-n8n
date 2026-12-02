[CmdletBinding()]
param([switch]$Reset, [switch]$All)

$Compose = @('compose', '-f', (Join-Path (Split-Path $PSScriptRoot -Parent) 'compose.yaml'))
$Models = @('workshop-kev:latest') + (Get-Content (Join-Path $PSScriptRoot 'models.txt') | Where-Object { $_ })

function Fail($Message) { Write-Host "`nCannot continue: $Message" -ForegroundColor Red; exit 1 }

if ($Reset -and $All) { Fail 'Choose -Reset or -All, not both.' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Start Docker Desktop, then run this again.' }
if ($All) {
    $Installed = ollama list | ForEach-Object { ($_ -split '\s+')[0] }
    if ($LASTEXITCODE -ne 0) { Fail 'Start Ollama, then run this again. Nothing changed.' }
}

if ($Reset -or $All) {
    Write-Host 'This permanently deletes your n8n account, workflows, credentials and tasks.'
    if ($All) {
        Write-Host 'It also deletes the workshop Docker images and these Ollama models, even if other projects use them:'
        $Models | ForEach-Object { Write-Host "  $_" }
    }
    if ((Read-Host 'Type delete to continue') -cne 'delete') { Write-Host 'Cancelled. Nothing changed.'; exit 0 }
}

& (Join-Path $PSScriptRoot 'audio.ps1') stop

$Down = @('down', '--remove-orphans')
if ($Reset -or $All) { $Down += '--volumes' }
if ($All) { $Down += @('--rmi', 'all') }
docker @Compose @Down
if ($LASTEXITCODE -ne 0) { Fail 'Docker could not remove the workshop.' }

if ($All) {
    foreach ($Model in $Models) {
        if ($Installed -contains $Model) {
            ollama rm $Model
            if ($LASTEXITCODE -ne 0) { Fail "Could not remove $Model." }
        }
    }
    & (Join-Path $PSScriptRoot 'audio.ps1') remove
    Write-Host 'Removed the workshop data, images and models. Docker and Ollama are still installed.'
} elseif ($Reset) {
    Write-Host 'Reset. Models and images are kept, so the next startup is quick.'
} else {
    Write-Host 'Stopped. Your n8n data and tasks are kept. Run the startup script to continue.'
}
exit 0
