import '@fontsource-variable/noto-sans-thai'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import Layout from './components/Layout'
import { ToastProvider } from './components/Toast'
import { Loading } from './components/ui'
import { SessionProvider, useSession } from './lib/session'
import { Login, Setup } from './pages/Auth'
import Bill from './pages/Bill'
import Bills from './pages/Bills'
import Pos from './pages/Pos'
import Products from './pages/Products'
import Reports from './pages/Reports'
import Settings from './pages/Settings'

function App() {
  const { auth } = useSession()
  if (auth.status === 'loading') return <Loading />
  if (auth.needsSetup) return <Setup />
  if (!auth.user) return <Login />
  const owner = auth.user.role === 'owner'
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Pos />} />
        <Route path="bills" element={<Bills />} />
        <Route path="bills/:id" element={<Bill />} />
        {/* staff accounts never get these pages (and the server refuses their data) */}
        <Route path="products" element={owner ? <Products /> : <Navigate to="/" replace />} />
        <Route path="reports" element={owner ? <Reports /> : <Navigate to="/" replace />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <App />
        </SessionProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
