import { addDaysDateOnly, cairoLocalToUTC, cairoTodayDateOnly } from './cairoTime'

// For a backdated visit we know the day, not the arrival time.
export function visitorRegistration(trialDate: string, now = new Date()) {
  const today = cairoTodayDateOnly(now)
  if (trialDate > today) throw new Error('FUTURE_TRIAL_USE_PROSPECTS')
  const reminder = cairoLocalToUTC({dateOnly: addDaysDateOnly(trialDate, 7), hour: 12})
  return {
    status: 'attended',
    trial_attended_at: trialDate === today ? now.toISOString() : null,
    free_trial_used: true,
    follow_up_due_at: reminder.toISOString(),
  } as const
}
