import type { AppData } from '../types'
import type { TaxRow } from './taxInvoice'

// ─────────────────────────────────────────────────────────────────────────────
// 세금계산서 거래처(청구)별 발행 기록 (0152) — 화면이 쓰는 셈
//
//  월 단위 「발행했습니다」 표시(0054)만으로는 20곳 중 몇 곳을 했는지, 같은 곳을 두 번 하지 않았는지,
//  발행 뒤 청구가 바뀌었는지를 알 수 없었습니다. 청구 하나마다 기록하고, 여기서 상태를 셉니다.
//
//  ⚠ 시스템이 「발행했다」고 스스로 칠하지 않습니다. 사람이 누른 기록만 발행입니다(0054 와 같은 원칙).
//  ⚠ 발행 뒤에 청구액이 바뀌었으면(청구 수정) · 청구를 취소했으면 「수정발행 필요」로 알립니다 —
//    홈택스의 세금계산서는 저절로 바뀌지 않기 때문입니다.
// ─────────────────────────────────────────────────────────────────────────────

export interface TaxIssue {
  id: number
  paymentId: string
  clientId: string | null
  clientName: string
  billingMonth: string
  /** 기록한 순간의 청구액 */
  billed: number
  supply: number
  vat: number
  total: number
  issuedOn: string
  /** 국세청 승인번호 (숫자 24자리 · 모르면 '') */
  ntsNo: string
  method: 'hometax' | 'api'
  memo: string
  recordedName: string
  recordedAt: string
  voidedAt: string | null
  voidedName: string
  voidReason: string
}

export type IssueState =
  | { kind: 'none' }
  | { kind: 'issued'; issue: TaxIssue }
  /** 발행 뒤 청구가 바뀜 — 홈택스에서 수정발행하고 이 기록을 취소한 뒤 다시 기록 */
  | { kind: 'reissue'; issue: TaxIssue; why: string }

/** 살아 있는(취소하지 않은) 기록 — 청구 하나에 한 줄 */
export function liveIssues(issues: TaxIssue[]): Map<string, TaxIssue> {
  const m = new Map<string, TaxIssue>()
  for (const i of issues) if (!i.voidedAt) m.set(i.paymentId, i)
  return m
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

/** 발행할 수 있는 한 줄(TaxRow)의 기록 상태 */
export function issueStateOf(row: TaxRow, live: Map<string, TaxIssue>): IssueState {
  const issue = live.get(row.paymentId)
  if (!issue) return { kind: 'none' }
  if (issue.billed !== row.billed) {
    return { kind: 'reissue', issue, why: `발행 뒤 청구액이 ${won(issue.billed)} → ${won(row.billed)}으로 바뀌었습니다` }
  }
  if (issue.supply !== row.supply || issue.vat !== row.vat) {
    return { kind: 'reissue', issue, why: `발행한 금액(공급가액 ${won(issue.supply)} · 세액 ${won(issue.vat)})이 지금 계산과 다릅니다 — 부가세 방식이 바뀌었는지 확인해 주세요` }
  }
  return { kind: 'issued', issue }
}

export interface IssueOrphan {
  issue: TaxIssue
  why: string
}

/**
 * 발행 기록은 살아 있는데 그 청구가 이제 발행 대상이 아닌 것 — 청구를 취소했거나,
 * 거래처 정보가 바뀌어 「확인 필요」로 내려간 경우. 홈택스에서 취소(수정)발행이 필요할 수 있습니다.
 */
export function orphanIssues(data: AppData, month: string, rows: TaxRow[], live: Map<string, TaxIssue>): IssueOrphan[] {
  const listed = new Set(rows.map((r) => r.paymentId))
  const pay = new Map(data.payments.map((p) => [p.id, p]))
  const out: IssueOrphan[] = []
  for (const issue of live.values()) {
    if (issue.billingMonth !== month || listed.has(issue.paymentId)) continue
    const p = pay.get(issue.paymentId)
    out.push({
      issue,
      why: !p || p.status === '취소'
        ? '청구를 취소했는데 발행 기록이 남아 있습니다 — 홈택스에서 취소발행이 필요할 수 있습니다'
        : '거래처 정보가 바뀌어 지금은 「확인 필요」입니다 — 발행한 내용이 맞는지 확인해 주세요',
    })
  }
  return out.sort((a, b) => a.issue.clientName.localeCompare(b.issue.clientName, 'ko'))
}

export interface IssueSummary {
  /** 발행할 수 있는 줄 수 */
  total: number
  issued: number
  /** 아직 기록 없음 */
  left: number
  /** 수정발행 필요 (청구 변경 + 대상에서 빠진 것) */
  reissue: number
}

export function issueSummary(rows: TaxRow[], live: Map<string, TaxIssue>, orphans: IssueOrphan[]): IssueSummary {
  let issued = 0
  let reissue = orphans.length
  for (const r of rows) {
    const s = issueStateOf(r, live)
    if (s.kind === 'issued') issued += 1
    else if (s.kind === 'reissue') reissue += 1
  }
  return { total: rows.length, issued, left: rows.length - issued - (reissue - orphans.length), reissue }
}

/** 국세청 승인번호 — 숫자만 남김 (하이픈 · 띄어쓰기 허용) */
export function normalizeNtsNo(v: string): string {
  return v.replace(/[^0-9]/g, '')
}
