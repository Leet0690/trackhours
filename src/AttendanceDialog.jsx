import { useEffect, useRef, useState } from 'react'
import { Check, Clock3, Plus, X } from 'lucide-react'
import { attendanceFeeCents } from './attendance.js'
import { getScheduledSlots } from './forecast.js'
import TimeSlotsEditor from './TimeSlotsEditor.jsx'
import { normalizeTimeSlots, timeSlotsDuration } from './time-slots.js'
import './attendance-ui.css'

const quickDurations = ['1.5', '3']
const emptySlot = { start: '', end: '' }

export default function AttendanceDialog({ draft, settings, schools, today, money, hoursLabel, onClose, onSave }) {
  const { row } = draft
  const dialogRef = useRef(null)
  const [school, setSchool] = useState(draft.school)
  const [date, setDate] = useState(draft.date)
  const [eveningClass, setEveningClass] = useState(row?.eveningClass === true)
  const [duration, setDuration] = useState(String(row?.duration ?? '1.5'))
  const [slots, setSlots] = useState(() => row
    ? normalizeTimeSlots(row.slots) ?? []
    : getScheduledSlots(settings, draft.school, draft.date))
  const [mode, setMode] = useState(() => slots.length ? 'slots' : quickDurations.includes(duration) ? duration : 'custom')
  const [manual, setManual] = useState(Boolean(row))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const suggested = getScheduledSlots(settings, school, date, eveningClass)
  const hours = mode === 'slots' ? timeSlotsDuration(slots) : Number(duration)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function updateContext(nextSchool, nextDate) {
    setSchool(nextSchool)
    setDate(nextDate)
    setError('')
    if (manual) return
    const next = getScheduledSlots(settings, nextSchool, nextDate, eveningClass)
    setSlots(next)
    setMode(next.length ? 'slots' : '1.5')
    setDuration('1.5')
  }

  function changeEveningClass(next) {
    setEveningClass(next)
    setError('')
    if (manual) return
    const nextSlots = getScheduledSlots(settings, school, date, next)
    if (!nextSlots.length && !(eveningClass && suggested.length)) return
    setSlots(nextSlots)
    setMode(nextSlots.length ? 'slots' : '1.5')
    setDuration('1.5')
  }

  function chooseMode(next) {
    setManual(true)
    setMode(next)
    setError('')
    if (quickDurations.includes(next)) setDuration(next)
    if (next === 'slots' && !slots.length) setSlots(suggested.length ? suggested : [emptySlot])
  }

  function useSuggested() {
    setManual(true)
    setMode('slots')
    setSlots(suggested)
    setError('')
  }

  function close() {
    if (!saving) onClose()
  }

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
      setError(mode === 'slots'
        ? 'Renseignez au moins un créneau valide. Les créneaux ne peuvent pas se chevaucher.'
        : 'Saisissez une durée supérieure à 0 et inférieure ou égale à 24 heures.')
      return
    }

    const item = { id: row?.id ?? crypto.randomUUID(), school, date, duration: hours }
    if (mode === 'slots') item.slots = normalizeTimeSlots(slots)
    if (eveningClass) item.eveningClass = true
    setSaving(true)
    setError('')
    try {
      await onSave(item, Boolean(row))
      onClose()
    } catch {
      setError('Enregistrement impossible. Vérifiez votre connexion, puis réessayez.')
    } finally {
      setSaving(false)
    }
  }

  return <dialog ref={dialogRef} className="modal attendance-dialog" aria-labelledby="attendance-dialog-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <form onSubmit={submit}>
      <div className="modal-head">
        <h2 id="attendance-dialog-title">{row ? 'Modifier la présence' : 'Ajouter une présence'}</h2>
        <button type="button" className="close-button" aria-label="Fermer" onClick={close} disabled={saving}><X size={19} /></button>
      </div>
      <span className="form-label">Établissement</span>
      <div className="school-choice" role="group" aria-label="Établissement de la présence">
        {Object.entries(schools).map(([name, info]) => <button
          type="button" key={name} className={school === name ? 'choice selected' : 'choice'} aria-pressed={school === name}
          onClick={() => updateContext(name, date)} disabled={saving}
        >
          <span className="school-icon" style={{ background: info.soft, color: info.color }} aria-hidden="true">{name.slice(0, 2)}</span>
          <span><b>{name}</b><small>{info.rate} DH / heure</small></span>
          {school === name && <Check size={17} aria-hidden="true" />}
        </button>)}
      </div>
      <label className="form-label" htmlFor="date">Date de présence</label>
      <input className="form-input" id="date" type="date" required max={today} value={date}
        onChange={event => updateContext(school, event.target.value)} disabled={saving} />
      <label className="attendance-evening-field">
        <input type="checkbox" checked={eveningClass} onChange={event => changeEveningClass(event.target.checked)} disabled={saving} />
        <span>Cours du soir</span>
      </label>
      <span className="form-label">Durée ou horaires</span>
      <div className="duration-choices attendance-duration-choices">
        {[
          ...quickDurations.map(value => ({ value, label: hoursLabel(Number(value)) })),
          { value: 'custom', label: 'Autre durée' },
          { value: 'slots', label: 'Horaires' },
        ].map(({ value, label }) => <button type="button" key={value}
          className={mode === value ? 'duration-choice selected' : 'duration-choice'} aria-pressed={mode === value}
          onClick={() => chooseMode(value)} disabled={saving}>
          {quickDurations.includes(value) && <Clock3 size={15} aria-hidden="true" />} {label}
        </button>)}
      </div>
      {suggested.length > 0 && <button type="button" className="attendance-suggestion" onClick={useSuggested} disabled={saving}>
        Utiliser les horaires habituels
      </button>}
      {mode === 'slots' && <TimeSlotsEditor
        slots={slots}
        disabled={saving}
        onChange={next => { setSlots(next); setManual(true); setError('') }}
      />}
      {mode === 'custom' && <label className="custom-duration attendance-custom-duration">
        <input className="form-input" type="number" aria-label="Durée en heures" min="0" max="24" step="any"
          required placeholder="Ex. 2,5" value={duration} onChange={event => { setDuration(event.target.value); setError('') }} disabled={saving} />
        <span aria-hidden="true">heures</span>
      </label>}
      <div className="fee-preview">
        <span>Honoraires estimés · {hoursLabel(hours || 0)}</span>
        <b>{money(attendanceFeeCents(hours || 0, schools[school].rate) / 100)}</b>
      </div>
      {error && <p className="attendance-form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="cancel-button" onClick={close} disabled={saving}>Annuler</button>
        <button className="primary-button" type="submit" disabled={saving}>
          {saving ? 'Enregistrement…' : row ? 'Enregistrer' : <><Plus size={17} aria-hidden="true" /> Ajouter la présence</>}
        </button>
      </div>
    </form>
  </dialog>
}
