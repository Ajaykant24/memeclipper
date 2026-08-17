"""Pins down the boundary-snapping logic that was already correct before
this rebuild (choose_best_time / refine_clip_times / trim_bounds) so future
changes to the candidate-generation pipeline can't silently regress it."""

import ai_analyzer as ai


def make_segments(count=30, spacing=3.0, seg_len=2.5):
    return [
        {
            "index": i,
            "start": round(i * spacing, 2),
            "end": round(i * spacing + seg_len, 2),
            "text": f"Segment {i} has a reasonably long sentence of text in it for testing.",
        }
        for i in range(count)
    ]


def test_trim_bounds_enforces_min_and_max_duration():
    segments = make_segments(40, spacing=3.0, seg_len=2.5)
    start_pos, end_pos = ai.trim_bounds(10, 10, segments)
    duration = segments[end_pos]["end"] - segments[start_pos]["start"]
    assert ai.MIN_CLIP_SECONDS <= duration <= ai.MAX_CLIP_SECONDS


def test_trim_bounds_shrinks_overlong_range():
    segments = make_segments(60, spacing=3.0, seg_len=2.5)
    start_pos, end_pos = ai.trim_bounds(0, 59, segments)
    duration = segments[end_pos]["end"] - segments[start_pos]["start"]
    assert duration <= ai.MAX_CLIP_SECONDS


def test_choose_best_time_prefers_pause_over_original_when_close():
    result = ai.choose_best_time(
        10.0,
        [(10.0, "original"), (9.6, "pause"), (9.8, "sentence"), (9.0, "scene")],
        "start",
        0.0,
        20.0,
    )
    assert result == 9.6


def test_choose_best_time_prefers_sentence_over_scene_when_pause_absent():
    result = ai.choose_best_time(
        10.0,
        [(10.0, "original"), (9.8, "sentence"), (9.0, "scene")],
        "start",
        0.0,
        20.0,
    )
    assert result == 9.8


def test_choose_best_time_end_direction_prefers_pause():
    result = ai.choose_best_time(
        20.0,
        [(20.0, "original"), (20.4, "pause"), (20.2, "sentence"), (21.0, "scene")],
        "end",
        0.0,
        30.0,
    )
    assert result == 20.4


def test_choose_best_time_falls_back_to_original_when_alone():
    result = ai.choose_best_time(15.0, [(15.0, "original")], "start", 0.0, 20.0)
    assert result == 15.0


def test_choose_best_time_falls_back_to_clamped_target_when_no_candidates():
    result = ai.choose_best_time(15.0, [(None, "pause")], "start", 0.0, 20.0)
    assert result == 15.0


def test_refine_clip_times_stays_within_bounds_and_min_duration():
    signal_context = {
        "words": [],
        "speech_gaps": [{"start": 9.4, "end": 9.7, "duration": 0.3}],
        "scene_cuts": [30.0],
    }
    start, end = ai.refine_clip_times(10.0, 25.0, signal_context, duration=120.0)
    assert 0.0 <= start < end <= 120.0
    assert end - start >= ai.MIN_CLIP_SECONDS - 0.5  # small tolerance for snapping
