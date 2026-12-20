import { useEffect, useState } from 'react'
import type { MemberApiKey } from '../types/apiKeys'
import { readErrorDetail } from '../utils/api'
import { postRevokeApiKey } from '../utils/apiKeys'

interface UseApiKeyCollectionOptions {
  listUrl: string
  revokeUrl: (id: number) => string
  fetchErrorMessage: string
  revokeErrorMessage: string
}

export function useApiKeyCollection<T extends MemberApiKey>({
  listUrl,
  revokeUrl,
  fetchErrorMessage,
  revokeErrorMessage,
}: UseApiKeyCollectionOptions) {
  const [keys, setKeys] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<T | null>(null)
  const [revoking, setRevoking] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function fetchKeys() {
      try {
        const res = await fetch(listUrl, { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setError(await readErrorDetail(res, fetchErrorMessage))
          return
        }
        const data: unknown = await res.json()
        setKeys(Array.isArray(data) ? (data as T[]) : [])
      } catch {
        if (!cancelled) {
          setError(fetchErrorMessage)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void fetchKeys()
    return () => {
      cancelled = true
    }
  }, [listUrl, fetchErrorMessage])

  const confirmRevoke = async () => {
    if (!revokeTarget) return
    const targetId = revokeTarget.id
    setRevoking(true)
    setError(null)
    const result = await postRevokeApiKey<T>(revokeUrl(targetId), revokeErrorMessage)
    setRevoking(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setKeys((prev) => prev.map((k) => (k.id === targetId ? result.data : k)))
    setRevokeTarget(null)
  }

  return {
    keys,
    setKeys,
    loading,
    error,
    setError,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  }
}
