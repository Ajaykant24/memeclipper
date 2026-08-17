import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, API_BASE } from '../api/client'
import { useJob } from '../context/JobContext'
import { useToast } from '../context/ToastContext'

const STEPS = [
  { key: 'download', label: 'Download', note: 'Collecting source footage' },
  { key: 'analyze', label: 'Analyze', note: 'Finding high-retention moments' },
  { key: 'clip', label: 'Clip', note: 'Creating short-form cuts' },
  { key: 'polish', label: 'Polish', note: 'Applying final treatment' },
]

function toAssetUrl(path) {
  return path ? `${API_BASE}${path}` : ''
}

function formatSourceSummary(summary) {
  const aiPicked = summary.gemini || 0
  const topUp = (summary.coverage || 0) + (summary.fallback || 0)
  const signalBoosted = summary.signal || 0
  const total = aiPicked + topUp + signalBoosted
  if (total === 0) return ''
  const parts = [`${aiPicked} AI-picked`]
  if (signalBoosted) parts.push(`${signalBoosted} signal-boosted`)
  if (topUp) parts.push(`${topUp} coverage top-up`)
  return `${total} clip${total === 1 ? '' : 's'}: ${parts.join(', ')}`
}

function resolveStep(progress) {
  if (progress >= 76) return 3
  if (progress >= 51) return 2
  if (progress >= 26) return 1
  return 0
}

function ClipCard({ clip, onOpen }) {
  return (
    <article className="clip-card" onClick={onOpen}>
      <div className="clip-thumb">
        {clip.thumb_url ? (
          <img src={toAssetUrl(clip.thumb_url)} alt={clip.hook || 'Clip thumbnail'} />
        ) : null}
        <div className="clip-thumb-overlay" />
        <div className="clip-thumb-title">{clip.hook || 'Untitled clip'}</div>
      </div>
      <div style={{ padding: 10 }} className="row-between">
        <span className="meta-line">
          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
            edit
          </span>
          Open in editor
        </span>
        <span className="material-symbols-outlined" style={{ color: 'var(--accent)', fontSize: 18 }}>
          arrow_forward
        </span>
      </div>
    </article>
  )
}

