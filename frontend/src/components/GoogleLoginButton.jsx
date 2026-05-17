import { useCallback, useEffect, useState } from 'react'

export default function GoogleLoginButton({ onSuccess, onError, label }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!clientId || !window.google?.accounts?.id) return

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (response?.credential) {
          onSuccess?.(response.credential)
        } else if (response?.error) {
          onError?.(response.error)
        } else {
          onError?.('Google returned an empty credential.')
        }
      },
    })

    setReady(true)
  }, [clientId, onError, onSuccess])

  const handleClick = useCallback(() => {
    if (!clientId) {
      onError?.('Google client ID is not configured.')
      return
    }
    if (!window.google?.accounts?.id) {
      onError?.('Google login is not ready yet.')
      return
    }
    window.google.accounts.id.prompt()
  }, [clientId, onError])

  return (
    <button
      type="button"
      className="google-button"
      onClick={handleClick}
      disabled={!clientId || !ready}
    >
      <span className="google-button__icon" aria-hidden="true">
        G
      </span>
      <span>{label || 'Continue with Google'}</span>
    </button>
  )
}
