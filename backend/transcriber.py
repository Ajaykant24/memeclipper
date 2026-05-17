import whisper
import os
import shutil
from glob import glob
import torch
import re

model = None
FFMPEG_MISSING_MESSAGE = "FFmpeg not found. Install FFmpeg and ensure it is available."
WHISPER_DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")


def ensure_ffmpeg_available() -> bool:
    if shutil.which("ffmpeg") is not None:
        return True

    if os.name == "nt":
        local_roots = []
        local_app_data = os.getenv("LOCALAPPDATA", "")
        if local_app_data:
            local_roots.append(local_app_data)
        user_profile = os.getenv("USERPROFILE", "")
        if user_profile:
            local_roots.append(os.path.join(user_profile, "AppData", "Local"))
        local_roots.extend(glob(r"C:\Users\*\AppData\Local"))

        seen = set()
        for local_root in local_roots:
            normalized = os.path.normpath(local_root)
            if normalized in seen:
                continue
            seen.add(normalized)
            pattern = os.path.join(
                normalized, "Microsoft", "WinGet", "Packages",
                "Gyan.FFmpeg_*", "ffmpeg-*", "bin",
            )
            for ffmpeg_bin_dir in sorted(glob(pattern), reverse=True):
                ffmpeg_exe = os.path.join(ffmpeg_bin_dir, "ffmpeg.exe")
                if os.path.exists(ffmpeg_exe):
                    os.environ["PATH"] = ffmpeg_bin_dir + os.pathsep + os.environ.get("PATH", "")
                    return shutil.which("ffmpeg") is not None

    return False


def load_model():
    global model
    if model is None:
        model = whisper.load_model(WHISPER_MODEL_SIZE, device=WHISPER_DEVICE)
    return model


def _clean_chunk_text(words: list[dict]) -> str:
    text = "".join(word.get("word", "") for word in words)
    return re.sub(r"\s+", " ", text).strip()


def _build_word_segments(result: dict) -> list[dict]:
    built_segments = []

    for segment in result.get("segments", []):
        words = [word for word in segment.get("words", []) if word.get("word")]
        if not words:
            text = segment.get("text", "").strip()
            if text:
                built_segments.append({
                    "start": round(float(segment["start"]), 2),
                    "end": round(float(segment["end"]), 2),
                    "text": text,
                })
            continue

        chunk_words = []
        chunk_start = None

        for word in words:
            word_start = float(word.get("start", segment["start"]))
            word_end = float(word.get("end", segment["end"]))
            token = word.get("word", "")

            if chunk_start is None:
                chunk_start = word_start
            chunk_words.append(word)

            chunk_text = _clean_chunk_text(chunk_words)
            chunk_duration = word_end - chunk_start
            token_text = token.strip()
            ends_sentence = bool(re.search(r"[.!?][\"')\]]*$", token_text))
            long_enough = chunk_duration >= 1.8 and len(chunk_text.split()) >= 5
            too_long = chunk_duration >= 5.5 or len(chunk_text.split()) >= 20

            if (ends_sentence and long_enough) or too_long:
                built_segments.append({
                    "start": round(chunk_start, 2),
                    "end": round(word_end, 2),
                    "text": chunk_text,
                })
                chunk_words = []
                chunk_start = None

        if chunk_words and chunk_start is not None:
            last_end = float(chunk_words[-1].get("end", segment["end"]))
            built_segments.append({
                "start": round(chunk_start, 2),
                "end": round(last_end, 2),
                "text": _clean_chunk_text(chunk_words),
            })

    merged_segments = []
    for segment in built_segments:
        if not segment["text"]:
            continue
        if merged_segments:
            previous = merged_segments[-1]
            prev_duration = previous["end"] - previous["start"]
            curr_duration = segment["end"] - segment["start"]
            close_gap = segment["start"] - previous["end"] <= 0.2
            if (prev_duration < 1.2 or curr_duration < 1.2) and close_gap:
                previous["end"] = segment["end"]
                previous["text"] = f'{previous["text"]} {segment["text"]}'.strip()
                continue
        merged_segments.append(segment)

    return merged_segments


def _build_words(result: dict) -> list[dict]:
    words = []
    for segment in result.get("segments", []):
        for word in segment.get("words", []) or []:
            token = word.get("word", "")
            if not token:
                continue
            start = float(word.get("start", segment.get("start", 0.0)))
            end = float(word.get("end", segment.get("end", start)))
            if end < start:
                end = start
            words.append({
                "word": token,
                "start": round(start, 2),
                "end": round(end, 2),
            })
    return words


def transcribe_video(file_path: str) -> dict:
    try:
        if not ensure_ffmpeg_available():
            return {"success": False, "error": FFMPEG_MISSING_MESSAGE}

        m = load_model()
        result = m.transcribe(
            file_path,
            verbose=False,
            word_timestamps=True,
            condition_on_previous_text=False,
            compression_ratio_threshold=2.2,
            no_speech_threshold=0.45,
            temperature=0.0,
            best_of=3,
            beam_size=3,
        )

        segments = _build_word_segments(result)
        words = _build_words(result)

        return {
            "success":    True,
            "transcript": result.get("text", "").strip(),
            "segments":   segments,
            "words":      words,
            "language":   result.get("language", "en"),
        }

    except Exception as e:
        return {"success": False, "error": str(e)}
