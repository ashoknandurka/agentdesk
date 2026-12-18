import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { AuthForm } from './AuthForm';
import { useAuth } from './authContext';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  if (user) return <Navigate to={from} replace />;

  return (
    <AuthForm
      title="Log in"
      subtitle="Chat with our support assistant about your orders."
      submitLabel="Log in"
      fields={[
        { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
        { name: 'password', label: 'Password', type: 'password', autoComplete: 'current-password' },
      ]}
      onSubmit={async ({ email = '', password = '' }) => {
        await login({ email, password });
        await navigate(from, { replace: true });
      }}
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-medium text-indigo-600">
            Create an account
          </Link>
        </>
      }
    />
  );
}
