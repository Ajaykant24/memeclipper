import json
import os
import re

from video_signals import summarize_signal_window

try:
    from google import genai
    from google.genai import types as genai_types
except ImportError:
    genai = None
    genai_types = None

MODEL_NAME = "gemini-2.5-flash"
MIN_CLIP_SECONDS = 7.0
MAX_CLIP_SECONDS = 90.0
TARGET_MIN_CLIPS = 5
TARGET_MAX_CLIPS = 25          # raised: Gemini can find many more on long videos
MAX_SEGMENTS_PER_CHUNK = 50   # slightly larger chunks for better context
CHUNK_OVERLAP = 10            # more overlap so moments near chunk edges aren't missed
MAX_CONTEXT_SEGMENTS = 60
MAX_REFINEMENT_CANDIDATES = 20  # refine more candidates

EMOJI_MAP = {
    "shock": ["😱", "😳", "💥"],
    "funny": ["😂", "🤣", "😭"],
    "inspiring": ["🚀", "💯", "✨"],
    "surprising": ["👀", "😮", "🔔"],
    "emotional": ["🥺", "💛", "🙏"],
    "exciting": ["🔥", "⚡", "🎯"],
}

EMOTION_KEYWORDS = {
    "shock": {"crazy", "insane", "wild", "never", "unbelievable", "shocking", "secret", "suddenly", "boom", "exposed", "risk", "warning"},
    "funny": {"funny", "laugh", "laughed", "hilarious", "joke", "ridiculous", "awkward", "meme", "comedy", "lol"},
    "inspiring": {"learn", "lesson", "growth", "build", "dream", "future", "improve", "win", "success", "breakthrough", "motivation", "opportunity"},
    "surprising": {"why", "how", "what", "unexpected", "surprise", "sudden", "reveal", "truth", "actually", "turns"},
    "emotional": {"love", "heart", "family", "pain", "cry", "cried", "hope", "fear", "loss", "trust", "struggle", "life"},
}

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "has", "have",
    "if", "in", "into", "is", "it", "of", "on", "or", "that", "the", "their", "this",
    "to", "was", "we", "with", "you", "your",
}

WEAK_START_PATTERNS = (
    "so", "and", "but", "because", "then", "well", "like", "you know",
    "i mean", "okay", "ok", "right", "anyway", "basically", "literally",
)

WEAK_END_PATTERNS = (
    "and", "but", "so", "because", "if", "when", "then", "like", "which",
    "that", "to", "for", "with", "or",
)

STRONG_START_PATTERNS = (
    "this is", "here is", "that's why", "that is why", "the truth is",
    "i was", "we were", "you won't", "watch this", "listen to this",
    "the craziest", "the biggest", "the reason", "what happened", "let me show you",
)


def configure_model():
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None, "Gemini API key is missing. Set GEMINI_API_KEY in .env. Using fallback analysis."
    if genai is None:
        return None, "google-genai is not installed. Run: pip install google-genai. Using fallback analysis."
    client = genai.Client(api_key=api_key)
    return client, None


def clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())


def safe_float(value, default=0.0):
    try:
        return float(value)
    except Exception:
        return default


def safe_int(value, default=0):
    try:
        return int(value)
    except Exception:
        return default


def clamp(value, low, high):
    return max(low, min(value, high))


def tokenize(text: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9']+", clean_text(text).lower())


def detect_emotion(text: str) -> str:
    words = set(tokenize(text))
    best, score = "surprising", -1
    for emotion, keywords in EMOTION_KEYWORDS.items():
        current = len(words & keywords)
        if current > score:
            best, score = emotion, current
    return best


def score_text(text: str) -> float:
    words = tokenize(text)
    score = 5.4 + min(len(words) / 18, 1.7)
    score += min(text.count("!"), 2) * 0.25
    score += min(text.count("?"), 2) * 0.25
    score += min(len(re.findall(r"\d+", text)), 2) * 0.2
    for keywords in EMOTION_KEYWORDS.values():
        score += min(len(set(words) & keywords), 4) * 0.32
    return score


def unique_lines(lines: list[str]) -> list[str]:
    seen, out = set(), []
    for line in lines:
        value = clean_text(line)
        if value and value.lower() not in seen:
            seen.add(value.lower())
            out.append(value)
    return out


def extract_json(text: str) -> str:
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0]
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0]
    return text.strip()


def call_json_model(model, prompt: str) -> dict:
    response = model.models.generate_content(
        model=MODEL_NAME,
        contents=prompt,
        config=genai_types.GenerateContentConfig(
            max_output_tokens=4096,
            temperature=0.4,
        ),
    )
    return json.loads(extract_json(response.text))


def enrich_segments(segments: list[dict]) -> list[dict]:
    out = []
    for idx, segment in enumerate(segments or []):
        text = clean_text(segment.get("text", ""))
        if not text:
            continue
        start = round(safe_float(segment.get("start")), 2)
        end = round(max(start, safe_float(segment.get("end"), start)), 2)
        out.append({"index": idx, "start": start, "end": end, "text": text})
    return out


def summarize_segments(segments: list[dict]) -> str:
    return "\n".join(f'[{s["index"]}] {s["start"]:.2f}-{s["end"]:.2f}: {s["text"]}' for s in segments)


