import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useData } from '../context/DataContext'
import { loadTaxIssues } from '../lib/repo'
import type { TaxIssue } from '../lib/taxIssues'

// ─────────────────────────────────────────────────────────────────────────────
// 세금계산서 발행 기록 (0152) — 월말 청구 화면의 표와 진행상황이 같은 답을 씁니다
//
//  · 운영 연결 + 대표 · 사무실 계정에서만 묻습니다(표도 그 두 역할만 읽힘).
//  · 표가 없으면(PROPOSAL_0152 전) 'missing' — 화면은 지금까지처럼 월 단위 표시로 돕니다.
//  · 다른 사람이 기록했을 수 있으니, 앱이 자료를 다시 읽을 때(창으로 돌아옴 등) 함께 다시 읽습니다.
// ─────────────────────────────────────────────────────────────────────────────

export type TaxIssuesState =
  | { state: 'off' }
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'error'; message: string }
  | { state: 'ready'; issues: TaxIssue[] }

type Entry = { at: number; p: Promise<TaxIssue[] | 'missing'> }
const cache = new Map<string, Entry>()
const listeners = new Set<(month: string) => void>()

function fetchMonth(month: string, force = false): Promise<TaxIssue[] | 'missing'> {
  const hit = cache.get(month)
  //  같은 순간 두 자리(표 · 진행상황)가 물어도 한 번만
  if (hit && (!force || Date.now() - hit.at < 1500)) return hit.p
  const p = loadTaxIssues(month)
  cache.set(month, { at: Date.now(), p })
  p.catch(() => cache.delete(month))
  return p
}

/** 기록 · 취소 뒤 — 열려 있는 자리들이 다시 읽습니다 */
export function refreshTaxIssues(month: string) {
  cache.delete(month)
  listeners.forEach((fn) => fn(month))
}

export function useTaxIssues(month: string): TaxIssuesState {
  const { mode, role } = useAuth()
  const { data } = useData()
  const on = mode === 'live' && (role === 'admin' || role === 'office')
  const [v, setV] = useState<TaxIssuesState>({ state: 'loading' })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const fn = (m: string) => {
      if (m === month) setTick((n) => n + 1)
    }
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, [month])

  useEffect(() => {
    if (!on) return
    let alive = true
    fetchMonth(month, true)
      .then((r) => alive && setV(r === 'missing' ? { state: 'missing' } : { state: 'ready', issues: r }))
      .catch((e: unknown) => alive && setV({ state: 'error', message: e instanceof Error ? e.message : '발행 기록을 읽지 못했습니다.' }))
    return () => {
      alive = false
    }
    //  data — 앱이 자료를 다시 읽으면(다른 사람이 기록했을 수 있음) 함께
  }, [on, month, tick, data])

  return on ? v : { state: 'off' }
}
