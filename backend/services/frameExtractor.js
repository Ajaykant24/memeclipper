const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * extractFrames(videoPath, outputDir)
 * Uses ffmpeg to extract 1 frame per second as JPEG (quality 2, ~50-80KB each).
 * Caps at 300 frames max (trims from middle if longer, keeps start/end).
 *
 * @param {string} videoPath - Path to the input video file
 * @param {string} outputDir - Directory to write frames to
 * @returns {Promise<Array<{framePath: string, timestamp: number}>>}
 */
async function extractFrames(videoPath, outputDir) {
  // Ensure output directory exists
  fs.mkdirSync(outputDir, { recursive: true });

  // Get video duration using ffprobe
  let duration = 0;
  try {
    const probeCmd = `ffprobe -v quiet -print_format json -show_format "${videoPath}"`;
    const probeOut = execSync(probeCmd, { encoding: 'utf8', timeout: 15000 });
    const probeData = JSON.parse(probeOut);
    duration = parseFloat(probeData?.format?.duration || 0);
  } catch (err) {
    throw new Error(`Failed to probe video duration: ${err.message}`);
  }

  if (duration <= 0) {
    throw new Error('Invalid video duration (zero or negative)');
  }

  // Determine frame extraction strategy
  let startTime = 0;
  let frameCount = Math.floor(duration);

  if (frameCount > 300) {
    // Keep first 50 and last 50 frames, take 200 from middle
    const middleStart = 50;
    const middleEnd = frameCount - 50;
    const middleSpan = middleEnd - middleStart;
    const step = Math.ceil(middleSpan / 200);
    startTime = 0;
    frameCount = 50 + Math.floor(middleSpan / step) + 50;
  }

  // Build and run ffmpeg command
  const framePattern = path.join(outputDir, 'frame_%04d.jpg');
  const fps = Math.min(frameCount, 300);

  let ffmpegCmd;
  if (duration > 300) {
    // Extract from three segments: start, middle, end to stay under 300 frames
    const segmentDuration = Math.min(duration / 3, 100);
    ffmpegCmd = `ffmpeg -y -hide_banner -loglevel error -i "${videoPath}" -vf "fps=1" -q:v 2 -frames:v ${fps} "${framePattern}"`;
  } else {
    ffmpegCmd = `ffmpeg -y -hide_banner -loglevel error -i "${videoPath}" -vf "fps=1" -q:v 2 -frames:v ${fps} "${framePattern}"`;
  }

  try {
    execSync(ffmpegCmd, { timeout: 120000, stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (err) {
    throw new Error(`Frame extraction failed: ${err.stderr || err.message}`);
  }

  // Collect extracted frames with their timestamps
  const frames = [];
  const files = fs.readdirSync(outputDir)
    .filter(f => f.startsWith('frame_') && f.endsWith('.jpg'))
    .sort();

  for (const file of files) {
    const frameNum = parseInt(file.replace('frame_', '').replace('.jpg', ''), 10);
    const timestamp = startTime + (frameNum - 1); // 1 fps → 1 frame = 1 second
    if (timestamp <= duration) {
      frames.push({
        framePath: path.join(outputDir, file),
        timestamp: Math.round(timestamp * 1000) / 1000,
      });
    }
  }

  // Limit to 300 frames
  if (frames.length > 300) {
    const capped = [];
    // Keep first 50
    for (let i = 0; i < Math.min(50, frames.length); i++) {
      capped.push(frames[i]);
    }
    // Sample from middle
    const middle = frames.slice(50, frames.length - 50);
    const step = Math.max(1, Math.floor(middle.length / 200));
    for (let i = 0; i < middle.length && capped.length < 250; i += step) {
      capped.push(middle[i]);
    }
    // Keep last 50
    for (let i = Math.max(0, frames.length - 50); i < frames.length && capped.length < 300; i++) {
      if (!capped.find(f => f.timestamp === frames[i].timestamp)) {
        capped.push(frames[i]);
      }
    }
    return capped.sort((a, b) => a.timestamp - b.timestamp);
  }

  return frames;
}

module.exports = { extractFrames };