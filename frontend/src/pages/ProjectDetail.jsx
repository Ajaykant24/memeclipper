import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, API_BASE } from '../api/client'

function formatDate(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ── Delete confirmation modal ─────────────────────────────────────────────────
function DeleteModal({ project, onConfirm, onCancel }) {
  const [deleting, setDeleting] = useState(false)

  if (!project) return null

  const handleCancel = (e) => {
    if (e) e.stopPropagation()
    onCancel()
  }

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

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) {
      onCancel()
    }
  }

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

function ClipCard({ clip, index, onOpen }) {
  return (
    <article className="clip-card" onClick={onOpen}>
      <div className="clip-thumb">
        {clip.thumb_url ? <img src={`${API_BASE}${clip.thumb_url}`} alt={clip.hook || `Clip ${index + 1}`} /> : null}
        <div className="clip-thumb-overlay" />
        <div style={{ position: 'absolute', top: 10, left: 10 }}>
          <span className="badge badge-black">
            <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
              movie
            </span>
            Clip {index + 1}
          </span>
        </div>
        {clip.virality_score ? (
          <div style={{ position: 'absolute', top: 10, right: 10 }}>
            <span className="badge badge-black">
              <span className="material-symbols-outlined" style={{ fontSize: 13, color: 'var(--accent)', fontVariationSettings: "'FILL' 1" }}>
                trending_up
              </span>
              {clip.virality_score}
            </span>
          </div>
        ) : null}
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

export default function ProjectDetail() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showDelete, setShowDelete] = useState(false)

  useEffect(() => {
    let canceled = false
    const load = async () => {
      try {
        const response = await api.get('/projects/library')
        if (canceled) return
        const projects = response.data?.projects || []
        const found = projects.find(item => item.project_id === projectId)
        if (!found) {
          setError('Project not found.')
        } else {
          setProject(found)
        }
      } catch {
        if (!canceled) setError('Failed to load project.')
      } finally {
        if (!canceled) setLoading(false)
      }
    }
    load()
    return () => {
      canceled = true
    }
  }, [projectId])

  const clips = useMemo(() => project?.clips || [], [project])

  const openEditor = clip => {
    const outputRatio = clip.output_ratio || project?.output_ratio || project?.ratio || ''
    const editorClip = outputRatio ? { ...clip, output_ratio: outputRatio } : { ...clip }
    const editorClips = clips.map(item => (
      item.clip_id === clip.clip_id
        ? editorClip
        : outputRatio
          ? { ...item, output_ratio: item.output_ratio || outputRatio }
          : { ...item }
    ))
    localStorage.setItem('editClip', JSON.stringify(editorClip))
    localStorage.setItem('editClipList', JSON.stringify(editorClips))
    localStorage.setItem('editClipProjectId', projectId)
    navigate(`/editor/${clip.clip_id}`, { state: outputRatio ? { outputRatio } : undefined })
  }

  const handleDeleteConfirm = useCallback(() => {
    navigate('/projects', { replace: true })
  }, [navigate])

  if (loading) {
    return (
      <div className="page page-compact">
        <section className="glass-thin section-pad row" style={{ justifyContent: 'center', padding: 34 }}>
          <span className="material-symbols-outlined anim-spin" style={{ fontSize: 20, color: 'var(--accent)' }}>
            progress_activity
          </span>
          <span style={{ fontSize: 14, color: 'var(--text-soft)' }}>Loading project</span>
        </section>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="page page-compact">
        <button type="button" className="btn btn-glass" onClick={() => navigate('/projects')} style={{ alignSelf: 'flex-start' }}>
          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
            arrow_back
          </span>
          Back to Projects
        </button>
        <section className="glass-thin section-pad stack" style={{ textAlign: 'center', padding: 36 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 40, color: 'var(--text-muted)' }}>
            error
          </span>
          <p style={{ margin: 0, color: 'var(--text-soft)' }}>{error || 'Project not found.'}</p>
        </section>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="row-wrap">
        <button type="button" className="btn btn-glass btn-sm" onClick={() => navigate('/projects')}>
          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
            arrow_back
          </span>
          Projects
        </button>
        <button type="button" className="btn btn-glass btn-sm" style={{ color: '#e11d48', borderColor: 'rgba(225,29,72,0.3)' }} onClick={() => setShowDelete(true)}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete</span>
          Delete project
        </button>
      </div>

      <header className="page-header">
        <div>
          <h1 className="page-title">{project.title || 'Untitled Project'}</h1>
          <p className="page-subtitle">
            {clips.length} clip{clips.length === 1 ? '' : 's'} • Created {formatDate(project.created_at)} • Auto-deletes after 30 days
          </p>
        </div>
        <button className="btn btn-solid-white" onClick={() => navigate('/studio')}>
          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
            add
          </span>
          New Project
        </button>
      </header>

      {clips.length === 0 ? (
        <section className="glass-thin section-pad stack" style={{ alignItems: 'center', textAlign: 'center', padding: 34 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 42, color: 'var(--text-muted)' }}>
            movie_off
          </span>
          <p style={{ margin: 0, color: 'var(--text-soft)' }}>No clips in this project yet.</p>
        </section>
      ) : (
        <section className="clip-grid">
          {clips.map((clip, index) => (
            <ClipCard key={clip.clip_id} clip={clip} index={index} onOpen={() => openEditor(clip)} />
          ))}
        </section>
      )}

      {showDelete && (
        <DeleteModal
          project={project}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setShowDelete(false)}
        />
      )}
    </div>
  )
}
