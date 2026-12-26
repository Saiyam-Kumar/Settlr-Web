/**
 * FILE: client/src/components/HeroScene.jsx
 *
 * WHAT:  The animated 3D scene in the landing-page hero: a gradient wallet card, an
 *        expenses list, a chart, a "Settled" badge, an avatar split chip and three spinning
 *        coins, all floating at different depths. It is decoration, so it is aria-hidden.
 *
 * HOW IT WORKS (the styles live in landing.css, see the explanation at its top):
 *   - Each floating piece has a "--z" depth. Pieces with a bigger depth move more when the
 *     scene tilts, which makes it feel three-dimensional.
 *   - onPointerMove measures where the mouse is inside the scene (-0.5 .. +0.5) and writes
 *     the tilt into two CSS variables, --rx and --ry. We set CSS variables directly on the
 *     element instead of using React state, so the animation stays smooth (no redraw of
 *     React components 60 times a second).
 *   - Adding the class "is-active" switches off the slow automatic sway and lets the mouse
 *     steer. Leaving the scene removes it, and the sway resumes.
 *   - All numbers here are SAMPLE data for the preview, not real accounts.
 */
import { useRef } from 'react';

const BARS = [38, 55, 44, 72, 60, 88, 66];

export default function HeroScene() {
  const scene = useRef(null);

  function onMove(e) {
    const el = scene.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${x * 24}deg`);
    el.style.setProperty('--rx', `${-y * 18}deg`);
    el.classList.add('is-active');
  }

  function onLeave() {
    scene.current?.classList.remove('is-active');
  }

  return (
    <div className="scene" ref={scene} onPointerMove={onMove} onPointerLeave={onLeave} aria-hidden="true">
      <div className="scene-glow" />
      <div className="scene-stage">
        {/* Wallet card */}
        <div className="layer l-card" style={{ '--z': '60px', '--d': '0s' }}>
          <div className="wallet">
            <div className="wallet-top">
              <span>Goa Trip · 4 friends</span>
              <span className="wallet-chip" />
            </div>
            <div className="wallet-bal">₹48,250.00</div>
            <div className="wallet-row">
              <span>Shared total</span>
              <span>●●●● 2026</span>
            </div>
          </div>
        </div>

        {/* Recent expenses */}
        <div className="layer glass l-list" style={{ '--z': '120px', '--d': '-1.6s' }}>
          <div className="mini-title">RECENT EXPENSES</div>
          <div className="mini-row">
            <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
              <span className="dot" style={{ background: '#f59e0b22', color: '#f59e0b' }}>🍽</span>
              <div><b>Beach shack dinner</b><small>Paid by Saiyam</small></div>
            </div>
            <span className="mini-amt">₹3,200</span>
          </div>
          <div className="mini-row">
            <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
              <span className="dot" style={{ background: '#0ea5e922', color: '#0ea5e9' }}>🛵</span>
              <div><b>Scooter rental</b><small>Paid by Stuti</small></div>
            </div>
            <span className="mini-amt">₹1,800</span>
          </div>
          <div className="mini-row">
            <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
              <span className="dot" style={{ background: '#8b5cf622', color: '#8b5cf6' }}>🏨</span>
              <div><b>Hotel, 2 nights</b><small>Paid by Krish</small></div>
            </div>
            <span className="mini-amt">₹12,000</span>
          </div>
        </div>

        {/* Mini chart */}
        <div className="layer glass l-chart" style={{ '--z': '30px', '--d': '-3.2s' }}>
          <div className="mini-title">THIS WEEK</div>
          <div className="mini-bars">
            {BARS.map((h, i) => (
              <span key={i} style={{ height: `${h}%`, animationDelay: `${i * 90}ms` }} />
            ))}
          </div>
        </div>

        {/* Settled badge */}
        <div className="layer glass l-badge3d" style={{ '--z': '170px', '--d': '-2.2s' }}>
          <span className="tick">✓</span> All settled up
        </div>

        {/* Split chip */}
        <div className="layer glass l-split" style={{ '--z': '95px', '--d': '-4s' }}>
          <div className="avatars">
            <span style={{ background: '#6366f1' }}>S</span>
            <span style={{ background: '#ec4899' }}>S</span>
            <span style={{ background: '#10b981' }}>K</span>
            <span style={{ background: '#f59e0b' }}>A</span>
          </div>
          <div className="mini-title" style={{ marginBottom: 2 }}>SPLIT 4 WAYS</div>
          <div className="mini-amt">₹750.00 each</div>
        </div>

        {/* Spinning coins: the outer .layer floats, the inner .coin spins */}
        {['c1', 'c2', 'c3'].map((c) => (
          <div className={`layer ${c}`} key={c} style={{ '--d': '-1s' }}>
            <div className="coin">
              <div className="coin-face">₹</div>
              <div className="coin-face back">₹</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
