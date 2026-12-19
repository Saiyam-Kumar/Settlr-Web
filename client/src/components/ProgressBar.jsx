/**
 * FILE: client/src/components/ProgressBar.jsx
 *
 * WHAT:  A horizontal bar showing how much of a budget is used.
 *        green = fine, amber = 80% or more, red = over the limit.
 *        A faint tick at 80% shows where the amber warning starts.
 *
 * PROPS: percent  whole number; the bar stops at 100% even if you spent more
 *        status   'ok' | 'warn' | 'over' (decides the colour; comes from the server)
 *        label    what a screen reader should say
 */
export default function ProgressBar({ percent, status, label }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width}>
      <i className={`progress-fill ${status}`} style={{ width: `${width}%` }} />
      <span className="progress-tick" aria-hidden="true" />
    </div>
  );
}
