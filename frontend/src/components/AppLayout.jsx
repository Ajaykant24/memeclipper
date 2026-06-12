import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useJob } from '../context/JobContext'
import { API_BASE } from '../api/client'

const NAV = [
  { to: '/studio',    label: 'Long to Short', icon: 'movie_creation' },
  { to: '/repurpose', label: 'Repurpose',     icon: 'transform' },
  { to: '/projects',  label: 'Projects',      icon: 'folder_open' },
  { to: '/profile',   label: 'Profile',       icon: 'manage_accounts' },
  { to: '/contact',   label: 'Contact',       icon: 'support_agent' },
]

const MOBILE_NAV = [
  { to: '/studio',    label: 'Studio',    icon: 'movie_creation' },
  { to: '/repurpose', label: 'Repurpose', icon: 'transform' },
  { to: '/projects',  label: 'Projects',  icon: 'folder_open' },
  { to: '/profile',   label: 'Profile',   icon: 'manage_accounts' },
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
export default function AppLayout() {
  const { user, logout }                                    = useAuth()
  const { activeJob, jobState, completedJob, setCompletedJob } = useJob()
  const navigate  = useNavigate()
  const location  = useLocation()
  const [readyToast, setReadyToast] = useState(null)
  const [coldStart, setColdStart] = useState(false)
  const isEditor  = location.pathname.startsWith('/editor')
  const isProject = location.pathname.startsWith('/projects')
  const isStudio  = location.pathname === '/studio'

  useEffect(() => {
    if (!completedJob) return
    setReadyToast(completedJob)
    const t = setTimeout(() => { setReadyToast(null); setCompletedJob(null) }, 8000)
    return () => clearTimeout(t)
  }, [completedJob, setCompletedJob])

  // Cold-start detection: Render free tier sleeps after inactivity
  useEffect(() => {
    let resolved = false
    const timer = setTimeout(() => {
      if (!resolved) setColdStart(true)
    }, 8000)

    fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(35000) })
      .then(() => { resolved = true; clearTimeout(timer); setColdStart(false) })
      .catch(() => { resolved = true; clearTimeout(timer); setColdStart(false) })

    return () => { resolved = true; clearTimeout(timer) }
  }, [])

  const pct = Math.max(0, Math.min(100, Number(jobState?.progress) || 0))

  // Pages that render inside the dark shell (sidebar visible)
  const useDarkShell = !isEditor

  return (
    <div className={useDarkShell ? 'dk-shell' : 'app-shell'}>

      {/* ── Sidebar (dark pages only) ── */}
      {useDarkShell && (
        <aside className="dk-sidebar">

          {/* Brand */}
          <Link to="/" className="dk-brand">
            <span className="dk-brand-mark">
              <span className="material-symbols-outlined" style={{ fontSize: 16, fontVariationSettings: "'FILL' 1" }}>bolt</span>
            </span>
            <span className="dk-brand-name">MemeClipper</span>
          </Link>

          {/* Nav */}
          <nav className="dk-nav" aria-label="Main navigation">
            <span className="dk-nav-section">Workspace</span>
            {NAV.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => 'dk-nav-link' + (isActive ? ' active' : '')}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 17, fontVariationSettings: "'FILL' 1" }}>{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Job progress */}
          {activeJob && (
            <div className="dk-sidebar-job">
              <div className="dk-job-label">
                <span className="material-symbols-outlined" style={{ fontSize: 13, color: 'var(--accent)', fontVariationSettings: "'FILL' 1" }}>sync</span>
                <span>{statusText(jobState?.status)}</span>
              </div>
              <div className="dk-prog-track">
                <div className="dk-prog-fill" style={{ width: `${pct}%` }}></div>
              </div>
              <span className="dk-job-pct">{pct}%</span>
            </div>
          )}

          {/* Account footer */}
          <div className="dk-sidebar-footer">
            <img
              src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
              alt="Avatar"
              className="dk-footer-avatar"
            />
            <div className="dk-footer-info">
              <div className="dk-footer-name">{user?.name || 'Clipper'}</div>
              <div className="dk-footer-email">{user?.email || 'clipper@memeclipper.com'}</div>
            </div>
            <button
              type="button"
              className="dk-footer-logout"
              title="Sign out"
              onClick={() => { logout(); navigate('/') }}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 15 }}>logout</span>
            </button>
          </div>
        </aside>
      )}

      {/* ── Cold-start banner ── */}
      {coldStart && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 300,
          background: 'rgba(20, 20, 28, 0.97)',
          borderBottom: '1px solid rgba(255, 92, 0, 0.3)',
          backdropFilter: 'blur(12px)',
          padding: '10px 20px',
          display: 'flex', alignItems: 'center', gap: 10,
          fontSize: 13, color: 'rgba(255,255,255,0.75)',
        }}>
          <span className="material-symbols-outlined anim-spin" style={{ fontSize: 16, color: 'var(--accent)', flexShrink: 0 }}>
            progress_activity
          </span>
          <span>Waking up the engine — first load can take ~30 seconds on free tier. Hang tight.</span>
        </div>
      )}

      {/* ── Main column ── */}
      <div className={useDarkShell ? 'dk-main-col' : 'app-main-full'}>

        {/* Top bar */}
        <header className={useDarkShell ? 'dk-topbar' : 'app-header'}>
          {useDarkShell ? (
            <>
              {/* Search */}
              <div className="dk-search-wrap">
                <span className="material-symbols-outlined dk-search-icon" style={{ fontSize: 15 }}>search</span>
                <input className="dk-search" placeholder="Search projects, clips…" />
              </div>

              <div className="dk-topbar-actions">
                {activeJob && (
                  <div className="dk-job-chip">
                    <span className="material-symbols-outlined" style={{ fontSize: 13, color: 'var(--accent)', fontVariationSettings: "'FILL' 1" }}>sync</span>
                    <span>{statusText(jobState?.status)} · {pct}%</span>
                  </div>
                )}
                <button type="button" className="dk-avatar-btn" onClick={() => navigate('/profile')} title="Profile">
                  <img
                    src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
                    alt="Avatar"
                  />
                  <span className="dk-avatar-ring"></span>
                </button>
                <button
                  type="button"
                  className="dk-topbar-logout"
                  title="Sign out"
                  onClick={() => { logout(); navigate('/') }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16 }}>logout</span>
                  <span>Logout</span>
                </button>
              </div>
            </>
          ) : (
            /* Editor top bar — keep original layout */
            <>
              <Link to="/" className="header-brand">
                <span className="brand-mark">
                  <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>bolt</span>
                </span>
                <span className="brand-text">MemeClipper</span>
              </Link>
              <div className="app-header-actions" style={{ marginLeft: 'auto' }}>
                {activeJob && (
                  <div className="job-chip">
                    <span className="material-symbols-outlined" style={{ color: 'var(--accent)', fontVariationSettings: "'FILL' 1" }}>progress_activity</span>
                    <div>
                      <div className="value">{statusText(jobState?.status)}</div>
                      <div className="meta">{pct}% complete</div>
                    </div>
                  </div>
                )}
                <div className="user-chip">
                  <img src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'} alt="Avatar" />
                  <span className="user-chip-name">{user?.name || 'Clipper'}</span>
                  <button type="button" className="icon-btn" title="Sign out" onClick={() => { logout(); navigate('/') }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 17 }}>logout</span>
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

      {/* ── Mobile Bottom Nav ── */}
      {useDarkShell && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {MOBILE_NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => 'mobile-nav-item' + (isActive ? ' active' : '')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 22, fontVariationSettings: "'FILL' 1" }}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}

      {/* ── Completion toast ── */}
      {readyToast && (
        <div className="dk-toast">
          <span className="material-symbols-outlined" style={{ color: '#22c55e', fontSize: 20, fontVariationSettings: "'FILL' 1" }}>check_circle</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#fff' }}>Clips Ready</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {readyToast.project_title || 'Your project finished processing.'}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button className="dk-toast-btn primary" onClick={() => { if (readyToast.project_id) navigate(`/projects/${readyToast.project_id}`); setReadyToast(null); setCompletedJob(null) }}>
                Open
              </button>
              <button className="dk-toast-btn" onClick={() => { setReadyToast(null); setCompletedJob(null) }}>
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
