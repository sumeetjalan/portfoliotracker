import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Portfolio from './pages/Portfolio.jsx';
import StockDetail from './pages/StockDetail.jsx';
import DataSourceToggle from './components/DataSourceToggle.jsx';

function Layout() {
  const { authed, logout } = useAuth();
  if (!authed) return <Navigate to="/login" replace />;
  return (
    <>
      <header><b>Portfolio Tracker</b><span className="grow" /><DataSourceToggle /><button className="link" onClick={logout}>Sign out</button></header>
      <main><Outlet /></main>
      <footer className="muted">Informational only, not investment advice.</footer>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Portfolio />} />
        <Route path="/stock/:symbol" element={<StockDetail />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
