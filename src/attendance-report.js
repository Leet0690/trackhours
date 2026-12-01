import { attendanceFeeCents } from './attendance.js'
import { formatTimeSlots } from './time-slots.js'

const fullDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeZone: 'UTC' })
const shortDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'UTC' })
const asDate = value => new Date(`${value}T12:00:00Z`)
const eveningClassLabel = 'Cours du soir'

export function buildAttendanceReport({ rows, schools, month, monthLabel, filterSchool, money, hoursLabel }) {
  const summaries = Object.entries(schools)
    .filter(([name]) => filterSchool === 'Tous les établissements' || filterSchool === name)
    .map(([name, { rate }]) => ({ school: name, rate, count: 0, hours: 0, cents: 0 }))
  const summaryBySchool = new Map(summaries.map(summary => [summary.school, summary]))
  const entries = rows.filter(row => row.date?.startsWith(`${month}-`) && summaryBySchool.has(row.school))
    .sort((a, b) => a.date.localeCompare(b.date) || a.school.localeCompare(b.school))
    .map(row => {
      const duration = Number(row.duration)
      const summary = summaryBySchool.get(row.school)
      const cents = attendanceFeeCents(duration, summary.rate)
      summary.count++
      summary.hours += duration
      summary.cents += cents
      return {
        date: row.date, school: row.school, duration, slots: formatTimeSlots(row.slots),
        rate: summary.rate, cents, eveningClass: row.eveningClass === true,
      }
    })
  const totals = summaries.reduce((total, summary) => ({
    count: total.count + summary.count,
    hours: total.hours + summary.hours,
    cents: total.cents + summary.cents,
  }), { count: 0, hours: 0, cents: 0 })

  return {
    entries, summaries, totals, filterSchool, money, hoursLabel,
    monthName: monthLabel(month),
    fileName: `presences-${month}${summaries.length === 1 ? `-${summaries[0].school.toLowerCase()}` : ''}`,
  }
}

export function attendanceReportText(report) {
  const lines = report.entries.map(entry => [
    fullDate.format(asDate(entry.date)),
    entry.school,
    entry.slots || 'Horaire non renseigné',
    ...(entry.eveningClass ? [eveningClassLabel] : []),
    report.hoursLabel(entry.duration),
    report.money(entry.cents / 100),
  ].join(' · '))
  return [
    `Relevé des heures · ${report.monthName} · ${report.filterSchool}`,
    ...lines,
    `Total · ${report.hoursLabel(report.totals.hours)} · ${report.money(report.totals.cents / 100)}`,
  ].join('\n')
}

export async function buildAttendanceWorkbook(report) {
  const XLSX = await import('xlsx')
  const workbook = XLSX.utils.book_new()
  const summary = [
    ['Relevé des heures', report.monthName],
    ['Établissements', report.filterSchool],
    [],
    ['Établissement', 'Présences', 'Heures', 'Tarif (DH/h)', 'Total (DH)'],
    ...report.summaries.map(row => [row.school, row.count, row.hours, row.rate, row.cents / 100]),
    ['TOTAL', report.totals.count, report.totals.hours, '', report.totals.cents / 100],
  ]
  const data = [
    ['Date', 'Établissement', 'Durée (h)', 'Tarif horaire (DH)', 'Honoraires (DH)', 'Horaires', eveningClassLabel],
    ...report.entries.map(entry => [
      entry.date, entry.school, entry.duration, entry.rate, entry.cents / 100, entry.slots, entry.eveningClass ? 'Oui' : '',
    ]),
  ]

  const summarySheet = XLSX.utils.aoa_to_sheet(summary)
  summarySheet['!cols'] = [22, 27, 10, 16, 15].map(wch => ({ wch }))
  const attendanceSheet = XLSX.utils.aoa_to_sheet(data)
  attendanceSheet['!cols'] = [14, 17, 12, 20, 19, 40, 17].map(wch => ({ wch }))
  for (let index = 2; index <= data.length; index++) {
    attendanceSheet[`C${index}`].z = '0.00'
    attendanceSheet[`E${index}`].z = '0.00'
  }
  for (let index = 5; index <= summary.length; index++) {
    summarySheet[`C${index}`].z = '0.00'
    summarySheet[`E${index}`].z = '0.00'
  }
  attendanceSheet['!autofilter'] = { ref: `A1:G${data.length}` }
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Récapitulatif')
  XLSX.utils.book_append_sheet(workbook, attendanceSheet, 'Présences filtrées')
  return { XLSX, workbook }
}

