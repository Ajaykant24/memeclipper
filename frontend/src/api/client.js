import axios from 'axios'

// Dev mode (npm run dev) → local backend. Production build → Render.
// Override either with VITE_API_URL in an .env file.
const configuredApiBase =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:8000' : 'https://memeclipper-api.onrender.com')

export const API_BASE = configuredApiBase.replace(/\/+$/, '')

export const api = axios.create({
  baseURL: API_BASE,
})

// Global 401 handler — clear session and send to sign-in when any token expires
api.interceptors.response.use(
  response => response,
  error => {
    if (error?.response?.status === 401) {
      const key = 'memeclips_session'
      if (localStorage.getItem(key)) {
        localStorage.removeItem(key)
        delete api.defaults.headers.common.Authorization
        // Only redirect if not already on an auth page
        const path = window.location.pathname
        if (!path.startsWith('/signin') && !path.startsWith('/signup') && path !== '/') {
          window.location.href = '/signin'
        }
      }
    }
    return Promise.reject(error)
  }
)
