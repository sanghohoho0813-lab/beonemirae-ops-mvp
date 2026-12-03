import { Link } from 'react-router-dom'
import { ChevronRight, FileText, Star } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { canAccess } from '../lib/access'
import { BIZ_SURVEY_ENABLED, SURVEY_MENU_NAME, SURVEY_PATH } from '../lib/bizSurvey'
import { BIZPLAN_MENU_NAME, BIZPLAN_PATH } from '../lib/bizPlan'
import { useBizPlanMenu } from './bizPlan/useBizPlanMenu'
import { useBizPlanTodo } from './bizPlan/useBizPlanTodo'

// ─────────────────────────────────────────────────────────────────────────────
// 보관함 — 지금은 안 쓰는 화면 (2026-12)
//
//  대표님: 「뉴본펭귄 사전 설문 · 제출 예정 사업계획서 — 당장 필요 없으니 왼쪽 메뉴 · 폰에서 안 보이게,
//  설정 안 깊숙이」. 그래서 메뉴(왼쪽 · 접힌 메뉴 · 폰 더보기 · 아래 탭 숫자)에서는 내렸고, 여기서만 엽니다.
//
//  ⚠ 지운 것이 아닙니다. 화면 · 주소(/newborn-survey · /bizplan) · 자료 · 권한은 그대로입니다.
//    보이는 사람도 예전과 같습니다 — 설문은 대표 · 사무실 계정, 사업계획서는 참여자로 등록된 계정.
//    둘 다 안 보이는 계정에게는 이 칸 자체가 없습니다(SettingsArchive 가 null).
// ─────────────────────────────────────────────────────────────────────────────

/** 이 계정에게 보관함에 보일 것이 있는가 — 설정 화면이 칸을 그릴지 정합니다 */
export function useArchiveItems(): { survey: boolean; bizPlan: boolean } {
  const { configured, role } = useAuth()
  const survey = BIZ_SURVEY_ENABLED && (!configured || canAccess(role, SURVEY_PATH))
  const bizPlan = useBizPlanMenu()
  return { survey, bizPlan }
}

const row =
  'flex min-h-[56px] items-center gap-3 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-inset ring-navy-100 transition hover:bg-navy-50 active:bg-navy-50'

export function ArchiveLinks({ survey, bizPlan }: { survey: boolean; bizPlan: boolean }) {
  //  결정이 남았으면 여기에만 작게 — 메뉴에서는 내렸으니 대표님 · 이사님이 들어와 보면 알 수 있게
  const todo = useBizPlanTodo()
  return (
    <div className="space-y-2" data-archive-links>
      {survey && (
        <Link to={SURVEY_PATH} data-archive-survey className={row}>
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Star size={19} strokeWidth={2.4} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-keep font-extrabold text-navy-900">{SURVEY_MENU_NAME}</span>
            <span className="t-muted block break-keep">답한 내용은 그대로 있습니다</span>
          </span>
          <ChevronRight size={18} strokeWidth={2.6} className="shrink-0 text-navy-400" aria-hidden="true" />
        </Link>
      )}
      {bizPlan && (
        <Link to={BIZPLAN_PATH} data-archive-bizplan className={row}>
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <FileText size={19} strokeWidth={2.4} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block break-keep font-extrabold text-navy-900">{BIZPLAN_MENU_NAME}</span>
            {todo ? (
              <span data-archive-bizplan-todo={todo.left} className="mt-0.5 inline-block break-keep rounded-full bg-amber-100 px-2 py-0.5 text-[0.86rem] font-extrabold text-amber-900">
                {todo.left > 0 ? `고르실 결정 ${todo.left}개 남음` : `의견 조율 필요 ${todo.split}개`}
              </span>
            ) : (
              <span className="t-muted block break-keep">신보 뉴본펭귄 · 내용 · 판 · 결정 기록 그대로</span>
            )}
          </span>
          <ChevronRight size={18} strokeWidth={2.6} className="shrink-0 text-navy-400" aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}
