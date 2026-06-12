import { Link } from 'react-router-dom'
import '../landing.css'

const SECTIONS = [
  {
    title: '1. Acceptance of Terms',
    body: 'By accessing or using MemeClipper ("Service"), you agree to be bound by these Terms of Service and all applicable laws. If you do not agree with any of these terms, do not use the Service.',
  },
  {
    title: '2. Description of Service',
    body: 'MemeClipper provides AI-powered video clip extraction and content repurposing tools. You may upload video files or provide URLs to third-party video platforms for processing.',
  },
  {
    title: '3. User Responsibilities',
    body: 'You are solely responsible for ensuring you have the legal right to upload, process, and distribute any video content you submit to the Service. You must not upload content that infringes third-party intellectual property rights, contains illegal material, depicts minors in inappropriate contexts, or violates any applicable law.',
  },
  {
    title: '4. Third-Party AI Services',
    body: 'The Service uses Google Gemini (AI video analysis) and OpenAI Whisper (audio transcription). By using MemeClipper, you acknowledge that video and audio data may be processed by these third-party services, subject to their respective terms of service and privacy policies.',
  },
  {
    title: '5. Intellectual Property',
    body: 'You retain all ownership rights to content you upload. MemeClipper claims no ownership over your source videos or the clips generated from them. You grant MemeClipper a limited, non-exclusive license to process your content solely to provide the Service.',
  },
  {
    title: '6. Prohibited Uses',
    body: 'You may not use the Service to process or distribute content that is defamatory, obscene, or harassing; to scrape or systematically access the platform; to circumvent technical limitations; or for any unlawful purpose.',
  },
  {
    title: '7. Limitation of Liability',
    body: 'The Service is provided "as is" without warranties of any kind. MemeClipper is not liable for any indirect, incidental, special, or consequential damages arising from your use of the Service, including but not limited to loss of data or content.',
  },
  {
    title: '8. Account Termination',
    body: 'We reserve the right to suspend or terminate accounts that violate these Terms, at our sole discretion and without prior notice. Upon termination, your right to use the Service ceases immediately.',
  },
  {
    title: '9. Changes to Terms',
    body: 'We may update these Terms at any time. We will notify users of significant changes by updating the date at the top of this page. Continued use of the Service after changes constitutes acceptance of the updated Terms.',
  },
  {
    title: '10. Governing Law',
    body: 'These Terms are governed by applicable law. Any disputes shall be resolved through binding arbitration or in the courts of the applicable jurisdiction.',
  },
]

export default function TermsPage() {
  return (
    <div className="lp-root">
      {/* TEMPLATE — have reviewed by a lawyer before charging money */}

      <header className="lp-nav lp-nav-scrolled">
        <div className="lp-nav-inner">
          <Link to="/" className="lp-brand">
            <div className="lp-brand-icon">
              <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>bolt</span>
            </div>
            <span className="lp-brand-name">MemeClipper</span>
          </Link>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
            <Link to="/privacy" className="lp-btn-ghost" style={{ fontSize: 13, padding: '8px 14px' }}>Privacy Policy</Link>
            <Link to="/" className="lp-btn-ghost" style={{ fontSize: 13, padding: '8px 14px' }}>← Back to Home</Link>
          </div>
        </div>
      </header>

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '120px 24px 80px' }}>
        <div style={{ marginBottom: 48 }}>
          <h1 style={{
            margin: '0 0 10px',
            fontFamily: "'Space Grotesk', 'Inter', sans-serif",
            fontSize: 'clamp(28px, 4vw, 42px)',
            fontWeight: 900,
            letterSpacing: '-0.03em',
            color: '#fff',
          }}>
            Terms of Service
          </h1>
          <p style={{ margin: 0, color: 'rgba(255,255,255,0.35)', fontSize: 13 }}>
            Last updated: June 2025
          </p>
          <p style={{
            margin: '16px 0 0',
            padding: '12px 16px',
            borderRadius: 10,
            background: 'rgba(255, 92, 0, 0.10)',
            border: '1px solid rgba(255, 92, 0, 0.25)',
            color: 'rgba(255, 180, 100, 0.9)',
            fontSize: 13,
            lineHeight: 1.6,
          }}>
            This is a template. Have it reviewed by a qualified lawyer before accepting payment from users.
          </p>
        </div>

        {SECTIONS.map(section => (
          <section key={section.title} style={{ marginBottom: 36, paddingBottom: 36, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 700, color: '#fff', fontFamily: "'Space Grotesk', sans-serif" }}>
              {section.title}
            </h2>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.8, color: 'rgba(255,255,255,0.55)' }}>
              {section.body}
            </p>
          </section>
        ))}

        <div style={{ marginTop: 16, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/privacy" className="lp-btn-ghost" style={{ fontSize: 14 }}>Privacy Policy</Link>
          <Link to="/" className="lp-btn-ghost" style={{ fontSize: 14 }}>← Back to Home</Link>
        </div>
      </div>

      <footer style={{
        padding: '28px 24px',
        borderTop: '1px solid rgba(255,255,255,0.06)',
        textAlign: 'center',
        color: 'rgba(255,255,255,0.25)',
        fontSize: 13,
      }}>
        © 2025 MemeClipper. All rights reserved.
      </footer>
    </div>
  )
}
