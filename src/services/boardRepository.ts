import { hasSupabaseConfig, supabase } from '../lib/supabase'
import type { BoardAcademicYear, BoardMembership, BoardPermission, BoardPositionPermission } from '../types'

const requireSupabase = () => {
  if (!supabase || !hasSupabaseConfig) throw new Error('Supabase is not configured.')
  return supabase
}

type BoardContext = {
  membership: BoardMembership
  permissions: BoardPermission[]
}

type BoardManagementData = {
  memberships: BoardMembership[]
  academicYears: BoardAcademicYear[]
  permissions: BoardPositionPermission[]
}

export const boardRepository = {
  async loadCurrentAssignment(profileId: string): Promise<BoardContext | null> {
    const client = requireSupabase()
    const { data: year, error: yearError } = await client
      .from('board_academic_years')
      .select('academic_year')
      .eq('is_current', true)
      .single()
    if (yearError) throw yearError

    const { data: membership, error: membershipError } = await client
      .from('board_memberships')
      .select('id, profile_id, display_name, position_title, display_order, academic_year, is_active')
      .eq('profile_id', profileId)
      .eq('academic_year', year.academic_year)
      .eq('is_active', true)
      .maybeSingle()
    if (membershipError) throw membershipError
    if (!membership) return null

    const { data: permissions, error: permissionError } = await client
      .from('board_position_permissions')
      .select('permission_key')
      .eq('position_title', membership.position_title)
      .eq('is_allowed', true)
    if (permissionError) throw permissionError

    return {
      membership: {
        id: membership.id,
        profileId: membership.profile_id,
        memberName: membership.display_name,
        email: '',
        positionTitle: membership.position_title,
        displayOrder: membership.display_order,
        academicYear: membership.academic_year,
        isActive: membership.is_active,
      },
      permissions: (permissions ?? []).map((permission) => permission.permission_key as BoardPermission),
    }
  },

  async loadManagementData(): Promise<BoardManagementData> {
    const client = requireSupabase()
    const [membershipResult, yearResult, permissionResult, profileResult] = await Promise.all([
      client
        .from('board_memberships')
        .select('id, profile_id, display_name, position_title, display_order, academic_year, is_active')
        .order('academic_year', { ascending: false })
        .order('display_order', { ascending: true }),
      client
        .from('board_academic_years')
        .select('academic_year, is_current')
        .order('academic_year', { ascending: false }),
      client
        .from('board_position_permissions')
        .select('position_title, permission_key, is_allowed')
        .order('position_title', { ascending: true })
        .order('permission_key', { ascending: true }),
      client
        .from('profiles')
        .select('id, full_name, email'),
    ])

    const failedResult = [membershipResult, yearResult, permissionResult, profileResult].find((result) => result.error)
    if (failedResult?.error) throw failedResult.error

    const profilesById = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]))
    return {
      memberships: (membershipResult.data ?? []).map((row) => {
        const profile = row.profile_id ? profilesById.get(row.profile_id) : undefined
        return {
          id: row.id,
          profileId: row.profile_id,
          memberName: profile?.full_name ?? row.display_name,
          email: profile?.email ?? '',
          positionTitle: row.position_title,
          displayOrder: row.display_order,
          academicYear: row.academic_year,
          isActive: row.is_active,
        }
      }),
      academicYears: (yearResult.data ?? []).map((row) => ({
        academicYear: row.academic_year,
        isCurrent: row.is_current,
      })),
      permissions: (permissionResult.data ?? []).map((row) => ({
        positionTitle: row.position_title,
        permissionKey: row.permission_key as BoardPermission,
        isAllowed: row.is_allowed,
      })),
    }
  },

  async inviteMember(input: {
    email: string
    fullName: string
    academicYear: string
    positionTitle: string
  }): Promise<void> {
    const client = requireSupabase()
    const { data, error } = await client.auth.getSession()
    if (error) throw error
    const accessToken = data.session?.access_token
    if (!accessToken) throw new Error('Sign in again before inviting a BOD member.')

    let response: Response
    try {
      response = await fetch('/api/admin/bod/invite', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
      })
    } catch (error) {
      if (error instanceof TypeError) {
        throw new Error('The BOD invitation API is unreachable. Run npm run dev to start the frontend and API together.')
      }
      throw error
    }
    const result = await response.json() as { message?: unknown }
    if (!response.ok) {
      throw new Error(typeof result.message === 'string' ? result.message : `Invitation failed with HTTP ${response.status}.`)
    }
  },

  async assignMember(profileId: string, academicYear: string, positionTitle: string): Promise<void> {
    const { error } = await requireSupabase().rpc('admin_assign_board_member', {
      target_profile_id: profileId,
      target_academic_year: academicYear,
      target_position_title: positionTitle,
    })
    if (error) throw error
  },

  async setMembershipActive(membershipId: string, isActive: boolean): Promise<void> {
    const { error } = await requireSupabase().rpc('admin_set_board_membership_active', {
      target_membership_id: membershipId,
      target_is_active: isActive,
    })
    if (error) throw error
  },

  async addAcademicYear(academicYear: string): Promise<void> {
    const { error } = await requireSupabase()
      .from('board_academic_years')
      .insert({ academic_year: academicYear, is_current: false })
    if (error) throw error
  },

  async setCurrentAcademicYear(academicYear: string): Promise<void> {
    const { error } = await requireSupabase().rpc('admin_set_current_board_year', {
      target_academic_year: academicYear,
    })
    if (error) throw error
  },

  async setPermission(positionTitle: string, permissionKey: BoardPermission, isAllowed: boolean): Promise<void> {
    const { error } = await requireSupabase()
      .from('board_position_permissions')
      .update({ is_allowed: isAllowed, updated_at: new Date().toISOString() })
      .eq('position_title', positionTitle)
      .eq('permission_key', permissionKey)
      .select('position_title')
      .single()
    if (error) throw error
  },
}
