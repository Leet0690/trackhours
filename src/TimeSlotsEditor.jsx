import { useId } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { formatTimeSlots } from './time-slots.js'
import './time-slots.css'

export default function TimeSlotsEditor({
  slots = [], onChange, disabled = false, readOnly = false, error, id, label = 'Créneaux horaires',
}) {
  const generatedId = useId()
  const editorId = id ?? generatedId
  const errorId = error ? `${editorId}-error` : undefined

  function changeTime(index, field, value) {
    onChange(slots.map((slot, position) => position === index ? { ...slot, [field]: value } : slot))
  }

  return <fieldset className="time-slots-editor" disabled={disabled} aria-describedby={errorId}>
    {label && <legend>{label}</legend>}
    {readOnly ? <p className="time-slots-summary">{formatTimeSlots(slots) || 'Aucun créneau horaire renseigné.'}</p> : <>
      {slots.map(({ start, end }, index) => <div className="time-slot-row" key={index}>
        <label>
          <span>Début</span>
          <input
            className="form-input"
            type="time"
            aria-label={`Début du créneau ${index + 1}`}
            value={start}
            onChange={event => changeTime(index, 'start', event.target.value)}
          />
        </label>
        <label>
          <span>Fin</span>
          <input
            className="form-input"
            type="time"
            aria-label={`Fin du créneau ${index + 1}`}
            value={end}
            onChange={event => changeTime(index, 'end', event.target.value)}
          />
        </label>
        <button
          type="button"
          className="time-slot-remove"
          aria-label={`Supprimer le créneau ${index + 1}`}
          onClick={() => onChange(slots.filter((_, position) => position !== index))}
        ><Trash2 size={15} aria-hidden="true" /></button>
      </div>)}
      <button
        type="button"
        className="cancel-button time-slot-add"
        onClick={() => onChange([...slots, { start: '', end: '' }])}
      ><Plus size={14} aria-hidden="true" /> Ajouter un créneau</button>
    </>}
    {error && <p className="time-slots-error" id={errorId} role="alert">{error}</p>}
  </fieldset>
}
