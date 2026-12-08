-- ════════════════════════════════════════════════════════════════════════════
-- 0152 — 세금계산서 거래처별 발행 기록 (이중 발행 막기 · 수정발행 알림)
--
--  ⚠ 대표님이 Supabase SQL Editor 에서 실행하십니다. 지우는 것 없습니다.
--     새 표 1개와 함수 2개만 더합니다. 청구 · 입금 · 금액은 하나도 바꾸지 않습니다. 여러 번 실행해도 됩니다.
--     안 해도 앱은 지금처럼 돕니다(월 전체 「발행했습니다」 표시 그대로).
--
--  ── 왜 ─────────────────────────────────────────────────────────────────────────
--   지금은 「이 달 세금계산서를 발행했다」를 월 단위로 한 번만 표시합니다(0054). 그래서
--    · 20곳 중 몇 곳까지 했는지 중간에 알 수 없고,
--    · 같은 병원에 두 번 발행해도 막을 길이 없고,
--    · 발행한 뒤 청구 금액이 바뀌거나 청구를 취소해도 「수정발행이 필요하다」는 것을 모릅니다.
--   거래처(청구) 하나마다 「발행했다」를 남깁니다. 나중에 세금계산서 API 를 붙이면 같은 표에
--   method = 'api' 로 남깁니다 — 이중 발행 방지는 그때도 이 표가 합니다.
--
--  ── 무엇을 하나 ────────────────────────────────────────────────────────────────
--   1. tax_invoice_issues — 청구 하나에 「살아 있는」 발행 기록은 한 줄뿐(취소한 기록은 남김).
--      금액(공급가액 · 세액 · 합계)과 그때의 청구액을 굳혀 둡니다 — 나중에 청구가 바뀌면 앱이 알아챕니다.
--      대표 · 사무실 계정만 읽고, 직접 쓰지는 못합니다(아래 함수로만).
--   2. tax_invoice_record(…) — 「발행했어요」. 서버가 금액을 다시 셉니다(앱 lib/taxInvoice.ts 와 같은 규칙):
--        별도  공급가액 = 청구액,      세액 = 청구액 ÷ 10 (원 단위 반올림)
--        포함  공급가액 = 청구액 ÷ 1.1 (반올림), 세액 = 청구액 − 공급가액
--        면세  공급가액 = 청구액,      세액 = 0
--      화면이 보낸 금액이 이것과 1원이라도 다르면 거절합니다. 취소한 청구 · 부가세 방식 미지정 ·
--      세액이 이미 든 청구(직접 나눠야 함) · 미래 날짜 · 청구월 전 날짜도 거절합니다.
--      같은 내용으로 다시 눌러도 한 줄 그대로(재시도 안전), 다른 내용이면 「이미 기록 있음」으로 거절.
--   3. tax_invoice_void(id, 까닭) — 기록 취소(수정발행 · 잘못 누름). 까닭은 꼭 적습니다. 줄은 지우지 않습니다.
--   둘 다 감사기록(audit_logs)에 남깁니다.
--
--  끝에 한 줄로 「0152 · 표 1/1 · 함수 2/2 · 기록 0줄」이 나오면 됩니다.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists public.tax_invoice_issues (
  id            bigserial primary key,
  payment_id    uuid not null references public.payments(id) on delete restrict,
  client_id     uuid references public.clients(id) on delete set null,
  --  이름을 굳혀 둡니다 — 거래처 이름이 바뀌어도 그때 누구에게 발행했는지 남게
  client_name   text not null default '',
  billing_month text not null check (billing_month ~ '^[0-9]{4}-[0-9]{2}$'),
  --  기록한 순간의 청구액 — 지금 청구액과 다르면 앱이 「수정발행 필요」로 알립니다
  billed        bigint not null,
  supply        bigint not null check (supply >= 0),
  vat           bigint not null check (vat >= 0),
  total         bigint not null,
  issued_on     date not null,
  --  국세청 승인번호 — 숫자 24자리. 몰라도 기록할 수 있게 비워 둘 수 있습니다
  nts_no        text not null default '' check (nts_no = '' or nts_no ~ '^[0-9]{24}$'),
  method        text not null default 'hometax' check (method in ('hometax', 'api')),
  memo          text not null default '',
  recorded_at   timestamptz not null default now(),
  recorded_by   uuid references public.profiles(id),
  recorded_name text not null default '',
  voided_at     timestamptz,
  voided_by     uuid references public.profiles(id),
  voided_name   text not null default '',
  void_reason   text not null default '',
  constraint tax_invoice_issues_sum check (total = supply + vat),
  constraint tax_invoice_issues_void check (
    (voided_at is null and void_reason = '') or (voided_at is not null and length(trim(void_reason)) >= 2)
  )
);

