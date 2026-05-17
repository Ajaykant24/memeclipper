import { useEffect, useState } from 'react'
import { api, API_BASE } from '../api/client'

const projectImage = (project) =>
  project?.thumbnail_url ||
  'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80'

export default function ProjectLibrary() {
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let canceled = false

    api
      .get('/projects/library')
      .then((response) => {
        if (canceled) return
        setProjects(response.data.projects || [])
      })
      .catch(() => {
        if (canceled) return
        setError('Unable to load projects right now.')
      })
      .finally(() => {
        if (!canceled) {
          setLoading(false)
        }
      })

    return () => {
      canceled = true
    }
  }, [])

  if (loading) {
    return <p className="library-message">Loading projects…</p>
  }

  if (error) {
    return <p className="library-message">{error}</p>
  }

  if (projects.length === 0) {
    return <p className="library-message">No projects available yet.</p>
  }

  return (
    <div className="library-grid">
      {projects.map((project) => (
        <article key={project.project_id} className="library-card">
          <div className="library-card__media">
            <img src={projectImage(project)} alt={project.title} />
            <span className="glass-pill library-card__tag">{project.source_label}</span>
          </div>

          <div className="library-card__body">
            <h3>{project.title}</h3>
            <p>{project.description}</p>
            <div className="library-card__meta">
              <span>{project.clips_count} clips</span>
              <span>{new Date(project.created_at).toLocaleDateString()}</span>
            </div>
            <div className="library-card__tags">
              {project.tags?.map((tag) => (
                <span key={tag} className="glass-pill glass-pill--soft">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}
