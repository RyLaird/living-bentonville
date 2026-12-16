import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { CENTER } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * The next seven days at the city's centre, from Open-Meteo's model, for the riding weather outlook: per day the
 * condition, high and low, rain amount and chance, wind and gusts, sunrise and sunset. A model, so marked estimated.
 * Hourly is plenty: forecasts move slowly.
 */
const URL = `https://api.open-meteo.com/v1/forecast?latitude=${CENTER.lat}&longitude=${CENTER.lon}&timezone=${encodeURIComponent(CITY.tz)}&timeformat=unixtime&wind_speed_unit=ms&forecast_days=7`
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset';
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);

export default defineAdapter({
  id: 'forecast-bentonville',
  intervalMs: 60 * 60e3,
  staleAfterMs: 6 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json<any>(URL), y = d?.daily; if (!Array.isArray(y?.time) || !y.time.length) throw new Error('no daily forecast');
    const days = y.time.map((t: number, i: number) => ({
      t: t * 1000, code: n(y.weather_code?.[i]), hiC: n(y.temperature_2m_max?.[i]), loC: n(y.temperature_2m_min?.[i]), rainMm: n(y.precipitation_sum?.[i]),
      rainPct: n(y.precipitation_probability_max?.[i]), windMps: n(y.wind_speed_10m_max?.[i]), gustMps: n(y.wind_gusts_10m_max?.[i]),
      sunrise: typeof y.sunrise?.[i] === 'number' ? y.sunrise[i] * 1000 : null, sunset: typeof y.sunset?.[i] === 'number' ? y.sunset[i] * 1000 : null,
    }));
    ctx.env('forecast', { days, source: 'Open-Meteo forecast (model)' }, Date.now(), 'estimated');
  },
});
