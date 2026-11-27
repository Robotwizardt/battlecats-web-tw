import type { CSSProperties, ReactNode } from 'react';

export interface ItemIconProps {
  src?: string | null;
  alt?: string;
  size?: number;
  zoom?: number;
  className?: string;
  style?: CSSProperties;
  fallback?: ReactNode;
}

/**
 * Measured alpha bounding boxes (x0, y0, x1, y1) of every shipped
 * gatyaitemD_*_f.png texture. All textures are 128x128 but the actual item art
 * is heavily padded (some items only occupy 62px, while others are full-bleed).
 * Measured directly from public/assets/items with Pillow's Image.getbbox().
 */
const ITEM_BBOX: Record<string, readonly [number, number, number, number]> = {
  '00': [29, 29, 99, 99],
  '01': [26, 30, 102, 97],
  '02': [20, 21, 109, 106],
  '03': [28, 27, 99, 100],
  '04': [28, 29, 99, 99],
  '05': [29, 29, 99, 99],
  '105': [15, 20, 114, 102],
  '140': [14, 21, 113, 107],
  '160': [32, 32, 96, 96],
  '161': [9, 1, 127, 115],
  '164': [18, 13, 111, 111],
  '167': [21, 21, 102, 91],
  '168': [21, 21, 102, 91],
  '169': [21, 21, 102, 91],
  '170': [21, 21, 102, 91],
  '171': [21, 21, 102, 91],
  '179': [17, 17, 107, 108],
  '180': [17, 17, 107, 108],
  '181': [17, 17, 107, 108],
  '182': [17, 17, 107, 108],
  '183': [17, 17, 107, 108],
  '184': [21, 21, 102, 91],
  '187': [14, 17, 113, 112],
  '188': [17, 16, 111, 112],
  '189': [15, 16, 112, 111],
  '190': [12, 16, 116, 112],
  '191': [16, 18, 110, 111],
  '192': [11, 11, 117, 117],
  '193': [12, 13, 116, 113],
  '194': [12, 13, 117, 113],
  '30': [33, 33, 95, 95],
  '31': [33, 33, 95, 95],
  '32': [33, 33, 95, 95],
  '33': [33, 33, 95, 95],
  '34': [33, 33, 95, 95],
  '35': [12, 1, 127, 112],
  '36': [12, 1, 127, 112],
  '37': [12, 1, 127, 112],
  '38': [12, 1, 127, 112],
  '39': [12, 1, 127, 112],
  '40': [12, 1, 127, 112],
  '41': [30, 30, 98, 98],
  '42': [9, 0, 128, 114],
  '43': [33, 33, 95, 95],
  '44': [7, 0, 127, 115],
  '50': [23, 23, 105, 105],
  '51': [23, 23, 105, 105],
  '52': [23, 23, 105, 105],
  '53': [23, 23, 105, 105],
  '54': [23, 23, 105, 105],
  '55': [20, 16, 107, 111],
  '56': [20, 16, 107, 111],
  '57': [20, 16, 107, 111],
  '58': [23, 23, 105, 105],
  '80': [19, 39, 109, 89],
  '81': [19, 39, 109, 89],
  '82': [19, 39, 109, 89],
  '83': [19, 39, 109, 89],
  '84': [19, 39, 109, 89],
  '85': [15, 24, 111, 104],
  '86': [19, 19, 112, 111],
  '87': [16, 21, 113, 110],
  '88': [16, 16, 114, 113],
  '89': [18, 19, 112, 111],
  '90': [18, 20, 111, 110],
  '91': [18, 21, 112, 110],
};

function itemIdFromSrc(src: string | null | undefined): string | null {
  if (!src) return null;
  const match = /gatyaitemD_(\d+)_f\.png/.exec(src);
  return match ? match[1].padStart(2, '0') : null;
}

/**
 * Computes the largest zoom that fills the 128x128 square while keeping the
 * measured item art fully inside it. Scaling happens about the texture centre,
 * so the furthest bbox edge from (64,64) - not merely the bbox width - is the
 * real clipping limit. This lets small/medium items grow a lot (up to 1.48x)
 * while full-bleed items stay at 1x instead of losing pixels.
 */
export function itemSafeZoom(src: string | null | undefined): number {
  const id = itemIdFromSrc(src);
  if (!id) return 1;
  const bbox = ITEM_BBOX[id];
  if (!bbox) return 1;

  const [x0, y0, x1, y1] = bbox;
  const content = Math.max(x1 - x0, y1 - y0);
  const reach = Math.max(64 - x0, x1 - 64, 64 - y0, y1 - 64);
  const zoom = Math.min(1.48, 122 / content, 64 / reach);

  // Round down so sub-pixel rounding can never push the art past the edge.
  return Math.max(1, Math.floor(zoom * 1000) / 1000);
}

/**
 * First-principles PONOS item icon. gatyaitemD_*.png textures are 128x128 with
 * a large, per-item transparent margin; this component safely zooms each ID to
 * fill its container without clipping fuller icons.
 */
export function ItemIcon({
  src,
  alt,
  size = 48,
  zoom,
  className,
  style,
  fallback,
}: ItemIconProps) {
  const effectiveZoom = zoom ?? itemSafeZoom(src);

  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        overflow: 'hidden',
        flexShrink: 0,
        ...style,
      }}
    >
      {src ? (
        <img
          src={src}
          alt={alt ?? ''}
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            transform: effectiveZoom !== 1 ? `scale(${effectiveZoom})` : undefined,
            display: 'block',
            pointerEvents: 'none',
          }}
        />
      ) : (
        fallback ?? null
      )}
    </span>
  );
}
