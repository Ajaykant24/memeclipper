const express = require('express');
const { execSync } = require('child_process');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const { extractFrames } = require('../services/frameExtractor');
const { transcribeVideo } = require('../services/transcriber');
const { analyzeVideoWithFrames } = require('../services/geminiVisionAnalyzer');
const { cutClips } = require('../services/clipCutter');

const router = express.Router();

// Configure multer for video uploads
const tempUploadDir = path.join(__dirname, '..', 'temp_uploads');
const framesDir = path.join(__dirname, '..', 'frames');
const clipsDir = path.join(__dirname, '..', 'clips');

fs.mkdirSync(tempUploadDir, { recursive: true });
fs.mkdirSync(framesDir, { recursive: true });
fs.mkdirSync(clipsDir, { recursive: true });

const upload = multer({
  dest: tempUploadDir,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['video/mp4', 'video/quicktime', 'video/x-msvideo', 'video/x-matroska', 'video/webm'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only video files are allowed.'));
    }
  },
});

// ── Fallback transcript-only analysis (when frame extraction fails) ──
async function analyzeTranscriptOnly(transcriptData, userContext = '') {
  const { analyzeVideoWithFrames } = require('../services/geminiVisionAnalyzer');
  // Call a modified version with just transcript
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY not set');

  const { GoogleGenAI } = require('@google/genai');
  const genAI = new GoogleGenAI({ apiKey });

  const prompt = `You are an expert video editor analyzing a transcript (no video frames available). Identify the best 3-5 clips for short-form content.

FULL TRANSCRIPT WITH TIMESTAMPS:
${formatTranscriptSimple(transcriptData)}

${userContext ? `USER CONTEXT: ${userContext}` : ''}

Return ONLY valid JSON with the same structure as defined earlier. Focus on verbal cues: emotional language, punchlines, strong opinions, storytelling moments, questions, dramatic pauses indicated by timestamps.

{
  "clips": [
    {
      "start": 42.5,
      "end": 78.0,
      "title": "Short title",
      "hook": "First sentence",
      "reason": "Why this works",
      "score": 85,
      "energy": "high|medium|low",
      "clip_type": "insight|story|reaction|demo|opinion|moment"
    }
  ],
  "video_summary": "Summary",
  "content_quality": "high|medium|low",
  "best_clip_index": 0
}`;

  const model = genAI.getGenerativeModel({
    model: 'gemini-2.5-pro-preview-03-25',
    systemInstruction: 'You are an expert video editor. Analyze the transcript and return clip timestamps as JSON.',
  });

  const response = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: { temperature: 0.2, responseMimeType: 'application/json' },
  });

  const text = response.text;
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    result = jsonMatch ? JSON.parse(jsonMatch[0]) : { clips: [] };
  }

  const clips = (result.clips || [])
    .filter(c => {
      const score = parseFloat(c.score) || 0;
      const start = parseFloat(c.start);
      const end = parseFloat(c.end);
      const duration = end - start;
      return score >= 50 && duration >= 15 && duration <= 90 && start >= 0 && end > start;
    })
    .sort((a, b) => (parseFloat(b.score) || 0) - (parseFloat(a.score) || 0))
    .slice(0, 5)
    .map(c => ({
      start: parseFloat(c.start) || 0,
      end: parseFloat(c.end) || 0,
      title: (c.title || '').trim().substring(0, 60),
      hook: (c.hook || '').trim().substring(0, 120),
      reason: (c.reason || '').trim().substring(0, 300),
      score: Math.min(100, Math.max(0, parseFloat(c.score) || 50)),
      energy: ['high', 'medium', 'low'].includes(c.energy) ? c.energy : 'medium',
      clip_type: ['insight', 'story', 'reaction', 'demo', 'opinion', 'moment'].includes(c.clip_type) ? c.clip_type : 'moment',
    }));

  return {
    clips,
    video_summary: (result.video_summary || '').trim().substring(0, 200),
    content_quality: ['high', 'medium', 'low'].includes(result.content_quality) ? result.content_quality : 'medium',
    best_clip_index: clips.length > 0 ? 0 : -1,
  };
}

function formatTranscriptSimple(transcriptData) {
  if (transcriptData.segments && transcriptData.segments.length > 0) {
    return transcriptData.segments.map(s =>
      `[${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s] ${s.text}`
    ).join('\n');
  }
  return transcriptData.transcript || '';
}

// ── Helper: Clean up frame files ──
function cleanupFrames(frameObjects) {
  for (const frame of frameObjects) {
    try {
      if (fs.existsSync(frame.framePath)) {
        fs.unlinkSync(frame.framePath);
      }
    } catch (err) {
      // Silently ignore cleanup errors
    }
  }
}

