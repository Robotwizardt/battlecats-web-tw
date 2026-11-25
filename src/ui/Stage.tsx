import { useEffect, useState, type ReactNode } from 'react';

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 720;

export function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const update = () => {
      const sx = window.innerWidth / LOGICAL_WIDTH;
      const sy = window.innerHeight / LOGICAL_HEIGHT;
      setScale(Math.min(sx, sy));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return (
    <div className="stage-viewport">
      <div
        className="stage"
        data-stage-scale={scale}
        style={{
          width: LOGICAL_WIDTH,
          height: LOGICAL_HEIGHT,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
