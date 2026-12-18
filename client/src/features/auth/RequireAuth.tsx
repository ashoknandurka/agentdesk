import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import type { UserRole } from '../../types/auth';
import { useAuth } from './authContext';

interface Props {
  children: ReactNode;
  /** If set, only these roles may see the page. */
  roles?: UserRole[];
}

/** Route guard: shows the page only to logged-in users (with the right role). */
export function RequireAuth({ children, roles }: Props) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <div className="flex h-dvh items-center justify-center text-slate-400">Loading…</div>;
  }
  if (!user) {
    // Remember where they were going, so login can send them back there.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="text-slate-600">You don't have access to this page.</p>
        <Link to="/" className="text-indigo-600">
          Back to chat
        </Link>
      </div>
    );
  }
  return children;
}
