"""Runs while the Docker image is built, so the app never has to download a model later."""

from pathlib import Path
from urllib.request import urlretrieve

from fastembed import TextEmbedding
from faster_whisper import WhisperModel

KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"


def get_voice(name):
    urlretrieve(KOKORO + name, f"/models/{name}")


if __name__ == "__main__":
    Path("/models").mkdir(exist_ok=True)
    get_voice("kokoro-v1.0.int8.onnx")
    get_voice("voices-v1.0.bin")
    TextEmbedding("BAAI/bge-small-en-v1.5", cache_dir="/models/fastembed")
    WhisperModel("small.en", device="cpu", compute_type="int8", download_root="/models/whisper")
