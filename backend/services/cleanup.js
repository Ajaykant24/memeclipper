const fs = require('fs');
const path = require('path');

/**
 * Delete all files associated with a project.
 * @param {object} project - Project object with video_id, clips, project_id
 * @param {string} dataDir - Data directory path
 * @param {string} clipsDir - Clips directory path
 * @param {string} uploadDir - Upload directory path
 */
function deleteProjectFiles(project, dataDir, clipsDir, uploadDir) {
  const videoId = project.video_id || '';
  const projectId = project.project_id || '';

  // Delete uploaded video file
  const videoPath = path.join(uploadDir, `${videoId}.mp4`);
  if (fs.existsSync(videoPath)) {
    try { fs.unlinkSync(videoPath); } catch {}
  }

  // Delete title and meta files
  for (const ext of ['.title', '.meta']) {
    const fpath = path.join(uploadDir, `${videoId}${ext}`);
    if (fs.existsSync(fpath)) {
      try { fs.unlinkSync(fpath); } catch {}
    }
  }

  // Delete audio file
  const audioPath = path.join(uploadDir, `${videoId}_audio.wav`);
  if (fs.existsSync(audioPath)) {
    try { fs.unlinkSync(audioPath); } catch {}
  }

  // Delete clip files
  const clips = project.clips || [];
  for (const clip of clips) {
    const clipId = clip.clip_id || '';
    const clipPath = path.join(clipsDir, `${clipId}.mp4`);
    if (fs.existsSync(clipPath)) {
      try { fs.unlinkSync(clipPath); } catch {}
    }
    const thumbPath = path.join(clipsDir, `${clipId}_thumb.jpg`);
    if (fs.existsSync(thumbPath)) {
      try { fs.unlinkSync(thumbPath); } catch {}
    }
  }

  // Remove job entry
  const jobsFile = path.join(dataDir, 'jobs.json');
  try {
    const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8') || '{}');
    delete jobs[videoId];
    fs.writeFileSync(jobsFile, JSON.stringify(jobs, null, 2));
  } catch {}

  // Clean up upload entries
  if (uploadDir && fs.existsSync(uploadDir)) {
    const files = fs.readdirSync(uploadDir);
    for (const fname of files) {
      if (fname.startsWith(videoId)) {
        const fpath = path.join(uploadDir, fname);
        try { fs.unlinkSync(fpath); } catch {}
      }
    }
  }
}

module.exports = { deleteProjectFiles };