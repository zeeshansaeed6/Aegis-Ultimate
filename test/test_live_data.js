const assert = require('assert');
const { withLiveFigures, clearLiveCache } = require('../server/liveData');
const { resolveInstantAnswer } = require('../server/instantAnswers');

const reply = (body) => async () => ({ ok: true, json: async () => body });
const offline = async () => { throw new Error('offline'); };
const weatherService = async (url) => reply(url.includes('geocoding')
  ? { results: [{ name: 'Lahore', country: 'Pakistan', latitude: 31.5, longitude: 74.3 }] }
  : {
    current: { temperature_2m: 27.4, relative_humidity_2m: 61, wind_speed_10m: 9.6, weather_code: 63 },
    daily: { time: ['2027-01-02', '2027-01-03'], weather_code: [63, 0], temperature_2m_max: [29, 30], temperature_2m_min: [18, 17], precipitation_probability_max: [80, 5] }
  })();

(async () => {
  console.log('Live figures tests\n');

  const live = await withLiveFigures(resolveInstantAnswer('weather lahore'), weatherService);
  assert.deepStrictEqual([live.live, live.city, live.tempC, live.tempF, live.condition, live.humidity, live.wind, live.precipitation],
    [true, 'Lahore, Pakistan', 27, 81, 'Rain', '61%', '10 km/h', '80%']);
  assert.deepStrictEqual(live.forecast.map((d) => d.day), ['Sat', 'Sun']);
  console.log('  ✓ Weather comes from the service');

  clearLiveCache();
  const stored = await withLiveFigures(resolveInstantAnswer('weather tokyo'), offline);
  assert.strictEqual(stored.live, false);
  assert.strictEqual(stored.tempC, 21);
  assert.strictEqual(await withLiveFigures(resolveInstantAnswer('weather lahore'), offline), null);
  console.log('  ✓ Offline: stored figures are marked, and no figures are invented for other cities');

  const rates = reply({ data: { rates: { USD: '1', EUR: '0.5', BTC: '0.00001' } } });
  const eur = await withLiveFigures(resolveInstantAnswer('100 usd to eur'), rates);
  assert.deepStrictEqual([eur.live, eur.result, eur.rateInfo], [true, '50 EUR', '1 USD = 0.5 EUR']);
  assert.strictEqual((await withLiveFigures(resolveInstantAnswer('5 usd to btc'), rates)).result, '0.00005 BTC');
  console.log('  ✓ Exchange rates come from the service, and small amounts do not round to zero');

  clearLiveCache();
  const fallback = await withLiveFigures(resolveInstantAnswer('100 usd to eur'), offline);
  assert.deepStrictEqual([fallback.live, fallback.result], [false, '92 EUR']);
  console.log('  ✓ Offline: the stored rate is marked');

  assert.strictEqual(resolveInstantAnswer('map of tokyo').coordinates, '35.6762° N, 139.6503° E');
  assert.strictEqual(resolveInstantAnswer('map of paris').coordinates, '48.8566° N, 2.3522° E');
  assert.strictEqual(resolveInstantAnswer('map of nowhere').coordinates, null);
  console.log('  ✓ Map coordinates belong to the place, or are left out');
})().catch((err) => { console.error(err); process.exit(1); });
