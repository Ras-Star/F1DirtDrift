import { useMemo } from 'react';
import { raceMapCoordinates } from '../sim/raceMap';
import type { RaceMapCar, RaceMapLayout } from '../types/game';

const NO_CARS: RaceMapCar[] = [];

export function RaceMap({ layout, cars = NO_CARS }: { layout: RaceMapLayout; cars?: RaceMapCar[] }) {
  const map = useMemo(() => {
    const project = raceMapCoordinates(layout.bounds);
    const path = (points: RaceMapLayout['route']) => points.map((point, i) => {
      const { x, y } = project(point);
      return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');
    return {
      route: path(layout.route) + (layout.closed ? ' Z' : ''),
      pit: path(layout.pit),
      start: project(layout.route[0]),
      finish: layout.closed ? null : project(layout.route[layout.route.length - 1]),
      project,
    };
  }, [layout]);
  const markers = cars.map(car => {
    const point = map.project(car);
    // Keep a car in the runoff visible without changing the course framing.
    return { car, x: Math.min(95, Math.max(5, point.x)), y: Math.min(95, Math.max(5, point.y)) };
  });
  const player = markers.find(marker => marker.car.isPlayer);
  const groups: Array<{ x: number; y: number; cars: RaceMapCar[] }> = [];
  for (const { car, x, y } of markers) {
    const group = groups.find(other => (x - other.x) ** 2 + (y - other.y) ** 2 < 5.5 ** 2);
    if (group) group.cars.push(car);
    else groups.push({ x, y, cars: [car] });
  }
  const marker = ({ car, x, y }: typeof markers[number]) => {
    const title = `${car.name}${car.isPlayer ? ' (you)' : car.teammate ? ' (teammate)' : ''}${car.retired ? ' · retired' : car.position ? ' · P' + car.position : ''}${car.pit ? ' · pit lane' : ''}`;
    const fill = car.isPlayer ? '#ffd278' : car.retired ? '#8994a4' : car.teammate ? '#65edbd' : '#d3f4ff';
    return (
      <g key={car.id} data-map-car={car.id} data-player={car.isPlayer}>
        <title>{title}</title>
        {car.isPlayer && <circle cx={x} cy={y} r="6.3" fill="none" stroke="#ffd278" strokeWidth="1.2" />}
        <circle cx={x} cy={y} r={car.isPlayer ? 4 : 2.65} fill={fill} stroke="#0a1019" strokeWidth="1.15" />
      </g>
    );
  };

  return (
    <svg viewBox="0 0 100 100" role="img"
      aria-label={cars.length ? (layout.closed ? 'Live circuit map' : 'Live rally stage map') + ` · ${cars.length} cars${player?.car.position ? ' · You P' + player.car.position : ''}`
        : layout.closed ? 'Circuit layout' : 'Rally stage layout'}>
      {map.pit && <path d={map.pit} fill="none" stroke="#718ba4" strokeWidth="1.55" strokeDasharray="2 1.7" />}
      <path d={map.route} fill="none" stroke="#162433" strokeWidth="6.1" strokeLinejoin="round" />
      <path data-map-route d={map.route} fill="none" stroke="#70879b" strokeWidth="2.9" strokeLinejoin="round" strokeLinecap="round" />
      <rect x={map.start.x - 2} y={map.start.y - 2} width="4" height="4" rx=".65" fill={map.finish ? '#92d9ad' : '#f0f6ff'} />
      {map.finish && <rect x={map.finish.x - 2} y={map.finish.y - 2} width="4" height="4" rx=".65" fill="#f8f3e9" />}
      {markers.filter(({ car }) => !car.isPlayer).map(marker)}
      {player && marker(player)}
      {groups.filter(group => group.cars.length > 1).map(({ x, y, cars: nearby }) => {
        const right = x < 78;
        return <g key={nearby[0].id} data-map-pack={nearby.length}>
          <title>{nearby.map(car => 'P' + car.position + ' ' + car.name).join(', ')}</title>
          <text x={x + (right ? 6 : -6)} y={Math.max(10, y - 4)} textAnchor={right ? 'start' : 'end'}
            fontSize="10" fontWeight="800" paintOrder="stroke" stroke="#0b1724" strokeWidth="3" fill="#e7f5ff">{nearby.length}</text>
        </g>;
      })}
    </svg>
  );
}
