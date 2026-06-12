import { useRef, useState, useEffect, useCallback } from 'react'
import '../landing.css'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { API_BASE } from '../api/client'

/* ─── Data ─────────────────────────────────────────────────── */
const NAV_LINKS = [
  { label: 'Home', href: '#' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'Blog', href: '#blog' },
]

const CLIP_CARDS = [
  { id: 1, emoji: '🔥', label: 'Viral Hook', duration: '0:15', views: '2.4M', gradient: 'linear-gradient(145deg,#FF5C00,#3d1a00)', category: 'TRENDING' },
  { id: 2, emoji: '😂', label: 'Relatable Moment', duration: '0:22', views: '1.8M', gradient: 'linear-gradient(145deg,#FF8C00,#2a1500)', category: 'FUNNY' },
  { id: 3, emoji: '💡', label: 'Mind-Blowing Fact', duration: '0:18', views: '3.1M', gradient: 'linear-gradient(145deg,#FF5C00,#1a1a2e)', category: 'EDUCATIONAL' },
  { id: 4, emoji: '😱', label: 'Plot Twist', duration: '0:30', views: '5.6M', gradient: 'linear-gradient(145deg,#E04E00,#0d0d1a)', category: 'VIRAL' },
  { id: 5, emoji: '🚀', label: 'Motivation Bomb', duration: '0:20', views: '1.2M', gradient: 'linear-gradient(145deg,#FF5C00,#141414)', category: 'INSPIRE' },
  { id: 6, emoji: '🎭', label: 'Funny Reaction', duration: '0:25', views: '4.0M', gradient: 'linear-gradient(145deg,#FF7030,#1e1e1e)', category: 'MEME' },
  { id: 7, emoji: '🍿', label: 'Story Time', duration: '0:17', views: '900K', gradient: 'linear-gradient(145deg,#FF5C00,#2a1500)', category: 'STORY' },
  { id: 8, emoji: '🎯', label: 'Hot Take', duration: '0:19', views: '2.7M', gradient: 'linear-gradient(145deg,#FF8C00,#141414)', category: 'OPINION' },
  { id: 9, emoji: '💬', label: 'Quote Drop', duration: '0:12', views: '1.5M', gradient: 'linear-gradient(145deg,#FF5C00,#1a1a1a)', category: 'QUOTE' },
  { id: 10, emoji: '🤯', label: 'Did You Know?', duration: '0:28', views: '3.8M', gradient: 'linear-gradient(145deg,#E04E00,#2a1500)', category: 'FACTS' },
]

const FEATURES_MAIN = [
  {
    icon: 'auto_awesome',
    title: 'Long to Short Viral Clips',
    desc: 'Upload or paste any YouTube link. Our AI scans every frame, finds the most engaging emotional moments — laughs, hooks, surprises — and cuts them into 9:16 vertical clips with auto-captions and hooks. Turn 2 hours into 10 viral shorts in minutes.',
    tag: 'Tool 1',
    color: '#FF5C00',
  },
  {
    icon: 'style',
    title: 'Content Repurpose to Meme Clips',
    desc: 'Upload any video and let AI transform it into fresh, meme-style short clips. Fully reimagined output means zero copyright issues. Perfect for meme pages, brands, and social media managers who want viral content without the legal risk.',
    tag: 'Tool 2',
    color: '#FF5C00',
  },
]

const FEATURE_HIGHLIGHTS = [
  { icon: 'closed_caption', label: 'Auto Captions', desc: 'Word-level captions synced to every syllable.' },
  { icon: 'psychology', label: 'AI Scene Detection', desc: 'Gemini Vision finds peak-engagement moments.' },
  { icon: 'verified_user', label: 'Copyright-Safe', desc: 'Repurposed clips are fully transformed originals.' },
  { icon: 'download', label: 'One-Click Export', desc: '9:16 ready to post on TikTok, Reels & Shorts.' },
]

