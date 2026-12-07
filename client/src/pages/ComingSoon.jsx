/**
 * FILE: client/src/pages/ComingSoon.jsx   (RESTYLED)
 *
 * WHAT:  A placeholder page for sections we have not built yet. It shows an icon, the page
 *        title, a short description and a list of what the page WILL do, so the app already
 *        tells its whole story. When a feature is built, its route in App.jsx switches from
 *        <ComingSoon /> to the real page.
 *
 * PROPS: title, text (one-line description), icon, points (array of what it will do).
 */
export default function ComingSoon({ title, text, icon = '✦', points = [] }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="muted">{text}</p>
        </div>
        <span className="chip chip-amber">Coming soon</span>
      </div>
      <section className="card" style={{ display: 'grid', gap: 14, justifyItems: 'start' }}>
        <span className="stat-icon" style={{ width: 52, height: 52, fontSize: 22 }}>{icon}</span>
        <h2 className="section-title" style={{ marginBottom: 0 }}>What this page will do</h2>
        <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8, color: 'var(--muted)' }}>
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
