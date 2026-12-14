// src/app/auth/complete-invite/page.tsx
'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createSupabaseBrowserClient } from '@/lib/supabaseBrowser'

import { readInvitation } from '@/lib/inviteConfirmation'

const expired = 'This link is invalid, expired or already used.'

type State =
  | { kind: 'confirm' }
  | { kind: 'loading'; message: string }
  | { kind: 'error'; title: string; message: string }
  | { kind: 'success'; message: string }

function parseHash(hash: string) {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash)
  return {
    access_token: params.get('access_token'),
    refresh_token: params.get('refresh_token'),
    error: params.get('error'),
    error_description: params.get('error_description'),
    type: params.get('type'),
  }
}

function sanitizeNext(next: string | null) {
  if (!next) return '/profile'
  const n = next.trim()
  if (!n.startsWith('/')) return '/profile'
  if (n.startsWith('//')) return '/profile'
  if (n.includes('://')) return '/profile'
  if (n.includes('\\')) return '/profile'
  return n || '/profile'
}

function loginUrl(nextUrl: string) {
  return nextUrl && nextUrl !== '/profile'
    ? `/login?next=${encodeURIComponent(nextUrl)}`
    : '/login'
}

/**
 * We interpret "next" on /auth/complete-invite as:
 * "where to go AFTER password is set".
 *
 * If someone passes next=/auth/set-password by mistake:
 * - we convert it to /profile (default)
 * - or if next=/auth/set-password?next=/something -> we extract /something
 */
function resolveNextAfterPassword(rawNext: string | null) {
  const nextUrl = sanitizeNext(rawNext)

  if (nextUrl.startsWith('/auth/set-password')) {
    // Try to extract nested next from "/auth/set-password?next=/profile"
    try {
      const u = new URL(`http://local${nextUrl}`)
      const nested = u.searchParams.get('next')
      const nestedSanitized = sanitizeNext(nested)

      // Prevent self-loop
      if (nestedSanitized.startsWith('/auth/set-password')) return '/profile'
      return nestedSanitized || '/profile'
    } catch {
      return '/profile'
    }
  }

  return nextUrl || '/profile'
}

function setPasswordUrl(nextAfterPassword: string) {
  return nextAfterPassword && nextAfterPassword !== '/profile'
    ? `/auth/set-password?next=${encodeURIComponent(nextAfterPassword)}`
    : '/auth/set-password'
}


