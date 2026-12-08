import { chromium, EXEC } from './_pw.mjs'

//  세금계산서 거래처별 「발행함」 (0152)
//
//   월말 청구 화면 › 세금계산서 발행 자료 표의 「발행」 칸. 서버(가짜)는 실제 함수와 같은 규칙으로 답합니다 —
//   금액을 다시 세어 1원이라도 다르면 거절 · 청구 하나에 살아 있는 기록 한 줄 · 취소는 까닭 필수.
//
//   잽니다
//    · SQL 전 — 칸 없이 예전 그대로 + 무엇을 실행할지 안내
//    · 한 곳 「발행함」 — 금액은 고칠 수 없음 · 승인번호 24자리 검사 · 서버에 보낸 값이 1원까지 화면과 같음
//    · 남은 곳 한 번에 · 서버가 거절한 곳은 까닭과 함께 (나머지는 기록)
//    · 진행상황 — 준비됨 → 남음(1/3) → 끝(3/3) · 발행 뒤 청구가 바뀌면 「수정발행 필요」(확인)
//    · 기록 취소 — 까닭 필수 · 취소한 청구에 남은 기록 알림
//    · 사무실 계정도 · 폰에서도

const BASE = 'http://localhost:4173'
const UID = '00000000-0000-0000-0000-0000000000ad'
const out = []
const ok = (c, m, d = '') => { console.log(`${c ? ' OK ' : 'FAIL'} | ${m}${d ? ` — ${d}` : ''}`); out.push(c); if (!c) process.exitCode = 1 }
const flat = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
const SHOTS = process.env.SHOTS
const shot = async (p, n) => SHOTS && p.screenshot({ path: `${SHOTS}/${n}.png` })

const TODAY = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
const [Y, M] = TODAY.slice(0, 7).split('-').map(Number)
const PREV = M === 1 ? `${Y - 1}-12` : `${Y}-${String(M - 1).padStart(2, '0')}`
const GOOD = '124-81-00998'

const mkClient = (id, name, vat) => ({
  id, name, type: '의원', address: '', manager: '', phone: '', collection_cycle: '주 1회',
  collects_medical_waste: true, collects_diaper: false, storage_size: '보통', note: '',
  is_demo_generated: false, demo_session_id: null, active: true,
  contract_start: null, contract_end: null, payment_terms: '', payment_due_day: null,
  pricing: null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  biz_no: GOOD, biz_ceo: '대표', biz_type: '의료업', biz_item: '의원', tax_email: 'x@x.kr', vat_mode: vat,
})
const CA = '00000000-0000-0000-0000-0000000000a1'
const CB = '00000000-0000-0000-0000-0000000000b1'
const CC = '00000000-0000-0000-0000-0000000000c1'
const clients = [mkClient(CA, '가상의원 A', '별도'), mkClient(CB, '가상의원 B', '포함'), mkClient(CC, '가상의원 C', '면세')]
const mkPay = (id, clientId, name, amount) => ({
  id, client_id: clientId, billing_month: PREV, amount, status: '미수금', method: '무통장', paid_at: null, memo: '', canceled_at: null,
  snapshot: { invoice: { clientId, clientName: name, manager: '', month: PREV, from: `${PREV}-01`, to: `${PREV}-28`, issuedAt: `${PREV}-28`, dueDate: null, paymentTerms: '',
    medicalLines: [], diaperLines: [], medicalSubtotal: amount, diaperSubtotal: 0, medicalKg: 100, diaperKg: 0, vatTotal: 0, total: amount, freeSupplies: [] }, scheduleIds: [], materialIds: [] },
})
const PA = '10000000-0000-0000-0000-0000000000a1'
const PB = '10000000-0000-0000-0000-0000000000b1'
const PC = '10000000-0000-0000-0000-0000000000c1'

