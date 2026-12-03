# n8n workflows

Premade workflows for the workshop, for n8n 2.47.7 (the version pinned in `compose.yaml`).

| File | Step | What it does |
| --- | --- | --- |
| `step-2-local-model.json` | Step 2 | Webhook, Qwen answers, reply |
| `step-3-action.json` | Step 3 | Webhook, Kev decides, then either Qwen extracts a task and the todo API creates it, or Qwen answers |
| `step-4-audio.json` | Step 4 (optional) | Audio in: Whisper transcribes a WAV, the Step 3 flow runs, Pocket TTS speaks the reply. Returns text and audio |

## Import

1. In n8n, open the workflows list and choose **Import from file**.
2. Pick one of the files above.
3. Publish the workflow.

Each step listens on its own webhook path, so all of them can stay published:

| Step | Webhook path for the workshop page |
| --- | --- |
| Step 1 (built by hand) | `/webhook/workshop-1` |
| Step 2 | `/webhook/workshop-2` |
| Step 3 | `/webhook/workshop-3` |
| Step 4 | `/webhook/workshop-audio`, not from the page (see below) |

Step 4 needs the speech servers (see the main README).

## Addresses used

- Ollama: `http://host.docker.internal:11434`
- Todo API: `http://todo:8000/tasks`
- Whisper (optional): `POST http://host.docker.internal:18084/transcribe`, form field `file`, returns `{"text": "..."}`
- Pocket TTS (optional): `POST http://host.docker.internal:18083/tts`, form field `text`, returns a WAV file

## Step 4: try it

Send a WAV file as the form field `file`:

```sh
curl -X POST http://localhost:18080/webhook/workshop-audio -F file=@question.wav
```

The response is JSON: `transcript` (what Whisper heard), `reply` (the text answer) and `audio` (the spoken reply as a base64 WAV).
