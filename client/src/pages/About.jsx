/**
 * FILE: client/src/pages/About.jsx
 * The public "About" page (URL "/about"): why Settlr was built.
 */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Logo from '../components/Logo.jsx';
import { applyTheme, getTheme } from '../theme.js';
import '../landing.css';

const CHAPTERS = [
  ['Where did my money go?', 'In my first semester, I never kept track of my money. A UPI payment for food, another for travel, one more for something small. Each one took a second, and before the month ended, the money was gone. Soon I realised I was not the only one. Almost everyone around me was facing the same thing.'],
  ['Who paid for what?', 'Trips with friends made it harder. Someone paid for the food, someone for the ride, someone for the stay. Later we had to sit and think: who paid, how much, and who owes whom? Then came the calculating and splitting, and sometimes we simply forgot.'],
  ['The missing savings', 'I also wanted to invest, but I could not invest what I could not save. And I could not save money I was not even tracking.'],
  ['So I built it', 'Last semester I was learning full-stack development, and here was a problem I had faced again and again. So I decided to solve it. I started from scratch and built Settlr to track every penny, then kept adding what I wished I had: trip splitting, budgets, investments and more.'],
  ['Going public', 'In the closing days of 2026, just before the new year, I deployed Settlr and shared it with my close friends. They tried it, tested it and liked it. That gave me the confidence to make it public for everyone.'],
];

export default function About() {
  const { user } = useAuth();

  useEffect(() => {
    applyTheme(getTheme());
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="landing">
      <main className="about">
        <div className="about-top">
          <Link to="/" className="l-brand"><Logo size={34} /> Settlr</Link>
          <Link className="btn-secondary btn-link" to={user ? '/app' : '/'}>← Back</Link>
        </div>
        <div className="l-eyebrow">About Settlr</div>
        <h1 className="about-title">It started with an <span className="grad-text">empty wallet.</span></h1>
        {CHAPTERS.map(([title, text]) => (
          <section className="card about-card" key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
        <p className="about-sign">
          I hope Settlr helps you know where your money goes, and keeps the maths out of your friendships.
          <b>Saiyam Kumar</b>
          <span>Creator of Settlr</span>
        </p>
        <Link className="btn-primary btn-link l-btn-lg" to={user ? '/app' : '/register'}>{user ? 'Go to dashboard' : 'Get started free'}</Link>
      </main>
    </div>
  );
}