/** 가짜 서버 — 실제 함수(PROPOSAL_0152)와 같은 규칙 */
function server() {
  return {
    payments: [mkPay(PA, CA, '가상의원 A', 1234567), mkPay(PB, CB, '가상의원 B', 1234567), mkPay(PC, CC, '가상의원 C', 880000)],
    issues: [],
    calls: [],
    missing: false,
    rejectFor: null,
    nextId: 1,
  }
}
const expected = (S, pid) => {
  const p = S.payments.find((x) => x.id === pid)
  const mode = clients.find((c) => c.id === p.client_id).vat_mode
  if (mode === '면세') return { supply: p.amount, vat: 0 }
  if (mode === '포함') { const supply = Math.round(p.amount / 1.1); return { supply, vat: p.amount - supply } }
  return { supply: p.amount, vat: Math.round(p.amount / 10) }
}

async function open(S, { role = 'admin', w = 1500 } = {}) {
  const profile = { id: UID, email: 'a@b.c', name: role === 'office' ? '사무실' : '대표', role, font_scale: 'normal', active: true, approved_at: '2026-01-01T00:00:00Z', client_id: null, created_at: '2026-01-01T00:00:00Z' }
  const ctx = await b.newContext({ viewport: { width: w, height: w < 700 ? 844 : 1100 }, isMobile: w < 700, hasTouch: w < 700 })
  await ctx.route('**/auth/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: UID, aud: 'authenticated', email: 'a@b.c', app_metadata: {}, user_metadata: {} }) }))
  await ctx.route('**/rest/v1/**', (r) => {
    const url = r.request().url()
    const single = (r.request().headers()['accept'] ?? '').includes('vnd.pgrst.object')
    const json = (v, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) })
    const fail = (message) => json({ code: 'P0001', message, details: null, hint: null }, 400)
    if (url.includes('/rpc/app_schema_version')) return json(64)
    if (url.includes('/rpc/tax_invoice_record')) {
      const a = r.request().postDataJSON()
      S.calls.push({ fn: 'record', ...a })
      if (S.rejectFor === a.p_payment_id) return fail('금액이 지금 청구와 맞지 않습니다 — 화면을 새로 고친 뒤 다시 눌러 주세요.')
      const e = expected(S, a.p_payment_id)
      if (a.p_supply !== e.supply || a.p_vat !== e.vat) return fail(`금액이 지금 청구와 맞지 않습니다 — 공급가액 ${e.supply}원 · 세액 ${e.vat}원이어야 합니다.`)
      const liveRow = S.issues.find((i) => i.payment_id === a.p_payment_id && !i.voided_at)
      if (liveRow) return fail('이미 발행 기록이 있습니다')
      const p = S.payments.find((x) => x.id === a.p_payment_id)
      const c = clients.find((x) => x.id === p.client_id)
      S.issues.push({ id: S.nextId++, payment_id: p.id, client_id: c.id, client_name: c.name, billing_month: PREV, billed: p.amount, supply: e.supply, vat: e.vat,
        total: e.supply + e.vat, issued_on: a.p_issued_on, nts_no: a.p_nts_no, method: 'hometax', memo: '', recorded_name: profile.name, recorded_at: new Date().toISOString(),
        voided_at: null, voided_name: '', void_reason: '' })
      return json({ id: S.nextId - 1, changed: true })
    }
    if (url.includes('/rpc/tax_invoice_void')) {
      const a = r.request().postDataJSON()
      S.calls.push({ fn: 'void', ...a })
      const row = S.issues.find((i) => i.id === a.p_id)
      if (!a.p_reason || a.p_reason.trim().length < 2) return fail('취소하는 까닭을 적어 주세요')
      Object.assign(row, { voided_at: new Date().toISOString(), voided_name: profile.name, void_reason: a.p_reason })
      return json({ id: row.id, changed: true })
    }
    if (url.includes('/tax_invoice_issues')) {
      S.calls.push({ fn: 'read' })
      if (S.missing) return json({ code: 'PGRST205', message: "Could not find the table 'public.tax_invoice_issues' in the schema cache" }, 404)
      return json(S.issues.filter((i) => i.billing_month === PREV))
    }
    if (url.includes('/audit_logs')) return json([])
    if (url.includes('/profiles')) return json(single ? profile : [profile])
    if (url.includes('/payment_receipts')) return json([])
    if (url.includes('/payments')) return json(S.payments)
    if (url.includes('/clients')) return json(single ? clients[0] : clients)
    if (url.includes('/office_stock')) return json(single ? { id: 1 } : [{ id: 1 }])
    return json([])
  })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.addInitScript(([k, u]) => {
    localStorage.setItem(k, JSON.stringify({ access_token: 't', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'r', user: u }))
    localStorage.setItem('beonemirae-ops:tour-seen', 'staff,field,client,demo')
  }, ['beonemirae-ops:auth', { id: UID, aud: 'authenticated', email: 'a@b.c', app_metadata: {}, user_metadata: {} }])
  await p.goto(`${BASE}/billing`, { waitUntil: 'domcontentloaded' })
  await p.waitForSelector('[data-tax]', { timeout: 20000 })
  await p.waitForTimeout(1200)
  return { ctx, p, errs }
}
const taxState = async (p) => [await p.getAttribute('[data-progress-state="tax"]', 'data-progress-state').then(() => p.textContent('[data-progress-state="tax"]')), flat(await p.textContent('[data-progress-step="tax"]'))]
const b = await chromium.launch({ executablePath: EXEC })

