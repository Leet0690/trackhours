import { useMemo, useState } from 'react'
import { CalendarDays, CalendarOff, Clock3, Moon, Plus, Sun, Trash2, TrendingUp } from 'lucide-react'
import { calculateMonthlyForecast, defaultForecastSettings, holidayEndDate, holidayIntersectsMonth, moroccoFixedHolidays, weekdayIds, weekdayLabels } from './forecast'
import TimeSlotsEditor from './TimeSlotsEditor'
import { normalizeTimeSlots, timeSlotsDuration } from './time-slots'

const today = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const dateLabel = (value, showYear) => new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: showYear ? 'numeric' : undefined,
})
const emptyHolidayForm = { date: '', endDate: '', name: '', school: 'Tous' }
const invalidEndDate = 'La date de fin doit être égale ou postérieure à la date de début.'
const fullWeekdayLabels = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const decimalHours = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 })

function HolidayDates({ holiday }) {
  const endDate = holidayEndDate(holiday)
  const showYear = holiday.date.slice(0, 4) !== endDate.slice(0, 4)
  const start = <time dateTime={holiday.date}>{dateLabel(holiday.date, showYear)}</time>
  return <span className="holiday-date">
    {holiday.date === endDate ? start : <>
      <span>Du {start}</span>
      <span>au <time dateTime={endDate}>{dateLabel(endDate, showYear)}</time></span>
    </>}
  </span>
}

function WeeklySlotTimes({ slots }) {
  return <span className="weekly-slot-times">
    {slots.map(({ start, end }) => <span className="weekly-slot-interval" key={`${start}-${end}`}>
      <time dateTime={start}>{start}</time>
      <span className="sr-only"> à </span>
      <time dateTime={end}>{end}</time>
    </span>)}
  </span>
}

function WeeklyPlanning({ school, schedule, readOnly, onToggle, onHoursChange }) {
  return <>
    <div className="weekly-planning-row" data-session-type="day" role="group" aria-label={`Séances de jour à ${school}`}>
      <span className="weekly-planning-label"><Sun size={12} aria-hidden="true" /> Jour</span>
      <div className="weekday-picker">
        {weekdayLabels.map((label, index) => {
          const day = weekdayIds[index]
          const selected = schedule.weekdays.includes(day)
          const slots = normalizeTimeSlots(schedule.timeSlotsByDay?.[day]) ?? []
          const hasSlots = slots.length > 0
          const hours = hasSlots ? Number(timeSlotsDuration(slots).toFixed(2)) : schedule.hoursByDay?.[day] ?? 0
          return <div className={selected ? 'weekday-plan selected' : 'weekday-plan'} key={day}>
            <button type="button" className="weekday-chip" aria-pressed={selected} disabled={readOnly}
              onClick={() => onToggle(day)}>{label}</button>
            {selected ? <>
              <label className="weekday-hours">
                <input type="number" min="0" max="24" step={hasSlots ? 'any' : '0.25'} value={hours}
                  aria-label={`${label}, heures prévues à ${school}`} disabled={readOnly || hasSlots}
                  onChange={event => onHoursChange(day, event.target.value)}
                  onBlur={() => { if (hours === '') onHoursChange(day, '0') }} />
                <small>h</small>
              </label>
              {hasSlots && <WeeklySlotTimes slots={slots} />}
            </> : <span className="weekday-off">—</span>}
          </div>
        })}
      </div>
    </div>

    <div className="weekly-planning-row" data-session-type="evening" role="group" aria-label={`Séances du soir à ${school}`}>
      <span className="weekly-planning-label"><Moon size={12} aria-hidden="true" /> Soir</span>
      <ul className="weekly-evening-picker" role="list">
        {weekdayLabels.map((label, index) => {
          const day = weekdayIds[index]
          const slots = normalizeTimeSlots(schedule.eveningSlotsByDay?.[day]?.slots) ?? []
          return <li className={slots.length ? 'weekly-evening-day scheduled' : 'weekly-evening-day'} key={day}>
            <abbr className="weekly-evening-weekday" title={fullWeekdayLabels[index]}>{label}</abbr>
            {slots.length ? <WeeklySlotTimes slots={slots} /> : <span className="weekday-off">—</span>}
          </li>
        })}
      </ul>
    </div>
  </>
}