const STEPS = [
  {
    num: '01',
    icon: 'link',
    title: 'Upload or Paste a Link',
    desc: 'Drop any video file or paste a YouTube, podcast, or interview link. We support files up to 4GB.',
  },
  {
    num: '02',
    icon: 'psychology',
    title: 'AI Does the Work',
    desc: 'Our AI analyzes the full video, transcribes audio, detects key moments, and edits the best clips.',
  },
  {
    num: '03',
    icon: 'download',
    title: 'Download & Post',
    desc: 'Get scroll-stopping 9:16 clips with captions and hooks — ready to post in minutes, not hours.',
  },
]

const PRICING = [
  {
    name: 'Free',
    price: '$0',
    period: '/month',
    desc: 'Perfect for trying out the magic.',
    popular: false,
    cta: 'Get Started Free',
    features: [
      '3 clips per month',
      '720p export quality',
      'Auto-captions',
      'Basic clip editor',
      '500MB file limit',
    ],
  },
  {
    name: 'Pro',
    price: '$19',
    period: '/month',
    desc: 'For creators who publish daily.',
    popular: true,
    cta: 'Start Pro — $19/mo',
    features: [
      'Unlimited clips',
      '1080p export quality',
      'Auto-captions + style editor',
      'Repurpose to meme clips',
      '4GB file limit',
      'Priority AI processing',
      'Download all formats',
    ],
  },
  {
    name: 'Business',
    price: '$49',
    period: '/month',
    desc: 'For teams, agencies & power users.',
    popular: false,
    cta: 'Start Business',
    features: [
      'Everything in Pro',
      '5 team seats',
      '4K export quality',
      'Bulk video processing',
      'API access',
      'White-label exports',
      'Dedicated support',
    ],
  },
]

const FOOTER_LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Service', href: '/terms' },
]

/* ─── Sub-components ────────────────────────────────────────── */

// ── Static ClipCard (used when no real clips yet) ─────────────────────────
function ClipCard({ clip }) {
  const [playing, setPlaying] = useState(false)

  return (
    <div
      className={`lp-clip-card${playing ? ' lp-clip-playing' : ''}`}
      onMouseEnter={() => setPlaying(true)}
      onMouseLeave={() => setPlaying(false)}
    >
      <div className="lp-clip-inner" style={{ background: clip.gradient }}>
        {playing && <div className="lp-clip-scanline" />}
        {playing && <div className="lp-clip-progress"><div className="lp-clip-progress-fill" /></div>}

        <div className="lp-clip-top-row">
          <span className="lp-clip-category">{clip.category}</span>
          {playing
            ? <span className="lp-clip-live-dot">● PLAYING</span>
            : <span className="lp-clip-play-hint">▶</span>
          }
        </div>

        <div className="lp-clip-center">
          <div className="lp-clip-emoji">{clip.emoji}</div>
          {playing && (
            <div className="lp-clip-captions">
              <span>{clip.label}</span>
            </div>
          )}
        </div>

        <div className="lp-clip-bottom">
          <span className="lp-clip-label">{clip.label}</span>
          <div className="lp-clip-meta">
            <span className="lp-clip-views">👁 {clip.views}</span>
            <span className="lp-clip-duration">{clip.duration}</span>
          </div>
        </div>

        <div className="lp-clip-actions">
          <div className="lp-clip-action">❤️<span>Like</span></div>
          <div className="lp-clip-action">💬<span>Comment</span></div>
          <div className="lp-clip-action">↗️<span>Share</span></div>
        </div>
      </div>
    </div>
  )
}

