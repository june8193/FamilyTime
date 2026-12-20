export interface MemberApiKey {
  id: number
  name: string
  key_prefix: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

export interface CreatedMemberApiKey extends MemberApiKey {
  api_key: string
}

export interface AdminApiKey extends MemberApiKey {
  member_id: number
  member_email: string
  member_display_name: string
  member_is_active: boolean
}
