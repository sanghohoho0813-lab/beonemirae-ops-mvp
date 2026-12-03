import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { TourButton, TourWhyButton } from '../components/TourEntry'
import {
  ChevronDown,
  Palette,
  Type,
  Building2,
  Download,
  Upload,
  RotateCcw,
  CalendarClock,
  PlayCircle,
  FlaskConical,
  Database,
  CheckCircle2,
  AlertTriangle,
  Gauge,
  Users,
  Truck,
  Package,
  KeyRound,
  ArrowRight,
  type LucideIcon,
  FileSpreadsheet,
  History,
  Stethoscope,
  Archive,
} from 'lucide-react'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { ImportLocalCard } from '../components/AdminPanels'
import { VehicleManager } from '../components/VehicleManager'
import { PasswordCard } from '../components/PasswordCard'
import { DEMO_BASELINE, EMPTY_BASELINE, type BaselineMetrics } from '../types'
import { SURVEY_TAKEN_ON, surveyBaselineFields } from '../lib/opsSurvey'
import { PageShell } from '../components/ui'
import { SetupGapsCard } from '../components/SetupGapsCard'
import { PageHeader } from '../components/PageHeader'
import { useIsPhone } from '../components/PhoneBand'
import { FontSizeControl } from '../components/FontSizeControl'
import { ThemeButton, ThemePicker } from '../components/ThemePicker'
import { Modal } from '../components/Modal'
import { exportData, parseImportFile } from '../lib/backup'
import { exportTables, downloadCsv } from '../lib/exportData'
import { downloadSnapshot, extrasFailed, snapshotRowCount, snapshotSummary, SNAPSHOT_EXCLUDED, SNAPSHOT_EXTRAS } from '../lib/snapshot'
import { rawSnapshot, recordSnapshot } from '../lib/repo'
import { HealthCard } from '../components/HealthCard'
import { KeepaliveCard } from '../components/KeepaliveCard'
import { ArchiveLinks, useArchiveItems } from '../components/ArchiveCard'
import { BackupLastNote, refreshLastSnapshot } from '../components/BackupReminder'
import { ErrorLogCard } from '../components/ErrorLogCard'
import { StaffCard } from '../components/StaffCard'
import { OpsChangesCard } from '../components/OpsChangesCard'
import { AfterSurveyCard } from '../components/AfterSurveyCard'
import { CLIENT_SETS, type ClientSetSize } from '../lib/storage'
import { prettyDate, today } from '../lib/format'

// ─────────────────────────────────────────────────────────────────────────────
// 설정 (/settings)
//  사이드바 「설정」에서 진입하는 운영자용 설정 화면.
//  · 화면 글자 크기 (기본 / 크게 / 매우 크게)
//  · 거래처 데이터 세트 (실제 5곳 / 시연 확장)
//  · 데이터 백업·복원 (JSON)
//  · 시연 데이터 관리 (초기화 · 오늘 일정 복원 · 새 세션)
//  · 전체 초기화 (되돌릴 수 없음)
//  · 시스템 정보 (저장 위치·보관 건수)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 설정 화면 공통 카드 — 아이콘 + 제목 + 설명 + 본문
 *
 * ── 폰에서는 접습니다 ──────────────────────────────────────────────────────
 *
 *  이 화면은 폰에서 **10,457px**(12.4 화면)이었습니다. 열네 개 카드가 전부
 *  펼쳐진 채 세로로 이어져서, 원하는 항목을 찾으려면 한참 밀어야 했습니다.
 *  설정은 「무엇이 있는지 훑고 하나를 고르는」 화면이라, 폰에서는 제목만
 *  늘어놓고 누른 것만 펼치는 편이 맞습니다.
 *
 *  ⚠ 태블릿·PC(sm 이상)는 **그대로 다 펼쳐집니다.** 자리가 넉넉한 화면에서
 *    굳이 누르게 만들면 오히려 손이 더 갑니다.
 *  ⚠ 주소에 #이름 을 붙여 들어오면(예: /settings#vehicles) 그 카드는 폰에서도
 *    펼친 채로 엽니다 — 바로가기를 눌렀는데 접혀 있으면 고장으로 보입니다.
 */
function SettingCard({
  icon: Icon,
  title,
  desc,
  tone = 'navy',
  anchor,
  defaultOpen = false,
  hook,
  tile,
  children,
}: {
  icon: LucideIcon
  title: string
  desc: string
  tone?: 'navy' | 'teal' | 'amber' | 'rose'
  /** 주소 뒤에 #이름 을 붙여 바로 올 수 있게 (예: /settings#vehicles) */
  anchor?: string
  /** 폰에서도 처음부터 펼쳐 둘지 (지금 손봐야 하는 카드) — 폰에서도 칸이 아니라 카드로 그대로 둡니다 */
  defaultOpen?: boolean
  /** 검사 · 안내가 찾는 표시 (예: data-settings-help) */
  hook?: Record<string, string>
  /** 폰 설정 목차의 칸 — 어느 묶음 · 칸 이름 */
  tile?: TileSpec
  children: React.ReactNode
}) {
  const key = anchor ?? title
  const nav = useContext(SetNavCtx)
  const asTile = !!nav?.phone && !!tile && !defaultOpen
  useSettingTile(asTile, key, tile, Icon)
  const [open, setOpen] = useState(
    () => defaultOpen || (!!anchor && typeof window !== 'undefined' && window.location.hash === `#${anchor}`),
  )
  //  폰 — 목차 칸을 누르면 아래에서 올라오는 창으로 엽니다(더보기와 같은 모양)
  if (asTile && nav) {
    return createPortal(
      <Modal open={nav.active === key} title={title} onClose={nav.close}>
        <div {...hook} data-setting-sheet={key} className="space-y-4">
          <p className="t-muted break-keep">{desc}</p>
          {children}
        </div>
      </Modal>,
      document.body,
    )
  }
  return (
    <section id={anchor} {...hook} className="card scroll-mt-6 p-4 sm:p-6">
      <FoldHead icon={Icon} title={title} desc={desc} tone={tone} toggle={key} open={open} onToggle={() => setOpen((v) => !v)} />
      <div className={open ? 'mt-4' : 'mt-4 hidden sm:block'}>{children}</div>
    </section>
  )
}

const FOLD_TONE = {
  navy: 'bg-navy-50 text-navy-600',
  teal: 'bg-teal-50 text-teal-600',
  amber: 'bg-amber-50 text-amber-700',
  rose: 'bg-rose-50 text-rose-500',
} as const

/**
 * 접는 카드의 머리 — 폰에서는 **한 줄**(작은 아이콘 + 제목 + 꺾쇠)입니다.
 *
 *  대표님: 「설정란을 눌러 보면 뭐가 너무 많아 … 다 접어 두고 굉장히 심플하게」.
 *  예전에는 접혀 있어도 설명 두세 줄이 늘 보여서 카드 하나가 화면 4분의 1 이었고,
 *  스무 개 가까운 카드가 6,000px 넘게 이어졌습니다. 설명은 **펼쳤을 때만** 보입니다.
 *  ⚠ 태블릿·PC(sm 이상)는 예전 그대로 — 큰 아이콘 · 설명까지 다 보입니다.
 */
