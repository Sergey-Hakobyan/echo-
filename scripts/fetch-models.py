from pathlib import Path
from subprocess import run
from concurrent.futures import ThreadPoolExecutor

models = {
    "kokoro": "kokoro-v1.0.onnx voices-v1.0.bin",
    "mlx-community/Qwen3-1.7B-4bit": "model.safetensors config.json model.safetensors.index.json tokenizer.json tokenizer_config.json special_tokens_map.json added_tokens.json merges.txt vocab.json",
    "mlx-community/whisper-small-mlx": "weights.npz config.json",
}

def fetch(item):
    repo, name = item
    folder = Path(__file__).resolve().parents[1] / ".runtime/models" / repo.split("/")[-1]
    url = f"https://huggingface.co/{repo}/resolve/main/{name}?download=true"
    if repo == "kokoro":
        folder = folder.parent
        url = f"https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/{name}"
    folder.mkdir(exist_ok=True, parents=True)
    target = folder / name
    if target.exists():
        return
    tmp = target.with_suffix(target.suffix + ".part")
    run(["curl", "-fsSL", "--retry", "2", "-o", tmp, url], check=True)
    tmp.replace(target)

with ThreadPoolExecutor(4) as pool:
    list(pool.map(fetch, [(repo, name) for repo, files in models.items() for name in files.split()]))
