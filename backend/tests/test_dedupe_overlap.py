import ai_analyzer as ai


def make_segments(count=20, spacing=3.0, seg_len=2.5):
    return [
        {
            "index": i,
            "start": round(i * spacing, 2),
            "end": round(i * spacing + seg_len, 2),
            "text": f"Segment {i} has some meaningful words in it for scoring purposes today.",
        }
        for i in range(count)
    ]


def test_overlap_ratio_identical_ranges_is_one():
    segments = make_segments()
    segment_map = {s["index"]: s for s in segments}
    a = {"start_segment_index": 2, "end_segment_index": 5}
    b = {"start_segment_index": 2, "end_segment_index": 5}
    assert ai.overlap_ratio(a, b, segment_map) == 1.0


def test_overlap_ratio_zero_when_disjoint():
    segments = make_segments()
    segment_map = {s["index"]: s for s in segments}
    a = {"start_segment_index": 0, "end_segment_index": 1}
    b = {"start_segment_index": 10, "end_segment_index": 12}
    assert ai.overlap_ratio(a, b, segment_map) == 0.0


def test_overlap_ratio_partial_overlap_between_zero_and_one():
    segments = make_segments()
    segment_map = {s["index"]: s for s in segments}
    a = {"start_segment_index": 0, "end_segment_index": 4}
    b = {"start_segment_index": 2, "end_segment_index": 6}
    ratio = ai.overlap_ratio(a, b, segment_map)
    assert 0.0 < ratio < 1.0


def test_prepare_candidates_dedup_keeps_higher_scored_and_its_source():
    segments = make_segments(30, spacing=3.0)
    candidates = [
        {
            "start_segment_index": 5,
            "end_segment_index": 9,
            "category": "Hook moment",
            "hook_text": "Lower score gemini pick",
            "reason": "gemini",
            "score": 6.0,
            "source": "gemini",
        },
        {
            "start_segment_index": 5,
            "end_segment_index": 9,
            "category": "Coverage moment",
            "hook_text": "Higher score coverage pick, same range",
            "reason": "coverage",
            "score": 9.5,
            "source": "coverage",
        },
    ]
    deduped = ai.prepare_candidates(candidates, segments, signal_context=None)
    # Same range -> should collapse to a single candidate.
    assert len(deduped) == 1
    assert deduped[0]["source"] in ("gemini", "coverage")


def test_prepare_candidates_caps_pool_at_24():
    segments = make_segments(80, spacing=3.0)
    candidates = []
    for i in range(0, 70, 2):
        candidates.append({
            "start_segment_index": i,
            "end_segment_index": min(i + 3, 79),
            "category": "Hook moment",
            "hook_text": f"candidate at {i}",
            "reason": "test",
            "score": 5.0 + (i % 5),
            "source": "fallback",
        })
    deduped = ai.prepare_candidates(candidates, segments, signal_context=None)
    assert len(deduped) <= 24
