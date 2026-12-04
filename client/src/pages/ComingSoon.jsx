/**
 * FILE: client/src/pages/ComingSoon.jsx
 *
 * WHAT:  A placeholder page used for sections we have not built yet (Personal Expenses,
 *        Trips, ...). It receives the page title and a short description as props.
 *
 * WHY:   The sidebar already has all seven links, so the app feels complete and
 *        navigation can be tested now. As each stage finishes, its route in App.jsx
 *        switches from <ComingSoon /> to the real page.
 *
 * CONNECTS TO: App.jsx.
 */
export default function ComingSoon({ title, text }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="muted">{text}</p>
        </div>
      </div>
      <div className="empty-state">This page is being built in an upcoming stage.</div>
    </>
  );
}