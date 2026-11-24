import { useEffect, useState, type ReactNode } from 'react';

const LOGICAL_WIDTH = 1080;
const LOGICAL_HEIGHT = 1920;

export function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(0.4);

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
