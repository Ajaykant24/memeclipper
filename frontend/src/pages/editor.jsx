import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, API_BASE } from '../api/client'

const STAGE_W = 405
const STAGE_H = 720
const EXPORT_H = 1920
const EXPORT_SCALE = EXPORT_H / STAGE_H
const DEFAULT_OUTPUT_RATIO = '3:2'
const PREVIEW_VERTICAL_SHIFT = 39
const TEXT_LINE_LIMIT = 32
const TEXT_MAX_LINES = 3
const TEXT_VIDEO_GAP = 14

const RATIOS = [
  { label: '3:2', w: 3, h: 2 },
  { label: '9:16', w: 9, h: 16 },
  { label: '2:3', w: 2, h: 3 },
  { label: '3:4', w: 3, h: 4 },
  { label: '16:9', w: 16, h: 9 },
  { label: '1:1', w: 1, h: 1 },
  { label: '4:5', w: 4, h: 5 },
  { label: '4:3', w: 4, h: 3 },
  { label: '21:9', w: 21, h: 9 },
]

const BG_OPTIONS = [
  { id: 'black', label: 'Black' },
  { id: 'white', label: 'White' },
  { id: 'blur', label: 'Blur Video' },
  { id: 'custom', label: 'Custom' },
]

const TABS = [
  { id: 'overlay', label: 'Overlay' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'background', label: 'Background' },
  { id: 'logo', label: 'Logo' },
]

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function isDarkHexColor(value) {
  const hex = String(value || '').replace('#', '').trim()
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return ((r * 299 + g * 587 + b * 114) / 1000) < 90
}

function makeOverlayImage({ lines, textBox, fontSize, color, align, style, shadow }) {
  if (!lines.length) return ''

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(STAGE_W * EXPORT_SCALE)
  canvas.height = EXPORT_H
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const exportFontSize = fontSize * EXPORT_SCALE
  ctx.font = `800 ${exportFontSize}px Arial, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`
  ctx.textBaseline = 'top'
  ctx.textAlign = align
  ctx.fillStyle = color

  if (shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)'
    ctx.shadowBlur = 8 * EXPORT_SCALE
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 2 * EXPORT_SCALE
  }

  const lineHeight = exportFontSize * 1.25
  const gap = Math.round(exportFontSize * 0.18)
  const exportBox = {
    x: textBox.x * EXPORT_SCALE,
    y: textBox.y * EXPORT_SCALE,
    w: textBox.w * EXPORT_SCALE,
  }
  const x =
    align === 'left'
      ? exportBox.x
      : align === 'right'
        ? exportBox.x + exportBox.w
        : exportBox.x + exportBox.w / 2

  lines.forEach((line, index) => {
    const y = exportBox.y + index * (lineHeight + gap)
    if (style === 'box') {
      const metrics = ctx.measureText(line)
      const boxPaddingX = 10 * EXPORT_SCALE
      const boxPaddingY = 5 * EXPORT_SCALE
      const boxW = metrics.width + boxPaddingX * 2
      const boxH = lineHeight + boxPaddingY * 2
      const boxX = align === 'left' ? x - boxPaddingX : align === 'right' ? x - boxW + boxPaddingX : x - boxW / 2
      ctx.save()
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = 'rgba(10, 15, 25, 0.76)'
      ctx.fillRect(boxX, y - boxPaddingY, boxW, boxH)
      ctx.restore()
      ctx.fillStyle = color
    }
    ctx.fillText(line, x, y)
  })

  return canvas.toDataURL('image/png')
}

function assetUrl(path) {
  return path ? `${API_BASE}${path}` : ''
}

function readStoredJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function getClipIdValue(item) {
  return item?.clip_id || item?.id || null
}

function normalizeRatio(value) {
  const raw = String(value || '').trim()
  return RATIOS.some(item => item.label === raw) ? raw : ''
}

function inferClipRatio(clip, routeState = {}) {
  const candidates = [
    routeState.cropRatio,
    routeState.crop_ratio,
    clip?.crop_ratio,
    clip?.cropRatio,
    clip?.editor_payload?.crop_ratio,
    clip?.editor_payload?.cropRatio,
  ]

  for (const candidate of candidates) {
    const ratio = normalizeRatio(candidate)
    if (ratio) return ratio
  }

  return DEFAULT_OUTPUT_RATIO
}

function buildEditorState(targetClipId) {
  const storedClip = readStoredJson('editClip')
  const storedClipList = readStoredJson('editClipList', [])
  const legacyData = readStoredJson('memeclips-data', {})
  const legacyClips = Array.isArray(legacyData?.clips) ? legacyData.clips : []
  const clipList = (Array.isArray(storedClipList) && storedClipList.length ? storedClipList : legacyClips).filter(Boolean)

  let clip = null
  if (targetClipId) {
    clip = clipList.find(item => getClipIdValue(item) === targetClipId) || null
  }
  if (!clip && storedClip) clip = storedClip
  if (!clip && clipList.length) clip = clipList[0]

  const clipId = getClipIdValue(clip)
  const clipIndex = clipId ? clipList.findIndex(item => getClipIdValue(item) === clipId) : -1
  return { clip, clipList, clipIndex }
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = String(Math.floor(seconds) % 60).padStart(2, '0')
  return `${m}:${s}`
}

