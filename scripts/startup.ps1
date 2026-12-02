[CmdletBinding()]
param()

$OllamaMinimum = [version]'0.40.19'
$Compose = @('compose', '-f', (Join-Path (Split-Path $PSScriptRoot -Parent) 'compose.yaml'))
$Models = Get-Content (Join-Path $PSScriptRoot 'models.txt') | Where-Object { $_ }

function Step($Message) { Write-Host "`n==> $Message" }
function Fail($Message) { Write-Host "`nCannot continue: $Message" -ForegroundColor Red; exit 1 }

Step 'Checking Docker and Ollama'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail 'Install Docker Desktop: https://docs.docker.com/get-docker/' }
docker compose version *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Install Docker Compose: https://docs.docker.com/compose/install/' }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail 'Start Docker Desktop and wait until it is ready.' }
if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) { Fail 'Install Ollama: https://ollama.com/download' }
$Installed = ollama list | ForEach-Object { ($_ -split '\s+')[0] }
if ($LASTEXITCODE -ne 0) { Fail 'Start Ollama, then run this again.' }
$VersionText = "$(ollama --version)"
if ($VersionText -notmatch 'version is (\d+\.\d+\.\d+)' -or [version]$Matches[1] -lt $OllamaMinimum) {
    Fail "Update Ollama to $OllamaMinimum or later. Found: $VersionText"
}

Step 'Getting models (the first run downloads about 3.3 GB)'
foreach ($Model in $Models) {
    if ($Installed -contains $Model) {
        Write-Host "Already downloaded: $Model"
    } else {
        ollama pull $Model
        if ($LASTEXITCODE -ne 0) { Fail "Could not download $Model. Check your connection and run this again." }
    }
}
ollama create workshop-kev -f (Join-Path $PSScriptRoot 'Kev.Modelfile')
if ($LASTEXITCODE -ne 0) { Fail 'Could not create the workshop-kev model.' }

Step 'Starting containers (the first run downloads their images)'
docker @Compose up -d --wait --remove-orphans
if ($LASTEXITCODE -ne 0) { Fail 'The containers did not start. If a port is in use, free ports 18080 and 18081. For details run: docker compose logs' }

Step 'Checking that n8n can reach Ollama'
docker @Compose exec -T n8n node -e "fetch('http://host.docker.internal:11434/api/version').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
if ($LASTEXITCODE -ne 0) { Fail 'n8n cannot reach Ollama. Restart Ollama and Docker, then run this again.' }

Step 'Adding speech (optional, runs outside Docker)'
$Speech = $false
try {
    & (Join-Path $PSScriptRoot 'audio.ps1') start
    $Speech = ($LASTEXITCODE -eq 0)
} catch { Write-Host $_.Exception.Message }
if (-not $Speech) { Write-Host 'Skipping speech. The rest of the workshop still works.' }

Write-Host @'

Ready.
  Workshop page   http://localhost:18081
  n8n             http://localhost:18080

Use these addresses inside n8n:
  Ollama          http://host.docker.internal:11434
  Todo API        http://todo:8000/tasks
'@
if ($Speech) {
    Write-Host '  Whisper         POST http://host.docker.internal:18084/transcribe  (form field: file)'
    Write-Host '  Pocket TTS      POST http://host.docker.internal:18083/tts         (form field: text)'
}

try { Start-Process 'http://localhost:18081' -ErrorAction Stop } catch { Write-Host 'Open http://localhost:18081 in your browser.' }
exit 0
