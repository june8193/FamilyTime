export async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown }
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
    if (Array.isArray(data.detail)) {
      const firstMsg = data.detail.find(
        (item): item is { msg: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as { msg?: unknown }).msg === 'string' &&
          (item as { msg: string }).msg.trim().length > 0,
      )
      if (firstMsg) {
        return firstMsg.msg
      }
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
