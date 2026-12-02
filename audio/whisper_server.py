"""Small HTTP wrapper around faster-whisper.

POST /transcribe  multipart form with a "file" field  ->  {"text": "..."}
GET  /health
"""
import argparse
import os
import tempfile

import uvicorn
from fastapi import FastAPI, File, UploadFile
from faster_whisper import WhisperModel

MODEL = os.environ.get("WHISPER_MODEL", "base.en")

app = FastAPI()
model = None


@app.on_event("startup")
def load_model():
    global model
    model = WhisperModel(MODEL, device="cpu", compute_type="int8")


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL}


@app.post("/transcribe")
def transcribe(file: UploadFile = File(...)):
    with tempfile.NamedTemporaryFile(suffix=os.path.splitext(file.filename or "")[1]) as audio:
        audio.write(file.file.read())
        audio.flush()
        segments, _ = model.transcribe(audio.name)
        return {"text": " ".join(s.text.strip() for s in segments).strip()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18084)
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)
