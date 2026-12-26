/**
 * FILE: client/src/pages/About.jsx
 * The public "About" page (URL "/about"): why Settlr was built.
 */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import Logo from '../components/Logo.jsx';
import { useReveal } from '../hooks/useReveal.js';
import { applyTheme, getTheme } from '../theme.js';
import '../landing.css';

// Laptop: one chapter at a time. [when, headline, story]
const CHAPTERS = [
  ['First semester', 'The money just disappeared.', 'A plate of food here, an auto ride there, a quick UPI scan for something I will not even remember. Each payment felt too small to matter. Then the month was still going, and my money was already gone.'],
  ['Every trip', '“Wait, who paid for that?”', 'With friends it got messier. One of us paid for dinner, another for the cab, someone else for the room. Then came the long discussion: who paid, how much, who owes whom. We did the maths again and again, and some payments we simply forgot.'],
  ['The real cost', 'No savings, no investing.', 'I wanted to start investing. But you cannot invest what you have not saved, and you cannot save what you never track. And when I looked around, I saw I was not the only one.'],
  ['Last semester', 'So I opened my editor.', 'I was learning full-stack development, and the perfect problem was one I had lived with many times. I started from scratch and built Settlr to track every penny. Then, feature by feature, it grew: trip splitting, budgets, investments and more.'],
  ['The last days of 2026', 'From my friends to everyone.', 'Just before the new year, I deployed it and handed it to my closest friends. They tried it, tested it and liked it. That was the moment to make it public.'],
];

// Phones: the same story, short, in a single card
const SHORT_STORY = [
  'In my first semester, my money vanished before the month ended. Small UPI payments on food and travel, and I never kept track.',
  'Trips with friends were worse: who paid, how much, who owes whom? We calculated, argued and sometimes forgot. And with nothing saved, I could not invest either. I saw that many others faced the same thing.',
  'Last semester, while learning full-stack development, I decided to solve it. I built Settlr from scratch to track every penny.',
  'In the last days of 2026, I shared it with close friends. They tested it, liked it, and I made it public for everyone.',
];

export default function About() {
  const { user } = useAuth();
  useReveal();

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
        <header className="about-hero">
          <div className="l-eyebrow">The story behind Settlr</div>
          <h1 className="about-title">It started with an <span className="grad-text">empty wallet.</span></h1>
          <p className="about-intro">A student, a month that was longer than the money, and a problem worth solving.</p>
        </header>

        <ol className="story-long">
          {CHAPTERS.map(([when, title, text]) => (
            <li className="reveal" key={title}>
              <small>{when}</small>
              <h2>{title}</h2>
              <p>{text}</p>
            </li>
          ))}
        </ol>

        <div className="card story-short">
          {SHORT_STORY.map((text) => <p key={text}>{text}</p>)}
        </div>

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