function FoldHead({
  icon: Icon,
  title,
  desc,
  tone = 'navy',
  toggle,
  open,
  onToggle,
}: {
  icon: LucideIcon
  title: string
  desc?: React.ReactNode
  tone?: keyof typeof FOLD_TONE
  toggle: string
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      data-setting-toggle={toggle}
      aria-expanded={open}
      onClick={onToggle}
      className="flex w-full items-center gap-3 text-left sm:items-start sm:pointer-events-none"
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 sm:rounded-2xl ${FOLD_TONE[tone]}`}>
        <Icon size={22} strokeWidth={2.2} className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="t-card block break-keep text-navy-900 max-sm:text-[1.08rem] max-sm:leading-snug">{title}</span>
        {desc && <span className={`t-muted mt-1 block break-keep ${open ? '' : 'max-sm:hidden'}`}>{desc}</span>}
      </span>
      <ChevronDown
        size={20}
        strokeWidth={2.4}
        className={`shrink-0 text-navy-400 transition-transform sm:hidden ${open ? 'rotate-180' : ''}`}
      />
    </button>
  )
}

/**
 * 이미 제 모양이 있는 카드(직원 명부 · 운영 변화 기록 · 서버 점검)를 폰 목차의 칸 하나로 둡니다.
 * 누르면 그 카드가 아래에서 올라오는 창 안에 그대로 열립니다. PC 에서는 감싸개가 없는 것과 같습니다.
 */
function PhoneFold({
  icon,
  title,
  anchor,
  tile,
  children,
}: {
  icon: LucideIcon
  title: string
  anchor?: string
  tile: TileSpec
  children: React.ReactNode
}) {
  const key = anchor ?? title
  const nav = useContext(SetNavCtx)
  const asTile = !!nav?.phone
  useSettingTile(asTile, key, tile, icon)
  if (asTile && nav) {
    return createPortal(
      <Modal open={nav.active === key} title={title} onClose={nav.close}>
        <div data-setting-sheet={key} className="space-y-3">{children}</div>
      </Modal>,
      document.body,
    )
  }
  return (
    <div id={anchor} className="scroll-mt-6 space-y-3 sm:space-y-4 xl:space-y-5">
      {children}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 폰 설정 목차 — 「더보기」처럼 묶음 카드 + 아이콘 칸 4개씩
//
//  대표님: 「설정도 더보기 눌렀을 때 저런 방식으로 배치해 주면 오히려 좋을 것 같다」.
//  폰(lg 미만)에서는 카드를 늘어놓지 않고 묶음별 칸만 보여 줍니다. 칸을 누르면 그 설정이
//  아래에서 올라오는 창으로 열립니다. 창은 뒤로 가기로도 닫힙니다.
//
//   · 칸은 그 카드가 **실제로 그려질 때만** 생깁니다(운영 모드 · 계정에 따라 다름) —
//     카드가 스스로 목차에 이름을 올립니다. 없는 기능 칸을 만들지 않습니다.
//   · /settings#vehicles 처럼 주소로 오면 그 창을 바로 엽니다.
//   · PC 는 예전 그대로 카드가 다 펼쳐져 있습니다.
// ─────────────────────────────────────────────────────────────────────────────

type TileGroup = 'view' | 'work' | 'data' | 'ax' | 'mode' | 'archive'
type TileSpec = { group: TileGroup; short: string }
type TileReg = TileSpec & { key: string; icon: LucideIcon }

const TILE_GROUPS: { id: TileGroup; title: string; dot: string; tile: string }[] = [
  { id: 'view', title: '화면 · 도움말', dot: 'bg-sky-500', tile: 'bg-sky-50 text-sky-700' },
  { id: 'work', title: '운영 · 계정', dot: 'bg-violet-500', tile: 'bg-violet-50 text-violet-700' },
  { id: 'data', title: '데이터 · 시스템', dot: 'bg-emerald-500', tile: 'bg-emerald-50 text-emerald-700' },
  { id: 'ax', title: 'AX 실증', dot: 'bg-orange-500', tile: 'bg-orange-50 text-orange-700' },
  { id: 'mode', title: '운영 모드', dot: 'bg-rose-500', tile: 'bg-rose-50 text-rose-600' },
  //  2026-12 — 지금은 안 쓰는 화면(뉴본펭귄 사전 설문 · 제출 예정 사업계획서). 맨 아래에 둡니다.
  { id: 'archive', title: '보관함', dot: 'bg-slate-400', tile: 'bg-slate-100 text-slate-600' },
]

//  칸 순서 — 자주 여는 것부터
const TILE_ORDER = [
  'help', 'theme', 'font',
  'vehicles', 'stock', 'staff', 'password', 'users',
  'backup', 'export', 'clientset', 'import-local', 'sysinfo', 'health', 'live',
  'baseline', 'ops-changes',
  'mode', 'demo', 'reset',
  'archive',
]

const SetNavCtx = createContext<{
  phone: boolean
  active: string | null
  close: () => void
  register: (t: TileReg) => () => void
} | null>(null)

/** 카드가 폰 목차에 자기 칸을 올립니다 (그려질 때만) */
function useSettingTile(on: boolean, key: string, tile: TileSpec | undefined, icon: LucideIcon) {
  const nav = useContext(SetNavCtx)
  const register = nav?.register
  const group = tile?.group
  const short = tile?.short
  useLayoutEffect(() => {
    if (!on || !register || !group || !short) return
    return register({ key, group, short, icon })
  }, [on, register, key, group, short, icon])
}

function SettingsGrid({ tiles, onOpen }: { tiles: Record<string, TileReg>; onOpen: (key: string) => void }) {
  const order = (k: string) => {
    const i = TILE_ORDER.indexOf(k)
    return i < 0 ? 99 : i
  }
  return (
    <div data-settings-grid className="space-y-3">
      {TILE_GROUPS.map((g) => {
        const items = Object.values(tiles)
          .filter((t) => t.group === g.id)
          .sort((a, b) => order(a.key) - order(b.key))
        if (items.length === 0) return null
        return (
          <section key={g.id} data-settings-group={g.id} className="card px-3 pb-4 pt-3.5">
            <div className="mb-3 flex items-center gap-2 px-1">
              <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${g.dot}`} />
              <h2 className="min-w-0 flex-1 break-keep text-[1.02rem] font-extrabold text-navy-900">{g.title}</h2>
              <span className="shrink-0 text-[0.86rem] font-bold text-navy-500">{items.length}</span>
            </div>
            <div className="grid grid-cols-4 gap-x-1 gap-y-3.5">
              {items.map((t) => {
                const Icon = t.icon
                return (
                  <button
                    key={t.key}
                    type="button"
                    data-setting-tile={t.key}
                    onClick={() => onOpen(t.key)}
                    className="flex min-w-0 flex-col items-center gap-1 rounded-2xl py-0.5 transition active:scale-95 active:bg-navy-50"
                  >
                    <span aria-hidden="true" className={`flex h-[2.7rem] w-[2.7rem] items-center justify-center rounded-[15px] ${g.tile}`}>
                      <Icon size={21} strokeWidth={2.2} />
                    </span>
                    <span className="w-full break-keep text-center text-[0.82rem] font-bold leading-tight text-navy-800">{t.short}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** 도입 전 기준값 5종 — 라벨/단위/설명은 정책자금 심사 설명과 동일한 문구를 씁니다. */
const BASELINE_FIELDS: { key: keyof Omit<BaselineMetrics, 'source' | 'updatedAt'>; label: string; unit: string; hint: string }[] = [
  { key: 'adminMinutesPerCollection', label: '수거 1건 후 행정업무', unit: '분', hint: '수거 1건을 마친 뒤 장부·문서 정리에 걸리던 평균 시간' },
  { key: 'repeatEntriesPerCollection', label: '동일 정보 반복 입력', unit: '회', hint: '같은 수거 정보를 여러 장부·파일에 다시 적던 횟수' },
  { key: 'monthlyDocHours', label: '월간 문서 작성시간', unit: '시간', hint: '수거대장·월간 명세 등 문서 정리에 쓰던 월 합계 시간' },
  { key: 'monthlyReworkCount', label: '월간 누락·재확인', unit: '건', hint: '기록 누락·재확인·재작성이 발생하던 월 건수' },
  { key: 'dailyCapacity', label: '하루 평균 처리건수', unit: '건', hint: '하루에 처리하던 수거 건수' },
]

export function Settings() {
  const {
    data,
    clientSet,
    setClientSet,
    replaceAll,
    reset,
    resetDemo,
    restoreToday,
    startDemo,
    setBaseline,
    setExperimentStart,
    setPilotStart,
    setDemoActive,
  } = useData()
  const { mode, profile, role } = useAuth()
  const live = mode === 'live'
  //  보관함(2026-12) — 메뉴에서 내린 설문 · 사업계획서. 보일 것이 없는 계정에게는 칸도 없습니다
  const archive = useArchiveItems()
  const demoActive = data.demoSession?.active !== false
  const navigate = useNavigate()

  //  ── 폰 설정 목차 (더보기 모양) ──────────────────────────────────────────
  const phone = useIsPhone()
  const [tiles, setTiles] = useState<Record<string, TileReg>>({})
  const [active, setActive] = useState<string | null>(null)
  const register = useCallback((t: TileReg) => {
    setTiles((m) => ({ ...m, [t.key]: t }))
    return () =>
      setTiles((m) => {
        const next = { ...m }
        delete next[t.key]
        return next
      })
  }, [])
  const closeSheet = useCallback(() => setActive(null), [])
  const nav = useMemo(() => ({ phone, active, close: closeSheet, register }), [phone, active, closeSheet, register])
  //  /settings#vehicles 처럼 주소로 오면 그 창을 바로 엽니다 — 한 번만.
  const hashDone = useRef(false)
  useEffect(() => {
    if (!phone || hashDone.current) return
    const h = window.location.hash.slice(1)
    if (!h) { hashDone.current = true; return }
    if (tiles[h]) { hashDone.current = true; setActive(h) }
  }, [phone, tiles])

  //  기준값 칸은 타이핑 중에는 화면에만 담아 두고, 칸을 벗어날 때 한 번 저장합니다.
  //  예전에는 글자를 칠 때마다 서버에 쓰고 전체 데이터를 다시 읽어 왔는데,
  //  그 응답이 늦게 도착하면서 입력하던 숫자를 덮어썼습니다.
  //  (실제로 '120' 을 치면 '2' 가 저장됐습니다)
  const [blDraft, setBlDraft] = useState<Record<string, string>>({})
  //  저장이 끝나 서버 값이 새로 오면 임시 입력값은 비웁니다.
  useEffect(() => setBlDraft({}), [data.baseline])

  function commitBaseline(key: (typeof BASELINE_FIELDS)[number]['key']) {
    const raw = blDraft[key]
    if (raw === undefined) return
    const next = raw.trim() === '' ? null : Number(raw)
    if (next !== null && !Number.isFinite(next)) return
    if (next === (data.baseline[key] ?? null)) return
    setBaseline({ [key]: next, source: 'user' } as Partial<BaselineMetrics>)
  }
  const fileRef = useRef<HTMLInputElement>(null)

  //  내려받을 수 있는 표들. 자료가 바뀌면 줄 수도 함께 바뀝니다.
  const tables = useMemo(() => exportTables(data), [data])
  const [exporting, setExporting] = useState(false)
  //  브라우저가 연달아 내려받기를 막는 일이 있어 사이를 띄웁니다.
  async function downloadAll() {
    setExporting(true)
    for (const t of tables) {
      if (t.rows.length === 0) continue
      downloadCsv(t)
      await new Promise((r) => setTimeout(r, 350))
    }
    setExporting(false)
  }
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [confirmKind, setConfirmKind] = useState<null | 'demo' | 'reset'>(null)

  //  전체 스냅샷 — 서버의 줄을 그대로 받아 옵니다. 화면이 들고 있는 값이
  //  아니라 그때 서버에 있는 값이라, 누르는 순간 다시 읽습니다.
  const [snapping, setSnapping] = useState(false)
  const [snapDone, setSnapDone] = useState<{ rows: number; tables: number; unreadable: number; extras: string[]; extrasFailed: string[] } | null>(null)
  async function takeSnapshot() {
    setSnapping(true)
    try {
      const snap = await rawSnapshot(profile?.name ?? '', new Date().toISOString())
      const rows = snapshotRowCount(snap)
      downloadSnapshot(snap)
      //  사본 — 자료는 있는데 권한 · 오류로 못 담은 것만 「못 담음」 (그 기능이 이 DB 에 없는 것은 담을 것이 없는 것)
      const failed = extrasFailed(snap)
      setSnapDone({
        rows,
        tables: snapshotSummary(snap).length,
        unreadable: snap.unreadable.length,
        extras: snap.extras.map((x) => x.label),
        extrasFailed: failed.map((x) => x.label),
      })
      //  「마지막으로 받은 날」 — 감사기록에 한 줄. 첫 화면 · 이 카드의 알림이 이것을 봅니다.
      await recordSnapshot(snap)
      refreshLastSnapshot()
      if (snap.unreadable.length > 0) {
        //  못 읽은 표가 있으면 조용히 넘어가지 않습니다 — 반쪽 백업을
        //  온전한 백업으로 알고 있는 게 백업이 없는 것보다 위험합니다.
        flash('err', `${snap.unreadable.length}개 표를 읽지 못했습니다 (${snap.unreadable.map((u) => u.name).join(', ')}). 파일 안에 그대로 적혀 있습니다.`)
      } else if (failed.length > 0) {
        flash('err', `표는 모두 받았지만 사본 ${failed.length}개를 담지 못했습니다 (${failed.map((x) => x.label).join(', ')}).`)
      } else {
        flash('ok', `${rows.toLocaleString('ko-KR')}줄을 파일 하나로 받았습니다.`)
      }
    } catch (e) {
      flash('err', e instanceof Error ? e.message : '스냅샷을 만들지 못했습니다.')
    } finally {
      setSnapping(false)
    }
  }

  function flash(type: 'ok' | 'err', text: string) {
    setMsg({ type, text })
    setTimeout(() => setMsg(null), 3200)
  }

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const imported = await parseImportFile(file)
      //  실사용(서버 연결)에서는 가져오기가 동작하지 않습니다(replaceAll 이
      //  live 에서 아무것도 하지 않습니다). 그런데도 "성공적으로 가져왔습니다"
      //  라고 알려 주고 있었습니다. 백업에서 되돌릴 수 있다고 믿고 있다가
      //  정작 필요할 때 아무 일도 일어나지 않습니다. 사실대로 말합니다.
      if (live) {
        flash('err', '실사용 데이터는 이 화면에서 되돌릴 수 없습니다. 내보낸 파일은 보관용입니다.')
        return
      }
      if (window.confirm('가져온 데이터로 현재 데이터를 덮어쓸까요?')) {
        replaceAll(imported)
        flash('ok', '데이터를 성공적으로 가져왔습니다.')
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : '가져오기에 실패했습니다.')
    }
  }

  const counts = [
    { label: '거래처', value: data.clients.length },
    { label: '수거 일정', value: data.schedules.length },
    { label: '수거 입력 이력', value: data.events?.length ?? 0 },
    { label: '현장 메모', value: data.notes?.length ?? 0 },
  ]

  return (
    <SetNavCtx.Provider value={nav}>
    <PageShell className="max-sm:space-y-3">
      <PageHeader title="설정" subtitle="화면 표시 · 데이터 관리 설정 (이 기기에 저장됩니다)" />

      {msg && (
        <div
          className={`flex items-center gap-2 rounded-2xl px-4 py-3.5 ${
            msg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'
          }`}
        >
          {msg.type === 'ok' ? <CheckCircle2 size={19} /> : <AlertTriangle size={19} />}
          <span className="t-body font-bold">{msg.text}</span>
        </div>
      )}

      {/*  차량이 한 대도 없으면 설정 화면 **맨 위**에 둡니다.
           설정은 스크롤이 3,000px 을 넘습니다. 원래 자리는 1,300px 아래라
           "차량 등록하는 곳이 없다"는 이야기를 들었습니다 — 있었는데 안 보인
           것입니다. 아래 「화면 글자 크기」 앞에 놓아 봤지만 그것도 1,600px
           이라 마찬가지였습니다.

           차량이 없으면 현장에서 수거 입력 자체가 저장되지 않습니다. 설정에서
           가장 급한 일이 맞으니 맨 위가 제자리입니다. 한 대라도 등록하면
           아래 원래 자리로 내려갑니다.

           ⚠ 아래 「값이 비어서 못 쓰는 기능」(SetupGapsCard)보다 **위**여야
             합니다. 그 카드를 위에 두었더니 차량 카드가 773px 로 밀려나
             (검사가 잡았습니다) 「맨 위」라고 적어 둔 이 규칙이 조용히
             깨졌습니다. 목록을 읽는 것보다 등록하는 자리가 먼저입니다. */}
      {data.vehicles.length === 0 && (
        <SettingCard
          icon={Truck}
          anchor="vehicles"
          title="운행 차량 — 먼저 등록해 주세요"
          desc="차량이 한 대도 없습니다. 차량이 없으면 현장에서 수거 입력을 저장할 수 없습니다."
          tone="amber"
        
          defaultOpen>
          <VehicleManager />
        </SettingCard>
      )}

      {/*  아직 값이 비어서 못 쓰는 기능 — 맨 위입니다.
           기능이 없어서 안 되는 것이 아니라 값이 비어서 안 되는 것들이라,
           대표님이 여기서 한 번에 훑고 채우실 수 있어야 합니다. */}
      <SetupGapsCard />

      {/*  폰 — 더보기처럼 묶음 카드 + 칸. 칸을 누르면 그 설정이 아래에서 올라옵니다. */}
      {phone && <SettingsGrid tiles={tiles} onOpen={setActive} />}

      {/* 사용 방법 — 언제든 다시 실행
          0142 — 위 줄의 「화면 색 · 이 시스템을 만든 이유 · 사용 방법」 세 단추를 여기로 모았습니다 (PC 위 줄에서는 뺌). */}
      <SettingCard
        icon={PlayCircle}
        anchor="help"
        tile={{ group: 'view', short: '도움말' }}
        title="도움말 · 화면 색"
        desc="「사용 방법」은 화면을 하나씩 짚어 어디에 무엇을 입력하는지 안내합니다. 「이 시스템을 만든 이유」는 왜 시작했는지 읽는 글이고, 「화면 색」은 시스템 전체 색만 바꿉니다."
        tone="teal"
        hook={{ 'data-settings-help': '' }}
      >
        {/*  ⚠ 폰에서 글자 칸 옆에 단추 셋을 세로로 세워 두면 글자 칸이 한 글자 폭으로 눌려
             세로로 늘어졌습니다(대표님 화면). 단추는 **글 아래**에 둡니다. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <TourButton className="btn-primary" label="사용 방법 보기" />
          <TourWhyButton className="btn-ghost" />
          <ThemeButton className="btn-ghost" showLabel />
        </div>
      </SettingCard>

      <div className="grid gap-3 sm:gap-4 xl:grid-cols-2 xl:items-start xl:gap-5">
        {/* ── 좌: 성과측정 · 화면 표시 ── */}
        <div className="space-y-3 sm:space-y-4 xl:space-y-5">
          {/* AX 실증 — 도입 전 기준값 (반드시 사용자가 입력. 시스템이 임의 생성하지 않음) */}
          {/*  ⚠ 이 카드 하나가 폰에서 1,948px 이었습니다 — 설정 화면 전체의 3분의 1.
               기준값은 **한 번 넣고 거의 안 고치는 값**이라, 폰에서는 다른
               설정 카드와 같은 방식으로 접습니다. PC 는 그대로 펼쳐집니다. */}
          <SettingCard
            icon={Gauge}
            anchor="baseline"
            tile={{ group: 'ax', short: '도입 전 기준값' }}
            title="AX 실증 · 도입 전 기준값"
            desc="이 시스템을 쓰기 전의 실제 업무 값을 입력하세요. 도입 후 성과와 비교하는 기준이 됩니다."
            tone="teal"
          >
            <div>

            {/* 실증 시작일 */}
            <div className="mt-4 rounded-2xl bg-navy-50 p-4">
              <label className="field-label" htmlFor="exp-start">
                실증 시작일
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="exp-start"
                  type="date"
                  className="field-input max-w-[14rem]"
                  value={data.experiment.startDate ?? ''}
                  onChange={(e) => setExperimentStart(e.target.value || null)}
                />
                {data.experiment.startDate && (
                  <button className="btn-ghost" onClick={() => setExperimentStart(null)}>
                    해제
                  </button>
                )}
              </div>
              <p className="t-muted mt-2">이 날짜 이후의 입력만 「도입 후 성과」로 집계합니다. 미설정 시 전체 기간을 집계합니다.</p>
            </div>

            {/*  ── Pilot 시작일 (0123) — 위 실증 시작일과 **다른 칸** ─────────────
                 위 날짜는 성과 화면이 「도입 후 / 연습 입력」을 가르는 데 쓰고 있어,
                 Pilot 때문에 옮기면 지금까지 쌓인 기록의 분류가 통째로 바뀝니다.
                 그래서 Pilot 집계만 이 칸을 봅니다 — 둘은 서로 덮어쓰지 않습니다. */}
            <div className="mt-4 rounded-2xl bg-navy-50 p-4">
              <label className="field-label" htmlFor="pilot-start">
                Pilot 시작일 <span className="font-medium text-navy-500">(이번 Pilot 집계 전용)</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="pilot-start"
                  data-pilot-start-input
                  type="date"
                  className="field-input max-w-[14rem]"
                  value={data.experiment.pilotStartDate ?? ''}
                  onChange={(e) => void setPilotStart(e.target.value || null)}
                />
                {data.experiment.pilotStartDate && (
                  <button className="btn-ghost" onClick={() => void setPilotStart(null)}>
                    해제
                  </button>
                )}
              </div>
              <p className="t-muted mt-2 break-keep">
                성과 화면의 「Pilot 실제 기록」 카드만 이 날부터 셉니다. <b className="text-navy-600">위 실증 시작일은 바뀌지 않습니다.</b>{' '}
                비어 있으면 오늘 하루만 세고 「시작일 미설정」으로 적습니다. (칸이 없다고 나오면 PROPOSAL_0123_pilot_start.sql 실행이 필요합니다)
              </p>
            </div>

            {/* 기준값 5종 */}
            <div className="mt-4 space-y-3">
              {BASELINE_FIELDS.map((f) => (
                <div key={f.key}>
                  <label className="field-label" htmlFor={`bl-${f.key}`}>
                    {f.label} <span className="font-medium text-navy-400">({f.unit})</span>
                  </label>
                  <input
                    id={`bl-${f.key}`}
                    type="number"
                    min={0}
                    step="0.5"
                    inputMode="decimal"
                    className="field-input"
                    placeholder="미입력"
                    value={blDraft[f.key] ?? (data.baseline[f.key] ?? '')}
                    onChange={(e) => setBlDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                    onBlur={() => commitBaseline(f.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                  <p className="t-muted mt-1.5">{f.hint}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span
                className={`pill ${
                  data.baseline.source === 'demo'
                    ? 'bg-amber-50 text-amber-700'
                    : data.baseline.source === 'survey'
                      ? 'bg-teal-50 text-teal-700'
                      : 'bg-teal-50 text-teal-700'
                }`}
              >
                {data.baseline.source === 'demo'
                  ? '시연 기준값'
                  : data.baseline.source === 'survey'
                    ? `실제 업무 조사 (${SURVEY_TAKEN_ON})`
                    : '사용자 입력값'}
              </span>
              {/*  이사님이 적어 주신 실제 업무 답변으로 채웁니다. 답변에 없는
                   칸(반복 입력 횟수·월 누락 건수)은 **비워 둡니다** — 넉넉히
                   지어 넣으면 나중에 개선폭이 부풀려집니다. */}
              <button
                data-baseline-survey
                className="btn-ghost"
                onClick={() => {
                  const next: BaselineMetrics = { ...EMPTY_BASELINE, source: 'survey' }
                  for (const f of surveyBaselineFields()) next[f.key] = f.value
                  setBaseline(next)
                }}
              >
                실제 업무 조사값으로 채우기
              </button>
              <button className="btn-ghost" onClick={() => setBaseline({ ...DEMO_BASELINE })}>
                시연용 예시값 채우기
              </button>
              <button className="btn-ghost" onClick={() => setBaseline({ ...EMPTY_BASELINE })}>
                기준값 비우기
              </button>
            </div>
            {/*  각 숫자가 어떻게 나왔는지 그대로 적습니다. 파생값만 띄우면
                 몇 달 뒤에 아무도 근거를 못 댑니다. */}
            <ul data-baseline-survey-how className="mt-2.5 flex flex-col gap-1">
              {surveyBaselineFields().map((f) => (
                <li key={f.key} className="t-muted break-keep">
                  · {BASELINE_FIELDS.find((x) => x.key === f.key)?.label ?? f.key} —{' '}
                  <b className="text-navy-600">{f.value}</b> · {f.how}
                </li>
              ))}
              <li className="t-muted break-keep">
                · 반복 입력 횟수 · 월 누락·재확인 건수 —{' '}
                <b className="text-navy-600">이번 조사에 없어 비워 둡니다</b> (지어내지 않습니다)
              </li>
            </ul>
            <p className="t-muted mt-2.5">
              「시연용 예시값」을 쓰면 출처가 <b>시연 기준값</b>으로 표시됩니다. 심사 제출 시에는 실제 업무 값을 쓰세요.
            </p>

            {/*  0106 — 도입 후 「같은 범위」 조사값. 입력 화면 시간으로 대신하지 않습니다. */}
            {live && <AfterSurveyCard />}

            <button className="btn-primary mt-4 w-full" onClick={() => navigate('/performance')}>
              AX 도입 성과 보기 <ArrowRight size={17} strokeWidth={2.4} />
            </button>
            </div>
          </SettingCard>

          {/*  0106 — 운영 변화 기록. 차량·인력·거점·계약 변화의 적용일 — 성과와 분리하는 근거. */}
          {live && (
            <PhoneFold icon={History} title="운영 변화 기록" anchor="ops-changes" tile={{ group: 'ax', short: '운영 변화' }}>
              <OpsChangesCard />
            </PhoneFold>
          )}

          {/*  화면 색 (0081) — 글자 크기 바로 위에 둡니다. 둘 다 「보이는 것」을
               맞추는 설정이라 한자리에 모여 있어야 찾습니다. */}
          <SettingCard
            icon={Palette}
            anchor="theme"
            tile={{ group: 'view', short: '화면 색' }}
            title="화면 색"
            desc="시스템 전체 색을 바꿉니다. 화면 배치와 기능은 그대로이고 색만 바뀝니다. 고른 색은 이 기기에 저장됩니다."
            tone="navy"
          >
            <ThemePicker />
            {/*  ⚠ 어떤 색을 골라도 글자가 안 보이게 되지는 않습니다. 아홉 가지
                 모두 **각 단계의 밝기를 같게** 두고 색상만 바꿔 만들었기
                 때문에, 읽히는 정도(대비)가 기본색과 똑같습니다. 그 사실을
                 여기 적어 두는 이유는, 색을 바꾸기 전에 망설이지 않게
                 하려는 것입니다. */}
            <p className="t-muted mt-3.5 break-keep text-navy-500">
              어떤 색을 골라도 글자가 읽히는 정도는 같습니다 — 색만 바뀌고 밝기는 그대로 두었습니다.
            </p>
          </SettingCard>

          <SettingCard
            icon={Type}
            anchor="font"
            tile={{ group: 'view', short: '글자 크기' }}
            title="화면 글자 크기"
            desc="앱 전체 글자 크기를 조절합니다. 선택 즉시 반영되고 이 기기에 저장됩니다."
            tone="teal"
          >
            <FontSizeControl />
            {/* 실제 적용 결과를 바로 확인할 수 있는 미리보기 */}
            <div className="mt-4 rounded-2xl bg-navy-50 p-4">
              <p className="t-muted mb-1.5 font-bold">미리보기</p>
              <p className="t-card text-navy-900">의료법인한양의료재단</p>
              <p className="t-body mt-1 text-navy-600">오늘 수거 293kg · 인계 완료 · 다음 방문 시 전용용기 3개 공급</p>
            </div>
          </SettingCard>

          <SettingCard
            icon={Building2}
            anchor="clientset"
            tile={{ group: 'data', short: '거래처 세트' }}
            title="거래처 데이터 세트"
            desc="화면에 표시할 거래처 범위입니다. 기본 5곳은 실제 주요거래처, 확장분은 서울·경기권 시연용 데이터입니다."
          >
            <div className="flex gap-1 rounded-2xl bg-navy-50 p-1">
              {CLIENT_SETS.map((s) => {
                const active = clientSet === s.demoCount
                return (
                  <button
                    key={s.demoCount}
                    onClick={() => setClientSet(s.demoCount as ClientSetSize)}
                    className={`flex-1 rounded-xl py-2.5 text-center text-[1.08rem] font-extrabold transition active:scale-[0.98] ${
                      active ? 'bg-white text-teal-600 shadow-sm' : 'text-navy-500 hover:text-navy-700'
                    }`}
                  >
                    {s.total}곳
                  </button>
                )
              })}
            </div>
            <p className="t-muted mt-2.5">
              현재 선택: {CLIENT_SETS.find((s) => s.demoCount === clientSet)?.label ?? '실제 주요거래처 5곳'}
            </p>
          </SettingCard>

          <SettingCard
            icon={Database}
            anchor="sysinfo"
            tile={{ group: 'data', short: '시스템 정보' }}
            title="시스템 정보"
            desc="이 기기 브라우저에 저장된 시연 데이터 현황입니다. 실제 운영 데이터는 서버(Supabase)에 있습니다."
          >
            <div className="grid grid-cols-2 gap-2.5">
              {counts.map((c) => (
                <div key={c.label} className="rounded-2xl bg-navy-50 px-4 py-3">
                  <p className="t-muted font-bold">{c.label}</p>
                  <p className="t-kpi-sm mt-1 text-navy-900">{c.value.toLocaleString('ko-KR')}</p>
                </div>
              ))}
            </div>
            <p className="t-muted mt-3">저장 위치: 이 브라우저(localStorage) · 기준일 {prettyDate(today())}</p>
          </SettingCard>
        </div>

        {/* ── 우: 데이터 관리 ── */}
        <div className="space-y-3 sm:space-y-4 xl:space-y-5">
          {/*
            서버 자가진단 — 판 번호만으로는 알 수 없는 것.

             위쪽 안내는 숫자 하나만 비교합니다. 그 숫자가 맞아도 정책이
             지워졌거나 색인이 사라졌으면 돈이 두 번 들어갈 수 있습니다.
             서버가 직접 세어 보고, 없으면 이름을 그대로 보여 줍니다.
          */}
          {(data.staff ?? []).some((x) => x.active) && (
            <PhoneFold icon={Users} title="우리 직원" anchor="staff" tile={{ group: 'work', short: '우리 직원' }}>
              <StaffCard />
            </PhoneFold>
          )}
          {live && role === 'admin' && (
            <PhoneFold icon={Stethoscope} title="서버 자가진단 · 최근 오류" anchor="health" tile={{ group: 'data', short: '서버 점검' }}>
              <HealthCard />
              <KeepaliveCard />
              <ErrorLogCard />
            </PhoneFold>
          )}

          {/*
            전체 스냅샷.

             Supabase **무료 플랜에는 자동 백업이 없습니다**(일 단위 백업은 유료부터).
             유료여도 백업은 **그 프로젝트 안에** 있어, 프로젝트가 사라지면
             (결제 중단·삭제·계정 문제) 같이 사라집니다.
             어느 쪽이든 회사에 남는 것은 내려받아 둔 파일뿐입니다.

             예전에 여기서 받던 파일은 화면이 쓰는 모양이라 감사기록·자재
             입출고가 아예 없었고, 되돌리는 데 쓸 수 없었습니다. 이제는 DB 의
             줄을 그대로 담습니다 — 빈 데이터베이스에 다시 부어 넣을 수 있는
             파일입니다. 절차는 docs/RESTORE.md 에 있습니다.
          */}
          <SettingCard
            icon={Download}
            anchor="backup"
            tile={{ group: 'data', short: live ? '스냅샷' : '백업 · 복원' }}
            title={live ? '전체 스냅샷 내려받기' : '데이터 백업 · 복원'}
            desc={
              live
                ? '되돌릴 수 있는 파일입니다. DB 의 줄을 그대로 담아 파일 하나로 받습니다. 무료 서버에는 자동 백업이 없어, 이 파일이 유일한 백업입니다.'
                : '전체 운영 데이터를 JSON 파일로 내보내거나, 백업 파일에서 되돌릴 수 있습니다.'
            }
          >
            <div className="space-y-2.5">
              {live ? (
                <button className="btn-navy w-full" data-snapshot-take onClick={() => void takeSnapshot()} disabled={snapping}>
                  <Download size={18} strokeWidth={2.4} />
                  {snapping ? '서버에서 읽는 중…' : '전체 스냅샷 받기 (.json)'}
                </button>
              ) : (
                <button className="btn-navy w-full" onClick={() => exportData(data)}>
                  <Download size={18} strokeWidth={2.4} /> 전체 데이터 JSON 내보내기
                </button>
              )}
              {!live && (
                <button className="btn-ghost w-full" onClick={() => fileRef.current?.click()}>
                  <Upload size={18} strokeWidth={2.4} /> JSON 파일 가져오기
                </button>
              )}
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
            </div>
            {live && snapDone && (
              <p className="t-muted mt-3 break-keep text-emerald-700" data-snapshot-done>
                표 {snapDone.tables}개 · {snapDone.rows.toLocaleString('ko-KR')}줄을 받았습니다
                {snapDone.unreadable > 0 ? ` (못 읽은 표 ${snapDone.unreadable}개)` : ''}.
                {snapDone.extras.length > 0 && <span data-snapshot-extras> 사본도 담았습니다 — {snapDone.extras.join(' · ')}.</span>}
                {snapDone.extrasFailed.length > 0 && (
                  <b className="text-rose-700" data-snapshot-extras-failed>
                    {' '}
                    담지 못한 사본 — {snapDone.extrasFailed.join(' · ')} (이 계정에 그 자료를 열 권한이 없거나 오류. 파일 안에 까닭이 적혀 있습니다).
                  </b>
                )}
              </p>
            )}
            {live && <BackupLastNote />}
            {live ? (
              <div className="t-muted mt-3 space-y-1.5 break-keep" data-snapshot-note>
                <p>
                  <b className="text-navy-600">이 파일에 담기지 않는 것</b> —{' '}
                  {SNAPSHOT_EXCLUDED.map((x) => x.label).join(' · ')}. 로그인 계정은 Supabase 가 따로 보관하므로,
                  되돌린 뒤 사람은 새로 초대합니다.
                </p>
                <p data-snapshot-extras-note>
                  <b className="text-navy-600">함께 담는 사본</b> — {SNAPSHOT_EXTRAS.map((x) => x.label).join(' · ')}. 계정에 묶여 있어
                  그대로는 되돌릴 수 없는 자료라 내용을 통째로 넣어 둡니다(보관용 — 자동 복구 대상은 아니고, 파일을 보고 다시 넣을 수
                  있습니다). 받는 계정이 그 자료를 열 수 있을 때만 담깁니다.
                </p>
                <p>되돌리는 절차는 저장소의 docs/RESTORE.md 에 있습니다. 한 달에 한 번 받아 회사 밖(개인 드라이브 등)에 두시면 됩니다.</p>
              </div>
            ) : (
              <p className="t-muted mt-3">가져오기를 실행하면 현재 데이터를 덮어씁니다. 먼저 내보내기로 백업해 두세요.</p>
            )}
          </SettingCard>

          {/*
            운영 데이터 표로 내려받기.

             위 JSON 은 기계가 읽는 파일이라 사람이 숫자를 확인할 수 없습니다.
             표를 CSV 로 내려받으면 엑셀이 바로 열고, 대표님이 눈으로 검산할
             수 있습니다. 세무사·은행에 낼 자료도 여기서 나옵니다.

             복구용이 아니라는 것을 화면에 그대로 적습니다 — 백업인 줄 알고
             안심하는 것이 가장 위험합니다.
          */}
          <SettingCard
            icon={FileSpreadsheet}
            anchor="export"
            tile={{ group: 'data', short: '표 내려받기' }}
            title="운영 데이터 표로 내려받기"
            desc="거래처 · 수거 · 청구 · 입금 · 매출을 엑셀에서 열어 확인하고 보관합니다."
          >
            <div className="space-y-2" data-export-list>
              {tables.map((t) => (
                <div
                  key={t.key}
                  data-export-row={t.key}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-navy-50 px-3.5 py-3"
                >
                  <span className="min-w-0 flex-1 basis-[8rem]">
                    <span className="block break-keep font-bold text-navy-900">
                      {t.label}
                      <span className="ml-1.5 text-[0.98rem] font-semibold text-navy-400">
                        {t.rows.length.toLocaleString('ko-KR')}줄
                      </span>
                    </span>
                    <span className="mt-0.5 block break-keep text-[0.96rem] leading-snug text-navy-400">{t.desc}</span>
                  </span>
                  <button
                    type="button"
                    data-export-one={t.key}
                    disabled={t.rows.length === 0}
                    onClick={() => downloadCsv(t)}
                    className="shrink-0 rounded-full bg-white px-3.5 py-2 text-[1rem] font-bold text-navy-600 transition hover:bg-navy-100 disabled:opacity-40"
                  >
                    <Download size={15} className="mr-1 inline -translate-y-px" />
                    CSV
                  </button>
                </div>
              ))}
            </div>
            <button
              className="btn-navy mt-3 w-full"
              data-export-all
              onClick={() => void downloadAll()}
              disabled={exporting}
            >
              <Download size={18} strokeWidth={2.4} />
              {exporting ? '내려받는 중…' : `${tables.length}개 표 전부 내려받기`}
            </button>
            <p className="t-muted mt-3 break-keep">
              엑셀에서 바로 열립니다(한글 깨짐 없음). <b className="text-navy-600">이 파일로 시스템을 되돌리지는
              못합니다</b> — 보관·검산·제출용입니다. 되돌리는 것은 위의 전체 스냅샷으로 합니다 (무료 서버에는 자동
              백업이 없습니다 — 유료 플랜이면 Supabase 백업이 먼저입니다).
            </p>
          </SettingCard>

          {/*  사무실 자재 재고는 **자재 관리 화면으로 옮겼습니다** (0088).
               ⚠ 대표님 정리: 「설정」은 한 번 정해 두고 잘 안 바꾸는 **구조**,
                 재고·입고·조정·최근 변동은 **매일 보는 운영**입니다. 매일
                 쓰는 것을 설정 안쪽에 두면 매번 설정을 열게 됩니다.
               ⚠ 같은 화면을 두 자리에 두지 않습니다 — 두 자리에 있으면
                 「어느 쪽이 진짜인가」가 생깁니다. 여기에는 **가는 길만** 둡니다.
                 습관대로 설정을 여신 분이 길을 잃지 않게. */}
          <SettingCard
            icon={Package}
            anchor="stock"
            tile={{ group: 'work', short: '자재 재고' }}
            title="사무실 자재 재고"
            desc="자재 관리 화면으로 옮겼습니다. 매일 보는 것이라 설정 안쪽에 두지 않았습니다."
          >
            <Link
              data-stock-moved
              to="/materials"
              className="btn-ghost inline-flex"
              style={{ minHeight: 48 }}
            >
              자재 관리 화면 열기
            </Link>
          </SettingCard>

          {/*  차량 — 한 대도 없으면 수거 완료 입력이 불가능합니다.
               차량이 0대일 때는 이 카드를 화면 맨 위로 올립니다(위쪽 참조).
               여기 남는 것은 이미 등록이 끝난 뒤의 자리입니다. */}
          {data.vehicles.length > 0 && (
            <SettingCard
              icon={Truck}
              anchor="vehicles"
              tile={{ group: 'work', short: '운행 차량' }}
              title="운행 차량"
              desc="수거에 사용하는 차량을 등록합니다. 차량이 없으면 수거 입력을 할 수 없습니다."
            >
              <VehicleManager />
            </SettingCard>
          )}

          {/* 본인 비밀번호 변경 (실제 운영 모드에서만) */}
          {live && (
            <SettingCard
              icon={KeyRound}
              anchor="password"
              tile={{ group: 'work', short: '내 비밀번호' }}
              title="내 비밀번호"
              desc="본인 계정의 비밀번호를 변경합니다."
              tone="navy"
            >
              <PasswordCard />
            </SettingCard>
          )}

          {/* ── 실사용 전환: 사용자 계정 / 데이터 가져오기 ── */}
          {live && (
            <>
              {/*  0106 — 같은 화면(UserAdmin)이 「사용자 관리」 메뉴에도 있어 둘로 갈라져 있었습니다.
                   여기서는 가는 길만 둡니다 — 어느 쪽이 진짜인지 헷갈리지 않게. */}
              <SettingCard
                icon={Users}
                anchor="users"
                tile={{ group: 'work', short: '사용자 계정' }}
                title="사용자 계정"
                desc="계정 만들기 · 역할 · 사용/중지 · 비밀번호 초기화는 「사용자 관리」 화면 한 곳에서 합니다."
                tone="navy"
              >
                <button data-settings-users onClick={() => navigate('/users')} className="btn-navy">
                  사용자 관리 열기 <ArrowRight size={17} strokeWidth={2.4} />
                </button>
              </SettingCard>

              <SettingCard
                icon={Database}
                anchor="import-local"
                tile={{ group: 'data', short: '데이터 가져오기' }}
                title="브라우저 데이터 가져오기"
                desc="이 브라우저에 저장된 실제 데이터를 확인한 뒤 서버로 올립니다."
                tone="teal"
              >
                <ImportLocalCard />
              </SettingCard>
            </>
          )}

          {/* 성과 실증의 기준 — 시연 모드에서만 의미가 있습니다.
              실제 운영(live)에서는 모든 입력이 항상 실제 현장 데이터입니다. */}
          {!live && (
          <SettingCard
            icon={FlaskConical}
            anchor="mode"
            tile={{ group: 'mode', short: '운영 모드' }}
            title="운영 모드"
            desc="이후 저장되는 수거 입력·영업 기록을 시연 데이터로 남길지, 실제 현장 데이터로 남길지 정합니다."
            tone={demoActive ? 'amber' : 'teal'}
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { active: true, label: '시연 모드', desc: '시연 초기화로 되돌릴 수 있음 · 성과 실증에서 제외' },
                { active: false, label: '실제 현장 운영', desc: '실증 데이터로 집계 · 시연 초기화해도 보존' },
              ].map((m) => (
                <button
                  key={m.label}
                  onClick={() => {
                    setDemoActive(m.active)
                    flash(
                      'ok',
                      m.active
                        ? '시연 모드로 전환했습니다. 이후 입력은 시연 데이터로 기록됩니다.'
                        : '실제 현장 운영 모드로 전환했습니다. 이후 입력이 실증 데이터로 집계됩니다.',
                    )
                  }}
                  className={`rounded-2xl px-4 py-3.5 text-left transition ${
                    demoActive === m.active
                      ? 'bg-navy-900 text-white'
                      : 'bg-navy-50 text-navy-500 hover:text-navy-700'
                  }`}
                >
                  <p className="t-body font-extrabold">{m.label}</p>
                  <p className={`t-muted mt-1 break-keep ${demoActive === m.active ? 'text-navy-200' : ''}`}>
                    {m.desc}
                  </p>
                </button>
              ))}
            </div>
            <p className="t-muted mt-3 break-keep">
              이미 저장된 기록의 출처는 바뀌지 않습니다. 성과 지표의 「실제 현장 데이터」 집계와 실증 단계는 이
              모드를 끈 뒤 입력한 기록만으로 산출됩니다.
            </p>
          </SettingCard>
          )}

          {live ? (
            <SettingCard
              icon={Database}
              anchor="live"
              tile={{ group: 'data', short: '실제 운영' }}
              title="실제 운영 중"
              desc="이 계정은 서버(Supabase)에 연결되어 있습니다."
              tone="teal"
            >
              <p className="t-body break-keep font-bold text-navy-600">
                입력한 내용은 서버에 저장되어 다른 기기에서도 동일하게 보입니다.
              </p>
              <p className="t-muted mt-2.5 break-keep">
                실제 운영 데이터를 보호하기 위해 「시연 상태 초기화」·「샘플 데이터로 전체 초기화」·「거래처 세트
                전환」은 실제 운영 모드에서 동작하지 않습니다. 시연이 필요하면 로그아웃 후 시연 모드에서 사용해
                주세요.
              </p>
              {profile && (
                <p className="t-muted mt-2.5">
                  로그인 계정 · {profile.name || profile.email} ({profile.role})
                </p>
              )}
            </SettingCard>
          ) : (
          <SettingCard
            icon={PlayCircle}
            anchor="demo"
            tile={{ group: 'mode', short: '시연 데이터' }}
            title="시연 데이터 관리"
            desc="시연용 변경만 기준 상태로 되돌립니다. 실제 거래처 기본정보와 실제 현장 기록은 유지됩니다."
            tone="amber"
          >
            <div className="space-y-2.5">
              <button className="btn-ghost w-full justify-start" onClick={() => setConfirmKind('demo')}>
                <RotateCcw size={17} strokeWidth={2.4} /> 시연 상태 초기화
              </button>
              <button
                className="btn-ghost w-full justify-start"
                onClick={() => {
                  restoreToday()
                  flash('ok', '오늘 일정이 기준값으로 복원되었습니다.')
                }}
              >
                <CalendarClock size={17} strokeWidth={2.4} /> 오늘 일정만 복원
              </button>
              <button
                className="btn-ghost w-full justify-start"
                onClick={() => {
                  startDemo()
                  flash('ok', '새 시연 세션이 시작되었습니다.')
                }}
              >
                <PlayCircle size={17} strokeWidth={2.4} /> 시연 시작 (새 세션)
              </button>
            </div>
          </SettingCard>
          )}

          {!live && (
          <SettingCard
            icon={AlertTriangle}
            anchor="reset"
            tile={{ group: 'mode', short: '전체 초기화' }}
            title="전체 초기화"
            desc="모든 입력 내용을 지우고 초기 샘플 상태로 되돌립니다. 되돌릴 수 없습니다."
            tone="rose"
          >
            <button className="btn-danger w-full" onClick={() => setConfirmKind('reset')}>
              <RotateCcw size={17} strokeWidth={2.4} /> 샘플 데이터로 전체 초기화
            </button>
            <p className="t-muted mt-3">실행 전에 위의 「전체 데이터 JSON 내보내기」로 백업하는 것을 권장합니다.</p>
          </SettingCard>
          )}

          {/*  보관함 — 2026-12 대표님: 「사전 설문 · 사업계획서는 당장 필요 없으니 설정 깊숙이」.
               메뉴에서는 내렸고 여기서만 엽니다. 지운 것이 아니라 자료 · 주소 · 권한은 그대로입니다. */}
          {(archive.survey || archive.bizPlan) && (
            <SettingCard
              icon={Archive}
              anchor="archive"
              tile={{ group: 'archive', short: '보관함' }}
              hook={{ 'data-settings-archive': '' }}
              title="보관함 — 지금은 안 쓰는 화면"
              desc="신보 제출 때 쓰던 화면입니다. 메뉴에서만 내렸고, 자료는 그대로 있어 여기서 언제든 다시 엽니다."
            >
              <ArchiveLinks survey={archive.survey} bizPlan={archive.bizPlan} />
            </SettingCard>
          )}
        </div>
      </div>

      <Modal
        open={confirmKind !== null}
        title={confirmKind === 'reset' ? '전체 초기화' : '시연 상태 초기화'}
        onClose={() => setConfirmKind(null)}
        footer={
          <>
            <button className="btn-ghost flex-1" onClick={() => setConfirmKind(null)}>
              취소
            </button>
            <button
              className={confirmKind === 'reset' ? 'btn-danger flex-1' : 'btn-primary flex-1'}
              onClick={() => {
                if (confirmKind === 'reset') {
                  reset()
                  flash('ok', '샘플 데이터로 초기화했습니다.')
                } else {
                  resetDemo()
                  flash('ok', '시연 상태가 기본값으로 복원되었습니다.')
                }
                setConfirmKind(null)
              }}
            >
              초기화
            </button>
          </>
        }
      >
        <p className="t-body leading-relaxed text-navy-700">
          {confirmKind === 'reset'
            ? '입력한 수거 기록·메모·거래처 변경을 모두 지우고 초기 샘플 상태로 되돌립니다. 되돌릴 수 없습니다.'
            : '시연용 데이터만 기본 상태로 되돌립니다. 실제 거래처 기본정보와 거래처 세트는 유지됩니다.'}
        </p>
      </Modal>
    </PageShell>
    </SetNavCtx.Provider>
  )
}
