import { useEffect, useState } from 'react'
import { readErrorDetail } from '../utils/api'
import { postRevokeApiKey } from '../utils/apiKeys'

interface UseRevocableCollectionOptions {
  listUrl: string
  revokeUrl: (id: number) => string
  fetchErrorMessage: string
  revokeErrorMessage: string
}

export function useRevocableCollection<T extends { id: number }>({
  listUrl,
  revokeUrl,
  fetchErrorMessage,
  revokeErrorMessage,
}: UseRevocableCollectionOptions) {
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<T | null>(null)
  const [revoking, setRevoking] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function fetchItems() {
      try {
        const res = await fetch(listUrl, { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setError(await readErrorDetail(res, fetchErrorMessage))
          return
        }
        const data: unknown = await res.json()
        setItems(Array.isArray(data) ? (data as T[]) : [])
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

    void fetchItems()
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
    setItems((prev) => prev.map((item) => (item.id === targetId ? result.data : item)))
    setRevokeTarget(null)
  }

  return {
    items,
    setItems,
    loading,
    error,
    setError,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  }
}