// Overlay text — 8 words per line, max 3 lines, center-aligned
// Position: bottom of video (originY=bottom), horizontally centered on video
function wrapText(value) {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (!words.length) return []

  const lines = []
  let currentLine = ''

  for (let index = 0; index < words.length; index += 1) {
    const word = words[index]
    currentLine = currentLine ? `${currentLine} ${word}` : word

    if (lines.length === TEXT_MAX_LINES - 1) {
      const remainder = [currentLine, ...words.slice(index + 1)].filter(Boolean).join(' ')
      if (remainder) lines.push(remainder)
      return lines
    }

    if (currentLine.length >= TEXT_LINE_LIMIT) {
      lines.push(currentLine)
      currentLine = ''
    }
  }

  if (currentLine) lines.push(currentLine)
  return lines
}

function getPreviewBox(label) {
  const ratio = RATIOS.find(item => item.label === label) || RATIOS[0]
  if (label === '9:16') {
    return { l: 0, t: 0, w: STAGE_W, h: STAGE_H }
  }
  const scale = Math.min((STAGE_W * 0.9) / ratio.w, (STAGE_H * 0.78) / ratio.h)
  const w = ratio.w * scale
  const h = ratio.h * scale
  return {
    l: (STAGE_W - w) / 2,
    t: (STAGE_H - h) / 2 + PREVIEW_VERTICAL_SHIFT,
    w,
    h,
  }
}

function AlignButton({ active, icon, onClick }) {
  return (
    <button type="button" className={`btn btn-sm ${active ? 'btn-solid-white' : 'btn-glass'}`} onClick={onClick}>
      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
        {icon}
      </span>
    </button>
  )
}

