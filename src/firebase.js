import { initializeApp } from 'firebase/app'
import { EmailAuthProvider, getAuth, linkWithCredential, onIdTokenChanged, sendPasswordResetEmail, signInAnonymously, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { collection, deleteDoc, doc, documentId, getDocFromServer, getDocsFromServer, getFirestore, limit, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { defaultForecastSettings, hasCustomForecastSettings } from './forecast'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}
export const firebaseReady = Object.values(config).every(Boolean)
let db
let auth
let anonymousSignIn
if (firebaseReady) {
  const app = initializeApp(config)
  auth = getAuth(app)
  db = getFirestore(app)
  auth.languageCode = 'fr'
}

function accountError(code) {
  return Object.assign(new Error(code), { code })
}

function currentUser(uid) {
  const user = auth.currentUser
  if (!uid || user?.uid !== uid) throw accountError('app/session-changed')
  return user
}

export function subscribeAccount(callback, onError) {
  let active = true
  const unsubscribe = onIdTokenChanged(auth, user => {
    callback(user && { uid: user.uid, isAnonymous: user.isAnonymous, email: user.email })
    if (user) return
    if (!anonymousSignIn) {
      anonymousSignIn = signInAnonymously(auth).finally(() => { anonymousSignIn = null })
    }
    anonymousSignIn.catch(error => { if (active) onError(error) })
  })
  return () => { active = false; unsubscribe() }
}

const attendances = uid => collection(db, 'users', uid, 'attendances')
const settings = uid => collection(db, 'users', uid, 'settings')
const forecast = uid => doc(settings(uid), 'forecast')
const paymentSettingsPrefix = 'payments-'
const paymentHistoryPrefix = 'payment-history-'
const deviceViewers = uid => collection(db, 'users', uid, 'viewers')
const personalLink = uid => doc(db, 'users', uid, 'pairing', 'personal')
const pairingAlphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const pairedOwnerKey = uid => `trackhours-paired-owner-${uid}`

export function readPairedOwner(uid) {
  if (!uid) return null
  try {
    const owner = localStorage.getItem(pairedOwnerKey(uid))
    return owner && owner !== uid && !owner.includes('/') ? owner : null
  } catch {
    return null
  }
}

export function rememberPairedOwner(uid, owner) {
  try {
    if (owner) localStorage.setItem(pairedOwnerKey(uid), owner)
    else localStorage.removeItem(pairedOwnerKey(uid))
  } catch {
    // Keep the active link available for this page if browser storage is restricted.
  }
}

export async function getPersonalLink(uid) {
  currentUser(uid)
  const random = crypto.getRandomValues(new Uint8Array(32))
  const generatedToken = Array.from(random, byte => pairingAlphabet[byte & 31]).join('')
  const linkRef = personalLink(uid)
  const token = await runTransaction(db, async transaction => {
    currentUser(uid)
    const stored = await transaction.get(linkRef)
    if (stored.exists()) return stored.get('token')
    transaction.set(linkRef, { token: generatedToken, createdAt: serverTimestamp() })
    return generatedToken
  })
  const url = new URL('/', window.location.origin)
  url.hash = `partage=${uid}.${token}`
  return url.href
}

export async function disablePersonalLink(uid) {
  currentUser(uid)
  await deleteDoc(personalLink(uid))
}

export async function openPersonalLink(uid, input) {
  currentUser(uid)
  const match = /^([A-Za-z0-9_-]{1,128})\.([0-9ABCDEFGHJKMNPQRSTVWXYZ]{32})$/.exec(input)
  if (!match) throw accountError('app/invalid-link')
  const [, owner, token] = match
  if (owner !== uid) await runTransaction(db, async transaction => {
    currentUser(uid)
    transaction.set(doc(deviceViewers(owner), uid), { token, createdAt: serverTimestamp() })
  })
  return owner
}

export function subscribeDeviceAccess(owner, uid, onChange, onError) {
  const options = { includeMetadataChanges: true }
  let watchedToken
  let unsubscribeLink
  const unsubscribeGrant = onSnapshot(doc(deviceViewers(owner), uid), options, snapshot => {
    if (snapshot.metadata.fromCache) return
    const token = snapshot.get('token')
    if (!token) {
      unsubscribeLink?.()
      unsubscribeLink = undefined
      watchedToken = undefined
      onChange(snapshot.exists())
      return
    }
    if (watchedToken === token) return
    unsubscribeLink?.()
    watchedToken = token
    // Observe the link itself so revocation also reaches browsers with an open data stream.
    unsubscribeLink = onSnapshot(personalLink(owner), options, link => {
      if (!link.metadata.fromCache) onChange(link.get('token') === token)
    }, onError)
  }, onError)

  return () => {
    unsubscribeGrant()
    unsubscribeLink?.()
  }
}

export async function listDeviceViewers(uid) {
  currentUser(uid)
  const [snapshot, link] = await Promise.all([
    getDocsFromServer(deviceViewers(uid)),
    getDocFromServer(personalLink(uid)),
  ])
  return snapshot.docs.filter(viewer => !viewer.get('token') || viewer.get('token') === link.get('token'))
    .map(viewer => ({ id: viewer.id, createdAt: viewer.get('createdAt').toDate() }))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function removeDeviceViewer(uid, owner, viewer) {
  currentUser(uid)
  await deleteDoc(doc(deviceViewers(owner), viewer))
}

export async function linkAccount(uid, email, password) {
  const user = currentUser(uid)
  if (!user.isAnonymous) throw accountError('app/session-changed')
  await linkWithCredential(user, EmailAuthProvider.credential(email, password))
}

export async function signInAccount(uid, email, password) {
  if (!currentUser(uid).isAnonymous) throw accountError('app/session-changed')
  // Check the server before replacing an anonymous session that cannot be signed back into.
  const [rows, forecastSettings, paymentSettings, paymentHistory] = await Promise.all([
    getDocsFromServer(query(attendances(uid), limit(1))),
    getDocFromServer(forecast(uid)),
    getDocsFromServer(query(paymentDocuments(uid, paymentSettingsPrefix), limit(1))),
    getDocsFromServer(query(paymentDocuments(uid, paymentHistoryPrefix), limit(1))),
  ])
  if (!rows.empty || !paymentSettings.empty || !paymentHistory.empty || hasCustomForecastSettings(forecastSettings.data())) {
    throw accountError('app/anonymous-data')
  }
  if (!currentUser(uid).isAnonymous) throw accountError('app/session-changed')
  await signInWithEmailAndPassword(auth, email, password)
}

export async function signOutAccount(uid) {
  if (currentUser(uid).isAnonymous) throw accountError('app/session-changed')
  await signOut(auth)
}

export function resetAccountPassword(email) {
  return sendPasswordResetEmail(auth, email)
}

const localKey = 'trackhours-attendances-v1'
const forecastKey = 'trackhours-forecast-settings-v1'
export function subscribeAttendances(uid, callback, onError) {
  if (firebaseReady) {
    return onSnapshot(attendances(uid), snap => {
      callback(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.date.localeCompare(a.date)))
    }, onError)
  }
  const read = () => callback(JSON.parse(localStorage.getItem(localKey) || '[]').sort((a, b) => b.date.localeCompare(a.date)))
  read()
  const listener = e => { if (e.key === localKey) read() }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
export async function saveAttendance(uid, item) {
  if (firebaseReady) {
    currentUser(uid)
    return setDoc(doc(attendances(uid), item.id), item)
  }
  const rows = JSON.parse(localStorage.getItem(localKey) || '[]')
  const idx = rows.findIndex(row => row.id === item.id)
  if (idx < 0) rows.push(item); else rows[idx] = item
  localStorage.setItem(localKey, JSON.stringify(rows))
  window.dispatchEvent(new StorageEvent('storage', { key: localKey }))
}
export async function confirmPlannedAttendance(uid, item, separateEvening = false) {
  const isEvening = item.eveningClass === true
  const matchesSession = row => row?.date === item.date && row.school === item.school
    && (!separateEvening || (row.eveningClass === true) === isEvening)
  const alreadyRecorded = () => accountError('app/attendance-already')
  if (firebaseReady) {
    currentUser(uid)
    const collectionRef = attendances(uid)
    const existing = await getDocsFromServer(query(collectionRef, where('date', '==', item.date)))
    if (existing.docs.some(row => matchesSession(row.data()))) throw alreadyRecorded()

    const marker = doc(settings(uid), `confirmation-${item.date}-${item.school}${separateEvening && isEvening ? '-soir' : ''}`)
    await runTransaction(db, async transaction => {
      currentUser(uid)
      const previous = await transaction.get(marker)
      const previousId = previous.get('attendanceId')
      if (previousId) {
        const attendance = await transaction.get(doc(collectionRef, previousId))
        if (matchesSession(attendance.data())) throw alreadyRecorded()
      }
      transaction.set(doc(collectionRef, item.id), item)
      transaction.set(marker, { attendanceId: item.id })
    })
    return
  }

  const save = async () => {
    const rows = JSON.parse(localStorage.getItem(localKey) || '[]')
    if (rows.some(matchesSession)) throw alreadyRecorded()
    await saveAttendance(uid, item)
  }
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(localKey, save) : save()
}

export async function removeAttendance(uid, id) {
  if (firebaseReady) {
    currentUser(uid)
    return deleteDoc(doc(attendances(uid), id))
  }
  localStorage.setItem(localKey, JSON.stringify(JSON.parse(localStorage.getItem(localKey) || '[]').filter(row => row.id !== id)))
  window.dispatchEvent(new StorageEvent('storage', { key: localKey }))
}

export function subscribeForecastSettings(uid, callback, onError) {
  if (firebaseReady) {
    return onSnapshot(forecast(uid), { includeMetadataChanges: true }, snap => {
      if (snap.exists() || !snap.metadata.fromCache) callback(snap.data())
    }, onError)
  }
  const read = () => {
    try { callback(JSON.parse(localStorage.getItem(forecastKey) || 'null')) }
    catch { callback(null) }
  }
  read()
  const listener = event => { if (event.key === forecastKey) read() }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

export async function saveForecastSettings(uid, settings) {
  if (firebaseReady) {
    currentUser(uid)
    return setDoc(forecast(uid), settings)
  }
  localStorage.setItem(forecastKey, JSON.stringify(settings))
  window.dispatchEvent(new StorageEvent('storage', { key: forecastKey }))
}

const paymentSchools = Object.keys(defaultForecastSettings.schools)
const isPaymentAmount = cents => Number.isSafeInteger(cents) && cents >= 0
const isPaymentMonth = month => typeof month === 'string' && /^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/.test(month)
const localPaymentPrefix = `trackhours-${paymentSettingsPrefix}`

function paymentDocumentId(month, prefix = paymentSettingsPrefix) {
  if (!isPaymentMonth(month)) throw accountError('app/invalid-payment')
  return `${prefix}${month}`
}

function paymentDocuments(uid, prefix) {
  return query(settings(uid),
    where(documentId(), '>=', prefix),
    where(documentId(), '<=', `${prefix}\uf8ff`),
  )
}

function paymentAmounts(values) {
  return Object.fromEntries(paymentSchools
    .map(school => [school, values?.[school]])
    .filter(([, cents]) => isPaymentAmount(cents) && cents > 0))
}

function readLocalPaymentState(key) {
  return JSON.parse(localStorage.getItem(key) || '{}')
}

function isPaymentDate(date) {
  if (typeof date !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T12:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

function validPaymentDetails(details, cents) {
  return isPaymentDate(details.date) && typeof details.reference === 'string'
    && details.reference.trim().length <= 120
    && (details.kind === 'correction' || (details.kind === 'payment' && cents > 0))
}

function paymentEntries(value) {
  if (!Array.isArray(value?.entries)) return []
  return value.entries.filter(entry =>
    typeof entry?.id === 'string' && paymentSchools.includes(entry.school)
    && Number.isSafeInteger(entry.cents) && entry.cents !== 0 && validPaymentDetails(entry, entry.cents)
  )
}

function watchLocalPayments(matchesKey, read, callback, onError) {
  const refresh = () => {
    let value
    try { value = read() }
    catch (error) { onError(error); return }
    callback(value)
  }
  refresh()
  const listener = event => { if (event.key === null || matchesKey(event.key)) refresh() }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}

export function subscribeMonthlyPayments(uid, month, callback, onError) {
  const id = paymentDocumentId(month)
  if (firebaseReady) {
    return onSnapshot(doc(settings(uid), id), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.exists() || !snapshot.metadata.fromCache) callback(paymentAmounts(snapshot.data()))
    }, onError)
  }

  const key = `trackhours-${id}`
  return watchLocalPayments(candidate => candidate === key, () => paymentAmounts(readLocalPaymentState(key)), callback, onError)
}

export function subscribePaymentHistory(uid, month, callback, onError) {
  const id = paymentDocumentId(month, paymentHistoryPrefix)
  if (firebaseReady) {
    return onSnapshot(doc(settings(uid), id), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.exists() || !snapshot.metadata.fromCache) callback(paymentEntries(snapshot.data()))
    }, onError)
  }

  const key = `${localPaymentPrefix}${month}`
  return watchLocalPayments(candidate => candidate === key, () => paymentEntries(readLocalPaymentState(key)), callback, onError)
}

export function subscribeAllMonthlyPayments(uid, callback, onError) {
  if (firebaseReady) {
    return onSnapshot(paymentDocuments(uid, paymentSettingsPrefix), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.empty && snapshot.metadata.fromCache) return
      const byMonth = {}
      for (const entry of snapshot.docs) {
        const month = entry.id.slice(paymentSettingsPrefix.length)
        if (isPaymentMonth(month)) byMonth[month] = paymentAmounts(entry.data())
      }
      callback(byMonth)
    }, onError)
  }

  const read = () => {
    const byMonth = {}
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index)
      if (!key?.startsWith(localPaymentPrefix)) continue
      const month = key.slice(localPaymentPrefix.length)
      if (isPaymentMonth(month)) byMonth[month] = paymentAmounts(readLocalPaymentState(key))
    }
    return byMonth
  }
  return watchLocalPayments(key => key?.startsWith(localPaymentPrefix), read, callback, onError)
}

