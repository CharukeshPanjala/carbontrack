// Legler et al. 2025, ICSOC (legler2025servicelevel), Sec. 6.2:
// I_network = 0.001875 kWh/GB, extrapolated from 2015-2020 trend.
// Omitting the network term underestimates auxiliary-service energy by up to 63%.
const NETWORK_KWH_PER_GB = 0.001875;

// 0.001875 kWh/GB converted to kWh/byte: 0.001875 / (1024^3)
const NETWORK_KWH_PER_BYTE = NETWORK_KWH_PER_GB / (1024 ** 3);

module.exports = {
  tdpWatts: 30,                       // Apple M4 base ~30W (override with --tdp)
  ramWattsPerGB: 0.375,               // DDR industry approximation (CodeCarbon-class)
  networkKwhPerGB: NETWORK_KWH_PER_GB,
  networkKwhPerByte: NETWORK_KWH_PER_BYTE,
  defaultIntervalSeconds: 5,
  defaultGridIntensity: 400,          // gCO2/kWh, roughly global average
};