// Avoid an indefinite spinner when browser auth storage or a network request stalls.
function withTimeout<T>(promise: PromiseLike<T>, ms: number, step: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${step} timed out. Please try again.`)), ms)
    Promise.resolve(promise).then(
      value => { clearTimeout(timer); resolve(value) },
      error => { clearTimeout(timer); reject(error) },
    )
  })
}

function CompleteInviteInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])

  // "next" means: destination AFTER password is set
  const nextAfterPassword = useMemo(
    () => resolveNextAfterPassword(searchParams.get('next')),
    [searchParams],
  )

  const [state, setState] = useState<State>({
    kind: 'loading',
    message: 'Activating your account…',
  })

  const [confirmed, setConfirmed] = useState(false)
  useEffect(() => {
    let cancelled = false
    const fail = (title: string, message: string) => {
      if (!cancelled) setState({ kind: 'error', title, message })
    }
    const redirectToPassword = () => {
      if (cancelled) return
      // Remove credentials from browser history only after establishing a session.
      try {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search)
      } catch {}
      setState({ kind: 'success', message: 'Account activated. Redirecting…' })
      router.replace(setPasswordUrl(nextAfterPassword))
    }

    async function run() {
      try {
        // Read credentials before the auth client can consume the URL fragment.
        const { access_token, refresh_token, error, error_description } = parseHash(window.location.hash)
        const params = new URLSearchParams(window.location.search)
        const fragment = new URLSearchParams(window.location.hash.slice(1))
        if (error || error_description || fragment.has('error_code') ||
            ['error','error_code','error_description'].some(key => params.has(key))) {
          fail('Invitation unavailable', expired)
          return
        }

        // A freshly opened invite contains tokens. Handle them before checking any
        // previously stored session (which can belong to a different account).
        let invitedUser: string | undefined
        if (params.has('confirm') || fragment.has('atom_invite')) {
          const invite = readInvitation(window.location.hash)
          if (!invite) return fail('Incomplete invitation', 'Part of this link is missing. Open the full link from the latest email.')
          if (!confirmed) return setState({ kind: 'confirm' })
          setState({ kind: 'loading', message: 'Confirming your invitation…' })
          const result = await withTimeout(supabase.auth.verifyOtp(invite), 12000, 'Confirmation')
          if (cancelled) return
          if (result.error || !result.data.session) {
            if (result.error?.status === 429) return fail('Too many requests', 'Please wait a few minutes before reopening your email.')
            if (result.error && (!result.error.status || result.error.status >= 500)) {
              return fail('Connection problem', 'Please reopen the email and try again later.')
            }
            return fail('Invitation unavailable', expired)
          }
          invitedUser = result.data.session.user.id
        } else if (access_token && refresh_token) {
          if (!cancelled) setState({ kind: 'loading', message: 'Signing you in…' })
          const { data, error: setErr } = await withTimeout(
            supabase.auth.setSession({ access_token, refresh_token }),
            12000,
            'Invitation sign-in',
          )
          if (setErr || !data.session) {
            fail('Could not sign in', setErr?.message || 'No session was returned for this invitation.')
            return
          }
        } else {
          // Supabase may already have consumed the invite fragment automatically;
          // on a reopened link, an established session can still be used.
          const { data, error: sessionErr } = await withTimeout(
            supabase.auth.getSession(),
            12000,
            'Session check',
          )
          if (sessionErr || !data.session) {
            fail(
              'Invitation not available',
              'We could not find an active invitation session. Please reopen the latest invitation email or ask ATOM reception for a new link.',
            )
            return
          }
        }

        if (cancelled) return
        setState({ kind: 'loading', message: 'Finishing activation…' })

        const { data: current, error: sessionErr } = await withTimeout(
          supabase.auth.getSession(),
          12000,
          'Session confirmation',
        )
        if (sessionErr || !current.session || (invitedUser && current.session.user.id !== invitedUser)) {
          fail('Session unavailable', 'Your invitation session could not be confirmed. Please retry.')
          return
        }

        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 12000)
        try {
          const response = await fetch('/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ event: 'SIGNED_IN', session: current.session }),
            signal: controller.signal,
          })
          if (!response.ok) {
            const payload = await response.json().catch(() => ({}))
            fail('Server sync failed', payload?.error ?? 'Could not sync authentication cookies.')
            return
          }
        } finally {
          clearTimeout(timer)
        }

        redirectToPassword()
      } catch (e) {
        fail(
          'Activation could not finish',
          e instanceof Error ? e.message : 'An unexpected error occurred. Please retry.',
        )
      }
    }

    void run()
    return () => { cancelled = true }
  }, [router, supabase, nextAfterPassword, confirmed])


  const goLogin = () => router.replace(loginUrl(nextAfterPassword))


  return (
    <main className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-sm">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">Complete Invite</h1>

          {state.kind === 'confirm' && (
            <div className="space-y-4 pt-2">
              <p className="text-sm text-gray-700">Confirm your invitation to set your ATOM password on this device.</p>
              <button type="button" className="w-full rounded-xl bg-black px-4 py-3 font-semibold text-white"
                disabled={confirmed} onClick={() => setConfirmed(true)}>Confirm invitation</button>
              <button type="button" onClick={goLogin} className="w-full py-2 text-sm underline">Already have a password? Sign in</button>
            </div>
          )}

          {state.kind === 'loading' && <p className="text-sm text-gray-600">{state.message}</p>}

          {state.kind === 'success' && <p className="text-sm text-gray-700">{state.message}</p>}

          {state.kind === 'error' && (
            <>
              <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">
                <div className="font-semibold">{state.title}</div>
                <div className="mt-1">{state.message}</div>
              </div>

              <div className="pt-2 flex gap-2 flex-wrap">
                <button onClick={goLogin} className="rounded-lg bg-black text-white px-4 py-3 text-sm">
                  Sign in with my password
                </button>
                <a href="/forgot-password" className="border rounded-lg px-4 py-3 text-sm">
                  Reset password
                </a>
              </div>
              <p className="text-xs text-gray-500 pt-2">Open the newest ATOM email. If you still need help activating your account, ask reception for a fresh invitation.</p>
            </>
          )}
        </div>

        {state.kind === 'loading' && (
          <div className="mt-4 text-xs text-gray-500">
            Please keep this tab open while we finish activating your account.
          </div>
        )}
      </div>
    </main>
  )
}

export default function CompleteInvitePage() {
  return (
    <Suspense fallback={<main className="flex min-h-[70vh] items-center justify-center px-4" />}>
      <CompleteInviteInner />
    </Suspense>
  )
}