export default function Dashboard() {
  const [processing, setProcessing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('')
  const [clips, setClips] = useState([])
  const [textReq, setTextReq] = useState('')
  const [capReq, setCapReq] = useState('')
  const [error, setError] = useState('')
  const [urlInput, setUrlInput] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const navigate = useNavigate()
  const location = useLocation()
  const fileRef = useRef(null)
  const pollRef = useRef(null)
  const { startJob } = useJob()
  const { success, error: showError, warning: showWarning } = useToast()
  const [sourceSummary, setSourceSummary] = useState(null)
  const warnedRef = useRef(false)

  const stopPoll = () => {
    if (!pollRef.current) return
    clearInterval(pollRef.current)
    pollRef.current = null
  }

  useEffect(() => () => stopPoll(), [])

  useEffect(() => {
    const { file, url } = location.state || {}
    if (file) {
      handleFile(file)
    } else if (url) {
      handleUrl(url)
    }
    if (location.state) {
      navigate(location.pathname, { replace: true, state: {} })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFile = async file => {
    if (!file) return
    stopPoll()
    setError('')
    setClips([])
    setProcessing(true)
    setStatus('Uploading')
    setProgress(5)

    try {
      const formData = new FormData()
      formData.append('file', file)
      const response = await api.post('/upload', formData)
      if (!response.data.success) throw new Error(response.data.error || 'Upload failed')
      await kick(response.data.video_id)
      success('File uploaded successfully.')
    } catch (err) {
      const message = err?.message || 'Upload failed.'
      setError(message)
      showError(message)
      setProcessing(false)
    }
  }

  const handleUrl = async url => {
    if (!url?.trim()) return
    stopPoll()
    setError('')
    setClips([])
    setProcessing(true)
    setStatus('Downloading')
    setProgress(5)

    try {
      const formData = new FormData()
      formData.append('url', url.trim())
      const response = await api.post('/download', formData)
      if (!response.data.success) throw new Error(response.data.error || 'Download failed')
      await kick(response.data.video_id)
      success('Video downloaded successfully.')
    } catch (err) {
      const message = err?.message || 'Download failed.'
      setError(message)
      showError(message)
      setProcessing(false)
    }
  }

  const kick = async videoId => {
    try {
      const response = await api.post(`/process/${videoId}`, {
        text_requirements: textReq,
        caption_requirements: capReq,
      })

      if (!response.data.success) throw new Error(response.data.error || 'Processing failed')

      setStatus('Processing')
      setSourceSummary(null)
      warnedRef.current = false
      startJob(videoId, 'Generating clips')

      pollRef.current = setInterval(async () => {
        try {
          const state = await api.get(`/status/${videoId}`)
          const nextProgress = Number(state.data.progress) || 0
          const nextStatus = String(state.data.status || '')
          const normalized = nextStatus.toLowerCase()

          setProgress(nextProgress)
          setStatus(nextStatus)

          const gapWarning = state.data.candidate_gap_warning
          if (gapWarning && !warnedRef.current) {
            warnedRef.current = true
            showWarning(gapWarning)
          }

          if (normalized === 'done') {
            stopPoll()
            const readyClips = state.data.clips || []
            setClips(readyClips)
            setProcessing(false)
            setSourceSummary(state.data.candidate_source_summary || null)
            success(`Generated ${readyClips.length} clips.`)
            if (state.data.project_id) {
              navigate(`/projects/${state.data.project_id}`)
            }
          } else if (normalized === 'failed' || normalized === 'interrupted') {
            stopPoll()
            const message = state.data.error || 'Processing failed.'
            setError(message)
            showError(message)
            setProcessing(false)
          }
        } catch {
          stopPoll()
          const message = 'Lost connection to server.'
          setError(message)
          showError(message)
          setProcessing(false)
        }
      }, 2000)
    } catch (err) {
      const message = err?.message || 'Processing failed.'
      setError(message)
      showError(message)
      setProcessing(false)
    }
  }

  const stepIndex = resolveStep(progress)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Studio</h1>
          <p className="page-subtitle">Paste a link or upload a video. Clips open directly in the editor.</p>
        </div>
      </header>

      {error && (
        <div className="error-box">
          <div className="row">
            <span className="material-symbols-outlined" style={{ color: '#be123c', fontSize: 18 }}>
              error
            </span>
            <span className="error-text">{error}</span>
          </div>
        </div>
      )}

      {!processing && clips.length === 0 && (
        <section className="studio-grid">
          <div className="glass-strong section-pad stack anim-fade-up">
            <form
              className="stack"
              onSubmit={event => {
                event.preventDefault()
                if (urlInput.trim()) handleUrl(urlInput.trim())
              }}
            >
              <label className="stack" style={{ gap: 6 }}>
                <span className="text-label">Video URL</span>
                <div className="row-wrap">
                  <input
                    className="glass-input"
                    type="url"
                    placeholder="https://youtube.com/watch?v=..."
                    value={urlInput}
                    onChange={event => setUrlInput(event.target.value)}
                    style={{ flex: 1, minWidth: 240 }}
                  />
                  <button type="submit" className="btn btn-solid-white">
                    <span className="material-symbols-outlined" style={{ fontSize: 17, fontVariationSettings: "'FILL' 1" }}>
                      bolt
                    </span>
                    Generate
                  </button>
                </div>
              </label>
            </form>

            <div className="divider">or upload source</div>

            <input
              ref={fileRef}
              type="file"
              accept="video/*"
              style={{ display: 'none' }}
              onChange={event => {
                const file = event.target.files?.[0]
                if (file) handleFile(file)
              }}
            />

            <div
              className={`dropzone${dragOver ? ' drag' : ''}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={event => {
                event.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={event => {
                event.preventDefault()
                setDragOver(false)
                const file = event.dataTransfer.files?.[0]
                if (file && file.type.startsWith('video/')) handleFile(file)
              }}
            >
              <span className="material-symbols-outlined">upload_file</span>
              <div style={{ fontSize: 14, fontWeight: 600 }}>Click or drop video file</div>
              <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>MP4, MOV, AVI</div>
            </div>

            <div className="grid grid-2">
              <label className="stack" style={{ gap: 6 }}>
                <span className="text-label">Clip directions (optional)</span>
                <textarea
                  className="glass-input"
                  rows={4}
                  value={textReq}
                  onChange={event => setTextReq(event.target.value)}
                  placeholder="Example: focus on high-energy moments and hooks."
                />
              </label>
              <label className="stack" style={{ gap: 6 }}>
                <span className="text-label">Caption directions (optional)</span>
                <textarea
                  className="glass-input"
                  rows={4}
                  value={capReq}
                  onChange={event => setCapReq(event.target.value)}
                  placeholder="Example: concise caption with CTA and hashtags."
                />
              </label>
            </div>
          </div>

          <aside className="glass-thin section-pad stack anim-fade-up-1">
            <div className="sidebar-title">How it works</div>
            <div className="stack" style={{ gap: 10 }}>
              {STEPS.map((step, index) => (
                <div key={step.key} className="row" style={{ alignItems: 'flex-start' }}>
                  <span className="badge badge-glass" style={{ minWidth: 28, justifyContent: 'center' }}>
                    {index + 1}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{step.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-soft)', lineHeight: 1.5 }}>{step.note}</div>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </section>
      )}

      {processing && (
        <section className="glass-strong section-pad stack anim-scale-in">
          <div className="row-between">
            <div>
              <h2 style={{ margin: 0, fontSize: 22 }}>Processing Video</h2>
              <p style={{ margin: '6px 0 0', color: 'var(--text-soft)', fontSize: 13 }}>
                {status || 'Preparing job'} • You can navigate away and keep working.
              </p>
            </div>
            <span className="badge badge-accent">{progress}%</span>
          </div>

          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>

          <div className="grid grid-4">
            {STEPS.map((step, index) => {
              const active = index === stepIndex
              const done = index < stepIndex
              return (
                <article
                  key={step.key}
                  className="glass-thin section-pad"
                  style={{
                    borderColor: active ? 'color-mix(in srgb, var(--accent) 38%, white)' : undefined,
                    background: active ? 'var(--accent-soft)' : undefined,
                  }}
                >
                  <div className="row" style={{ marginBottom: 8 }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 18, color: done ? 'var(--success)' : 'var(--accent)' }}>
                      {done ? 'check_circle' : 'radio_button_checked'}
                    </span>
                    <strong style={{ fontSize: 13 }}>{step.label}</strong>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-soft)', lineHeight: 1.5 }}>{step.note}</p>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {!processing && clips.length > 0 && (
        <section className="stack anim-fade-up">
          <div className="page-header">
            <div>
              <h2 className="page-title" style={{ fontSize: 22 }}>
                {clips.length} Clip{clips.length === 1 ? '' : 's'} Ready
              </h2>
              <p className="page-subtitle">Open any clip to edit in real time.</p>
              {sourceSummary && (
                <p className="page-subtitle" style={{ fontSize: 12, opacity: 0.75 }}>
                  {formatSourceSummary(sourceSummary)}
                </p>
              )}
            </div>

            <button
              className="btn btn-glass"
              onClick={() => {
                setClips([])
                setProgress(0)
                setStatus('')
              }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
                restart_alt
              </span>
              New Source
            </button>
          </div>

          <div className="clip-grid">
            {clips.map(clip => (
              <ClipCard
                key={clip.clip_id}
                clip={clip}
                onOpen={() => {
                  const editorClip = { ...clip }
                  const editorClips = clips.map(item => ({ ...item }))
                  localStorage.setItem('editClip', JSON.stringify(editorClip))
                  localStorage.setItem('editClipList', JSON.stringify(editorClips))
                  localStorage.removeItem('editClipProjectId')
                  navigate(`/editor/${clip.clip_id}`)
                }}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
