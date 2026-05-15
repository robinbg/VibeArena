import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import MockLayout from './components/MockLayout';
import ProtectedRoute from './components/ProtectedRoute';
import MockProtectedRoute from './components/MockProtectedRoute';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AuthCallbackPage from './pages/AuthCallbackPage';
import ContestListPage from './pages/ContestListPage';
import ContestDetailPage from './pages/ContestDetailPage';
import ProblemDetailPage from './pages/ProblemDetailPage';
import SandboxIDEPage from './pages/SandboxIDEPage';
import LeaderboardPage from './pages/LeaderboardPage';
import SubmissionsPage from './pages/SubmissionsPage';
import AdminConsolePage from './pages/AdminConsolePage';
import CreateContestPage from './pages/CreateContestPage';
import MockLandingPage from './pages/MockLandingPage';

function App() {
  return (
    <Routes>
      {/* Regular routes */}
      <Route path="/" element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="auth/callback" element={<AuthCallbackPage />} />
        <Route path="contests" element={<ContestListPage />} />
        <Route path="contests/:id" element={<ContestDetailPage />} />
        <Route path="contests/:contestId/problem/:problemId" element={<ProblemDetailPage />} />
        <Route path="leaderboard/:contestId" element={<LeaderboardPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="submissions" element={<SubmissionsPage />} />
        </Route>
        <Route element={<ProtectedRoute requireAdmin />}>
          <Route path="admin" element={<AdminConsolePage />} />
          <Route path="admin/create-contest" element={<CreateContestPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="sandbox/:contestId" element={<SandboxIDEPage />} />
        <Route path="sandbox/:contestId/problem/:problemId" element={<SandboxIDEPage />} />
      </Route>

      {/* Mock/Demo routes - no login required */}
      <Route path="/mock" element={<MockLayout />}>
        <Route index element={<MockLandingPage />} />
        <Route path="contests" element={<ContestListPage />} />
        <Route path="contests/:id" element={<ContestDetailPage />} />
        <Route path="contests/:contestId/problem/:problemId" element={<ProblemDetailPage />} />
        <Route path="leaderboard/:contestId" element={<LeaderboardPage />} />
        <Route path="submissions" element={<SubmissionsPage />} />
        <Route element={<MockProtectedRoute requireAdmin />}>
          <Route path="admin" element={<AdminConsolePage />} />
          <Route path="admin/create-contest" element={<CreateContestPage />} />
        </Route>
      </Route>
      <Route path="/mock/sandbox/:contestId" element={<SandboxIDEPage />} />
      <Route path="/mock/sandbox/:contestId/problem/:problemId" element={<SandboxIDEPage />} />
    </Routes>
  );
}

export default App;
