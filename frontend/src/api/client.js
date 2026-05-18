import axios from 'axios'

const configuredApiBase = import.meta.env.VITE_API_URL || 'https://memeclipper-api.onrender.com'

export const API_BASE = configuredApiBase.replace(/\/+$/, '')

export const api = axios.create({
  baseURL: API_BASE,
})
