import { Link } from 'react-router-dom'
import '../landing.css'

const SECTIONS = [
  {
    title: 'What Information We Collect',
    body: 'We collect: (a) account information you provide — name and email address when you sign up or log in via Google OAuth; (b) video content you upload or link URLs you provide for processing; (c) job metadata — processing status, timestamps, output clip metadata; (d) basic usage logs for debugging and service improvement.',
  },
  {
    title: 'How We Use Your Information',
    body: 'We use your information exclusively to provide the Service: to process your videos, store your generated clips, authenticate your account, and send transactional emails about your projects. We do not sell your data to third parties.',
  },
  {
    title: 'Third-Party AI Processors',
    body: 'MemeClipper uses the following third-party AI services to process your content: (1) Google Gemini — used to analyze video frames and generate clip suggestions. Audio/video data is sent to Google\'s API. Governed by the Google AI Terms of Service. (2) OpenAI Whisper — used for audio transcription to generate word-level timestamps. Audio data is processed via the Whisper model. Your content may be processed by these providers subject to their privacy policies.',
  },
  {
    title: 'Data Storage and Retention',
    body: 'Your account information is stored securely. Uploaded video files and generated clips are stored on our servers. We retain processed clips for a limited time. You can delete your projects at any time from the Projects page, which removes the associated files.',
  },
  {
    title: 'Google OAuth',
    body: 'If you sign in with Google, we receive your name, email address, and profile picture from Google. We do not receive or store your Google password. Your use of Google sign-in is subject to Google\'s Privacy Policy.',
  },
  {
    title: 'Cookies and Local Storage',
    body: 'We use browser localStorage to maintain your login session (a JWT token). We do not use third-party tracking cookies. We do not use advertising cookies.',
  },
  {
    title: 'Your Rights',
    body: 'You may request deletion of your account and all associated data at any time by contacting us. You may also delete individual projects from within the app.',
  },
  {
    title: 'Security',
    body: 'We use HTTPS for all data in transit and store passwords using bcrypt hashing. Session tokens are signed with a server-side secret key. While we take reasonable precautions, no system is completely secure.',
  },
  {
    title: 'Children\'s Privacy',
    body: 'MemeClipper is not directed to children under 13. We do not knowingly collect personal information from children.',
  },
  {
    title: 'Changes to This Policy',
    body: 'We may update this Privacy Policy from time to time. Changes will be reflected by updating the date at the top of this page.',
  },
  {
    title: 'Contact',
    body: 'Questions about this Privacy Policy? Use the Contact page within the app or email us at the address shown there.',
  },
]

export default function PrivacyPage() {
  return (
    <div className="lp-root">
      <header className="lp-nav lp-nav-scrolled">
        <div className="lp-nav-inner">
          <Link to="/" className="lp-brand">
            <div className="lp-brand-icon">
              <span className="material-symbols-outlined" style={{ fontSize: 18, fontVariationSettings: "'FILL' 1" }}>bolt</span>
            </div>
            <span className="lp-brand-name">MemeClipper</span>
          </Link>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10 }}>
            <Link to="/terms" className="lp-btn-ghost" style={{ fontSize: 13, padding: '8px 14px' }}>Terms of Service</Link>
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
            Privacy Policy
          </h1>
          <p style={{ margin: 0, color: 'rgba(255,255,255,0.35)', fontSize: 13 }}>
            Last updated: June 2025
          </p>
          <p style={{
            margin: '16px 0 0',
            padding: '12px 16px',
            borderRadius: 10,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.07)',
            color: 'rgba(255,255,255,0.5)',
            fontSize: 13,
            lineHeight: 1.6,
          }}>
            This policy explains what data MemeClipper collects, how it's used, and your rights. We process video content using Google Gemini and OpenAI Whisper — by using the Service you acknowledge this.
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
          <Link to="/terms" className="lp-btn-ghost" style={{ fontSize: 14 }}>Terms of Service</Link>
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
