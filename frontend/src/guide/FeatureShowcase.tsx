import { useState } from 'react'
import { AI_COPY_PERIODS, type CopyPeriodKey } from './guideContent'
import aicopyDarkSrc from './screenshots/aicopy-dark.webp'
import aicopyLightSrc from './screenshots/aicopy-light.webp'
import babyDarkSrc from './screenshots/baby-dark.webp'
import babyLightSrc from './screenshots/baby-light.webp'
import dietDarkSrc from './screenshots/diet-dark.webp'
import dietLightSrc from './screenshots/diet-light.webp'
import timerDarkSrc from './screenshots/timer-dark.webp'
import timerLightSrc from './screenshots/timer-light.webp'
import workoutDarkSrc from './screenshots/workout-dark.webp'
import workoutLightSrc from './screenshots/workout-light.webp'
import { handleTabListKeyDown } from './tabListKeyboard'
import { useResettableTimeout } from './useResettableTimeout'

type FeatureKey = 'baby' | 'diet' | 'workout' | 'timer' | 'aicopy'
type AiModeKey = 'copy' | 'mcp'

const FEATURE_TABS: readonly { key: FeatureKey; label: string }[] = [
  { key: 'baby', label: '👶 육아' },
  { key: 'diet', label: '🍽 식단/수면' },
  { key: 'workout', label: '💪 운동' },
  { key: 'timer', label: '⏱ 실시간 타이머' },
  { key: 'aicopy', label: '🤖 AI 연동' },
]

const FEATURE_KEYS: readonly FeatureKey[] = FEATURE_TABS.map((tab) => tab.key)
const AI_MODE_KEYS: readonly AiModeKey[] = ['copy', 'mcp']

const SCREENSHOT_WIDTH = 780
const SCREENSHOT_HEIGHT = 1688

interface FeatureScreenshotProps {
  lightSrc: string
  darkSrc: string
  alt: string
  lazy?: boolean
}

function FeatureScreenshot({ lightSrc, darkSrc, alt, lazy = true }: FeatureScreenshotProps) {
  return (
    <div className="ft-screenshot-frame">
      <picture className="ft-screenshot-picture">
        <source media="(prefers-color-scheme: dark)" srcSet={darkSrc} type="image/webp" />
        <img
          src={lightSrc}
          alt={alt}
          width={SCREENSHOT_WIDTH}
          height={SCREENSHOT_HEIGHT}
          loading={lazy ? 'lazy' : undefined}
          decoding="async"
          className="ft-screenshot-img"
        />
      </picture>
    </div>
  )
}

interface FeatureShowcaseProps {
  onShowToast: (message: string) => void
}

