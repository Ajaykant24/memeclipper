import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Editor from './pages/editor'
import SignInPage from './pages/SignIn'
import SignUpPage from './pages/SignUp'
import HomePage from './pages/Home'
import ProjectsPage from './pages/Projects'
import RepurposePage from './pages/Repurpose'
import ProjectDetail from './pages/ProjectDetail'
import ProfilePage from './pages/Profile'
import ContactPage from './pages/Contact'
import TermsPage from './pages/Terms'
import PrivacyPage from './pages/Privacy'
import NotFoundPage from './pages/NotFound'
import AppLayout from './components/AppLayout'
import { useAuth } from './context/AuthContext'

function RequireAuth({ children }) {
  const { user, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="auth-shell">
        <div className="auth-card">Checking your session...</div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/signin" replace state={{ from: location }} />
  }

  return children
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/signin" element={<SignInPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/studio" element={<Dashboard />} />
        <Route path="/repurpose" element={<RepurposePage />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<ProjectDetail />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/editor/:clipId" element={<Editor />} />
      </Route>
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default App
