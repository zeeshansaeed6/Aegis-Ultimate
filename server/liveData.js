/**
 * Live weather and exchange rates for instant answers.
 * Only a city name goes to Open-Meteo, and nothing about the search goes to Coinbase.
 * When a service does not answer, the stored figures are returned and marked as not live.
 */
const TIMEOUT_MS = 4000;
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

async function getJson(url, fetcher) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  const data = await res.json();
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(url, { at: Date.now(), data });
  return data;
}

// WMO weather codes, as Open-Meteo reports them
function describeWeather(code) {
  if (code === 0) return { condition: 'Clear', icon: '☀️' };
  if (code <= 2) return { condition: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { condition: 'Overcast', icon: '☁️' };
  if (code <= 48) return { condition: 'Fog', icon: '🌫️' };
  if (code <= 57) return { condition: 'Drizzle', icon: '🌦️' };
  if (code <= 67) return { condition: 'Rain', icon: '🌧️' };
  if (code <= 77) return { condition: 'Snow', icon: '🌨️' };
  if (code <= 82) return { condition: 'Rain showers', icon: '🌦️' };
  if (code <= 86) return { condition: 'Snow showers', icon: '🌨️' };
  return { condition: 'Thunderstorm', icon: '⛈️' };
}

async function liveWeather(answer, fetcher) {
  const name = answer.city.split(',')[0];
  const found = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=en`, fetcher);
  const place = found.results && found.results[0];
  if (!place) throw new Error('Unknown place');
  const data = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}`
    + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=5&timezone=auto', fetcher);
  const { current, daily } = data;
  const tempC = Math.round(current.temperature_2m);
  return {
    ...answer,
    live: true,
    source: 'Open-Meteo',
    city: [place.name, place.country].filter((part, i, all) => part && all.indexOf(part) === i).join(', '),
    tempC,
    tempF: Math.round((current.temperature_2m * 9) / 5 + 32),
    ...describeWeather(current.weather_code),
    humidity: `${Math.round(current.relative_humidity_2m)}%`,
    wind: `${Math.round(current.wind_speed_10m)} km/h`,
    precipitation: `${daily.precipitation_probability_max[0] ?? 0}%`,
    forecast: daily.time.map((date, i) => ({
      day: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      icon: describeWeather(daily.weather_code[i]).icon,
      condition: describeWeather(daily.weather_code[i]).condition,
      highC: Math.round(daily.temperature_2m_max[i]),
      lowC: Math.round(daily.temperature_2m_min[i])
    }))
  };
}

// Two decimals for ordinary amounts, more for small ones such as a price in bitcoin.
const formatAmount = (n) => n.toLocaleString('en-US', n >= 1 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 });

async function liveCurrency(answer, fetcher) {
  const { data } = await getJson('https://api.coinbase.com/v2/exchange-rates?currency=USD', fetcher);
  const rate = Number(data.rates[answer.toCurrency]) / Number(data.rates[answer.fromCurrency]);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('No rate for this pair');
  const amount = formatAmount(answer.fromAmount * rate);
  const rateText = `1 ${answer.fromCurrency} = ${formatAmount(rate)} ${answer.toCurrency}`;
  return { ...answer, live: true, source: 'Coinbase', toAmount: amount, result: `${amount} ${answer.toCurrency}`, rate: rateText, rateInfo: rateText };
}

async function withLiveFigures(answer, fetcher = fetch) {
  const load = answer && { weather: liveWeather, currency: liveCurrency }[answer.type];
  if (!load) return answer;
  try {
    return await load(answer, fetcher);
  } catch (err) {
    // For a city with no stored figures there is nothing truthful to show.
    if (answer.type === 'weather' && !answer.stored) return null;
    return { ...answer, live: false };
  }
}

module.exports = { withLiveFigures, clearLiveCache: () => cache.clear() };