function AiIntegrationCard({ onShowToast }: { onShowToast: (message: string) => void }) {
  const [aiMode, setAiMode] = useState<AiModeKey>('copy')
  const [copyPeriod, setCopyPeriod] = useState<CopyPeriodKey>('today')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle')
  const copyResetTimer = useResettableTimeout()

  const selectedCopySample =
    AI_COPY_PERIODS.find((period) => period.key === copyPeriod)?.sample ?? AI_COPY_PERIODS[0].sample

  const handleSelectPeriod = (periodKey: CopyPeriodKey) => {
    setCopyPeriod(periodKey)
    copyResetTimer.clear()
    setCopyStatus('idle')
  }

  const handleCopySample = async () => {
    let copied = false
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(selectedCopySample)
        copied = true
      } catch {
        copied = false
      }
    }

    setCopyStatus(copied ? 'copied' : 'fallback')
    onShowToast(
      copied
        ? '예시 일과 요약이 복사됐어요!'
        : '브라우저에서 복사가 제한되어 있어요. 위 예시 문구를 직접 선택해 복사해 주세요.',
    )

    copyResetTimer.schedule(() => {
      setCopyStatus('idle')
    }, 2200)
  }

  const copyButtonLabel =
    copyStatus === 'copied'
      ? '✓ 복사됐어요! 붙여넣어 보세요'
      : copyStatus === 'fallback'
        ? '직접 선택해 복사해 주세요'
        : '복사해보기'

  return (
    <div className="ft-card ft-card-elevated ft-card-bordered ft-stack-sm">
      <div
        role="tablist"
        aria-label="AI 연동 방식"
        className="ft-segmented ft-segmented-grid-2"
        onKeyDown={(event) => handleTabListKeyDown(event, AI_MODE_KEYS, aiMode, setAiMode)}
      >
        <button
          id="ai-mode-copy"
          type="button"
          role="tab"
          aria-selected={aiMode === 'copy'}
          aria-controls="ai-panel-copy"
          tabIndex={aiMode === 'copy' ? 0 : -1}
          onClick={() => setAiMode('copy')}
          className="ft-segmented-tab"
        >
          📋 클립보드 복사
        </button>
        <button
          id="ai-mode-mcp"
          type="button"
          role="tab"
          aria-selected={aiMode === 'mcp'}
          aria-controls="ai-panel-mcp"
          tabIndex={aiMode === 'mcp' ? 0 : -1}
          onClick={() => setAiMode('mcp')}
          className="ft-segmented-tab"
        >
          🔌 MCP 직접 연동
        </button>
      </div>

      <div
        id="ai-panel-copy"
        role="tabpanel"
        aria-labelledby="ai-mode-copy"
        hidden={aiMode !== 'copy'}
        className="ft-stack-sm"
      >
        <div className="ft-row-between">
          <div className="ft-period-row" role="group" aria-label="요약 기간 선택">
            {AI_COPY_PERIODS.map((period) => (
              <button
                key={period.key}
                type="button"
                aria-pressed={copyPeriod === period.key}
                onClick={() => handleSelectPeriod(period.key)}
                className={
                  copyPeriod === period.key
                    ? 'ft-period-btn ft-accent-soft'
                    : 'ft-period-btn ft-subtle'
                }
              >
                {period.label}
              </button>
            ))}
          </div>
          <span className="ft-pill ft-subtle ft-text-secondary">더미 예시</span>
        </div>
        <pre className="ft-copy-pre ft-mono">{selectedCopySample}</pre>
        <button
          type="button"
          onClick={() => void handleCopySample()}
          className="ft-btn ft-btn-accent ft-btn-block"
        >
          {copyButtonLabel}
        </button>
      </div>

      <div
        id="ai-panel-mcp"
        role="tabpanel"
        aria-labelledby="ai-mode-mcp"
        hidden={aiMode !== 'mcp'}
        className="ft-stack-sm"
      >
        <div className="ft-row-between ft-text-xs">
          <span className="ft-mcp-status">
            <span className="ft-dot ft-live-dot" aria-hidden="true" />
            Claude · Antigravity 연동 예시
          </span>
          <span className="ft-pill ft-subtle ft-text-secondary">OAuth · API 키</span>
        </div>
        <div className="ft-chat-stack">
          <div className="ft-chat-row ft-chat-row-user">
            <div className="ft-chat-bubble ft-chat-bubble-user ft-accent-soft">
              이번 주 우리 아이 낮잠 패턴 어땠어?
            </div>
          </div>
          <div className="ft-chat-row ft-chat-row-ai">
            <div className="ft-chat-bubble ft-chat-bubble-ai ft-subtle ft-stack-xs">
              <p>
                최근 7일 평균 낮잠은 <strong>2시간 15분</strong>이에요. 오후 낮잠이 어제보다 20분
                늦어져서 오늘은 14:30쯤 재우면 좋아요.
              </p>
              <div className="ft-mcp-guide-badge ft-timer-surface">
                <span className="ft-font-semibold">✨ 임시 일과 가이드 등록됨</span>
                <span className="ft-opacity-85">14:30 낮잠</span>
              </div>
            </div>
          </div>
        </div>
        <p className="ft-text-xs ft-text-muted ft-pt-1">
          설정 → <strong className="ft-text-secondary">MCP / 연동 관리</strong>에서 안전하게
          연결하고 언제든 바로 해제할 수 있어요.
        </p>
      </div>
    </div>
  )
}

