import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './account.css'

const accountErrors = {
  'app/anonymous-data': 'Associez d’abord les données de ce navigateur à une autre adresse e-mail.',
  'app/session-changed': 'La session a changé. Réessayez depuis le compte affiché.',
  'unavailable': 'Vérifiez votre connexion Internet, puis réessayez.',
  'auth/email-already-in-use': 'Un compte utilise déjà cette adresse e-mail. Choisissez une autre adresse pour associer les données de ce navigateur.',
  'auth/credential-already-in-use': 'Un compte utilise déjà cette adresse e-mail. Choisissez une autre adresse pour associer les données de ce navigateur.',
  'auth/invalid-email': 'Vérifiez l’adresse e-mail saisie.',
  'auth/invalid-credential': 'Vérifiez votre adresse e-mail et votre mot de passe.',
  'auth/wrong-password': 'Vérifiez votre adresse e-mail et votre mot de passe.',
  'auth/user-not-found': 'Vérifiez votre adresse e-mail et votre mot de passe.',
  'auth/weak-password': 'Utilisez un mot de passe d’au moins 6 caractères.',
  'auth/password-does-not-meet-requirements': 'Choisissez un mot de passe conforme aux exigences du compte.',
  'auth/network-request-failed': 'Vérifiez votre connexion Internet, puis réessayez.',
  'auth/too-many-requests': 'Trop de tentatives. Patientez un moment avant de réessayer.',
  'auth/operation-not-allowed': 'La connexion par e-mail est indisponible pour le moment.',
}

export default function AccountDialog({ account, canSignIn, onClose, onLink, onSignIn, onSignOut, onResetPassword }) {
  const dialogRef = useRef(null)
  const emailRef = useRef(null)
  const [mode, setMode] = useState(canSignIn ? 'sign-in' : 'link')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const linking = mode === 'link'
  const signInBlocked = !linking && !canSignIn

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function close() {
    if (!pending) onClose()
  }

  function switchMode(next) {
    setMode(next)
    setPassword('')
    setError('')
    setStatus('')
  }

  async function run(action, onSuccess) {
    setPending(true)
    setError('')
    setStatus('')
    try {
      await action()
      onSuccess()
    } catch (failure) {
      setError(accountErrors[failure?.code] || 'L’opération a échoué. Réessayez dans un instant.')
    } finally {
      setPending(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (pending || signInBlocked) return
    const connect = linking ? onLink : onSignIn
    void run(() => connect(email.trim(), password), () => {
      setPassword('')
      setStatus(linking ? 'Les données de ce navigateur sont associées à votre compte.' : 'Vous êtes connecté.')
    })
  }

  function resetPassword() {
    if (pending || !emailRef.current.reportValidity()) return
    void run(async () => {
      try { await onResetPassword(email.trim()) }
      catch (failure) { if (failure?.code !== 'auth/user-not-found') throw failure }
    }, () => {
      setStatus('Si un compte correspond à cette adresse, vous recevrez un e-mail pour réinitialiser votre mot de passe.')
    })
  }

  return <dialog className="modal account-dialog" ref={dialogRef} aria-labelledby="account-title" onCancel={event => {
    event.preventDefault()
    close()
  }}>
    <div className="modal-head">
      <h2 id="account-title">Synchroniser mes données</h2>
      <button type="button" className="close-button" aria-label="Fermer" onClick={close} disabled={pending}><X size={19} /></button>
    </div>

    {account.isAnonymous ? <>
      <p>Sur le téléphone où figurent vos données, associez ce navigateur à un compte. Connectez-vous ensuite sur l’ordinateur avec les mêmes identifiants.</p>
      <div className="account-modes" role="group" aria-label="Choix de synchronisation">
        <button type="button" aria-pressed={linking} disabled={pending} onClick={() => switchMode('link')}>Associer ce navigateur</button>
        <button type="button" aria-pressed={!linking} disabled={pending} onClick={() => switchMode('sign-in')}>Se connecter</button>
      </div>
      {signInBlocked && <p className="account-notice" id="account-sign-in-notice">Pour garder les données de ce navigateur, associez-les d’abord à une adresse e-mail différente de celle utilisée sur l’autre appareil.</p>}
      <form onSubmit={submit}>
        <label className="form-label" htmlFor="account-email">Adresse e-mail</label>
        <input className="form-input" id="account-email" ref={emailRef} type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required disabled={pending} />
        <label className="form-label" htmlFor="account-password">Mot de passe</label>
        <input className="form-input" id="account-password" type="password" autoComplete={linking ? 'new-password' : 'current-password'} minLength={linking ? 6 : undefined} value={password} onChange={event => setPassword(event.target.value)} required disabled={pending} />
        {linking ? <p className="account-hint">Au moins 6 caractères.</p> : <button type="button" className="account-reset" disabled={pending} onClick={resetPassword}>Mot de passe oublié ?</button>}
        <div className="modal-actions">
          <button className="primary-button" type="submit" disabled={pending || signInBlocked} aria-describedby={signInBlocked ? 'account-sign-in-notice' : undefined}>{pending ? 'Veuillez patienter…' : linking ? 'Associer mes données' : 'Se connecter'}</button>
        </div>
      </form>
    </> : <>
      <p>Connecté avec <strong>{account.email}</strong>.</p>
      <p>Retrouvez vos présences et vos prévisions en vous connectant à ce compte sur vos autres appareils.</p>
      <div className="modal-actions">
        <button className="cancel-button" type="button" disabled={pending} onClick={() => void run(onSignOut, onClose)}>{pending ? 'Déconnexion…' : 'Se déconnecter'}</button>
      </div>
    </>}

    {error && <p className="account-error" role="alert">{error}</p>}
    {status && <p className="account-status" role="status">{status}</p>}
  </dialog>
}