export default function Editor() {
  const navigate = useNavigate()
  const { clipId } = useParams()
  const videoRef = useRef(null)
  const bgVideoRef = useRef(null)
  const logoInputRef = useRef(null)
  const stageRef = useRef(null)
  const videoDragRef = useRef(null)
  const textDragRef = useRef(null)

  const [editorState, setEditorState] = useState(() => buildEditorState(clipId))
  const clip = editorState.clip
  const clipList = editorState.clipList
  const clipIndex = editorState.clipIndex
  const prevClip = clipIndex > 0 ? clipList[clipIndex - 1] : null
  const nextClip = clipIndex >= 0 && clipIndex < clipList.length - 1 ? clipList[clipIndex + 1] : null

  const location = useLocation()
  const routeState = useMemo(() => location.state || {}, [location.state])

  const [tab, setTab] = useState('overlay')
  const [ratio, setRatio] = useState(() => inferClipRatio(clip, routeState))
  const [bgType, setBgType] = useState(routeState.bgType || 'black')
  const [bgCustomColor, setBgCustomColor] = useState(routeState.bgColor || '#111827')
  const [blurStrength, setBlurStrength] = useState(routeState.blurOpacity !== undefined ? Math.round(routeState.blurOpacity * 100) : 42)

  const [enableCaptions, setEnableCaptions] = useState(false)
  const [captionStyle, setCaptionStyle] = useState('1_word')
  const [captionText, setCaptionText] = useState('')
  const [captionCopied, setCaptionCopied] = useState(false)

  const [customText, setCustomText] = useState(clip?.overlay_texts?.[0] || clip?.hook || '')
  const [textHidden, setTextHidden] = useState(false)
  const [textAlign, setTextAlign] = useState('center')
  const [textStyle, setTextStyle] = useState('plain')
  const [textColor, setTextColor] = useState('#ffffff')
  const [fontSize, setFontSize] = useState(42)
  const [textOffsetX, setTextOffsetX] = useState(0)
  const [textOffsetY, setTextOffsetY] = useState(0)

  const [vtx, setVtx] = useState({ ox: 0, oy: 0, scale: 1 })
  // Free-drag positions (absolute px within the stage, null = use pb defaults)
  const [videoDragPos, setVideoDragPos] = useState(null)
  const [textDragPos, setTextDragPos] = useState(null)
  // Snap guidelines: which lines to show while dragging
  const [snapLines, setSnapLines] = useState({ h: false, v: false })
  const [logo, setLogo] = useState(null)
  const [logoScale, setLogoScale] = useState(1)
  const [logoX, setLogoX] = useState(0)
  const [logoY, setLogoY] = useState(0)

  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [volume, setVolume] = useState(1)
  const [exporting, setExporting] = useState(false)
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight)

  const pb = useMemo(() => getPreviewBox(ratio), [ratio])

  const stageScale = useMemo(() => {
    const desktopSidePanel = viewportWidth >= 1024 ? 380 : 0
    const outerPadding = viewportWidth >= 1024 ? 96 : 40
    const widthFit = Math.max(0.62, Math.min(1.08, (viewportWidth - desktopSidePanel - outerPadding) / STAGE_W))
    const reservedHeight = viewportWidth >= 1024 ? 210 : 250
    const heightFit = Math.max(0.62, Math.min(1.08, (viewportHeight - reservedHeight) / STAGE_H))

    return Math.min(widthFit, heightFit)
  }, [viewportHeight, viewportWidth])

  const stageWidth = STAGE_W * stageScale
  const stageHeight = STAGE_H * stageScale
  const previewPanelWidth = stageWidth + 28

  const vw = clamp(pb.w * vtx.scale, 90, STAGE_W)
  const vh = clamp(pb.h * vtx.scale, 90, STAGE_H)

  // Resolved video position: prefer free-drag, fall back to pb + slider offsets
  const vl = videoDragPos
    ? clamp(videoDragPos.x, -vw + 30, STAGE_W - 30)
    : clamp(pb.l + vtx.ox, -vw + 30, STAGE_W - 30)
  const vt = videoDragPos
    ? clamp(videoDragPos.y, -vh + 30, STAGE_H - 30)
    : clamp(pb.t + vtx.oy, -vh + 30, STAGE_H - 30)

  const lines = useMemo(() => wrapText(customText), [customText])

  // ── Fabric-style text sizing ──────────────────────────────────────────────
  const maxLineChars = Math.max(...lines.map(l => l.length), 1)

  // ── Fabric-style positioning ──────────────────────────────────────────────
  // originX: 'center'  → left = videoCenter
  // originY: 'bottom'  → top  = videoBottom - 20px - blockHeight  (so block ends 20px from bottom)
  // When user drags, that overrides; on ratio change → reset to default
  const videoLeft = vl
  const videoTop = vt
  const videoWidth = vw
  const videoHeight = vh

  const textSideMargin = clamp(videoWidth * 0.1, 22, 44)
  const maxAllowed = Math.max(90, videoWidth - textSideMargin * 2)
  const overflowSafeSize = Math.floor(maxAllowed / (maxLineChars * 0.56))
  const renderedFontSize = clamp(Math.min(fontSize, overflowSafeSize || fontSize), 14, fontSize)
  const lineH = renderedFontSize * 1.32
  const textBlockHeight = lines.length * lineH
  const textBlockW = maxAllowed

  const defaultTextX =
    textAlign === 'left'
      ? videoLeft + textSideMargin
      : textAlign === 'right'
        ? videoLeft + videoWidth - textBlockW - textSideMargin
        : videoLeft + videoWidth / 2 - textBlockW / 2
  const defaultTextY = videoTop - TEXT_VIDEO_GAP - textBlockHeight
  const baseTextX = textDragPos ? textDragPos.x : defaultTextX
  const baseTextY = textDragPos ? textDragPos.y : defaultTextY
  const textX = clamp(baseTextX + textOffsetX, 12, STAGE_W - textBlockW - 12)
  const textY = clamp(baseTextY + textOffsetY, 12, STAGE_H - textBlockHeight - 12)
  const ttx = { x: textX, y: textY, w: textBlockW }

  const logoSize = Math.round(56 * logoScale)
  const logoLeft = clamp(logoX, 0, STAGE_W - logoSize)
  const logoTop = clamp(logoY, 0, STAGE_H - logoSize)

  const clipUrl = clip ? assetUrl(clip.clip_url) : ''
  const isWhiteCanvas = bgType === 'white'
  const shouldShadowText = bgType === 'blur' && textStyle === 'plain' && !isDarkHexColor(textColor)

  const stageBg =
    bgType === 'black'
      ? '#0f1116'
      : bgType === 'white'
        ? '#ffffff'
        : bgType === 'custom'
          ? bgCustomColor
          : '#0f1116'

  const goBack = () => {
    const projectId = localStorage.getItem('editClipProjectId')
    if (projectId) {
      navigate(`/projects/${projectId}`)
    } else {
      navigate('/projects')
    }
  }

  const openClip = target => {
    if (!target) return
    localStorage.setItem('editClip', JSON.stringify(target))
    localStorage.setItem('editClipList', JSON.stringify(clipList))
    navigate(`/editor/${getClipIdValue(target)}`)
  }

  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth)
      setViewportHeight(window.innerHeight)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const nextState = buildEditorState(clipId)
    setEditorState(nextState)
    setRatio(inferClipRatio(nextState.clip, routeState))
    setVtx({ ox: 0, oy: 0, scale: 1 })
    setTextDragPos(null)
    setVideoDragPos(null)
    setCustomText(nextState.clip?.overlay_texts?.[0] || nextState.clip?.hook || '')
    setCaptionText(nextState.clip?.clip_caption || '')
    setPlaying(false)
    setCurrentTime(0)
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0
    }
    if (bgVideoRef.current) {
      bgVideoRef.current.pause()
      bgVideoRef.current.currentTime = 0
    }
  }, [clipId, routeState])

  // When ratio changes → reset text drag so it re-anchors ABOVE the new video box automatically
  const prevPbRef = useRef(pb)
  useEffect(() => {
    // Always reset to default (above-video) position on ratio change
    // defaultTextX/Y already computes from new pb so no manual calc needed
    setTextDragPos(null)
    setVideoDragPos(null)
    prevPbRef.current = pb
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratio])

  useEffect(() => {
    if (!logo) return
    setLogoX(pb.l + pb.w - 72)
    setLogoY(pb.t + pb.h - 72)
  }, [logo, pb.h, pb.l, pb.t, pb.w])

  useEffect(() => {
    if (bgType === 'white') {
      setTextColor('#111827')
    } else if (textColor === '#111827') {
      setTextColor('#ffffff')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgType])

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = volume
    if (bgVideoRef.current) bgVideoRef.current.volume = 0
  }, [volume])

  useEffect(() => {
    const main = videoRef.current
    const bg = bgVideoRef.current
    if (!main) return

    if (playing) {
      if (bg && bgType === 'blur') {
        bg.currentTime = main.currentTime
        bg.play().catch(() => { })
      }
      main.play().catch(() => setPlaying(false))
    } else {
      main.pause()
      bg?.pause()
    }
  }, [bgType, playing])

  useEffect(() => {
    if (bgType !== 'blur') return
    const main = videoRef.current
    const bg = bgVideoRef.current
    if (!main || !bg) return

    const sync = () => {
      if (!playing) return
      if (Math.abs(bg.currentTime - main.currentTime) > 0.1) {
        bg.currentTime = main.currentTime
      }
    }

    const onSeeked = () => {
      bg.currentTime = main.currentTime
    }

    main.addEventListener('timeupdate', sync)
    main.addEventListener('seeked', onSeeked)
    return () => {
      main.removeEventListener('timeupdate', sync)
      main.removeEventListener('seeked', onSeeked)
    }
  }, [bgType, playing])

  // ── Drag helpers ──────────────────────────────────────────────────────────
  // SNAP_THRESHOLD: px distance from canvas center that triggers a snap.
  const SNAP_THRESHOLD = 8

  const startVideoDrag = useCallback((e) => {
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const initL = vl
    const initT = vt

    const onMove = (mv) => {
      const dx = (mv.clientX - startX) / stageScale
      const dy = (mv.clientY - startY) / stageScale
      let nx = initL + dx
      let ny = initT + dy

      // Check proximity to horizontal / vertical center
      const rawCx = nx + vw / 2
      const rawCy = ny + vh / 2
      const snapV = Math.abs(rawCx - STAGE_W / 2) < SNAP_THRESHOLD
      const snapH = Math.abs(rawCy - STAGE_H / 2) < SNAP_THRESHOLD

      // Snap: override position so element center lands exactly on the guideline
      if (snapV) nx = STAGE_W / 2 - vw / 2
      if (snapH) ny = STAGE_H / 2 - vh / 2

      setVideoDragPos({ x: nx, y: ny })
      setSnapLines({ v: snapV, h: snapH })
    }

    const onUp = () => {
      setSnapLines({ h: false, v: false })
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vl, vt, vw, vh, stageScale])

  const startTextDrag = useCallback((e) => {
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const initX = ttx.x
    const initY = ttx.y

    const onMove = (mv) => {
      const dx = (mv.clientX - startX) / stageScale
      const dy = (mv.clientY - startY) / stageScale
      let nx = initX + dx
      let ny = initY + dy

      // Check proximity to horizontal / vertical center
      const rawCx = nx + ttx.w / 2
      const rawCy = ny + textBlockHeight / 2
      const snapV = Math.abs(rawCx - STAGE_W / 2) < SNAP_THRESHOLD
      const snapH = Math.abs(rawCy - STAGE_H / 2) < SNAP_THRESHOLD

      // Snap: override position so text-block center lands exactly on the guideline
      if (snapV) nx = STAGE_W / 2 - ttx.w / 2
      if (snapH) ny = STAGE_H / 2 - textBlockHeight / 2

      setTextDragPos({ x: nx, y: ny })
      setSnapLines({ v: snapV, h: snapH })
    }

    const onUp = () => {
      setSnapLines({ h: false, v: false })
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ttx.x, ttx.y, ttx.w, textBlockHeight, stageScale])

  const handleSeek = event => {
    if (!duration || !videoRef.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const pct = clamp((event.clientX - rect.left) / rect.width, 0, 1)
    videoRef.current.currentTime = pct * duration
  }

  const handleExport = async () => {
    if (!clipUrl || !clip) return
    try {
      setExporting(true)
      const overlayImage = textHidden
        ? ''
        : makeOverlayImage({
          lines,
          textBox: ttx,
          fontSize: renderedFontSize,
          color: textColor,
          align: textAlign,
          style: textStyle,
          shadow: shouldShadowText,
        })
      const response = await api.post(
        '/export/preview',
        {
          clip_id: getClipIdValue(clip),
          ratio,
          bg_type: bgType,
          bg_custom_color: bgCustomColor,
          blur_strength: blurStrength,
          custom_text: customText,
          text_hidden: textHidden,
          text_align: textAlign,
          text_style: textStyle,
          text_color: textColor,
          font_size: renderedFontSize,
          video_transform: { ...vtx, x: vl, y: vt, w: vw, h: vh },
          text_transform: ttx,
          overlay_image: overlayImage,
          enable_captions: enableCaptions,
          caption_style: captionStyle,
        },
        { responseType: 'blob' },
      )

      const blobUrl = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      const clipNumber = clipIndex >= 0 ? clipIndex + 1 : 1
      const safeId = getClipIdValue(clip) || `clip${clipNumber}`
      link.href = blobUrl
      link.download = `clip${clipNumber}-${safeId}-preview.mp4`
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      setTimeout(() => {
        document.body.removeChild(link)
        URL.revokeObjectURL(blobUrl)
      }, 60000)
    } catch (error) {
      window.alert(error?.message || 'Could not export this clip.')
    } finally {
      setExporting(false)
    }
  }

  if (!clip) {
    return (
      <div className="page page-compact">
        <section className="glass-thin section-pad stack" style={{ alignItems: 'center', textAlign: 'center', padding: 32 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 42, color: 'var(--text-muted)' }}>
            movie_off
          </span>
          <h1 style={{ margin: 0, fontSize: 19 }}>No clip selected</h1>
          <p style={{ margin: 0, color: 'var(--text-soft)' }}>Open a clip from Projects or Studio first.</p>
          <button className="btn btn-solid-white" onClick={() => navigate('/projects')}>
            Go to Projects
          </button>
        </section>
      </div>
    )
  }

  return (
    <div className="editor-page">
      <header className="editor-topbar glass-thin">
        <button className="btn btn-glass btn-sm" onClick={goBack}>
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
            arrow_back
          </span>
          Back
        </button>

        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {clip.hook || 'Clip Editor'}
          </div>
          <div className="meta-line">
            Clip {clipIndex >= 0 ? clipIndex + 1 : 1}
            {clipList.length > 0 ? ` of ${clipList.length}` : ''}
          </div>
        </div>

        <div className="row-wrap">
          <button type="button" className="btn btn-glass btn-sm" disabled={!prevClip} onClick={() => openClip(prevClip)}>
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
              chevron_left
            </span>
            Prev
          </button>
          <button type="button" className="btn btn-glass btn-sm" disabled={!nextClip} onClick={() => openClip(nextClip)}>
            Next
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
              chevron_right
            </span>
          </button>
        </div>
      </header>

      <div className="editor-layout">
        <section className="editor-preview-pane">
          <div className="glass-strong editor-preview-shell" style={{ width: previewPanelWidth, maxWidth: '100%' }}>
            <div className="editor-preview-meta">
              <div className="row-wrap">
                <span className="badge badge-glass">
                  <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                    aspect_ratio
                  </span>
                  Canvas 9:16
                </span>
                <span className="badge badge-glass">
                  <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                    crop
                  </span>
                  Crop {ratio}
                </span>
                {clip.start_time != null && clip.end_time != null ? (
                  <span className="badge badge-glass">
                    <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
                      schedule
                  </span>
                  {formatTime(clip.start_time)} - {formatTime(clip.end_time)}
                </span>
              ) : null}
              </div>
              <span className="meta-line editor-preview-note">Live preview updates as you edit</span>
            </div>

            <div className="editor-stage-shell" style={{ width: stageWidth }}>
              <div className="editor-stage-wrap" style={{ width: stageWidth, height: stageHeight }}>
                <div className="editor-stage-frame" style={{ width: stageWidth, height: stageHeight }}>
                  <div
                    ref={stageRef}
                    style={{
                      position: 'relative',
                      width: STAGE_W,
                      height: STAGE_H,
                      transform: `scale(${stageScale})`,
                      transformOrigin: 'top left',
                      background: stageBg,
                      borderRadius: 24,
                      border: '1px solid rgba(255, 255, 255, 0.09)',
                      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    {/* ── Center snapping guidelines ── */}
                    {snapLines.v && (
                      <div style={{
                        position: 'absolute', left: STAGE_W / 2, top: 0, width: 1, height: '100%',
                        background: 'rgba(99,202,255,0.85)', zIndex: 100, pointerEvents: 'none',
                        borderLeft: '1.5px dashed rgba(99,202,255,0.9)',
                      }} />
                    )}
                    {snapLines.h && (
                      <div style={{
                        position: 'absolute', top: STAGE_H / 2, left: 0, height: 1, width: '100%',
                        background: 'rgba(99,202,255,0.85)', zIndex: 100, pointerEvents: 'none',
                        borderTop: '1.5px dashed rgba(99,202,255,0.9)',
                      }} />
                    )}

                    {bgType === 'blur' ? (
                      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
                        <video
                          ref={bgVideoRef}
                          src={clipUrl}
                          muted
                          playsInline
                          loop
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            transform: 'scale(1.18)',
                            filter: `blur(${Math.round((blurStrength / 100) * 26)}px) brightness(0.84)`,
                          }}
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'rgba(8, 13, 20, 0.22)' }} />
                      </div>
                    ) : null}

                    {/* ── Draggable video wrapper ── */}
                    <div
                      onMouseDown={e => startVideoDrag(e)}
                      style={{
                        position: 'absolute',
                        left: vl,
                        top: vt,
                        width: vw,
                        height: vh,
                        overflow: 'hidden',
                        borderRadius: 0,
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        background: '#05070c',
                        boxShadow: '0 20px 44px rgba(0, 0, 0, 0.34)',
                        cursor: 'grab',
                      }}
                    >
                        <video
                          ref={videoRef}
                          src={clipUrl}
                          playsInline
                          loop
                          onLoadedMetadata={event => {
                            setDuration(event.target.duration || 0)
                            setCurrentTime(0)
                          }}
                        onTimeUpdate={event => setCurrentTime(event.target.currentTime)}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          pointerEvents: 'none',
                        }}
                      />
                    </div>

                    {/* ── Draggable text overlay ── */}
                    {!textHidden ? (
                      <div
                        onMouseDown={e => startTextDrag(e)}
                        style={{
                          position: 'absolute',
                          left: ttx.x,
                          top: ttx.y,
                          width: ttx.w,
                          textAlign,
                          zIndex: 20,
                          cursor: 'grab',
                          userSelect: 'none',
                          padding: '4px 0',
                        }}
                      >
                        {lines.map((line, index) => (
                          <div
                            key={`${line}-${index}`}
                            style={{
                              width: '100%',
                              textAlign,
                              marginBottom: index < lines.length - 1 ? Math.round(renderedFontSize * 0.18) : 0,
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-block',
                                maxWidth: '100%',
                                padding: textStyle === 'box' ? '5px 10px' : 0,
                                borderRadius: textStyle === 'box' ? 6 : 0,
                                background: textStyle === 'box' ? 'rgba(10, 15, 25, 0.76)' : 'transparent',
                                color: textColor,
                                fontWeight: 800,
                                fontSize: renderedFontSize,
                                lineHeight: 1.25,
                                whiteSpace: 'normal',
                                textShadow: shouldShadowText ? '0 2px 8px rgba(0, 0, 0, 0.8)' : 'none',
                              }}
                            >
                              {line}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {logo ? (
                      <img
                        src={logo}
                        alt="Brand logo"
                        style={{
                          position: 'absolute',
                          left: logoLeft,
                          top: logoTop,
                          width: logoSize,
                          height: logoSize,
                          objectFit: 'contain',
                          filter: 'drop-shadow(0 2px 8px rgba(0, 0, 0, 0.65))',
                          zIndex: 25,
                        }}
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="glass-thin editor-playbar" style={{ width: stageWidth }}>
              <button type="button" className="btn btn-solid-white btn-sm" onClick={() => setPlaying(prev => !prev)}>
                <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>
                  {playing ? 'pause' : 'play_arrow'}
                </span>
                {playing ? 'Pause' : 'Play'}
              </button>

              <div className="editor-progress">
                <div className="editor-time-row">
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
                <div className="editor-progress-track" onClick={handleSeek}>
                  <div className="editor-progress-fill" style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }} />
                </div>
              </div>

              <div className="row" style={{ minWidth: 120 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--text-soft)' }}>
                  {volume === 0 ? 'volume_off' : volume < 0.5 ? 'volume_down' : 'volume_up'}
                </span>
                <input type="range" className="range" min="0" max="1" step="0.01" value={volume} onChange={event => setVolume(parseFloat(event.target.value))} />
              </div>
            </div>
          </div>
        </section>

        <aside className="editor-control-pane">
          <section className="editor-card">
            <div className="editor-tab-list">
              {TABS.map(item => (
                <button key={item.id} type="button" className={`editor-tab${tab === item.id ? ' active' : ''}`} onClick={() => setTab(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          <section className="editor-card">
            {tab === 'overlay' ? (
              <div className="editor-form">
                <label className="editor-field">
                  <span className="text-label">Overlay text</span>
                  <textarea className="glass-input" rows={4} value={customText} onChange={event => setCustomText(event.target.value)} />
                </label>

                {clip?.overlay_texts?.length > 0 && (
                  <div className="editor-field stack">
                    {/* First 3 are Gemini meme captions; rest are hook suggestions */}
                    {clip.overlay_texts.slice(0, 3).length > 0 && (
                      <>
                        <span className="text-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 13, color: 'var(--accent)', fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
                          Meme Captions
                        </span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {clip.overlay_texts.slice(0, 3).map((txt, i) => (
                            <button
                              key={i}
                              className="btn btn-sm"
                              style={{
                                textAlign: 'left', whiteSpace: 'normal', padding: '9px 12px',
                                background: customText === txt ? 'rgba(255,92,0,0.18)' : 'rgba(255,92,0,0.07)',
                                border: `1px solid ${customText === txt ? 'rgba(255,92,0,0.55)' : 'rgba(255,92,0,0.22)'}`,
                                borderRadius: 8, color: 'var(--text)', fontSize: 12, cursor: 'pointer',
                              }}
                              onClick={() => setCustomText(txt)}
                            >
                              {txt}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {clip.overlay_texts.slice(3).length > 0 && (
                      <>
                        <span className="text-label" style={{ marginTop: 8 }}>More Hooks</span>
                        <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5, paddingRight: 4 }}>
                          {clip.overlay_texts.slice(3).map((txt, i) => (
                            <button
                              key={i}
                              className="btn btn-glass btn-sm"
                              style={{ textAlign: 'left', whiteSpace: 'normal', padding: '7px 12px', fontSize: 12 }}
                              onClick={() => setCustomText(txt)}
                            >
                              "{txt}"
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="row-wrap" style={{ marginTop: 8 }}>
                  <label className="row" style={{ gap: 6 }}>
                    <input type="checkbox" checked={textHidden} onChange={event => setTextHidden(event.target.checked)} />
                    <span className="text-label">Hide overlay text</span>
                  </label>
                </div>

                <div className="divider" style={{ margin: '8px 0' }} />

                <h4 style={{ margin: 0, fontSize: 14 }}>Auto-Captions</h4>
                <div className="row-wrap">
                  <label className="row" style={{ gap: 6 }}>
                    <input type="checkbox" checked={enableCaptions} onChange={event => setEnableCaptions(event.target.checked)} />
                    <span className="text-label">Enable Spoken Captions</span>
                  </label>
                </div>

                {enableCaptions && (
                  <label className="editor-field">
                    <span className="text-label">Caption Style</span>
                    <select className="glass-input" value={captionStyle} onChange={event => setCaptionStyle(event.target.value)} style={{ color: 'var(--text)' }}>
                      <option style={{ color: 'black' }} value="1_word">1 Word at a time (TikTok style)</option>
                      <option style={{ color: 'black' }} value="2_words">2 Words at a time</option>
                      <option style={{ color: 'black' }} value="full_sentence">Full Sentence</option>
                    </select>
                  </label>
                )}

                <div className="divider" style={{ margin: '8px 0' }} />
                <h4 style={{ margin: 0, fontSize: 14 }}>Overlay Styling</h4>

                <div className="editor-field">
                  <span className="text-label">Alignment</span>
                  <div className="row-wrap">
                    <AlignButton active={textAlign === 'left'} icon="format_align_left" onClick={() => setTextAlign('left')} />
                    <AlignButton active={textAlign === 'center'} icon="format_align_center" onClick={() => setTextAlign('center')} />
                    <AlignButton active={textAlign === 'right'} icon="format_align_right" onClick={() => setTextAlign('right')} />
                  </div>
                </div>

                <div className="editor-inline-field">
                  <label className="editor-field">
                    <span className="text-label">Style</span>
                    <select className="glass-input" value={textStyle} onChange={event => setTextStyle(event.target.value)}>
                      <option value="plain">Plain</option>
                      <option value="box">Box</option>
                    </select>
                  </label>
                  <label className="editor-field">
                    <span className="text-label">Color</span>
                    <input type="color" className="glass-input" style={{ height: 40, padding: 2 }} value={textColor} onChange={event => setTextColor(event.target.value)} />
                  </label>
                </div>

                <label className="editor-field">
                  <span className="text-label">Size</span>
                  <input type="range" className="range" min="14" max="64" value={fontSize} onChange={event => setFontSize(parseInt(event.target.value, 10))} />
                  <span className="editor-value">{fontSize}px</span>
                </label>

                <label className="editor-field">
                  <span className="text-label">Horizontal offset</span>
                  <input type="range" className="range" min="-120" max="120" value={textOffsetX} onChange={event => setTextOffsetX(parseInt(event.target.value, 10))} />
                </label>

                <label className="editor-field">
                  <span className="text-label">Vertical offset</span>
                  <input type="range" className="range" min="-180" max="260" value={textOffsetY} onChange={event => setTextOffsetY(parseInt(event.target.value, 10))} />
                </label>
              </div>
            ) : null}

            {tab === 'canvas' ? (
              <div className="editor-form">
                <div className="editor-field">
                  <span className="text-label">Video crop ratio</span>
                  <div className="row-wrap">
                    {RATIOS.map(item => (
                      <button key={item.label} type="button" className={`btn btn-sm ${ratio === item.label ? 'btn-solid-white' : 'btn-glass'}`} onClick={() => setRatio(item.label)}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="editor-field">
                  <span className="text-label">Video scale</span>
                  <input type="range" className="range" min="0.5" max="2.6" step="0.01" value={vtx.scale} onChange={event => setVtx(prev => ({ ...prev, scale: parseFloat(event.target.value) }))} />
                  <span className="editor-value">{Math.round(vtx.scale * 100)}%</span>
                </label>

                <label className="editor-field">
                  <span className="text-label">Video horizontal offset</span>
                  <input type="range" className="range" min="-180" max="180" value={vtx.ox} onChange={event => setVtx(prev => ({ ...prev, ox: parseInt(event.target.value, 10) }))} />
                </label>

                <label className="editor-field">
                  <span className="text-label">Video vertical offset</span>
                  <input type="range" className="range" min="-220" max="220" value={vtx.oy} onChange={event => setVtx(prev => ({ ...prev, oy: parseInt(event.target.value, 10) }))} />
                </label>

                <button type="button" className="btn btn-glass btn-sm" onClick={() => setVtx({ ox: 0, oy: 0, scale: 1 })}>
                  Reset video transform
                </button>
              </div>
            ) : null}

            {tab === 'background' ? (
              <div className="editor-form">
                <div className="editor-field">
                  <span className="text-label">Background mode</span>
                  <div className="row-wrap">
                    {BG_OPTIONS.map(item => (
                      <button key={item.id} type="button" className={`btn btn-sm ${bgType === item.id ? 'btn-solid-white' : 'btn-glass'}`} onClick={() => setBgType(item.id)}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {bgType === 'custom' ? (
                  <label className="editor-field">
                    <span className="text-label">Custom color</span>
                    <input type="color" className="glass-input" value={bgCustomColor} style={{ height: 40, padding: 2 }} onChange={event => setBgCustomColor(event.target.value)} />
                  </label>
                ) : null}

                {bgType === 'blur' ? (
                  <label className="editor-field">
                    <span className="text-label">Blur strength</span>
                    <input type="range" className="range" min="0" max="100" value={blurStrength} onChange={event => setBlurStrength(parseInt(event.target.value, 10))} />
                    <span className="editor-value">{blurStrength}%</span>
                  </label>
                ) : null}
              </div>
            ) : null}

            {tab === 'logo' ? (
              <div className="editor-form">
                <button type="button" className="btn btn-glass" onClick={() => logoInputRef.current?.click()}>
                  <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
                    upload
                  </span>
                  {logo ? 'Replace logo' : 'Upload logo'}
                </button>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={event => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    const objectUrl = URL.createObjectURL(file)
                    setLogo(objectUrl)
                    setLogoScale(1)
                  }}
                />

                {logo ? (
                  <>
                    <div className="row" style={{ gap: 10 }}>
                      <img src={logo} alt="Uploaded logo" style={{ width: 56, height: 56, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 6, background: '#fff' }} />
                      <span className="subtle" style={{ fontSize: 12 }}>
                        Keep logos simple for readability in short-form feeds.
                      </span>
                    </div>

                    <label className="editor-field">
                      <span className="text-label">Logo size</span>
                      <input type="range" className="range" min="0.3" max="4" step="0.05" value={logoScale} onChange={event => setLogoScale(parseFloat(event.target.value))} />
                      <span className="editor-value">{Math.round(logoScale * 100)}%</span>
                    </label>

                    <label className="editor-field">
                      <span className="text-label">Logo horizontal position</span>
                      <input type="range" className="range" min="0" max={STAGE_W - logoSize} value={logoLeft} onChange={event => setLogoX(parseInt(event.target.value, 10))} />
                    </label>

                    <label className="editor-field">
                      <span className="text-label">Logo vertical position</span>
                      <input type="range" className="range" min="0" max={STAGE_H - logoSize} value={logoTop} onChange={event => setLogoY(parseInt(event.target.value, 10))} />
                    </label>

                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        setLogo(null)
                        setLogoScale(1)
                      }}
                    >
                      Remove logo
                    </button>
                  </>
                ) : (
                  <div className="subtle" style={{ fontSize: 12 }}>
                    No logo uploaded.
                  </div>
                )}
              </div>
            ) : null}
          </section>

          <section className="editor-card stack">
            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="editor-section-title" style={{ margin: 0 }}>Instagram Caption</h3>
              <button
                type="button"
                className="btn btn-glass btn-sm"
                style={{ gap: 4 }}
                onClick={() => {
                  if (!captionText) return
                  navigator.clipboard.writeText(captionText).then(() => {
                    setCaptionCopied(true)
                    setTimeout(() => setCaptionCopied(false), 2000)
                  })
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 15 }}>
                  {captionCopied ? 'check' : 'content_copy'}
                </span>
                {captionCopied ? 'Copied!' : 'Copy'}
              </button>
            </div>
            <textarea
              className="glass-input editor-caption"
              value={captionText || 'Caption will appear here after processing.'}
              onChange={e => setCaptionText(e.target.value)}
              rows={8}
              style={{ resize: 'vertical', minHeight: 140, lineHeight: 1.6, fontSize: 13 }}
            />
          </section>

          <button type="button" className="btn btn-solid-white btn-lg" disabled={exporting || !clipUrl} onClick={handleExport}>
            {exporting ? (
              <>
                <span className="material-symbols-outlined anim-spin" style={{ fontSize: 18 }}>
                  progress_activity
                </span>
                Exporting
              </>
            ) : (
              <>
                <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>
                  download
                </span>
                Export Clip
              </>
            )}
          </button>
        </aside>
      </div>
    </div>
  )
}
