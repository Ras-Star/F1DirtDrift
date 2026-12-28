import { createContext, useContext, type CSSProperties } from 'react';
import type { PhotoHeadwear } from '../types/game';
import { getLiveryById } from '../data/cars';
import { driverIdentity } from '../data/driverIdentity';

interface Look { slot?: number; headwear?: PhotoHeadwear }
export const DriverLook = createContext<Look>({});
interface PhotoProps extends Look {name: string; grid?: boolean; liveryId?: string; player?: boolean}

export function DriverPhoto({name, grid = false, liveryId, player, slot, headwear}: PhotoProps) {
  const selected = useContext(DriverLook);
  const identity = slot ?? (player ? selected.slot : undefined) ?? driverIdentity(name).portrait;
  const hat = headwear ?? (player ? selected.headwear : undefined) ?? 'bare';
  const frame = grid ? 'grid' : 'face';
  const prefix = import.meta.env.BASE_URL + 'portraits/driver-' + identity;
  const paint = getLiveryById(liveryId ?? 'savanna_gold');
  const hatImage = 'url("' + prefix + '-' + hat + '-' + frame + '.webp")';
  const style = {
    '--suit-mask':'url("' + prefix + '-suit.webp")', '--headwear':hatImage,
    '--fabric':paint.primary, '--piping':paint.accent, '--panel':paint.secondary,
  } as CSSProperties;
  return <span className={'driver-look' + (grid && liveryId ? ' team-suit' : '')} style={style}>
    <img className={'driver-photo driver-photo-' + frame} alt={name} width={grid ? 140 : 32} height={grid ? 160 : 36}
      src={prefix + '-' + frame + '.webp'} />
    {grid && liveryId && <i aria-hidden="true"/>}
    {hat !== 'bare' && <span className="photo-headwear" aria-hidden="true"/>}
  </span>;
}
