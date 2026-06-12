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

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : null

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Profile</h1>
          <p className="page-subtitle">Manage your account details and preferences.</p>
        </div>
      </header>

      <section className="profile-grid">
        <div className="stack">
          {/* Account info */}
          <article className="glass-strong section-pad stack">
            <div className="row" style={{ alignItems: 'center' }}>
              <img
                src={user?.avatar || 'https://lh3.googleusercontent.com/a/default-user=s96-c'}
                alt="Avatar"
                style={{ width: 64, height: 64, borderRadius: '50%', border: '1px solid var(--line)', objectFit: 'cover' }}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{user?.name || 'Clipper'}</div>
                <div style={{ fontSize: 13, color: 'var(--text-soft)', marginTop: 4 }}>{user?.email || ''}</div>
                {memberSince && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                    Member since {memberSince}
                  </div>
                )}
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
              {user?.provider && (
                <div>
                  <div className="text-label">Sign-in method</div>
                  <div style={{ marginTop: 6, fontWeight: 600, textTransform: 'capitalize' }}>
                    {user.provider}
                  </div>
                </div>
              )}
            </div>
          </article>

          {/* Security */}
          <article className="glass section-pad stack">
            <h2 className="editor-section-title" style={{ margin: 0 }}>Security</h2>
            {user?.provider === 'google' ? (
              <div className="pref-row">
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Sign-in</div>
                  <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Managed by Google</div>
                </div>
                <span className="badge" style={{ background: 'rgba(66,133,244,0.15)', color: '#4285F4', border: '1px solid rgba(66,133,244,0.3)' }}>
                  Google
                </span>
              </div>
            ) : (
              <div className="pref-row">
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Password</div>
                  <div style={{ fontSize: 12, color: 'var(--text-soft)' }}>Email and password</div>
                </div>
                <button className="btn btn-glass btn-sm">Change</button>
              </div>
            )}
          </article>

          {/* Danger zone */}
          <article
            className="section-pad stack"
            style={{
              border: '1px solid rgba(239, 68, 68, 0.22)',
              borderRadius: 'var(--radius)',
              background: 'rgba(239, 68, 68, 0.06)',
            }}
          >
            <h2 style={{ margin: 0, fontSize: 16, color: '#f87171' }}>Danger Zone</h2>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-soft)' }}>
              Sign out from this device and clear your local session.
            </p>
            {confirmSignOut ? (
              <div className="row-wrap">
                <button
                  className="btn btn-danger"
                  onClick={() => { logout(); navigate('/') }}
                >
                  Confirm Sign Out
                </button>
                <button className="btn btn-glass" onClick={() => setConfirmSignOut(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <button
                className="btn btn-danger"
                onClick={() => setConfirmSignOut(true)}
                style={{ alignSelf: 'flex-start' }}
              >
                Sign Out
              </button>
            )}
          </article>
        </div>

        <div className="stack">
          {/* Preferences */}
          <article className="glass section-pad">
            <h2 className="editor-section-title" style={{ marginTop: 0 }}>Preferences</h2>
            <PreferenceRow
              icon="notifications_active"
              title="Email alerts"
              subtitle="Project and export updates"
              enabled
            />
            <PreferenceRow
              icon="dark_mode"
              title="Dark mode"
              subtitle="Always on"
              enabled
            />
          </article>
        </div>
      </section>
    </div>
  )
}