// ── Real LiveClipCard — plays actual project clip on hover ────────────────
function LiveClipCard({ clip }) {
  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [errored, setErrored] = useState(false)

  const thumbUrl = clip.thumb_url ? `${API_BASE}${clip.thumb_url}` : null
  const videoUrl = clip.clip_url  ? `${API_BASE}${clip.clip_url}`  : null

  const fmtDuration = (secs) => {
    if (!secs) return ''
    const s = Math.floor(secs)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }

  const handleEnter = useCallback(() => {
    setPlaying(true)
    if (videoRef.current) {
      videoRef.current.currentTime = 0
      videoRef.current.play().catch(() => {})
    }
  }, [])

  const handleLeave = useCallback(() => {
    setPlaying(false)
    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.currentTime = 0
    }
  }, [])

  return (
    <div
      className={`lp-clip-card${playing ? ' lp-clip-playing' : ''}`}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      style={{ cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
    >
      <div
        className="lp-clip-inner"
        style={{
          background: 'linear-gradient(145deg,#1a1a2e,#16213e)',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Thumbnail */}
        {thumbUrl && !playing && !errored && (
          <img
            src={thumbUrl}
            alt="clip thumbnail"
            onError={() => setErrored(true)}
            style={{
              position: 'absolute', inset: 0,
              width: '100%', height: '100%',
              objectFit: 'cover',
              opacity: 0.85,
            }}
          />
        )}

        {/* Actual video on hover */}
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            loop
            playsInline
            preload="none"
            style={{
              position: 'absolute', inset: 0,
              width: '100%', height: '100%',
              objectFit: 'cover',
              opacity: playing ? 1 : 0,
              transition: 'opacity 0.3s ease',
            }}
          />
        )}

        {/* Dark gradient overlay */}
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.1) 55%, transparent 100%)',
          pointerEvents: 'none',
        }} />

        {playing && <div className="lp-clip-scanline" />}
        {playing && <div className="lp-clip-progress"><div className="lp-clip-progress-fill" /></div>}

        <div className="lp-clip-top-row" style={{ position: 'relative', zIndex: 2 }}>
          <span className="lp-clip-category" style={{ background: 'rgba(255, 92, 0, 0.88)', color: '#fff' }}>REAL CLIP</span>
          {playing
            ? <span className="lp-clip-live-dot">● LIVE</span>
            : <span className="lp-clip-play-hint">▶</span>
          }
        </div>

        <div className="lp-clip-center" style={{ position: 'relative', zIndex: 2 }}>
          {!playing && !thumbUrl && <div className="lp-clip-emoji">🎬</div>}
          {playing && clip.hook && (
            <div className="lp-clip-captions">
              <span>{clip.hook}</span>
            </div>
          )}
        </div>

        <div className="lp-clip-bottom" style={{ position: 'relative', zIndex: 2 }}>
          <span className="lp-clip-label" style={{
            fontSize: 11,
            maxWidth: '90%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {clip.hook || clip.project_title}
          </span>
          <div className="lp-clip-meta">
            {clip.virality_score > 0 && (
              <span className="lp-clip-views">⚡ {clip.virality_score.toFixed(1)}</span>
            )}
            {clip.duration > 0 && (
              <span className="lp-clip-duration">{fmtDuration(clip.duration)}</span>
            )}
          </div>
        </div>

        <div className="lp-clip-actions" style={{ position: 'relative', zIndex: 2 }}>
          <div className="lp-clip-action">❤️<span>Like</span></div>
          <div className="lp-clip-action">💬<span>Comment</span></div>
          <div className="lp-clip-action">↗️<span>Share</span></div>
        </div>
      </div>
    </div>
  )
}

function PricingCard({ tier, onCta }) {
  return (
    <div className={`lp-pricing-card${tier.popular ? ' lp-pricing-popular' : ''}`}>
      {tier.popular && <div className="lp-pricing-badge">⚡ Most Popular</div>}
      <div className="lp-pricing-header">
        <h3 className="lp-pricing-name">{tier.name}</h3>
        <div className="lp-pricing-price">
          <span className="lp-pricing-amount">{tier.price}</span>
          <span className="lp-pricing-period">{tier.period}</span>
        </div>
        <p className="lp-pricing-desc">{tier.desc}</p>
      </div>
      <ul className="lp-pricing-features">
        {tier.features.map(f => (
          <li key={f} className="lp-pricing-feature">
            <span className="lp-pricing-check">✓</span>
            {f}
          </li>
        ))}
      </ul>
      <button
        className={`lp-pricing-cta${tier.popular ? ' lp-pricing-cta-popular' : ''}`}
        onClick={onCta}
      >
        {tier.cta}
      </button>
    </div>
  )
}

