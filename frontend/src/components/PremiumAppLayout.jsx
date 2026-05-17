import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useJob } from '../context/JobContext'

// ── Workspace brands ──────────────────────────────────────────────────────────
const NAV = [
  { to: '/studio',   label: 'Studio',   icon: 'movie_creation' },
  { to: '/projects', label: 'Projects',  icon: 'folder_open' },
  { to: '/profile',  label: 'Profile',   icon: 'manage_accounts' },
  { to: '/contact',  label: 'Contact',   icon: 'support_agent' },
]

function statusText(status) {
  const v = String(status || '').toLowerCase()
  if (!v) return 'Processing'
  if (v.includes('transcrib')) return 'Transcribing'
  if (v.includes('analy')) return 'Analyzing'
  if (v.includes('cut')) return 'Cutting Clips'
  if (v.includes('polish')) return 'Polishing'
  return 'Processing'
}

// ── Workspace Selector ────────────────────────────────────────────────────────
// ── Main Layout ───────────────────────────────────────────────────────────────
export default function PremiumAppLayout() {
  const { user, logout } = useAuth()
  const { activeJob, jobState, completedJob, setCompletedJob } = useJob()
  const navigate = useNavigate()
  const location = useLocation()
  const [readyToast, setReadyToast] = useState(null)
  const isEditor = location.pathname.startsWith('/editor')
  const isProject = location.pathname.startsWith('/projects')
  const isStudio = location.pathname === '/studio'

  useEffect(() => {
    if (!completedJob) return
    setReadyToast(completedJob)
    const t = setTimeout(() => { setReadyToast(null); setCompletedJob(null) }, 8000)
    return () => clearTimeout(t)
  }, [completedJob, setCompletedJob])

  const pct = Math.max(0, Math.min(100, Number(jobState?.progress) || 0))

  // Pages that render inside the dark shell (sidebar visible)
  const useDarkShell = !isEditor

  return (
    <div className={`app-container${useDarkShell ? ' dk-shell' : ' app-shell'}`}>

      {/* ── Sidebar (dark pages only) ── */}
      {useDarkShell && (
        <aside className="dk-sidebar">

          {/* Brand */}
          <Link to="/" className="dk-brand">
            <div className="dk-brand-mark">
              <span className="material-symbols-outlined brand-icon">bolt</span>
            </div>
            <div className="dk-brand-text">
              <span className="brand-name">MemeClipper</span>
              <span className="brand-tag">PRO</span>
            </div>
          </Link>

          {/* Nav */}
          <nav className="dk-nav" aria-label="Main navigation">
            <span className="dk-nav-section">Workspace</span>
            {NAV.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `dk-nav-link${isActive ? ' active' : ''}`}
              >
                <span className="material-symbols-outlined nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Job progress */}
          {activeJob && (
            <div className="dk-sidebar-job">
              <div className="dk-job-label">
                <span className="material-symbols-outlined job-icon">sync</span>
                <span className="job-status">{statusText(jobState?.status)}</span>
              </div>
              <div className="dk-prog-container">
                <div className="dk-prog-track">
                  <div className="dk-prog-fill" style={{ width: `${pct}%` }}></div>
                </div>
                <span className="dk-job-pct">{pct}%</span>
              </div>
            </div>
          )}

          {/* Account footer */}
          <div className="dk-sidebar-footer">
            <div className="user-profile" onClick={() => navigate('/profile')}>
              <img
                src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
                alt="Avatar"
                className="dk-footer-avatar"
              />
              <div className="dk-footer-info">
                <div className="dk-footer-name">{user?.name || 'Clipper'}</div>
                <div className="dk-footer-plan">Premium Plan</div>
              </div>
            </div>
            <button
              type="button"
              className="dk-footer-logout"
              title="Sign out"
              onClick={() => { logout(); navigate('/') }}
            >
              <span className="material-symbols-outlined logout-icon">logout</span>
            </button>
          </div>
        </aside>
      )}

      {/* ── Main column ── */}
      <div className={useDarkShell ? 'dk-main-col' : 'app-main-full'}>

        {/* Top bar */}
        <header className={useDarkShell ? 'dk-topbar' : 'app-header'}>
          {useDarkShell ? (
            <>
              {/* Search */}
              <div className="dk-search-container">
                <span className="material-symbols-outlined search-icon">search</span>
                <input className="dk-search" placeholder="Search projects, clips…" />
              </div>

              <div className="dk-topbar-actions">
                {activeJob && (
                  <div className="dk-job-chip">
                    <span className="material-symbols-outlined job-indicator">sync</span>
                    <span className="job-text">{statusText(jobState?.status)} · {pct}%</span>
                  </div>
                )}
                <div className="dk-credits-container">
                  <div className="dk-credits-badge" title="Available credits">
                    <span className="material-symbols-outlined credits-icon">bolt</span>
                    <span className="credits-amount">1,240</span>
                  </div>
                  <div className="credits-label">credits</div>
                </div>
                <button type="button" className="dk-avatar-btn" onClick={() => navigate('/profile')} title="Profile">
                  <img
                    src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
                    alt="Avatar"
                    className="avatar-img"
                  />
                  <span className="dk-avatar-ring"></span>
                </button>
              </div>
            </>
          ) : (
            /* Editor top bar — keep original layout */
            <>
              <Link to="/" className="header-brand">
                <span className="brand-mark">
                  <span className="material-symbols-outlined brand-icon">bolt</span>
                </span>
                <div className="brand-text-container">
                  <span className="brand-text">MemeClipper</span>
                  <span className="brand-subtext">Professional Video Editor</span>
                </div>
              </Link>
              <div className="app-header-actions">
                {activeJob && (
                  <div className="job-chip">
                    <span className="material-symbols-outlined job-icon">progress_activity</span>
                    <div className="job-details">
                      <div className="job-status">{statusText(jobState?.status)}</div>
                      <div className="job-progress">{pct}% complete</div>
                    </div>
                  </div>
                )}
                <div className="user-chip">
                  <img src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'} alt="Avatar" className="user-avatar" />
                  <span className="user-chip-name">{user?.name || 'Clipper'}</span>
                  <button type="button" className="icon-btn" title="Sign out" onClick={() => { logout(); navigate('/') }}>
                    <span className="material-symbols-outlined logout-icon">logout</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </header>

        {/* Page content */}
        <main className={useDarkShell ? 'dk-content' : 'app-main'}>
          <Outlet />
        </main>
      </div>

      {/* ── Completion toast ── */}
      {readyToast && (
        <div className="dk-toast">
          <span className="material-symbols-outlined toast-icon">check_circle</span>
          <div className="toast-content">
            <div className="toast-title">Clips Ready</div>
            <div className="toast-message">
              {readyToast.project_title || 'Your project finished processing.'}
            </div>
            <div className="toast-actions">
              <button className="dk-toast-btn primary" onClick={() => { if (readyToast.project_id) navigate(`/projects/${readyToast.project_id}`); setReadyToast(null); setCompletedJob(null) }}>
                Open Project
              </button>
              <button className="dk-toast-btn secondary" onClick={() => { setReadyToast(null); setCompletedJob(null) }}>
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
