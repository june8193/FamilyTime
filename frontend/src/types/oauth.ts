export interface MemberOAuthConnection {
  id: number
  client_id: string
  client_name: string
  registration_type: 'dcr' | 'pre_registered' | (string & {})
  scope: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

export interface AdminOAuthConnection extends MemberOAuthConnection {
  member_id: number
  member_email: string
  member_display_name: string
  member_is_active: boolean
}

export interface AdminOAuthClient {
  id: number
  client_id: string
  client_name: string
  redirect_uris: string[]
  created_by_member_id: number | null
  created_at: string
}

export interface CreatedAdminOAuthClient extends AdminOAuthClient {
  client_secret: string
}
