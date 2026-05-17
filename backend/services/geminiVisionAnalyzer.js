const { GoogleGenAI } = require('@google/genai');
const path = require('path');
const fs = require('fs');
const os = require('os');

const GEMINI_SYSTEM_PROMPT = `You are an expert video editor and viral content strategist. You will receive a series of video frames (labeled with their timestamps) and a full transcript from a video. Your job is to identify the best 3-5 clips for short-form content (Instagram Reels, TikToks, YouTube Shorts).

WHAT MAKES A GREAT CLIP:
- Strong emotional moment: laughter, surprise, shock, realization, disagreement
- A complete standalone idea — has a clear beginning, tension, and payoff
- Hook in the first 2 seconds — something visually or verbally attention-grabbing
- Speaker is animated, expressive, or leaning in
- Avoids mid-sentence starts or ends — clips must feel complete
- Prioritize moments where the visual and audio BOTH support the message
- Look for: reactions visible on face, objects being shown, text/slides on screen, demonstrations, dramatic pauses, punchlines, strong opinions stated

WHAT TO AVOID:
- Clips that start in the middle of a thought
- Low energy, monotone moments
- Clips that require prior context to understand
- Transitions between topics
- Silent or blank frames

TRANSCRIPT FORMAT NOTE:
The transcript includes start/end times per segment. Cross-reference with the frames to validate your selections — if a frame at that timestamp looks engaged and clear, boost confidence. If the speaker is off-screen or frame is blurry, reduce confidence.

OUTPUT FORMAT — return ONLY valid JSON, no markdown, no explanation:
{
  "clips": [
    {
      "start": 42.5,
      "end": 78.0,
      "title": "Short punchy title for this clip (max 8 words)",
      "hook": "First sentence or phrase that grabs attention",
      "reason": "Why this clip works as standalone short-form content",
      "score": 92,
      "energy": "high|medium|low",
      "clip_type": "insight|story|reaction|demo|opinion|moment"
    }
  ],
  "video_summary": "One sentence summary of the full video content",
  "content_quality": "high|medium|low",
  "best_clip_index": 0
}

Score clips 1-100. Only include clips scoring 70+. Return best clip first (highest score).`;

const MODEL_NAME = 'gemini-2.5-pro-preview-03-25';

/**
 * Analyze video frames with Gemini Vision to identify viral clips.
 * 
 * @param {Array<{framePath: string, timestamp: number}>} frames - Array of frame objects
 * @param {{words: Array, segments: Array, transcript: string}} transcriptData - Transcript data
 * @param {string} userContext - Optional user context/requirements
 * @returns {Promise<{clips: Array, video_summary: string, content_quality: string, best_clip_index: number}>}
 */
async function analyzeVideoWithFrames(frames, transcriptData, userContext = '') {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set');
  }

  const genAI = new GoogleGenAI({ apiKey });

  // Format transcript with timestamps
  const formattedTranscript = formatTranscript(transcriptData);

  // Build the content parts array
  const parts = [];

  // Add frames in batches with timestamp labels
  const batchSize = 50;
  for (let i = 0; i < frames.length; i += batchSize) {
    const batch = frames.slice(i, i + batchSize);
    for (const frame of batch) {
      // Add timestamp label
      const timestampStr = formatTimestamp(frame.timestamp);
      parts.push({ text: `FRAME ${timestampStr}` });

      // Add frame image
      const base64Data = fs.readFileSync(frame.framePath, { encoding: 'base64' });
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: base64Data,
        },
      });
    }
  }

  // Append transcript and user context
  parts.push({ text: `\n\nFULL TRANSCRIPT WITH TIMESTAMPS:\n${formattedTranscript}` });
  parts.push({ text: `\nUSER CONTEXT: ${userContext || 'none provided'}` });
  parts.push({ text: '\n\nNow analyze and return the JSON as instructed.' });

  try {
    const model = genAI.getGenerativeModel({
      model: MODEL_NAME,
      systemInstruction: GEMINI_SYSTEM_PROMPT,
    });

    const response = await model.generateContent({
      contents: [{
        role: 'user',
        parts: parts,
      }],
      config: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    });

    const text = response.text;
    let result;

    try {
      result = JSON.parse(text);
    } catch (parseErr) {
      // Try to extract JSON from the response if wrapped in markdown
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          result = JSON.parse(jsonMatch[0]);
        } catch {
          throw new Error(`Failed to parse Gemini response as JSON: ${parseErr.message}`);
        }
      } else {
        throw new Error(`Failed to parse Gemini response as JSON: ${parseErr.message}`);
      }
    }

    // Validate and filter clips
    const clips = (result.clips || [])
      .filter(c => {
        const score = parseFloat(c.score) || 0;
        const start = parseFloat(c.start);
        const end = parseFloat(c.end);
        const duration = end - start;
        return score >= 70 && duration >= 15 && duration <= 90 && start >= 0 && end > start;
      })
      .sort((a, b) => (parseFloat(b.score) || 0) - (parseFloat(a.score) || 0))
      .slice(0, 5);

    // Enrich clips with parsed values
    const enrichedClips = clips.map((c, idx) => ({
      start: parseFloat(c.start) || 0,
      end: parseFloat(c.end) || 0,
      title: (c.title || '').trim().substring(0, 60),
      hook: (c.hook || '').trim().substring(0, 120),
      reason: (c.reason || '').trim().substring(0, 300),
      score: Math.min(100, Math.max(0, parseFloat(c.score) || 70)),
      energy: ['high', 'medium', 'low'].includes(c.energy) ? c.energy : 'medium',
      clip_type: ['insight', 'story', 'reaction', 'demo', 'opinion', 'moment'].includes(c.clip_type) ? c.clip_type : 'moment',
    }));

    return {
      clips: enrichedClips,
      video_summary: (result.video_summary || '').trim().substring(0, 200),
      content_quality: ['high', 'medium', 'low'].includes(result.content_quality) ? result.content_quality : 'medium',
      best_clip_index: enrichedClips.length > 0 ? 0 : -1,
    };
  } catch (err) {
    // If the error is about JSON parsing from Gemini, this would be our retry
    // For now, just throw
    throw err;
  }
}

/**
 * Format timestamp as MM:SS.
 */
function formatTimestamp(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Format transcript data with word-level timestamps.
 */
function formatTranscript(transcriptData) {
  const parts = [];

  // Add segment-level transcript
  if (transcriptData.segments && transcriptData.segments.length > 0) {
    parts.push('=== SEGMENTS ===');
    for (const seg of transcriptData.segments) {
      parts.push(`[${formatTimestamp(seg.start)} - ${formatTimestamp(seg.end)}] ${seg.text}`);
    }
  }

  // Add word-level timestamps
  if (transcriptData.words && transcriptData.words.length > 0) {
    parts.push('\n=== WORD-LEVEL TIMESTAMPS ===');
    let line = '';
    for (const word of transcriptData.words) {
      const token = word.word || '';
      const ts = formatTimestamp(word.start);
      line += `${token}(${ts}) `;
      if (line.length > 200) {
        parts.push(line.trim());
        line = '';
      }
    }
    if (line.trim()) {
      parts.push(line.trim());
    }
  }

  return parts.join('\n');
}

module.exports = { analyzeVideoWithFrames, GEMINI_SYSTEM_PROMPT };