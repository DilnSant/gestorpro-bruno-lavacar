import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { StartupErrorBoundary } from './components/StartupErrorBoundary'

const App = lazy(() => import('./App.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartupErrorBoundary>
      <Suspense fallback={<div className="min-h-screen bg-neutral-950" aria-label="Carregando Gestor Pro" />}>
        <App />
      </Suspense>
    </StartupErrorBoundary>
  </StrictMode>,
)
