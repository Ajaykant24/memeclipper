"""Regression tests for the candidate-gating redesign: coverage/fallback
heuristics must only fire when Gemini's real picks are missing or
insufficient, never as an unconditional addition to every run's ranked pool
(the root cause of "random clips" — see ai_analyzer.analyze_video)."""

import ai_analyzer as ai


class DummyModel:
    pass


def make_segments(count=40, spacing=3.0, seg_len=2.5):
    return [
        {
            "index": i,
            "start": round(i * spacing, 2),
            "end": round(i * spacing + seg_len, 2),
            "text": f"segment {i} words about a topic here",
        }
        for i in range(count)
    ]


def make_raw_segments(count, spacing=3.0, seg_len=2.5):
    return [
        {
            "start": i * spacing,
            "end": i * spacing + seg_len,
            "text": f"Segment number {i} talks about something interesting and important right now.",
        }
        for i in range(count)
    ]


def test_find_uncovered_buckets_marks_only_real_gaps():
    segments = make_segments(40, spacing=3.0)
    duration = 120.0
    gemini_candidates = [
        {"start_segment_index": 2, "end_segment_index": 5, "source": "gemini"},
        {"start_segment_index": 20, "end_segment_index": 23, "source": "gemini"},
    ]
    uncovered = ai.find_uncovered_buckets(gemini_candidates, segments, duration, bucket_count=8)
    assert 0 not in uncovered
    assert 4 not in uncovered
    assert len(uncovered) > 0


def test_find_uncovered_buckets_all_uncovered_when_no_candidates():
    segments = make_segments(40, spacing=3.0)
    duration = 120.0
    uncovered = ai.find_uncovered_buckets([], segments, duration, bucket_count=8)
    assert uncovered == list(range(8))


def test_build_coverage_candidates_respects_allowed_buckets():
    segments = make_segments(40, spacing=3.0)
    duration = 120.0
    restricted = ai.build_coverage_candidates(segments, duration, allowed_bucket_indices={1, 2})
    unrestricted = ai.build_coverage_candidates(segments, duration)
    assert len(restricted) <= 2
    assert len(restricted) < len(unrestricted)
    for candidate in restricted:
        assert candidate["source"] == "coverage"


def test_build_coverage_candidates_empty_allowed_set_yields_nothing():
    segments = make_segments(40, spacing=3.0)
    duration = 120.0
    assert ai.build_coverage_candidates(segments, duration, allowed_bucket_indices=set()) == []


def test_build_fallback_candidates_respects_allowed_ranges():
    segments = make_segments(40, spacing=3.0)
    all_candidates = ai.build_fallback_candidates(segments)
    restricted = ai.build_fallback_candidates(segments, allowed_ranges=[(0.0, 15.0)])
    assert len(restricted) < len(all_candidates)
    assert len(restricted) > 0
    for candidate in restricted:
        source = candidate["source"]
        assert source == "fallback"


def test_candidate_builders_tag_their_source():
    segments = make_segments(20, spacing=3.0)
    assert all(c["source"] == "coverage" for c in ai.build_coverage_candidates(segments, 60.0))
    assert all(c["source"] == "fallback" for c in ai.build_fallback_candidates(segments))


def test_analyze_video_gemini_success_dominates_pool_no_warning(monkeypatch):
    """The core regression test for the bug: when Gemini genuinely produces
    enough good candidates spread across the video, coverage/fallback noise
    must not dominate — AI picks should be the majority of the final clips,
    and no insufficiency warning should fire."""
    monkeypatch.setattr(ai, "configure_model", lambda: (DummyModel(), None))

    def fake_chunk_candidates(model, chunk, context, source_metadata):
        n = len(chunk)
        candidates = []
        for pos in (2, n - 5):
            if pos < 0 or pos + 3 >= n:
                continue
            candidates.append({
                "start_segment_index": chunk[pos]["index"],
                "end_segment_index": chunk[pos + 3]["index"],
                "category": "Hook moment",
                "hook_text": "This is huge and shocking",
                "reason": "test candidate",
                "score": 9.0,
                "source": "gemini",
            })
        return candidates

    monkeypatch.setattr(ai, "analyze_chunk_candidates", fake_chunk_candidates)

    raw_segments = make_raw_segments(100, spacing=3.0)
    duration = 300.0
    result = ai.analyze_video("full transcript text " * 50, raw_segments, duration)

    assert result["success"] is True
    data = result["data"]
    assert data.get("selection_warning") is None

    summary = data["selection_source_summary"]
    assert summary["gemini"] > 0
    # The whole point of the fix: AI picks must outnumber heuristic filler,
    # not be drowned out by it.
    assert summary["gemini"] > summary["coverage"] + summary["fallback"]


def test_analyze_video_gemini_entirely_fails_falls_back_with_warning(monkeypatch):
    monkeypatch.setattr(ai, "configure_model", lambda: (DummyModel(), None))

    def failing_chunk_candidates(model, chunk, context, source_metadata):
        raise RuntimeError("gemini unavailable")

    monkeypatch.setattr(ai, "analyze_chunk_candidates", failing_chunk_candidates)

    raw_segments = make_raw_segments(60, spacing=3.0)
    duration = 180.0
    result = ai.analyze_video("full transcript text " * 50, raw_segments, duration)

    assert result["success"] is True
    data = result["data"]
    assert data.get("selection_warning")
    assert "fallback" in data["selection_warning"].lower() or "coverage" in data["selection_warning"].lower()

    summary = data["selection_source_summary"]
    assert summary["gemini"] == 0
    assert summary["coverage"] + summary["fallback"] > 0
    assert len(data["clips"]) > 0


def test_analyze_video_sparse_gemini_triggers_scoped_topup(monkeypatch):
    """When Gemini finds real candidates but not enough to hit the video's
    target clip count, top-up should fire (with a warning explaining why) —
    but should not have fired at all if Gemini had already found enough."""
    monkeypatch.setattr(ai, "configure_model", lambda: (DummyModel(), None))

    def sparse_chunk_candidates(model, chunk, context, source_metadata):
        # Only ever return a single, narrow candidate near the start of the
        # video's first chunk.
        if chunk[0]["index"] != 0:
            return []
        return [{
            "start_segment_index": chunk[2]["index"],
            "end_segment_index": chunk[5]["index"],
            "category": "Hook moment",
            "hook_text": "Only one real moment here",
            "reason": "sparse test candidate",
            "score": 8.5,
            "source": "gemini",
        }]

    monkeypatch.setattr(ai, "analyze_chunk_candidates", sparse_chunk_candidates)

    raw_segments = make_raw_segments(90, spacing=3.0)
    duration = 270.0
    result = ai.analyze_video("full transcript text " * 50, raw_segments, duration)

    assert result["success"] is True
    data = result["data"]
    summary = data["selection_source_summary"]
    assert summary["gemini"] == 1
    # Insufficient overall -> top-up must have fired somewhere.
    assert summary["coverage"] + summary["fallback"] > 0
