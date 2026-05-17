const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * cutClips(videoPath, clips, outputDir)
 * For each clip definition, run ffmpeg to cut the segment with 0.5s padding.
 * 
 * @param {string} videoPath - Path to the source video
 * @param {Array<{start: number, end: number, title: string, score: number, reason: string}>} clips - Clip definitions
 * @param {string} outputDir - Directory to write output clips
 * @returns {Promise<Array<{clipPath: string, clipUrl: string, title: string, score: number, reason: string, start: number, end: number}>>}
 */
async function cutClips(videoPath, clips, outputDir) {
  // Ensure output directory exists
  fs.mkdirSync(outputDir, { recursive: true });

  // Get video duration to validate bounds
  let duration = 0;
  try {
    const probeCmd = `ffprobe -v quiet -print_format json -show_format "${videoPath}"`;
    const probeOut = execSync(probeCmd, { encoding: 'utf8', timeout: 15000 });
    const probeData = JSON.parse(probeOut);
    duration = parseFloat(probeData?.format?.duration || 0);
  } catch (err) {
    throw new Error(`Failed to probe video duration: ${err.message}`);
  }

  const results = [];

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    let start = Math.max(0, parseFloat(clip.start) || 0);
    let end = Math.min(duration, parseFloat(clip.end) || 0);

    // Add 0.5s padding to start (subtract 0.5s)
    start = Math.max(0, start - 0.5);

    // Add 0.5s padding to end
    end = Math.min(duration, end + 0.5);

    // Validate
    if (end - start < 15) {
      // Clip too short after padding - skip or extend
      end = Math.min(duration, start + 15);
    }

    if (end - start > 90) {
      // Clip too long - trim
      end = start + 90;
    }

    if (start >= end || end - start < 10) {
      continue; // Skip invalid clips
    }

    const clipId = `clip_${Date.now()}_${i}`;
    const outputPath = path.join(outputDir, `${clipId}.mp4`);

    const ffmpegCmd = [
      'ffmpeg',
      '-y', '-hide_banner', '-loglevel', 'error',
      '-ss', start.toString(),
      '-i', `"${videoPath}"`,
      '-t', (end - start).toString(),
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '23',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-avoid_negative_ts', 'make_zero',
      '-movflags', '+faststart',
      `"${outputPath}"`,
    ].join(' ');

    try {
      execSync(ffmpegCmd, { timeout: 120000, stdio: ['ignore', 'ignore', 'pipe'] });

      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        results.push({
          clipId,
          clipPath: outputPath,
          clipUrl: `/clips/${clipId}.mp4`,
          title: (clip.title || `Clip ${i + 1}`).trim(),
          score: Math.round(parseFloat(clip.score) || 70),
          reason: (clip.reason || '').trim(),
          start: Math.round(start * 100) / 100,
          end: Math.round(end * 100) / 100,
          duration: Math.round((end - start) * 100) / 100,
        });
      }
    } catch (err) {
      console.error(`Failed to cut clip ${i}: ${err.message}`);
      // Continue with other clips
    }
  }

  return results;
}

module.exports = { cutClips };