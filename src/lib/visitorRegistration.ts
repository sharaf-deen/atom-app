import { addDaysDateOnly, cairoLocalToUTC, cairoTodayDateOnly } from './cairoTime'

// Only desk registrations for today represent arrivals. Prospects can book
// remotely, including on the day of a class, and use a separate booking flow.
export function visitorRegistration(trialDate: string, now = new Date()) {
  if (trialDate !== cairoTodayDateOnly(now)) return { status: 'booked' } as const
  const reminder = cairoLocalToUTC({dateOnly: addDaysDateOnly(trialDate, 7), hour: 12})
  return {
    status: 'attended',
    trial_attended_at: now.toISOString(),
    free_trial_used: true,
    follow_up_due_at: reminder.toISOString(),
  } as const
}
