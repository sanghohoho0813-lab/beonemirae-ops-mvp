import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { Modal } from './Modal'
import { recordTaxIssue, voidTaxIssue } from '../lib/repo'
import { normalizeNtsNo, type IssueState, type TaxIssue } from '../lib/taxIssues'
import type { TaxRow } from '../lib/taxInvoice'
import { today, won } from '../lib/format'
import { refreshTaxIssues } from './useTaxIssues'

// ─────────────────────────────────────────────────────────────────────────────
// 세금계산서 거래처별 「발행함」 (0152)
//
//  홈택스에서 발행한 뒤 누릅니다. 금액은 손으로 고치지 않습니다 — 화면이 계산한 공급가액 · 세액을
//  그대로 보내고, 서버가 지금 청구로 다시 세어 1원이라도 다르면 거절합니다.
//  같은 청구에 두 번 기록하면 서버가 막습니다. 다시 발행(수정발행)했으면 먼저 기록을 취소합니다.
// ─────────────────────────────────────────────────────────────────────────────

const fmtNts = (d: string) => (d.length === 24 ? `${d.slice(0, 8)}-${d.slice(8, 16)}-${d.slice(16)}` : d)

/** 표 한 줄의 「발행」 칸 */
export function IssueCell({ row, state, onRecord, onVoid }: { row: TaxRow; state: IssueState; onRecord: (r: TaxRow) => void; onVoid: (i: TaxIssue) => void }) {
  if (state.kind === 'none') {
    return (
      <button type="button" data-tax-issue-btn={row.clientId} className="btn-ghost min-h-[2.75rem] whitespace-nowrap px-3" onClick={() => onRecord(row)}>
        발행함
      </button>
    )
  }
  const i = state.issue
  return (
    <div className="flex flex-col items-end gap-1">
      {state.kind === 'issued' ? (
        <span data-tax-issued={row.clientId} title={i.ntsNo ? `승인번호 ${fmtNts(i.ntsNo)}` : undefined} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-[0.9rem] font-bold text-teal-700">
          <CheckCircle2 size={14} strokeWidth={2.6} /> {i.issuedOn.slice(5).replace('-', '/')} 발행
        </span>
      ) : (
        <span data-tax-reissue={row.clientId} title={state.why} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-1 text-[0.9rem] font-bold text-amber-800">
          <AlertTriangle size={14} strokeWidth={2.6} /> 수정발행 필요
        </span>
      )}
      <button type="button" data-tax-void-btn={row.clientId} className="inline-flex min-h-[2.75rem] items-center px-1 text-[0.86rem] font-bold text-navy-400 underline underline-offset-2 hover:text-navy-600" onClick={() => onVoid(i)}>
        기록 취소
      </button>
    </div>
  )
}

