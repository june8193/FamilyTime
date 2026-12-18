export type LogLevel = 'INFO' | 'WARNING' | 'ERROR'
export type LogSource = 'backend' | 'frontend' | 'ops'

export interface LogClientMeta {
  url?: string
  app_version?: string
  platform?: string
  is_standalone_pwa?: boolean
  online?: boolean
}

export interface LogEvent {
  ts: string
  level: LogLevel
  source: LogSource
  message: string
  request_id?: string | null
  error_id?: string | null
  member_id?: number | null
  path?: string | null
  method?: string | null
  status_code?: number | null
  duration_ms?: number | null
  error_type?: string | null
  traceback?: string | null
  client_meta?: LogClientMeta | null
}

export interface LogQueryResponse {
  items: LogEvent[]
  total: number
  limit: number
  offset: number
}

export interface LogSummaryResponse {
  unacknowledged_error_count: number
  last_acknowledged_at: string | null
  is_fallback: boolean
  fallback_reason: string | null
}

export interface LogSettingsResponse {
  log_dir: string
  active_log_dir: string
  default_log_dir: string
  retention_days: number
  last_acknowledged_at: string | null
  is_fallback: boolean
  fallback_reason: string | null
}

export interface UpdateLogSettingsRequest {
  log_dir: string
  retention_days: number
}