function makePaymentEntry(school, cents, details) {
  const { date, reference = '', kind } = details
  if (!validPaymentDetails({ date, reference, kind }, cents)) throw accountError('app/invalid-payment')
  return { id: crypto.randomUUID(), school, date, reference: reference.trim(), kind, cents }
}

export async function saveMonthlyPayment(uid, month, school, expectedReceivedCents, receivedCents, details) {
  const id = paymentDocumentId(month)
  if (!paymentSchools.includes(school) || !isPaymentAmount(expectedReceivedCents) || !isPaymentAmount(receivedCents)) {
    throw accountError('app/invalid-payment')
  }

  const update = amounts => {
    if ((amounts[school] ?? 0) !== expectedReceivedCents) throw accountError('app/payment-changed')
    if (receivedCents === 0) delete amounts[school]
    else amounts[school] = receivedCents
    return Object.keys(amounts).length > 0
  }
  const difference = receivedCents - expectedReceivedCents
  const entry = details != null && difference ? makePaymentEntry(school, difference, details) : null

  if (firebaseReady) {
    currentUser(uid)
    const ref = doc(settings(uid), id)
    const historyRef = doc(settings(uid), paymentDocumentId(month, paymentHistoryPrefix))
    return runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref)
      currentUser(uid)
      const amounts = paymentAmounts(snapshot.data())
      const hasPayments = update(amounts)
      if (!difference) return
      // Keep the ledger in its own document, away from the flat totals used by older clients.
      if (entry) {
        const ledger = await transaction.get(historyRef)
        currentUser(uid)
        transaction.set(historyRef, { entries: [...paymentEntries(ledger.data()), entry] })
      }
      if (hasPayments) transaction.set(ref, amounts)
      else transaction.delete(ref)
    })
  }

  const key = `trackhours-${id}`
  const save = async () => {
    const stored = readLocalPaymentState(key)
    const amounts = paymentAmounts(stored)
    const hasPayments = update(amounts)
    if (!difference) return
    const entries = entry ? [...paymentEntries(stored), entry] : paymentEntries(stored)
    if (entries.length) localStorage.setItem(key, JSON.stringify({ ...amounts, entries }))
    else if (hasPayments) localStorage.setItem(key, JSON.stringify(amounts))
    else localStorage.removeItem(key)
    window.dispatchEvent(new StorageEvent('storage', { key }))
  }
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(key, save) : save()
}
