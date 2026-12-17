export interface MemberProfile {
  id: number
  email: string
  display_name: string
  is_system_admin: boolean
}

export type TrackerRole = 'Owner' | 'Editor' | 'Viewer'

export interface SubjectSummary {
  id: number
  name: string
  birth_date: string | null
}

export interface TrackerSummary {
  id: number
  subject_id: number
  category: string
  name: string
  my_role: TrackerRole
}

export interface SubjectWithTrackers {
  id: number
  name: string
  birth_date: string | null
  trackers: TrackerSummary[]
}

export interface ActivityTypeItem {
  id: number
  tracker_id: number | null
  category: string
  code: string
  name: string
  source_type: 'built-in' | 'custom' | string
  supports_timer: boolean
  display_order: number
  field_schema: unknown
}

export interface TrackerDetail {
  id: number
  subject_id: number
  category: string
  name: string
  my_role: TrackerRole
  subject: SubjectSummary
  created_at: string
  updated_at: string
  activity_types: ActivityTypeItem[]
}

export interface TrackerMemberItem {
  member_id: number
  email: string
  display_name: string
  role: TrackerRole
}

export interface MemberDirectoryItem {
  id: number
  email: string
  display_name: string
}