const pdfText = value => String(value).replace(/[\u00a0\u202f]/g, ' ').replace(/[\u2013\u2014]/g, '-')

function wrapSlots(text, font, width) {
  if (!text) return ['-']
  const lines = ['']
  for (const slot of pdfText(text).split(' · ')) {
    const last = lines.length - 1
    const joined = lines[last] ? `${lines[last]} · ${slot}` : slot
    if (font.widthOfTextAtSize(joined, 9) > width && lines[last]) lines.push(slot)
    else lines[last] = joined
  }
  return lines
}

export async function buildAttendancePdf(report) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Relevé des heures - ${report.monthName}`)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const ink = rgb(0.14, 0.21, 0.18)
  const green = rgb(0.21, 0.42, 0.38)
  const muted = rgb(0.35, 0.41, 0.38)
  const line = rgb(0.87, 0.92, 0.89)
  const pageWidth = 595.28
  const pageHeight = 841.89
  const left = 42
  const right = pageWidth - left
  const timeColumn = 188
  let page
  let y

  function draw(value, x, height, { size = 9, face = font, color = ink, alignRight = false } = {}) {
    const label = pdfText(value)
    const position = alignRight ? x - face.widthOfTextAtSize(label, size) : x
    page.drawText(label, { x: position, y: height, size, font: face, color })
  }

  function rule(height) {
    page.drawLine({ start: { x: left, y: height }, end: { x: right, y: height }, thickness: 0.6, color: line })
  }

  function addPage() {
    page = pdf.addPage([pageWidth, pageHeight])
    draw('TrackHours', left, 793, { size: 11, face: bold, color: green })
    draw('Relevé des heures', left, 763, { size: 25, face: bold })
    draw(`${report.monthName} · ${report.filterSchool}`, left, 743, { size: 11, color: muted })
    page.drawRectangle({ x: left, y: 698, width: right - left, height: 29, color: rgb(0.92, 0.96, 0.94) })
    draw('Total du relevé', left + 9, 709, { face: bold, color: green })
    draw(`${report.hoursLabel(report.totals.hours)} · ${report.money(report.totals.cents / 100)}`, right - 9, 708, { size: 11, face: bold, alignRight: true })
    const header = { face: bold, color: muted }
    draw('Date', left, 675, header)
    draw('Établissement', 112, 675, header)
    draw('Horaires', timeColumn, 675, header)
    draw('Durée', 444, 675, { ...header, alignRight: true })
    draw('Honoraires', right, 675, { ...header, alignRight: true })
    rule(666)
    y = 649
  }

  addPage()
  if (!report.entries.length) draw('Aucune présence pour cette période.', left, y, { color: muted })
  for (const entry of report.entries) {
    const slots = wrapSlots(entry.slots, font, 184)
    slots.forEach((slot, index) => {
      const firstLine = index === 0
      const eveningClass = firstLine && entry.eveningClass
      const nextPage = y < (eveningClass ? 80 : 66)
      if (nextPage) addPage()
      if (firstLine || nextPage) {
        draw(shortDate.format(asDate(entry.date)), left, y)
        draw(entry.school, 112, y)
      }
      if (eveningClass) draw(eveningClassLabel, 112, y - 11, { size: 8, color: green })
      draw(slot, timeColumn, y)
      if (firstLine) {
        draw(report.hoursLabel(entry.duration), 444, y, { alignRight: true })
        draw(report.money(entry.cents / 100), right, y, { alignRight: true })
      }
      y -= eveningClass && slots.length === 1 ? 26 : 14
    })
    rule(y + 5)
    y -= 8
  }

  const pages = pdf.getPages()
  pages.forEach((sheet, index) => {
    page = sheet
    rule(49)
    draw(`Page ${index + 1}/${pages.length}`, right, 34, { color: muted, alignRight: true })
  })
  return pdf.save()
}

export async function downloadAttendanceReport(format, report) {
  if (format === 'xlsx') {
    const { XLSX, workbook } = await buildAttendanceWorkbook(report)
    XLSX.writeFile(workbook, `${report.fileName}.xlsx`)
    return
  }

  const bytes = await buildAttendancePdf(report)
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${report.fileName}.pdf`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
