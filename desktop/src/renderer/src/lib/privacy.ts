import { useCallback, useState } from 'react'

const STORAGE_KEY = 'viewmri-privacy-mode'

export function maskPhi(value: string | undefined | null, privacy: boolean): string {
  const text = (value || '').trim()
  if (!privacy || !text) return text
  // Keep similar visual length without leaking character count exactly for short IDs
  const len = Math.min(Math.max(text.length, 4), 16)
  return '*'.repeat(len)
}

export function usePrivacyMode() {
  const [privacy, setPrivacy] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  const setPrivacyMode = useCallback((next: boolean) => {
    setPrivacy(next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
    } catch {
      // ignore
    }
  }, [])

  const togglePrivacy = useCallback(() => {
    setPrivacy((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  return { privacy, setPrivacyMode, togglePrivacy }
}
