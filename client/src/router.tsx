import { createBrowserRouter, Link } from 'react-router';
import { ChatLayout } from './features/chat/ChatLayout';
import { ConversationPage } from './features/chat/ConversationPage';
import { WelcomeScreen } from './features/chat/WelcomeScreen';
import { KnowledgeBasePage } from './features/knowledge-base/KnowledgeBasePage';

/**
 * URL → screen map.
 *   /                  → welcome screen (no conversation yet)
 *   /c/:conversationId → an open conversation
 *   /knowledge-base    → upload and manage policy documents (admin-only from Phase 10)
 * Both render inside ChatLayout (sidebar + <Outlet />).
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <ChatLayout />,
    children: [
      { index: true, element: <WelcomeScreen /> },
      { path: 'c/:conversationId', element: <ConversationPage /> },
      { path: 'knowledge-base', element: <KnowledgeBasePage /> },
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
