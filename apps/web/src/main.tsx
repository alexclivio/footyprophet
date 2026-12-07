import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import Account from './Account.tsx';
import Home from './Home.tsx';
import Leaderboard from './Leaderboard.tsx';

function Router() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (path === '/fixtures' || path.startsWith('/round/')) return <App />;
  if (path.startsWith('/leaderboard')) return <Leaderboard />;
  if (path.startsWith('/account')) return <Account />;

  // "/" and anything else — Home handles redirect if signed in
  return <Home />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router />
  </StrictMode>,
);
