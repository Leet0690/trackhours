import { attendanceFeeCents } from './attendance.js'
import { normalizeTimeSlots, timeSlotsDuration } from './time-slots.js'

const weekdayIds = [1, 2, 3, 4, 5, 6, 0]
const weekdayLabels = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export const defaultForecastSettings = {
  scheduleVersion: 2,
  schools: {
    MIAGE: { weekdays: [1, 2, 3, 4], hoursByDay: { 1: 3, 2: 1.5, 3: 3, 4: 1.5 } },
    ECIG: { weekdays: [2, 4], hoursByDay: { 2: 3, 4: 3 } },
  },
  holidays: [],
}

export function normalizeForecastSettings(value) {
  if (!value || Number(value.scheduleVersion) < 2) {
    return { ...defaultForecastSettings, holidays: Array.isArray(value?.holidays) ? value.holidays : [] }
  }
  return {
    ...defaultForecastSettings,
    ...value,
    scheduleVersion: 2,
    schools: { ...defaultForecastSettings.schools, ...(value.schools || {}) },
    holidays: Array.isArray(value.holidays) ? value.holidays : [],
  }
}

export function hasCustomForecastSettings(value) {
  const { schools, holidays } = normalizeForecastSettings(value)
  return holidays.length > 0 || Object.entries(defaultForecastSettings.schools).some(([name, defaults]) => {
    const schedule = schools[name]
    if (!Array.isArray(schedule?.weekdays)) return true
    const hours = schedule.hoursByDay ?? {}
    return schedule.weekdays.length !== defaults.weekdays.length
      || defaults.weekdays.some(day => !schedule.weekdays.includes(day))
      || Object.keys(hours).length !== Object.keys(defaults.hoursByDay).length
      || Object.entries(defaults.hoursByDay).some(([day, duration]) => hours[day] !== duration)
      || Object.values(schedule.timeSlotsByDay ?? {}).some(slots => normalizeTimeSlots(slots)?.length > 0)
  })
}

export function moroccoFixedHolidays(year) {
  // Dates fixes publiées sur le portail officiel marocain : https://maroc.ma/fr/le-maroc/fetes-nationales-et-religieuses
  const holidays = [
    ['01-01', 'Nouvel an'],
    ['01-11', 'Manifeste de l’indépendance'],
    ['01-14', 'Nouvel an amazigh'],
    ['05-01', 'Fête du Travail'],
    ['07-30', 'Fête du Trône'],
    ['08-14', 'Récupération de Oued Eddahab'],
    ['08-20', 'Révolution du Roi et du Peuple'],
    ['08-21', 'Fête de la Jeunesse'],
    ['11-06', 'Marche Verte'],
    ['11-18', 'Fête de l’Indépendance'],
  ]
  if (year >= 2026) holidays.push(['10-31', 'Fête de l’Unité'])
  return holidays.map(([day, name]) => ({ date: `${year}-${day}`, name, school: 'Tous', national: true }))
}

export function holidayEndDate(holiday) {
  return holiday.endDate >= holiday.date ? holiday.endDate : holiday.date
}

export function holidayIntersectsMonth(holiday, month) {
  return holiday.date.slice(0, 7) <= month && holidayEndDate(holiday).slice(0, 7) >= month
}

function weekdayForDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const parsed = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null
  return parsed.getUTCDay()
}

function scheduleForSchool(settings, school) {
  return settings?.schools?.[school] ?? defaultForecastSettings.schools[school]
}

function sessionForWeekday(schedule, weekday) {
  const slots = normalizeTimeSlots(schedule.timeSlotsByDay?.[weekday]) ?? []
  const duration = slots.length ? timeSlotsDuration(slots) : Number(schedule.hoursByDay?.[weekday] || 0)
  return { slots, duration }
}

export function getScheduledSlots(settings, school, date) {
  const day = weekdayForDate(date)
  const schedule = scheduleForSchool(settings, school)
  if (day === null || !schedule?.weekdays?.includes(day)) return []
  return normalizeTimeSlots(schedule.timeSlotsByDay?.[day]) ?? []
}

export function getCalendarHolidays(settings, date) {
  if (weekdayForDate(date) === null) return []
  const year = Number(date.slice(0, 4))
  return [...moroccoFixedHolidays(year), ...(settings?.holidays ?? [])]
    .filter(holiday => holiday.date <= date && date <= holidayEndDate(holiday))
}

export function getScheduledSession(settings, school, date) {
  const day = weekdayForDate(date)
  const schedule = scheduleForSchool(settings, school)
  if (day === null || !schedule?.weekdays?.includes(day)) return null
  if (getCalendarHolidays(settings, date).some(holiday => holiday.school === school || holiday.school === 'Tous')) return null
  const session = sessionForWeekday(schedule, day)
  return Number.isFinite(session.duration) && session.duration > 0 ? session : null
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function calculateMonthlyForecast({ month, today, rows, settings, schools }) {
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = new Date(year, monthNumber, 0).getDate()
  const monthDates = Array.from({ length: lastDay }, (_, index) => new Date(year, monthNumber - 1, index + 1))
  const monthRows = rows.filter(row => row.date.startsWith(month))
  const monthHolidays = [...moroccoFixedHolidays(year), ...settings.holidays]
    .filter(holiday => holidayIntersectsMonth(holiday, month))

  return Object.entries(schools).map(([name, school]) => {
    const schedule = settings.schools[name] || defaultForecastSettings.schools[name]
    const schoolRows = monthRows.filter(row => row.school === name)
    const actualHours = schoolRows.reduce((sum, row) => sum + Number(row.duration || 0), 0)
    const actualAmount = schoolRows.reduce((sum, row) => sum + attendanceFeeCents(row.duration || 0, school.rate), 0) / 100
    const actualDays = new Set(schoolRows.map(row => row.date))
    const schoolHolidays = monthHolidays.filter(holiday => holiday.school === name || holiday.school === 'Tous')
    const workDates = monthDates.filter(date => {
      if (!schedule.weekdays.includes(date.getDay())) return false
      const key = dateKey(date)
      return !schoolHolidays.some(holiday => holiday.date <= key && key <= holidayEndDate(holiday))
    })
    const expectedDates = workDates.filter(date => dateKey(date) >= today && !actualDays.has(dateKey(date)))
    const expectedDays = expectedDates.length
    const expectedHours = expectedDates.reduce((sum, date) => sum + sessionForWeekday(schedule, date.getDay()).duration, 0)

    return {
      name,
      rate: school.rate,
      workDays: workDates.length,
      actualDays: workDates.filter(date => actualDays.has(dateKey(date))).length,
      expectedDays,
      actualHours,
      expectedHours,
      actualAmount,
      projectedAmount: expectedHours * school.rate,
      totalAmount: actualAmount + expectedHours * school.rate,
      schedule,
    }
  })
}

export { weekdayIds, weekdayLabels }
