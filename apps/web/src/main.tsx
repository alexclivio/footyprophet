import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import Home from './Home.tsx';

function Router() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Fixtures and leaderboard pages use the App shell
  if (path.startsWith('/round/') || path.startsWith('/leaderboard')) {
    return <App />;
  }

  // "/" and anything else — Home handles redirect if signed in
  return <Home />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Router />
  </StrictMode>,
);
