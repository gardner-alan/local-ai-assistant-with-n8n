# Build a Local AI Assistant with n8n

A workshop that builds a local assistant with n8n, Ollama and a small todo API. Everything runs on your machine.

## Requirements

- Docker (with Compose)
- Ollama 0.40.19 or later
- [uv](https://docs.astral.sh/uv/getting-started/installation/) (optional, adds speech)

The first run downloads about 3.3 GB of models.

## Set up

macOS and Linux:

```sh
./scripts/startup.sh
```

Windows (PowerShell):

```powershell
.\scripts\startup.ps1
```

When it finishes:

- Workshop page: http://localhost:18081
- n8n: http://localhost:18080

Inside n8n, use these addresses:

- Ollama: `http://host.docker.internal:11434`
- Todo API: `http://todo:8000/tasks`

## Tear down

```sh
./scripts/teardown.sh          # stop, keep your data
./scripts/teardown.sh --reset  # also delete n8n data and tasks
./scripts/teardown.sh --all    # also delete images and models
```

On Windows, use `.\scripts\teardown.ps1`, with `-Reset` or `-All`.

## Folders

| Folder | What it holds |
| --- | --- |
| `scripts/` | Setup and teardown scripts, model list, speech launcher |
| `n8n-workflows/` | Premade workflows to import for steps 2 and 3 |
| `workshop/` | The workshop web page and its nginx config |
| `todo/` | The todo API |
| `audio/` | Optional Whisper and Pocket TTS servers, run outside Docker |
| `presentation/` | The slide deck. Run `python3 presentation/serve.py` and open http://127.0.0.1:8000 |
| `compose.yaml` | The Docker services: n8n, todo and the workshop page |
