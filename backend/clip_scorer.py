# clip_scorer.py
# Hybrid multi-signal clip scoring engine for MemeClipper

import re
import numpy as np
import librosa
from scenedetect import detect, ContentDetector
import os
import logging

logger = logging.getLogger(__name__)

# ─── Hook quality scoring ─────────────────────────────────────────────────────

_HOOK_WORDS = {"why", "how", "what", "secret", "never", "crazy", "biggest", "exact", "truth", "exposed", "wait", "watch"}
_WEAK_FIRST_WORDS = {"so", "and", "but", "because", "then", "well", "like", "um", "uh", "okay", "ok", "right", "anyway", "basically", "literally"}


def score_hook_position(text: str) -> float:
    """Score the opening hook quality of segment text. Returns 0-10."""
    if not text:
        return 3.0
    text_lower = text.strip().lower()
    words = re.findall(r"[a-z0-9']+", text_lower)
    if not words:
        return 3.0
    score = 5.0
    if any(w in _HOOK_WORDS for w in words[:6]):
        score += 2.0
    if "?" in text:
        score += 1.5
    if any(ch.isdigit() for ch in text[:40]):
        score += 0.5
    if "!" in text[:30]:
        score += 0.5
    if words[0] in _WEAK_FIRST_WORDS:
        score -= 2.5
    return round(min(10.0, max(0.0, score)), 2)


# ─── Signal 1: Audio Energy (contrast-based) ─────────────────────────────────

def compute_global_rms_stats(audio_path: str) -> dict:
    """Compute mean, std, and max of RMS energy across the full audio."""
    try:
        y, sr = librosa.load(audio_path)
        rms = librosa.feature.rms(y=y)[0]
        return {
            "mean": float(np.mean(rms)),
            "std":  float(np.std(rms)),
            "max":  float(np.max(rms)),
        }
    except Exception as e:
        logger.warning(f"Global RMS computation failed: {e}")
        return {"mean": 1.0, "std": 0.1, "max": 1.0}


def score_audio_energy(audio_path: str, start: float, end: float, global_rms_stats: dict) -> float:
    """
    Score a segment based on RMS energy CONTRAST vs. the global average.
    Rewards spikes (loud after quiet) and dynamic internal variation.
    Returns 0-10.
    """
    try:
        y, sr = librosa.load(audio_path, offset=start, duration=(end - start))
        rms = librosa.feature.rms(y=y)[0]
        if len(rms) == 0:
            return 5.0
        mean_rms = float(np.mean(rms))
        seg_std   = float(np.std(rms)) if len(rms) > 1 else 0.0

        global_mean = global_rms_stats.get("mean", 1.0)
        global_std  = global_rms_stats.get("std",  0.1)

        if global_mean <= 0:
            return 5.0

        # Z-score: how far above the global mean is this segment
        contrast = (mean_rms - global_mean) / max(global_std, 1e-6)
        # Internal dynamics bonus: lively / energetic segments vary more
        internal_variation = seg_std / max(global_mean, 1e-6)

        score = 5.0 + contrast * 2.0 + min(internal_variation * 1.5, 1.5)
        return round(min(10.0, max(0.0, score)), 2)
    except Exception as e:
        logger.warning(f"Audio energy scoring failed: {e}")
        return 5.0


# ─── Signal 2: Face Presence ──────────────────────────────────────────────────

def score_face_presence(video_path: str, start: float, end: float) -> float:
    """
    Score based on close-up face presence using OpenCV Haar cascade.
    Returns 0-10; a high score means the segment has a prominent reaction face.
    """
    try:
        import cv2
        cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        face_cascade = cv2.CascadeClassifier(cascade_path)
        if face_cascade.empty():
            return 3.0

        cap = cv2.VideoCapture(video_path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        start_frame = int(start * fps)
        end_frame   = int(end   * fps)
        step = max(1, (end_frame - start_frame) // 5)

        face_frames       = 0
        large_face_frames = 0
        total_sampled     = 0

        for frame_num in range(start_frame, end_frame, step):
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_num)
            ret, frame = cap.read()
            if not ret:
                continue
            total_sampled += 1
            h, w = frame.shape[:2]
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4)
            if len(faces) > 0:
                face_frames += 1
                for (fx, fy, fw, fh) in faces:
                    if (fw * fh) / max(w * h, 1) > 0.04:
                        large_face_frames += 1

        cap.release()
        if total_sampled == 0:
            return 3.0

        face_ratio  = face_frames       / total_sampled
        large_ratio = large_face_frames / total_sampled
        return round(min(10.0, max(0.0, face_ratio * 5.0 + large_ratio * 5.0)), 2)
    except Exception as e:
        logger.warning(f"Face detection scoring failed: {e}")
        return 3.0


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
    """Score visual variety using scene cut density. Returns 0-10."""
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
        return round(min(10.0, cuts_per_min), 2)
    except Exception as e:
        logger.warning(f"Visual density scoring failed: {e}")
        return 3.0


# ─── Composite Scorer ─────────────────────────────────────────────────────────

SCORE_WEIGHTS = {
    "llm":           0.50,
    "energy":        0.20,
    "visual":        0.15,
    "hook_position": 0.15,
}


def compute_composite_score(s_llm: float, s_energy: float, s_visual: float, s_hook: float) -> float:
    return round(
        s_llm    * SCORE_WEIGHTS["llm"]           +
        s_energy * SCORE_WEIGHTS["energy"]        +
        s_visual * SCORE_WEIGHTS["visual"]        +
        s_hook   * SCORE_WEIGHTS["hook_position"],
        3
    )


def score_all_segments(
    segments: list,
    audio_path: str,
    video_path: str,
    word_timestamps: list,
) -> list:
    """
    Score all segments and return sorted list with composite scores.
    Each segment dict gets: energy_score, visual_score, hook_score, composite_score
    """
    global_rms_stats = compute_global_rms_stats(audio_path)

    scored = []
    for seg in segments:
        start, end = seg["start"], seg["end"]
        text = seg.get("text", "")

        s_llm    = seg.get("llm_score", 5.0)
        s_energy = score_audio_energy(audio_path, start, end, global_rms_stats)
        s_face   = score_face_presence(video_path, start, end)
        s_density = score_visual_density(video_path, start, end)
        # Combine face presence and scene density into the visual slot
        s_visual = min(10.0, (s_face + s_density) / 2.0)
        s_hook   = score_hook_position(text)

        composite = compute_composite_score(s_llm, s_energy, s_visual, s_hook)

        scored.append({
            **seg,
            "energy_score":    s_energy,
            "visual_score":    s_visual,
            "hook_score":      s_hook,
            "composite_score": composite,
            "score_breakdown": {
                "llm":           s_llm,
                "energy":        s_energy,
                "face":          s_face,
                "scene_density": s_density,
                "visual":        s_visual,
                "hook_position": s_hook,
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
