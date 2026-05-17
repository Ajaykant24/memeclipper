import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

export default function SignInPage() {
  const { login, demoLogin, user } = useAuth()
  const { error: showError, success } = useToast()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from?.pathname || '/studio'
  const { file, url } = location.state || {}

  useEffect(() => {
    if (!user) return
    navigate(from, { replace: true, state: { file, url } })
  }, [file, from, navigate, url, user])

  const submit = async event => {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      await login(form)
      success('Welcome back.')
    } catch (err) {
      const message = err?.response?.data?.detail || err?.message || 'Sign in failed.'
      setError(message)
      showError(message)
    } finally {
      setLoading(false)
    }
  }

  const tryDemo = async () => {
    setError('')
    setLoading(true)
    try {
      await demoLogin()
      success('Demo session ready.')
    } catch {
      const message = 'Demo sign-in unavailable.'
      setError(message)
      showError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-card anim-scale-in">
        <div className="row" style={{ marginBottom: 18 }}>
          <span className="brand-mark" style={{ width: 34, height: 34 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>
              bolt
            </span>
          </span>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Sign in</div>
            <div className="subtle" style={{ fontSize: 13, marginTop: 3 }}>
              Continue to the studio workspace
            </div>
          </div>
        </div>

        {error && (
          <div className="error-box" style={{ marginBottom: 14 }}>
            <div className="row">
              <span className="material-symbols-outlined" style={{ color: '#be123c', fontSize: 18 }}>
                error
              </span>
              <span className="error-text">{error}</span>
            </div>
          </div>
        )}

        <form onSubmit={submit} className="stack">
          <label className="stack" style={{ gap: 6 }}>
            <span className="text-label">Email</span>
            <input
              type="email"
              required
              className="glass-input"
              value={form.email}
              onChange={event => setForm(prev => ({ ...prev, email: event.target.value }))}
              placeholder="you@example.com"
            />
          </label>

          <label className="stack" style={{ gap: 6 }}>
            <span className="text-label">Password</span>
            <input
              type="password"
              required
              className="glass-input"
              value={form.password}
              onChange={event => setForm(prev => ({ ...prev, password: event.target.value }))}
              placeholder="••••••••"
            />
          </label>

          <button type="submit" className="btn btn-solid-white btn-lg" disabled={loading}>
            {loading ? (
              <>
                <span className="material-symbols-outlined anim-spin" style={{ fontSize: 16 }}>
                  progress_activity
                </span>
                Signing in
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <div className="divider" style={{ margin: '16px 0' }}>
          or
        </div>

        <button type="button" className="btn btn-glass" onClick={tryDemo} disabled={loading} style={{ width: '100%' }}>
          <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
            auto_awesome
          </span>
          Try Demo
        </button>

        <p style={{ margin: '18px 0 0', fontSize: 13, color: 'var(--text-soft)', textAlign: 'center' }}>
          No account yet?{' '}
          <Link to="/signup" style={{ fontWeight: 700, color: 'var(--accent)' }}>
            Create one
          </Link>
        </p>
      </section>
    </div>
  )
}
