import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#0A0A0F',
      color: '#F0F0F4',
      textAlign: 'center',
      padding: '24px',
      gap: '16px',
    }}>
      <div style={{
        fontSize: 'clamp(72px, 15vw, 112px)',
        fontWeight: 900,
        color: '#FF5C00',
        lineHeight: 1,
        fontFamily: "'Space Grotesk', 'Inter', sans-serif",
        letterSpacing: '-0.04em',
      }}>
        404
      </div>
      <h1 style={{
        margin: 0,
        fontSize: 'clamp(20px, 3vw, 26px)',
        fontWeight: 700,
        fontFamily: "'Space Grotesk', 'Inter', sans-serif",
      }}>
        Page Not Found
      </h1>
      <p style={{
        margin: 0,
        fontSize: 15,
        color: 'rgba(240,240,244,0.45)',
        maxWidth: 380,
        lineHeight: 1.65,
      }}>
        The page you're looking for doesn't exist or may have been moved.
      </p>
      <Link
        to="/"
        style={{
          marginTop: 8,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 28px',
          borderRadius: 14,
          background: 'linear-gradient(135deg, #FF5C00, #E04E00)',
          color: '#fff',
          fontWeight: 700,
          fontSize: 15,
          textDecoration: 'none',
          boxShadow: '0 8px 28px rgba(255, 92, 0, 0.35)',
        }}
      >
        Go Home
      </Link>
    </div>
  )
}
