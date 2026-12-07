/**
 * FILE: client/src/hooks/useReveal.js
 *
 * WHAT:  Scroll animations. Call useReveal() once in a page; every element with the
 *        class "reveal" fades and slides up the first time it scrolls into view.
 *
 * HOW:   IntersectionObserver is a browser feature that tells us when an element becomes
 *        visible. When it does, we add the class "in" (landing.css animates "reveal" ->
 *        "reveal in"). If the browser has no IntersectionObserver, we show everything
 *        straight away so nothing stays hidden.
 */
import { useEffect } from 'react';

export function useReveal() {
  useEffect(() => {
    const nodes = [...document.querySelectorAll('.reveal')];
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((n) => n.classList.add('in'));
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target); // animate only once
          }
        });
      },
      { threshold: 0.12 },
    );
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);
}