// ═══ 1. SQL 전 — 예전 그대로 ═══════════════════════════════════════════════════
{
  const S = server(); S.missing = true
  const { ctx, p, errs } = await open(S)
  ok((await p.locator('[data-tax-row]').count()) === 3 && (await p.locator('[data-tax-issue-btn]').count()) === 0, '1 SQL 전 — 표는 그대로 · 「발행함」 칸 없음')
  //  2026-12 — 제안 전이라 SQL 안내 한 줄도 숨김: 화면은 예전과 똑같아야 함
  ok((await p.locator('[data-tax-issue-missing], [data-tax-issue-summary]').count()) === 0 && !/PROPOSAL_0152/.test(flat(await p.textContent('main'))), '1 SQL 전 — 새 기능 안내도 안 보임 (예전 화면 그대로)')
  const [st] = await taxState(p)
  ok(flat(st) === '준비됨', '1 진행상황은 예전 그대로 (준비됨)', flat(st))
  ok(errs.length === 0, '1 화면 오류 없음', errs[0])
  await ctx.close()
}

// ═══ 2~6. 기록 흐름 ═══════════════════════════════════════════════════════════
const S = server()
{
  const { ctx, p, errs } = await open(S)
  ok((await p.locator('[data-tax-issue-btn]').count()) === 3, '2 거래처마다 「발행함」 (3곳)')
  ok(/발행 기록 0\/3곳 · 남은 3곳/.test(flat(await p.textContent('[data-tax-issue-summary]'))), '2 「발행 기록 0/3곳 · 남은 3곳」')
  ok(flat(await p.textContent('[data-progress-state="tax"]')) === '준비됨', '2 기록 전 진행상황 — 준비됨')
  await shot(p, 'ti_ready')

  //  한 곳 — A (별도 · 1,234,567 → 세액 123,457)
  await p.click(`[data-tax-issue-btn="${CA}"]`)
  await p.waitForSelector('[data-tax-issue-modal]')
  const amt = flat(await p.textContent('[data-tax-issue-amount]'))
  ok(/공급가액 1,234,567원 · 세액 123,457원 · 합계 1,358,024원/.test(amt), '3 창 — 금액은 표와 같고(1원까지) 고칠 칸이 없음', amt)
  ok((await p.inputValue('[data-tax-issue-day]')) === TODAY, '3 발행일 기본값 — 오늘 (한국 날짜)')
  await p.fill('[data-tax-issue-nts]', '20261210-41000013-0000012')
  ok(/숫자 24자리여야 합니다 \(지금 23자리\)/.test(flat(await p.textContent('[data-tax-issue-modal]'))) && (await p.isDisabled('[data-tax-issue-save]')), '3 승인번호 23자리 — 바로 알려 주고 기록 단추 잠금')
  await p.fill('[data-tax-issue-nts]', '20261210-41000013-00000123')
  await p.click('[data-tax-issue-save]')
  await p.waitForTimeout(1200)
  const call = S.calls.find((c) => c.fn === 'record')
  ok(call && call.p_payment_id === PA && call.p_supply === 1234567 && call.p_vat === 123457 && call.p_nts_no === '202612104100001300000123' && call.p_issued_on === TODAY,
    '3 서버에 보낸 값 — 청구 · 공급가액 · 세액(1원까지) · 승인번호(숫자만) · 발행일', JSON.stringify(call))
  ok((await p.locator('[data-tax-issue-modal]').count()) === 0 && (await p.locator(`[data-tax-issued="${CA}"]`).count()) === 1, '3 기록하면 창이 닫히고 그 줄이 「발행」으로')
  ok(/발행 기록 1\/3곳 · 남은 2곳/.test(flat(await p.textContent('[data-tax-issue-summary]'))), '3 「1/3곳 · 남은 2곳」')
  await p.waitForTimeout(400)
  ok(flat(await p.textContent('[data-progress-state="tax"]')) === '남음' && /발행 1\/3건 · 남은 2곳/.test(flat(await p.textContent('[data-progress-step="tax"]'))), '3 진행상황 — 남음 (발행 1/3건)', flat(await p.textContent('[data-progress-step="tax"]')).slice(0, 60))

  //  남은 곳 한 번에 — 서버가 C 를 거절하면 B 만 기록되고 C 는 까닭과 함께
  S.rejectFor = PC
  await p.click('[data-tax-issue-all]')
  await p.waitForSelector('[data-tax-issue-modal]')
  ok(/가상의원 B · 가상의원 C/.test(flat(await p.textContent('[data-tax-issue-amount]'))), '4 「남은 2곳 모두」 — 어느 곳인지 이름까지')
  await p.click('[data-tax-issue-save]')
  await p.waitForTimeout(1500)
  const fails = flat(await p.textContent('[data-tax-issue-fails]'))
  ok(/1곳은 기록했고, 1곳은 거절됐습니다/.test(fails) && /가상의원 C — 금액이 지금 청구와 맞지 않습니다/.test(fails), '4 거절된 곳은 서버가 말한 까닭 그대로 · 나머지는 기록', fails.slice(0, 80))
  const bCall = S.calls.find((c) => c.fn === 'record' && c.p_payment_id === PB)
  ok(bCall && bCall.p_supply === 1122334 && bCall.p_vat === 112233, '4 B (부가세 포함 1,234,567) — 1,122,334 + 112,233 (합계가 청구액과 같음)', JSON.stringify(bCall))
  await p.click('[data-tax-issue-modal] ~ * button:has-text("닫기"), button:has-text("닫기")')
  await p.waitForTimeout(600)
  S.rejectFor = null
  await p.click(`[data-tax-issue-btn="${CC}"]`)
  await p.click('[data-tax-issue-save]')
  await p.waitForTimeout(1500)
  ok(/발행 기록 3\/3곳/.test(flat(await p.textContent('[data-tax-issue-summary]'))) && (await p.locator('[data-tax-issue-all]').count()) === 0, '4 다시 눌러 C 도 — 3/3곳')
  ok(flat(await p.textContent('[data-progress-state="tax"]')) === '끝' && /3건 모두 발행 기록/.test(flat(await p.textContent('[data-progress-step="tax"]'))), '4 진행상황 — 끝 (3건 모두 발행 기록)')
  await shot(p, 'ti_done')
  ok(errs.length === 0, '2~4 화면 오류 없음', errs[0])
  await ctx.close()
}

