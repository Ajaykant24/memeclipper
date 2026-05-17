// Skeleton loading components for improved UX

export function SkeletonText({ lines = 3, className = '' }) {
  return (
    <div className={className}>
      {Array.from({ length: lines }).map((_, i) => (
        <div 
          key={i} 
          className="skeleton skeleton-text" 
          style={{ 
            width: i === lines - 1 ? '70%' : '100%',
            opacity: 1 - (i * 0.15)
          }} 
        />
      ))}
    </div>
  )
}

export function SkeletonCard({ className = '' }) {
  return (
    <div className={`glass skeleton-card ${className}`} style={{ padding: 20 }}>
      <div className="skeleton" style={{ height: 140, borderRadius: 12, marginBottom: 16 }} />
      <SkeletonText lines={2} />
    </div>
  )
}

export function SkeletonAvatar({ size = 40, className = '' }) {
  return (
    <div 
      className={`skeleton skeleton-avatar ${className}`} 
      style={{ width: size, height: size }} 
    />
  )
}

export function SkeletonButton({ className = '' }) {
  return (
    <div 
      className={`skeleton ${className}`} 
      style={{ width: 100, height: 40, borderRadius: 12 }} 
    />
  )
}

export function SkeletonGrid({ count = 6, CardComponent = SkeletonCard }) {
  return (
    <div style={{ 
      display: 'grid', 
      gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', 
      gap: 14 
    }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`anim-fade-up stagger-${Math.min(i + 1, 6)}`}>
          <CardComponent />
        </div>
      ))}
    </div>
  )
}

export function SkeletonProjectCard() {
  return (
    <div className="glass" style={{ borderRadius: 20, overflow: 'hidden' }}>
      <div className="skeleton" style={{ height: 130 }} />
      <div style={{ padding: '14px 16px' }}>
        <div className="skeleton" style={{ height: 16, width: '80%', marginBottom: 8 }} />
        <div className="skeleton" style={{ height: 12, width: '50%', marginBottom: 12 }} />
        <div className="skeleton" style={{ height: 36, borderRadius: 10 }} />
      </div>
    </div>
  )
}

export function SkeletonClipCard() {
  return (
    <div className="glass" style={{ borderRadius: 16, overflow: 'hidden' }}>
      <div className="skeleton" style={{ aspectRatio: '9/16', background: 'rgba(0,0,0,0.40)' }} />
      <div style={{ padding: '10px 13px' }}>
        <div className="skeleton" style={{ height: 12, width: '90%' }} />
      </div>
    </div>
  )
}
