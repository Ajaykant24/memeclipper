const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

/**
 * Download a video from a URL using yt-dlp (Python).
 * Falls back to direct download if yt-dlp fails.
 * 
 * @param {string} url - Video URL
 * @param {object} options - Options
 * @param {string} options.outputDir - Output directory (default: uploads/)
 * @returns {Promise<{success: boolean, file_path?: string, video_id?: string, title?: string, error?: string}>}
 */
async function downloadVideo(url, options = {}) {
  const outputDir = options.outputDir || path.join(__dirname, '..', 'temp_uploads');
  fs.mkdirSync(outputDir, { recursive: true });

  const videoId = crypto.randomBytes(4).toString('hex');
  const outputPath = path.join(outputDir, `${videoId}.mp4`);

  try {
    // Try yt-dlp first (Python-based)
    const cmd = `yt-dlp --no-warnings --print-json -f "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best" -o "${outputPath}" "${url}"`;
    const result = execSync(cmd, { encoding: 'utf8', timeout: 300000, maxBuffer: 50 * 1024 * 1024 });

    // Parse yt-dlp output for title and metadata
    let title = 'Downloaded Video';
    try {
      const info = JSON.parse(result.split('\n').find(l => l.startsWith('{')) || '{}');
      title = info.title || title;
    } catch {}

    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      return {
        success: true,
        file_path: outputPath,
        video_id: videoId,
        title: title,
      };
    }

    throw new Error('yt-dlp produced no output file');
  } catch (err) {
    // If the output file exists despite the error, return it
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      return {
        success: true,
        file_path: outputPath,
        video_id: videoId,
        title: 'Downloaded Video',
      };
    }

    // Try a simpler download approach
    try {
      // Use ffmpeg to download
      const ffmpegCmd = `ffmpeg -y -hide_banner -loglevel error -i "${url}" -c copy -bsf:a aac_adtstoasc "${outputPath}"`;
      execSync(ffmpegCmd, { timeout: 300000, stdio: ['ignore', 'ignore', 'pipe'] });

      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        return {
          success: true,
          file_path: outputPath,
          video_id: videoId,
          title: 'Downloaded Video',
        };
      }
    } catch {}

    return {
      success: false,
      error: `Failed to download video: ${err.message}`,
    };
  }
}

module.exports = { downloadVideo };