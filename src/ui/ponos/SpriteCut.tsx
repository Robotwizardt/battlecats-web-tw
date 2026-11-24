import type { CSSProperties } from 'react';
import type { CutRect } from './cuts';

interface SpriteCutProps {
  cut: CutRect;
  scale?: number;
  className?: string;
  style?: CSSProperties;
}

/** Renders an exact pixel slice from a PONOS UI sprite atlas. */
export function SpriteCut({ cut, scale = 1, className, style }: SpriteCutProps) {
  return (
    <span
      className={className}
      style={{
        display: 'inline-block',
        width: cut.w * scale,
        height: cut.h * scale,
        backgroundImage: `url(${cut.atlas})`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${cut.atlasW * scale}px ${cut.atlasH * scale}px`,
        backgroundPosition: `-${cut.x * scale}px -${cut.y * scale}px`,
        imageRendering: 'auto',
        ...style,
      }}
    />
  );
}
