import axios from 'axios'

export const API_BASE =
  import.meta.env.VITE_API_URL || 'https://memeclipper.onrender.com'

export const api = axios.create({
  baseURL: API_BASE,
})
