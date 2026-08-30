import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Login from './pages/Login';
import Register from './pages/Register';
import CustomerDashboard from './pages/CustomerDashboard';
import AgentDashboard from './pages/AgentDashboard';
import NewTicket from './pages/NewTicket';
import TicketDetail from './pages/TicketDetail';

function Protected({ role, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'agent' ? '/agent' : '/customer'} replace />;
  return children;
}

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="navbar">
      <Link className="brand" to="/">
        SupportFlow
      </Link>
      <div>
        {user ? (
          <>
            <span style={{ marginRight: 14 }}>
              {user.name} ({user.role})
            </span>
            <button
              className="btn secondary"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login" style={{ marginRight: 12 }}>
              Log in
            </Link>
            <Link to="/register">Register</Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const { user } = useAuth();

  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Navigate to={user ? (user.role === 'agent' ? '/agent' : '/customer') : '/login'} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/customer"
          element={
            <Protected role="customer">
              <CustomerDashboard />
            </Protected>
          }
        />
        <Route
          path="/tickets/new"
          element={
            <Protected role="customer">
              <NewTicket />
            </Protected>
          }
        />
        <Route
          path="/agent"
          element={
            <Protected role="agent">
              <AgentDashboard />
            </Protected>
          }
        />
        <Route
          path="/tickets/:id"
          element={
            <Protected>
              <TicketDetail />
            </Protected>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
