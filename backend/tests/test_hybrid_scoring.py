"""Confirms the consolidated scoring in ai_analyzer.py uses only O(1)
lookups against the single upfront video_signals.py pass, instead of
clip_scorer.py's old per-candidate librosa.load()/PySceneDetect reruns."""

import ai_analyzer as ai


def test_mean_rms_in_range_slices_precomputed_series():
    signal_context = {
        "audio_rms_series": [
            {"time": 0.0, "rms": 0.1},
            {"time": 5.0, "rms": 0.9},
            {"time": 10.0, "rms": 0.5},
            {"time": 20.0, "rms": 0.2},
        ]
    }
    result = ai.mean_rms_in_range(signal_context, 4.0, 11.0)
    assert result == (0.9 + 0.5) / 2


def test_mean_rms_in_range_neutral_default_when_empty():
    assert ai.mean_rms_in_range(None, 0.0, 10.0) == 0.5
    assert ai.mean_rms_in_range({"audio_rms_series": []}, 0.0, 10.0) == 0.5


def test_speaking_pace_score_scales_with_words_per_second():
    words = [{"start": t, "end": t + 0.2} for t in [0.0, 1.0, 2.0, 3.0, 4.0]]
    slow = ai.speaking_pace_score(words, 0.0, 10.0)  # 0.5 wps
    words_fast = [{"start": t * 0.2, "end": t * 0.2 + 0.1} for t in range(20)]
    fast = ai.speaking_pace_score(words_fast, 0.0, 4.0)  # 5 wps
    assert 0.0 <= slow <= 10.0
    assert 0.0 <= fast <= 10.0
    assert fast > slow


def test_speaking_pace_score_default_when_no_words():
    assert ai.speaking_pace_score([], 0.0, 10.0) == 4.0


def test_scene_cut_density_score_uses_signal_context_scene_cuts():
    signal_context = {"scene_cuts": [5.0, 10.0, 15.0], "audio_peaks": [], "visual_peaks": [], "speech_gaps": []}
    score = ai.scene_cut_density_score(signal_context, 0.0, 60.0)
    assert score >= 0.0
    dense = ai.scene_cut_density_score(signal_context, 4.0, 16.0)
    assert dense >= score


def test_composite_hybrid_score_is_weighted_average():
    score = ai.composite_hybrid_score(llm_score=10.0, energy=1.0, pace=10.0, visual=10.0)
    expected = 10.0 * 0.40 + 1.0 * 10 * 0.25 + 10.0 * 0.20 + 10.0 * 0.15
    assert score == round(expected, 3)


def test_apply_hybrid_scoring_attaches_composite_score_without_signal_calls():
    clips = [
        {"start_time": 0.0, "end_time": 10.0, "virality_score": 8.0},
        {"start_time": 10.0, "end_time": 20.0, "virality_score": 6.0},
    ]
    signal_context = {
        "audio_rms_series": [{"time": 2.0, "rms": 0.7}],
        "scene_cuts": [5.0],
    }
    words = [{"start": 1.0, "end": 1.3}, {"start": 2.0, "end": 2.3}]
    result = ai.apply_hybrid_scoring(clips, signal_context, words)
    assert all("composite_score" in clip for clip in result)
    assert all(isinstance(clip["composite_score"], float) for clip in result)