function WeeklySlotsForm({ savedSlots, startDate, onSave, readOnly }) {
  const [draft, setDraft] = useState(null)
  const [draftStartDate, setDraftStartDate] = useState(null)
  const [error, setError] = useState('')
  const slots = draft ?? savedSlots
  const from = draftStartDate ?? startDate
  const eveningClass = startDate !== undefined
  const duration = timeSlotsDuration(slots)

  function submit(event) {
    event.preventDefault()
    const normalized = normalizeTimeSlots(slots)
    if (!normalized) {
      setError('Renseignez des heures de début et de fin dans l’ordre, sans chevauchement.')
      return
    }
    onSave(normalized, from)
    setDraft(null)
    setDraftStartDate(null)
    setError('')
  }

  return <form onSubmit={submit}>
    {eveningClass && (readOnly ? <p className="time-slots-summary">À partir du {dateLabel(from, true)}</p> : <label>
      <span className="form-label">Date de début</span>
      <input type="date" className="form-input" value={from} min="0001-01-01" max="9999-12-31"
        required={slots.length > 0} onChange={event => setDraftStartDate(event.target.value)} />
    </label>)}
    <TimeSlotsEditor slots={slots} onChange={next => { setDraft(next); setError('') }} readOnly={readOnly} error={error}
      label={eveningClass ? 'Créneaux du soir' : 'Créneaux horaires'} />
    {duration > 0 && <p className="time-slots-summary">{decimalHours.format(duration)} h par jour</p>}
    {!readOnly && (draft !== null || draftStartDate !== null) && <button type="submit" className="primary-button weekly-time-save">
      {eveningClass ? 'Enregistrer les cours du soir' : 'Enregistrer les créneaux'}
    </button>}
  </form>
}

function WeeklyTimeSlots({ school, schedule, onSave, readOnly, eveningClass = false }) {
  const [chosenDay, setChosenDay] = useState(null)
  const slotsOn = day => eveningClass ? schedule.eveningSlotsByDay?.[day]?.slots : schedule.timeSlotsByDay?.[day]
  const withSlots = day => normalizeTimeSlots(slotsOn(day))?.length > 0
  const activeDays = eveningClass ? weekdayIds : weekdayIds.filter(day => schedule.weekdays.includes(day))
  const visibleDays = readOnly ? activeDays.filter(withSlots) : activeDays
  const preferredDay = eveningClass ? visibleDays.find(withSlots) : undefined
  const day = visibleDays.includes(chosenDay) ? chosenDay : preferredDay ?? visibleDays[0]
  const selectorId = `weekly-slots-${school}${eveningClass ? '-evening' : ''}`

  if (readOnly && visibleDays.length === 0) return null

  return <details className="weekly-time-slots">
    <summary>{eveningClass ? 'Cours du soir récurrents' : 'Créneaux récurrents'}</summary>
    {day === undefined ? <p className="time-slots-summary">Activez un jour du planning pour ajouter ses créneaux.</p> : <>
      <label className="form-label" htmlFor={selectorId}>{eveningClass ? 'Jour des cours du soir' : 'Jour des créneaux'}</label>
      <select className="form-input" id={selectorId} value={day} onChange={event => setChosenDay(Number(event.target.value))}>
        {visibleDays.map(weekday => <option value={weekday} key={weekday}>{fullWeekdayLabels[weekdayIds.indexOf(weekday)]}</option>)}
      </select>
      <WeeklySlotsForm
        key={day}
        savedSlots={normalizeTimeSlots(slotsOn(day)) ?? []}
        startDate={eveningClass ? schedule.eveningSlotsByDay?.[day]?.from ?? today() : undefined}
        onSave={(slots, from) => { setChosenDay(day); onSave(day, slots, from) }}
        readOnly={readOnly}
      />
    </>}
  </details>
}