/** 「발행함」 창 — 한 곳 또는 남은 여러 곳 한 번에 */
export function RecordIssueModal({ month, rows, onClose }: { month: string; rows: TaxRow[]; onClose: () => void }) {
  const t = today()
  const minDay = `${month}-01`
  const [day, setDay] = useState(t)
  const [nts, setNts] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [fails, setFails] = useState<{ name: string; message: string }[]>([])
  const single = rows.length === 1
  const digits = normalizeNtsNo(nts)
  const ntsBad = single && digits !== '' && digits.length !== 24
  const dayBad = !day || day > t || day < minDay

  async function save() {
    setBusy(true)
    setErr('')
    setFails([])
    const bad: { name: string; message: string }[] = []
    //  한 곳씩 차례로 — 한 곳이 거절돼도 나머지는 기록하고, 거절된 곳은 까닭과 함께 보여 줍니다
    for (const r of rows) {
      try {
        await recordTaxIssue({ paymentId: r.paymentId, issuedOn: day, supply: r.supply ?? 0, vat: r.vat ?? 0, ntsNo: single ? digits : '' })
      } catch (e) {
        bad.push({ name: r.clientName, message: e instanceof Error ? e.message : '기록하지 못했습니다.' })
      }
    }
    refreshTaxIssues(month)
    setBusy(false)
    if (bad.length === 0) onClose()
    else if (single) setErr(bad[0].message)
    else setFails(bad)
  }

  const supply = rows.reduce((s, r) => s + (r.supply ?? 0), 0)
  const vat = rows.reduce((s, r) => s + (r.vat ?? 0), 0)
  return (
    <Modal
      open
      title={single ? `${rows[0].clientName} — 발행함` : `남은 ${rows.length}곳 — 모두 발행함`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>
            닫기
          </button>
          <button data-tax-issue-save className="btn-navy flex-1" onClick={() => void save()} disabled={busy || dayBad || ntsBad || fails.length > 0}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : null}
            {busy ? '기록하는 중…' : single ? '발행 기록' : `${rows.length}곳 발행 기록`}
          </button>
        </>
      }
    >
      <div data-tax-issue-modal className="space-y-3.5">
        <p className="t-body break-keep text-navy-700">
          <b>홈택스에서 실제로 발행한 뒤</b> 기록해 주세요. 시스템이 발행하지 않습니다 — 「했다」는 표시입니다.
        </p>
        <div className="rounded-2xl bg-navy-50 px-3.5 py-3" data-tax-issue-amount>
          {!single && <p className="t-muted break-keep">{rows.map((r) => r.clientName).join(' · ')}</p>}
          <p className="mt-0.5 font-bold tabular-nums text-navy-900">
            공급가액 {won(supply)} · 세액 {won(vat)} · 합계 {won(supply + vat)}
          </p>
          <p className="t-caption mt-1 break-keep">금액은 고칠 수 없습니다 — 서버가 지금 청구로 다시 세어 1원이라도 다르면 거절합니다.</p>
        </div>
        <label className="block">
          <span className="t-label text-navy-600">발행일</span>
          <input data-tax-issue-day type="date" className="input mt-1 w-full" value={day} min={minDay} max={t} onChange={(e) => setDay(e.target.value)} />
          {dayBad && <span className="t-caption mt-1 block text-rose-600">{minDay} ~ 오늘 사이로 골라 주세요</span>}
        </label>
        {single && (
          <label className="block">
            <span className="t-label text-navy-600">국세청 승인번호 (선택 · 숫자 24자리)</span>
            <input
              data-tax-issue-nts
              inputMode="numeric"
              className="input mt-1 w-full tabular-nums"
              placeholder="예: 20261210-41000013-00000123"
              value={nts}
              onChange={(e) => setNts(e.target.value)}
            />
            {ntsBad && <span className="t-caption mt-1 block text-rose-600">숫자 24자리여야 합니다 (지금 {digits.length}자리) — 모르면 비워 두셔도 됩니다</span>}
          </label>
        )}
        {err && (
          <p data-tax-issue-error className="t-body break-keep rounded-xl bg-rose-50 px-3 py-2.5 font-bold text-rose-700">
            {err}
          </p>
        )}
        {fails.length > 0 && (
          <div data-tax-issue-fails className="rounded-xl bg-rose-50 px-3 py-2.5">
            <p className="t-body font-bold text-rose-700">{rows.length - fails.length}곳은 기록했고, {fails.length}곳은 거절됐습니다:</p>
            <ul className="mt-1 space-y-1">
              {fails.map((f) => (
                <li key={f.name} className="t-caption break-keep text-rose-700">
                  · {f.name} — {f.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  )
}

/** 「기록 취소」 창 — 까닭은 꼭 */
export function VoidIssueModal({ month, issue, onClose }: { month: string; issue: TaxIssue; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ok = reason.trim().length >= 2

  async function save() {
    setBusy(true)
    setErr('')
    try {
      await voidTaxIssue(issue.id, reason.trim())
      refreshTaxIssues(month)
      onClose()
    } catch (e) {
      setErr(e instanceof Error ? e.message : '취소하지 못했습니다.')
    }
    setBusy(false)
  }

  return (
    <Modal
      open
      title={`${issue.clientName} — 발행 기록 취소`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <button className="btn-ghost flex-1" onClick={onClose} disabled={busy}>
            닫기
          </button>
          <button data-tax-void-save className="btn-navy flex-1" onClick={() => void save()} disabled={busy || !ok}>
            {busy ? '취소하는 중…' : '기록 취소'}
          </button>
        </>
      }
    >
      <div data-tax-void-modal className="space-y-3">
        <p className="t-body break-keep text-navy-700">
          {issue.issuedOn} 발행 기록({issue.recordedName || '누군가'}님 · 합계 {won(issue.total)})을 취소합니다. <b>홈택스의 세금계산서는 그대로입니다</b> — 수정발행 ·
          취소발행은 홈택스에서 하고, 다시 발행했으면 새로 기록해 주세요. 기록은 지우지 않고 취소로 남깁니다.
        </p>
        <label className="block">
          <span className="t-label text-navy-600">까닭 (꼭 적어 주세요)</span>
          <input data-tax-void-reason className="input mt-1 w-full" placeholder="예: 금액 변경으로 수정발행 · 잘못 누름" value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {err && <p className="t-body break-keep rounded-xl bg-rose-50 px-3 py-2.5 font-bold text-rose-700">{err}</p>}
      </div>
    </Modal>
  )
}
