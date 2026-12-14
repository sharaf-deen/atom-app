// src/app/api/members/create/route.ts
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const revalidate = 0

import { getSupabaseAdminKey } from '@/lib/supabaseAdmin'
import { NextResponse } from 'next/server'
import { revalidateTag, revalidatePath } from 'next/cache'
import { canAccessKiosk, normalizeRole, type Role } from '@/lib/rbac'
import { createSupabaseServerActionClient } from '@/lib/supabaseServer'
import { createClient } from '@supabase/supabase-js'
import { extractActionLink, sendMemberInviteEmailWithQr } from '@/lib/memberInviteEmail'
import { loadActiveMemberProgramOptions } from '@/lib/memberPrograms'
import { recordMemberLegalAcceptances, validateRegistrationLegalAcceptance, type RegistrationLegalAcceptanceInput } from '@/lib/legalConsent'

type Body =
  | {
      email?: string
      firstName?: string
      lastName?: string
      phone?: string
      first_name?: string
      last_name?: string
      date_of_birth?: string
      dateOfBirth?: string
      dob?: string
      visitor_trial_id?: string
      program_key?: string
      legal_acceptance?: RegistrationLegalAcceptanceInput
      legal_acceptance_source?: 'member_registration' | 'prospect_conversion'
    }
  | Record<string, any>

type CreateOutcome =
  | 'invited_new_user'
  | 'existing_profile'
  | 'existing_auth_user'

type InviteMode = 'custom_qr' | 'custom_qr_failed' | 'supabase_default' | 'none'

type ExistingMemberPayload = {
  user_id: string
  email: string | null
  first_name: string | null
  last_name: string | null
  phone: string | null
}

async function findAuthUserByEmail(admin: any, email: string) {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) return { user: null, error }
  const user = data?.users?.find((u: any) => u.email && String(u.email).toLowerCase() === email) ?? null
  return { user, error: null }
}

function isValidDateOnly(dateOnly: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) return false
  const [y, m, d] = dateOnly.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (isNaN(dt.getTime())) return false
  // Ensure components match (e.g. 2025-02-30 should fail)
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

function todayDateOnlyUTC() {
  return new Date().toISOString().slice(0, 10)
}