export default function ForecastPage({ rows, month, setMonth, schools, money, settings, onSettingsChange, readOnly = false }) {
  const [holidayForm, setHolidayForm] = useState(emptyHolidayForm)
  const [holidayError, setHolidayError] = useState('')
  const forecast = useMemo(() => calculateMonthlyForecast({ month, today: today(), rows, settings, schools }), [month, rows, settings, schools])
  const nationalHolidays = useMemo(() => moroccoFixedHolidays(Number(month.slice(0, 4))).filter(day => day.date.startsWith(month)), [month])
  const customHolidays = useMemo(() => settings.holidays.filter(day => holidayIntersectsMonth(day, month)), [settings.holidays, month])
  const holidayList = [...nationalHolidays, ...customHolidays].sort((a, b) => a.date.localeCompare(b.date))
  const totals = forecast.reduce((total, school) => ({
    actual: total.actual + school.actualAmount,
    projected: total.projected + school.projectedAmount,
    total: total.total + school.totalAmount,
    days: total.days + school.expectedDays,
  }), { actual: 0, projected: 0, total: 0, days: 0 })

  function updateSchool(name, changes, persist = true) {
    const current = settings.schools[name] || defaultForecastSettings.schools[name]
    onSettingsChange({ ...settings, schools: { ...settings.schools, [name]: { ...current, ...changes } } }, persist)
  }

  function changeHours(name, schedule, day, value) {
    const hours = value === '' ? '' : Math.min(24, Math.max(0, Number(value)))
    updateSchool(name, { hoursByDay: { ...schedule.hoursByDay, [day]: hours } }, hours !== '')
  }

  function changeWeeklySlots(name, schedule, day, slots) {
    const timeSlotsByDay = { ...schedule.timeSlotsByDay }
    if (slots.length) timeSlotsByDay[day] = slots
    else delete timeSlotsByDay[day]
    updateSchool(name, { timeSlotsByDay })
  }

  function changeEveningSlots(name, schedule, day, slots, from) {
    const eveningSlotsByDay = { ...schedule.eveningSlotsByDay }
    if (slots.length) eveningSlotsByDay[day] = { from, slots }
    else delete eveningSlotsByDay[day]
    updateSchool(name, { eveningSlotsByDay })
  }

  function toggleWeekday(name, weekday) {
    const current = settings.schools[name] || defaultForecastSettings.schools[name]
    const selected = current.weekdays.includes(weekday)
    const weekdays = selected
      ? current.weekdays.filter(day => day !== weekday)
      : [...current.weekdays, weekday].sort((a, b) => weekdayIds.indexOf(a) - weekdayIds.indexOf(b))
    const hoursByDay = { ...current.hoursByDay }
    if (!selected && hoursByDay[weekday] === undefined) hoursByDay[weekday] = 1.5
    updateSchool(name, { weekdays, hoursByDay })
  }

  function updateHolidayForm(changes) {
    setHolidayForm(current => ({ ...current, ...changes }))
    setHolidayError('')
  }

  function changeHolidayStart(date) {
    const { date: previousStart, endDate } = holidayForm
    updateHolidayForm({ date, endDate: !endDate || endDate === previousStart ? date : endDate })
  }

  function addHoliday(event) {
    event.preventDefault()
    const { date, endDate, name, school } = holidayForm
    if (!date || !endDate) return
    if (endDate < date) return setHolidayError(invalidEndDate)

    const knownNationalHolidays = moroccoFixedHolidays(Number(date.slice(0, 4)))
    const duplicate = [...knownNationalHolidays, ...settings.holidays].some(day =>
      day.date === date && holidayEndDate(day) === endDate && (day.school === school || day.school === 'Tous')
    )
    if (duplicate) return setHolidayError('Une fermeture couvre déjà ces dates pour cet établissement.')

    const holiday = { date, endDate, name: name.trim() || 'Fermeture de l’établissement', school, id: crypto.randomUUID() }
    onSettingsChange({ ...settings, holidays: [...settings.holidays, holiday] })
    setMonth(date.slice(0, 7))
    setHolidayForm({ ...emptyHolidayForm, school })
    setHolidayError('')
  }

  function removeHoliday(id) {
    onSettingsChange({ ...settings, holidays: settings.holidays.filter(holiday => holiday.id !== id) })
  }

  const monthHeading = new Date(`${month}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })

  return <>
    <section className="page-heading forecast-heading">
      <div><div className="eyebrow"><span className="eyebrow-line" /> PRÉVISION MENSUELLE</div><h1>Prévision des honoraires</h1><p>Estimez les revenus selon le calendrier de chaque école.</p></div>
      <label className="forecast-month"><CalendarDays size={17} /><span>{monthHeading}</span><input type="month" aria-label="Mois à prévoir" value={month} onChange={event => event.target.value && setMonth(event.target.value)} /></label>
    </section>

    <section className="forecast-summary panel">
      <div className="forecast-summary-intro"><span className="forecast-summary-icon"><TrendingUp size={18} /></span><div><span className="stat-label">REVENU ESTIMÉ EN {monthHeading.toUpperCase()}</span><strong>{money(totals.total)}</strong><small>Revenu déjà enregistré + jours de travail à venir</small></div></div>
      <div className="forecast-summary-metrics"><div><span>Déjà enregistré</span><b>{money(totals.actual)}</b></div><div><span>Jours de travail à venir</span><b>{totals.days}</b></div><div><span>Revenu prévisionnel restant</span><b>{money(totals.projected)}</b></div></div>
    </section>

    <section className="forecast-school-grid">
      {forecast.map(item => {
        const info = schools[item.name]
        const schedule = settings.schools[item.name] || defaultForecastSettings.schools[item.name]
        return <article className="panel forecast-school-card" key={item.name}>
          <div className="forecast-school-title"><span className="school-icon" style={{ background: info.soft, color: info.color }}>{item.name.slice(0, 2)}</span><div><h2>{item.name}</h2><span>{item.rate} DH / heure</span></div><div className="forecast-total">{money(item.totalAmount)}<small>estimés</small></div></div>
          <div className="forecast-breakdown">
            <div><span>Jours travaillés prévus</span><b>{item.workDays}</b></div>
            <div><span>Jours à venir comptés</span><b>{item.expectedDays}</b></div>
            <div><span>Honoraires enregistrés</span><b>{money(item.actualAmount)}</b></div>
            {item.plannedEveningSessions > 0 && <div>
              <span>Dont cours du soir à venir</span>
              <b>{money(item.projectedEveningAmount)}</b>
              <span>{item.expectedEveningSessions} séance{item.expectedEveningSessions > 1 ? 's' : ''} · {decimalHours.format(item.expectedEveningHours)} h</span>
            </div>}
          </div>
          <div className="forecast-settings" role="group" aria-label={`Planning hebdomadaire pour ${item.name}`}>
            <div className="forecast-setting-title"><span><Clock3 size={14} /> Planning hebdomadaire</span>{!readOnly && <small>Activez les jours et réglez leurs heures</small>}</div>
            <WeeklyPlanning
              school={item.name}
              schedule={schedule}
              readOnly={readOnly}
              onToggle={day => toggleWeekday(item.name, day)}
              onHoursChange={(day, value) => changeHours(item.name, schedule, day, value)}
            />
            <WeeklyTimeSlots school={item.name} schedule={schedule} onSave={(day, slots) => changeWeeklySlots(item.name, schedule, day, slots)} readOnly={readOnly} />
            <WeeklyTimeSlots school={item.name} schedule={schedule} onSave={(day, slots, from) => changeEveningSlots(item.name, schedule, day, slots, from)} readOnly={readOnly} eveningClass />
          </div>
        </article>
      })}
    </section>

    <section className="panel holiday-panel">
      <div className="holiday-heading"><div><h2>Jours fériés et fermetures</h2><p>Les jours nationaux fixes sont exclus automatiquement.{!readOnly && ' Ajoutez les vacances scolaires, les autres fermetures et les fêtes mobiles.'}</p></div><span className="holiday-icon"><CalendarOff size={17} /></span></div>
      {!readOnly && <form className="holiday-form" onSubmit={addHoliday}>
        <label><span>Date de début</span><input type="date" required value={holidayForm.date} onChange={event => changeHolidayStart(event.target.value)} /></label>
        <label><span>Date de fin</span><input
          type="date"
          required
          min={holidayForm.date || undefined}
          value={holidayForm.endDate}
          onChange={event => updateHolidayForm({ endDate: event.target.value })}
          onInvalid={event => { if (event.currentTarget.validity.rangeUnderflow) setHolidayError(invalidEndDate) }}
          aria-describedby={holidayError ? 'holiday-form-error' : undefined}
        /></label>
        <label><span>Nom (facultatif)</span><input type="text" maxLength="60" placeholder="Ex. vacances scolaires" value={holidayForm.name} onChange={event => updateHolidayForm({ name: event.target.value })} /></label>
        <label><span>Établissement</span><select value={holidayForm.school} onChange={event => updateHolidayForm({ school: event.target.value })}><option value="Tous">Les deux écoles</option>{Object.keys(schools).map(name => <option key={name}>{name}</option>)}</select></label>
        <button className="holiday-add" type="submit"><Plus size={16} /> Ajouter</button>
        {holidayError && <p id="holiday-form-error" className="holiday-form-error" role="alert">{holidayError}</p>}
      </form>}
      <div className="holiday-list-title">Jours non travaillés en {monthHeading}</div>
      {holidayList.length ? <div className="holiday-list">{holidayList.map((holiday, index) => <div className="holiday-row" key={holiday.id || `${holiday.date}-${holiday.name}-${index}`}>
        <HolidayDates holiday={holiday} />
        <span className="holiday-name">{holiday.name}{holiday.national && <small>Jour férié national</small>}</span>
        <span className="holiday-school">{holiday.school === 'Tous' ? 'Les deux écoles' : holiday.school}</span>
        {holiday.national ? <span className="holiday-auto">Automatique</span> : !readOnly && <button type="button" className="holiday-remove" title="Supprimer cette fermeture" aria-label={`Supprimer ${holiday.name}`} onClick={() => removeHoliday(holiday.id)}><Trash2 size={15} /></button>}
      </div>)}</div> : <div className="holiday-empty">Aucun jour férié mobile ou fermeture ajouté pour ce mois.</div>}
    </section>

    <p className="forecast-note">La prévision utilise les présences enregistrées, les jours sélectionnés, les jours fériés et vos heures prévues par journée. Vérifiez les fêtes mobiles et les calendriers propres à chaque école.</p>
  </>
}
