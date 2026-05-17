import axios from 'axios'

const RENDER_API_URL = 'https://memeclipper-api.onrender.com'
const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname)

export const API_BASE =
  import.meta.env.VITE_API_URL ||
  (isLocalHost ? `${window.location.protocol}//127.0.0.1:8000` : RENDER_API_URL)

export const api = axios.create({
  baseURL: API_BASE,
})
