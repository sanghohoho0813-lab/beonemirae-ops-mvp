import { execFileSync } from 'node:child_process'

//  0152 — 세금계산서 거래처(청구)별 발행 기록
//
//   돈을 담는 기록이라 「서버가 다시 센다 · 두 번은 안 된다 · 권한 밖은 못 본다」를 잽니다.
//   확인하는 것
//    · 서버가 금액을 다시 셈 — 별도 · 포함 · 면세, 화면이 보낸 금액이 1원이라도 다르면 거절
//    · 청구 하나에 살아 있는 기록은 한 줄 — 같은 내용 재시도는 그대로, 다른 내용은 거절
//    · 취소(수정발행)는 까닭이 있어야 · 줄은 지우지 않음 · 취소한 뒤 다시 기록 가능
//    · 거절: 취소한 청구 · 부가세 방식 미지정 · 세액이 이미 든 청구 · 미래 · 청구월 전 · 승인번호 자릿수
//    · 권한: 현장 · 병원은 쓰지도 읽지도 못함 · 사무실도 표를 직접 고치지 못함(함수로만)
//    · 감사기록 · 두 번 실행해도 안전

const DB = 'tax0152'
const ROOT = new URL('../../', import.meta.url).pathname
execFileSync('bash', [new URL('./setup_db.sh', import.meta.url).pathname, DB], { stdio: 'ignore' })
const PSQL = ['-h', '/var/tmp/pgt', '-p', '55432', '-U', 'postgres', '-d', DB, '-qtA', '-v', 'ON_ERROR_STOP=1']
const applyProposal = () => execFileSync('sudo', ['-u', 'pgtest', 'psql', ...PSQL, '-f', `${ROOT}supabase/proposals/PROPOSAL_0152_tax_invoice_issues.sql`], { encoding: 'utf8' })
applyProposal()

const asRole = (uid, sql) =>
  `set local role authenticated; set local request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}'; ${sql}`
