import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Copy, X } from 'lucide-react'
import { attendanceReportText, downloadAttendanceReport } from './attendance-report.js'
import './attendance-ui.css'

function CopyReportDialog({ text, onClose }) {
  const dialogRef = useRef(null)
  const textRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    textRef.current.select()
    return () => dialog.close()
  }, [])

  return <dialog ref={dialogRef} className="modal attendance-dialog" aria-labelledby="copy-report-title"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <div className="modal-head">
      <h2 id="copy-report-title">Copier le relevé</h2>
      <button type="button" className="close-button" aria-label="Fermer" onClick={onClose}><X size={19} /></button>
    </div>
    <p>Sélectionnez et copiez le texte du relevé.</p>
    <textarea ref={textRef} className="form-input attendance-report-text" readOnly aria-label="Texte du relevé" value={text} />
  </dialog>
}

export default function ReportActions({ report, onStatus, disabled }) {
  const [exporting, setExporting] = useState(null)
  const [copyText, setCopyText] = useState(null)

  async function copy() {
    const text = attendanceReportText(report)
    try {
      await navigator.clipboard.writeText(text)
      onStatus('Relevé copié.')
    } catch {
      setCopyText(text)
    }
  }

  async function download(format) {
    setExporting(format)
    try {
      await downloadAttendanceReport(format, report)
      onStatus('Relevé téléchargé.')
    } catch {
      onStatus('Impossible de télécharger le relevé. Réessayez.')
    } finally {
      setExporting(null)
    }
  }

  return <div className="attendance-report-actions">
    <button type="button" className="export-button" onClick={copy} disabled={disabled}>
      <Copy size={15} aria-hidden="true" /> Copier le relevé
    </button>
    <button type="button" className="export-button" onClick={() => download('xlsx')} disabled={disabled || Boolean(exporting)}>
      <ArrowDownToLine size={15} aria-hidden="true" /> {exporting === 'xlsx' ? 'Préparation…' : 'Exporter Excel'}
    </button>
    <button type="button" className="export-button" onClick={() => download('pdf')} disabled={disabled || Boolean(exporting)}>
      <ArrowDownToLine size={15} aria-hidden="true" /> {exporting === 'pdf' ? 'Préparation…' : 'Exporter PDF'}
    </button>
    {copyText !== null && <CopyReportDialog text={copyText} onClose={() => setCopyText(null)} />}
  </div>
}
