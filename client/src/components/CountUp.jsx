/**
 * FILE: client/src/components/CountUp.jsx
 *
 * WHAT:  <CountUp to={1050000} format={formatINR} /> shows a number that counts up from 0.
 *        `format` turns the raw number into text (rupees, a plain number, a percent...).
 * CONNECTS TO: hooks/useCountUp.js. Used by the dashboard and the landing page.
 */
import { useCountUp } from '../hooks/useCountUp.js';

export default function CountUp({ to, format = String, duration }) {
  const value = useCountUp(to, duration);
  return <>{format(value)}</>;
}