// ═══ 5. 발행 뒤 청구가 바뀜 → 수정발행 필요 · 기록 취소 ═════════════════════════════
{
  S.payments[0].amount = 1300000 // A 청구를 고침 (발행 뒤)
  const { ctx, p } = await open(S)
  ok((await p.locator(`[data-tax-reissue="${CA}"]`).count()) === 1, '5 A — 「수정발행 필요」')
  ok(/1,234,567원 → 1,300,000원/.test(flat(await p.textContent('[data-tax-reissue-box]'))), '5 무엇이 바뀌었는지 금액으로')
  ok(flat(await p.textContent('[data-progress-state="tax"]')) === '확인' && /수정발행 필요 1건/.test(flat(await p.textContent('[data-progress-step="tax"]'))), '5 진행상황 — 확인 (수정발행 필요 1건)')
  await p.click(`[data-tax-void-btn="${CA}"]`)
  await p.waitForSelector('[data-tax-void-modal]')
  ok(/홈택스의 세금계산서는 그대로입니다/.test(flat(await p.textContent('[data-tax-void-modal]'))) && (await p.isDisabled('[data-tax-void-save]')), '5 기록 취소 — 「홈택스는 그대로」 안내 · 까닭 없이는 못 누름')
  await p.fill('[data-tax-void-reason]', '금액 변경으로 수정발행')
  await p.click('[data-tax-void-save]')
  await p.waitForTimeout(1500)
  const v = S.calls.find((c) => c.fn === 'void')
  ok(v && v.p_reason === '금액 변경으로 수정발행', '5 서버에 까닭과 함께 보냄')
  ok((await p.locator(`[data-tax-issue-btn="${CA}"]`).count()) === 1, '5 취소하면 다시 「발행함」 (수정발행 후 새로 기록)')
  await p.click(`[data-tax-issue-btn="${CA}"]`)
  ok(/공급가액 1,300,000원 · 세액 130,000원/.test(flat(await p.textContent('[data-tax-issue-amount]'))), '5 새 기록은 바뀐 청구 금액으로')
  await p.click('[data-tax-issue-save]')
  await p.waitForTimeout(1500)
  ok(S.issues.filter((i) => i.payment_id === PA).length === 2 && S.issues.filter((i) => i.payment_id === PA && !i.voided_at).length === 1, '5 기록은 두 줄(취소 1 · 살아 있음 1)')
  await ctx.close()
}