def context_sample(segments: list[dict]) -> list[dict]:
    if len(segments) <= MAX_CONTEXT_SEGMENTS:
        return segments
    parts = segments[:16] + segments[max(0, len(segments) // 2 - 8):max(0, len(segments) // 2 - 8) + 16] + segments[-16:]
    seen, out = set(), []
    for seg in parts:
        if seg["index"] not in seen:
            seen.add(seg["index"])
            out.append(seg)
    return out


def chunk_segments(segments: list[dict]) -> list[list[dict]]:
    if not segments:
        return []
    chunks = []
    start = 0
    step = max(1, MAX_SEGMENTS_PER_CHUNK - CHUNK_OVERLAP)
    while start < len(segments):
        chunk = segments[start:start + MAX_SEGMENTS_PER_CHUNK]
        if chunk:
            chunks.append(chunk)
        if start + MAX_SEGMENTS_PER_CHUNK >= len(segments):
            break
        start += step
    return chunks


def target_clip_range(duration: float) -> tuple[int, int]:
    """Scale clip count with video length. More content = more clips."""
    if duration <= 120:           # under 2 min
        return 3, 5
    if duration <= 300:           # 2-5 min
        return 4, 7
    if duration <= 600:           # 5-10 min
        return 6, 10
    if duration <= 1200:          # 10-20 min
        return 8, 14
    if duration <= 2400:          # 20-40 min
        return 10, 18
    if duration <= 4800:          # 40-80 min
        return 12, 22
    return 15, TARGET_MAX_CLIPS   # 80+ min: up to 25 clips


def max_refinement_candidates(duration: float) -> int:
    """Refine more candidates for longer videos."""
    if duration <= 180:
        return 10
    if duration <= 600:
        return 14
    if duration <= 1200:
        return 18
    if duration <= 2400:
        return 22
    return MAX_REFINEMENT_CANDIDATES


def make_source_metadata(source_metadata: dict | None) -> dict:
    raw = source_metadata or {}
    return {
        "title": clean_text(str(raw.get("title", ""))),
        "platform": clean_text(str(raw.get("platform", ""))),
        "uploader": clean_text(str(raw.get("uploader", ""))),
    }


def segment_pos(segments: list[dict], segment_index: int) -> int | None:
    for pos, segment in enumerate(segments):
        if segment["index"] == segment_index:
            return pos
    return None


def clip_text(segments: list[dict], start_pos: int, end_pos: int) -> str:
    return clean_text(" ".join(segment["text"] for segment in segments[start_pos:end_pos + 1]))


def choose_hook_text(text: str) -> str:
    text = clean_text(text)
    if not text:
        return "Watch this."
    sentence = re.split(r"(?<=[.!?])\s+", text)[0]
    words = sentence.split()
    if len(words) > 14:
        sentence = " ".join(words[:14]).rstrip(",;:-") + "..."
    return sentence


def has_terminal_punctuation(text: str) -> bool:
    text = clean_text(text)
    return bool(text) and text[-1] in ".?!\"'"


def looks_like_weak_start(text: str) -> bool:
    text = clean_text(text).lower()
    return any(text.startswith(pattern + " ") or text == pattern for pattern in WEAK_START_PATTERNS)


def looks_like_strong_start(text: str) -> bool:
    text = clean_text(text).lower()
    if any(text.startswith(pattern + " ") or text == pattern for pattern in STRONG_START_PATTERNS):
        return True
    words = tokenize(text)
    return bool(words) and any(word in {"why", "how", "what", "never", "crazy", "secret", "biggest"} for word in words[:4])


def looks_like_cutoff_ending(text: str) -> bool:
    text = clean_text(text).lower().rstrip(",;:-")
    if not text:
        return True
    if has_terminal_punctuation(text):
        return False
    last_word = text.split()[-1] if text.split() else ""
    return last_word in WEAK_END_PATTERNS


def hook_strength(text: str) -> float:
    text = clean_text(text)
    if not text:
        return 0.0
    score = score_text(text)
    words = tokenize(text)
    if any(word in {"why", "how", "what", "secret", "never", "crazy", "biggest", "exact"} for word in words[:8]):
        score += 1.1
    if "?" in text:
        score += 0.7
    if any(ch.isdigit() for ch in text):
        score += 0.3
    if looks_like_strong_start(text):
        score += 1.0
    if looks_like_weak_start(text):
        score -= 1.4
    return score


def ending_strength(text: str) -> float:
    text = clean_text(text)
    if not text:
        return -10.0
    score = score_text(text) * 0.45
    if has_terminal_punctuation(text):
        score += 1.4
    if looks_like_cutoff_ending(text):
        score -= 1.4
    if any(word in {"so", "therefore", "finally", "instead", "that", "why"} for word in tokenize(text)[-4:]):
        score += 0.4
    return score


def duration_shape_score(duration: float, opening_text: str, closing_text: str) -> float:
    if duration < MIN_CLIP_SECONDS or duration > MAX_CLIP_SECONDS:
        return -10.0

    hook = hook_strength(opening_text)
    payoff = ending_strength(closing_text)

    if duration <= 10:
        return 0.15 + min(max((hook - 6.2) * 0.18, -0.4), 0.95) + min(max((payoff - 4.8) * 0.12, -0.3), 0.55)
    if duration <= 16:
        return 0.55 + min(max((hook - 6.0) * 0.12, -0.35), 0.55)
    if duration <= 28:
        return 0.48
    if duration <= 45:
        return 0.35
    if duration <= 65:
        return 0.18
    if duration <= 80:
        return 0.04
    return -0.08


def candidate_duration_penalty(duration: float) -> float:
    penalty = 0.0
    if duration < 9:
        penalty += (9 - duration) * 0.03
    if duration > 78:
        penalty += (duration - 78) * 0.015
    return penalty


def optimize_bounds(start_pos: int, end_pos: int, segments: list[dict], signal_context: dict | None = None) -> tuple[int, int]:
    start_pos, end_pos = trim_bounds(start_pos, end_pos, segments)
    if not segments:
        return start_pos, end_pos

    best_pair = (start_pos, end_pos)
    best_score = float("-inf")
    min_start = max(0, start_pos - 3)
    max_start = min(end_pos, start_pos + 3)
    min_end = max(start_pos, end_pos - 3)
    max_end = min(len(segments) - 1, end_pos + 3)

    for candidate_start in range(min_start, max_start + 1):
        for candidate_end in range(max(candidate_start, min_end), max_end + 1):
            duration = segments[candidate_end]["end"] - segments[candidate_start]["start"]
            if duration < MIN_CLIP_SECONDS or duration > MAX_CLIP_SECONDS:
                continue
            opening_text = clip_text(segments, candidate_start, min(candidate_end, candidate_start + 2))
            closing_text = clip_text(segments, max(candidate_start, candidate_end - 2), candidate_end)
            full_text = clip_text(segments, candidate_start, candidate_end)
            start_time = segments[candidate_start]["start"]
            end_time = segments[candidate_end]["end"]
            signal_bonus = range_signal_score(start_time, end_time, signal_context)
            score = hook_strength(opening_text) * 1.2
            score += ending_strength(closing_text) * 1.0
            score += score_text(full_text) * 0.25
            score += signal_bonus
            score += duration_shape_score(duration, opening_text, closing_text)
            score -= candidate_duration_penalty(duration)
            if looks_like_strong_start(opening_text):
                score += 0.9
            if looks_like_weak_start(opening_text):
                score -= 0.9
            if looks_like_cutoff_ending(closing_text):
                score -= 0.9
            if has_terminal_punctuation(closing_text):
                score += 0.6
            if score > best_score:
                best_pair = (candidate_start, candidate_end)
                best_score = score

    return trim_bounds(best_pair[0], best_pair[1], segments)


def trim_bounds(start_pos: int, end_pos: int, segments: list[dict]) -> tuple[int, int]:
    start_pos = clamp(start_pos, 0, len(segments) - 1)
    end_pos = clamp(end_pos, start_pos, len(segments) - 1)
    while segments[end_pos]["end"] - segments[start_pos]["start"] < MIN_CLIP_SECONDS:
        expanded = False
        if start_pos > 0:
            start_pos -= 1
            expanded = True
        if segments[end_pos]["end"] - segments[start_pos]["start"] >= MIN_CLIP_SECONDS:
            break
        if end_pos < len(segments) - 1:
            end_pos += 1
            expanded = True
        if not expanded:
            break
    while start_pos < end_pos and segments[start_pos]["end"] - segments[start_pos]["start"] < 0.35:
        start_pos += 1
    while end_pos > start_pos and segments[end_pos]["end"] - segments[end_pos]["start"] < 0.35:
        end_pos -= 1
    while segments[end_pos]["end"] - segments[start_pos]["start"] > MAX_CLIP_SECONDS and end_pos > start_pos:
        end_pos -= 1
    return start_pos, end_pos


CONTEXT_PROMPT = """You are preparing context for an accurate clip-extraction system.

Video title: {title}
Platform: {platform}
Uploader: {uploader}
Duration: {duration} seconds

Transcript sample:
{segments}

Return ONLY valid JSON:
{{
  "source_name": "name of show, channel, or source",
  "source_type": "show/podcast/movie/sports/vlog/stream/interview/commentary/other",
  "characters": ["people or characters"],
  "main_topics": ["main topics"],
  "overall_tone": "funny/emotional/educational/controversial/inspiring/unhinged/dramatic",
  "cultural_context": "short note on why clips could resonate",
  "target_audience": "who would watch this"
}}
"""


CANDIDATE_PROMPT = """You are a viral short-form clip editor. Find every powerful, standalone clip moment in this chunk.

Video context
- Source: {source_name} ({source_type})
- Speakers: {characters}
- Topics: {topics}
- Tone: {tone}
- Title: {title}
- Platform: {platform}
- Uploader: {uploader}
- Multimodal signals: {signal_summary}

CRITICAL RULES — read carefully:
1. Find ALL strong moments, not just the top one. Be generous — it is better to return 10 good candidates than 3 perfect ones.
2. Every clip must hook the viewer in the FIRST 2 SECONDS. If it doesn't hook immediately, skip it.
3. Prefer: shocking reveals, counter-intuitive statements, emotional confessions, strong hot takes, punchlines, dramatic turns, clear lessons with payoffs.
4. Each clip MUST stand completely alone — no context from before or after needed.
5. Clip length: 7 to 90 seconds. Prefer 15-45 seconds for maximum virality.
6. Start boundary: must be a natural speech start — after a pause, at the start of a sentence, never mid-word or mid-idea.
7. End boundary: must land AFTER the payoff fully resolves — never cut off mid-sentence.
8. Use EXACT segment indexes from the transcript below. Do NOT invent indexes.
9. Avoid clips that overlap more than 20% with another candidate you already listed.
10. For long chunks, find at least 5-8 candidates. Do not be stingy.

Chunk transcript (format: [index] start-end: text):
{segments}

Return ONLY valid JSON — no markdown, no explanation:
{{
  "candidates": [
    {{
      "start_segment_index": 10,
      "end_segment_index": 16,
      "category": "Hook moment | Reveal | Hot take | Punchline | Emotional turn | Lesson",
      "hook_text": "The exact words that open the clip — must be gripping",
      "reason": "Why this specific moment goes viral",
      "score": 8.8
    }}
  ]
}}
"""


REFINE_PROMPT = """You are a precise video editor. Your job: set EXACT, frame-accurate clip boundaries.

Video context
- Source: {source_name} ({source_type})
- Speakers: {characters}
- Topics: {topics}
- Tone: {tone}
- Title: {title}

Clip candidate to refine
- Category: {category}
- Hook: {hook_text}
- Why it works: {reason}
- Current start segment index: {start_segment_index}
- Current end segment index: {end_segment_index}
- Audio/visual signals near this clip: {signal_summary}

Full local transcript window (expand or shrink using ONLY these segment indexes):
{segments}

PRECISION RULES:
1. START: Find the very first word of the main idea. Do NOT start mid-sentence or after filler words ("so", "and", "like", "um"). If there's a pause (gap) just before the right start word, begin right after it.
2. END: Find the last word of the payoff — where the idea FULLY lands. Do NOT cut off before the punchline, conclusion, or last key word. If there's a natural pause after, end before the next unrelated sentence starts.
3. The clip MUST be self-contained — a viewer who has never seen the video must understand it.
4. Ideal length: 15-50 seconds. Never exceed 90s. Never under 7s.
5. If a better start/end is within 1-2 segments of the proposed boundary, use it.
6. Only use segment indexes that appear in the transcript window above.

Return ONLY valid JSON — no markdown:
{{
  "start_segment_index": 10,
  "end_segment_index": 17,
  "category": "Hook moment",
  "hook_text": "First 8 words of the clip — must be the actual opening hook",
  "reason": "Precise explanation of why these exact boundaries work",
  "virality_score": 9.1
}}
"""


CAPTION_PROMPT = """Write one concise caption for this set of clips.

Video title: {title}
Source: {source_name}
Topics: {topics}
Tone: {tone}
Hooks:
{hooks}

Return ONLY valid JSON:
{{
  "caption": "short caption"
}}
"""


def get_video_context(model, transcript: str, segments: list[dict], duration: float, source_metadata: dict) -> dict:
    try:
        return call_json_model(model, CONTEXT_PROMPT.format(
            title=source_metadata.get("title") or "Unknown",
            platform=source_metadata.get("platform") or "Unknown",
            uploader=source_metadata.get("uploader") or "Unknown",
            duration=duration,
            segments=summarize_segments(context_sample(segments)),
        ))
    except Exception:
        return {
            "source_name": source_metadata.get("uploader") or source_metadata.get("title") or "Unknown",
            "source_type": "other",
            "characters": [],
            "main_topics": unique_lines(tokenize(transcript))[:6],
            "overall_tone": detect_emotion(transcript),
            "cultural_context": "",
            "target_audience": "general audience",
        }


def analyze_chunk_candidates(model, chunk: list[dict], context: dict, source_metadata: dict) -> list[dict]:
    signal_summary = compact_signal_summary(chunk[0]["start"], chunk[-1]["end"], context.get("_signals"))
    payload = call_json_model(model, CANDIDATE_PROMPT.format(
        source_name=context.get("source_name", "Unknown"),
        source_type=context.get("source_type", "other"),
        characters=", ".join(context.get("characters", [])) or "Unknown",
        topics=", ".join(context.get("main_topics", [])) or "Unknown",
        tone=context.get("overall_tone", "surprising"),
        title=source_metadata.get("title") or "Unknown",
        platform=source_metadata.get("platform") or "Unknown",
        uploader=source_metadata.get("uploader") or "Unknown",
        signal_summary=signal_summary,
        segments=summarize_segments(chunk),
    ))
    candidates = []
    for item in payload.get("candidates", []):
        candidates.append({
            "start_segment_index": safe_int(item.get("start_segment_index"), chunk[0]["index"]),
            "end_segment_index": safe_int(item.get("end_segment_index"), chunk[-1]["index"]),
            "category": clean_text(item.get("category", "Hook moment")) or "Hook moment",
            "hook_text": clean_text(item.get("hook_text", "")),
            "reason": clean_text(item.get("reason", "")),
            "score": round(clamp(safe_float(item.get("score"), 7.0), 1, 10), 2),
            "source": "gemini",
        })
    return candidates


def build_fallback_candidates(segments: list[dict], allowed_ranges: list[tuple[float, float]] | None = None) -> list[dict]:
    """Brute-force keyword-scored candidates. Last-resort source — only meant
    to run when Gemini's real picks are missing or insufficient, optionally
    restricted to specific time ranges via allowed_ranges so it doesn't drown
    out genuine LLM candidates elsewhere in the video."""
    candidates = []
    spans = [3, 4, 5, 6]
    for idx in range(len(segments)):
        if allowed_ranges is not None:
            seg_time = segments[idx]["start"]
            if not any(lo <= seg_time <= hi for lo, hi in allowed_ranges):
                continue
        for span in spans:
            start_pos = max(0, idx - 1)
            end_pos = min(len(segments) - 1, idx + span)
            text = clip_text(segments, start_pos, end_pos)
            score = score_text(text)
            opening = clip_text(segments, start_pos, min(end_pos, start_pos + 1))
            closing = clip_text(segments, max(start_pos, end_pos - 1), end_pos)
            score += min(hook_strength(opening) * 0.08, 0.8)
            score += min(ending_strength(closing) * 0.06, 0.6)
            if score < 6.15:
                continue
            start_pos, end_pos = trim_bounds(start_pos, end_pos, segments)
            candidates.append({
                "start_segment_index": segments[start_pos]["index"],
                "end_segment_index": segments[end_pos]["index"],
                "category": "Hook moment",
                "hook_text": choose_hook_text(text),
                "reason": "Transcript-driven fallback candidate.",
                "score": round(clamp(score, 1, 10), 2),
                "source": "fallback",
            })
    return candidates


def build_signal_candidates(segments: list[dict], signal_context: dict | None = None) -> list[dict]:
    if not signal_context:
        return []
    candidates = []
    peaks = []
    peaks.extend(signal_context.get("audio_peaks", []))
    peaks.extend(signal_context.get("visual_peaks", []))
    if not peaks:
        return []

    for peak in peaks:
        peak_time = safe_float(peak.get("time"), -1)
        if peak_time < 0:
            continue
        anchor_pos = min(
            range(len(segments)),
            key=lambda idx: abs(segments[idx]["start"] - peak_time),
        )
        for left, right in ((1, 3), (2, 4), (2, 5)):
            start_pos = max(0, anchor_pos - left)
            end_pos = min(len(segments) - 1, anchor_pos + right)
            text = clip_text(segments, start_pos, end_pos)
            score = score_text(text) + min(safe_float(peak.get("score"), 0.0) * 2.2, 1.4)
            candidates.append({
                "start_segment_index": segments[start_pos]["index"],
                "end_segment_index": segments[end_pos]["index"],
                "category": "Peak moment",
                "hook_text": choose_hook_text(text),
                "reason": "Signal-driven candidate from audio/visual activity.",
                "score": round(clamp(score, 1, 10), 2),
                "source": "signal",
            })
    return candidates


def time_buckets(duration: float, bucket_count: int) -> list[tuple[float, float]]:
    bucket_span = max(duration / bucket_count, MIN_CLIP_SECONDS)
    return [(i * bucket_span, i * bucket_span + bucket_span) for i in range(bucket_count)]


def find_uncovered_buckets(
    gemini_candidates: list[dict],
    segments: list[dict],
    duration: float,
    bucket_count: int,
    overlap_threshold: float = 0.4,
) -> list[int]:
    """Return indices of time buckets that Gemini's own candidates don't
    meaningfully cover, so coverage candidates can be scoped to real gaps
    instead of blanketing the whole timeline every run."""
    gemini_ranges = []
    for c in gemini_candidates:
        start_pos = segment_pos(segments, c.get("start_segment_index"))
        end_pos = segment_pos(segments, c.get("end_segment_index"))
        if start_pos is None or end_pos is None:
            continue
        gemini_ranges.append((segments[start_pos]["start"], segments[end_pos]["end"]))

    uncovered = []
    for idx, (b_start, b_end) in enumerate(time_buckets(duration, bucket_count)):
        span = max(b_end - b_start, 0.01)
        covered = sum(
            max(0.0, min(b_end, g_end) - max(b_start, g_start))
            for g_start, g_end in gemini_ranges
        )
        if covered / span < overlap_threshold:
            uncovered.append(idx)
    return uncovered


def build_coverage_candidates(
    segments: list[dict],
    duration: float,
    allowed_bucket_indices: set[int] | None = None,
) -> list[dict]:
    """Fixed evenly-spaced time-bucket candidates. Only meant as a targeted
    top-up for buckets Gemini didn't cover — pass allowed_bucket_indices to
    restrict generation to those buckets instead of the whole timeline."""
    if not segments:
        return []
    min_targets, max_targets = target_clip_range(duration)
    bucket_count = max(min_targets + 2, min(max_targets + 2, 10))
    bucket_span = max(duration / bucket_count, MIN_CLIP_SECONDS)
    candidates = []

    for bucket_idx in range(bucket_count):
        if allowed_bucket_indices is not None and bucket_idx not in allowed_bucket_indices:
            continue
        bucket_start = bucket_idx * bucket_span
        bucket_end = bucket_start + bucket_span
        indices = [
            idx for idx, segment in enumerate(segments)
            if segment["start"] < bucket_end and segment["end"] > bucket_start
        ]
        if not indices:
            continue
        best = None
        for idx in indices:
            start_pos = max(0, idx - 1)
            end_pos = min(len(segments) - 1, idx + 4)
            text = clip_text(segments, start_pos, end_pos)
            opening = clip_text(segments, start_pos, min(end_pos, start_pos + 1))
            closing = clip_text(segments, max(start_pos, end_pos - 1), end_pos)
            score = (
                score_text(text)
                + min(hook_strength(opening) * 0.12, 1.0)
                + min(ending_strength(closing) * 0.08, 0.8)
            )
            candidate = {
                "start_segment_index": segments[start_pos]["index"],
                "end_segment_index": segments[end_pos]["index"],
                "category": "Coverage moment",
                "hook_text": choose_hook_text(text),
                "reason": "Coverage candidate to improve timeline diversity.",
                "score": round(clamp(score, 1, 10), 2),
                "source": "coverage",
            }
            if best is None or candidate["score"] > best["score"]:
                best = candidate
        if best:
            candidates.append(best)
    return candidates


def candidate_times(candidate: dict, segment_map: dict[int, dict]) -> tuple[float, float]:
    start = segment_map.get(candidate["start_segment_index"])
    end = segment_map.get(candidate["end_segment_index"])
    if not start or not end:
        return 0.0, 0.0
    return start["start"], end["end"]


def overlap_ratio(a: dict, b: dict, segment_map: dict[int, dict]) -> float:
    a_start, a_end = candidate_times(a, segment_map)
    b_start, b_end = candidate_times(b, segment_map)
    if a_end <= a_start or b_end <= b_start:
        return 0.0
    intersection = max(0.0, min(a_end, b_end) - max(a_start, b_start))
    base = min(a_end - a_start, b_end - b_start)
    return 0.0 if base <= 0 else intersection / base


def prepare_candidates(candidates: list[dict], segments: list[dict], signal_context: dict | None = None) -> list[dict]:
    segment_map = {segment["index"]: segment for segment in segments}
    prepared = []
    for candidate in candidates:
        start_pos = segment_pos(segments, candidate.get("start_segment_index"))
        end_pos = segment_pos(segments, candidate.get("end_segment_index"))
        if start_pos is None or end_pos is None:
            continue
        if end_pos < start_pos:
            start_pos, end_pos = end_pos, start_pos
        start_pos, end_pos = optimize_bounds(start_pos, end_pos, segments, signal_context)
        duration = segments[end_pos]["end"] - segments[start_pos]["start"]
        if duration < MIN_CLIP_SECONDS:
            continue
        text = clip_text(segments, start_pos, end_pos)
        opening_text = clip_text(segments, start_pos, min(end_pos, start_pos + 1))
        closing_text = clip_text(segments, max(start_pos, end_pos - 1), end_pos)
        penalty = 0.0
        penalty += candidate_duration_penalty(duration)
        signal_bonus = range_signal_score(segments[start_pos]["start"], segments[end_pos]["end"], signal_context)
        prepared.append({
            "start_segment_index": segments[start_pos]["index"],
            "end_segment_index": segments[end_pos]["index"],
            "category": candidate.get("category", "Hook moment"),
            "hook_text": clean_text(candidate.get("hook_text")) or choose_hook_text(text),
            "reason": clean_text(candidate.get("reason")) or "Strong transcript moment.",
            "score": round(clamp(
                safe_float(candidate.get("score"), score_text(text))
                + min(hook_strength(opening_text) * 0.12, 1.0)
                + min(ending_strength(closing_text) * 0.08, 0.8)
                + signal_bonus
                + duration_shape_score(duration, opening_text, closing_text)
                - penalty,
                1,
                10,
            ), 2),
            "text": text,
            "source": candidate.get("source", "unknown"),
        })
    prepared.sort(key=lambda item: item["score"], reverse=True)
    deduped = []
    for candidate in prepared:
        if any(overlap_ratio(candidate, existing, segment_map) > 0.7 for existing in deduped):
            continue
        deduped.append(candidate)
        if len(deduped) >= 24:
            break
    return deduped


def shortlist_candidates_for_refinement(candidates: list[dict], segments: list[dict], duration: float) -> list[dict]:
    if len(candidates) <= max_refinement_candidates(duration):
        return candidates

    segment_map = {segment["index"]: segment for segment in segments}
    limit = max_refinement_candidates(duration)
    top_count = max(4, limit // 2)
    selected = list(candidates[:top_count])

    timeline_sorted = sorted(
        candidates[top_count:],
        key=lambda item: segment_map[item["start_segment_index"]]["start"],
    )
    remaining_slots = max(0, limit - len(selected))
    if remaining_slots <= 0 or not timeline_sorted:
        return selected[:limit]

    step = max(1, len(timeline_sorted) // remaining_slots)
    for idx in range(0, len(timeline_sorted), step):
        candidate = timeline_sorted[idx]
        if candidate in selected:
            continue
        selected.append(candidate)
        if len(selected) >= limit:
            break

    if len(selected) < limit:
        for candidate in candidates:
            if candidate in selected:
                continue
            selected.append(candidate)
            if len(selected) >= limit:
                break

    return selected[:limit]


def refinement_window(candidate: dict, segments: list[dict]) -> list[dict]:
    """Wider window so the refine prompt has room to find better boundaries."""
    start_pos = segment_pos(segments, candidate["start_segment_index"])
    end_pos = segment_pos(segments, candidate["end_segment_index"])
    left = max(0, start_pos - 10)   # look 10 segments before
    right = min(len(segments), end_pos + 11)  # look 10 segments after
    return segments[left:right]


def refine_candidate(model, candidate: dict, segments: list[dict], context: dict, source_metadata: dict) -> dict:
    window = refinement_window(candidate, segments)
    signal_summary = compact_signal_summary(window[0]["start"], window[-1]["end"], context.get("_signals"))
    payload = call_json_model(model, REFINE_PROMPT.format(
        source_name=context.get("source_name", "Unknown"),
        source_type=context.get("source_type", "other"),
        characters=", ".join(context.get("characters", [])) or "Unknown",
        topics=", ".join(context.get("main_topics", [])) or "Unknown",
        tone=context.get("overall_tone", "surprising"),
        title=source_metadata.get("title") or "Unknown",
        category=candidate.get("category", "Hook moment"),
        hook_text=candidate.get("hook_text", ""),
        reason=candidate.get("reason", ""),
        start_segment_index=candidate["start_segment_index"],
        end_segment_index=candidate["end_segment_index"],
        signal_summary=signal_summary,
        segments=summarize_segments(window),
    ))
    return {
        "start_segment_index": safe_int(payload.get("start_segment_index"), candidate["start_segment_index"]),
        "end_segment_index": safe_int(payload.get("end_segment_index"), candidate["end_segment_index"]),
        "category": clean_text(payload.get("category", candidate.get("category", "Hook moment"))) or "Hook moment",
        "hook_text": clean_text(payload.get("hook_text", candidate.get("hook_text", ""))),
        "reason": clean_text(payload.get("reason", candidate.get("reason", ""))),
        "virality_score": round(clamp(safe_float(payload.get("virality_score"), candidate.get("score", 7.5)), 1, 10), 1),
        "source": candidate.get("source", "unknown"),
    }


def fallback_refine_candidate(candidate: dict, segments: list[dict], signal_context: dict | None = None) -> dict:
    start_pos = segment_pos(segments, candidate["start_segment_index"])
    end_pos = segment_pos(segments, candidate["end_segment_index"])
    start_pos, end_pos = optimize_bounds(start_pos, end_pos, segments, signal_context)
    text = clip_text(segments, start_pos, end_pos)
    return {
        "start_segment_index": segments[start_pos]["index"],
        "end_segment_index": segments[end_pos]["index"],
        "category": candidate.get("category", "Hook moment"),
        "hook_text": candidate.get("hook_text") or choose_hook_text(text),
        "reason": candidate.get("reason") or "Refined with transcript boundaries.",
        "virality_score": round(clamp(candidate.get("score", score_text(text)), 1, 10), 1),
        "source": candidate.get("source", "unknown"),
    }


def select_best_clips(refined: list[dict], segments: list[dict], duration: float, signal_context: dict | None = None) -> list[dict]:
    segment_map = {segment["index"]: segment for segment in segments}
    target_min, target_max = target_clip_range(duration)
    prepared = []
    for item in refined:
        start_pos = segment_pos(segments, item["start_segment_index"])
        end_pos = segment_pos(segments, item["end_segment_index"])
        if start_pos is None or end_pos is None:
            continue
        if end_pos < start_pos:
            start_pos, end_pos = end_pos, start_pos
        start_pos, end_pos = optimize_bounds(start_pos, end_pos, segments, signal_context)
        duration = segments[end_pos]["end"] - segments[start_pos]["start"]
        if duration < MIN_CLIP_SECONDS or duration > MAX_CLIP_SECONDS:
            continue
        opening_text = clip_text(segments, start_pos, min(end_pos, start_pos + 1))
        closing_text = clip_text(segments, max(start_pos, end_pos - 1), end_pos)
        prepared.append({
            "start_segment_index": segments[start_pos]["index"],
            "end_segment_index": segments[end_pos]["index"],
            "category": item.get("category", "Hook moment"),
            "hook_text": item.get("hook_text", ""),
            "reason": item.get("reason", ""),
            "virality_score": round(clamp(
                safe_float(item.get("virality_score"), 7.5)
                + min(hook_strength(opening_text) * 0.12, 1.1)
                + min(ending_strength(closing_text) * 0.08, 0.8),
                1,
                10,
            ), 1),
            "text": clip_text(segments, start_pos, end_pos),
            "duration": duration,
            "source": item.get("source", "unknown"),
        })
    prepared.sort(
        key=lambda item: (
            item["virality_score"] + duration_shape_score(
                item["duration"],
                clip_text(segments, segment_pos(segments, item["start_segment_index"]), min(segment_pos(segments, item["end_segment_index"]), segment_pos(segments, item["start_segment_index"]) + 1)),
                clip_text(segments, max(segment_pos(segments, item["start_segment_index"]), segment_pos(segments, item["end_segment_index"]) - 1), segment_pos(segments, item["end_segment_index"])),
            ),
            item["virality_score"],
        ),
        reverse=True,
    )
    selected = []
    for item in prepared:
        if any(overlap_ratio(item, existing, segment_map) > 0.65 for existing in selected):
            continue
        selected.append(item)
        if len(selected) >= target_max:
            break
    if len(selected) < target_min:
        timeline_sorted = sorted(
            prepared,
            key=lambda item: segment_map[item["start_segment_index"]]["start"],
        )
        coverage_step = max(1, len(timeline_sorted) // max(target_min, 1))
        coverage_pool = [timeline_sorted[idx] for idx in range(0, len(timeline_sorted), coverage_step)]
        for item in coverage_pool + prepared:
            if item in selected:
                continue
            if any(overlap_ratio(item, existing, segment_map) > 0.86 for existing in selected):
                continue
            selected.append(item)
            if len(selected) >= target_min:
                break
    if len(selected) < target_min:
        for item in prepared:
            if item in selected:
                continue
            if any(overlap_ratio(item, existing, segment_map) > 0.82 for existing in selected):
                continue
            selected.append(item)
            if len(selected) >= target_min:
                break
    selected.sort(key=lambda item: segment_map[item["start_segment_index"]]["start"])
    return selected


def compact_signal_summary(start_time: float, end_time: float, signal_context: dict | None) -> str:
    if not signal_context:
        return "No extra signal data available."
    summary = summarize_signal_window(start_time, end_time, signal_context)
    scene_start = summary.get("nearest_scene_cut_to_start")
    scene_end = summary.get("nearest_scene_cut_to_end")
    return (
        f"scene_cuts={summary['scene_cuts_in_range']}, "
        f"audio_peaks={summary['audio_peaks_in_range']}, "
        f"visual_peaks={summary['visual_peaks_in_range']}, "
        f"pause_near_start={summary['pause_near_start']}, "
        f"pause_near_end={summary['pause_near_end']}, "
        f"nearest_scene_start={round(scene_start, 2) if scene_start is not None else 'n/a'}, "
        f"nearest_scene_end={round(scene_end, 2) if scene_end is not None else 'n/a'}"
    )


def range_signal_score(start_time: float, end_time: float, signal_context: dict | None) -> float:
    if not signal_context:
        return 0.0
    summary = summarize_signal_window(start_time, end_time, signal_context)
    score = 0.0
    if summary["pause_near_start"]:
        score += 0.45
    if summary["pause_near_end"]:
        score += 0.55
    if summary["scene_cuts_in_range"] > 0:
        score += min(summary["scene_cuts_in_range"] * 0.12, 0.36)
    score += min(summary["audio_peaks_in_range"] * 0.05, 0.2)
    score += min(summary["visual_peaks_in_range"] * 0.05, 0.2)
    score += min(summary.get("mean_audio_peak_score", 0.0) * 0.35, 0.25)
    score += min(summary.get("mean_visual_peak_score", 0.0) * 0.35, 0.22)
    if summary["nearest_scene_cut_to_start"] is not None:
        score += max(0.0, 0.18 - (summary["nearest_scene_cut_to_start"] * 0.08))
    if summary["nearest_scene_cut_to_end"] is not None:
        score += max(0.0, 0.2 - (summary["nearest_scene_cut_to_end"] * 0.08))
    return round(score, 4)


HYBRID_SCORE_WEIGHTS = {"llm": 0.40, "energy": 0.25, "pace": 0.20, "visual": 0.15}


def mean_rms_in_range(signal_context: dict | None, start: float, end: float) -> float:
    """O(1) slice of the upfront-computed RMS series — replaces clip_scorer's
    per-candidate librosa.load(), which re-read and re-analyzed audio once
    per candidate clip."""
    series = (signal_context or {}).get("audio_rms_series", [])
    values = [point["rms"] for point in series if start <= point["time"] <= end]
    return sum(values) / len(values) if values else 0.5


def speaking_pace_score(words: list[dict], start: float, end: float) -> float:
    words_in_range = [
        w for w in (words or [])
        if w.get("start", 0) >= start and w.get("end", 0) <= end
    ]
    duration = end - start
    if duration <= 0 or not words_in_range:
        return 4.0
    wps = len(words_in_range) / duration
    if wps < 1.5:
        score = wps * 2
    elif wps < 2.5:
        score = 3 + ((wps - 1.5) / 1.0) * 3
    else:
        score = 6 + min(4.0, ((wps - 2.5) / 1.0) * 4)
    return round(clamp(score, 0.0, 10.0), 2)


def scene_cut_density_score(signal_context: dict | None, start: float, end: float) -> float:
    """Reuses the single upfront scene-detection pass from video_signals.py
    instead of clip_scorer's per-candidate PySceneDetect rerun."""
    summary = summarize_signal_window(start, end, signal_context)
    duration_min = max((end - start) / 60.0, 0.01)
    cuts_per_min = summary["scene_cuts_in_range"] / duration_min
    return round(min(10.0, cuts_per_min), 2)


def composite_hybrid_score(llm_score: float, energy: float, pace: float, visual: float) -> float:
    return round(
        llm_score * HYBRID_SCORE_WEIGHTS["llm"]
        + energy * 10 * HYBRID_SCORE_WEIGHTS["energy"]
        + pace * HYBRID_SCORE_WEIGHTS["pace"]
        + visual * HYBRID_SCORE_WEIGHTS["visual"],
        3,
    )


def apply_hybrid_scoring(clips: list[dict], signal_context: dict | None, words: list[dict] | None) -> list[dict]:
    """Attach a composite_score to each finalized clip using only cheap,
    already-computed signals — no re-reading audio/video per clip."""
    for clip in clips:
        start, end = clip["start_time"], clip["end_time"]
        energy = mean_rms_in_range(signal_context, start, end)
        pace = speaking_pace_score(words, start, end)
        visual = scene_cut_density_score(signal_context, start, end)
        clip["composite_score"] = composite_hybrid_score(clip.get("virality_score", 7.5), energy, pace, visual)
    return clips


def word_window(words: list[dict], start_time: float, end_time: float, padding: float = 2.5) -> list[dict]:
    if not words:
        return []
    low = start_time - padding
    high = end_time + padding
    return [word for word in words if word.get("end", 0.0) >= low and word.get("start", 0.0) <= high]


def nearest_gap_before(speech_gaps: list[dict], target: float, max_distance: float = 1.6) -> float | None:
    candidates = [gap["end"] for gap in speech_gaps if 0.0 <= target - gap["end"] <= max_distance]
    return max(candidates) if candidates else None


def nearest_gap_after(speech_gaps: list[dict], target: float, max_distance: float = 2.0) -> float | None:
    candidates = [gap["start"] for gap in speech_gaps if 0.0 <= gap["start"] - target <= max_distance]
    return min(candidates) if candidates else None


def nearest_scene_before(scene_cuts: list[float], target: float, max_distance: float = 1.2) -> float | None:
    candidates = [time for time in scene_cuts if 0.0 <= target - time <= max_distance]
    return max(candidates) if candidates else None


def nearest_scene_after(scene_cuts: list[float], target: float, max_distance: float = 1.4) -> float | None:
    candidates = [time for time in scene_cuts if 0.0 <= time - target <= max_distance]
    return min(candidates) if candidates else None


def sentence_start_near(words: list[dict], target: float, max_lookback: float = 3.0) -> float | None:
    if not words:
        return None
    center = min(range(len(words)), key=lambda idx: abs(words[idx]["start"] - target))
    start_idx = center
    while start_idx > 0:
        previous = words[start_idx - 1]
        current = words[start_idx]
        if current["start"] < target - max_lookback:
            break
        if previous["word"].strip().endswith((".", "!", "?")):
            break
        if current["start"] - previous["end"] >= 0.45:
            break
        start_idx -= 1
    return words[start_idx]["start"]


def sentence_end_near(words: list[dict], target: float, max_lookahead: float = 3.5) -> float | None:
    if not words:
        return None
    center = min(range(len(words)), key=lambda idx: abs(words[idx]["end"] - target))
    end_idx = center
    while end_idx < len(words) - 1:
        current = words[end_idx]
        next_word = words[end_idx + 1]
        if current["end"] > target + max_lookahead:
            break
        if current["word"].strip().endswith((".", "!", "?")):
            break
        if next_word["start"] - current["end"] >= 0.45:
            break
        end_idx += 1
    return words[end_idx]["end"]


def choose_best_time(target: float, candidates: list[tuple[float | None, str]], direction: str, low: float, high: float) -> float:
    scored = []
    seen = set()
    for value, source in candidates:
        if value is None:
            continue
        value = round(clamp(value, low, high), 2)
        key = (value, source)
        if key in seen:
            continue
        seen.add(key)
        delta = abs(value - target)
        score = -delta * (0.72 if direction == "start" else 0.55)
        if direction == "start":
            if source == "pause":
                score += 0.75
            elif source == "sentence":
                score += 0.55
            elif source == "scene":
                score += 0.3
            elif source == "original":
                score += 0.12
            if value > target + 0.55:
                score -= 0.8
        else:
            if source == "pause":
                score += 0.92
            elif source == "sentence":
                score += 0.72
            elif source == "scene":
                score += 0.24
            elif source == "original":
                score += 0.1
            if value < target - 0.45:
                score -= 0.9
        scored.append((score, value))
    if not scored:
        return round(clamp(target, low, high), 2)
    scored.sort(key=lambda item: item[0], reverse=True)
    return scored[0][1]


def refine_clip_times(start_time: float, end_time: float, signal_context: dict | None, duration: float) -> tuple[float, float]:
    signal_context = signal_context or {}
    words = word_window(signal_context.get("words", []), start_time, end_time)
    speech_gaps = signal_context.get("speech_gaps", [])
    scene_cuts = signal_context.get("scene_cuts", [])

    refined_start = choose_best_time(
        start_time,
        [
            (start_time, "original"),
            (nearest_gap_before(speech_gaps, start_time), "pause"),
            (sentence_start_near(words, start_time), "sentence"),
            (nearest_scene_before(scene_cuts, start_time), "scene"),
        ],
        "start",
        0.0,
        max(0.0, end_time - MIN_CLIP_SECONDS),
    )
    refined_end = choose_best_time(
        end_time,
        [
            (end_time, "original"),
            (nearest_gap_after(speech_gaps, end_time), "pause"),
            (sentence_end_near(words, end_time), "sentence"),
            (nearest_scene_after(scene_cuts, end_time), "scene"),
        ],
        "end",
        min(duration, refined_start + MIN_CLIP_SECONDS),
        duration,
    )

    if refined_end - refined_start < MIN_CLIP_SECONDS:
        refined_end = round(min(duration, max(end_time, refined_start + MIN_CLIP_SECONDS)), 2)
    if refined_end - refined_start > MAX_CLIP_SECONDS:
        refined_end = round(refined_start + MAX_CLIP_SECONDS, 2)
    return refined_start, refined_end


def normalize_emotion(value: str) -> str:
    value = clean_text(value).lower()
    mapping = {
        "hook moment": "exciting",
        "key insight": "inspiring",
        "quotable statement": "surprising",
        "emotional peak": "emotional",
        "visual transition": "exciting",
        "dramatic": "shock",
        "controversial": "shock",
        "funny": "funny",
        "emotional": "emotional",
        "inspiring": "inspiring",
        "surprising": "surprising",
        "exciting": "exciting",
        "shock": "shock",
    }
    return mapping.get(value, detect_emotion(value or ""))


def make_overlay_texts(hook_text: str, text: str, emotion: str, source_name: str = "") -> list[str]:
    tokens = [word for word in tokenize(text) if word not in STOPWORDS]
    emoji = EMOJI_MAP.get(emotion, ["🔥"])[0]
    overlays = [clean_text(hook_text)]
    if source_name:
        overlays.append(f"{source_name} moment {emoji}")
    for token in unique_lines(tokens)[:4]:
        overlays.append(token[:24].title())
    if len(overlays) < 10:
        overlays.extend([
            f"Wait for the ending {emoji}",
            "This escalates fast",
            "The payoff lands",
            "Perfect clip moment",
            "This is the key part",
            "Watch the turn",
            "That hook works",
            "Clean ending here",
            "This one stands alone",
        ])
    return unique_lines(overlays)[:10]


def build_caption(model, clips: list[dict], context: dict, source_metadata: dict) -> str:
    hooks = "\n".join(f'- {clip.get("hook_text", "")}' for clip in clips[:8])
    try:
        payload = call_json_model(model, CAPTION_PROMPT.format(
            title=source_metadata.get("title") or "Unknown",
            source_name=context.get("source_name", "Unknown"),
            topics=", ".join(context.get("main_topics", [])) or "Unknown",
            tone=context.get("overall_tone", "surprising"),
            hooks=hooks,
        ))
        return clean_text(payload.get("caption", ""))
    except Exception:
        return ""


def format_result(clips: list[dict], segments: list[dict], context: dict, signal_context: dict | None = None, duration: float = 0.0) -> dict:
    segment_map = {segment["index"]: segment for segment in segments}
    source_name = context.get("source_name", "")
    out = []
    for clip in clips:
        start = segment_map[clip["start_segment_index"]]["start"]
        end = segment_map[clip["end_segment_index"]]["end"]
        start, end = refine_clip_times(start, end, signal_context, duration or end)
        emotion = normalize_emotion(clip.get("category", ""))
        opening_text = clip.get("text", "")
        hook = clean_text(clip.get("hook_text")) or choose_hook_text(opening_text)
        if looks_like_weak_start(hook):
            hook = choose_hook_text(opening_text)
        text = clip.get("text", "")
        out.append({
            "start_time": round(start, 2),
            "end_time": round(end, 2),
            "hook": hook,
            "emotion": emotion,
            "virality_score": round(clamp(safe_float(clip.get("virality_score"), 7.5), 1, 10), 1),
            "overlay_texts": make_overlay_texts(hook, text, emotion, source_name),
            "clip_caption": clean_text(clip.get("reason")) or clean_text(text[:220]),
            "selection_source": clip.get("source", "unknown"),
        })
    apply_hybrid_scoring(out, signal_context, (signal_context or {}).get("words"))
    return {"clips": out, "caption": ""}


def build_fallback_analysis(transcript: str, segments: list[dict], duration: float, text_requirements: str = "", caption_requirements: str = "", source_metadata: dict | None = None) -> dict:
    enriched = enrich_segments(segments)
    if not enriched and clean_text(transcript):
        enriched = [{"index": 0, "start": 0.0, "end": max(duration, 20.0), "text": clean_text(transcript)}]
    if not enriched:
        return {
            "clips": [{
                "start_time": 0.0,
                "end_time": round(max(min(duration, 20.0), MIN_CLIP_SECONDS), 2),
                "hook": "Fallback clip. AI unavailable.",
                "emotion": "surprising",
                "virality_score": 6.8,
                "overlay_texts": [f"Clip {i + 1} 🔥" for i in range(10)],
                "clip_caption": "This clip was extracted using fallback analysis.",
            }],
            "caption": "Video processed with fallback analysis.",
        }
    signal_context = (source_metadata or {}).get("_signals")
    candidates = prepare_candidates(build_fallback_candidates(enriched), enriched, signal_context)
    refined = [fallback_refine_candidate(candidate, enriched, signal_context) for candidate in candidates]
    selected = select_best_clips(refined, enriched, duration, signal_context)
    context = {
        "source_name": (source_metadata or {}).get("title") or "Unknown",
        "main_topics": unique_lines(tokenize(transcript))[:6],
        "overall_tone": detect_emotion(transcript),
    }
    result = format_result(selected, enriched, context, signal_context, duration)
    result["caption"] = clean_text(transcript)[:500] or "Video processed with fallback analysis."
    result["selection_source_summary"] = {
        source: sum(1 for clip in result["clips"] if clip.get("selection_source") == source)
        for source in ("gemini", "signal", "coverage", "fallback")
    }
    return result


def should_use_fallback(error: Exception) -> bool:
    message = str(error).lower()
    return any(marker in message for marker in [
        "api_key_invalid", "api key expired", "api key not valid", "permission denied",
        "quota", "429", "404", "models/", "not found for api version",
        "not supported for generatecontent", "503", "deadline exceeded", "unavailable",
    ])


def analyze_video(transcript: str, segments: list, duration: float, text_requirements: str = "", caption_requirements: str = "", source_metadata: dict | None = None, signal_context: dict | None = None) -> dict:
    source_metadata = make_source_metadata(source_metadata)
    if signal_context:
        source_metadata["_signals"] = signal_context
    enriched = enrich_segments(segments)
    model, setup_warning = configure_model()
    if model is None:
        return {
            "success": True,
            "data": build_fallback_analysis(transcript, enriched, duration, text_requirements, caption_requirements, source_metadata),
            "warning": setup_warning,
            "source": "fallback",
        }
    try:
        context = get_video_context(model, transcript, enriched, duration, source_metadata)
        context["_signals"] = signal_context

        gemini_candidates = []
        chunks = chunk_segments(enriched)
        chunk_failures = 0
        for chunk in chunks:
            try:
                gemini_candidates.extend(analyze_chunk_candidates(model, chunk, context, source_metadata))
            except Exception:
                chunk_failures += 1
                continue
        gemini_entirely_failed = bool(chunks) and chunk_failures == len(chunks)

        # Coverage/fallback candidates are noise when Gemini succeeds — they
        # must never compete head-to-head with genuine LLM picks in the
        # ranked pool. They only fire when Gemini actually left a gap.
        candidates = list(gemini_candidates)
        candidates.extend(build_signal_candidates(enriched, signal_context))  # real peak-anchored signal, always on

        selection_warning = None
        if gemini_entirely_failed or not gemini_candidates:
            candidates.extend(build_coverage_candidates(enriched, duration))
            candidates.extend(build_fallback_candidates(enriched))
            selection_warning = "Gemini returned no usable candidates for this video; used full heuristic coverage as a fallback."
        else:
            target_min, target_max = target_clip_range(duration)
            bucket_count = max(target_min + 2, min(target_max + 2, 10))
            uncovered = find_uncovered_buckets(gemini_candidates, enriched, duration, bucket_count)
            if uncovered:
                candidates.extend(build_coverage_candidates(enriched, duration, allowed_bucket_indices=set(uncovered)))

            provisional = prepare_candidates(list(candidates), enriched, signal_context)
            if len(provisional) < target_min:
                buckets = time_buckets(duration, bucket_count)
                gap_ranges = [buckets[i] for i in uncovered] if uncovered else buckets
                candidates.extend(build_fallback_candidates(enriched, allowed_ranges=gap_ranges))
                selection_warning = (
                    f"Gemini found only {len(gemini_candidates)} raw candidates; "
                    f"topped up with heuristic candidates in {len(gap_ranges)} under-covered region(s)."
                )

        candidates = prepare_candidates(candidates, enriched, signal_context)
        candidates = shortlist_candidates_for_refinement(candidates, enriched, duration)
        refined = []
        for candidate in candidates:
            try:
                refined.append(refine_candidate(model, candidate, enriched, context, source_metadata))
            except Exception:
                refined.append(fallback_refine_candidate(candidate, enriched, signal_context))
        selected = select_best_clips(refined, enriched, duration, signal_context)
        if not selected:
            raise ValueError("No usable clips after refinement.")
        result = format_result(selected, enriched, context, signal_context, duration)
        result["caption"] = build_caption(model, selected, context, source_metadata) or clean_text(transcript)[:500]
        if text_requirements:
            for clip in result["clips"]:
                clip["clip_caption"] = clean_text(f'{clip["clip_caption"]} {text_requirements}')
        if caption_requirements:
            result["caption"] = clean_text(f'{result["caption"]} {caption_requirements}')
        if selection_warning:
            result["selection_warning"] = selection_warning
        result["selection_source_summary"] = {
            source: sum(1 for clip in result["clips"] if clip.get("selection_source") == source)
            for source in ("gemini", "signal", "coverage", "fallback")
        }
        return {"success": True, "data": result, "source": "gemini-chain", "context": context}
    except Exception as error:
        if should_use_fallback(error):
            return {
                "success": True,
                "data": build_fallback_analysis(transcript, enriched, duration, text_requirements, caption_requirements, source_metadata),
                "warning": f"Gemini unavailable ({error}). Using fallback.",
                "source": "fallback",
            }
        return {"success": False, "error": str(error)}
