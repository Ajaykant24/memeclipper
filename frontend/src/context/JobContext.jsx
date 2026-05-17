/**
 * JobContext — global background-job tracker.
 *
 * • Saves the active job_id to localStorage so it survives page refresh.
 * • Polls /status/:id every 3 s regardless of which page the user is on.
 * • When done → sets `completedJob` state so AppLayout can show a toast.
 * • Any component can call `startJob(videoId)` to begin tracking.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'

const STORAGE_KEY = 'memeclips-active-job'

const JobContext = createContext(null)

export function JobProvider({ children }) {
  const [activeJob,    setActiveJob]    = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') } catch { return null }
  })
  // { status, progress, project_id, project_title, error }
  const [jobState,     setJobState]     = useState(null)
  const [completedJob, setCompletedJob] = useState(null)   // set briefly when job finishes
  const pollRef = useRef(null)

  const stopPoll = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null }
  }, [])

  /** Call this when you kick off a new processing job */
  const startJob = useCallback((videoId, label = '') => {
    const job = { videoId, label, startedAt: Date.now() }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(job))
    setActiveJob(job)
    setJobState({ status: 'processing', progress: 0 })
    setCompletedJob(null)
  }, [])

  /** Clear persisted job (e.g. user dismisses notification) */
  const clearJob = useCallback(() => {
    stopPoll()
    localStorage.removeItem(STORAGE_KEY)
    setActiveJob(null)
    setJobState(null)
    setCompletedJob(null)
  }, [stopPoll])

  // Start/resume polling whenever activeJob changes
  useEffect(() => {
    if (!activeJob?.videoId) return
    stopPoll()

    const poll = async () => {
      try {
        const res = await api.get(`/status/${activeJob.videoId}`)
        const s   = res.data
        const st  = String(s.status || '').toLowerCase()

        setJobState({ status: s.status, progress: s.progress || 0, error: s.error })

        if (st === 'done') {
          stopPoll()
          const finished = {
            ...activeJob,
            project_id:    s.project_id,
            project_title: s.project_title || s.source_title || 'Your project',
            clips:         s.clips || [],
          }
          setCompletedJob(finished)
          localStorage.removeItem(STORAGE_KEY)
          setActiveJob(null)
        } else if (st === 'failed' || st === 'interrupted' || st === 'not found') {
          stopPoll()
          localStorage.removeItem(STORAGE_KEY)
          setActiveJob(null)
        }
      } catch {
        // Network blip — keep polling
      }
    }

    poll() // immediate first check
    pollRef.current = setInterval(poll, 3000)
    return () => stopPoll()
  }, [activeJob, stopPoll])

  return (
    <JobContext.Provider value={{ activeJob, jobState, completedJob, startJob, clearJob, setCompletedJob }}>
      {children}
    </JobContext.Provider>
  )
}

export function useJob() {
  const ctx = useContext(JobContext)
  if (!ctx) throw new Error('useJob must be used inside JobProvider')
  return ctx
}
