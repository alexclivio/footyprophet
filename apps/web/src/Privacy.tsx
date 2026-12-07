import { useEffect, useState } from 'react';
import type { MeResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import Layout from './Layout';
import './Privacy.css';

export default function Privacy() {
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(u => setCurrentUser(u))
      .catch(() => setCurrentUser(null));
  }, []);

  return (
    <Layout currentUser={currentUser}>
      <main className="pv-main">
        <article className="pv-article">
          <h1 className="pv-title">Privacy policy</h1>
          <p className="pv-updated">Last updated: December 6, 2026</p>

          <p className="pv-intro">
            King of Calcio is a free Serie A prediction game run by Alessandro Clivio.
            This page explains what data the app keeps and why.
          </p>

          <section className="pv-section">
            <h2 className="pv-h2">What we collect</h2>
            <p>
              When you sign in with Google, we receive your name, email address and Google
              account ID. We store your email, your chosen username, your predictions, your
              points, and your kit avatar settings. We don't store your Google profile photo.
            </p>
          </section>

          <section className="pv-section">
            <h2 className="pv-h2">Why</h2>
            <p>
              To sign you in, run the game, and show the leaderboards. Your username, points
              and ranking are visible to other players. Your email and your predictions for
              matches that haven't started yet are not.
            </p>
          </section>

          <section className="pv-section">
            <h2 className="pv-h2">Cookies</h2>
            <p>
              We use one cookie to keep you signed in, and store your light/dark theme choice
              in your browser. No advertising or tracking cookies.
            </p>
          </section>

          <section className="pv-section">
            <h2 className="pv-h2">Who processes it</h2>
            <p>
              The app runs on Vercel (website), Render (server), and Neon (database). Sign-in
              is handled by Google. Match data comes from football-data.org and contains no
              personal data. We don't sell or share your data with anyone else.
            </p>
          </section>

          <section className="pv-section">
            <h2 className="pv-h2">Deleting your data</h2>
            <p>
              You can delete your account at any time from the{' '}
              <a href="/account" className="pv-link">Account page</a>. This permanently
              removes your account, predictions and points.
            </p>
          </section>

          <section className="pv-section">
            <h2 className="pv-h2">Contact</h2>
            <p>
              Questions:{' '}
              <a href="mailto:amrclivio@gmail.com" className="pv-link">amrclivio@gmail.com</a>
            </p>
          </section>
        </article>
      </main>
    </Layout>
  );
}
