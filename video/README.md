# Workshop video

A narrated video of the workshop: the slides, plus live demos of the setup script, the n8n setup, each workflow step and the workshop page.

The video is split into scenes. Each scene has a silent clip in `clips/` and a narration script in `narration/` with the same name. You make the audio with any text-to-speech model, then `combine.sh` joins everything into one MP4.

## Make the video

1. Turn each script in `narration/` into an audio file with the same name, for example `narration/06-models.txt` → `audio/06-models.wav`. WAV, MP3, M4A, FLAC, OGG, Opus and AAC all work.
2. Run:

   ```sh
   video/combine.sh            # reads video/audio/, writes video/workshop.mp4
   video/combine.sh my-audio out.mp4
   ```

Each scene lasts as long as the longer of its clip and its narration. If the narration runs longer, the clip holds its last frame. If the clip runs longer, silence fills the gap. A scene with no audio file stays silent, so you can check the result before all audio is ready.

To hear a rough draft first, `video/draft-voice.sh` makes the audio with the workshop's own Pocket TTS server (start it with `bash scripts/audio.sh start`).

## Narration scripts

The scripts are plain text written to be read aloud. Numbers, paths and addresses are spelled the way they should be spoken, for example "slash webhook slash workshop".

Blank lines split a script into paragraphs. On slides, each paragraph after the first reveals the next card. In demos, each paragraph starts the next action. If your text-to-speech tool reads a whole file at once, keep a short pause between paragraphs so the speech stays in step with the picture.

The clips were paced at about 2.7 words a second. A much slower voice still works: the clip holds its last frame until the narration ends, but cards and actions appear a little ahead of the words.

## Scenes

| Scene | Shows |
| --- | --- |
| `01-title` | Title slide |
| `02-building` | What we are building |
| `03-finished-experience` | The finished experience |
| `03b-demo-finished` | Demo: the workshop page with Step 3 running |
| `04-participation` | Watch or follow along |
| `05-setup` | Setup slide |
| `05b-demo-startup` | Demo: `./scripts/startup.sh` running |
| `06-models` | The two models |
| `07-architecture` | How the pieces fit |
| `08-n8n-setup` | Set up n8n |
| `08b-demo-n8n-account` | Demo: owner account and a new workflow |
| `09-webhook` | Step 1 slide |
| `09b-demo-webhook-node` | Demo: the Webhook node |
| `09c-demo-respond-node` | Demo: the Respond to Webhook node |
| `09d-demo-publish-test` | Demo: publish and send "Hello, n8n" |
| `10-local-model` | Step 2 slide |
| `10b-demo-import-step2` | Demo: import Step 2 and walk through it |
| `10c-demo-test-step2` | Demo: ask "Why is the sky blue?" |
| `11-action` | Step 3 slide |
| `11b-demo-import-step3` | Demo: import Step 3 and walk through it |
| `11c-demo-test-step3` | Demo: create a task, then ask a question |
| `12-workflow` | Recap of the two paths |
| `13-troubleshooting` | Troubleshooting slide |
| `13b-demo-executions` | Demo: the Executions tab |
| `14-next-steps` | Wrap-up and audio |
| `14b-demo-audio` | Demo: import Step 4 |
| `14c-demo-audio-curl` | Demo: send a WAV file to Step 4 |
| `99-closing` | Closing, on the title slide |

The demos are real recordings of this repository's stack: n8n 2.47.7, Ollama with Qwen3 4B Instruct and Kev, the todo API, Whisper and Pocket TTS. Model replies were slow on the recording machine, so long waits for a reply are cut down to about two seconds.

## Record the clips again

You only need this if the slides, the workshop page or the workflows change. It needs Node.js, Playwright with Chromium, ffmpeg and the running stack.

```sh
cd video/record
npm install
node slides.mjs                  # all slide clips, or name scenes: node slides.mjs 06-models
node terminal.mjs                # terminal clips, replayed from casts/
./scripts/teardown.sh --reset && ./scripts/startup.sh   # from the repository root: demos need a fresh n8n
node demos.mjs                   # all demo clips, in order
```

`demos.mjs` creates the n8n owner account, so n8n must be fresh. The demo scenes build on each other and always run in order. Name scenes to record only those; the rest still run, without recording.

The terminal clips replay captured sessions. To capture again, from the repository root:

```sh
python3 video/record/capture.py video/record/casts/startup.json 96 30 -- ./scripts/startup.sh

# With the Step 4 workflow published:
cd video/record/casts
python3 ../capture.py audio.json 96 30 -- bash -c \
  "curl -s http://localhost:18080/webhook/workshop-audio -F file=@question.wav | jq '.audio |= .[:40] + \"...\"'"
```

`casts/question.wav` says "Please add a task to buy milk." It was made with Pocket TTS.