// ── POST /api/clips/generate ──
// Body: { videoUrl: string } or multipart file upload + { userContext?: string }
router.post('/generate', upload.single('video'), async (req, res) => {
  const jobId = uuidv4().slice(0, 8);
  let videoPath = null;
  let frameObjects = [];

  try {
    // Handle video source: uploaded file or URL
    if (req.file) {
      videoPath = req.file.path;
    } else if (req.body.videoUrl) {
      // Download from URL
      const { downloadVideo } = require('../services/videoDownloader');
      const downloadResult = await downloadVideo(req.body.videoUrl);
      if (!downloadResult.success) {
        throw new Error(downloadResult.error || 'Failed to download video');
      }
      videoPath = downloadResult.file_path;
    } else {
      return res.status(400).json({ success: false, error: 'No video file or URL provided' });
    }

    const userContext = req.body.userContext || '';

    // Step 1 & 2: Extract audio → Transcribe
    // We do frame extraction in parallel with audio extraction for efficiency
    const jobFrameDir = path.join(framesDir, jobId);
    fs.mkdirSync(jobFrameDir, { recursive: true });

    // Start both operations in parallel
    const [transcriptData, frames] = await Promise.all([
      transcribeVideo(videoPath).catch(err => {
        console.error(`[${jobId}] Transcription failed:`, err.message);
        throw new Error(`Transcription failed: ${err.message}`);
      }),
      extractFrames(videoPath, jobFrameDir).catch(err => {
        console.error(`[${jobId}] Frame extraction failed, falling back to transcript-only:`, err.message);
        return null; // Will trigger transcript-only fallback
      }),
    ]);

    frameObjects = frames || [];

    // Step 3: Analyze with Gemini Vision (or fallback to transcript-only)
    let analysisResult;
    if (frames && frames.length > 0) {
      try {
        analysisResult = await analyzeVideoWithFrames(frames, transcriptData, userContext);
      } catch (err) {
        console.error(`[${jobId}] Gemini Vision analysis failed:`, err.message);
        // Fallback to transcript-only
        analysisResult = await analyzeTranscriptOnly(transcriptData, userContext);
      }
    } else {
      console.log(`[${jobId}] No frames, using transcript-only analysis`);
      analysisResult = await analyzeTranscriptOnly(transcriptData, userContext);
    }

    // Clean up frames after analysis completes
    try {
      // Delete the frame directory
      if (fs.existsSync(jobFrameDir)) {
        fs.rmSync(jobFrameDir, { recursive: true, force: true });
      }
    } catch (err) {
      // Ignore cleanup errors
    }

    if (!analysisResult.clips || analysisResult.clips.length === 0) {
      throw new Error('No suitable clips found in the video');
    }

    // Step 4: Cut clips using FFmpeg
    const clipResults = await cutClips(videoPath, analysisResult.clips, clipsDir);

    if (clipResults.length === 0) {
      throw new Error('Failed to cut any clips from the video');
    }

    // Generate thumbnails for each clip
    for (const clip of clipResults) {
      try {
        const thumbPath = clip.clipPath.replace('.mp4', '_thumb.jpg');
        const thumbCmd = `ffmpeg -y -hide_banner -loglevel error -i "${clip.clipPath}" -ss 00:00:01 -vframes 1 -q:v 2 "${thumbPath}"`;
        execSync(thumbCmd, { timeout: 30000, stdio: ['ignore', 'ignore', 'pipe'] });
        clip.thumbUrl = clip.clipUrl.replace('.mp4', '_thumb.jpg');
      } catch {
        clip.thumbUrl = null;
      }
    }

    // Build response
    const response = {
      success: true,
      jobId,
      video_summary: analysisResult.video_summary,
      content_quality: analysisResult.content_quality,
      clips: clipResults.map((clip, idx) => ({
        clip_id: clip.clipId,
        clip_url: clip.clipUrl,
        thumb_url: clip.thumbUrl || clip.clipUrl.replace('.mp4', '_thumb.jpg'),
        start_time: clip.start,
        end_time: clip.end,
        hook: clip.title,
        title: clip.title,
        clip_caption: clip.reason,
        virality_score: clip.score,
        score_breakdown: { gemini: clip.score },
      })),
    };

    // Clean up temp video if it was uploaded
    if (req.file && videoPath && fs.existsSync(videoPath)) {
      try { fs.unlinkSync(videoPath); } catch {}
    }

    return res.json(response);
  } catch (err) {
    // Clean up on error
    if (req.file && videoPath && fs.existsSync(videoPath)) {
      try { fs.unlinkSync(videoPath); } catch {}
    }

    // Clean up frames
    cleanupFrames(frameObjects);
    const jobFrameDir = path.join(framesDir, jobId);
    if (fs.existsSync(jobFrameDir)) {
      try { fs.rmSync(jobFrameDir, { recursive: true, force: true }); } catch {}
    }

    return res.status(500).json({
      success: false,
      error: err.message || 'An unexpected error occurred',
    });
  }
});

module.exports = router;