// ═══ 6. 취소한 청구에 기록이 남음 · 사무실 계정 · 폰 ════════════════════════════════
{
  S.payments[2].status = '취소'; S.payments[2].canceled_at = new Date().toISOString()
  const { ctx, p, errs } = await open(S, { role: 'office', w: 390 })
  ok(/청구를 취소했는데 발행 기록이 남아 있습니다/.test(flat(await p.textContent('[data-tax-reissue-box]'))) && (await p.locator(`[data-tax-orphan-void="${PC}"]`).count()) === 1,
    '6 취소한 청구(C)에 남은 기록 — 「취소발행이 필요할 수 있습니다」 + 기록 취소')
  ok((await p.locator('[data-tax-issued]').count()) === 2, '6 사무실 계정도 같은 기록을 봄 (A · B)')
  const m = await p.evaluate(() => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...document.querySelectorAll('[data-tax] button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5 }).map((e) => e.textContent.trim().slice(0, 12)),
  }))
  ok(m.over <= 1, '6 폰 — 화면 가로 밀림 없음 (표는 안에서 옆으로)', `${m.over}px`)
  ok(m.small.length === 0, '6 폰 — 누르는 단추 44px 이상', m.small.join(','))
  await shot(p, 'ti_phone')
  ok(errs.length === 0, '6 화면 오류 없음', errs[0])
  await ctx.close()
}

await b.close()
console.log(`\n총 ${out.length}건 · 실패 ${out.filter((x) => !x).length}건`)
