import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CalendarOff, Check, ChevronLeft, ChevronRight, Clock3, Moon, Pencil } from 'lucide-react'
import { getCalendarHolidays, getScheduledSession } from './forecast'
import { formatTimeSlots } from './time-slots'
import './work-calendar.css'

const weekdays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' })
const hoursFormatter = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 })
const dayKey = date => date.toISOString().slice(0, 10)
const toDate = key => new Date(`${key}T12:00:00Z`)
const sessionKey = ({ date, school, eveningClass }) => `${date}-${school}-${eveningClass === true ? 'soir' : 'jour'}`
const keyboardDays = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

function calendarCells(month, rows, settings, schools) {
  const start = toDate(`${month}-01`)
  const end = toDate(`${month}-01`)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  const precedingDays = (start.getUTCDay() + 6) % 7
  const rowsByDay = new Map()
  for (const row of rows) {
    if (row.date.slice(0, 7) !== month) continue
    const dayRows = rowsByDay.get(row.date) ?? []
    dayRows.push(row)
    rowsByDay.set(row.date, dayRows)
  }

  const days = Array.from({ length: end.getUTCDate() }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`
    const actual = rowsByDay.get(date) ?? []
    const confirmed = [...new Map(actual.map(row => [sessionKey(row), row])).values()]
    const planned = Object.keys(schools).flatMap(school => {
      const evening = getScheduledSession(settings, school, date, true)
      const day = getScheduledSession(settings, school, date)
      return [[day, false], [evening, true]].flatMap(([session, eveningClass]) => {
        if (!session) return []
        if (actual.some(row => row.school === school && (!evening || (row.eveningClass === true) === eveningClass))) return []
        return [{ ...session, school, date, eveningClass, hasEveningPlan: Boolean(evening) }]
      })
    })

    return { date, number: index + 1, actual, confirmed, planned, holidays: getCalendarHolidays(settings, date) }
  })
  const followingDays = (7 - ((precedingDays + days.length) % 7)) % 7
  return [...Array(precedingDays).fill(null), ...days, ...Array(followingDays).fill(null)]
}

function dayLabel(day) {
  const descriptions = [
    ...day.confirmed.map(({ school, eveningClass }) => `${school}, ${eveningClass === true ? 'cours du soir confirmé' : 'présence confirmée'}`),
    ...day.planned.map(({ school, eveningClass }) => `${school}, ${eveningClass ? 'cours du soir prévu' : 'séance prévue'}`),
    ...day.holidays.map(({ name }) => name),
  ]
  return [dateFormatter.format(toDate(day.date)), ...descriptions].join(' · ')
}

function DayMarkers({ day }) {
  return <span className="work-calendar-markers" aria-hidden="true">
    {[...day.confirmed.map(session => ({ session, recorded: true })), ...day.planned.map(session => ({ session, recorded: false }))]
      .map(({ session, recorded }) => {
        const evening = session.eveningClass === true
        const MarkerIcon = evening ? Moon : recorded ? Check : Clock3
        return <span key={sessionKey(session)} className="work-calendar-marker" data-kind={recorded ? 'worked' : 'planned'}>
          <MarkerIcon size={10} /><span>{session.school}{evening ? ' soir' : ''}</span>
        </span>
      })}
    {day.holidays.length > 0 && <span className="work-calendar-marker" data-kind="holiday">
      <CalendarOff size={10} /><span>Fermeture</span>
    </span>}
  </span>
}

function CalendarSession({ session, recorded, canEdit, pendingSession, saved, onConfirm, onOpenAttendance }) {
  const [markEvening, setMarkEvening] = useState(false)
  const evening = session.eveningClass === true
  const { school, slots, duration } = session
  const actionLabel = evening ? `${school} · Cours du soir` : school
  const allowEveningChoice = !recorded && canEdit && !saved && !session.hasEveningPlan
  const time = formatTimeSlots(slots)

  return <li className="work-calendar-session" data-kind={recorded ? 'worked' : 'planned'}>
    <div className="work-calendar-session-details">
      <div className="work-calendar-session-title">
        <strong>{school}</strong>
        <span>{recorded ? 'Présence confirmée' : 'Séance prévue'}</span>
      </div>
      <div className="work-calendar-session-hours">
        {time && <span>{time}</span>}
        <span>{hoursFormatter.format(duration)} h</span>
      </div>
      {evening && <span className="attendance-evening-tag">Cours du soir</span>}
      {allowEveningChoice && <label className="attendance-evening-field attendance-evening-calendar">
        <input type="checkbox" aria-label={`Cours du soir · ${school}`} checked={markEvening}
          onChange={event => setMarkEvening(event.target.checked)} disabled={Boolean(pendingSession)} />
        <span>Cours du soir</span>
      </label>}
    </div>
    {canEdit && (recorded ? <button
      type="button"
      className="work-calendar-edit"
      aria-label={`Modifier la présence · ${actionLabel}`}
      onClick={() => onOpenAttendance(session)}
    >
      <Pencil size={14} aria-hidden="true" />
    </button> : <button
      type="button"
      className="primary-button work-calendar-confirm"
      aria-label={`Séance effectuée · ${actionLabel}`}
      disabled={Boolean(pendingSession) || saved}
      onClick={() => onConfirm({ ...session, eveningClass: evening || (allowEveningChoice && markEvening), scheduledEvening: evening })}
    >
      <Check size={14} aria-hidden="true" />
      {saved ? 'Enregistrée' : pendingSession === sessionKey(session) ? 'Enregistrement…' : 'Séance effectuée'}
    </button>)}
  </li>
}

export default function WorkCalendar({ month, setMonth, rows, settings, schools, today, canEdit, onConfirm, onOpenAttendance, monthLabel }) {
  const initialDate = today.slice(0, 7) === month ? today : `${month}-01`
  const [selection, setSelection] = useState(initialDate)
  const [pendingSession, setPendingSession] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const pending = useRef(false)
  const nextFocus = useRef(null)
  const selectedButton = useRef(null)
  const selectedDate = selection.slice(0, 7) === month ? selection : initialDate
  const cells = useMemo(() => calendarCells(month, rows, settings, schools), [month, rows, settings, schools])
  const selected = cells.find(day => day?.date === selectedDate)

  useEffect(() => {
    if (nextFocus.current !== selectedDate) return
    selectedButton.current?.focus()
    nextFocus.current = null
  }, [selectedDate])

  useEffect(() => {
    if (!feedback?.awaitingRow || !rows.some(row => sessionKey(row) === sessionKey(feedback))) return
    setFeedback(current => current === feedback ? { ...current, awaitingRow: false } : current)
  }, [feedback, rows])

  function chooseDate(date, focus = false) {
    if (focus) nextFocus.current = date
    if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7))
    setSelection(date)
  }

  function changeMonth(direction) {
    const date = toDate(`${month}-01`)
    date.setUTCMonth(date.getUTCMonth() + direction)
    chooseDate(dayKey(date))
  }

  function moveFocus(event, date) {
    const offset = keyboardDays[event.key]
    if (offset === undefined) return
    const next = toDate(date)
    next.setUTCDate(next.getUTCDate() + offset)
    if (next.getUTCFullYear() < 1 || next.getUTCFullYear() > 9999) return
    event.preventDefault()
    chooseDate(dayKey(next), true)
  }

  async function confirmSession(session) {
    const { school, date, eveningClass, scheduledEvening, hasEveningPlan } = session
    const key = sessionKey({ date, school, eveningClass: scheduledEvening })
    if (pending.current || !canEdit || date > today || rows.some(row =>
      row.date === date && row.school === school && (!hasEveningPlan || (row.eveningClass === true) === eveningClass)
    )) return
    pending.current = true
    setPendingSession(key)
    setFeedback(null)
    try {
      await onConfirm(session)
      setFeedback({ date, school, eveningClass, key, awaitingRow: true, message: 'Présence enregistrée.' })
    } catch (error) {
      const alreadyRecorded = error.code === 'app/attendance-already'
      setFeedback({
        date,
        school,
        eveningClass,
        key,
        awaitingRow: alreadyRecorded,
        error: !alreadyRecorded,
        message: alreadyRecorded ? 'Cette séance est déjà enregistrée.' : 'Impossible d’enregistrer la séance. Réessayez.',
      })
    } finally {
      pending.current = false
      setPendingSession(null)
    }
  }

  const dayFeedback = feedback?.date === selectedDate ? feedback : null

  return <>
    <section className="page-heading work-calendar-heading">
      <h1>Calendrier mensuel</h1>
      <button type="button" className="cancel-button work-calendar-today" onClick={() => chooseDate(today)}>
        <CalendarDays size={16} aria-hidden="true" /> Aujourd’hui
      </button>
    </section>

    <div className="work-calendar">
      <div className="work-calendar-layout">
        <section className="panel work-calendar-month" aria-labelledby="work-calendar-month">
          <div className="work-calendar-month-heading">
            <button type="button" aria-label="Mois précédent" onClick={() => changeMonth(-1)} disabled={month === '0001-01'}>
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <h2 id="work-calendar-month">{monthLabel(month)}</h2>
            <button type="button" aria-label="Mois suivant" onClick={() => changeMonth(1)} disabled={month === '9999-12'}>
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
          <div className="work-calendar-weekdays" aria-hidden="true">
            {weekdays.map(day => <span key={day}>{day.slice(0, 3)}</span>)}
          </div>
          <p className="sr-only" id="work-calendar-keys">Utilisez les flèches pour changer de jour.</p>
          <div className="work-calendar-days" role="group" aria-labelledby="work-calendar-month" aria-describedby="work-calendar-keys">
            {cells.map((day, index) => day ? <button
              type="button"
              className="work-calendar-day"
              key={day.date}
              ref={day.date === selectedDate ? selectedButton : undefined}
              aria-label={dayLabel(day)}
              aria-pressed={day.date === selectedDate}
              aria-current={day.date === today ? 'date' : undefined}
              aria-controls="work-calendar-day"
              tabIndex={day.date === selectedDate ? 0 : -1}
              onClick={() => chooseDate(day.date)}
              onKeyDown={event => moveFocus(event, day.date)}
            >
              <span className="work-calendar-day-number">{day.number}</span>
              <DayMarkers day={day} />
            </button> : <span className="work-calendar-empty-day" aria-hidden="true" key={`empty-${index}`} />)}
          </div>
          <ul className="work-calendar-legend" aria-label="Légende">
            <li data-kind="worked"><Check size={13} aria-hidden="true" /> Présence confirmée</li>
            <li data-kind="planned"><Clock3 size={13} aria-hidden="true" /> Séance prévue</li>
            <li data-kind="holiday"><CalendarOff size={13} aria-hidden="true" /> Fermeture</li>
            <li><Moon size={13} aria-hidden="true" /> Cours du soir</li>
          </ul>
        </section>

        {selected && <section className="panel work-calendar-day-details" id="work-calendar-day" aria-labelledby="work-calendar-day-title">
          <h2 id="work-calendar-day-title">{dateFormatter.format(toDate(selected.date))}</h2>
          {selected.actual.length > 0 || selected.planned.length > 0 || selected.holidays.length > 0 ? <ul className="work-calendar-sessions">
            {selected.holidays.map(({ id, name, school }, index) => <li
              className="work-calendar-session"
              data-kind="holiday"
              key={id ?? `${name}-${index}`}
            >
              <CalendarOff size={16} aria-hidden="true" />
              <div className="work-calendar-session-title">
                <strong>{name}</strong><span>{school === 'Tous' ? 'Tous les établissements' : school}</span>
              </div>
            </li>)}
            {selected.actual.map(session => <CalendarSession
              key={session.id}
              session={session}
              recorded
              canEdit={canEdit && Boolean(onOpenAttendance)}
              onOpenAttendance={onOpenAttendance}
            />)}
            {selected.planned.map(session => <CalendarSession
              key={sessionKey(session)}
              session={session}
              canEdit={canEdit && session.date <= today}
              pendingSession={pendingSession}
              saved={dayFeedback?.key === sessionKey(session) && dayFeedback.awaitingRow}
              onConfirm={confirmSession}
            />)}
          </ul> : <p className="work-calendar-day-empty">Aucune séance ni fermeture ce jour.</p>}
          {dayFeedback && <p className="work-calendar-feedback" data-error={dayFeedback.error} role={dayFeedback.error ? 'alert' : 'status'}>
            {dayFeedback.message}
          </p>}
        </section>}
      </div>
    </div>
  </>
}
