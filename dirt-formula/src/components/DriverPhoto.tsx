import { driverIdentity } from '../data/driverIdentity';

export function DriverPhoto({name, grid = false}: {name: string; grid?: boolean}) {
  const slot = driverIdentity(name).portrait;
  const frame = grid ? 'grid' : 'face';
  return <img className={'driver-photo driver-photo-' + frame} alt={name}
    width={grid ? 140 : 32} height={grid ? 160 : 36}
    src={import.meta.env.BASE_URL + 'portraits/driver-' + slot + '-' + frame + '.webp'} />;
}
