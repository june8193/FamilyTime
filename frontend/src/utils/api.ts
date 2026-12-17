export async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown }
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
    if (data.detail && typeof data.detail === 'object') {
      const obj = data.detail as Record<string, unknown>
      if (typeof obj.message === 'string' && obj.message.trim()) {
        return obj.message
      }
    }
  } catch {
    // ignore JSON parse errors
  }
  return fallback
}
