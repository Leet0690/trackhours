import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight, CalendarDays, CalendarRange, Check, ChevronDown, Clock3, GraduationCap, LayoutDashboard, ListFilter, Menu, MonitorSmartphone, Pencil, Plus, Sparkles, Trash2, TrendingUp, UserRound, Wallet } from 'lucide-react'
import { confirmPlannedAttendance, disablePersonalLink, firebaseReady, getPersonalLink, linkAccount, listDeviceViewers, openPersonalLink, readPairedOwner, rememberPairedOwner, removeAttendance, removeDeviceViewer, resetAccountPassword, saveAttendance, saveForecastSettings, saveMonthlyPayment, signInAccount, signOutAccount, subscribeAccount, subscribeAllMonthlyPayments, subscribeAttendances, subscribeDeviceAccess, subscribeForecastSettings, subscribePaymentHistory } from './firebase'
import AccountDialog from './AccountDialog'
import AttendanceDialog from './AttendanceDialog'
import DevicePairingDialog from './DevicePairingDialog'
import ForecastPage from './ForecastPage'
import MonthlyPayments from './MonthlyPayments'
import OutstandingBalances from './OutstandingBalances'
import ReportActions from './ReportActions'
import WorkCalendar from './WorkCalendar'
import { attendanceFeeCents } from './attendance'
import { buildAttendanceReport } from './attendance-report'
import { defaultForecastSettings, getScheduledSession, hasCustomForecastSettings, normalizeForecastSettings } from './forecast'
import { formatTimeSlots } from './time-slots'
import './forecast.css'
import './forecast-schedule.css'

