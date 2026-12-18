import { Link, Navigate, useNavigate } from 'react-router';
import { AuthForm } from './AuthForm';
import { useAuth } from './authContext';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();

  if (user) return <Navigate to="/" replace />;

  return (
    <AuthForm
      title="Create your account"
      subtitle="It takes less than a minute."
      submitLabel="Create account"
      fields={[
        { name: 'name', label: 'Full name', type: 'text', autoComplete: 'name' },
        { name: 'email', label: 'Email', type: 'email', autoComplete: 'email' },
        {
          name: 'password',
          label: 'Password',
          type: 'password',
          autoComplete: 'new-password',
          minLength: 10,
          hint: 'At least 10 characters. A short phrase is easiest to remember.',
        },
      ]}
      onSubmit={async ({ name = '', email = '', password = '' }) => {
        await register({ name, email, password });
        await navigate('/', { replace: true });
      }}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-indigo-600">
            Log in
          </Link>
        </>
      }
    />
  );
}
