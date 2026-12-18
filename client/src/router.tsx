import { createBrowserRouter, Link } from 'react-router';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { RequireAuth } from './features/auth/RequireAuth';
import { ChatLayout } from './features/chat/ChatLayout';
import { ConversationPage } from './features/chat/ConversationPage';
import { WelcomeScreen } from './features/chat/WelcomeScreen';
import { KnowledgeBasePage } from './features/knowledge-base/KnowledgeBasePage';
import { SupportHome, SupportLayout } from './features/support/SupportLayout';
import { TicketDetailPage } from './features/support/TicketDetailPage';

/**
 * URL → screen map.
 *   /                  → welcome screen (no conversation yet)
 *   /c/:conversationId → an open conversation
 *   /knowledge-base    → upload and manage policy documents (admins only)
 *   /support           → support dashboard: ticket queue (agents and admins)
 *   /support/tickets/:ticketNumber → one ticket
 *   /login, /register  → public
 * Everything inside ChatLayout (sidebar + <Outlet />) requires a login.
 * These guards only decide what to SHOW; the server enforces the same rules on every call.
 */
export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    path: '/support',
    element: (
      <RequireAuth roles={['agent', 'admin']}>
        <SupportLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <SupportHome /> },
      { path: 'tickets/:ticketNumber', element: <TicketDetailPage /> },
    ],
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <ChatLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <WelcomeScreen /> },
      { path: 'c/:conversationId', element: <ConversationPage /> },
      {
        path: 'knowledge-base',
        element: (
          <RequireAuth roles={['admin']}>
            <KnowledgeBasePage />
          </RequireAuth>
        ),
      },
    ],
  },
  {
    path: '*',
    element: (
      <div className="flex h-dvh flex-col items-center justify-center gap-2">
        <p className="text-slate-600">Page not found</p>
        <Link to="/" className="text-indigo-600">
          Go home
        </Link>
      </div>
    ),
  },
]);
