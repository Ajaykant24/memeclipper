import { useState } from 'react'

// Enhanced Card component with glass morphism and hover effects
export function Card({ 
  children, 
  className = '', 
  variant = 'default',
  hover = true,
  onClick,
  style = {}
}) {
  const [isHovered, setIsHovered] = useState(false)
  
  const variants = {
    default: 'glass',
    strong: 'glass-strong',
    thin: 'glass-thin',
    opaque: 'glass-opaque'
  }
  
  const baseStyles = {
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    cursor: onClick ? 'pointer' : 'default',
    ...style
  }
  
  const hoverStyles = hover ? {
    transform: isHovered ? 'translateY(-4px)' : 'translateY(0)',
    boxShadow: isHovered 
      ? '0 20px 56px rgba(0,0,0,0.25), 0 2px 4px rgba(255,255,255,0.08) inset'
      : undefined
  } : {}

  return (
    <div 
      className={`${variants[variant]} ${className}`}
      style={{ ...baseStyles, ...hoverStyles }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {children}
    </div>
  )
}

// Feature card with icon
export function FeatureCard({ icon, title, description, delay = 0 }) {
  const [isHovered, setIsHovered] = useState(false)
  
  return (
    <div 
      className={`glass anim-fade-up ${delay > 0 ? `stagger-${Math.min(delay, 6)}` : ''}`}
      style={{ 
        padding: 24, 
        borderRadius: 18,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        transform: isHovered ? 'translateY(-4px)' : 'translateY(0)',
        background: isHovered ? 'rgba(255,255,255,0.16)' : undefined
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div style={{
        width: 44,
        height: 44,
        background: isHovered 
          ? 'rgba(255,255,255,0.25)' 
          : 'rgba(255,255,255,0.18)',
        border: '1px solid rgba(255,255,255,0.40)',
        borderRadius: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
        transition: 'all 0.3s ease'
      }}>
        <span className="material-symbols-outlined"
          style={{ 
            color: '#fff', 
            fontSize: 22, 
            fontVariationSettings: "'FILL' 1",
            transform: isHovered ? 'scale(1.1)' : 'scale(1)',
            transition: 'transform 0.3s ease'
          }}
        >
          {icon}
        </span>
      </div>
      
      <div style={{ 
        fontSize: 16, 
        fontWeight: 800, 
        color: '#fff', 
        marginBottom: 6 
      }}>
        {title}
      </div>
      
      <div style={{ 
        fontSize: 13, 
        color: 'rgba(255,255,255,0.60)', 
        lineHeight: 1.6 
      }}>
        {description}
      </div>
    </div>
  )
}

// Stat card for metrics
export function StatCard({ value, label, icon, delay = 0 }) {
  return (
    <div 
      className={`glass anim-fade-up ${delay > 0 ? `stagger-${Math.min(delay, 6)}` : ''}`}
      style={{ 
        padding: '24px 28px', 
        borderRadius: 18, 
        textAlign: 'center',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        flex: '1 1 130px'
      }}
    >
      {icon && (
        <span 
          className="material-symbols-outlined" 
          style={{ 
            fontSize: 24, 
            color: 'rgba(255,255,255,0.50)',
            display: 'block',
            marginBottom: 8
          }}
        >
          {icon}
        </span>
      )}
      
      <div style={{ 
        fontSize: 40, 
        fontWeight: 900, 
        color: '#fff', 
        letterSpacing: '-0.04em', 
        lineHeight: 1,
        marginBottom: 6
      }}>
        {value}
      </div>
      
      <div style={{ 
        fontSize: 13, 
        color: 'rgba(255,255,255,0.55)', 
        fontWeight: 600 
      }}>
        {label}
      </div>
    </div>
  )
}

// Project card with hover reveal actions
export function ProjectCard({ 
  project, 
  onClick, 
  onOpen,
  clipCount,
  thumbnail,
  createdAt
}) {
  const [isHovered, setIsHovered] = useState(false)
  
  const formatDate = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <div
      className="glass"
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{ 
        borderRadius: 20, 
        overflow: 'hidden', 
        cursor: 'pointer',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        transform: isHovered ? 'translateY(-4px)' : 'translateY(0)',
        boxShadow: isHovered 
          ? '0 20px 56px rgba(0,0,0,0.25)' 
          : '0 4px 24px rgba(0,0,0,0.15)'
      }}
    >
      {/* Thumbnail */}
      <div style={{ 
        height: 140, 
        background: 'rgba(0,0,0,0.45)', 
        position: 'relative', 
        overflow: 'hidden' 
      }}>
        {thumbnail ? (
          <img 
            src={thumbnail} 
            alt={project.title}
            style={{ 
              width: '100%', 
              height: '100%', 
              objectFit: 'cover',
              filter: isHovered ? 'brightness(0.85)' : 'brightness(0.75)',
              transform: isHovered ? 'scale(1.05)' : 'scale(1)',
              transition: 'all 0.4s ease'
            }} 
          />
        ) : (
          <div style={{ 
            width: '100%', 
            height: '100%', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            gap: 10 
          }}>
            {Array.from({ length: Math.min(3, clipCount || 1) }).map((_, i) => (
              <div key={i} style={{ 
                width: 38, 
                height: 68, 
                borderRadius: 8, 
                background: `rgba(255,255,255,${0.06 + i * 0.04})`, 
                border: '1px solid rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <span className="material-symbols-outlined" style={{ 
                  fontSize: 16, 
                  color: 'rgba(255,255,255,0.25)' 
                }}>
                  movie
                </span>
              </div>
            ))}
          </div>
        )}
        
        {/* Gradient overlay */}
        <div style={{ 
          position: 'absolute', 
          inset: 0, 
          background: 'linear-gradient(to top, rgba(0,0,0,0.70) 0%, transparent 60%)',
          pointerEvents: 'none'
        }} />
        
        {/* Clip count badge */}
        <div style={{ position: 'absolute', top: 10, right: 10 }}>
          <div className="badge badge-black">
            <span className="material-symbols-outlined" style={{ 
              fontSize: 11, 
              color: 'var(--accent)', 
              fontVariationSettings: "'FILL' 1" 
            }}>
              movie
            </span>
            {clipCount} clip{clipCount !== 1 ? 's' : ''}
          </div>
        </div>
        
        {/* Hover overlay with action */}
        <div style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(0,0,0,0.40)',
          backdropFilter: isHovered ? 'blur(4px)' : 'blur(0px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: isHovered ? 1 : 0,
          transition: 'all 0.3s ease'
        }}>
          <button
            onClick={(e) => { e.stopPropagation(); onOpen?.() }}
            className="btn btn-solid-white"
            style={{
              opacity: isHovered ? 1 : 0,
              transform: isHovered ? 'translateY(0)' : 'translateY(10px)',
              transition: 'all 0.3s ease 0.1s'
            }}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
              folder_open
            </span>
            Open
          </button>
        </div>
      </div>

      {/* Info */}
      <div style={{ padding: '14px 16px' }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 8, 
          marginBottom: 4 
        }}>
          <span className="material-symbols-outlined" style={{ 
            fontSize: 16, 
            color: 'rgba(255,255,255,0.55)', 
            fontVariationSettings: "'FILL' 1" 
          }}>
            folder_open
          </span>
          
          <div style={{ 
            fontSize: 14, 
            fontWeight: 800, 
            color: '#fff', 
            whiteSpace: 'nowrap', 
            overflow: 'hidden', 
            textOverflow: 'ellipsis',
            flex: 1 
          }}>
            {project.title}
          </div>
        </div>
        
        <div style={{ 
          fontSize: 11, 
          color: 'rgba(255,255,255,0.38)', 
          fontWeight: 600,
          marginBottom: 12 
        }}>
          {formatDate(createdAt)}
        </div>
        
        <button
          className="btn btn-solid-white btn-sm"
          onClick={(e) => { e.stopPropagation(); onOpen?.() }}
          style={{ width: '100%', borderRadius: 10 }}
        >
          <span className="material-symbols-outlined" style={{ fontSize: 14, fontVariationSettings: "'FILL' 1" }}>
            folder_open
          </span>
          Open
        </button>
      </div>
    </div>
  )
}

// Empty state card
export function EmptyStateCard({ 
  icon, 
  title, 
  description, 
  actionLabel,
  onAction
}) {
  return (
    <div className="glass-strong" style={{ 
      borderRadius: 22, 
      padding: '52px 28px', 
      textAlign: 'center',
      maxWidth: 480,
      margin: '0 auto'
    }}>
      <span className="material-symbols-outlined" style={{ 
        fontSize: 56, 
        color: 'rgba(255,255,255,0.20)', 
        display: 'block', 
        marginBottom: 18 
      }}>
        {icon}
      </span>
      
      <h2 style={{ 
        fontSize: 22, 
        fontWeight: 800, 
        color: '#fff', 
        marginBottom: 10 
      }}>
        {title}
      </h2>
      
      <p style={{ 
        color: 'rgba(255,255,255,0.50)', 
        marginBottom: 28, 
        fontSize: 14,
        lineHeight: 1.6
      }}>
        {description}
      </p>
      
      {actionLabel && onAction && (
        <button 
          className="btn btn-solid-white btn-lg btn-pill"
          onClick={onAction}
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
