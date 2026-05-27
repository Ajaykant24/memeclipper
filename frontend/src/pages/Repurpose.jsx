import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'

// ── constants ──────────────────────────────────────────────────────────────────
const BG_OPTS = [
  { id: 'black',  label: 'Black',  preview: '#0a0a0a' },
  { id: 'white',  label: 'White',  preview: '#f7f7ff' },
  { id: 'blur',   label: 'Blur',   preview: 'linear-gradient(135deg,#6b21a8,#1d4ed8)' },
  { id: 'custom', label: 'Custom', preview: null },
]
const RATIOS = [
  { id: '9:16', name: 'Vertical',  desc: 'Reels / TikTok',  icon: 'stay_current_portrait' },
  { id: '2:3',  name: 'Tall',      desc: 'Pinterest / ads', icon: 'crop_portrait' },
  { id: '4:5',  name: 'Portrait',  desc: 'Instagram feed',  icon: 'crop_5_4' },
  { id: '1:1',  name: 'Square',    desc: 'Feed post',       icon: 'square' },
  { id: '4:3',  name: 'Standard',  desc: 'Classic video',   icon: 'crop_4_3' },
  { id: '16:9', name: 'Landscape', desc: 'YouTube',         icon: 'stay_current_landscape' },
]
const INTENSITIES = [
  { id: 'light',  label: 'Light',  desc: 'Subtle transform, looks similar' },
  { id: 'medium', label: 'Medium', desc: 'Clear transformation (recommended)' },
  { id: 'heavy',  label: 'Heavy',  desc: 'Maximum transform, most copyright-safe' },
]

// ── dark design tokens (match index.css dk- / bento- system) ──────────────────
const D = {
  card:       'rgba(255,255,255,0.04)',
  cardBorder: 'rgba(255,255,255,0.08)',
  cardHover:  'rgba(255,255,255,0.06)',
  text:       'rgba(255,255,255,0.88)',
  textSoft:   'rgba(255,255,255,0.52)',
  textMuted:  'rgba(255,255,255,0.32)',
  accent:     '#ffdb00',
  accentGlow: 'rgba(255,219,0,0.18)',
  accentBorder:'rgba(255,219,0,0.35)',
  success:    '#22c55e',
  radius:     12,
}

