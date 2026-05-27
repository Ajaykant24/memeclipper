import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, API_BASE } from '../api/client'

const STAGE_W = 405
const STAGE_H = 720
const EXPORT_H = 1920
const EXPORT_SCALE = EXPORT_H / STAGE_H
const DEFAULT_CROP_RATIO = '3:2'
const PREVIEW_VERTICAL_SHIFT = 39
const TEXT_LINE_LIMIT = 32
const TEXT_MAX_LINES = 3
const TEXT_VIDEO_GAP = 14

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

// ── helpers ───────────────────────────────────────────────────────────────────
function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function wrapOverlayText(value) {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (!words.length) return []
  const lines = []
  let currentLine = ''

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]
    currentLine = currentLine ? `${currentLine} ${word}` : word
    if (lines.length === TEXT_MAX_LINES - 1) {
      const remainder = [currentLine, ...words.slice(index + 1)].filter(Boolean).join(' ')
      if (remainder) lines.push(remainder)
      return lines
    }
    if (currentLine.length >= TEXT_LINE_LIMIT) {
      lines.push(currentLine)
      currentLine = ''
    }
  }

  if (currentLine) lines.push(currentLine)
  return lines
}

function getPreviewBox() {
  const scale = Math.min((STAGE_W * 0.9) / 3, (STAGE_H * 0.78) / 2)
  const w = 3 * scale
  const h = 2 * scale
  return {
    l: (STAGE_W - w) / 2,
    t: (STAGE_H - h) / 2 + PREVIEW_VERTICAL_SHIFT,
    w,
    h,
  }
}

function buildRepurposePreview(clip) {
  const text = clip?.overlay_texts?.[0] || clip?.hook || ''
  const videoBox = getPreviewBox()
  const lines = wrapOverlayText(text)
  const fontSize = 42
  const maxLineChars = Math.max(...lines.map(line => line.length), 1)
  const textSideMargin = clamp(videoBox.w * 0.1, 22, 44)
  const textW = Math.max(90, videoBox.w - textSideMargin * 2)
  const overflowSafeSize = Math.floor(textW / (maxLineChars * 0.56))
  const renderedFontSize = clamp(Math.min(fontSize, overflowSafeSize || fontSize), 14, fontSize)
  const lineH = renderedFontSize * 1.32
  const textH = lines.length * lineH
  const textBox = {
    x: videoBox.l + videoBox.w / 2 - textW / 2,
    y: clamp(videoBox.t - TEXT_VIDEO_GAP - textH, 12, STAGE_H - textH - 12),
    w: textW,
  }

  return { text, lines, videoBox, textBox, fontSize: renderedFontSize }
}

