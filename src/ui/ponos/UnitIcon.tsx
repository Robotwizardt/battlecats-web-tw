import type { CSSProperties, ReactNode } from 'react';

export interface UnitIconProps {
  src?: string | null;
  alt?: string;
  width?: number | string;
  height?: number | string;
  className?: string;
  style?: CSSProperties;
  fallback?: ReactNode;
  /** Crop the 128x128 uni*.png transparent padding (9,21,110,85) to fill container edge-to-edge. Default true. */
  cropUni?: boolean;
  loading?: 'lazy' | 'eager';
}

/**
 * First-principles PONOS unit icon.
 *
 * Every 128x128 uni*.png is mostly transparent: the actual cat card art is a
 * 110x85 rectangle at x=9..119, y=21..106 (43% of the texture is padding).
 * Instead of letterboxing that texture, the <img> is oversized inside an
 * overflow-hidden 110:85 box so the card art fills the container edge-to-edge.
 */
export function UnitIcon({
  src,
  alt,
  width,
  height,
  className,
  style,
  fallback,
  cropUni = true,
  loading = 'lazy',
}: UnitIconProps) {
  if (!src) {
    return (
      <span
        className={className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: width ?? '100%',
          height,
          aspectRatio: height === undefined ? '110 / 85' : undefined,
          ...style,
        }}
      >
        {fallback ?? null}
      </span>
    );
  }

  const isUni = cropUni && /\/uni\d/.test(src);

  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-block',
        overflow: 'hidden',
        width: width ?? '100%',
        height,
        aspectRatio: height === undefined ? '110 / 85' : undefined,
        flexShrink: 0,
        ...style,
      }}
    >
      <img
        src={src}
        alt={alt ?? ''}
        loading={loading}
        decoding="async"
        draggable={false}
        style={
          isUni
            ? {
                position: 'absolute',
                left: '-8.18%',
                top: '-24.71%',
                width: '116.36%',
                height: '150.59%',
                maxWidth: 'none',
                maxHeight: 'none',
                objectFit: 'fill',
                display: 'block',
                pointerEvents: 'none',
              }
            : {
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
                pointerEvents: 'none',
              }
        }
      />
    </span>
  );
}
