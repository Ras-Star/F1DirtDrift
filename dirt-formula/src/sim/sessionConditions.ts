import type { ResolvedWeather, SessionLight, TrackSpec, WeatherMode } from '../types/game';

export interface SessionConditions {
  weather: ResolvedWeather;
  wetness: number;
  snowCoverage: number;
  dustDensity: number;
  sunset: number;
  darkness: number;
  lightLabel: string;
  forecast: { weather: ResolvedWeather; seconds: number } | null;
}

function smooth(start: number, end: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function sampleSessionConditions(
  track: TrackSpec,
  weatherMode: WeatherMode,
  light: SessionLight,
  elapsedSeconds: number,
  allowWeatherChanges = true
): SessionConditions {
  const seconds = Math.max(0, elapsedSeconds);
  const rainStart = 28 + (track.unlockOrder % 4) * 6;
  const rainEnd = rainStart + 54;
  const changing = weatherMode === 'auto' && allowWeatherChanges;
  const snow = weatherMode === 'snow' || (changing && track.weatherCharacter === 'snow');
  const dust = weatherMode === 'dust' || (changing && track.weatherCharacter === 'dust');
  const autoRain = changing && !snow && !dust && track.weatherCharacter !== 'temperate' &&
    seconds >= rainStart && seconds < rainEnd;
  const rain = weatherMode === 'rain' || autoRain;
  const wetness = weatherMode === 'rain' ? 1 : snow ? .34
    : changing
    ? smooth(rainStart, rainStart + 22, seconds) * (1 - smooth(rainEnd, rainEnd + 70, seconds))
    : 0;
  const forecast = changing && !snow && !dust && seconds < rainEnd
    ? { weather: seconds < rainStart ? 'rain' as const : 'clear' as const,
        seconds: Math.ceil((seconds < rainStart ? rainStart : rainEnd) - seconds) }
    : null;

  const sunset = light === 'cycle' ? smooth(12, 74, seconds) * (1 - smooth(96, 160, seconds))
    : light === 'dusk' ? 1 : 0;
  const darkness = light === 'cycle' ? smooth(66, 168, seconds) : light === 'night' ? 1 : 0;
  const lightLabel = light === 'venue'
    ? track.lighting === 'floodlit_night' ? 'Night' : track.lighting === 'desert_dusk' ? 'Dusk' : 'Day'
    : darkness > 0.8 ? 'Night' : sunset > 0.3 || darkness > 0.04 ? 'Dusk' : 'Day';

  const snowCoverage = snow ? Math.min(.72, .48 + Math.sin(seconds * .025 + track.unlockOrder) * .12) : 0;
  const dustDensity = dust ? .42 + Math.sin(seconds * .09 + track.unlockOrder) * .18 : 0;
  const resolvedWeather = rain ? 'rain' : snow ? 'snow' : dust ? 'dust' : 'clear';
  return { weather: resolvedWeather, wetness, snowCoverage, dustDensity, sunset, darkness, lightLabel, forecast };
}
