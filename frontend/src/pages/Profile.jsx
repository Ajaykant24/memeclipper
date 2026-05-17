import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

function PreferenceRow({ icon, title, subtitle, enabled }) {
  return (
    <div className="pref-row">
      <div className="row" style={{ alignItems: 'center' }}>
        <span className="material-symbols-outlined" style={{ fontSize: 17, color: 'var(--text-soft)' }}>
          {icon}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{title}</div>
          <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>{subtitle}</div>
        </div>
      </div>
      <span className={`switch${enabled ? ' on' : ''}`} aria-hidden="true" />
    </div>
  )
}

export default function ProfilePage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [confirmSignOut, setConfirmSignOut] = useState(false)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Profile</h1>
          <p className="page-subtitle">Manage account details, preferences, and workspace access.</p>
        </div>
      </header>

      <section className="profile-grid">
        <div className="stack">
          <article className="glass-strong section-pad stack">
            <div className="row" style={{ alignItems: 'center' }}>
              <img
                src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
                alt="Avatar"
                style={{ width: 64, height: 64, borderRadius: '50%', border: '1px solid var(--line)', objectFit: 'cover' }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{user?.name || 'Clipper'}</div>
                <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 4 }}>{user?.email || 'clipper@memeclipper.com'}</div>
                <span className="badge badge-accent" style={{ marginTop: 8 }}>
                  Pro
                </span>
              </div>
            </div>

            <div className="grid grid-2">
              <div>
                <div className="text-label">Full name</div>
                <div style={{ marginTop: 6, fontWeight: 600 }}>{user?.name || '—'}</div>
              </div>
              <div>
                <div className="text-label">Email</div>
                <div style={{ marginTop: 6, fontWeight: 600 }}>{user?.email || '—'}</div>
              </div>
            </div>
          </article>

          <article className="glass section-pad stack">
            <h2 className="editor-section-title" style={{ margin: 0 }}>
              Security
            </h2>
            <div className="pref-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Password</div>
                <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Updated recently</div>
              </div>
              <button className="btn btn-glass btn-sm">Manage</button>
            </div>
            <div className="pref-row">
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Two-factor authentication</div>
                <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Extra login protection</div>
              </div>
              <span className="badge badge-accent">Enabled</span>
            </div>
          </article>

          <article
            className="section-pad stack"
            style={{
              border: '1px solid color-mix(in srgb, var(--danger) 32%, white)',
              borderRadius: 'var(--radius)',
              background: 'color-mix(in srgb, var(--danger) 8%, white)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 16, color: '#be123c' }}>Danger Zone</h2>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-soft)' }}>Sign out from this device and clear the local session.</p>
            {confirmSignOut ? (
              <div className="row-wrap">
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    logout()
                    navigate('/')
                  }}
                >
                  Confirm Sign Out
                </button>
                <button className="btn btn-glass" onClick={() => setConfirmSignOut(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button className="btn btn-danger" onClick={() => setConfirmSignOut(true)} style={{ alignSelf: 'flex-start' }}>
                Sign Out
              </button>
            )}
          </article>
        </div>

        <div className="stack">
          <article className="glass-strong section-pad stack" style={{ textAlign: 'center' }}>
            <div className="text-label">Available Credits</div>
            <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}>1240</div>
            <div className="subtle" style={{ fontSize: 12 }}>
              resets in 12 days
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: '62%' }} />
            </div>
            <button className="btn btn-solid-white" style={{ width: '100%' }}>
              Buy Credits
            </button>
          </article>

          <article className="glass section-pad">
            <h2 className="editor-section-title" style={{ marginTop: 0 }}>
              Preferences
            </h2>
            <PreferenceRow icon="notifications_active" title="Email alerts" subtitle="Project and export updates" enabled />
            <PreferenceRow icon="dark_mode" title="Dark mode" subtitle="Follow system setting" enabled={false} />
          </article>
        </div>
      </section>
    </div>
  )
}
