import math
from statistics import mean

try:
    import cv2
except ImportError:
    cv2 = None

try:
    import librosa
    import numpy as np
except ImportError:
    librosa = None
    np = None

try:
    from scenedetect import SceneManager, open_video
    from scenedetect.detectors import AdaptiveDetector, ContentDetector
except ImportError:
    SceneManager = None
    open_video = None
    AdaptiveDetector = None
    ContentDetector = None


def check_dependencies() -> list[str]:
    """Return names of optional CV/audio libraries that failed to import.

    video_signals is relied on for every processing job's multimodal
    signals (scene cuts, visual peaks, audio peaks); if these are missing,
    every job silently degrades to transcript-only heuristics with no
    visible warning. Callers should treat a non-empty result as fatal at
    startup rather than letting jobs quietly run degraded.
    """
    missing = []
    if cv2 is None:
        missing.append("opencv-python (cv2)")
    if librosa is None:
        missing.append("librosa")
    if SceneManager is None:
        missing.append("scenedetect")
    return missing


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(value, high))


def round_time(value: float) -> float:
    return round(float(value), 2)


def normalize_series(values: list[float]) -> list[float]:
    if not values:
        return []
    lo = min(values)
    hi = max(values)
    if math.isclose(lo, hi):
        return [0.0 for _ in values]
    return [(value - lo) / (hi - lo) for value in values]


def dedupe_times(values: list[float], min_gap: float = 0.6) -> list[float]:
    out = []
    for value in sorted(round_time(v) for v in values):
        if not out or abs(value - out[-1]) >= min_gap:
            out.append(value)
    return out


def pick_peaks(points: list[dict], key: str = "score", max_items: int = 20, min_gap: float = 2.5) -> list[dict]:
    if not points:
        return []
    sorted_points = sorted(points, key=lambda item: item.get(key, 0.0), reverse=True)
    chosen = []
    for point in sorted_points:
        time = point.get("time", 0.0)
        if any(abs(time - existing.get("time", 0.0)) < min_gap for existing in chosen):
            continue
        chosen.append(point)
        if len(chosen) >= max_items:
            break
    return sorted(chosen, key=lambda item: item.get("time", 0.0))


def build_speech_gaps(words: list[dict], min_gap: float = 0.45) -> list[dict]:
    gaps = []
    cleaned = [word for word in (words or []) if word.get("end") is not None and word.get("start") is not None]
    for previous, current in zip(cleaned, cleaned[1:]):
        start = float(previous["end"])
        end = float(current["start"])
        duration = end - start
        if duration >= min_gap:
            gaps.append({
                "start": round_time(start),
                "end": round_time(end),
                "duration": round_time(duration),
            })
    return gaps


def detect_scene_cuts(file_path: str, duration: float) -> tuple[list[float], list[str]]:
    warnings = []
    if not all([SceneManager, open_video, ContentDetector, AdaptiveDetector]):
        return [], ["PySceneDetect not installed; scene-boundary refinement disabled."]

    try:
        video = open_video(file_path)
        manager = SceneManager()
        manager.add_detector(ContentDetector(threshold=25.0, min_scene_len=15))
        manager.add_detector(AdaptiveDetector(adaptive_threshold=3.0, min_scene_len=15, min_content_val=14.0))
        manager.detect_scenes(video)
        scene_list = manager.get_scene_list()
        cuts = []
        for _, scene_end in scene_list[:-1]:
            seconds = round_time(scene_end.get_seconds())
            if 0.15 < seconds < max(duration - 0.15, 0.15):
                cuts.append(seconds)
        return dedupe_times(cuts), warnings
    except Exception as exc:
        warnings.append(f"PySceneDetect analysis failed: {exc}")
        return [], warnings


