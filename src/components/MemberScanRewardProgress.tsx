import 'server-only'
import { getSupabaseAdminClientCached } from '@/lib/requestCache'

export default async function MemberScanRewardProgress({ memberId, justAnnounced = false }: {
  memberId: string
  justAnnounced?: boolean
}) {
  const { data, error } = await getSupabaseAdminClientCached().from('member_scan_reward_progress')
    .select('total_days,pending_rewards').eq('member_id', memberId)
    .maybeSingle<{ total_days: number; pending_rewards: number }>()

  if (error) return <p className="text-sm">Attendance reward progress is temporarily unavailable.</p>
  if (!data) return null

  const progress = data.total_days % 50
  const remaining = 50 - progress
  return (
    <section className="rounded-2xl border bg-white p-4 text-gray-900" aria-label="Attendance rewards">
      <h2 className="font-semibold">Attendance rewards</h2>
      <p className="text-sm">{data.total_days} total attendance {data.total_days === 1 ? 'day' : 'days'}</p>
      <progress aria-label="Progress toward the next attendance reward" value={progress} max={50}
        className="my-2 block h-2 w-full accent-emerald-600" />
      <p>{progress} of 50 days · {remaining} more {remaining === 1 ? 'day' : 'days'} to earn 10 extra membership days.</p>
      {data.pending_rewards > 0 && !(justAnnounced && data.pending_rewards === 1) && (
        <p className="mt-2 font-semibold text-emerald-800">
          You have {data.pending_rewards * 10} extra membership days to claim. Please stop by reception.
        </p>
      )}
    </section>
  )
}
