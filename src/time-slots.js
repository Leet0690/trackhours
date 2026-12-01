const validTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

function minutes(time) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

// Return a sorted copy, or null when a time is missing, reversed, or overlaps another slot.
export function normalizeTimeSlots(slots) {
  if (!Array.isArray(slots)) return null
  if (slots.some(slot => !validTime(slot?.start) || !validTime(slot?.end) || slot.end <= slot.start)) {
    return null
  }

  const sorted = slots.map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start.localeCompare(b.start))
  return sorted.some((slot, index) => index > 0 && sorted[index - 1].end > slot.start) ? null : sorted
}

// Return decimal hours excluding the breaks between slots, or null for an invalid list.
export function timeSlotsDuration(slots) {
  const normalized = normalizeTimeSlots(slots)
  if (!normalized) return null
  return normalized.reduce((total, { start, end }) => total + minutes(end) - minutes(start), 0) / 60
}

export function formatTimeSlots(slots) {
  return normalizeTimeSlots(slots)?.map(({ start, end }) => `${start}–${end}`).join(' · ') ?? ''
}
