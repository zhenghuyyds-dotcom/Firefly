import { useEffect, useState } from 'react';

import PixelTrail from './PixelTrail';

const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const COARSE_POINTER_QUERY = '(pointer: coarse)';

/**
 * Site-wide decorative pixel trail. Kept off touch-first devices and for
 * visitors who ask for reduced motion; the page itself never depends on it.
 */
export default function PixelTrailLayer() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia?.(REDUCE_MOTION_QUERY);
    const coarse = window.matchMedia?.(COARSE_POINTER_QUERY);
    if (!reduced || !coarse) {
      setEnabled(true);
      return undefined;
    }

    const sync = () => setEnabled(!reduced.matches && !coarse.matches);
    sync();
    reduced.addEventListener?.('change', sync);
    coarse.addEventListener?.('change', sync);
    return () => {
      reduced.removeEventListener?.('change', sync);
      coarse.removeEventListener?.('change', sync);
    };
  }, []);

  return (
    <div
      className="pixel-trail-layer"
      data-pixel-trail-layer
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      {enabled && (
        <PixelTrail
          gridSize={120}
          trailSize={0.05}
          maxAge={450}
          interpolate={4}
          color="#ec4899"
          gap={0.6}
          gravity={0.1}
          shine={0}
          glow={1}
          clickBurst
          trailColor="#f43f5e"
          gooeyFilter={false}
        />
      )}
    </div>
  );
}