/* ─── Main Component ─────────────────────────────────────────── */
export default function HomePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [scrolled, setScrolled] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const fileRef = useRef(null)
  const [url, setUrl] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [realClips, setRealClips] = useState([])   // real clips from backend

  // Fetch real clips on mount — no auth needed
  useEffect(() => {
    fetch(`${API_BASE}/clips/recent?limit=20`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.clips?.length) setRealClips(data.clips)
      })
      .catch(() => {}) // silent — fallback to static cards
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const goToStudio = (file, videoUrl) => {
    navigate(user ? '/studio' : '/signin', {
      state: { file, url: videoUrl, from: { pathname: '/studio' } },
    })
  }

  const handleUrlSubmit = (e) => {
    e.preventDefault()
    if (url.trim()) goToStudio(null, url.trim())
  }

  const handleFileSelect = (file) => {
    if (file && file.type.startsWith('video/')) goToStudio(file, null)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('video/')) goToStudio(file, null)
  }

  const allClips = [...CLIP_CARDS, ...CLIP_CARDS]

  return (
    <div className="lp-root">

      {/* ══ NAVBAR ══════════════════════════════════════════════ */}
      <header className={`lp-nav${scrolled ? ' lp-nav-scrolled' : ''}`}>
        <div className="lp-nav-inner">
          <Link to="/" className="lp-brand">
            <div className="lp-brand-icon">
              <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>bolt</span>
            </div>
            <span className="lp-brand-name">MemeClipper</span>
          </Link>

          <nav className="lp-nav-links">
            {NAV_LINKS.map(l => (
              <a key={l.label} href={l.href} className="lp-nav-link">{l.label}</a>
            ))}
          </nav>

          <div className="lp-nav-actions">
            {user ? (
              <button className="lp-btn-primary" onClick={() => navigate('/studio')}>
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>auto_awesome</span>
                Open Studio
              </button>
            ) : (
              <>
                <Link to="/signin" className="lp-btn-ghost">Sign In</Link>
                <Link to="/signup" className="lp-btn-primary">Get Started →</Link>
              </>
            )}
          </div>

          <button
            className="lp-hamburger"
            onClick={() => setMobileMenuOpen(o => !o)}
            aria-label="Toggle menu"
          >
            <span className="material-symbols-outlined">{mobileMenuOpen ? 'close' : 'menu'}</span>
          </button>
        </div>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="lp-mobile-menu">
            {NAV_LINKS.map(l => (
              <a key={l.label} href={l.href} className="lp-mobile-link" onClick={() => setMobileMenuOpen(false)}>{l.label}</a>
            ))}
            <div className="lp-mobile-actions">
              <Link to="/signin" className="lp-btn-ghost" onClick={() => setMobileMenuOpen(false)}>Sign In</Link>
              <Link to="/signup" className="lp-btn-primary" onClick={() => setMobileMenuOpen(false)}>Get Started →</Link>
            </div>
          </div>
        )}
      </header>

      {/* ══ HERO ════════════════════════════════════════════════ */}
      <section className="lp-hero">
        {/* Glowing orbs */}
        <div className="lp-hero-orb lp-orb-1" />
        <div className="lp-hero-orb lp-orb-2" />
        <div className="lp-hero-orb lp-orb-3" />

        <div className="lp-hero-inner">
          {/* Left column */}
          <div className="lp-hero-copy">
            <div className="lp-badge">
              <span className="material-symbols-outlined" style={{ fontSize: 13, fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
              Powered by Gemini 2.5 Pro Vision
            </div>

            <h1 className="lp-hero-h1">
              Turn Any Video Into<br />
              <span className="lp-gradient-text">Viral Clips</span> — In Minutes.
            </h1>

            <p className="lp-hero-sub">
              MemeClipper uses AI to extract the most engaging moments from any long video <em>and</em> repurpose your existing content into copyright-safe meme clips. Zero editing. Just results.
            </p>

            <div className="lp-hero-tags">
              {['🎯 Finds viral moments', '📱 9:16 vertical format', '🤖 Auto-captions', '✅ Copyright-safe'].map(t => (
                <span key={t} className="lp-tag">{t}</span>
              ))}
            </div>

            <form className="lp-hero-form" onSubmit={handleUrlSubmit}>
              <div className="lp-input-wrap">
                <span className="material-symbols-outlined lp-input-icon">link</span>
                <input
                  type="url"
                  className="lp-hero-input"
                  placeholder="Paste a YouTube link..."
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                />
              </div>
              <button type="submit" className="lp-btn-primary lp-btn-lg">
                <span className="material-symbols-outlined" style={{ fontSize: 17 }}>bolt</span>
                Generate Clips
              </button>
            </form>

            <div className="lp-hero-or">
              <span>or drop a video file</span>
            </div>

            <div
              className={`lp-dropzone${dragOver ? ' lp-dropzone-active' : ''}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              <input ref={fileRef} type="file" accept="video/*" style={{ display: 'none' }} onChange={e => handleFileSelect(e.target.files?.[0])} />
              <span className="material-symbols-outlined" style={{ fontSize: 28, color: 'rgba(255,255,255,0.3)' }}>upload_file</span>
              <span className="lp-dropzone-text"><strong>Click to browse</strong> or drag & drop</span>
              <span className="lp-dropzone-hint">MP4, MOV, AVI — up to 4GB</span>
            </div>

            <div className="lp-hero-stats">
              {[['14K+', 'Clips Made'], ['98%', 'AI Accuracy'], ['< 60s', 'Avg. Time']].map(([v, l]) => (
                <div key={l} className="lp-hero-stat">
                  <span className="lp-hero-stat-val">{v}</span>
                  <span className="lp-hero-stat-lbl">{l}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right column — stacked phone mockups */}
          <div className="lp-hero-visual">
            <div className="lp-phones">
              {/* Background phone */}
              <div className="lp-phone lp-phone-back">
                <div className="lp-phone-screen" style={{ background: CLIP_CARDS[1].gradient }}>
                  <div className="lp-phone-content">
                    <div className="lp-phone-cat">{CLIP_CARDS[1].category}</div>
                    <div className="lp-phone-emoji">{CLIP_CARDS[1].emoji}</div>
                    <div className="lp-phone-lbl">{CLIP_CARDS[1].label}</div>
                  </div>
                </div>
              </div>
              {/* Front phone */}
              <div className="lp-phone lp-phone-front">
                <div className="lp-phone-notch" />
                <div className="lp-phone-screen" style={{ background: CLIP_CARDS[0].gradient }}>
                  <div className="lp-phone-content">
                    <div className="lp-phone-cat">{CLIP_CARDS[0].category}</div>
                    <div className="lp-phone-emoji">{CLIP_CARDS[0].emoji}</div>
                    <div className="lp-phone-lbl">{CLIP_CARDS[0].label}</div>
                    <div className="lp-phone-views">👁 {CLIP_CARDS[0].views} views</div>
                  </div>
                  {/* AI overlay chip */}
                  <div className="lp-phone-ai-chip">
                    <span className="material-symbols-outlined" style={{ fontSize: 12, fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
                    AI Selected
                  </div>
                  {/* TikTok-style sidebar */}
                  <div className="lp-phone-sidebar">
                    <div className="lp-phone-sb-item">❤️<span>24K</span></div>
                    <div className="lp-phone-sb-item">💬<span>1.2K</span></div>
                    <div className="lp-phone-sb-item">↗️<span>Share</span></div>
                  </div>
                </div>
                <div className="lp-phone-bar" />
              </div>
            </div>
            {/* Floating badge */}
            <div className="lp-float-badge lp-float-badge-1">
              <span>✂️</span>
              <div>
                <div className="lp-float-title">Clip Generated!</div>
                <div className="lp-float-sub">9:16 · With Captions</div>
              </div>
            </div>
            <div className="lp-float-badge lp-float-badge-2">
              <span>🔥</span>
              <div>
                <div className="lp-float-title">2.4M Views</div>
                <div className="lp-float-sub">in 48 hours</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ══ MARQUEE ══════════════════════════════════════════════ */}
      <section className="lp-marquee-section">
        <div className="lp-marquee-label">
          <span className="material-symbols-outlined" style={{ fontSize: 15, fontVariationSettings: "'FILL' 1" }}>auto_awesome</span>
          {realClips.length > 0 ? 'Live Clips From Your Projects' : 'Clips Generated by MemeClipper'}
        </div>
        <div className="lp-marquee-track-wrap">
          <div className="lp-marquee-fade lp-marquee-fade-l" />
          <div className="lp-marquee-strip">
            {realClips.length > 0 ? (
              /* Real clips — doubled for seamless loop */
              <>
                {realClips.map((clip, i) => <LiveClipCard key={`ra-${i}`} clip={clip} />)}
                {realClips.map((clip, i) => <LiveClipCard key={`rb-${i}`} clip={clip} />)}
              </>
            ) : (
              /* Fallback static cards */
              <>
                {CLIP_CARDS.map((clip, i) => <ClipCard key={`a-${i}`} clip={clip} />)}
                {CLIP_CARDS.map((clip, i) => <ClipCard key={`b-${i}`} clip={clip} />)}
              </>
            )}
          </div>
          <div className="lp-marquee-fade lp-marquee-fade-r" />
        </div>
      </section>

      {/* ══ FEATURES ═════════════════════════════════════════════ */}
      <section className="lp-section" id="features">
        <div className="lp-section-header">
          <span className="lp-kicker">What We Do</span>
          <h2 className="lp-section-title">Two Powerful Tools.<br />One Viral Strategy.</h2>
          <p className="lp-section-sub">Whether you want to chop long videos or transform existing content into meme-worthy clips, MemeClipper has you covered.</p>
        </div>

        {/* Main 2-up feature cards */}
        <div className="lp-features-main">
          {FEATURES_MAIN.map(f => (
            <div key={f.title} className="lp-feature-main-card" style={{ '--accent': f.color }}>
              <div className="lp-feature-main-icon" style={{ background: `${f.color}22`, borderColor: `${f.color}44` }}>
                <span className="material-symbols-outlined" style={{ fontSize: 26, color: f.color, fontVariationSettings: "'FILL' 1" }}>{f.icon}</span>
              </div>
              <div className="lp-feature-main-tag" style={{ color: f.color, background: `${f.color}18`, borderColor: `${f.color}33` }}>{f.tag}</div>
              <h3 className="lp-feature-main-title">{f.title}</h3>
              <p className="lp-feature-main-desc">{f.desc}</p>
              <button 
                className="lp-feature-main-cta" 
                style={{ color: f.color, borderColor: `${f.color}44` }}
                onClick={() => navigate(f.tag === 'Tool 1' ? '/studio' : '/repurpose')}
              >
                Try it free →
              </button>
            </div>
          ))}
        </div>

        {/* 4 highlight cards */}
        <div className="lp-feature-highlights">
          {FEATURE_HIGHLIGHTS.map(h => (
            <div key={h.label} className="lp-highlight-card">
              <div className="lp-highlight-icon">
                <span className="material-symbols-outlined" style={{ fontSize: 20, fontVariationSettings: "'FILL' 1" }}>{h.icon}</span>
              </div>
              <h4 className="lp-highlight-title">{h.label}</h4>
              <p className="lp-highlight-desc">{h.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ══ HOW IT WORKS ══════════════════════════════════════════ */}
      <section className="lp-section" id="how-it-works">
        <div className="lp-section-header">
          <span className="lp-kicker">How It Works</span>
          <h2 className="lp-section-title">From Upload to Viral<br />in 3 Simple Steps.</h2>
          <p className="lp-section-sub">No editing skills needed. No timeline. No stress. Just paste and go.</p>
        </div>

        <div className="lp-steps">
          {STEPS.map((step, idx) => (
            <div key={step.num} className="lp-step">
              <div className="lp-step-num">{step.num}</div>
              <div className="lp-step-icon">
                <span className="material-symbols-outlined" style={{ fontSize: 22, fontVariationSettings: "'FILL' 1" }}>{step.icon}</span>
              </div>
              <h3 className="lp-step-title">{step.title}</h3>
              <p className="lp-step-desc">{step.desc}</p>
              {idx < STEPS.length - 1 && <div className="lp-step-arrow">→</div>}
            </div>
          ))}
        </div>

        <div className="lp-steps-cta">
          <Link to={user ? '/studio' : '/signup'} className="lp-btn-primary lp-btn-lg">
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>rocket_launch</span>
            Start For Free
          </Link>
          <p className="lp-steps-cta-hint">No credit card required · Cancel anytime</p>
        </div>
      </section>

      {/* ══ PRICING ═══════════════════════════════════════════════ */}
      <section className="lp-section" id="pricing">
        <div className="lp-section-header">
          <span className="lp-kicker">Pricing</span>
          <h2 className="lp-section-title">Simple, Transparent Pricing.</h2>
          <p className="lp-section-sub">Start free. Scale when you're ready. No hidden fees.</p>
        </div>

        <div className="lp-pricing-grid">
          {PRICING.map(tier => (
            <PricingCard
              key={tier.name}
              tier={tier}
              onCta={() => navigate(user ? '/studio' : '/signup')}
            />
          ))}
        </div>
      </section>

      {/* ══ CTA BANNER ════════════════════════════════════════════ */}
      <section className="lp-cta-banner">
        <div className="lp-cta-orb lp-cta-orb-1" />
        <div className="lp-cta-orb lp-cta-orb-2" />
        <div className="lp-cta-inner">
          <h2 className="lp-cta-title">Ready to Go Viral?</h2>
          <p className="lp-cta-sub">Join thousands of creators turning long videos into scroll-stopping clips every day.</p>
          <div className="lp-cta-btns">
            <Link to={user ? '/studio' : '/signup'} className="lp-btn-primary lp-btn-xl">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>bolt</span>
              Get Started Free
            </Link>
            <a href="#features" className="lp-btn-ghost lp-btn-xl">See How It Works</a>
          </div>
          <p className="lp-cta-note">Free plan · No credit card · Cancel anytime</p>
        </div>
      </section>

      {/* ══ FOOTER ════════════════════════════════════════════════ */}
      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-brand">
            <div className="lp-brand-icon">
              <span className="material-symbols-outlined" style={{ fontSize: 16, fontVariationSettings: "'FILL' 1" }}>bolt</span>
            </div>
            <span className="lp-brand-name">MemeClipper</span>
            <p className="lp-footer-tagline">Turn any video into viral clips — in minutes.</p>
          </div>

          <div className="lp-footer-links">
            {FOOTER_LINKS.map(l => (
              l.href.startsWith('#')
                ? <a key={l.label} href={l.href} className="lp-footer-link">{l.label}</a>
                : <Link key={l.label} to={l.href} className="lp-footer-link">{l.label}</Link>
            ))}
          </div>

          <div className="lp-footer-socials">
            {[
              { icon: '𝕏', label: 'Twitter' },
              { icon: '▶', label: 'YouTube' },
              { icon: '📸', label: 'Instagram' },
              { icon: '🎵', label: 'TikTok' },
            ].map(s => (
              <a key={s.label} href="#" className="lp-social-icon" aria-label={s.label}>{s.icon}</a>
            ))}
          </div>
        </div>

        <div className="lp-footer-bottom">
          <span>© 2025 MemeClipper. All rights reserved.</span>
          <div className="lp-footer-bottom-links">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}