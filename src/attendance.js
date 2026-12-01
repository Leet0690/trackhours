export function attendanceFeeCents(duration, rate) {
  return Math.round(Number(duration) * rate * 100)
}