function isUuidLike(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function noStore(res: NextResponse) {
  res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  return res
}

export async function POST(req: Request) {
  try {
    const supa = createSupabaseServerActionClient()

    // 1) Auth de l’acteur (staff uniquement)
    const { data: authData, error: authErr } = await supa.auth.getUser()
    if (authErr) {
      return noStore(
        NextResponse.json(
          { ok: false, error: `AUTH_ERROR: ${authErr.message}` },
          { status: 401 },
        ),
      )
    }

    const actor = authData.user
    if (!actor) {
      return noStore(
        NextResponse.json({ ok: false, error: 'NOT_AUTHENTICATED' }, { status: 401 }),
      )
    }

    const { data: me, error: meErr } = await supa
      .from('profiles')
      .select('role')
      .eq('user_id', actor.id)
      .maybeSingle()

    if (meErr) {
      return noStore(
        NextResponse.json(
          { ok: false, error: `ACTOR_PROFILE_ERROR: ${meErr.message}` },
          { status: 500 },
        ),
      )
    }

    const role = normalizeRole(me?.role)
    if (!canAccessKiosk(role)) {
      return noStore(
        NextResponse.json({ ok: false, error: 'FORBIDDEN' }, { status: 403 }),
      )
    }

    // 2) Récupération & normalisation du payload
    const body = (await req.json()) as Body

    const email = String(body.email || '').trim().toLowerCase()
    const first_name = (String(body.first_name ?? body.firstName ?? '').trim() ||
      null) as string | null
    const last_name = (String(body.last_name ?? body.lastName ?? '').trim() ||
      null) as string | null
    const phone = (String(body.phone ?? '').trim() || null) as string | null

    const dobRaw = String(
      (body as any).date_of_birth ?? (body as any).dateOfBirth ?? (body as any).dob ?? '',
    ).trim()
    const date_of_birth = (dobRaw || null) as string | null
    const visitor_trial_id = String((body as any).visitor_trial_id ?? '').trim() || null
    const program_key = String((body as any).program_key ?? (body as any).programKey ?? '').trim() || null

    if (date_of_birth) {
      if (!isValidDateOnly(date_of_birth)) {
        return noStore(
          NextResponse.json({ ok: false, error: 'INVALID_DATE_OF_BIRTH' }, { status: 400 }),
        )
      }
      const today = todayDateOnlyUTC()
      if (date_of_birth > today) {
        return noStore(
          NextResponse.json({ ok: false, error: 'DATE_OF_BIRTH_IN_FUTURE' }, { status: 400 }),
        )
      }
    }

    if (!email) {
      return noStore(
        NextResponse.json({ ok: false, error: 'MISSING_EMAIL' }, { status: 400 }),
      )
    }

    if (visitor_trial_id && !isUuidLike(visitor_trial_id)) {
      return noStore(
        NextResponse.json({ ok: false, error: 'INVALID_VISITOR_TRIAL_ID' }, { status: 400 }),
      )
    }

    // 3) Client admin (Service Role)
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = getSupabaseAdminKey()

    if (!url || !serviceKey) {
      return noStore(
        NextResponse.json(
          { ok: false, error: 'SERVER_MISCONFIGURED' },
          { status: 500 },
        ),
      )
    }

    const admin = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    let selectedProgram: { key: string; name: string } | null = null
    if (program_key) {
      const programs = await loadActiveMemberProgramOptions(admin)
      const match = programs.find((program) => program.key === program_key)
      if (!match) {
        return noStore(
          NextResponse.json({ ok: false, error: 'INVALID_MEMBER_PROGRAM' }, { status: 400 }),
        )
      }
      selectedProgram = { key: match.key, name: match.name }
    }

    const legalAcceptanceInput = ((body as any).legal_acceptance ?? null) as RegistrationLegalAcceptanceInput | null
    const legalValidation = await validateRegistrationLegalAcceptance(admin, date_of_birth, legalAcceptanceInput)

    if (!legalValidation.ok) {
      return noStore(
        NextResponse.json(
          { ok: false, error: legalValidation.error, details: 'details' in legalValidation ? legalValidation.details : undefined },
          { status: legalValidation.status },
        ),
      )
    }

    // 4) Duplicate email safety: never overwrite an existing member from the create flow
    {
      const { data: existingProfile, error: existingProfileErr } = await admin
        .from('profiles')
        .select('user_id, email, first_name, last_name, phone')
        .ilike('email', email)
        .maybeSingle()

      if (existingProfileErr) {
        return noStore(
          NextResponse.json(
            { ok: false, error: `PROFILE_LOOKUP_FAILED: ${existingProfileErr.message}` },
            { status: 500 },
          ),
        )
      }

      if (existingProfile?.user_id) {
        return noStore(
          NextResponse.json(
            {
              ok: false,
              error: 'EMAIL_ALREADY_IN_USE',
              details:
                'This email already belongs to an existing member. Open the existing member instead of creating a new one.',
              next_action: 'open_existing_member',
              existing_member: existingProfile as ExistingMemberPayload,
            },
            { status: 409 },
          ),
        )
      }

      const { user: existingAuthUser, error: authLookupErr } = await findAuthUserByEmail(admin, email)
      if (authLookupErr) {
        return noStore(
          NextResponse.json(
            { ok: false, error: `AUTH_LOOKUP_FAILED: ${authLookupErr.message}` },
            { status: 500 },
          ),
        )
      }

      if (existingAuthUser?.id) {
        const { data: existingProfileById, error: existingByIdErr } = await admin
          .from('profiles')
          .select('user_id, email, first_name, last_name, phone')
          .eq('user_id', existingAuthUser.id)
          .maybeSingle()

        if (existingByIdErr) {
          return noStore(
            NextResponse.json(
              { ok: false, error: `PROFILE_LOOKUP_FAILED: ${existingByIdErr.message}` },
              { status: 500 },
            ),
          )
        }

        if (existingProfileById?.user_id) {
          return noStore(
            NextResponse.json(
              {
                ok: false,
                error: 'EMAIL_ALREADY_IN_USE',
                details:
                  'This email already belongs to an existing member. Open the existing member instead of creating a new one.',
                next_action: 'open_existing_member',
                existing_member: existingProfileById as ExistingMemberPayload,
              },
              { status: 409 },
            ),
          )
        }

        return noStore(
          NextResponse.json(
            {
              ok: false,
              error: 'EMAIL_ALREADY_IN_USE',
              details:
                'This email is already linked to an existing account. Use another email or recover the original account before creating a new member.',
            },
            { status: 409 },
          ),
        )
      }
    }

    // 1C.1B: verify visitor identity and conversion state BEFORE inviting Auth.
    if (visitor_trial_id) {
      const { data: visitor, error: visitorError } = await admin
        .from('visitor_trials')
        .select('id,email,linked_member_id,family_intake_id')
        .eq('id', visitor_trial_id)
        .maybeSingle()

      if (visitorError) {
        return noStore(NextResponse.json({ ok: false, error: 'VISITOR_LOOKUP_FAILED', details: visitorError.message }, { status: 500 }))
      }
      if (!visitor) {
        return noStore(NextResponse.json({ ok: false, error: 'VISITOR_NOT_FOUND' }, { status: 404 }))
      }
      if (visitor.linked_member_id) {
        return noStore(NextResponse.json({ ok: false, error: 'VISITOR_ALREADY_LINKED_TO_MEMBER' }, { status: 409 }))
      }
      if (visitor.family_intake_id) {
        return noStore(NextResponse.json({
          ok: false, error: 'VISITOR_FAMILY_INTAKE_REQUIRES_FAMILY_CONVERSION',
          details: 'Use the Family Intake conversion for this visitor.',
        }, { status: 409 }))
      }
      if (visitor.email && String(visitor.email).trim().toLowerCase() !== email) {
        return noStore(NextResponse.json({
          ok: false, error: 'VISITOR_EMAIL_MISMATCH',
          details: 'Visitor and Member emails differ. Review Visitor data before conversion.',
        }, { status: 409 }))
      }
    }

    // 5) URL de redirection pour compléter l’invitation
    const APP_URL =
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      'http://localhost:3000'

    const redirectTo = `${APP_URL.replace(/\/$/, '')}/auth/complete-invite`

    // 6) Tentative d’inviter l’utilisateur (email + lien)
    let userId: string | null = null
    let outcome: CreateOutcome = 'invited_new_user'
    let inviteSent = false
    let inviteMode: InviteMode = 'none'
    let containsQr = false
    let inviteWarning: string | null = null
    let customActionLink = ''

    const canUseCustomEmail = !!process.env.RESEND_API_KEY

    if (canUseCustomEmail) {
      const { data: linkData, error: linkErr } = await (admin.auth.admin as any).generateLink({
        type: 'invite',
        email,
        options: { redirectTo, data: { first_name, last_name, phone, role: 'member' } },
      })

      if (!linkErr) {
        customActionLink = extractActionLink(linkData, redirectTo)
        userId = linkData?.user?.id ?? null

        if (!userId) {
          const { data: usersData } = await admin.auth.admin.listUsers({
            page: 1,
            perPage: 1000,
          })
          const existingAuth =
            usersData?.users?.find((u: any) => u.email && u.email.toLowerCase() === email) ?? null
          userId = existingAuth?.id ?? null
        }

        if (userId) {
          outcome = 'invited_new_user'
          inviteMode = 'custom_qr'
        }
      }
    }

    if (!userId) {
      const { data: invited, error: inviteErr } =
        await admin.auth.admin.inviteUserByEmail(email, {
          redirectTo,
          data: { first_name, last_name, phone, role: 'member' },
        })

      if (!inviteErr && invited?.user?.id) {
        userId = invited.user.id
        outcome = 'invited_new_user'
        inviteSent = true
        inviteMode = 'supabase_default'
      } else {
        const { data: usersData, error: listErr } = await admin.auth.admin.listUsers({
          page: 1,
          perPage: 1000,
        })

        const existingAuth =
          usersData?.users?.find(
            (u: any) => u.email && u.email.toLowerCase() === email,
          ) ?? null

        if (listErr || !existingAuth?.id) {
          return noStore(
            NextResponse.json(
              {
                ok: false,
                error: 'CREATE_USER_FAILED',
                details: inviteErr?.message ?? listErr?.message ?? 'unknown',
              },
              { status: 500 },
            ),
          )
        }

        userId = existingAuth.id
        outcome = 'existing_auth_user'
        inviteSent = false
        inviteMode = 'none'
      }
    }

    // 7) Sauvegarde dans public.profiles
    // IMPORTANT: On évite un UPSERT direct ici car (selon la configuration DB) un profil peut
    // déjà être créé automatiquement après l’invitation (trigger sur auth.users).
    // Un UPSERT peut provoquer une consommation “inutile” de member_seq si un INSERT est tenté puis
    // converti en UPDATE (ou ignoré), ce qui donne l’impression que les IDs “sautent”.

    const insertRow = {
      user_id: userId!,
      email,
      first_name,
      last_name,
      phone,
      date_of_birth,
      role: 'member',
      qr_code: `atom:${userId}`,
    }

    const updateRow = {
      email,
      first_name,
      last_name,
      phone,
      date_of_birth,
      role: 'member',
      qr_code: `atom:${userId}`,
    }

    const { data: existingById, error: existErr } = await admin
      .from('profiles')
      .select('user_id')
      .eq('user_id', userId!)
      .maybeSingle()

    if (existErr) {
      return noStore(
        NextResponse.json(
          { ok: false, error: `PROFILE_LOOKUP_FAILED: ${existErr.message}` },
          { status: 500 },
        ),
      )
    }

    const profileAction = existingById?.user_id ? 'updated' : 'created'

    if (existingById?.user_id) {
      const { error: updErr } = await admin.from('profiles').update(updateRow).eq('user_id', userId!)
      if (updErr) {
        return noStore(
          NextResponse.json(
            { ok: false, error: `PROFILE_UPDATE_FAILED: ${updErr.message}` },
            { status: 500 },
          ),
        )
      }
    } else {
      const { error: insErr } = await admin.from('profiles').insert(insertRow)
      if (insErr) {
        return noStore(
          NextResponse.json(
            { ok: false, error: `PROFILE_INSERT_FAILED: ${insErr.message}` },
            { status: 500 },
          ),
        )
      }
    }

    const { data: savedProfile } = await admin
      .from('profiles')
      .select('user_id, member_id, qr_code, email, first_name, last_name')
      .eq('user_id', userId!)
      .maybeSingle()

    if (selectedProgram) {
      const programResult = await admin.rpc('set_member_current_program_v1', {
        p_member_user_id: userId!,
        p_program_key: selectedProgram.key,
        p_actor_user_id: actor.id,
        p_source: visitor_trial_id ? 'visitor_conversion' : 'member_registration',
      })

      if (programResult.error) {
        return noStore(
          NextResponse.json(
            { ok: false, error: `MEMBER_PROGRAM_ASSIGNMENT_FAILED: ${programResult.error.message}`, user_id: userId },
            { status: 500 },
          ),
        )
      }
    }

    if (legalValidation.normalized) {
      const forwardedFor = req.headers.get('x-forwarded-for')
      const ipAddress = forwardedFor?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || null
      const source = visitor_trial_id
        ? 'visitor_conversion'
        : (body as any).legal_acceptance_source === 'prospect_conversion'
          ? 'prospect_conversion'
          : 'member_registration'

      const consentResult = await recordMemberLegalAcceptances({
        admin,
        memberUserId: userId!,
        actorUserId: actor.id,
        source,
        input: legalValidation.normalized,
        userAgent: req.headers.get('user-agent'),
        ipAddress,
      })

      if (consentResult.error) {
        return noStore(
          NextResponse.json(
            {
              ok: false,
              error: `LEGAL_CONSENT_RECORDING_FAILED: ${consentResult.error.message}`,
              user_id: userId,
              details: 'The member profile was created, but legal acceptance could not be recorded. Open the member profile before continuing.',
            },
            { status: 500 },
          ),
        )
      }
    }

    if (outcome === 'invited_new_user' && inviteMode === 'custom_qr' && customActionLink) {
      const qrValue = savedProfile?.qr_code || `atom:${userId}`
      const customEmail = await sendMemberInviteEmailWithQr({
        to: email,
        actionLink: customActionLink,
        qrValue,
        firstName: savedProfile?.first_name ?? first_name,
        lastName: savedProfile?.last_name ?? last_name,
        memberId: savedProfile?.member_id ?? null,
        mode: 'invite',
      })

      if (customEmail.sent) {
        inviteSent = true
        containsQr = true
        inviteMode = 'custom_qr'
      } else {
        inviteSent = false
        containsQr = false
        inviteMode = 'custom_qr_failed'
        inviteWarning = customEmail.reason ?? 'CUSTOM_INVITE_EMAIL_FAILED'
      }
    }

    if (visitor_trial_id) {
      // Compare-and-set prevents overwriting a member linked by another conversion.
      const { data: visitorLink, error: visitorLinkError } = await admin
        .from('visitor_trials')
        .update({
          linked_member_id: userId,
          updated_by: actor.id,
        })
        .eq('id', visitor_trial_id)
        .is('linked_member_id', null)
        .is('family_intake_id', null)
        .select('id')
        .maybeSingle()

      if (visitorLinkError) {
        return noStore(NextResponse.json({
          ok: false, error: 'VISITOR_TRIAL_LINK_FAILED', details: visitorLinkError.message,
          user_id: userId, next_action: 'review_existing_member',
        }, { status: 500 }))
      }
      if (!visitorLink) {
        return noStore(NextResponse.json({
          ok: false, error: 'VISITOR_CONVERSION_CONFLICT',
          details: 'Visitor was converted or moved into Family Intake during this request. Review the created member and visitor links before retrying.',
          user_id: userId, next_action: 'review_existing_member',
        }, { status: 409 }))
      }
    }

    try {
      revalidateTag('members')
    } catch {}
    try {
      revalidatePath('/members')
    } catch {}
    try {
      revalidatePath('/admin/visitors')
    } catch {}

    return noStore(
      NextResponse.json({
        ok: true,
        outcome,
        invite_sent: inviteSent,
        invite_mode: inviteMode,
        contains_qr: containsQr,
        invite_warning: inviteWarning,
        profile_action: profileAction,
        next_action: inviteSent ? 'none' : 'open_profile',
        user_id: userId,
        user: { id: userId, email, first_name, last_name, phone, date_of_birth },
        visitor_trial_id,
        program: selectedProgram,
        legal_acceptance_recorded: !!legalValidation.normalized,
        message:
          outcome === 'invited_new_user'
            ? inviteMode === 'custom_qr'
              ? 'Member created. Invite email with QR code sent.'
              : inviteMode === 'custom_qr_failed'
                ? 'Member created, but the custom invite email with QR code could not be sent.'
                : 'Member created. Invite email sent.'
            : outcome === 'existing_auth_user'
              ? 'Member profile saved, but no new invite email was sent because the auth account already exists.'
              : 'Existing member found. No invite email was sent.',
      }),
    )
  } catch (e: any) {
    console.error('members/create error:', e)
    return noStore(
      NextResponse.json(
        { ok: false, error: 'SERVER_ERROR', details: e?.message || String(e) },
        { status: 500 },
      ),
    )
  }
}
