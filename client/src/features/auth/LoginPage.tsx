import { Link, Navigate, useLocation } from 'react-router';
import { AuthForm } from './AuthForm';
import { DemoAccounts } from './DemoAccounts';
import { useAuth } from './authContext';

export function LoginPage() {
  const { user, login } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  // Back to the page they wanted; otherwise staff start in the support dashboard.
  if (user) return <Navigate to={from ?? (user.role === 'customer' ? '/' : '/support')} replace />;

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
        await login({ email, password }); // re-renders: the <Navigate> above takes over
      }}
      Below={DemoAccounts}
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
