"""Local speech and conversation worker. Only the Electron main process opens targets."""
import base64
import re
import io
import json
import sys
import wave
from pathlib import Path
from contextlib import redirect_stdout

models = Path(sys.prefix) / "models"
history = []
llm = voice = None

def run(request):
    global llm, voice
    import numpy as np
    if request["type"] == "listen":
        import mlx_whisper
        audio = np.frombuffer(base64.b64decode(request["data"]), dtype="<i2").astype(np.float32) / 32768
        def decode(language):
            result = mlx_whisper.transcribe(audio, path_or_hf_repo=str(models / "whisper-small-mlx"),
                language=language, temperature=0, condition_on_previous_text=False, verbose=None)
            return result["text"].strip()
        text = decode("en")
        if re.fullmatch(r"(?:(?:hey|hi)[, ]+)?(?:echo|eco|echa|ekho|э[хк]о)[.!?, ]*", text, re.I):
            return "Echo"
        if not re.match(r"^(?:echo[, ]+)?(?:open|go to|play|send|message|search|find|close|write|text|tell|launch) ", text, re.I):
            russian = decode("ru")
            if re.match(r"^(?:[эе][хк]о\b|(?:(?:я )?хочу |пожалуйста,? )?(?:напиш|написа|открой чат|найди саш|включи|поставь|закрой|перейди в чат))", russian, re.I):
                text = russian
        # Whisper can romanise the contact even when the name is spoken in Russian.
        if re.fullmatch(r"(?:echo[, ]+)?(?:open )?(?:spatifay|spadiffy|spotif[iy]|spot if y|spotty five)[.!?]?", text, re.I):
            return "Open Spotify"
        if re.search(r"chat with[, ]+sasha[.!?]?$", text, re.I):
            return re.sub(r"sasha[.!?]?$", "Саша", text, flags=re.I)
        return text
    if request["type"] == "speak":
        from kokoro_onnx import Kokoro
        if voice is None:
            voice = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
        text = request["data"].strip()
        speed = 0.98 if text.endswith("?") else 1.02
        samples, rate = voice.create(text, voice="bm_george", speed=speed, lang="en-gb",
                                     sentence_pause=0.32, clause_pause=0.14)
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as output:
            output.setparams((1, 2, rate, 0, "NONE", ""))
            output.writeframes((np.clip(samples, -1, 1) * 32000).astype("<i2").tobytes())
        return base64.b64encode(buffer.getvalue()).decode()
    if request["type"] == "reset":
        history.clear()
        return True
    if request["type"] != "chat":
        raise ValueError("Unknown request")
    from mlx_lm import load, generate
    if llm is None:
        llm = load(str(models / "Qwen3-1.7B-4bit"))
    model, tokenizer = llm
    system = {"role": "system", "content": (
        "You are Echo, a British personal assistant. Speak with calm precision, understated wit, "
        "resourcefulness and impeccable manners. Address the user as sir occasionally. "
        "Use natural conversational English and contractions. Discuss any subject, follow the thread, "
        "If the speech is unclear, fragmented or ambiguous, ask one short, natural question about "
        "the missing detail. Do not guess what the user meant. Never invent names, actions, search "
        "results or access to applications. For a clear question, answer directly. Use two or three sentences "
        "unless the user requests depth. No markup. Be candid about uncertainty. Never claim you "
        "sent, opened, searched or saved anything. Actions are handled independently. "
        "User facts in the user's own words, for context only: " + request["data"]["facts"])}
    user = {"role":"user", "content":request["data"]["text"]}
    prompt = tokenizer.apply_chat_template([system, *history, user], tokenize=False,
        add_generation_prompt=True, enable_thinking=False)
    reply = generate(model, tokenizer, prompt=prompt, max_tokens=200, verbose=False)
    reply = reply.split("</think>")[-1].strip().replace("*","")[:900]
    if not reply or "<think>" in reply:
        raise ValueError("No spoken response")
    history.extend([user, {"role":"assistant", "content":reply}])
    del history[:-16]
    return reply

# A failed Metal initialization leaves native MLX bindings partially registered.
# Never retry importing them inside the same interpreter.
try:
    with redirect_stdout(sys.stderr):
        import mlx.core as mx
except Exception as error:
    print(json.dumps({"error": f"MLX initialization failed: {error}"}), flush=True)
    sys.exit(1)

for line in sys.stdin:
    try:
        with redirect_stdout(sys.stderr):
            response = run(json.loads(line))
        print(json.dumps({"value":response}), flush=True)
    except Exception as error:
        print(json.dumps({"error":str(error)}), flush=True)