const run = (sql, uid) =>
  execFileSync('sudo', ['-u', 'pgtest', 'psql', ...PSQL, '-c', uid ? asRole(uid, sql) : sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const psql = (s) => run(s)
const tryAs = (uid, sql) => {
  try { return { ok: true, out: run(sql, uid) } } catch (e) { return { ok: false, out: String(e.stderr ?? e.message) } }
}
const ok = (c, m, d = '') => { console.log(`${c ? ' OK ' : 'FAIL'} | ${m}${d ? ` — ${d}` : ''}`); if (!c) process.exitCode = 1 }
const err = (r) => (String(r.out).match(/ERROR:\s*(.*)/) ?? ['', ''])[1].slice(0, 110)

// ── 사람 · 거래처 · 청구 (가상 이름 · 중립 수치) ─────────────────────────────────
const AD = '00000000-0000-0000-0000-0000000000a9'
const OF = '00000000-0000-0000-0000-0000000000b2'
const FD = '00000000-0000-0000-0000-0000000000f1'
const HC = '00000000-0000-0000-0000-00000000c1a1'
const C = {
  sep: ['00000000-0000-0000-0000-0000000000c1', '가상의원 별도', '별도'],
  inc: ['00000000-0000-0000-0000-0000000000c2', '가상의원 포함', '포함'],
  free: ['00000000-0000-0000-0000-0000000000c3', '가상의원 면세', '면세'],
  none: ['00000000-0000-0000-0000-0000000000c4', '가상의원 미지정', null],
}
for (const [id, name, mode] of Object.values(C)) {
  psql(`insert into public.clients (id, name, type, address, collects_medical_waste, vat_mode)
        values ('${id}', '${name}', '의원', '가상시 가상구 1', true, ${mode ? `'${mode}'` : 'null'}) on conflict (id) do nothing`)
}
for (const [id, name, role, cid] of [[AD, '대표', 'admin', null], [OF, '사무실', 'office', null], [FD, '기사', 'field', null], [HC, '병원 담당', 'client', C.sep[0]]]) {
  psql(`insert into auth.users (id, email) values ('${id}', '${id}@b.c') on conflict do nothing`)
  psql(`insert into public.profiles (id, email, name, role, active, approved_at, client_id)
        values ('${id}', '${id}@b.c', '${name}', '${role}', true, now(), ${cid ? `'${cid}'` : 'null'})
        on conflict (id) do update set name = excluded.name, role = excluded.role, active = true, approved_at = now(), client_id = excluded.client_id`)
}
const month = psql(`select to_char((now() at time zone 'Asia/Seoul') - interval '1 month', 'YYYY-MM')`)
const today = psql(`select to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD')`)
const pay = (cid, amount, extra = '') =>
  psql(`insert into public.payments (client_id, billing_month, amount, status${extra ? ', snapshot' : ''})
        values ('${cid}', '${month}', ${amount}, '미수금'${extra ? `, '${extra}'::jsonb` : ''}) returning id`).split('\n')[0]
const P = {
  sep: pay(C.sep[0], 1234567),
  inc: pay(C.inc[0], 1234567),
  inc2: pay(C.inc[0], 1100000),
  free: pay(C.free[0], 880000),
  none: pay(C.none[0], 500000),
  inside: pay(C.sep[0], 330000, '{"invoice":{"vatTotal":30000}}'),
  cancel: pay(C.free[0], 100000),
}
psql(`update public.payments set status = '취소', canceled_at = now() where id = '${P.cancel}'`)
const rec = (uid, pid, supply, vat, { on = today, nts = '', memo = '' } = {}) =>
  tryAs(uid, `select public.tax_invoice_record('${pid}', '${on}', ${supply}, ${vat}, '${nts}', '${memo}')`)
const live = (pid) => Number(psql(`select count(*) from public.tax_invoice_issues where payment_id = '${pid}' and voided_at is null`))

// ── ① 서버가 다시 센다 — 별도 · 포함 · 면세 ──────────────────────────────────────
{
  const r = rec(OF, P.sep, 1234567, 123457)
  ok(r.ok && /"changed": true/.test(r.out), '① 별도 — 공급가액 1,234,567 · 세액 123,457 (÷10 반올림) 기록', r.ok ? '' : err(r))
  const row = psql(`select supply || '|' || vat || '|' || total || '|' || billed || '|' || recorded_name || '|' || method from public.tax_invoice_issues where payment_id = '${P.sep}'`)
  ok(row === '1234567|123457|1358024|1234567|사무실|hometax', '① 금액 · 합계 · 그때의 청구액 · 누가(이름은 서버가) · 방식', row)
  const w = rec(OF, P.inc, 1122333, 112234)
  ok(!w.ok && /공급가액 1122334원 · 세액 112233원/.test(w.out), '① 포함 — 1원이라도 다르면 거절하고 맞는 금액을 알려 줌', err(w))
  const r2 = rec(OF, P.inc, 1122334, 112233)
  ok(r2.ok, '① 포함 — 1,234,567 ÷ 1.1 반올림 = 1,122,334 · 세액은 차액 112,233 (합계가 청구액과 1원까지 같음)', r2.ok ? '' : err(r2))
  ok(rec(AD, P.inc2, 1000000, 100000).ok, '① 포함 — 1,100,000 → 1,000,000 + 100,000 (대표 계정도 기록)')
  ok(rec(OF, P.free, 880000, 0).ok, '① 면세 — 세액 0')
  const sum = psql(`select sum(total) from public.tax_invoice_issues where payment_id in ('${P.inc}', '${P.inc2}')`)
  ok(sum === String(1234567 + 1100000), '① 포함 청구는 합계가 청구액과 정확히 같음', sum)
}

// ── ② 두 번은 안 된다 · 재시도는 안전 ───────────────────────────────────────────
{
  const again = rec(OF, P.sep, 1234567, 123457)
  ok(again.ok && /"changed": false/.test(again.out) && live(P.sep) === 1, '② 같은 내용을 다시 누름(재시도) — 한 줄 그대로', again.ok ? '' : err(again))
  const yday = psql(`select to_char((now() at time zone 'Asia/Seoul')::date - 1, 'YYYY-MM-DD')`)
  const dup = rec(AD, P.sep, 1234567, 123457, { on: yday >= `${month}-01` ? yday : today, nts: '202612084100001300000123' })
  ok(!dup.ok && /이미 발행 기록이 있습니다/.test(dup.out) && live(P.sep) === 1, '② 다른 내용으로 또 기록 — 「이미 발행 기록이 있습니다」 (이중 발행 막음)', err(dup))
  const raw = tryAs(null, `insert into public.tax_invoice_issues (payment_id, billing_month, billed, supply, vat, total, issued_on)
                          values ('${P.sep}', '${month}', 1, 1, 0, 1, '${today}')`)
  ok(!raw.ok && /tax_invoice_issues_live/.test(raw.out), '② DB 도 막음 — 살아 있는 기록 두 줄은 들어가지 않음 (고유 색인)', err(raw))
}

// ── ③ 취소(수정발행) — 까닭 필수 · 줄은 남김 · 다시 기록 가능 ───────────────────────
{
  const id = psql(`select id from public.tax_invoice_issues where payment_id = '${P.sep}' and voided_at is null`)
  const noReason = tryAs(OF, `select public.tax_invoice_void(${id}, ' ')`)
  ok(!noReason.ok && /까닭/.test(noReason.out), '③ 까닭 없이는 취소 못 함', err(noReason))
  const v = tryAs(OF, `select public.tax_invoice_void(${id}, '금액 변경으로 수정발행')`)
  ok(v.ok && live(P.sep) === 0, '③ 까닭을 적으면 취소', v.ok ? '' : err(v))
  const kept = psql(`select voided_name || '|' || void_reason from public.tax_invoice_issues where id = ${id}`)
  ok(kept === '사무실|금액 변경으로 수정발행', '③ 줄은 지우지 않고 누가 · 왜 취소했는지 남김', kept)
  const v2 = tryAs(OF, `select public.tax_invoice_void(${id}, '한 번 더')`)
  ok(v2.ok && /"changed": false/.test(v2.out), '③ 이미 취소한 것을 또 눌러도 그대로')
  const r = rec(OF, P.sep, 1234567, 123457, { nts: '20261208-41000013-00000123' })
  ok(r.ok && live(P.sep) === 1, '③ 취소한 뒤 다시 기록 가능 (수정발행)', r.ok ? '' : err(r))
  const nts = psql(`select nts_no from public.tax_invoice_issues where payment_id = '${P.sep}' and voided_at is null`)
  ok(nts === '202612084100001300000123', '③ 승인번호는 하이픈을 빼고 숫자 24자리로 저장', nts)
  ok(Number(psql(`select count(*) from public.tax_invoice_issues where payment_id = '${P.sep}'`)) === 2, '③ 기록은 두 줄(취소 1 · 살아 있음 1)')
}

// ── ④ 거절해야 하는 것 ───────────────────────────────────────────────────────────
{
  const cases = [
    ['취소한 청구', rec(OF, P.cancel, 100000, 0), /취소한 청구/],
    ['부가세 방식 미지정', rec(OF, P.none, 500000, 50000), /부가세 처리 방식/],
    ['세액이 이미 든 청구', rec(OF, P.inside, 330000, 33000), /세액이 이미 들어/],
    ['미래 날짜', rec(OF, P.none, 1, 0, { on: psql(`select to_char((now() at time zone 'Asia/Seoul')::date + 1, 'YYYY-MM-DD')`) }), /오늘이나 그 전/],
    ['청구월 전 날짜', rec(OF, P.free, 880000, 0, { on: psql(`select to_char(to_date('${month}-01', 'YYYY-MM-DD') - 1, 'YYYY-MM-DD')`) }), /청구월/],
    ['승인번호 23자리', rec(OF, P.inc2, 1000000, 100000, { nts: '20261208410000130000012' }), /24자리/],
    ['없는 청구', rec(OF, '00000000-0000-0000-0000-00000000dead', 1, 0), /찾을 수 없습니다/],
  ]
  for (const [name, r, re] of cases) ok(!r.ok && re.test(r.out), `④ ${name} — 거절`, err(r))
  ok(live(P.cancel) === 0 && live(P.none) === 0 && live(P.inside) === 0, '④ 거절한 것은 한 줄도 안 남음')
}

// ── ⑤ 권한 ─────────────────────────────────────────────────────────────────────
{
  const f = rec(FD, P.none, 500000, 50000)
  ok(!f.ok && /대표 · 사무실 계정만/.test(f.out), '⑤ 현장 계정 — 기록 못 함', err(f))
  ok(Number(run(`select count(*) from public.tax_invoice_issues`, FD)) === 0, '⑤ 현장 계정 — 표를 읽어도 0줄 (돈 정보)')
  ok(Number(run(`select count(*) from public.tax_invoice_issues`, HC)) === 0, '⑤ 병원 계정 — 0줄')
  const hv = tryAs(HC, `select public.tax_invoice_void(1, '병원이 지움')`)
  ok(!hv.ok, '⑤ 병원 계정 — 취소도 못 함', err(hv))
  ok(Number(run(`select count(*) from public.tax_invoice_issues`, OF)) >= 5, '⑤ 사무실 계정 — 읽음')
  const di = tryAs(OF, `insert into public.tax_invoice_issues (payment_id, billing_month, billed, supply, vat, total, issued_on) values ('${P.none}', '${month}', 1, 1, 0, 1, '${today}')`)
  ok(!di.ok, '⑤ 사무실도 표에 직접 넣지 못함 (함수로만)', err(di))
  const du = tryAs(OF, `with u as (update public.tax_invoice_issues set supply = 1 returning 1) select count(*) from u`)
  const dd = tryAs(OF, `delete from public.tax_invoice_issues`)
  ok(!du.ok || du.out === '0', '⑤ 사무실도 금액을 직접 고치지 못함', du.ok ? du.out : err(du))
  //  기록 5줄 — 별도(취소 1 · 다시 1) · 포함 2 · 면세 1
  ok(!dd.ok && psql(`select count(*) from public.tax_invoice_issues`) === '5', '⑤ 사무실도 지우지 못함 (5줄 그대로)', err(dd))
}

// ── ⑥ 감사기록 · 청구는 그대로 · 두 번 실행 ───────────────────────────────────────
{
  const a = psql(`select count(*) filter (where action = 'tax_invoice.record') || '|' || count(*) filter (where action = 'tax_invoice.void')
                    || '|' || count(*) filter (where action like 'tax_invoice.%' and actor_id is null) from public.audit_logs`)
  //  같은 내용 재시도(②)는 바뀐 게 없어 감사기록도 남기지 않습니다 — 실제 기록 5번 · 취소 1번
  ok(a === '5|1|0', '⑥ 감사기록 — 기록 5 · 취소 1 (재시도는 안 셈), 모두 누가 했는지 있음', a)
  const pays = psql(`select string_agg(amount || ':' || status, ',' order by amount) from public.payments`)
  ok(pays === '100000:취소,330000:미수금,500000:미수금,880000:미수금,1100000:미수금,1234567:미수금,1234567:미수금', '⑥ 청구 금액 · 상태는 하나도 안 바뀜', pays)
  const before = psql(`select count(*) from public.tax_invoice_issues`)
  const out = applyProposal()
  ok(/0152 · 표 1\/1 · 함수 2\/2/.test(out) && psql(`select count(*) from public.tax_invoice_issues`) === before, '⑥ 제안 SQL 을 다시 실행해도 기록 그대로', out.trim().split('\n').pop())
}