--  청구 하나에 살아 있는 기록은 한 줄 — 같은 병원 같은 달 두 번 발행을 DB 가 막습니다
create unique index if not exists tax_invoice_issues_live on public.tax_invoice_issues (payment_id) where voided_at is null;
create index if not exists tax_invoice_issues_month on public.tax_invoice_issues (billing_month);

alter table public.tax_invoice_issues enable row level security;
drop policy if exists tax_invoice_issues_read on public.tax_invoice_issues;
create policy tax_invoice_issues_read on public.tax_invoice_issues
  for select using (public.is_staff());
revoke all on table public.tax_invoice_issues from public, anon;
revoke insert, update, delete on table public.tax_invoice_issues from authenticated;
grant select on table public.tax_invoice_issues to authenticated;

comment on table public.tax_invoice_issues is
  '세금계산서 거래처(청구)별 발행 기록 (0152). 청구 하나에 살아 있는 기록 한 줄. 함수(tax_invoice_record · tax_invoice_void)로만 씁니다.';

-- ── 「발행했어요」 ─────────────────────────────────────────────────────────────
create or replace function public.tax_invoice_record(
  p_payment_id uuid,
  p_issued_on  date,
  p_supply     bigint,
  p_vat        bigint,
  p_nts_no     text default '',
  p_memo       text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pay    public.payments%rowtype;
  v_mode   text;
  v_cname  text;
  v_inside numeric;
  v_supply bigint;
  v_vat    bigint;
  v_live   public.tax_invoice_issues%rowtype;
  v_nts    text := regexp_replace(coalesce(p_nts_no, ''), '[^0-9]', '', 'g');
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
  v_name   text;
  v_id     bigint;
begin
  if not public.is_staff() then
    raise exception '세금계산서 발행 기록은 대표 · 사무실 계정만 남길 수 있습니다.' using errcode = '42501';
  end if;

  --  같은 청구를 두 사람이 동시에 눌러도 한 줄만 — 청구 줄을 먼저 잡습니다
  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.id is null then
    raise exception '청구를 찾을 수 없습니다.' using errcode = 'P0001';
  end if;
  if v_pay.status = '취소' then
    raise exception '취소한 청구에는 세금계산서를 발행하지 않습니다.' using errcode = 'P0001';
  end if;
  if p_issued_on is null or p_issued_on > v_today then
    raise exception '발행일은 오늘이나 그 전 날짜여야 합니다.' using errcode = 'P0001';
  end if;
  if p_issued_on < to_date(v_pay.billing_month || '-01', 'YYYY-MM-DD') then
    raise exception '청구월(%) 보다 앞선 날짜로는 기록할 수 없습니다.', v_pay.billing_month using errcode = 'P0001';
  end if;
  if v_nts <> '' and length(v_nts) <> 24 then
    raise exception '국세청 승인번호는 숫자 24자리입니다 (모르면 비워 두셔도 됩니다).' using errcode = 'P0001';
  end if;

  select vat_mode, name into v_mode, v_cname from public.clients where id = v_pay.client_id;
  if v_mode is null then
    raise exception '이 거래처의 부가세 처리 방식(별도 · 포함 · 면세)이 정해지지 않았습니다.' using errcode = 'P0001';
  end if;
  v_inside := coalesce(nullif(v_pay.snapshot -> 'invoice' ->> 'vatTotal', '')::numeric, 0);
  if v_inside > 0 then
    raise exception '이 청구에는 세액이 이미 들어 있어 자동으로 나눌 수 없습니다 — 홈택스에서 직접 나눠 발행해 주세요.' using errcode = 'P0001';
  end if;

  --  금액을 서버가 다시 셉니다 — 앱(lib/taxInvoice.ts amountsFor)과 같은 규칙
  if v_mode = '면세' then
    v_supply := v_pay.amount; v_vat := 0;
  elsif v_mode = '포함' then
    v_supply := round(v_pay.amount::numeric / 1.1); v_vat := v_pay.amount - v_supply;
  else
    v_supply := v_pay.amount; v_vat := round(v_pay.amount::numeric / 10);
  end if;
  if p_supply is distinct from v_supply or p_vat is distinct from v_vat then
    raise exception '금액이 지금 청구와 맞지 않습니다 — 공급가액 %원 · 세액 %원이어야 합니다. 화면을 새로 고친 뒤 다시 눌러 주세요.',
      v_supply, v_vat using errcode = 'P0001';
  end if;

  select * into v_live from public.tax_invoice_issues where payment_id = p_payment_id and voided_at is null;
  if v_live.id is not null then
    --  같은 내용을 다시 누름(통신이 끊겨 재시도 등) — 그대로 돌려줍니다
    if v_live.issued_on = p_issued_on and v_live.supply = v_supply and v_live.vat = v_vat
       and v_live.nts_no = v_nts and v_live.billed = v_pay.amount then
      return jsonb_build_object('id', v_live.id, 'changed', false, 'supply', v_supply, 'vat', v_vat, 'total', v_supply + v_vat);
    end if;
    raise exception '이미 발행 기록이 있습니다 (% · %님) — 다시 발행(수정발행)하셨다면 먼저 그 기록을 취소해 주세요.',
      v_live.issued_on, v_live.recorded_name using errcode = 'P0001';
  end if;

  select coalesce(nullif(trim(name), ''), email, '이름 없음') into v_name from public.profiles where id = auth.uid();

  insert into public.tax_invoice_issues
    (payment_id, client_id, client_name, billing_month, billed, supply, vat, total, issued_on, nts_no, method, memo,
     recorded_by, recorded_name)
  values
    (v_pay.id, v_pay.client_id, coalesce(v_cname, ''), v_pay.billing_month, v_pay.amount, v_supply, v_vat, v_supply + v_vat,
     p_issued_on, v_nts, 'hometax', left(coalesce(p_memo, ''), 300), auth.uid(), coalesce(v_name, ''))
  returning id into v_id;

  insert into public.audit_logs (action, entity, entity_id, client_id, client_name, summary, screen, source, after_data)
  values ('tax_invoice.record', 'tax_invoice_issues', v_pay.id::text, v_pay.client_id, coalesce(v_cname, ''),
          format('%s %s 세금계산서 발행 기록 — 공급가액 %s원 · 세액 %s원 (%s 발행)',
                 coalesce(v_cname, ''), v_pay.billing_month, v_supply, v_vat, p_issued_on),
          '월말 청구', 'app',
          jsonb_build_object('supply', v_supply, 'vat', v_vat, 'total', v_supply + v_vat, 'issued_on', p_issued_on, 'nts_no', v_nts));

  return jsonb_build_object('id', v_id, 'changed', true, 'supply', v_supply, 'vat', v_vat, 'total', v_supply + v_vat);
end
$$;
revoke all on function public.tax_invoice_record(uuid, date, bigint, bigint, text, text) from public;
grant execute on function public.tax_invoice_record(uuid, date, bigint, bigint, text, text) to authenticated;

-- ── 기록 취소 (수정발행 · 잘못 누름) — 줄은 지우지 않습니다 ───────────────────────
create or replace function public.tax_invoice_void(p_id bigint, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row  public.tax_invoice_issues%rowtype;
  v_name text;
begin
  if not public.is_staff() then
    raise exception '세금계산서 발행 기록은 대표 · 사무실 계정만 고칠 수 있습니다.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 2 then
    raise exception '취소하는 까닭을 적어 주세요 (예: 금액 변경으로 수정발행).' using errcode = 'P0001';
  end if;
  select * into v_row from public.tax_invoice_issues where id = p_id for update;
  if v_row.id is null then
    raise exception '발행 기록을 찾을 수 없습니다.' using errcode = 'P0001';
  end if;
  if v_row.voided_at is not null then
    return jsonb_build_object('id', v_row.id, 'changed', false);
  end if;

  select coalesce(nullif(trim(name), ''), email, '이름 없음') into v_name from public.profiles where id = auth.uid();
  update public.tax_invoice_issues
     set voided_at = now(), voided_by = auth.uid(), voided_name = coalesce(v_name, ''), void_reason = left(trim(p_reason), 300)
   where id = p_id;

  insert into public.audit_logs (action, entity, entity_id, client_id, client_name, summary, screen, source)
  values ('tax_invoice.void', 'tax_invoice_issues', v_row.payment_id::text, v_row.client_id, v_row.client_name,
          format('%s %s 세금계산서 발행 기록 취소 — %s', v_row.client_name, v_row.billing_month, left(trim(p_reason), 120)),
          '월말 청구', 'app');

  return jsonb_build_object('id', v_row.id, 'changed', true);
end
$$;
revoke all on function public.tax_invoice_void(bigint, text) from public;
grant execute on function public.tax_invoice_void(bigint, text) to authenticated;

-- ── 확인 한 줄 ───────────────────────────────────────────────────────────────
select '0152 · 표 ' || (case when to_regclass('public.tax_invoice_issues') is null then 0 else 1 end) || '/1'
    || ' · 함수 ' || (select count(distinct p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname in ('tax_invoice_record', 'tax_invoice_void')) || '/2'
    || ' · 기록 ' || (select count(*) from public.tax_invoice_issues) || '줄' as "확인";
