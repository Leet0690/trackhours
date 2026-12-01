import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './device-pairing.css'

const dateFormat = new Intl.DateTimeFormat('fr-MA', { dateStyle: 'medium', timeStyle: 'short' })

function pairingError(failure) {
  if (failure?.code === 'app/session-changed') return 'La session a changé. Rouvrez le jumelage et réessayez.'
  if (['unavailable', 'deadline-exceeded'].includes(failure?.code)) return 'Vérifiez votre connexion Internet et réessayez.'
  return 'L’opération a échoué. Réessayez dans un instant.'
}

export default function DevicePairingDialog({ sharedUid, onClose, onGetLink, onDisableLink, onListViewers, onRemoveViewer, onDisconnect }) {
  const dialogRef = useRef(null)
  const copyButton = useRef(null)
  const linkInput = useRef(null)
  const viewersDetails = useRef(null)
  const [link, setLink] = useState('')
  const [showLinkInput, setShowLinkInput] = useState(false)
  const [viewers, setViewers] = useState(null)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    if (link) copyButton.current?.focus()
  }, [link])

  useEffect(() => {
    if (showLinkInput) linkInput.current?.focus()
  }, [showLinkInput])

  async function run(action, operation, update) {
    if (pending) return
    setPending(action)
    setError('')
    setStatus('')
    try {
      const result = await operation()
      update?.(result)
    } catch (failure) {
      setError(pairingError(failure))
    } finally {
      setPending('')
    }
  }

  async function copyLink() {
    setError('')
    setStatus('')
    try {
      await navigator.clipboard.writeText(link)
      setShowLinkInput(false)
      setStatus('Lien copié.')
    } catch {
      setShowLinkInput(true)
      setStatus('Copiez le lien sélectionné.')
    }
  }

  async function shareLink() {
    setError('')
    setStatus('')
    try {
      await navigator.share({ title: 'TrackHours', url: link })
    } catch (failure) {
      if (failure?.name !== 'AbortError') setStatus('Vous pouvez copier le lien pour le partager.')
    }
  }

  function disableLink() {
    if (!window.confirm('Désactiver ce lien et retirer les accès ouverts avec lui ?')) return
    void run('disable', onDisableLink, () => {
      setLink('')
      setShowLinkInput(false)
      setViewers(null)
      if (viewersDetails.current) viewersDetails.current.open = false
      setStatus('Lien désactivé et accès retirés.')
    })
  }

  function showViewers(event) {
    if (event.currentTarget.open) void run('list', onListViewers, setViewers)
  }

  function removeViewer(id) {
    void run('remove', () => onRemoveViewer(id), () => {
      setViewers(current => current.filter(viewer => viewer.id !== id))
      setStatus('Accès retiré.')
    })
  }

  return <dialog className="modal account-dialog pairing-dialog" ref={dialogRef} aria-labelledby="pairing-title" onCancel={event => {
    event.preventDefault()
    onClose()
  }}>
    <div className="modal-head">
      <h2 id="pairing-title">Partager mes données</h2>
      <button type="button" className="close-button" aria-label="Fermer" onClick={onClose}><X size={19} /></button>
    </div>

    {sharedUid ? <>
      <p>Vous consultez les présences et le planning partagés par le téléphone.</p>
      <div className="modal-actions">
        <button type="button" className="cancel-button" disabled={Boolean(pending)} onClick={() => void run('disconnect', onDisconnect)}>
          {pending === 'disconnect' ? 'Déconnexion…' : 'Revenir à mes données'}
        </button>
      </div>
    </> : <>
      <section className="pairing-section" aria-labelledby="pairing-source">
        <h3 id="pairing-source">Votre lien privé</h3>
        <p>Récupérez ce lien depuis le téléphone qui affiche vos données, puis ouvrez-le sur l’ordinateur. Toute personne disposant du lien peut consulter vos données en lecture seule.</p>
        {link ? <>
          <div className="pairing-link-actions">
            {typeof navigator.share === 'function' && <button type="button" className="primary-button" disabled={Boolean(pending)} onClick={shareLink}>Partager le lien</button>}
            <button ref={copyButton} type="button" className="cancel-button" disabled={Boolean(pending)} onClick={copyLink}>Copier le lien</button>
            <button type="button" className="pairing-link-button" disabled={Boolean(pending)} onClick={disableLink}>
              {pending === 'disable' ? 'Désactivation…' : 'Désactiver le lien'}
            </button>
          </div>
          {showLinkInput && <input ref={linkInput} className="form-input pairing-link-input" type="text" aria-label="Lien privé à copier" value={link} readOnly onFocus={event => event.currentTarget.select()} />}
        </> : <button type="button" className="primary-button" disabled={Boolean(pending)} onClick={() => void run('get-link', onGetLink, setLink)}>
          {pending === 'get-link' ? 'Récupération du lien…' : 'Obtenir mon lien'}
        </button>}
      </section>

      <details className="pairing-viewers" ref={viewersDetails} onToggle={showViewers}>
        <summary>Accès des ordinateurs</summary>
        {pending === 'list' && <p role="status">Chargement des accès…</p>}
        {viewers?.length === 0 && <p>Aucun ordinateur jumelé.</p>}
        {viewers?.length > 0 && <ul>
          {viewers.map(({ id, createdAt }) => <li key={id}>
            <span>Jumelé le <time dateTime={createdAt.toISOString()}>{dateFormat.format(createdAt)}</time></span>
            <button type="button" className="cancel-button" disabled={Boolean(pending)} onClick={() => removeViewer(id)} aria-label={`Retirer l’accès jumelé le ${dateFormat.format(createdAt)}`}>
              Retirer l’accès
            </button>
          </li>)}
        </ul>}
      </details>
    </>}

    {error && <p className="account-error" role="alert">{error}</p>}
    {status && <p className="account-status" role="status">{status}</p>}
  </dialog>
}