export default function RepurposePage() {
  const nav = useNavigate()
  const fileRef = useRef(null)

  const [phase, setPhase] = useState('input')   // input | settings | queued
  const [file, setFile] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // settings
  const [bgType, setBgType] = useState('black')
  const [bgCustomColor, setBgCustomColor] = useState('#111827')
  const [blurOpacity, setBlurOpacity] = useState(0.5)
  const [ratio, setRatio] = useState('9:16')
  const [intensity, setIntensity] = useState('medium')

  // ── logic (no changes) ────────────────────────────────────────────────────
  const handleFileSelect = f => {
    if (!f) return
    setFile(f)
    setPhase('settings')
  }

  const startProcessing = async () => {
    setError('')
    setSubmitting(true)
    const fd = new FormData()
    fd.append('video', file)
    fd.append('background_type', bgType)
    fd.append('background_color', bgCustomColor)
    fd.append('blur_opacity', String(blurOpacity))
    fd.append('output_ratio', ratio)
    fd.append('intensity', intensity)
    try {
      const { data } = await api.post('/api/v2/repurpose', fd)
      if (data?.job_id) localStorage.setItem('repurpose_pending_job_id', data.job_id)
      setPhase('queued')
      setTimeout(() => nav('/projects'), 2800)
    } catch (e) {
      setError(e?.response?.data?.detail ?? e.message)
      setSubmitting(false)
    }
  }

  const reset = () => { setPhase('input'); setFile(null); setError(''); setSubmitting(false) }

  // ── tiny style helpers ─────────────────────────────────────────────────────
  const darkCard = (extra = {}) => ({
    background: D.card,
    border: `1px solid ${D.cardBorder}`,
    borderRadius: D.radius,
    ...extra,
  })

  const sectionLabel = {
    fontSize: 10, fontWeight: 700, letterSpacing: '0.09em',
    textTransform: 'uppercase', color: D.textMuted, marginBottom: 12,
  }

  const optBtn = (active, extra = {}) => ({
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '10px 14px', borderRadius: 9, cursor: 'pointer',
    fontWeight: 600, fontSize: 13, transition: 'all 0.18s',
    border: active ? `1.5px solid ${D.accentBorder}` : `1px solid ${D.cardBorder}`,
    background: active ? D.accentGlow : D.card,
    color: active ? D.accent : D.textSoft,
    outline: 'none',
    ...extra,
  })

  const iconBtn = (active) => ({
    padding: 14, borderRadius: 10, cursor: 'pointer',
    textAlign: 'center', transition: 'all 0.18s',
    border: active ? `1.5px solid ${D.accentBorder}` : `1px solid ${D.cardBorder}`,
    background: active ? D.accentGlow : D.card,
    outline: 'none',
  })

  // ── QUEUED ────────────────────────────────────────────────────────────────
  if (phase === 'queued') return (
    <div className="dk-content anim-fade-up" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '70vh' }}>
      <div style={{ ...darkCard({ padding: 52, textAlign: 'center', maxWidth: 520, width: '100%' }) }}>

        {/* Success icon */}
        <div style={{
          width: 84, height: 84, borderRadius: '50%', margin: '0 auto 28px',
          background: 'rgba(34,197,94,0.1)', border: '1.5px solid rgba(34,197,94,0.3)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          animation: 'rp-pulse 2s ease-in-out infinite',
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 42, color: D.success, fontVariationSettings: "'FILL' 1" }}>check_circle</span>
        </div>

        <h2 style={{ margin: '0 0 10px', fontSize: 24, fontWeight: 800, color: D.text, letterSpacing: '-0.4px' }}>
          🎬 Clips are being generated!
        </h2>
        <p style={{ margin: '0 0 8px', fontSize: 15, color: D.textSoft, lineHeight: 1.75 }}>
          Your video is processing in the background.<br />
          <strong style={{ color: D.text }}>You can safely leave — no need to wait!</strong>
        </p>
        <p style={{ margin: '0 0 28px', fontSize: 13, color: D.textMuted }}>
          Head to <strong style={{ color: D.textSoft }}>Projects</strong> — clips appear there when ready.
        </p>

        {/* Indeterminate progress */}
        <div style={{ height: 4, background: 'rgba(255,255,255,0.07)', borderRadius: 99, overflow: 'hidden', marginBottom: 28 }}>
          <div style={{
            height: '100%', width: '42%', borderRadius: 99,
            background: `linear-gradient(90deg, ${D.accent}, ${D.success})`,
            animation: 'rp-slide 1.8s ease-in-out infinite',
          }} />
        </div>

        <p style={{ margin: '0 0 24px', fontSize: 12, color: D.textMuted }}>Redirecting you to Projects…</p>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="dk-action-btn" onClick={() => nav('/projects')}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>folder_open</span>
            Go to Projects Now
          </button>
          <button onClick={reset} style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '8px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700,
            border: `1px solid ${D.cardBorder}`, background: D.card, color: D.textSoft,
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>add</span>
            Upload Another
          </button>
        </div>
      </div>

      <style>{`
        @keyframes rp-pulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(34,197,94,.2); }
          50%      { box-shadow: 0 0 0 16px rgba(34,197,94,0); }
        }
        @keyframes rp-slide {
          0%   { transform: translateX(-130%); }
          100% { transform: translateX(320%); }
        }
      `}</style>
    </div>
  )

  // ── INPUT ─────────────────────────────────────────────────────────────────
  if (phase === 'input') return (
    <div className="dk-content anim-fade-up">
      <div className="proj-page">

        {/* Header */}
        <div className="proj-header">
          <div>
            <h1 className="proj-heading">Long to Short</h1>
            <p className="proj-subheading">Turn any video into viral short-form clips. Fire &amp; forget — no need to stay on the page.</p>
          </div>
        </div>

        {error && (
          <div style={{ padding: '11px 16px', borderRadius: 10, background: 'rgba(225,29,72,0.1)', border: '1px solid rgba(225,29,72,0.25)', color: '#f87171', fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        )}

        {/* Hidden file input */}
        <input
          ref={fileRef} type="file"
          accept="video/mp4,video/mov,video/webm,.mp4,.mov,.webm"
          style={{ display: 'none' }}
          onChange={e => handleFileSelect(e.target.files?.[0])}
        />

        {/* Drop zone */}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); handleFileSelect(e.dataTransfer.files?.[0]) }}
          style={{
            width: '100%', minHeight: 260,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18,
            cursor: 'pointer', outline: 'none', border: 'none', borderRadius: 14,
            background: dragOver ? 'rgba(255,219,0,0.08)' : D.card,
            border: `2px dashed ${dragOver ? D.accentBorder : D.cardBorder}`,
            transition: 'all 0.22s',
          }}
        >
          <div style={{
            width: 70, height: 70, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: dragOver ? D.accentGlow : 'rgba(255,255,255,0.05)',
            border: `1px solid ${dragOver ? D.accentBorder : D.cardBorder}`,
            transition: 'all 0.22s',
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 34, color: dragOver ? D.accent : D.textSoft, fontVariationSettings: "'FILL' 1" }}>cloud_upload</span>
          </div>

          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: 17, color: D.text, marginBottom: 6 }}>
              {dragOver ? 'Drop to upload' : 'Click or drag your video here'}
            </div>
            <div style={{ fontSize: 13, color: D.textMuted }}>MP4 · MOV · WEBM — Any file size</div>
          </div>

          <span className="dk-action-btn" style={{ pointerEvents: 'none' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>upload_file</span>
            Select Video
          </span>
        </button>

        {/* Info cards */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ ...darkCard({ padding: '14px 18px' }), display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9, flexShrink: 0,
              background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#818cf8', fontVariationSettings: "'FILL' 1" }}>cloud_done</span>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: D.text, marginBottom: 3 }}>Background Processing</div>
              <div style={{ fontSize: 12, color: D.textSoft, lineHeight: 1.55 }}>Upload &amp; leave. Clips are generated while you do other things.</div>
            </div>
          </div>
          <div style={{ ...darkCard({ padding: '14px 18px' }), display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 9, flexShrink: 0,
              background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18, color: '#4ade80', fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13, color: D.text, marginBottom: 3 }}>AI-Powered Clips</div>
              <div style={{ fontSize: 12, color: D.textSoft, lineHeight: 1.55 }}>Gemini analyzes your video and generates 20 unique overlay hooks.</div>
            </div>
          </div>
        </div>

      </div>
    </div>
  )

  // ── SETTINGS ──────────────────────────────────────────────────────────────
  if (phase === 'settings') return (
    <div className="dk-content anim-fade-up">
      <div className="proj-page">

        {/* Header */}
        <div className="proj-header">
          <div>
            <h1 className="proj-heading">Configure Output</h1>
            <p className="proj-subheading">Choose your format, then hit Generate — you can leave the page immediately after.</p>
          </div>
          <button onClick={reset} style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '8px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700,
            border: `1px solid ${D.cardBorder}`, background: D.card, color: D.textSoft, outline: 'none',
          }}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>arrow_back</span>
            Change Video
          </button>
        </div>

        {/* File name bar */}
        <div style={{
          ...darkCard({ padding: '11px 18px', borderColor: 'rgba(34,197,94,0.25)', background: 'rgba(34,197,94,0.06)' }),
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 18, color: D.success, fontVariationSettings: "'FILL' 1", flexShrink: 0 }}>check_circle</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: D.text, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file?.name}</span>
          <span style={{ fontSize: 12, color: D.textMuted, flexShrink: 0 }}>
            {file?.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : ''}
          </span>
        </div>

        {/* Fire & forget notice */}
        <div style={{
          ...darkCard({ padding: '10px 18px', borderColor: 'rgba(99,102,241,0.25)', background: 'rgba(99,102,241,0.06)' }),
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 17, color: '#818cf8', fontVariationSettings: "'FILL' 1", flexShrink: 0 }}>rocket_launch</span>
          <span style={{ fontSize: 13, color: D.textSoft }}>
            <strong style={{ color: D.text }}>Fire &amp; forget:</strong> Hit Generate, then close this tab. Clips appear in Projects when ready.
          </span>
        </div>

        {error && (
          <div style={{ padding: '11px 16px', borderRadius: 10, background: 'rgba(225,29,72,0.1)', border: '1px solid rgba(225,29,72,0.25)', color: '#f87171', fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        )}

        {/* Main settings card */}
        <div style={darkCard({ padding: 28 })}>

          {/* ── Canvas & Background ── */}
          <div style={{ marginBottom: 28 }}>
            <div style={sectionLabel}>Canvas &amp; Background</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
              {BG_OPTS.map(o => {
                const preview = o.id === 'custom' ? bgCustomColor : o.preview
                return (
                  <button key={o.id} type="button" onClick={() => setBgType(o.id)} style={optBtn(bgType === o.id)}>
                    <span style={{
                      width: 18, height: 18, borderRadius: 5, flexShrink: 0,
                      background: preview, border: `1px solid ${D.cardBorder}`, display: 'inline-block',
                    }} />
                    {o.label}
                  </button>
                )
              })}
            </div>

            {bgType === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12, padding: 14, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: `1px solid ${D.cardBorder}` }}>
                <input type="color" value={bgCustomColor} onChange={e => setBgCustomColor(e.target.value)}
                  aria-label="Canvas background color"
                  style={{ width: 38, height: 38, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: D.text }}>Canvas color</div>
                  <div style={{ fontSize: 11, color: D.textMuted, fontFamily: 'monospace' }}>{bgCustomColor.toUpperCase()}</div>
                </div>
              </div>
            )}

            {bgType === 'blur' && (
              <div style={{ marginTop: 12, padding: 14, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: `1px solid ${D.cardBorder}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: D.textMuted, marginBottom: 8 }}>
                  <span>Blur strength</span>
                  <span style={{ color: D.accent }}>{Math.round(blurOpacity * 100)}%</span>
                </div>
                <input type="range" min="0.15" max="1" step="0.05" value={blurOpacity}
                  onChange={e => setBlurOpacity(Number(e.target.value))}
                  style={{ width: '100%', accentColor: D.accent }} />
              </div>
            )}
          </div>

          {/* ── Aspect Ratio ── */}
          <div style={{ marginBottom: 28 }}>
            <div style={sectionLabel}>Aspect Ratio</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
              {RATIOS.map(r => (
                <button key={r.id} type="button" onClick={() => setRatio(r.id)} style={iconBtn(ratio === r.id)}>
                  <span className="material-symbols-outlined" style={{ fontSize: 22, color: ratio === r.id ? D.accent : D.textSoft, display: 'block', marginBottom: 4 }}>{r.icon}</span>
                  <div style={{ fontSize: 12, fontWeight: 700, color: D.text }}>{r.name}</div>
                  <div style={{ fontSize: 10, color: D.textMuted, marginTop: 2 }}>{r.id}</div>
                </button>
              ))}
            </div>
          </div>

          {/* ── Transform Intensity ── */}
          <div style={{ marginBottom: 24 }}>
            <div style={sectionLabel}>Transform Intensity</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
              {INTENSITIES.map(t => (
                <button key={t.id} type="button" onClick={() => setIntensity(t.id)} style={iconBtn(intensity === t.id)}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: intensity === t.id ? D.accent : D.text, marginBottom: 4 }}>{t.label}</div>
                  <div style={{ fontSize: 11, color: D.textMuted }}>{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Generate button */}
          <button
            type="button"
            onClick={startProcessing}
            disabled={submitting}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              padding: '15px 24px', borderRadius: 10, cursor: submitting ? 'not-allowed' : 'pointer',
              fontSize: 15, fontWeight: 800, letterSpacing: '-0.2px',
              border: `1px solid ${D.accentBorder}`,
              background: submitting ? 'rgba(255,219,0,0.12)' : `linear-gradient(180deg, #fff176 0%, ${D.accent} 60%, #d8b900 100%)`,
              color: submitting ? D.accent : '#fff',
              boxShadow: submitting ? 'none' : '0 6px 30px rgba(255,219,0,0.36), 0 0 44px rgba(255,219,0,0.18)',
              opacity: submitting ? 0.75 : 1,
              transition: 'all 0.2s',
              outline: 'none',
            }}
          >
            {submitting ? (
              <><span className="material-symbols-outlined anim-spin" style={{ fontSize: 20 }}>progress_activity</span> Creating Project…</>
            ) : (
              <><span className="material-symbols-outlined" style={{ fontSize: 20 }}>rocket_launch</span> Generate Clips →</>
            )}
          </button>
        </div>

      </div>
    </div>
  )

  return null
}
