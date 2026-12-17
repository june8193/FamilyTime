import { useCallback, useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'
export type OsScheme = 'light' | 'dark'

export const COLOR_SCHEME_STORAGE_KEY = 'familytime:color-scheme'
const THEME_COLOR_LIGHT = '#f8fafc'
const THEME_COLOR_DARK = '#0f172a'

function readStoredTheme(): ThemePreference {
  try {
    const raw = localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark') {
      return raw
    }
  } catch {
    // ignore storage errors
  }
  return 'system'
}

function readOsScheme(): OsScheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light'
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyThemeMeta(preference: ThemePreference, osScheme: OsScheme): void {
  if (typeof document === 'undefined') return

  const colorMeta = document.querySelector('meta[name="color-scheme"]')
  if (colorMeta) {
    colorMeta.setAttribute('content', preference === 'system' ? 'light dark' : preference)
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]')
  if (themeMeta) {
    const resolvedDark = preference === 'dark' || (preference === 'system' && osScheme === 'dark')
    themeMeta.setAttribute('content', resolvedDark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT)
  }
}

/**
 * Manages the 3-state color-scheme preference (`system` | `light` | `dark`),
 * keeping `<meta name="color-scheme">`, `<meta name="theme-color">`,
 * `localStorage`, OS `prefers-color-scheme`, and cross-tab `storage` events in sync.
 */
export function useThemePreference() {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredTheme)
  const [osScheme, setOsScheme] = useState<OsScheme>(readOsScheme)

  useEffect(() => {
    applyThemeMeta(preference, osScheme)
  }, [preference, osScheme])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (e: MediaQueryListEvent) => {
      setOsScheme(e.matches ? 'dark' : 'light')
    }
    mql.addEventListener('change', handleChange)
    return () => mql.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleStorage = (e: StorageEvent) => {
      if (e.key === COLOR_SCHEME_STORAGE_KEY || e.key === null) {
        setPreferenceState(readStoredTheme())
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      if (next === 'system') {
        localStorage.removeItem(COLOR_SCHEME_STORAGE_KEY)
      } else {
        localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, next)
      }
    } catch {
      // ignore storage errors
    }
    setPreferenceState(next)
  }, [])

  return { preference, osScheme, setPreference }
}
