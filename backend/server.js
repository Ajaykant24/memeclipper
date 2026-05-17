require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 8000;

// Middleware
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static clips
const clipsDir = path.join(__dirname, 'clips');
fs.mkdirSync(clipsDir, { recursive: true });
app.use('/clips', express.static(clipsDir));

// Routes
const clipGenerateRouter = require('./routes/clipGenerate');
app.use('/api/clips', clipGenerateRouter);

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ClipAI API is running!', version: '2.0', engine: 'Gemini Vision + FFmpeg' });
});

// Legacy support — proxy Python-style endpoints to keep frontend working
// The frontend expects /upload, /download, /process/{video_id}, /status/{video_id}
// We expose these as simple wrappers

const { execSync } = require('child_process');
const { v4: uuidv4 } = require('uuid');

const uploadDir = path.join(__dirname, 'uploads');
const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(uploadDir, { recursive: true });
fs.mkdirSync(dataDir, { recursive: true });

// Legacy upload endpoint
app.post('/upload', (req, res) => {
  // Forward to multer-based upload in clipGenerate
  res.status(400).json({ success: false, error: 'Use POST /api/clips/generate with multipart/form-data' });
});

// Legacy status endpoint
app.get('/status/:videoId', (req, res) => {
  const jobsFile = path.join(dataDir, 'jobs.json');
  try {
    const jobs = JSON.parse(fs.readFileSync(jobsFile, 'utf8') || '{}');
    const job = jobs[req.params.videoId];
    if (job) return res.json(job);
  } catch {}
  res.json({ status: 'not found' });
});

// Legacy projects library
app.get('/projects/library', (req, res) => {
  const projectsFile = path.join(dataDir, 'projects.json');
  try {
    const projects = JSON.parse(fs.readFileSync(projectsFile, 'utf8') || '[]');
    return res.json({ projects });
  } catch {}
  res.json({ projects: [] });
});

// Legacy project delete (new endpoint)
app.delete('/projects/:projectId', (req, res) => {
  const projectsFile = path.join(dataDir, 'projects.json');
  try {
    let projects = JSON.parse(fs.readFileSync(projectsFile, 'utf8') || '[]');
    const project = projects.find(p => p.project_id === req.params.projectId);
    if (!project) return res.status(404).json({ success: false, error: 'Project not found' });

    // Clean up associated files
    const { deleteProjectFiles } = require('./services/cleanup');
    deleteProjectFiles(project, dataDir, clipsDir, uploadDir);

    projects = projects.filter(p => p.project_id !== req.params.projectId);
    fs.writeFileSync(projectsFile, JSON.stringify(projects, null, 2));
    return res.json({ success: true, message: 'Project deleted' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Legacy clip serve
app.get('/clips/:filename', (req, res) => {
  const filepath = path.join(clipsDir, req.params.filename);
  if (fs.existsSync(filepath)) return res.sendFile(filepath);
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  console.log(`ClipAI API v2 running on http://localhost:${PORT}`);
  console.log(`Engine: FFmpeg + Gemini Vision (gemini-2.5-pro-preview-03-25)`);
});