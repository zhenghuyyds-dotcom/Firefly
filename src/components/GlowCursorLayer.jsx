import { useEffect, useState } from 'react';

import GlowCursor from './GlowCursor';

const readTheme = () =>
  typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
    ? 'light'
    : 'dark';

export default function GlowCursorLayer() {
  const [theme, setTheme] = useState('dark');
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setTheme(readTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    const pointerQuery = window.matchMedia('(pointer: coarse)');
    const syncPointer = () => setCoarse(pointerQuery.matches);
    syncPointer();
    pointerQuery.addEventListener?.('change', syncPointer);

    return () => {
      observer.disconnect();
      pointerQuery.removeEventListener?.('change', syncPointer);
    };
  }, []);

  if (coarse) return null;

  return (
    <GlowCursor
      className="glow-cursor--site"
      color="#F5D0E6"
      intensity={1.3}
      trailWidth={3}
      linger={2.4}
      glow={1.5}
      clickBurst
      theme={theme}
      quality={coarse ? 'medium' : 'high'}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 60,
        pointerEvents: 'none',
      }}
    />
  );
}
