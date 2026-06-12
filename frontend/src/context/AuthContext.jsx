import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client'

const AUTH_STORAGE_KEY = 'memeclips_session'

const AuthContext = createContext({
  user: null,
  token: null,
  status: 'idle',
  login: async () => {},
  signup: async () => {},
  googleLogin: async () => {},
  demoLogin: () => {},
  logout: () => {},
})

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [status, setStatus] = useState('idle')

  useEffect(() => {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY)
    if (!stored) return

    let snapshot = null
    try {
      snapshot = JSON.parse(stored)
    } catch {
      localStorage.removeItem(AUTH_STORAGE_KEY)
      return
    }

    if (!snapshot?.token) return

    // If it's a demo token, bypass backend check
    if (snapshot.token === 'demo-token') {
      const demoUser = {
        user_id: 'demo-user-id',
        name: 'Clipper',
        email: 'clipper@memeclipper.com',
        provider: 'demo',
        created_at: new Date().toISOString(),
      }
      setToken(snapshot.token)
      setUser(demoUser)
      return
    }

    setStatus('loading')
    // Set header immediately — the token useEffect runs after render,
    // so we must set it here or /auth/me fires without Authorization.
    api.defaults.headers.common.Authorization = `Bearer ${snapshot.token}`
    setToken(snapshot.token)
    api
      .get('/auth/me')
      .then((response) => setUser(response.data))
      .catch(() => {
        delete api.defaults.headers.common.Authorization
        localStorage.removeItem(AUTH_STORAGE_KEY)
        setUser(null)
        setToken(null)
      })
      .finally(() => setStatus('idle'))
  }, [])

  useEffect(() => {
    if (token && token !== 'demo-token') {
      api.defaults.headers.common.Authorization = `Bearer ${token}`
    } else {
      delete api.defaults.headers.common.Authorization
    }
  }, [token])

  const persistSession = (newToken, userInfo) => {
    setUser(userInfo)
    setToken(newToken)
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: newToken }))
  }

  const clearSession = () => {
    setUser(null)
    setToken(null)
    localStorage.removeItem(AUTH_STORAGE_KEY)
  }

  const login = async (payload) => {
    setStatus('loading')
    try {
      const response = await api.post('/auth/login', payload)
      persistSession(response.data.token, response.data.user)
      return response.data
    } finally {
      setStatus('idle')
    }
  }

  const signup = async (payload) => {
    setStatus('loading')
    try {
      const response = await api.post('/auth/signup', payload)
      persistSession(response.data.token, response.data.user)
      return response.data
    } finally {
      setStatus('idle')
    }
  }

  const googleLogin = async (credential) => {
    setStatus('loading')
    try {
      const response = await api.post('/auth/google', { credential })
      persistSession(response.data.token, response.data.user)
      return response.data
    } finally {
      setStatus('idle')
    }
  }

  const demoLogin = () => {
    const demoUser = {
      user_id: 'demo-user-id',
      name: 'Clipper',
      email: 'clipper@memeclipper.com',
      provider: 'demo',
      created_at: new Date().toISOString(),
    }
    persistSession('demo-token', demoUser)
  }

  const logout = () => {
    clearSession()
  }

  const value = useMemo(
    () => ({
      user,
      token,
      status,
      login,
      signup,
      googleLogin,
      demoLogin,
      logout,
    }),
    [user, token, status],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
