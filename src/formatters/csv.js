'use strict';

const fs = require('fs');

const COLUMNS = [
  'timestamp', 'container', 'service', 'cpu_pct', 'mem_bytes', 'mem_gb',
  'net_rx_bytes', 'net_tx_bytes', 'net_bytes_delta',
  'watts_cpu', 'watts_ram', 'watts_net_equiv', 'watts_total',
  'energy_cpu_kwh', 'energy_ram_kwh', 'energy_net_kwh', 'energy_total_kwh',
  'grid_intensity_gco2kwh', 'gco2',
];

class CsvWriter {
  constructor(filePath) {
    this.filePath = filePath;
    this.stream = fs.createWriteStream(filePath, { flags: 'w' });
    this.stream.write(COLUMNS.join(',') + '\n');
  }

  writeRow(row) {
    const values = COLUMNS.map((col) => {
      const v = row[col];
      if (v == null) return '';
      if (typeof v === 'string' && v.includes(',')) return `"${v}"`;
      return String(v);
    });
    this.stream.write(values.join(',') + '\n');
  }

  close() {
    return new Promise((resolve) => {
      this.stream.end(resolve);
    });
  }
}

module.exports = { CsvWriter, COLUMNS };
