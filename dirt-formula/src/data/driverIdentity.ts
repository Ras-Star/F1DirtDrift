/** Stable across grid reshuffles and changes of team. */
export function driverIdentity(name: string) {
  const seed = Array.from(name).reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 17);
  return {
    portrait: seed % 12,
    signature: (seed % 997) / 997,
    helmet: 'hsl(' + (seed % 360) + ',85%,55%)',
    skin: ['#663d30', '#98593d', '#bb7651', '#e2a875', '#f3c49f'][(seed >>> 4) % 5],
    hair: ['#17151a', '#422619', '#875336', '#271c18'][(seed >>> 9) % 4],
    width: 15 + (seed >>> 15) % 4,
    eyes: 6 + (seed >>> 18) % 3,
    fringe: (seed >>> 21) % 8,
    smile: 46 + (seed >>> 25) % 5,
  };
}
