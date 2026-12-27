import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './guide.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className="guide-shell">
      <h1>FamilyTime 가족 사용 안내</h1>
      <p>우리 가족의 일상 기록과 실시간 타이머를 시작하는 안내 페이지예요.</p>
      <a className="guide-cta" href="/">
        앱 열기
      </a>
    </main>
  </StrictMode>,
)
