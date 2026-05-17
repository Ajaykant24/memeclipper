/**
 * Transcriber service using Whisper (via Python subprocess)
 * 
 * Returns word-level timestamps and segment-level transcript.
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

/**
 * Transcribe a video/audio file using the local Whisper Python installation.
 * 
 * @param {string} filePath - Path to the video file
 * @returns {Promise<{words: Array<{word: string, start: number, end: number}>, segments: Array<{text: string, start: number, end: number}>, transcript: string}>}
 */
async function transcribeVideo(filePath) {
  // Use the existing Python transcriber - it already outputs word-level timestamps
  // We call it as a subprocess and parse the JSON result
  const scriptPath = path.join(__dirname, '..', 'transcriber.py');
  const outputPath = filePath.replace('.mp4', '_transcript.json');

  try {
    const pythonCmd = `python -c "
import sys, json
sys.path.insert(0, '${__dirname.replace(/\\/g, '\\\\\\\\')}')
sys.path.insert(0, '${path.join(__dirname, '..').replace(/\\/g, '\\\\\\\\')}')
from transcriber import transcribe_video
result = transcribe_video('${filePath.replace(/\\/g, '\\\\\\\\')}')
print(json.dumps(result))
"`;

    const output = execSync(pythonCmd, { encoding: 'utf8', timeout: 600000, maxBuffer: 50 * 1024 * 1024 });
    const result = JSON.parse(output.trim());

    if (!result.success) {
      throw new Error(result.error || 'Transcription failed');
    }

    return {
      words: (result.words || []).map(w => ({
        word: w.word || '',
        start: parseFloat(w.start) || 0,
        end: parseFloat(w.end) || 0,
      })),
      segments: (result.segments || []).map(s => ({
        text: s.text || '',
        start: parseFloat(s.start) || 0,
        end: parseFloat(s.end) || 0,
      })),
      transcript: result.transcript || '',
    };
  } catch (err) {
    // Fallback: try directly calling Python with a simple inline script
    try {
      const script = `
import sys, json, os
sys.path.insert(0, r'${__dirname}')
sys.path.insert(0, r'${path.join(__dirname, '..')}')
os.chdir(r'${path.join(__dirname, '..')}')
from transcriber import transcribe_video
result = transcribe_video(r'${filePath}')
print(json.dumps(result))
`;
      const tmpScript = path.join(__dirname, '..', 'temp_transcribe.py');
      fs.writeFileSync(tmpScript, script);
      const output = execSync(`python "${tmpScript}"`, { encoding: 'utf8', timeout: 600000, maxBuffer: 50 * 1024 * 1024 });
      fs.unlinkSync(tmpScript);
      const result = JSON.parse(output.trim());

      if (!result.success) {
        throw new Error(result.error || 'Transcription failed');
      }

      return {
        words: (result.words || []).map(w => ({
          word: w.word || '',
          start: parseFloat(w.start) || 0,
          end: parseFloat(w.end) || 0,
        })),
        segments: (result.segments || []).map(s => ({
          text: s.text || '',
          start: parseFloat(s.start) || 0,
          end: parseFloat(s.end) || 0,
        })),
        transcript: result.transcript || '',
      };
    } catch (innerErr) {
      throw new Error(`Transcription failed: ${innerErr.message}`);
    }
  }
}

module.exports = { transcribeVideo };