const schools = { MIAGE: { rate: 75, color: '#366c60', soft: '#e5f0eb' }, ECIG: { rate: 70, color: '#cd8a53', soft: '#f7ecdf' } }
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const money = n => new Intl.NumberFormat('fr-MA', { style: 'currency', currency: 'MAD', maximumFractionDigits: 2 }).format(n).replace('MAD', 'DH')
const hoursLabel = n => `${Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} h`
const dateLabel = s => new Date(`${s}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
const currentMonth = today().slice(0, 7)
const monthLabel = m => new Date(`${m}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
const initials = name => name === 'MIAGE' ? 'MI' : 'EC'
const pages = [
  { id: 'overview', label: 'Vue d’ensemble', icon: LayoutDashboard },
  { id: 'attendance', label: 'Présences', icon: CalendarDays },
  { id: 'calendar', label: 'Calendrier', icon: CalendarRange },
  { id: 'forecast', label: 'Prévisions', icon: TrendingUp },
]

function App() {
  const [account, setAccount] = useState(null)
  const [accountFailed, setAccountFailed] = useState(false)
  const [incomingLink, setIncomingLink] = useState(null)

  useEffect(() => {
    function captureLink() {
      const url = new URL(window.location.href)
      if (!url.hash.startsWith('#partage=')) return
      setIncomingLink(url.hash.slice('#partage='.length))
      url.hash = ''
      window.history.replaceState(window.history.state, '', url)
    }

    captureLink()
    window.addEventListener('hashchange', captureLink)
    return () => window.removeEventListener('hashchange', captureLink)
  }, [])

  useEffect(() => {
    if (!firebaseReady) return
    return subscribeAccount(user => {
      setAccount(user)
      setAccountFailed(false)
    }, () => setAccountFailed(true))
  }, [])

  const handleLink = useCallback(link => {
    setIncomingLink(current => current === link ? null : current)
  }, [])

  return <DeviceWorkspace key={account?.uid}
    account={account}
    accountFailed={accountFailed}
    incomingLink={incomingLink}
    onLinkHandled={handleLink}
  />
}

function DeviceWorkspace({ account, accountFailed, incomingLink, onLinkHandled }) {
  const uid = account?.uid
  const [sharedUid, setSharedUid] = useState(() => readPairedOwner(uid))
  const [verified, setVerified] = useState(false)
  const [pairingNotice, setPairingNotice] = useState('')
  const openingLink = useRef(null)

  useEffect(() => {
    if (!sharedUid) return
    function forgetAccess() {
      rememberPairedOwner(uid, null)
      setSharedUid(null)
      setVerified(false)
      setPairingNotice('L’accès aux données du téléphone a été retiré.')
    }

    return subscribeDeviceAccess(sharedUid, uid, exists => {
      if (exists) setVerified(true)
      else forgetAccess()
    }, error => {
      if (error.code === 'permission-denied') return forgetAccess()
      setVerified(false)
      setPairingNotice('Impossible de vérifier le jumelage. Actualisez la page pour réessayer.')
    })
  }, [sharedUid, uid])

  useEffect(() => {
    if (!uid || incomingLink === null) return
    let active = true
    if (openingLink.current?.value !== incomingLink) {
      openingLink.current = { value: incomingLink, result: openPersonalLink(uid, incomingLink) }
    }

    setPairingNotice('')
    openingLink.current.result.then(owner => {
      if (!active) return
      const sharedOwner = owner === uid ? null : owner
      rememberPairedOwner(uid, sharedOwner)
      setSharedUid(sharedOwner)
      setVerified(Boolean(sharedOwner))
    }).catch(error => {
      if (!active) return
      const invalid = ['permission-denied', 'app/invalid-link'].includes(error.code)
      setPairingNotice(invalid
        ? 'Ce lien privé est invalide ou a été désactivé.'
        : 'Impossible d’ouvrir le lien privé. Vérifiez votre connexion, puis rouvrez le lien.')
    }).finally(() => {
      if (!active) return
      openingLink.current = null
      onLinkHandled(incomingLink)
    })

    return () => { active = false }
  }, [incomingLink, uid, onLinkHandled])

  async function disconnectDevice() {
    await removeDeviceViewer(uid, sharedUid, uid)
    rememberPairedOwner(uid, null)
    setSharedUid(null)
    setPairingNotice('')
    setVerified(false)
  }

  return <Workspace key={sharedUid ? `${sharedUid}:${verified}` : 'personal'}
    account={account}
    accountFailed={accountFailed}
    sharedUid={sharedUid}
    sharedReady={verified}
    pairingNotice={incomingLink !== null
      ? accountFailed ? 'Impossible d’ouvrir le lien privé. Vérifiez votre connexion, puis rouvrez le lien.' : 'Ouverture du lien privé…'
      : pairingNotice}
    onDisconnectDevice={disconnectDevice}
  />
}

function Workspace({ account, accountFailed, sharedUid, sharedReady, pairingNotice, onDisconnectDevice }) {
  const uid = account?.uid
  const dataUid = sharedUid || uid
  const canRead = !firebaseReady || Boolean(uid && (!sharedUid || sharedReady))
  const canEdit = canRead && !sharedUid
  const [rows, setRows] = useState([])
  const [attendanceState, setAttendanceState] = useState('loading')
  const [month, setSelectedMonth] = useState(currentMonth)
  const monthChosen = useRef(false)
  const [filterSchool, setFilterSchool] = useState('Tous les établissements')
  const [attendanceDraft, setAttendanceDraft] = useState(null)
  const [toast, setToast] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [activePage, setActivePage] = useState('overview')
  const [accountOpen, setAccountOpen] = useState(false)
  const [pairingOpen, setPairingOpen] = useState(false)
  const [forecastSettings, setForecastSettings] = useState(defaultForecastSettings)
  const [forecastState, setForecastState] = useState('loading')
  const [paymentsByMonth, setPaymentsByMonth] = useState({})
  const [paymentState, setPaymentState] = useState('loading')
  const [paymentHistory, setPaymentHistory] = useState(null)

  useEffect(() => {
    if (!canRead) return
    return subscribeAttendances(dataUid, values => {
      setRows(values)
      setAttendanceState('ready')
      if (sharedUid && values.length && !monthChosen.current) {
        monthChosen.current = true
        if (!values.some(row => row.date.startsWith(currentMonth))) {
          setSelectedMonth(values[0].date.slice(0, 7))
        }
      }
    }, () => {
      setAttendanceState('error')
      setToast('Impossible de charger les présences.')
    })
  }, [canRead, dataUid, sharedUid])
  useEffect(() => {
    if (!canRead) return
    return subscribeForecastSettings(dataUid, value => {
      setForecastSettings(normalizeForecastSettings(value))
      setForecastState('ready')
    }, () => setForecastState('error'))
  }, [canRead, dataUid])
  useEffect(() => {
    if (!canRead) return
    return subscribeAllMonthlyPayments(dataUid, values => {
      setPaymentsByMonth(values)
      setPaymentState('ready')
    }, () => setPaymentState('error'))
  }, [canRead, dataUid])
  useEffect(() => {
    if (!canRead) return
    return subscribePaymentHistory(dataUid, month, entries => {
      setPaymentHistory({ month, status: 'ready', entries })
    }, () => setPaymentHistory({ month, status: 'error', entries: [] }))
  }, [canRead, dataUid, month])
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 2800); return () => clearTimeout(t) } }, [toast])

  const payments = paymentsByMonth[month] ?? {}
  const paymentStatus = accountFailed ? 'error' : paymentState
  const history = paymentHistory?.month === month ? paymentHistory.entries : []
  const historyStatus = paymentHistory?.month === month ? paymentHistory.status : accountFailed ? 'error' : 'loading'
  const canSignIn = rows.length === 0 && Object.keys(paymentsByMonth).length === 0
    && !history.length && !hasCustomForecastSettings(forecastSettings)
  let accountStatus = 'Mode local'
  if (account) accountStatus = account.isAnonymous ? 'Session anonyme' : 'Compte connecté'
  else if (firebaseReady) accountStatus = accountFailed ? 'Connexion indisponible' : 'Connexion…'

  const monthly = useMemo(() => rows.filter(r => r.date.startsWith(month)), [rows, month])
  const visible = useMemo(() => monthly.filter(r => filterSchool === 'Tous les établissements' || r.school === filterSchool), [monthly, filterSchool])
  const report = useMemo(() => buildAttendanceReport({
    rows: visible, schools, month, monthLabel, filterSchool, money, hoursLabel,
  }), [visible, month, filterSchool])
  const totals = useMemo(() => Object.fromEntries(Object.keys(schools).map(name => {
    const list = monthly.filter(r => r.school === name)
    const hours = list.reduce((sum, r) => sum + Number(r.duration), 0)
    const amount = list.reduce((sum, row) => sum + attendanceFeeCents(row.duration, schools[name].rate), 0) / 100
    return [name, { hours, count: list.length, amount }]
  })), [monthly])
  const grandTotal = totals.MIAGE.amount + totals.ECIG.amount
  const chartData = useMemo(() => Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${month}-01T12:00:00`); d.setMonth(d.getMonth() - (5 - i)); const key = d.toISOString().slice(0, 7)
    const list = rows.filter(r => r.date.startsWith(key))
    const amounts = Object.fromEntries(Object.entries(schools).map(([school, { rate }]) => [
      school, list.filter(row => row.school === school).reduce((sum, row) => sum + attendanceFeeCents(row.duration, rate), 0) / 100,
    ]))
    return { name: d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''), ...amounts }
  }), [rows, month])

  function setMonth(value) {
    if (!/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) return
    monthChosen.current = true
    setSelectedMonth(value)
  }

  function changeForecastSettings(settings, persist = true) {
    if (!canEdit) return
    setForecastSettings(settings)
    if (persist) saveForecastSettings(uid, settings).catch(() => setToast('Impossible d’enregistrer le calendrier prévisionnel.'))
  }

  function goToPage(page) {
    setActivePage(page)
    setMobileMenu(false)
    if (page === 'attendance') {
      setTimeout(() => document.getElementById('history')?.scrollIntoView({ behavior: 'smooth' }), 0)
    } else {
      window.scrollTo({ top: 0 })
    }
  }

  function openNew() {
    if (canEdit) setAttendanceDraft({ school: 'MIAGE', date: today() })
  }

  function openEdit(row) {
    if (canEdit) setAttendanceDraft({ school: row.school, date: row.date, row })
  }

  async function savePresence(item, editing) {
    if (!canEdit) throw new Error('app/read-only')
    await saveAttendance(uid, item)
    setToast(editing ? 'Présence mise à jour.' : 'Présence ajoutée.')
  }

  async function confirmSession({ school, date, eveningClass, scheduledEvening }) {
    const eveningPlan = getScheduledSession(forecastSettings, school, date, true)
    const plan = scheduledEvening ? eveningPlan : getScheduledSession(forecastSettings, school, date)
    if (!canEdit || attendanceState !== 'ready' || forecastState !== 'ready' || !plan || date > today()) {
      throw new Error('app/session-unavailable')
    }
    const item = { id: crypto.randomUUID(), school, date, duration: plan.duration }
    if (plan.slots.length) item.slots = plan.slots
    if (scheduledEvening || (!eveningPlan && eveningClass === true)) item.eveningClass = true
    await confirmPlannedAttendance(uid, item, Boolean(eveningPlan))
  }

  function selectOutstandingMonth(value) {
    setMonth(value)
    document.getElementById('monthly-payments-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  async function deleteRow(row) {
    if (!canEdit) return
    if (!window.confirm(`Supprimer la présence ${row.school} du ${dateLabel(row.date)} (${hoursLabel(row.duration)}) ?`)) return
    try { await removeAttendance(uid, row.id); setToast('Présence supprimée.') } catch { setToast('Suppression impossible.') }
  }

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><GraduationCap size={20} strokeWidth={2.2} /></div><span>heures<span className="brand-dot">.</span></span></div>
      <div className="workspace-label">ESPACE DE TRAVAIL</div>
      <nav>{pages.map(({ id, label, icon: Icon }) => <button type="button" key={id}
        className={`nav-item ${activePage === id ? 'active' : ''}`}
        aria-current={activePage === id ? 'page' : undefined}
        onClick={() => goToPage(id)}>
        <Icon size={18} aria-hidden="true" /><span>{label}</span>
        {id === 'attendance' && <span className="nav-count">{rows.length}</span>}
      </button>)}</nav>
      <div className="sidebar-rule" />
      <div className="workspace-label school-label">ÉTABLISSEMENTS</div>
      {Object.entries(schools).map(([name, data]) => <button className="school-nav" key={name} onClick={() => { setFilterSchool(name); goToPage('attendance') }}><span className="school-icon" style={{ background: data.soft, color: data.color }}>{initials(name)}</span><span>{name}</span><span className="rate-tag">{data.rate} DH</span></button>)}
      <div className="sidebar-bottom"><div className="help-icon"><Sparkles size={17} /></div><div><strong>Un coup de main ?</strong><span>Votre suivi, tout simplement.</span></div><ArrowRight size={16} className="help-arrow" /></div>
    </aside>
    {mobileMenu && <div className="scrim" onClick={() => setMobileMenu(false)} />}
    <main className="main-area">
      <header className="topbar">
        <button className="icon-button mobile-toggle" onClick={() => setMobileMenu(!mobileMenu)} aria-label="Menu"><Menu size={20} /></button>
        <div className="breadcrumb">Espace personnel <span>/</span> <b>{pages.find(page => page.id === activePage).label}</b></div>
        <div className="topbar-right">
          <span className={`sync-indicator ${account && !account.isAnonymous ? 'synced' : ''}`} role="status"><i />{accountStatus}</span>
          {account && <button className="pairing-button" type="button" aria-haspopup="dialog" onClick={() => setPairingOpen(true)}><MonitorSmartphone size={16} /> Jumeler</button>}
          {account && !sharedUid && <button className="account-button" type="button" aria-haspopup="dialog" onClick={() => setAccountOpen(true)}><UserRound size={16} /> Compte</button>}
        </div>
      </header>
      <div className="content">
        {(sharedUid || pairingNotice) && <div className="setup-notice" role="status">
          <div className="notice-icon"><MonitorSmartphone size={16} /></div>
          <div><b>{pairingNotice || (sharedReady ? 'Données du téléphone · Consultation seule' : 'Vérification du jumelage…')}</b></div>
        </div>}
        {sharedUid && !sharedReady ? null : activePage === 'calendar' ? <>
          {forecastState === 'ready' && attendanceState === 'ready'
            ? <WorkCalendar month={month} setMonth={setMonth} rows={rows} settings={forecastSettings}
              schools={schools} today={today()} canEdit={canEdit} onConfirm={confirmSession}
              onOpenAttendance={openEdit} monthLabel={monthLabel} />
            : <p role="status">{accountFailed || forecastState === 'error' || attendanceState === 'error'
              ? 'Impossible de charger le calendrier.'
              : 'Chargement du calendrier…'}</p>}
        </> : activePage === 'forecast' ? <>
          {forecastState === 'ready'
            ? <ForecastPage rows={rows} month={month} setMonth={setMonth} schools={schools} money={money} settings={forecastSettings} onSettingsChange={changeForecastSettings} readOnly={Boolean(sharedUid)} />
            : <p role="status">{accountFailed || forecastState === 'error' ? 'Impossible de charger le calendrier prévisionnel.' : 'Chargement du calendrier prévisionnel…'}</p>}
        </> : <>
        <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> VOTRE ACTIVITÉ</div><h1>Bonjour, bienvenue <span className="wave">✳</span></h1><p>Voici le résumé de vos présences et honoraires.</p></div>{!sharedUid && <button className="primary-button" onClick={openNew} disabled={!canEdit}><Plus size={18} strokeWidth={2.5} /> Ajouter une présence</button>}</section>
        {!firebaseReady && <div className="setup-notice"><div className="notice-icon"><Sparkles size={16} /></div><div><b>Mode local activé</b><span>Configurez Firebase pour synchroniser vos données dans le cloud.</span></div><a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer">Configurer <ArrowRight size={14} /></a></div>}
        <section className="stats-row">
          <div className="stat-card total-card"><div className="stat-top"><span className="stat-label">HONORAIRES DU MOIS</span><span className="stat-icon wallet-icon"><Wallet size={17} /></span></div><div className="stat-value">{money(grandTotal)}</div><div className="stat-foot"><span className="foot-dot green-dot" /> {monthLabel(month)} <span className="muted">· {totals.MIAGE.count + totals.ECIG.count} présences</span></div><div className="total-accent" /></div>
          {Object.entries(schools).map(([name, info]) => <div className="stat-card school-card" key={name}><div className="stat-top"><span className="stat-label">{name}</span><span className="stat-icon" style={{ background: info.soft, color: info.color }}><GraduationCap size={17} /></span></div><div className="school-amount">{money(totals[name].amount)}</div><div className="school-metrics"><span><b>{hoursLabel(totals[name].hours)}</b> travaillées</span><span className="metric-sep" /><span><b>{totals[name].count}</b> présences</span></div><div className="rate-caption">{info.rate} DH <span>/ heure</span></div></div>)}
          <div className="stat-card hours-card"><div className="stat-top"><span className="stat-label">TEMPS TRAVAILLÉ</span><span className="stat-icon clock-icon"><Clock3 size={17} /></span></div><div className="stat-value">{hoursLabel(totals.MIAGE.hours + totals.ECIG.hours)}</div><div className="stat-foot"><span className="muted">Sur {monthLabel(month)}</span></div><div className="hours-progress"><i style={{ width: `${Math.min(100, (totals.MIAGE.hours + totals.ECIG.hours) / 80 * 100)}%` }} /></div></div>
        </section>
        <MonthlyPayments
          key={month}
          schools={schools}
          totals={totals}
          payments={payments}
          status={paymentStatus}
          canEdit={canEdit}
          month={month}
          setMonth={setMonth}
          monthLabel={monthLabel}
          money={money}
          history={history}
          historyStatus={historyStatus}
          onSave={(school, previous, received, details) => saveMonthlyPayment(uid, month, school, previous, received, details)}
        />
        <OutstandingBalances rows={rows} schools={schools} paymentsByMonth={paymentsByMonth}
          status={attendanceState === 'ready' ? paymentStatus : accountFailed || attendanceState === 'error' ? 'error' : 'loading'}
          monthLabel={monthLabel} money={money} onSelectMonth={selectOutstandingMonth} />
        <section className="overview-grid">
          <div className="panel chart-panel"><div className="panel-heading"><div><h2>Évolution des honoraires</h2><p>Suivi mensuel par établissement</p></div><div className="legend"><span><i className="legend-miage" /> MIAGE</span><span><i className="legend-ecig" /> ECIG</span></div></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={6} barCategoryGap="29%"><CartesianGrid vertical={false} stroke="#edf0eb" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#98a19a', fontSize: 11 }} dy={10} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#98a19a', fontSize: 11 }} tickFormatter={v => `${v}`} width={34} /><Tooltip cursor={{ fill: '#f5f6f2' }} formatter={v => [money(v), '']} contentStyle={{ border: '1px solid #edf0eb', borderRadius: 12, fontFamily: 'DM Sans', fontSize: 12 }} /><Bar dataKey="MIAGE" name="MIAGE" fill={schools.MIAGE.color} radius={[5, 5, 0, 0]} maxBarSize={24} /><Bar dataKey="ECIG" name="ECIG" fill={schools.ECIG.color} radius={[5, 5, 0, 0]} maxBarSize={24} /></BarChart></ResponsiveContainer></div></div>
          <div className="panel month-panel"><div className="panel-heading"><div><h2>Ce mois-ci</h2><p>Votre répartition d’activité</p></div><div className="mini-calendar"><CalendarDays size={16} /></div></div><div className="month-total">{hoursLabel(totals.MIAGE.hours + totals.ECIG.hours)}<span>au total</span></div><div className="distribution"><div className="distribution-title"><span>Répartition des heures</span><b>{totals.MIAGE.hours + totals.ECIG.hours ? '100%' : '0%'}</b></div><div className="distribution-bar"><i style={{ width: `${(totals.MIAGE.hours + totals.ECIG.hours) ? totals.MIAGE.hours / (totals.MIAGE.hours + totals.ECIG.hours) * 100 : 0}%` }} /><i style={{ width: `${(totals.MIAGE.hours + totals.ECIG.hours) ? totals.ECIG.hours / (totals.MIAGE.hours + totals.ECIG.hours) * 100 : 0}%` }} /></div>{Object.entries(schools).map(([name, info]) => <div className="breakdown-row" key={name}><span><i style={{ background: info.color }} />{name}</span><b>{hoursLabel(totals[name].hours)}</b></div>)}</div><div className="month-footer"><span>Tarifs horaires fixes</span><b>75 <small>/</small> 70 DH</b></div></div>
        </section>
        <section className="panel history-panel" id="history"><div className="history-header"><div><div className="history-title"><h2>Historique des présences</h2><span className="record-count">{visible.length}</span></div><p>Consultez et gérez vos heures effectuées.</p></div><ReportActions report={report} onStatus={setToast} disabled={attendanceState !== 'ready'} /></div><div className="filters"><label className="filter-control"><CalendarDays size={16} /><span className="month-text">{monthLabel(month)}</span><ChevronDown size={14} /><input type="month" aria-label="Filtrer par mois" value={month} onChange={e => e.target.value && setMonth(e.target.value)} /></label><label className="filter-control"><ListFilter size={16} /><span className="school-filter-text">{filterSchool}</span><select aria-label="Filtrer par établissement" value={filterSchool} onChange={e => setFilterSchool(e.target.value)}><option>Tous les établissements</option><option>MIAGE</option><option>ECIG</option></select><ChevronDown size={14} /></label><span className="filter-result">{visible.length} résultat{visible.length !== 1 ? 's' : ''}</span></div>
          <div className="table-wrap"><table>
            <thead><tr><th>DATE</th><th>ÉTABLISSEMENT</th><th>DURÉE</th><th>TARIF HORAIRE</th><th>HONORAIRES</th>{!sharedUid && <th><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>{visible.length ? visible.map(row => <tr className="attendance-row" key={row.id}>
              <td data-label="Date">
                <span className="date-cell">{dateLabel(row.date)}</span>
                {row.slots?.length > 0 && <span className="attendance-time">{formatTimeSlots(row.slots)}</span>}
                {row.eveningClass === true && <span className="attendance-evening-tag">Cours du soir</span>}
              </td>
              <td data-label="Établissement"><span className="school-pill"><i style={{ background: schools[row.school].color }} />{row.school}</span></td>
              <td data-label="Durée"><span className="duration-cell"><Clock3 size={14} />{hoursLabel(row.duration)}</span></td>
              <td data-label="Tarif horaire" className="rate-cell">{schools[row.school].rate} DH <span>/ h</span></td>
              <td data-label="Honoraires" className="amount-cell">{money(attendanceFeeCents(row.duration, schools[row.school].rate) / 100)}</td>
              {!sharedUid && <td data-label="Actions"><div className="row-actions">
                <button title="Modifier" aria-label="Modifier" onClick={() => openEdit(row)}><Pencil size={15} /></button>
                <button title="Supprimer" aria-label="Supprimer" onClick={() => deleteRow(row)}><Trash2 size={15} /></button>
              </div></td>}
            </tr>) : <tr className="empty-row"><td colSpan={sharedUid ? 5 : 6}><div className="empty-state">
              <div className="empty-icon"><CalendarDays size={20} /></div><b>Aucune présence pour cette période</b>
              {!sharedUid && <><span>Ajoutez une présence pour commencer votre suivi.</span><button onClick={openNew} disabled={!canEdit}><Plus size={15} /> Ajouter une présence</button></>}
            </div></td></tr>}</tbody>
          </table></div>
          <div className="table-footer"><span>Montants calculés automatiquement au tarif de chaque établissement.</span><div>Total filtré <b>{money(report.totals.cents / 100)}</b></div></div>
        </section>
        <footer className="page-footer"><span>© {new Date().getFullYear()} Heures. <i /> Suivi des présences</span><span>MIAGE <b>75 DH/h</b><i /> ECIG <b>70 DH/h</b></span></footer>
        </>}
      </div>
    </main>
    {pairingOpen && account && <DevicePairingDialog
      sharedUid={sharedUid}
      onClose={() => setPairingOpen(false)}
      onGetLink={() => getPersonalLink(uid)}
      onDisableLink={() => disablePersonalLink(uid)}
      onListViewers={() => listDeviceViewers(uid)}
      onRemoveViewer={viewer => removeDeviceViewer(uid, uid, viewer)}
      onDisconnect={onDisconnectDevice}
    />}
    {accountOpen && account && <AccountDialog
      account={account}
      canSignIn={canSignIn}
      onClose={() => setAccountOpen(false)}
      onLink={(email, password) => linkAccount(uid, email, password)}
      onSignIn={(email, password) => signInAccount(uid, email, password)}
      onSignOut={() => signOutAccount(uid)}
      onResetPassword={resetAccountPassword}
    />}
    {attendanceDraft && canEdit && <AttendanceDialog
      draft={attendanceDraft}
      settings={forecastSettings}
      schools={schools}
      today={today()}
      money={money}
      hoursLabel={hoursLabel}
      onClose={() => setAttendanceDraft(null)}
      onSave={savePresence}
    />}
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
  </div>
}

export default App
