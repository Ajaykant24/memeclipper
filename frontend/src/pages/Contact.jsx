import { useState } from 'react'

export default function ContactPage() {
  const [formData, setFormData] = useState({ name: '', email: '', message: '' })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const handleSubmit = event => {
    event.preventDefault()
    setIsSubmitting(true)
    const subject = encodeURIComponent('MemeClipper Support Request')
    const body = encodeURIComponent(
      `Name: ${formData.name}\nEmail: ${formData.email}\n\n${formData.message}`
    )
    window.open(`mailto:support@memeclipper.com?subject=${subject}&body=${body}`)
    setTimeout(() => {
      setIsSubmitting(false)
      setSubmitted(true)
    }, 600)
  }

  return (
    <div className="page contact-wrap">
      <header className="page-header">
        <div>
          <h1 className="page-title">Contact</h1>
          <p className="page-subtitle">Send support, partnership, or enterprise onboarding requests.</p>
        </div>
      </header>

      <section className="glass-strong section-pad">
        {submitted ? (
          <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 46, color: 'var(--success)', fontVariationSettings: "'FILL' 1" }}>
              check_circle
            </span>
            <h2 style={{ margin: 0, fontSize: 24 }}>Message sent</h2>
            <p style={{ margin: 0, color: 'var(--text-soft)', maxWidth: 420 }}>
              Thanks for reaching out. We usually reply within one business day.
            </p>
            <button
              type="button"
              className="btn btn-solid-white"
              onClick={() => {
                setSubmitted(false)
                setFormData({ name: '', email: '', message: '' })
              }}
            >
              Send Another
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={handleSubmit}>
            <div className="grid grid-2">
              <label className="stack" style={{ gap: 6 }}>
                <span className="text-label">Name</span>
                <input
                  className="glass-input"
                  required
                  placeholder="Your name"
                  value={formData.name}
                  onChange={event => setFormData(prev => ({ ...prev, name: event.target.value }))}
                />
              </label>

              <label className="stack" style={{ gap: 6 }}>
                <span className="text-label">Email</span>
                <input
                  type="email"
                  required
                  className="glass-input"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={event => setFormData(prev => ({ ...prev, email: event.target.value }))}
                />
              </label>
            </div>

            <label className="stack" style={{ gap: 6 }}>
              <span className="text-label">Message</span>
              <textarea
                className="glass-input"
                rows={7}
                required
                placeholder="How can we help?"
                value={formData.message}
                onChange={event => setFormData(prev => ({ ...prev, message: event.target.value }))}
                style={{ minHeight: 180, resize: 'vertical' }}
              />
            </label>

            <button type="submit" className="btn btn-solid-white" disabled={isSubmitting} style={{ width: '100%' }}>
              {isSubmitting ? (
                <>
                  <span className="material-symbols-outlined anim-spin" style={{ fontSize: 16 }}>
                    progress_activity
                  </span>
                  Sending
                </>
              ) : (
                'Send Message'
              )}
            </button>
          </form>
        )}
      </section>
    </div>
  )
}
