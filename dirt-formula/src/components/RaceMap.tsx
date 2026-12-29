import { useMemo } from 'react';
import type { RaceMapPoint } from '../types/game';
import type { RaceMapCar, RaceMapGuide, RaceMapLayout } from '../types/game';

const NO_CARS: RaceMapCar[] = [];

const SURFACE_COLOR = { asphalt: '#e1ebf3', dirt: '#dba17d', gravel: '#e6c996', mud: '#ad91b4' };

export function RaceMap({ layout, cars = NO_CARS, guide }: { layout: RaceMapLayout; cars?: RaceMapCar[]; guide?: RaceMapGuide }) {
  const map = useMemo(() => {
    // Fixed orthographic camera: elevation, vehicles and pit lane share one world transform.
    const view = (p: RaceMapPoint) => ({
      x: .92*p.x - .39*p.z, y: .55*(.39*p.x + .92*p.z) - .95*(p.y ?? 0),
    });
    const points = [...layout.route,...layout.pit].map(view);
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
    const scale=82/Math.max(right-left,bottom-top,1);
    const project=(p: RaceMapPoint)=>{const v=view(p);return {x:50+(v.x-(left+right)/2)*scale,y:47+(v.y-(top+bottom)/2)*scale};};
    const path = (points: RaceMapLayout['route']) => points.map((point, i) => {
      const { x, y } = project(point);
      return `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');
    return {
      route: path(layout.route) + (layout.closed ? ' Z' : ''),
      pit: path(layout.pit),
      start: project(layout.route[0]),
      finish: layout.closed ? null : project(layout.route[layout.route.length - 1]),
      surfaces: layout.surfaces.map(({ surface, points }) => ({ color: SURFACE_COLOR[surface], d: path(points) })),
      brakes:(layout.braking ?? []).map(path),
      path,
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
    if (car.isPlayer) continue;
    const group = groups.find(other => (x - other.x) ** 2 + (y - other.y) ** 2 < 4.6 ** 2);
    if (group) group.cars.push(car);
    else groups.push({ x, y, cars: [car] });
  }
  const marker = ({ car, x, y }: typeof markers[number]) => {
    const title = `${car.name}${car.isPlayer ? ' (you)' : car.teammate ? ' (teammate)' : ''}${car.retired ? ' · retired' : car.position ? ' · P' + car.position : ''}${car.pit ? ' · pit lane' : ''}`;
    const fill = car.isPlayer ? '#ffd278' : car.retired ? '#8994a4' : car.teammate ? '#65edbd' : '#d3f4ff';
    return (
      <g key={car.id} data-map-car={car.id} data-player={car.isPlayer}>
        <title>{title}</title>
        {car.isPlayer && <><circle cx={x} cy={y} r="6" fill="#162632" stroke="#fff" strokeWidth=".9"/>
          <text x={Math.min(84,Math.max(15,x))} y={y<17?y+13:y-8} fill="#ffe190" paintOrder="stroke" stroke="#101c26" strokeWidth="2.5" fontSize="7" fontWeight="900" textAnchor="middle">YOU P{car.position}</text></>}
        {car.isPlayer ? <path d="M 0 6 L -4.5 -3 L 0 -1.55 L 4.5 -3 Z"
          transform={`translate(${x} ${y}) rotate(${-Math.atan2(.92*Math.sin(car.yaw)-.39*Math.cos(car.yaw), .55*(.39*Math.sin(car.yaw)+.92*Math.cos(car.yaw))) * 180 / Math.PI})`}
          fill={fill} stroke="#0a1019" strokeWidth="1.15" strokeLinejoin="round" />
          : <circle cx={x} cy={y} r="2.25" fill={fill} stroke="#0a1019" strokeWidth=".95" />}
      </g>
    );
  };

  return (
    <svg viewBox="0 0 100 100" role="img"
      aria-label={cars.length ? (layout.closed ? 'Live circuit map' : 'Live rally stage map') + ` · ${cars.length} cars${player?.car.position ? ' · You P' + player.car.position : ''}`
        : layout.closed ? 'Circuit layout' : 'Rally stage layout'}>
      <path d={map.route} transform="translate(0 3)" fill="none" stroke="#254052" strokeWidth="7.8" strokeLinejoin="round" />
      <path d={map.route} fill="none" stroke="#050a13" strokeWidth="7.4" strokeLinejoin="round" strokeLinecap="round" />
      <path data-map-route d={map.route} fill="none" stroke="#7b8e9f" strokeWidth="4.1" strokeLinejoin="round" strokeLinecap="round" />
      {map.surfaces.map((section, index) => <path key={index} d={section.d} fill="none" stroke={section.color}
        strokeWidth="2.55" strokeLinejoin="round" strokeLinecap="round" />)}
      {map.pit && <path d={map.pit} fill="none" stroke="#48c4ed" strokeWidth="1.65" strokeDasharray="2 1.4" />}
      {guide && <path data-map-guide d={map.path(guide.points)} fill="none" stroke={guide.pit ? '#43d9fc' : '#ffc164'}
        strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round" />}
      {map.brakes.map((d,i)=><path data-brake-zone key={i} d={d} fill="none" stroke="#ff604b" strokeWidth="2.6" strokeLinecap="round"/>)}
      <rect x={map.start.x - 2} y={map.start.y - 2} width="4" height="4" rx=".65" fill={map.finish ? '#92d9ad' : '#f0f6ff'} />
      {map.finish && <rect x={map.finish.x - 2} y={map.finish.y - 2} width="4" height="4" rx=".65" fill="#f8f3e9" />}
      {markers.filter(({ car }) => !car.isPlayer).map(marker)}
      {groups.filter(group => group.cars.length > 1).map(({ x, y, cars: nearby }) => {
        const right = x < 78;
        return <g key={nearby[0].id} data-map-pack={nearby.length}>
          <title>{nearby.map(car => 'P' + car.position + ' ' + car.name).join(', ')}</title>
          <text x={x + (right ? 6 : -6)} y={Math.max(10, y - 4)} textAnchor={right ? 'start' : 'end'}
            fontSize="8.5" fontWeight="800" paintOrder="stroke" stroke="#0b1724" strokeWidth="2.6" fill="#e7f5ff">{nearby.length}</text>
        </g>;
      })}
      {player && marker(player)}
    </svg>
  );
}