function makeOverlayImage({ lines, textBox, fontSize }) {
  if (!lines.length) return ''
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(STAGE_W * EXPORT_SCALE)
  canvas.height = EXPORT_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const exportFontSize = fontSize * EXPORT_SCALE
  const exportBox = {
    x: textBox.x * EXPORT_SCALE,
    y: textBox.y * EXPORT_SCALE,
    w: textBox.w * EXPORT_SCALE,
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = `800 ${exportFontSize}px Arial, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`
  ctx.textBaseline = 'top'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'

  const lineHeight = exportFontSize * 1.25
  const gap = Math.round(exportFontSize * 0.18)
  const x = exportBox.x + exportBox.w / 2
  lines.forEach((line, index) => {
    ctx.fillText(line, x, exportBox.y + index * (lineHeight + gap))
  })

  return canvas.toDataURL('image/png')
}

const STATUS_LABEL = {
  queued: 'Queued',
  probing: 'Reading video…',
  cropping: 'Cropping…',
  composing: 'Composing…',
  analyzing: 'Analyzing…',
  generating_ai: 'AI generating hooks…',
  rendering: 'Rendering…',
  finalizing: 'Finalizing…',
  done: 'Done',
  failed: 'Failed',
  interrupted: 'Interrupted',
}

const STATUS_COLOR = {
  queued: '#6366f1',
  probing: '#6366f1',
  cropping: '#ffdb00',
  composing: '#ffdb00',
  analyzing: '#ffdb00',
  generating_ai: '#ffdb00',
  rendering: '#ffdb00',
  finalizing: '#16a34a',
  done: '#16a34a',
  failed: '#e11d48',
  interrupted: '#e11d48',
}

function isRepurposeProject(project) {
  const projectId = String(project?.project_id || '').toLowerCase()
  const clips = Array.isArray(project?.clips) ? project.clips : []
  return (
    projectId.includes('_rep') ||
    clips.some(clip => {
      const source = String(clip?.analysis_source || clip?.clip_id || clip?.clip_url || '').toLowerCase()
      return source.includes('repurpose') || source.includes('repurposed')
    })
  )
}

// ── Delete confirmation modal ─────────────────────────────────────────────────
function DeleteModal({ project, onConfirm, onCancel }) {
  const [deleting, setDeleting] = useState(false)
  if (!project) return null

  const handleCancel = (e) => { if (e) e.stopPropagation(); onCancel() }
  const handleDelete = async (e) => {
    if (e) e.stopPropagation()
    setDeleting(true)
    try {
      await api.delete(`/projects/${project.project_id}`)
      onConfirm(project.project_id)
    } catch (err) {
      console.error('Delete failed:', err)
      setDeleting(false)
      onCancel()
    }
  }
  const handleBackdropClick = (e) => { if (e.target === e.currentTarget) onCancel() }

  return (
    <div className="modal-backdrop" onClick={handleBackdropClick}>
      <div className="modal-dialog">
        <div className="modal-icon">
          <span className="material-symbols-outlined" style={{ fontSize: 32, color: '#e11d48' }}>delete_forever</span>
        </div>
        <h3 className="modal-title">Delete "{project.title || 'Untitled Project'}"?</h3>
        <p className="modal-desc">
          This will permanently delete the project, all its clips, and the uploaded video. This action cannot be undone.
        </p>
        <div className="modal-actions">
          <button className="btn btn-glass btn-sm" type="button" onClick={handleCancel} disabled={deleting}>Cancel</button>
          <button className="btn btn-sm" type="button" style={{ background: '#e11d48', color: '#fff', border: 'none' }} onClick={handleDelete} disabled={deleting}>
            {deleting ? (
              <><span className="material-symbols-outlined anim-spin" style={{ fontSize: 16 }}>progress_activity</span> Deleting…</>
            ) : (
              <><span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span> Delete project</>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Processing Job Card ───────────────────────────────────────────────────────
function ProcessingCard({ job, onComplete }) {
  const color = STATUS_COLOR[job.status] || '#6366f1'
  const label = STATUS_LABEL[job.status] || job.status
  const progress = job.progress ?? 0
  const failed = job.status === 'failed' || job.status === 'interrupted'
  const done = job.status === 'done'
  const fileName = job.file_name || `Job ${job.job_id}`

  useEffect(() => {
    if (done) {
      // Notify parent to refresh projects
      const t = setTimeout(() => onComplete?.(), 1200)
      return () => clearTimeout(t)
    }
  }, [done, onComplete])

  return (
    <article className="bento-card" style={{
      border: `1px solid ${failed ? 'rgba(225,29,72,0.25)' : 'rgba(99,102,241,0.25)'}`,
      background: failed
        ? 'rgba(225,29,72,0.04)'
        : done
          ? 'rgba(22,163,74,0.04)'
          : 'rgba(99,102,241,0.04)',
      cursor: 'default',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* Animated shimmer while processing */}
      {!failed && !done && (
        <div style={{
          position:'absolute', inset:0, pointerEvents:'none',
          background:'linear-gradient(90deg, transparent 0%, rgba(99,102,241,0.07) 50%, transparent 100%)',
          animation:'proj-shimmer 2s ease-in-out infinite',
        }}/>
      )}

      <div style={{ padding: '16px 16px 0' }}>
        {/* Status badge */}
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:14 }}>
          {!failed && !done && (
            <span className="material-symbols-outlined anim-spin" style={{ fontSize:16, color }}>progress_activity</span>
          )}
          {done && (
            <span className="material-symbols-outlined" style={{ fontSize:16, color, fontVariationSettings:"'FILL' 1" }}>check_circle</span>
          )}
          {failed && (
            <span className="material-symbols-outlined" style={{ fontSize:16, color, fontVariationSettings:"'FILL' 1" }}>error</span>
          )}
          <span style={{ fontSize:12, fontWeight:700, color, textTransform:'uppercase', letterSpacing:'0.06em' }}>
            {failed ? 'Processing failed' : done ? 'Clips ready!' : 'Processing…'}
          </span>
        </div>

        {/* File name */}
        <div style={{ fontSize:13, fontWeight:600, color:'var(--color-text-primary)', marginBottom:6, wordBreak:'break-all', lineClamp:1, overflow:'hidden', whiteSpace:'nowrap', textOverflow:'ellipsis' }}>
          {fileName}
        </div>

        {/* Current step */}
        <div style={{ fontSize:11, color:'var(--color-text-secondary)', marginBottom:14 }}>
          {failed ? (job.error || 'An error occurred') : label}
        </div>

        {/* Progress bar */}
        {!failed && (
          <div style={{ height:4, background:'var(--color-border)', borderRadius:4, overflow:'hidden', marginBottom:14 }}>
            <div style={{
              height:'100%', borderRadius:4, transition:'width 0.6s ease',
              background: done
                ? 'linear-gradient(90deg, #16a34a, #22c55e)'
                : `linear-gradient(90deg, ${color}, #ffdb00)`,
              width: done ? '100%' : `${Math.max(progress, 8)}%`,
            }}/>
          </div>
        )}

        {/* Progress % */}
        {!failed && !done && (
          <div style={{ fontSize:11, color:'var(--color-text-secondary)', marginBottom:14 }}>{progress}% complete</div>
        )}
      </div>
    </article>
  )
}

// ── Skeleton card ─────────────────────────────────────────────────────────────
function BentoSkeleton() {
  return (
    <article className="bento-card bento-skeleton">
      <div className="bento-thumb bento-thumb-skeleton" />
      <div className="bento-body">
        <div className="sk-line" style={{ width: '68%', height: 14 }} />
        <div className="sk-line" style={{ width: '42%', height: 11, marginTop: 8 }} />
      </div>
    </article>
  )
}

// ── Thumbnail with fallback wave ──────────────────────────────────────────────
function BentoThumb({ src, title }) {
  const [err, setErr] = useState(false)
  const [loaded, setLoaded] = useState(false)

  return (
    <div className="bento-thumb">
      {!loaded && !err && <div className="bento-thumb-skeleton" />}
      {src && !err ? (
        <img src={src} alt={title} onLoad={() => setLoaded(true)} onError={() => setErr(true)} style={{ opacity: loaded ? 1 : 0, transition: 'opacity 300ms ease' }}/>
      ) : (
        <div className="bento-wave-fallback" aria-hidden="true">
          <svg viewBox="0 0 240 135" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="wg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffdb00" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#ffdb00" stopOpacity="0.10" />
              </linearGradient>
            </defs>
            <rect width="240" height="135" fill="#111" />
            <rect width="240" height="135" fill="url(#wg)" />
            <path className="wave-path w1" d="M-20 80 Q60 40 140 80 Q220 120 300 80" stroke="rgba(255,219,0,0.22)" strokeWidth="1.5" fill="none" />
            <path className="wave-path w2" d="M-20 95 Q70 60 150 95 Q230 130 310 95" stroke="rgba(139,92,246,0.16)" strokeWidth="1.5" fill="none" />
            <path className="wave-path w3" d="M-20 65 Q50 30 130 65 Q210 100 290 65" stroke="rgba(255,219,0,0.12)" strokeWidth="1" fill="none" />
          </svg>
          <span className="material-symbols-outlined" style={{ position: 'absolute', fontSize: 28, color: 'rgba(255,255,255,0.12)', fontVariationSettings: "'FILL' 1" }}>movie</span>
        </div>
      )}
      <div className="bento-thumb-overlay" />
    </div>
  )
}

// ── Bento project card ────────────────────────────────────────────────────────
function BentoCard({ project, onOpen, onDelete, selectable = false, selected = false, onSelect }) {
  const clipCount = project.clips?.length || 0
  const firstThumb = project.clips?.[0]?.thumb_url
  const thumbSrc = firstThumb ? `${API_BASE}${firstThumb}` : ''
  const handleOpen = () => {
    if (selectable) {
      onSelect?.(project.project_id)
    } else {
      onOpen()
    }
  }

  return (
    <article className={`bento-card${selectable ? ' project-selectable' : ''}${selected ? ' selected' : ''}`} tabIndex={0} role="button" aria-label={`${selectable ? selected ? 'Deselect' : 'Select' : 'Open'} ${project.title || 'Untitled Project'}`}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleOpen() }}>
      {selectable ? (
        <button
          className="project-select-check"
          type="button"
          onClick={e => { e.stopPropagation(); onSelect?.(project.project_id) }}
          aria-label={`${selected ? 'Deselect' : 'Select'} ${project.title || 'Untitled Project'}`}
          aria-pressed={selected}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{selected ? 'check_circle' : 'radio_button_unchecked'}</span>
        </button>
      ) : null}
      <div className="bento-card-click" onClick={handleOpen}>
        <BentoThumb src={thumbSrc} title={project.title || 'Project thumbnail'} />
        <div className="bento-badge-wrap">
          <span className="bento-clip-badge">
            <span className="bento-status-dot" />
            {clipCount} clip{clipCount !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="bento-body">
          <div className="bento-body-left">
            <h3 className="bento-title">{project.title || 'Untitled Project'}</h3>
            <p className="bento-meta">
              <span className="material-symbols-outlined" style={{ fontSize: 12 }}>calendar_today</span>
              {formatDate(project.created_at)}
            </p>
          </div>
          <div className="bento-arrow" aria-hidden="true">
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_forward</span>
          </div>
        </div>
      </div>
      {!selectable ? (
        <button className="bento-delete-btn" onClick={e => { e.stopPropagation(); onDelete(project) }} title="Delete project" aria-label={`Delete ${project.title || 'Untitled Project'}`}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
        </button>
      ) : null}
    </article>
  )
}

function RepurposeProjectCard({ project, onEdit, onDelete, selectable = false, selected = false, onSelect }) {
  const [downloading, setDownloading] = useState(false)
  const clip = project.clips?.[0] || {}
  const clipUrl = clip.clip_url ? `${API_BASE}${clip.clip_url}` : ''
  const title = clip.hook || project.title || 'Repurposed clip'
  const preview = useMemo(() => buildRepurposePreview(clip), [clip])
  const overlayImage = useMemo(() => makeOverlayImage({
    lines: preview.lines,
    textBox: preview.textBox,
    fontSize: preview.fontSize,
  }), [preview])

  const handleDownload = async () => {
    if (!clip?.clip_id || downloading) return
    try {
      setDownloading(true)
      const response = await api.post(
        '/export/preview',
        {
          clip_id: clip.clip_id,
          ratio: DEFAULT_CROP_RATIO,
          bg_type: 'black',
          bg_custom_color: '#111827',
          blur_strength: 42,
          custom_text: preview.text,
          text_hidden: false,
          text_align: 'center',
          text_style: 'plain',
          text_color: '#ffffff',
          font_size: preview.fontSize,
          video_transform: {
            scale: 1,
            ox: 0,
            oy: 0,
            x: preview.videoBox.l,
            y: preview.videoBox.t,
            w: preview.videoBox.w,
            h: preview.videoBox.h,
          },
          text_transform: preview.textBox,
          overlay_image: overlayImage,
          enable_captions: false,
          caption_style: '1_word',
        },
        { responseType: 'blob' },
      )

      const blobUrl = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = `${clip.clip_id}-preview.mp4`
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      setTimeout(() => {
        document.body.removeChild(link)
        URL.revokeObjectURL(blobUrl)
      }, 60000)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <article className={`repurpose-project-card${selectable ? ' project-selectable' : ''}${selected ? ' selected' : ''}`}>
      {selectable ? (
        <button
          className="project-select-check"
          type="button"
          onClick={e => { e.stopPropagation(); onSelect?.(project.project_id) }}
          aria-label={`${selected ? 'Deselect' : 'Select'} ${title}`}
          aria-pressed={selected}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{selected ? 'check_circle' : 'radio_button_unchecked'}</span>
        </button>
      ) : null}
      <div className="repurpose-project-preview">
        <div className="repurpose-card-canvas">
          <div
            className="repurpose-card-video-box"
            style={{
              left: `${(preview.videoBox.l / STAGE_W) * 100}%`,
              top: `${(preview.videoBox.t / STAGE_H) * 100}%`,
              width: `${(preview.videoBox.w / STAGE_W) * 100}%`,
              height: `${(preview.videoBox.h / STAGE_H) * 100}%`,
            }}
          >
            {clipUrl ? (
              <video
                src={clipUrl}
                muted
                playsInline
                loop
                preload="metadata"
                onMouseEnter={event => event.currentTarget.play().catch(() => {})}
                onMouseLeave={event => {
                  event.currentTarget.pause()
                  event.currentTarget.currentTime = 0
                }}
              />
            ) : (
              <div className="repurpose-project-preview-empty">
                <span className="material-symbols-outlined">movie</span>
              </div>
            )}
          </div>
          {overlayImage ? (
            <img className="repurpose-card-overlay-image" src={overlayImage} alt="" aria-hidden="true" />
          ) : null}
        </div>
        <span className="repurpose-project-badge">9:16 preview</span>
      </div>
      <div className="repurpose-project-body">
        <h3 className="bento-title">{title}</h3>
        <p className="bento-meta">
          <span className="material-symbols-outlined" style={{ fontSize: 12 }}>calendar_today</span>
          {formatDate(project.created_at)}
        </p>
        <div className="repurpose-project-actions">
          <button className="btn btn-glass btn-sm" type="button" onClick={selectable ? () => onSelect?.(project.project_id) : handleDownload} disabled={!selectable && (downloading || !clip?.clip_id)}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{selectable ? selected ? 'check_circle' : 'radio_button_unchecked' : 'download'}</span>
            {selectable ? selected ? 'Selected' : 'Select' : downloading ? 'Exporting' : 'Download'}
          </button>
          <button className="btn btn-solid-white btn-sm" type="button" onClick={selectable ? () => onSelect?.(project.project_id) : () => onEdit(project, clip)}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{selectable ? 'close' : 'edit'}</span>
            {selectable ? selected ? 'Deselect' : 'Pick' : 'Edit'}
          </button>
        </div>
      </div>
      {!selectable ? (
        <button className="bento-delete-btn" onClick={e => { e.stopPropagation(); onDelete(project) }} title="Delete project" aria-label={`Delete ${project.title || 'Untitled Project'}`}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
        </button>
      ) : null}
    </article>
  )
}

// ── New project card ──────────────────────────────────────────────────────────
function NewProjectCard({ onClick, label = 'New Project', sub = 'Start from a URL or upload', icon = 'add' }) {
  return (
    <article className="bento-card bento-new" onClick={onClick} tabIndex={0} role="button" aria-label="Create new project"
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onClick() }}>
      <div className="bento-new-inner">
        <div className="bento-new-icon">
          <span className="material-symbols-outlined" style={{ fontSize: 24, fontVariationSettings: "'FILL' 1" }}>{icon}</span>
        </div>
        <p className="bento-new-label">{label}</p>
        <p className="bento-new-sub">{sub}</p>
      </div>
    </article>
  )
}

function ProjectSection({ title, subtitle, projects, children, emptyTitle, emptySub }) {
  return (
    <section className="project-subsection">
      <div className="project-subsection-head">
        <div>
          <h2 className="project-subsection-title">{title}</h2>
          <p className="project-subsection-sub">{subtitle}</p>
        </div>
        <span className="project-subsection-count">{projects.length}</span>
      </div>
      {projects.length || children ? (
        <div className="bento-grid project-subsection-grid">
          {children}
        </div>
      ) : (
        <div className="project-subsection-empty">
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>folder_open</span>
          <div>
            <strong>{emptyTitle}</strong>
            <p>{emptySub}</p>
          </div>
        </div>
      )}
    </section>
  )
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function ProjectsPage() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [activeJobs, setActiveJobs] = useState([]) // in-progress repurpose_v2 jobs
  const [activeType, setActiveType] = useState('repurpose')
  const [selectMode, setSelectMode] = useState(false)
  const [selectedProjectIds, setSelectedProjectIds] = useState(() => new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const pollRef = useRef(null)

  const loadProjects = useCallback(async () => {
    try {
      const response = await api.get('/projects/library')
      setProjects(response.data?.projects || [])
    } catch {
      // silent
    } finally {
      setLoading(false)
    }
  }, [])

  const loadJobs = useCallback(async () => {
    try {
      const { data } = await api.get('/api/v2/repurpose/jobs')
      const jobs = (data?.jobs || []).filter(j => j.status !== 'done' && j.status !== 'failed' && j.status !== 'interrupted')
      setActiveJobs(jobs)
      return jobs
    } catch {
      return []
    }
  }, [])

  useEffect(() => {
    loadProjects()
    loadJobs()
  }, [loadProjects, loadJobs])

  useEffect(() => {
    const pendingJobId = localStorage.getItem('repurpose_pending_job_id')
    if (!pendingJobId) return

    let cancelled = false
    let timeoutId

    const pollPendingJob = async () => {
      try {
        const { data } = await api.get(`/api/v2/repurpose/status/${pendingJobId}`)
        const status = String(data?.status || '').toLowerCase()
        if (cancelled) return
        if (status === 'done') {
          localStorage.removeItem('repurpose_pending_job_id')
          await loadProjects()
          await loadJobs()
          return
        }
        if (status === 'failed' || status === 'interrupted' || status === 'not found') {
          localStorage.removeItem('repurpose_pending_job_id')
          return
        }
      } catch {
        // keep polling while the backend is still settling
      }
      if (!cancelled) timeoutId = setTimeout(pollPendingJob, 3000)
    }

    pollPendingJob()
    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
    }
  }, [loadJobs, loadProjects])

  // Poll for job updates while any are active
  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current)

    if (activeJobs.length > 0) {
      pollRef.current = setInterval(async () => {
        try {
          const { data } = await api.get('/api/v2/repurpose/jobs')
          const all = data?.jobs || []
          const stillActive = all.filter(j => j.status !== 'done' && j.status !== 'failed' && j.status !== 'interrupted')
          setActiveJobs(stillActive)
          // If any just finished, refresh projects
          const justDone = all.filter(j => j.status === 'done')
          if (justDone.length > 0) {
            loadProjects()
          }
          if (stillActive.length === 0) {
            clearInterval(pollRef.current)
            pollRef.current = null
          }
        } catch {/* silent */}
      }, 3000)
    }

    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [activeJobs.length, loadProjects])

  const handleDeleteConfirm = useCallback((projectId) => {
    setProjects(prev => prev.filter(p => p.project_id !== projectId))
    setDeleteTarget(null)
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? projects.filter(p => String(p.title || '').toLowerCase().includes(q)) : projects
  }, [projects, search])

  const repurposeProjects = useMemo(() => filtered.filter(isRepurposeProject), [filtered])
  const longToShortProjects = useMemo(() => filtered.filter(project => !isRepurposeProject(project)), [filtered])
  const activeProjects = activeType === 'repurpose' ? repurposeProjects : longToShortProjects
  const activeProjectIds = useMemo(() => activeProjects.map(project => project.project_id), [activeProjects])
  const selectedCount = selectedProjectIds.size
  const allVisibleSelected = activeProjectIds.length > 0 && activeProjectIds.every(projectId => selectedProjectIds.has(projectId))

  const hasActiveJobs = activeJobs.length > 0

  const toggleSelectMode = () => {
    setSelectMode(prev => {
      const next = !prev
      if (!next) setSelectedProjectIds(new Set())
      return next
    })
  }

  const toggleProjectSelection = projectId => {
    setSelectedProjectIds(prev => {
      const next = new Set(prev)
      if (next.has(projectId)) next.delete(projectId)
      else next.add(projectId)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    setSelectedProjectIds(prev => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        activeProjectIds.forEach(projectId => next.delete(projectId))
      } else {
        activeProjectIds.forEach(projectId => next.add(projectId))
      }
      return next
    })
  }

  const deleteSelectedProjects = async () => {
    const ids = Array.from(selectedProjectIds)
    if (!ids.length || bulkDeleting) return
    setBulkDeleting(true)
    try {
      const { data } = await api.post('/projects/bulk-delete', { project_ids: ids })
      const deletedIds = Array.isArray(data?.deleted) ? data.deleted : []
      setProjects(prev => prev.filter(project => !deletedIds.includes(project.project_id)))
      setSelectedProjectIds(prev => {
        const next = new Set(prev)
        deletedIds.forEach(projectId => next.delete(projectId))
        return next
      })
      if (deletedIds.length) setSelectMode(false)
    } catch (err) {
      console.error('Bulk delete failed:', err)
    } finally {
      setBulkDeleting(false)
    }
  }

  const openRepurposeEditor = (project, clip) => {
    if (!clip?.clip_id) return
    const clips = project.clips || []
    localStorage.setItem('editClip', JSON.stringify(clip))
    localStorage.setItem('editClipList', JSON.stringify(clips))
    localStorage.setItem('editClipProjectId', project.project_id)
    navigate(`/editor/${clip.clip_id}`)
  }

  return (
    <div className="proj-page">

      {/* ── Page header ── */}
      <div className="proj-header">
        <div>
          <h1 className="proj-heading">Projects</h1>
          <p className="proj-subheading">
            {loading ? 'Loading your projects…' : `${projects.length} project${projects.length !== 1 ? 's' : ''} · auto-deleted after 30 days`}
          </p>
        </div>

        <div className="proj-header-actions">
          <div className="proj-search-wrap">
            <span className="material-symbols-outlined proj-search-icon" style={{ fontSize: 15 }}>search</span>
            <input className="proj-search" placeholder="Filter projects…" value={search} onChange={e => setSearch(e.target.value)}/>
          </div>
          <button className={`btn btn-glass btn-sm project-select-mode-btn${selectMode ? ' active' : ''}`} type="button" onClick={toggleSelectMode} disabled={loading || projects.length === 0}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{selectMode ? 'close' : 'select_check_box'}</span>
            {selectMode ? 'Cancel Select' : 'Select Projects'}
          </button>
          <button className="dk-action-btn" onClick={() => navigate('/repurpose')}>
            <span className="material-symbols-outlined" style={{ fontSize: 15, fontVariationSettings: "'FILL' 1" }}>add</span>
            New Project
          </button>
        </div>
      </div>

      {/* ── Active jobs banner ── */}
      {hasActiveJobs && (
        <div style={{
          marginBottom: 20,
          padding: '14px 20px',
          borderRadius: 14,
          background: 'rgba(99,102,241,0.06)',
          border: '1px solid rgba(99,102,241,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}>
          <span className="material-symbols-outlined anim-spin" style={{ fontSize: 20, color: '#6366f1' }}>progress_activity</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {activeJobs.length} clip generation{activeJobs.length > 1 ? 's' : ''} in progress
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              Processing in the background — this page refreshes automatically when done.
            </div>
          </div>
        </div>
      )}

      {/* ── Stats bar ── */}
      {!loading && projects.length > 0 && (
        <div className="proj-stats">
          <div className="proj-stat">
            <span className="proj-stat-value">{projects.length}</span>
            <span className="proj-stat-label">Total Projects</span>
          </div>
          <div className="proj-stat-divider" />
          <div className="proj-stat">
            <span className="proj-stat-value">{projects.filter(isRepurposeProject).length}</span>
            <span className="proj-stat-label">Repurpose</span>
          </div>
          <div className="proj-stat-divider" />
          <div className="proj-stat">
            <span className="proj-stat-value">{projects.filter(project => !isRepurposeProject(project)).length}</span>
            <span className="proj-stat-label">Long-to-Short</span>
          </div>
          <div className="proj-stat-divider" />
          <div className="proj-stat">
            <span className="proj-stat-value">{projects.reduce((acc, p) => acc + (p.clips?.length || 0), 0)}</span>
            <span className="proj-stat-label">Clips Generated</span>
          </div>
          <div className="proj-stat-divider" />
          <div className="proj-stat">
            <span className="proj-stat-value" style={{ color: '#fbbf24' }}>30 days</span>
            <span className="proj-stat-label">Auto-delete</span>
          </div>
        </div>
      )}

      {/* ── Content ── */}
      {!loading && (
        <div className="project-toolbar">
          <div className="project-type-switch" role="tablist" aria-label="Project type">
            <button
              type="button"
              className={`project-type-tab${activeType === 'repurpose' ? ' active' : ''}`}
              onClick={() => setActiveType('repurpose')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>transform</span>
              Repurpose Projects
              <strong>{repurposeProjects.length}</strong>
            </button>
            <button
              type="button"
              className={`project-type-tab${activeType === 'long' ? ' active' : ''}`}
              onClick={() => setActiveType('long')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 16 }}>movie</span>
              Long-to-Short Clips
              <strong>{longToShortProjects.length}</strong>
            </button>
          </div>
          {selectMode ? (
            <div className="project-bulk-actions">
              <button className="btn btn-glass btn-sm" type="button" onClick={toggleSelectAllVisible} disabled={activeProjectIds.length === 0}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{allVisibleSelected ? 'check_box' : 'select_all'}</span>
                {allVisibleSelected ? 'Clear Visible' : 'Select Visible'}
              </button>
              <button className="btn btn-danger btn-sm" type="button" onClick={deleteSelectedProjects} disabled={selectedCount === 0 || bulkDeleting}>
                <span className={`material-symbols-outlined${bulkDeleting ? ' anim-spin' : ''}`} style={{ fontSize: 16 }}>{bulkDeleting ? 'progress_activity' : 'delete'}</span>
                {bulkDeleting ? 'Deleting...' : `Delete Selected${selectedCount ? ` (${selectedCount})` : ''}`}
              </button>
            </div>
          ) : null}
        </div>
      )}

      {loading ? (
        <div className="bento-grid">
          {Array.from({ length: 6 }).map((_, i) => <BentoSkeleton key={i} />)}
        </div>
      ) : activeProjects.length === 0 && !(activeType === 'repurpose' && hasActiveJobs) ? (
        <div className="bento-empty">
          <div className="bento-empty-icon">
            <span className="material-symbols-outlined" style={{ fontSize: 32, color: 'rgba(255,255,255,0.18)' }}>
              {search ? 'search_off' : 'folder_open'}
            </span>
          </div>
          <h2 className="bento-empty-title">{search ? 'No matches found' : activeType === 'repurpose' ? 'No repurpose projects yet' : 'No long-to-short clips yet'}</h2>
          <p className="bento-empty-sub">
            {search ? 'Try a different keyword.' : activeType === 'repurpose' ? 'Transform an existing video into a meme-style clip.' : 'Generate short clips from a full video.'}
          </p>
          <button className="dk-action-btn" onClick={() => { if (search) setSearch(''); else navigate(activeType === 'repurpose' ? '/repurpose' : '/studio') }}>
            {search ? 'Clear filter' : activeType === 'repurpose' ? 'New Repurpose' : 'New Long-to-Short'}
          </button>
        </div>
      ) : activeType === 'repurpose' ? (
        <div className="repurpose-project-grid">
          {activeJobs.map(job => (
            <ProcessingCard
              key={job.job_id}
              job={job}
              onComplete={loadProjects}
            />
          ))}
          {repurposeProjects.map(project => (
            <RepurposeProjectCard
              key={project.project_id}
              project={project}
              onEdit={openRepurposeEditor}
              onDelete={setDeleteTarget}
              selectable={selectMode}
              selected={selectedProjectIds.has(project.project_id)}
              onSelect={toggleProjectSelection}
            />
          ))}
          {!selectMode ? (
            <NewProjectCard
              onClick={() => navigate('/repurpose')}
              label="New Repurpose"
              sub="Transform an existing clip"
              icon="transform"
            />
          ) : null}
        </div>
      ) : (
        <div className="bento-grid">
          {longToShortProjects.map(project => (
            <BentoCard
              key={project.project_id}
              project={project}
              onOpen={() => navigate(`/projects/${project.project_id}`)}
              onDelete={setDeleteTarget}
              selectable={selectMode}
              selected={selectedProjectIds.has(project.project_id)}
              onSelect={toggleProjectSelection}
            />
          ))}
          {!selectMode ? (
            <NewProjectCard
              onClick={() => navigate('/studio')}
              label="New Long-to-Short"
              sub="Upload or paste a long video"
              icon="movie"
            />
          ) : null}
        </div>
      )}

      {/* ── Delete modal ── */}
      <DeleteModal project={deleteTarget} onConfirm={handleDeleteConfirm} onCancel={() => setDeleteTarget(null)}/>

      <style>{`
        @keyframes proj-shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
      `}</style>
    </div>
  )
}
