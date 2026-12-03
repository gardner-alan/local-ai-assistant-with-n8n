# Workshop video

A narrated video of the workshop: the slides, plus live demos of the setup script, the n8n setup, each workflow step and the workshop page.

The finished video is [`workshop.mp4`](workshop.mp4). The rest of this page explains how to build it again.

The video is split into scenes. Each scene has a silent clip in `clips/`, a narration script in `narration/` with the same name, and a `.cues` file that says when each narration paragraph starts in the clip. `voice.sh` speaks the scripts, and `combine.sh` joins everything into one MP4.

## Make the video

1. Start the workshop's Pocket TTS server with `bash scripts/audio.sh start`.
2. Speak the scripts. Each paragraph becomes its own file, for example `audio/06-models/02.wav`. A second run only speaks paragraphs that changed.

   ```sh
   video/voice.sh                  # British male voice, "charles"
   VOICE=peter_yearsley video/voice.sh
   ```

3. Join the clips and the audio:

   ```sh
   video/combine.sh            # reads video/audio/, writes video/workshop.mp4 (replaces the checked-in video)
   video/combine.sh my-audio out.mp4
   ```

`combine.sh` starts each paragraph at the moment its slide card or demo action began, as the `.cues` file records it, so the speech stays in step with the picture. If the narration runs longer than the clip, the clip holds its last frame. A scene with no audio stays silent, so you can check the result before all audio is ready.

You can use another text-to-speech tool: write one file per paragraph in the same layout (WAV, MP3, M4A, FLAC, OGG, Opus and AAC all work). If you change the voice, record the clips again, because the recorder paces each clip by the length of its spoken paragraphs.

## Narration scripts

The scripts are plain text written to be read aloud. Numbers, paths and addresses are spelled the way they should be spoken, for example "slash webhook slash workshop".

Blank lines split a script into paragraphs. On slides, each paragraph after the first reveals the next card. In demos, each paragraph starts the next action.

The word "todo" is written "to do", so the voice says it as two words. Webhook paths are spelled out, for example "slash webhook slash workshop dash 2".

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
| `10b-demo-import-step2` | Demo: import Step 2, open each node and the request body |
| `10c-demo-test-step2` | Demo: ask "Why is the sky blue?" |
| `10d-demo-inspect-step2` | Demo: the run's JSON, node by node |
| `10e-prompts` | System prompt, user prompt, and hallucination |
| `10f-demo-hallucination` | Demo: Qwen gets the 2024 Champions League final wrong |
| `10g-demo-system-prompt` | Demo: a grumpy pirate system prompt |
| `11-action` | Step 3 slide |
| `11b-demo-import-step3` | Demo: import Step 3, open each node and its request body |
| `11c-demo-test-step3` | Demo: create a task, then ask a question |
| `11d-demo-inspect-step3` | Demo: the task run's JSON, node by node |
| `12-workflow` | Recap of the two paths |
| `13-troubleshooting` | Troubleshooting slide |
| `13b-demo-executions` | Demo: the question run in the Executions tab |
| `14-next-steps` | Wrap-up and audio |
| `14b-demo-audio` | Demo: import Step 4 |
| `14c-demo-audio-curl` | Demo: send a WAV file to Step 4 |
| `99-closing` | Closing, on the title slide |

The demos are real recordings of this repository's stack: n8n 2.47.7, Ollama with Qwen3 4B Instruct and Kev, the todo API, Whisper and Pocket TTS. Model replies were slow on the recording machine, so long waits for a reply are cut down to about two seconds. Qwen's answer in `10f-demo-hallucination` varies; the recorder stops if it is ever right, so the narration never calls a correct answer wrong.

## Record the clips again

You need this if the slides, the workshop page, the workflows, the narration or the voice change. Speak the narration first (see above): the recorder paces every clip by its spoken paragraphs. It needs Node.js, ffmpeg, Ollama with the workshop models, and the speech services for Step 4.

The demos run against a throwaway copy of the stack on ports 28080 and 28081, with its own volumes, so your own n8n is never touched. From the repository root:

```sh
docker compose -p workshop-recording -f compose.yaml -f video/record/compose.yaml down --volumes
docker compose -p workshop-recording -f compose.yaml -f video/record/compose.yaml up -d --wait
cd video/record
npm install
npx playwright install chromium
node slides.mjs                  # all slide clips, or name scenes: node slides.mjs 06-models
node terminal.mjs                # terminal clips, replayed from casts/
node demos.mjs                   # all demo clips, in order
```

`demos.mjs` creates the n8n owner account, so the recording stack must be fresh: run the `down --volumes` line before each full run. The demo scenes build on each other and always run in order. Name scenes to record only those; the rest still run, without recording. Set `N8N_URL` and `PAGE_URL` to record against another stack.

The terminal clips replay captured sessions. To capture again, from the repository root:

```sh
python3 video/record/capture.py video/record/casts/startup.json 96 30 -- ./scripts/startup.sh

# With the Step 4 workflow published:
cd video/record/casts
python3 ../capture.py audio.json 96 30 -- bash -c \
  "curl -s http://localhost:18080/webhook/workshop-audio -F file=@question.wav | jq '.audio |= .[:40] + \"...\"'"
```

`casts/question.wav` says "Please add a task to buy milk." It was made with Pocket TTS.
