# clip_scorer.py
# Hybrid multi-signal clip scoring engine for ClipAI

import numpy as np
import librosa
import soundfile as sf
from scenedetect import detect, ContentDetector
import os
import logging

logger = logging.getLogger(__name__)

# ─── Signal 2: Audio Energy ───────────────────────────────────────────────────

def score_audio_energy(audio_path: str, start: float, end: float, global_max_rms: float) -> float:
    """Score a segment based on RMS energy. Returns 0-10."""
    try:
        y, sr = librosa.load(audio_path, offset=start, duration=(end - start))
        rms = librosa.feature.rms(y=y)[0]
        mean_rms = float(np.mean(rms))
        if global_max_rms <= 0:
            return 5.0
        score = min(10.0, (mean_rms / global_max_rms) * 10)
        return round(score, 2)
    except Exception as e:
        logger.warning(f"Audio energy scoring failed: {e}")
        return 5.0

def compute_global_max_rms(audio_path: str) -> float:
    """Compute max RMS across the full audio for normalization."""
    try:
        y, sr = librosa.load(audio_path)
        rms = librosa.feature.rms(y=y)[0]
        return float(np.max(rms))
    except Exception as e:
        logger.warning(f"Global RMS computation failed: {e}")
        return 1.0

# ─── Signal 3: Speaker Pace ───────────────────────────────────────────────────

def score_speaker_pace(word_timestamps: list, start: float, end: float) -> float:
    """
    Score speaking pace using Whisper word timestamps.
    word_timestamps: list of {"word": str, "start": float, "end": float}
    Returns 0-10.
    """
    try:
        words_in_segment = [
            w for w in word_timestamps
            if w.get("start", 0) >= start and w.get("end", 0) <= end
        ]
        duration = end - start
        if duration <= 0 or len(words_in_segment) == 0:
            return 4.0
        wps = len(words_in_segment) / duration
        # 0 wps → 0, 1.5 wps → 3, 2.5 wps → 6, 3.5+ wps → 10
        if wps < 1.5:
            score = wps * 2
        elif wps < 2.5:
            score = 3 + ((wps - 1.5) / 1.0) * 3
        else:
            score = 6 + min(4.0, ((wps - 2.5) / 1.0) * 4)
        return round(min(10.0, max(0.0, score)), 2)
    except Exception as e:
        logger.warning(f"Pace scoring failed: {e}")
        return 5.0

# ─── Signal 4: Visual Scene Density ──────────────────────────────────────────

def score_visual_density(video_path: str, start: float, end: float) -> float:
    """
    Score visual variety using scene cut density.
    Returns 0-10 based on cuts per minute.
    """
    try:
        scenes = detect(video_path, ContentDetector(threshold=30.0))
        cuts_in_segment = [
            s for s in scenes
            if s[0].get_seconds() >= start and s[1].get_seconds() <= end
        ]
        duration_min = (end - start) / 60.0
        if duration_min <= 0:
            return 3.0
        cuts_per_min = len(cuts_in_segment) / duration_min
        score = min(10.0, cuts_per_min)
        return round(score, 2)
    except Exception as e:
        logger.warning(f"Visual density scoring failed: {e}")
        return 3.0

# ─── Composite Scorer ─────────────────────────────────────────────────────────

WEIGHTS = {
    "llm":    0.40,
    "energy": 0.25,
    "pace":   0.20,
    "visual": 0.15,
}

def compute_composite_score(s_llm: float, s_energy: float, s_pace: float, s_visual: float) -> float:
    return round(
        s_llm    * WEIGHTS["llm"]    +
        s_energy * WEIGHTS["energy"] +
        s_pace   * WEIGHTS["pace"]   +
        s_visual * WEIGHTS["visual"],
        3
    )

def score_all_segments(
    segments: list,         # list of {"start": float, "end": float, "text": str, "llm_score": float}
    audio_path: str,
    video_path: str,
    word_timestamps: list,  # from Whisper word-level output
) -> list:
    """
    Score all segments and return sorted list with composite scores.
    Each segment dict gets: energy_score, pace_score, visual_score, composite_score
    """
    global_max_rms = compute_global_max_rms(audio_path)

    scored = []
    for seg in segments:
        start, end = seg["start"], seg["end"]

        s_llm    = seg.get("llm_score", 5.0)
        s_energy = score_audio_energy(audio_path, start, end, global_max_rms)
        s_pace   = score_speaker_pace(word_timestamps, start, end)
        s_visual = score_visual_density(video_path, start, end)

        composite = compute_composite_score(s_llm, s_energy, s_pace, s_visual)

        scored.append({
            **seg,
            "energy_score":    s_energy,
            "pace_score":      s_pace,
            "visual_score":    s_visual,
            "composite_score": composite,
            "score_breakdown": {
                "llm":    s_llm,
                "energy": s_energy,
                "pace":   s_pace,
                "visual": s_visual,
            }
        })

    return sorted(scored, key=lambda x: x["composite_score"], reverse=True)

def create_sliding_windows(transcript_segments, window_size=45, overlap=0.5):
    """
    Group transcript segments into sliding windows of ~window_size seconds.
    Returns list of {"start", "end", "text"} dicts.
    """
    if not transcript_segments:
        return []

    windows = []
    all_text_map = {}  # start → segment

    total_duration = transcript_segments[-1]["end"]
    step = window_size * (1 - overlap)
    t = 0.0

    while t < total_duration:
        end = min(t + window_size, total_duration)
        text = " ".join(
            seg["text"] for seg in transcript_segments
            if seg["start"] >= t and seg["end"] <= end
        ).strip()
        if text:
            windows.append({"start": round(t, 2), "end": round(end, 2), "text": text})
        t += step

    return windows
