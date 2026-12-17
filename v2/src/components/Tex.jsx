import React, { useEffect, useRef, useState } from 'react';

/**
 * Renders LaTeX with KaTeX (CDN, window.katex) when available.
 * Falls back to the plain-text form — never crashes, never blocks.
 */
export default function Tex({ latex, plain, display = true, className = '' }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(() => typeof window !== 'undefined' && !!window.katex);

  // KaTeX script is deferred; poll briefly until it lands.
  useEffect(() => {
    if (ready) return undefined;
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (window.katex) { setReady(true); clearInterval(t); }
      else if (tries > 40) clearInterval(t);
    }, 150);
    return () => clearInterval(t);
  }, [ready]);

  useEffect(() => {
    if (!ready || !ref.current || !latex) return;
    try {
      window.katex.render(String(latex), ref.current, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      ref.current.textContent = plain || latex;
    }
  }, [ready, latex, plain, display]);

  if (!latex) return <span className={`tex-plain ${className}`}>{plain || ''}</span>;
  if (!ready) return <span className={`tex-plain ${className}`}>{plain || latex}</span>;
  return <span ref={ref} className={`tex ${className}`} aria-label={plain || latex} />;
}
