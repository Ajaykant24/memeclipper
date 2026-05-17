import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from './api/client'

const BG_OPTS = [
  { id:'black', label:'Black', color:'#27187e' },
  { id:'white', label:'White', color:'#f7f7ff' },
  { id:'blur', label:'Blur', color:'linear-gradient(135deg,#6b21a8,#1d4ed8)' },
  { id:'custom', label:'Custom', color:'var(--repurpose-custom-bg, #111827)' },
]
const RATIOS = [
  { id:'9:16', name:'Vertical', desc:'Reels / TikTok', icon:'stay_current_portrait' },
  { id:'2:3', name:'Tall', desc:'Pinterest / ads', icon:'crop_portrait' },
  { id:'4:5', name:'Portrait', desc:'Instagram feed', icon:'crop_5_4' },
  { id:'3:4', name:'Classic Portrait', desc:'Social portrait', icon:'crop_portrait' },
  { id:'1:1', name:'Square', desc:'Feed post', icon:'square' },
  { id:'3:2', name:'Photo', desc:'Editorial', icon:'crop_3_2' },
  { id:'4:3', name:'Standard', desc:'Classic video', icon:'crop_4_3' },
  { id:'16:9', name:'Landscape', desc:'YouTube', icon:'stay_current_landscape' },
  { id:'21:9', name:'Wide', desc:'Cinematic', icon:'crop_16_9' },
]
const CAPTION_TEMPLATES = [
  { id:'classic', name:'Classic', desc:'White text, black outline', icon:'subtitles' },
  { id:'bold', name:'Bold Pop', desc:'Large bold, color flash', icon:'format_bold' },
  { id:'minimal', name:'Minimal', desc:'Small clean, lower third', icon:'text_fields' },
  { id:'fire', name:'Fire Mode', desc:'Animated word drop', icon:'local_fire_department' },
  { id:'subtitle', name:'Subtitle', desc:'Two lines, standard', icon:'closed_caption' },
  { id:'karaoke', name:'Karaoke', desc:'Word highlights', icon:'mic' },
]
const INTENSITIES = [
  { id:'light', label:'Light', desc:'Subtle transform, looks similar' },
  { id:'medium', label:'Medium', desc:'Clear transformation (recommended)' },
  { id:'heavy', label:'Heavy', desc:'Maximum transform, most copyright-safe' },
]

