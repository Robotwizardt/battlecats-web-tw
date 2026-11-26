import { useEffect, useState, type ReactNode } from 'react';

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 720;

function isPortraitPhoneViewport(): boolean {
  return window.innerHeight > window.innerWidth && window.innerWidth < 760;
}

export function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(1);
  const [portraitPhone, setPortraitPhone] = useState(isPortraitPhoneViewport);
  const [rotateHintDismissed, setRotateHintDismissed] = useState(false);

  useEffect(() => {
    const update = () => {
      const sx = window.innerWidth / LOGICAL_WIDTH;
      const sy = window.innerHeight / LOGICAL_HEIGHT;
      setScale(Math.min(sx, sy));
      setPortraitPhone(isPortraitPhoneViewport());
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return (
    <div className="stage-viewport" style={{ touchAction: 'manipulation' }}>
      {portraitPhone && !rotateHintDismissed ? (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 'max(10px, env(safe-area-inset-top))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            maxWidth: 'calc(100vw - 24px)',
            padding: '7px 8px 7px 14px',
            borderRadius: 999,
            border: '1px solid rgba(255, 226, 170, 0.5)',
            background: 'rgba(43, 33, 24, 0.9)',
            color: '#fff6df',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: 0.3,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          <span>橫向旋轉手機可獲得更大畫面</span>
          <button
            type="button"
            aria-label="關閉提示"
            onClick={() => setRotateHintDismissed(true)}
            style={{
              display: 'flex',
              flex: '0 0 auto',
              alignItems: 'center',
              justifyContent: 'center',
              width: 22,
              height: 22,
              padding: 0,
              borderRadius: '50%',
              border: '1px solid rgba(255, 240, 210, 0.55)',
              background: 'rgba(255, 246, 223, 0.12)',
              color: '#fff6df',
              fontSize: 16,
              fontWeight: 900,
              lineHeight: '18px',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
          >
            ×
          </button>
        </div>
      ) : null}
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