export function FeatureShowcase({ onShowToast }: FeatureShowcaseProps) {
  const [activeFeature, setActiveFeature] = useState<FeatureKey>('baby')

  return (
    <section id="features" className="ft-section ft-stack-md">
      <div className="ft-section-head">
        <p className="ft-eyebrow">핵심 사용법</p>
        <h2 className="ft-section-title">매일 쓰는 5가지 기능</h2>
        <p className="ft-section-desc">탭을 눌러 실제 앱 화면과 쓰는 법을 가볍게 살펴보세요.</p>
      </div>

      <div className="ft-tab-scroller">
        <div
          role="tablist"
          aria-label="핵심 기능 탭"
          className="ft-segmented ft-segmented-features"
          onKeyDown={(event) =>
            handleTabListKeyDown(event, FEATURE_KEYS, activeFeature, setActiveFeature)
          }
        >
          {FEATURE_TABS.map((tab) => (
            <button
              key={tab.key}
              id={`feat-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={activeFeature === tab.key}
              aria-controls={`feat-panel-${tab.key}`}
              tabIndex={activeFeature === tab.key ? 0 : -1}
              onClick={() => setActiveFeature(tab.key)}
              className="ft-segmented-tab"
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div
        id="feat-panel-baby"
        role="tabpanel"
        aria-labelledby="feat-tab-baby"
        hidden={activeFeature !== 'baby'}
        className="ft-feature-grid"
      >
        <div className="ft-stack-sm">
          <span className="ft-badge ft-accent-soft">👶 육아 기록장</span>
          <h3 className="ft-feature-title">
            “마지막으로 언제 먹었지?”
            <br />
            물어보지 않아도 바로 알아요
          </h3>
          <p className="ft-lead">
            수유·낮잠·기저귀를 한 번씩만 톡 눌러 두면, 맨 위 경과 요약에서 지난 시간을 자동으로
            계산해 줘요.
          </p>
          <ul className="ft-bullet-list">
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>자주 쓰는 양(예: 120ml, 150ml)을 버튼으로 바로 선택할 수 있어요.</span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>
                병원 메모나 준비물은 상단 <strong>+ 공지</strong>에 붙여 두면 놓치지 않아요.
              </span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>각 기록에 누가 남겼는지 자동으로 같이 보여서 인수인계가 편해요.</span>
            </li>
          </ul>
        </div>

        <FeatureScreenshot
          lightSrc={babyLightSrc}
          darkSrc={babyDarkSrc}
          alt="우리 아이 육아 기록장 실제 앱 화면 — 공지, 마지막 식사·수면·기저귀 경과 요약, 일과 가이드, 빠른 기록 버튼과 타임라인"
          lazy={false}
        />
      </div>

      <div
        id="feat-panel-diet"
        role="tabpanel"
        aria-labelledby="feat-tab-diet"
        hidden={activeFeature !== 'diet'}
        className="ft-feature-grid"
      >
        <div className="ft-stack-sm">
          <span className="ft-badge ft-accent-soft">🍽 식단 / 수면</span>
          <h3 className="ft-feature-title">가볍게 남기는 하루 밥상과 잠</h3>
          <p className="ft-lead">
            복잡한 칼로리 계산 없이, 먹은 메뉴와 잠든 시간만 툭 적어 두면 오늘 컨디션이 자연스럽게
            보여요.
          </p>
          <ul className="ft-bullet-list">
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>상단 요약에서 오늘 챙긴 끼니와 수면 시간을 한눈에 확인해요.</span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>
                <strong>일과 가이드</strong>가 시간에 맞춰 가볍게 챙길 일을 알려줘요.
              </span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>부담스러운 날엔 가이드의 ‘오늘 해제’를 눌러 조용히 넘겨도 돼요.</span>
            </li>
          </ul>
        </div>

        <FeatureScreenshot
          lightSrc={dietLightSrc}
          darkSrc={dietDarkSrc}
          alt="식단·수면 기록장 실제 앱 화면 — 공지, 오늘 식사·간식과 수면 요약, 일과 가이드, 기록 버튼과 타임라인"
        />
      </div>

      <div
        id="feat-panel-workout"
        role="tabpanel"
        aria-labelledby="feat-tab-workout"
        hidden={activeFeature !== 'workout'}
        className="ft-feature-grid"
      >
        <div className="ft-stack-sm">
          <span className="ft-badge ft-accent-soft">💪 운동 기록장</span>
          <h3 className="ft-feature-title">
            오늘 할 운동을 보고,
            <br />
            끝난 종목만 톡 체크해요
          </h3>
          <p className="ft-lead">
            자주 하는 루틴을 미리 담아 두면 매번 종목을 새로 적지 않아도 되고, 오늘 목표 달성률도
            차곡차곡 쌓여요.
          </p>
          <ul className="ft-bullet-list">
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>
                <strong>오늘의 운동</strong>에서 남은 종목과 완료한 세트가 바로 보여요.
              </span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>컨디션에 따라 가벼운 스트레칭만 기록해도 충분해요.</span>
            </li>
            <li>
              <span className="ft-bullet-accent">•</span>
              <span>지난 주 기록과 비교하며 무리하지 않고 꾸준히 이어갈 수 있어요.</span>
            </li>
          </ul>
        </div>

        <FeatureScreenshot
          lightSrc={workoutLightSrc}
          darkSrc={workoutDarkSrc}
          alt="운동 기록장 실제 앱 화면 — 오늘의 운동 루틴 진행률, 완료한 종목 체크, 기록 추가 버튼과 타임라인"
        />
      </div>

      <div
        id="feat-panel-timer"
        role="tabpanel"
        aria-labelledby="feat-tab-timer"
        hidden={activeFeature !== 'timer'}
        className="ft-feature-grid"
      >
        <div className="ft-stack-sm">
          <span className="ft-badge ft-timer-surface">⏱ 실시간 타이머</span>
          <h3 className="ft-feature-title">
            앱을 닫아도,
            <br />
            엄마가 켜고 아빠가 꺼도 괜찮아요
          </h3>
          <p className="ft-lead">
            수면이나 수유처럼 시작과 끝이 있는 활동은 타이머를 켜 두세요. 화면을 잠그거나 다른 앱을
            써도 시간이 안전하게 흐르고 있어요.
          </p>
          <ul className="ft-bullet-list">
            <li>
              <span className="ft-bullet-timer">•</span>
              <span>한 사람이 시작한 타이머가 가족 모두의 화면 맨 위에 함께 떠요.</span>
            </li>
            <li>
              <span className="ft-bullet-timer">•</span>
              <span>
                깜빡 늦게 눌렀다면 <strong>보정</strong>에서 시작·끝 시간을 편하게 고칠 수 있어요.
              </span>
            </li>
            <li>
              <span className="ft-bullet-timer">•</span>
              <span>중간에 브라우저를 닫았다가 다시 열어도 이어서 진행돼요.</span>
            </li>
          </ul>
        </div>

        <FeatureScreenshot
          lightSrc={timerLightSrc}
          darkSrc={timerDarkSrc}
          alt="실시간 타이머 실제 앱 화면 — 상단 경과 요약의 진행 중 표시와 수면 낮잠 타이머 경과 시간 및 종료 버튼"
        />
      </div>

      <div
        id="feat-panel-aicopy"
        role="tabpanel"
        aria-labelledby="feat-tab-aicopy"
        hidden={activeFeature !== 'aicopy'}
        className="ft-feature-grid"
      >
        <div className="ft-stack-md">
          <div className="ft-stack-sm">
            <span className="ft-badge ft-accent-soft">🤖 AI 연동 (복사 · MCP)</span>
            <h3 className="ft-feature-title">
              복사해서 바로 묻거나,
              <br />
              AI가 직접 읽어오게 연결해요
            </h3>
            <p className="ft-lead">
              병원 진료나 컨디션 상담이 필요할 때 두 가지 방법으로 AI와 손쉽게 이어 쓸 수 있어요.
            </p>
            <ul className="ft-bullet-list">
              <li>
                <span className="ft-bullet-accent">①</span>
                <span>
                  <strong>원탭 클립보드 복사</strong>: 오늘·최근 24시간·3일·7일·직접 선택 기간의
                  육아/식단·수면/운동 기록을 읽기 좋은 글로 한 번에 복사해 ChatGPT·Gemini·Claude에
                  그대로 붙여넣어요.
                </span>
              </li>
              <li>
                <span className="ft-bullet-timer">②</span>
                <span>
                  <strong>MCP 자동 연동</strong>: 한 번 연결해 두면 매번 복사하지 않아도 AI 비서가
                  우리 가족 기록과 통계를 직접 읽고 <em>“이번 주 낮잠 패턴 분석해 줘”</em>,{' '}
                  <em>“오늘 운동 어땠어?”</em>에 바로 답해줘요.
                </span>
              </li>
              <li>
                <span className="ft-bullet-accent">•</span>
                <span>
                  필요할 때는 AI가 <strong>임시 일과 가이드</strong>를 홈 화면에 살짝 띄워 주기도
                  해요. (연결·해제는 설정에서 언제든 버튼 하나로!)
                </span>
              </li>
            </ul>
          </div>

          <AiIntegrationCard onShowToast={onShowToast} />
        </div>

        <FeatureScreenshot
          lightSrc={aicopyLightSrc}
          darkSrc={aicopyDarkSrc}
          alt="AI 상담용 일과 복사 실제 앱 화면 — 기간 선택 버튼과 구조화된 마크다운 미리보기 및 클립보드 복사 버튼"
        />
      </div>

      <p className="ft-footnote">
        ※ 위 화면들은 실제 가족 정보나 실명이 없는 <strong>더미 데이터로 캡처한 실제 앱 화면</strong>
        이에요.
      </p>
    </section>
  )
}