def analyze_visual_peaks(file_path: str, duration: float) -> tuple[list[dict], list[str]]:
    warnings = []
    if cv2 is None or np is None:
        return [], ["OpenCV not installed; visual-change refinement disabled."]

    cap = cv2.VideoCapture(file_path)
    if not cap.isOpened():
        return [], ["OpenCV could not open video for visual analysis."]

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    sample_every = max(1, int(round(fps * 0.75)))
    frame_index = 0
    prev_gray = None
    prev_hist = None
    points = []

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if frame_index % sample_every != 0:
                frame_index += 1
                continue

            resized = cv2.resize(frame, (192, 108))
            gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
            hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
            hist = cv2.calcHist([hsv], [0, 1], None, [24, 24], [0, 180, 0, 256])
            hist = cv2.normalize(hist, hist).flatten()

            if prev_gray is not None and prev_hist is not None:
                flow = cv2.calcOpticalFlowFarneback(prev_gray, gray, None, 0.5, 2, 15, 3, 5, 1.2, 0)
                magnitude = float(np.linalg.norm(flow, axis=2).mean())
                histogram_delta = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA))
                time = round_time(frame_index / fps)
                points.append({
                    "time": time,
                    "motion": magnitude,
                    "histogram_delta": histogram_delta,
                })

            prev_gray = gray
            prev_hist = hist
            frame_index += 1
    except Exception as exc:
        warnings.append(f"OpenCV visual analysis failed: {exc}")
        return [], warnings
    finally:
        cap.release()

    if not points:
        return [], warnings

    motion_norm = normalize_series([point["motion"] for point in points])
    hist_norm = normalize_series([point["histogram_delta"] for point in points])
    enriched = []
    for point, motion_score, hist_score in zip(points, motion_norm, hist_norm):
        score = (motion_score * 0.58) + (hist_score * 0.42)
        if score < 0.42:
            continue
        enriched.append({
            "time": point["time"],
            "score": round(score, 4),
            "motion": round(point["motion"], 4),
            "histogram_delta": round(point["histogram_delta"], 4),
        })
    return pick_peaks(enriched, max_items=max(10, min(24, int(duration // 20) + 8))), warnings


def analyze_audio_peaks(file_path: str, duration: float) -> tuple[list[dict], list[dict], list[str]]:
    """Returns (picked_peaks, raw_rms_series, warnings). raw_rms_series is the
    full normalized RMS-energy-over-time series (not just picked peaks), so
    downstream per-candidate energy scoring can slice it in O(1) instead of
    re-loading and re-analyzing audio for every candidate clip."""
    warnings = []
    if librosa is None or np is None:
        return [], [], ["librosa not installed; audio-activity refinement disabled."]

    try:
        y, sr = librosa.load(file_path, sr=16000, mono=True)
        if y.size == 0:
            return [], [], warnings

        hop_length = 512
        rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_length)[0]
        zcr = librosa.feature.zero_crossing_rate(y, frame_length=2048, hop_length=hop_length)[0]
        onset = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop_length)
        times = librosa.times_like(rms, sr=sr, hop_length=hop_length)

        rms_norm = normalize_series(rms.tolist())
        onset_norm = normalize_series(onset.tolist())
        zcr_norm = normalize_series(zcr.tolist())

        raw_series = [
            {"time": round_time(time), "rms": round(float(energy_score), 4)}
            for time, energy_score in zip(times, rms_norm)
            if 0.0 <= time <= duration
        ]

        points = []
        for time, energy_score, onset_score, zcr_score in zip(times, rms_norm, onset_norm, zcr_norm):
            time = round_time(time)
            if not 0.0 <= time <= duration:
                continue
            score = (energy_score * 0.52) + (onset_score * 0.33) + (zcr_score * 0.15)
            if score < 0.45:
                continue
            points.append({
                "time": time,
                "score": round(score, 4),
                "rms": round(float(energy_score), 4),
                "onset": round(float(onset_score), 4),
                "zcr": round(float(zcr_score), 4),
            })

        return pick_peaks(points, max_items=max(12, min(28, int(duration // 18) + 10))), raw_series, warnings
    except Exception as exc:
        warnings.append(f"librosa audio analysis failed: {exc}")
        return [], [], warnings


def nearest_distance(times: list[float], target: float) -> float | None:
    if not times:
        return None
    return min(abs(value - target) for value in times)


def summarize_signal_window(start_time: float, end_time: float, signal_context: dict | None) -> dict:
    signal_context = signal_context or {}
    scene_cuts = signal_context.get("scene_cuts", [])
    audio_peaks = signal_context.get("audio_peaks", [])
    visual_peaks = signal_context.get("visual_peaks", [])
    speech_gaps = signal_context.get("speech_gaps", [])

    in_audio = [peak for peak in audio_peaks if start_time <= peak.get("time", 0.0) <= end_time]
    in_visual = [peak for peak in visual_peaks if start_time <= peak.get("time", 0.0) <= end_time]
    in_scenes = [time for time in scene_cuts if start_time <= time <= end_time]

    pause_near_start = any(abs(gap["end"] - start_time) <= 0.8 for gap in speech_gaps)
    pause_near_end = any(abs(gap["start"] - end_time) <= 1.0 for gap in speech_gaps)

    return {
        "scene_cuts_in_range": len(in_scenes),
        "audio_peaks_in_range": len(in_audio),
        "visual_peaks_in_range": len(in_visual),
        "nearest_scene_cut_to_start": nearest_distance(scene_cuts, start_time),
        "nearest_scene_cut_to_end": nearest_distance(scene_cuts, end_time),
        "pause_near_start": pause_near_start,
        "pause_near_end": pause_near_end,
        "mean_audio_peak_score": round(mean([peak.get("score", 0.0) for peak in in_audio]), 4) if in_audio else 0.0,
        "mean_visual_peak_score": round(mean([peak.get("score", 0.0) for peak in in_visual]), 4) if in_visual else 0.0,
    }


def analyze_video_signals(file_path: str, duration: float, words: list[dict] | None = None) -> dict:
    scene_cuts, scene_warnings = detect_scene_cuts(file_path, duration)
    visual_peaks, visual_warnings = analyze_visual_peaks(file_path, duration)
    audio_peaks, audio_rms_series, audio_warnings = analyze_audio_peaks(file_path, duration)
    speech_gaps = build_speech_gaps(words or [])

    return {
        "scene_cuts": scene_cuts,
        "visual_peaks": visual_peaks,
        "audio_peaks": audio_peaks,
        "audio_rms_series": audio_rms_series,
        "speech_gaps": speech_gaps,
        "words": words or [],
        "warnings": scene_warnings + visual_warnings + audio_warnings,
        "available": {
            "scenedetect": bool(SceneManager and open_video and ContentDetector and AdaptiveDetector),
            "opencv": bool(cv2 is not None and np is not None),
            "librosa": bool(librosa is not None and np is not None),
        },
    }