export default function RepurposePage() {
  const nav = useNavigate()
  const fileRef = useRef(null)

  const [phase, setPhase] = useState('input') // input | settings | queued
  const [file, setFile] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Settings
  const [captionsOn, setCaptionsOn] = useState(false)
  const [captionTpl, setCaptionTpl] = useState('classic')
  const [wordSize, setWordSize] = useState(1)
  const [captionColor, setCaptionColor] = useState('#f7f7ff')
  const [captionPos, setCaptionPos] = useState('bottom')
  const [bgType, setBgType] = useState('black')
  const [bgCustomColor, setBgCustomColor] = useState('#111827')
  const [blurOpacity, setBlurOpacity] = useState(0.5)
  const [ratio, setRatio] = useState('9:16')
  const [intensity, setIntensity] = useState('medium')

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
    if (captionsOn) {
      fd.append('caption_template', captionTpl)
      fd.append('caption_color', captionColor)
      fd.append('caption_position', captionPos)
    }

    try {
      await api.post('/api/v2/repurpose', fd)
      setPhase('queued')
      // Redirect to projects after a brief success moment
      setTimeout(() => nav('/projects'), 2800)
    } catch (e) {
      setError(e?.response?.data?.detail ?? e.message)
      setSubmitting(false)
    }
  }

  const reset = () => {
    setPhase('input'); setFile(null); setError(''); setSubmitting(false)
  }

  const wordSizes = ['Small','Medium','Large','XL']
  const colorOpts = ['#ffdb00','#fff8b3','#323232','#3d3d3d']

  const Pill = ({active, onClick, children, style}) => (
    <button type="button" onClick={onClick} style={{
      padding:'9px 14px', borderRadius:12, fontSize:13, fontWeight:600, cursor:'pointer', transition:'all 0.2s',
      border: active ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
      background: active ? 'rgba(39, 24, 126, 0.1)' : 'var(--color-surface-2)',
      color: active ? 'var(--color-accent)' : 'var(--color-text-secondary)', ...style
    }}>{children}</button>
  )

  const Section = ({title, children}) => (
    <div style={{marginBottom:24}}>
      <div style={{fontSize:11, fontWeight:700, color:'var(--color-text-secondary)', textTransform:'uppercase', letterSpacing:'0.08em', marginBottom:10, fontFamily:'Space Mono'}}>{title}</div>
      {children}
    </div>
  )

  // ── QUEUED / SUCCESS ──
  if (phase === 'queued') return (
    <div className="app-page anim-fade-up" style={{maxWidth:600, margin:'0 auto'}}>
      <div className="surface-card" style={{padding:56, textAlign:'center'}}>
        {/* Animated checkmark */}
        <div style={{
          width:88, height:88, borderRadius:'50%', margin:'0 auto 28px',
          background:'linear-gradient(135deg, rgba(22,163,74,0.15), rgba(22,163,74,0.05))',
          border:'2px solid rgba(22,163,74,0.3)',
          display:'flex', alignItems:'center', justifyContent:'center',
          animation:'pulse-success 2s ease-in-out infinite'
        }}>
          <span className="material-symbols-outlined" style={{fontSize:44, color:'#16a34a', fontVariationSettings:"'FILL' 1"}}>check_circle</span>
        </div>

        <h2 style={{fontSize:26, fontWeight:800, marginBottom:10, fontFamily:'Syne', color:'var(--color-text-primary)'}}>
          Clips are being generated!
        </h2>
        <p style={{fontSize:15, color:'var(--color-text-secondary)', lineHeight:1.7, marginBottom:8}}>
          Your video is being processed in the background.<br/>
          <strong style={{color:'var(--color-text-primary)'}}>You can safely leave this page.</strong>
        </p>
        <p style={{fontSize:13, color:'var(--color-text-secondary)', marginBottom:36}}>
          Check <strong>Projects</strong> — your clips will appear there when ready.
        </p>

        {/* Progress bar (indeterminate) */}
        <div style={{height:4, background:'var(--color-border)', borderRadius:4, overflow:'hidden', marginBottom:36}}>
          <div style={{
            height:'100%', width:'40%', borderRadius:4,
            background:'linear-gradient(90deg, var(--color-accent), #16a34a)',
            animation:'slide-indeterminate 1.8s ease-in-out infinite'
          }}/>
        </div>

        <p style={{fontSize:12, color:'var(--color-text-secondary)', marginBottom:24}}>
          Redirecting you to Projects…
        </p>

        <button className="btn btn-orange" onClick={() => nav('/projects')} style={{justifyContent:'center', padding:'13px 28px'}}>
          <span className="material-symbols-outlined" style={{fontSize:18}}>folder_open</span>
          Go to Projects Now
        </button>
      </div>

      <style>{`
        @keyframes pulse-success {
          0%, 100% { box-shadow: 0 0 0 0 rgba(22,163,74,0.25); }
          50% { box-shadow: 0 0 0 18px rgba(22,163,74,0); }
        }
        @keyframes slide-indeterminate {
          0% { transform: translateX(-120%); }
          100% { transform: translateX(350%); }
        }
      `}</style>
    </div>
  )

  // ── INPUT ──
  if (phase === 'input') return (
    <div className="app-page anim-fade-up" style={{maxWidth:720, margin:'0 auto'}}>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Long to Short</h1>
          <p className="app-page-subtitle">Turn any clip into a new viral post. Bypass copyright. Beat audio flags.</p>
        </div>
      </div>
      {error && <div className="error-box" style={{marginBottom:20}}><span className="error-text">{error}</span></div>}

      <input ref={fileRef} type="file" accept="video/mp4,video/mov,video/webm,.mp4,.mov,.webm" style={{display:'none'}} onChange={e => handleFileSelect(e.target.files?.[0])}/>

      {/* Upload zone */}
      <button type="button" onClick={() => fileRef.current?.click()}
        onDragOver={e => {e.preventDefault(); setDragOver(true)}} onDragLeave={() => setDragOver(false)}
        onDrop={e => {e.preventDefault(); setDragOver(false); handleFileSelect(e.dataTransfer.files?.[0])}}
        style={{
          width:'100%', minHeight:260,
          border:`2px dashed ${dragOver ? 'var(--color-accent)' : 'var(--color-border)'}`,
          borderRadius:24, background: dragOver ? 'rgba(39, 24, 126, 0.06)' : 'transparent',
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
          gap:16, cursor:'pointer', transition:'all 0.25s'
        }}>
        <div style={{
          width:72, height:72, borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center',
          background: dragOver ? 'rgba(39, 24, 126, 0.15)' : 'var(--color-surface-2)',
          border:'1px solid var(--color-border)', transition:'all 0.25s'
        }}>
          <span className="material-symbols-outlined" style={{fontSize:36, color: dragOver ? 'var(--color-accent)' : 'var(--color-text-secondary)', fontVariationSettings:"'FILL' 1"}}>cloud_upload</span>
        </div>
        <div>
          <div style={{fontWeight:700, fontSize:18, color:'var(--color-text-primary)', marginBottom:6}}>
            {dragOver ? 'Drop to upload' : 'Click or drag your video here'}
          </div>
          <div style={{fontSize:13, color:'var(--color-text-secondary)'}}>MP4 · MOV · WEBM — No file size limit</div>
        </div>
        <span className="btn btn-orange" style={{pointerEvents:'none', fontSize:13}}>
          <span className="material-symbols-outlined" style={{fontSize:15}}>upload_file</span> Select Video
        </span>
      </button>

      {/* Info box */}
      <div className="surface-card" style={{padding:'16px 20px', marginTop:20, display:'flex', alignItems:'flex-start', gap:14}}>
        <span className="material-symbols-outlined" style={{fontSize:20, color:'var(--color-accent)', marginTop:1, fontVariationSettings:"'FILL' 1"}}>info</span>
        <div>
          <div style={{fontWeight:700, fontSize:13, color:'var(--color-text-primary)', marginBottom:4}}>Background Processing</div>
          <div style={{fontSize:13, color:'var(--color-text-secondary)', lineHeight:1.6}}>
            Once you hit <strong>Generate Clips</strong>, your project is created automatically and processing begins in the background. 
            You don't need to stay on this page — clips will be waiting in <strong>Projects</strong> when done.
          </div>
        </div>
      </div>
    </div>
  )

  // ── SETTINGS ──
  if (phase === 'settings') return (
    <div className="app-page anim-fade-up" style={{maxWidth:900, margin:'0 auto'}}>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Repurpose Settings</h1>
          <p className="app-page-subtitle">Configure your output, then we'll process it in the background.</p>
        </div>
        <button className="btn btn-subtle" onClick={reset}>
          <span className="material-symbols-outlined" style={{fontSize:16}}>arrow_back</span> Change Clip
        </button>
      </div>

      <div className="surface-card" style={{padding:'14px 20px', marginBottom:24, borderColor:'rgba(22,163,74,0.3)', background:'rgba(22,163,74,0.07)', display:'flex', alignItems:'center', gap:12}}>
        <span className="material-symbols-outlined" style={{fontSize:20, color:'#16a34a', fontVariationSettings:"'FILL' 1"}}>check_circle</span>
        <span style={{fontSize:14, fontWeight:600, color:'var(--color-text-primary)'}}>{file?.name}</span>
        <span style={{fontSize:12, color:'var(--color-text-secondary)', marginLeft:'auto'}}>
          {file?.size ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : ''}
        </span>
      </div>

      {/* Background processing notice */}
      <div className="surface-card" style={{padding:'12px 18px', marginBottom:24, borderColor:'rgba(99,102,241,0.3)', background:'rgba(99,102,241,0.06)', display:'flex', alignItems:'center', gap:12}}>
        <span className="material-symbols-outlined" style={{fontSize:18, color:'#6366f1', fontVariationSettings:"'FILL' 1"}}>cloud_done</span>
        <span style={{fontSize:13, color:'var(--color-text-secondary)'}}>
          <strong style={{color:'var(--color-text-primary)'}}>Fire & forget:</strong> Hit Generate and leave — clips appear in Projects when ready.
        </span>
      </div>

      {error && <div className="error-box" style={{marginBottom:20}}><span className="error-text">{error}</span></div>}

      <div className="surface-card" style={{padding:28, marginBottom:24}}>
        {/* Captions */}
        <Section title="Captions">
          <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: captionsOn ? 16 : 0}}>
            <span style={{fontSize:14, fontWeight:600, color:'var(--color-text-primary)'}}>Enable Captions</span>
            <button type="button" className={`editor-toggle ${captionsOn ? 'is-on' : ''}`} onClick={() => setCaptionsOn(v => !v)} style={{border:'none'}}><span/></button>
          </div>
          {captionsOn && (
            <div style={{display:'grid', gap:14, marginTop:8}}>
              <div style={{display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10}}>
                {CAPTION_TEMPLATES.map(t => (
                  <button key={t.id} type="button" onClick={() => setCaptionTpl(t.id)} style={{
                    padding:12, borderRadius:14, cursor:'pointer', textAlign:'center', transition:'all 0.2s',
                    border: captionTpl === t.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                    background: captionTpl === t.id ? 'rgba(39, 24, 126, 0.1)' : 'var(--color-surface-2)',
                  }}>
                    <span className="material-symbols-outlined" style={{fontSize:22, color: captionTpl === t.id ? 'var(--color-accent)' : 'var(--color-text-secondary)', display:'block', marginBottom:4}}>{t.icon}</span>
                    <div style={{fontSize:11, fontWeight:700, color:'var(--color-text-primary)'}}>{t.name}</div>
                  </button>
                ))}
              </div>
              <div style={{display:'flex', gap:16}}>
                <div style={{flex:1}}>
                  <div style={{fontSize:11, fontWeight:700, color:'var(--color-text-secondary)', marginBottom:8}}>WORD SIZE</div>
                  <div style={{display:'flex', gap:6}}>{wordSizes.map((s,i) => <Pill key={s} active={wordSize===i} onClick={() => setWordSize(i)} style={{flex:1, padding:'7px 4px', fontSize:11}}>{s}</Pill>)}</div>
                </div>
                <div style={{flex:1}}>
                  <div style={{fontSize:11, fontWeight:700, color:'var(--color-text-secondary)', marginBottom:8}}>COLOR</div>
                  <div style={{display:'flex', gap:6, alignItems:'center'}}>
                    {colorOpts.map(c => <button key={c} type="button" onClick={() => setCaptionColor(c)} style={{width:24, height:24, borderRadius:6, background:c, border: captionColor===c ? '2px solid var(--color-accent)' : '2px solid transparent', cursor:'pointer'}}/>)}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Section>

        {/* Background */}
        <Section title="Canvas & Background">
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(132px, 1fr))', gap:10}}>
            {BG_OPTS.map(o => (
              <button key={o.id} type="button" onClick={() => setBgType(o.id)} style={{
                display:'flex', alignItems:'center', gap:8, padding:'10px 14px', borderRadius:12, cursor:'pointer', fontWeight:600, fontSize:13, transition:'all 0.2s',
                border: bgType===o.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                background: bgType===o.id ? 'rgba(39, 24, 126, 0.08)' : 'var(--color-surface-2)', color:'var(--color-text-primary)',
                '--repurpose-custom-bg': bgCustomColor,
              }}>
                <span style={{width:20, height:20, borderRadius:6, background:o.color, border:'1px solid var(--color-border)'}}/>
                {o.label}
              </button>
            ))}
          </div>
          {bgType === 'custom' && (
            <div style={{display:'flex', alignItems:'center', gap:12, marginTop:14, padding:14, borderRadius:14, background:'var(--color-surface-2)', border:'1px solid var(--color-border)'}}>
              <input type="color" value={bgCustomColor} onChange={e => setBgCustomColor(e.target.value)} aria-label="Canvas background color" style={{width:40, height:40, border:'none', background:'transparent', cursor:'pointer', padding:0, flexShrink:0}}/>
              <div>
                <div style={{fontSize:13, fontWeight:700, color:'var(--color-text-primary)'}}>Canvas color</div>
                <div style={{fontSize:12, color:'var(--color-text-secondary)', fontFamily:'Space Mono'}}>{bgCustomColor.toUpperCase()}</div>
              </div>
            </div>
          )}
          {bgType === 'blur' && (
            <div style={{marginTop:14, padding:14, borderRadius:14, background:'var(--color-surface-2)', border:'1px solid var(--color-border)'}}>
              <div style={{display:'flex', justifyContent:'space-between', fontSize:12, fontWeight:700, color:'var(--color-text-secondary)', marginBottom:8}}>
                <span>Blur background strength</span>
                <span>{Math.round(blurOpacity * 100)}%</span>
              </div>
              <input type="range" min="0.15" max="1" step="0.05" value={blurOpacity} onChange={e => setBlurOpacity(Number(e.target.value))} style={{width:'100%', accentColor:'var(--color-accent)'}}/>
            </div>
          )}
        </Section>

        {/* Ratio */}
        <Section title="Aspect Ratio">
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(128px, 1fr))', gap:10}}>
            {RATIOS.map(r => (
              <button key={r.id} type="button" onClick={() => setRatio(r.id)} style={{
                padding:14, borderRadius:14, cursor:'pointer', textAlign:'center', transition:'all 0.2s',
                border: ratio===r.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                background: ratio===r.id ? 'rgba(39, 24, 126, 0.1)' : 'var(--color-surface-2)',
              }}>
                <span className="material-symbols-outlined" style={{fontSize:22, color: ratio===r.id ? 'var(--color-accent)' : 'var(--color-text-secondary)', display:'block', marginBottom:4}}>{r.icon}</span>
                <div style={{fontSize:12, fontWeight:700, color:'var(--color-text-primary)'}}>{r.name}</div>
                <div style={{fontSize:10, color:'var(--color-text-secondary)', marginTop:2}}>{r.id}</div>
              </button>
            ))}
          </div>
        </Section>

        {/* Intensity */}
        <Section title="Transform Intensity">
          <div style={{display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10}}>
            {INTENSITIES.map(t => (
              <button key={t.id} type="button" onClick={() => setIntensity(t.id)} style={{
                padding:16, borderRadius:14, cursor:'pointer', textAlign:'center', transition:'all 0.2s',
                border: intensity===t.id ? '2px solid var(--color-accent)' : '1px solid var(--color-border)',
                background: intensity===t.id ? 'rgba(39, 24, 126, 0.1)' : 'var(--color-surface-2)',
              }}>
                <div style={{fontSize:14, fontWeight:700, color:'var(--color-text-primary)', marginBottom:4}}>{t.label}</div>
                <div style={{fontSize:11, color:'var(--color-text-secondary)'}}>{t.desc}</div>
              </button>
            ))}
          </div>
        </Section>

        <button
          type="button"
          className="btn btn-orange"
          onClick={startProcessing}
          disabled={submitting}
          style={{width:'100%', justifyContent:'center', padding:'16px 24px', fontSize:16, marginTop:8, boxShadow:'0 0 30px rgba(39, 24, 126, 0.4)', opacity: submitting ? 0.7 : 1}}
        >
          {submitting ? (
            <><span className="material-symbols-outlined anim-spin" style={{fontSize:20}}>progress_activity</span> Creating Project…</>
          ) : (
            <><span className="material-symbols-outlined" style={{fontSize:20}}>recycling</span> Generate Clips →</>
          )}
        </button>
      </div>
    </div>
  )

  return null
}
