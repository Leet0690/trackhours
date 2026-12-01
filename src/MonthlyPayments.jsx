import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronDown, X } from 'lucide-react'
import './monthly-payments.css'

function parseAmount(value) {
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(value.trim())
  if (!match) return null
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

function amountForInput(cents) {
  const whole = Math.floor(cents / 100)
  const decimal = cents % 100
  return decimal ? `${whole},${String(decimal).padStart(2, '0')}` : String(whole)
}

function today() {
  const date = new Date()
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(number => String(number).padStart(2, '0')).join('-')
}

const paymentDateLabel = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' })

function PaymentAmounts({ due, received, money }) {
  return <dl className="monthly-payment-amounts">
    <div><dt>Dû</dt><dd>{money(due / 100)}</dd></div>
    <div><dt>Reçu</dt><dd>{money(received / 100)}</dd></div>
    <div><dt>Reste à recevoir</dt><dd>{money(Math.max(0, due - received) / 100)}</dd></div>
  </dl>
}

function PaymentHistory({ schools, payments, entries, status, money }) {
  const entryTotals = {}
  for (const { school, cents } of entries) entryTotals[school] = (entryTotals[school] ?? 0) + cents

  const undated = Object.keys(schools).map(school => ({
    school,
    cents: (payments[school] ?? 0) - (entryTotals[school] ?? 0),
  })).filter(({ cents }) => cents !== 0)
  const rows = entries.slice().reverse().sort((a, b) => b.date.localeCompare(a.date))

  return <details className="monthly-payment-history">
    <summary>Historique des versements</summary>
    {status === 'loading' && <p className="monthly-payment-notice" role="status">Chargement de l’historique…</p>}
    {status === 'error' && <p className="monthly-payment-notice monthly-payment-error" role="alert">Impossible de charger l’historique des versements.</p>}
    {status === 'ready' && rows.length === 0 && undated.length === 0 && <p className="monthly-payment-notice">Aucun versement enregistré pour ce mois.</p>}
    {status === 'ready' && (rows.length > 0 || undated.length > 0) && <ul className="payment-history-list">
      {rows.map(({ id, school, date, reference, kind, cents }) => <li key={id} className="payment-history-item">
        <div>
          <strong>{school} · {kind === 'correction' ? 'Correction' : 'Versement'}</strong>
          <time dateTime={date}>{paymentDateLabel.format(new Date(`${date}T12:00:00Z`))}</time>
          {reference && <span className="payment-history-reference">Réf. {reference}</span>}
        </div>
        <strong>{kind === 'correction' && cents > 0 ? '+' : ''}{money(cents / 100)}</strong>
      </li>)}
      {undated.map(({ school, cents }) => <li key={school} className="payment-history-item">
        <div>
          <strong>{school} · {cents > 0 ? 'Montant déjà enregistré' : 'Ajustement sans détail'}</strong>
          <span>Sans date renseignée</span>
        </div>
        <strong>{money(cents / 100)}</strong>
      </li>)}
    </ul>}
  </details>
}

function PaymentDialog({ school, month, monthLabel, due, received, money, onClose, onSave }) {
  const dialogRef = useRef(null)
  const initialCorrection = received >= due
  const [correcting, setCorrecting] = useState(initialCorrection)
  const [amount, setAmount] = useState(() => initialCorrection ? amountForInput(received) : '')
  const [date, setDate] = useState(today)
  const [reference, setReference] = useState('')
  const [expectedReceived, setExpectedReceived] = useState(received)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const remaining = Math.max(0, due - received)
  const fullPayment = !correcting && amount.trim() === ''

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function close() {
    if (!saving) onClose()
  }

  function changePaymentMode() {
    setAmount(correcting ? '' : amountForInput(received))
    setDate(today())
    setReference('')
    setCorrecting(!correcting)
    setExpectedReceived(received)
    setError('')
  }

  async function submit(event) {
    event.preventDefault()
    if (saving) return

    if (received !== expectedReceived) {
      setExpectedReceived(received)
      if (correcting) setAmount(amountForInput(received))
      setError('Le total reçu a changé. Vérifiez les montants affichés, puis réessayez.')
      return
    }

    const cents = fullPayment ? remaining : parseAmount(amount)
    if (cents === null) {
      setError('Saisissez un montant en dirhams avec au plus deux décimales.')
      return
    }
    if (!correcting && (cents <= 0 || cents > remaining)) {
      setError(`Saisissez un montant supérieur à 0 DH et inférieur ou égal à ${money(remaining / 100)}.`)
      return
    }
    if (correcting && cents > Math.max(due, received)) {
      setError(`Saisissez un total inférieur ou égal à ${money(Math.max(due, received) / 100)}.`)
      return
    }

    const total = correcting ? cents : received + cents
    if (total === received) {
      onClose()
      return
    }

    setSaving(true)
    setError('')
    try {
      await onSave(school, expectedReceived, total, {
        date,
        reference: reference.trim(),
        kind: correcting ? 'correction' : 'payment',
      })
      onClose()
    } catch (failure) {
      setError(failure?.code === 'app/payment-changed'
        ? 'Le total reçu a changé. Vérifiez les montants affichés, puis réessayez.'
        : 'Impossible d’enregistrer le paiement. Vérifiez votre connexion, puis réessayez.')
    } finally {
      setSaving(false)
    }
  }

  return <dialog
    className="modal monthly-payment-dialog"
    ref={dialogRef}
    aria-labelledby="monthly-payment-dialog-title"
    onCancel={event => { event.preventDefault(); close() }}
  >
    <div className="modal-head">
      <div>
        <p className="monthly-payment-context">{school} · {monthLabel(month)}</p>
        <h2 id="monthly-payment-dialog-title">{correcting ? 'Corriger le paiement' : 'Enregistrer un paiement'}</h2>
      </div>
      <button type="button" className="close-button" aria-label="Fermer" onClick={close} disabled={saving}>
        <X size={18} aria-hidden="true" />
      </button>
    </div>
    <PaymentAmounts due={due} received={received} money={money} />
    <form onSubmit={submit}>
      <label className="form-label" htmlFor="monthly-payment-input">{correcting ? 'Total reçu (DH)' : 'Montant reçu (DH)'}</label>
      <input
        id="monthly-payment-input"
        className="form-input"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        onChange={event => { setAmount(event.target.value); setError('') }}
        aria-describedby={error ? 'monthly-payment-hint monthly-payment-error' : 'monthly-payment-hint'}
        disabled={saving}
      />
      <p className="monthly-payment-hint" id="monthly-payment-hint">{correcting
        ? 'Indiquez le total reçu pour les honoraires de ce mois.'
        : 'Pour un paiement partiel, indiquez le montant de ce versement. Pour solder le mois, laissez le champ vide.'}</p>
      <div className="monthly-payment-details">
        <div>
          <label className="form-label" htmlFor="monthly-payment-date">{correcting ? 'Date de correction' : 'Date de réception'}</label>
          <input id="monthly-payment-date" className="form-input" type="date" value={date} max={today()} required
            onChange={event => setDate(event.target.value)} disabled={saving} />
        </div>
        <div>
          <label className="form-label" htmlFor="monthly-payment-reference">Référence (facultative)</label>
          <input id="monthly-payment-reference" className="form-input" type="text" value={reference} maxLength={120}
            onChange={event => setReference(event.target.value)} disabled={saving} />
        </div>
      </div>
      {error && <p role="alert" id="monthly-payment-error" className="monthly-payment-error">{error}</p>}
      <div className="modal-actions monthly-payment-dialog-actions">
        {received > 0 && remaining > 0 && <button
          type="button"
          className="monthly-payment-switch"
          onClick={changePaymentMode}
          disabled={saving}
        >{correcting ? 'Enregistrer un versement' : 'Corriger le total reçu'}</button>}
        <button type="submit" className="primary-button" disabled={saving || (!correcting && remaining === 0)}>
          {saving ? 'Enregistrement…' : correcting ? 'Enregistrer la correction' : fullPayment ? 'Tout marquer payé' : 'Enregistrer le paiement'}
        </button>
      </div>
    </form>
  </dialog>
}

export default function MonthlyPayments({
  schools, totals, payments, status, history = [], historyStatus = 'loading',
  canEdit, month, setMonth, monthLabel, money, onSave,
}) {
  const [selectedSchool, setSelectedSchool] = useState(null)
  const schoolPayments = Object.entries(schools).map(([name, school]) => ({
    name,
    school,
    due: Math.max(0, Math.round(totals[name].amount * 100)),
    received: payments[name] ?? 0,
  }))
  const selected = schoolPayments.find(({ name }) => name === selectedSchool)

  return <section className="panel monthly-payments" aria-labelledby="monthly-payments-title">
    <header className="panel-heading monthly-payment-heading">
      <h2 id="monthly-payments-title">Paiements des honoraires</h2>
      <label className="filter-control monthly-payment-month">
        <CalendarDays size={14} aria-hidden="true" />
        <span className="month-text">{monthLabel(month)}</span>
        <ChevronDown size={12} aria-hidden="true" />
        <input type="month" aria-label="Mois des paiements" value={month} onChange={event => {
          if (!event.target.value) return
          setSelectedSchool(null)
          setMonth(event.target.value)
        }} />
      </label>
    </header>
    {status === 'loading' && <p className="monthly-payment-notice" role="status">Chargement des paiements…</p>}
    {status === 'error' && <p className="monthly-payment-notice monthly-payment-error" role="alert">Impossible de charger les paiements. Actualisez la page pour réessayer.</p>}
    {status === 'ready' && schoolPayments.map(({ name, school, due, received }) => {
      const hasBalance = due > received
      const state = hasBalance ? (received > 0 ? 'partial' : 'unpaid') : (received > 0 ? 'paid' : 'empty')
      const stateLabel = { partial: 'Paiement partiel', unpaid: 'À recevoir', paid: 'Payé', empty: 'Aucun honoraire' }[state]
      return <div className="monthly-payment-row" key={name}>
        <div className="monthly-payment-school">
          <span className="school-icon" style={{ background: school.soft, color: school.color }} aria-hidden="true">{name.slice(0, 2)}</span>
          <div>
            <h3>{name}</h3>
            <span className="monthly-payment-state" data-state={state}>{stateLabel}</span>
          </div>
        </div>
        <PaymentAmounts due={due} received={received} money={money} />
        {canEdit && (hasBalance || received > 0) && <button
          type="button"
          className={hasBalance ? 'primary-button monthly-payment-action' : 'cancel-button monthly-payment-action'}
          aria-label={`${hasBalance ? 'Payé' : 'Corriger'} · ${name}`}
          onClick={() => setSelectedSchool(name)}
        >
          {hasBalance && <Check size={13} aria-hidden="true" />}
          {hasBalance ? 'Payé' : 'Corriger'}
        </button>}
      </div>
    })}
    {status === 'ready' && <PaymentHistory schools={schools} payments={payments} entries={history} status={historyStatus} money={money} />}
    {selected && canEdit && status === 'ready' && <PaymentDialog
      key={`${month}-${selected.name}`}
      school={selected.name}
      month={month}
      monthLabel={monthLabel}
      due={selected.due}
      received={selected.received}
      money={money}
      onClose={() => setSelectedSchool(null)}
      onSave={onSave}
    />}
  </section>
}
