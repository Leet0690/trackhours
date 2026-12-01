import { useMemo } from 'react'
import { ChevronRight } from 'lucide-react'
import { attendanceFeeCents } from './attendance'
import './monthly-payments.css'

function calculateBalances(rows, schools, paymentsByMonth) {
  const months = new Map()
  for (const row of rows) {
    const school = schools[row.school]
    if (!school) continue
    const cents = attendanceFeeCents(row.duration, school.rate)
    if (!Number.isSafeInteger(cents) || cents <= 0) continue

    const month = row.date.slice(0, 7)
    if (!months.has(month)) months.set(month, new Map())
    const counts = months.get(month)
    counts.set(row.school, (counts.get(row.school) ?? 0) + cents)
  }

  const bySchool = new Map(Object.keys(schools).map(name => [name, 0]))
  const outstandingMonths = []
  for (const [month, amounts] of months) {
    const balances = [...bySchool.keys()].map(name => ({
      name,
      cents: (amounts.get(name) ?? 0) - (paymentsByMonth[month]?.[name] ?? 0),
    })).filter(({ cents }) => cents > 0)
    if (!balances.length) continue

    for (const { name, cents } of balances) bySchool.set(name, bySchool.get(name) + cents)
    outstandingMonths.push({ month, balances })
  }
  outstandingMonths.sort((a, b) => a.month.localeCompare(b.month))
  return { bySchool, outstandingMonths }
}

export default function OutstandingBalances({
  rows, schools, paymentsByMonth, status, monthLabel, money, onSelectMonth,
}) {
  const { bySchool, outstandingMonths } = useMemo(
    () => calculateBalances(rows, schools, paymentsByMonth),
    [rows, schools, paymentsByMonth],
  )

  return <section className="panel outstanding-balances" aria-labelledby="outstanding-balances-title">
    <header className="panel-heading monthly-payment-heading">
      <h2 id="outstanding-balances-title">Soldes à recevoir</h2>
    </header>
    {status === 'loading' && <p className="monthly-payment-notice" role="status">Chargement des soldes…</p>}
    {status === 'error' && <p className="monthly-payment-notice monthly-payment-error" role="alert">Impossible de charger les soldes. Actualisez la page pour réessayer.</p>}
    {status === 'ready' && <>
      <dl className="outstanding-school-totals">
        {[...bySchool].map(([name, cents]) => <div key={name}>
          <dt>{name}</dt>
          <dd>{money(cents / 100)}</dd>
        </div>)}
      </dl>
      {!outstandingMonths.length && <p className="monthly-payment-notice">Aucun solde à recevoir.</p>}
      {!!outstandingMonths.length && <ul className="outstanding-months">
        {outstandingMonths.map(({ month, balances }) => <li key={month}>
          <strong className="outstanding-month-label">{monthLabel(month)}</strong>
          <dl className="outstanding-month-amounts">
            {balances.map(({ name, cents }) => <div key={name}>
              <dt>{name}</dt>
              <dd>{money(cents / 100)}</dd>
            </div>)}
          </dl>
          <button type="button" className="cancel-button outstanding-month-action"
            aria-label={`Voir les paiements de ${monthLabel(month)}`}
            onClick={() => onSelectMonth(month)}>
            Voir le mois <ChevronRight size={13} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </>}
  </section>
}
