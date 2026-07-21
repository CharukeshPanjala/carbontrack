'use strict';

const https = require('https');

let cachedIntensity = null;
let cacheTime = 0;
const CACHE_TTL_MS = 15 * 60 * 1000;

function fetchElectricityMaps(zone, token) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.electricitymap.org',
        path: `/v3/carbon-intensity/latest?zone=${encodeURIComponent(zone)}`,
        method: 'GET',
        headers: { 'auth-token': token },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          if (res.statusCode >= 400) {
            reject(new Error(`Electricity Maps API: ${res.statusCode} ${data.slice(0, 200)}`));
            return;
          }
          try {
            const parsed = JSON.parse(data);
            resolve(parsed.carbonIntensity);
          } catch (e) {
            reject(new Error('Electricity Maps API: invalid JSON response'));
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function getGridIntensity(options = {}) {
  if (options.staticIntensity != null) {
    return options.staticIntensity;
  }

  if (!options.emapsToken || !options.region) {
    return options.fallback || 400;
  }

  const now = Date.now();
  if (cachedIntensity !== null && now - cacheTime < CACHE_TTL_MS) {
    return cachedIntensity;
  }

  try {
    cachedIntensity = await fetchElectricityMaps(options.region, options.emapsToken);
    cacheTime = now;
    return cachedIntensity;
  } catch (err) {
    if (cachedIntensity !== null) return cachedIntensity;
    console.error(`Grid intensity fetch failed: ${err.message}. Using fallback ${options.fallback || 400} gCO2/kWh`);
    return options.fallback || 400;
  }
}

function resetCache() {
  cachedIntensity = null;
  cacheTime = 0;
}

module.exports = { getGridIntensity, resetCache };
