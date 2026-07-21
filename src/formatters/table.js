'use strict';

function padRight(str, len) {
  return String(str).padEnd(len);
}

function padLeft(str, len) {
  return String(str).padStart(len);
}

function formatWatts(w) {
  return w < 0.01 ? w.toExponential(2) : w.toFixed(3);
}

function renderTable(rows, gridIntensity, elapsed) {
  const header =
    `${padRight('Service', 20)} ${padLeft('CPU%', 8)} ${padLeft('Mem(MB)', 9)} ` +
    `${padLeft('Net(KB/s)', 11)} ${padLeft('Watts', 9)} ${padLeft('gCO2', 10)}`;

  const sep = '-'.repeat(header.length);
  const lines = [sep, header, sep];

  for (const r of rows) {
    const line =
      `${padRight(r.service, 20)} ${padLeft(r.cpuPercent.toFixed(1), 8)} ` +
      `${padLeft((r.memBytes / 1e6).toFixed(1), 9)} ` +
      `${padLeft((r.netKBps || 0).toFixed(1), 11)} ` +
      `${padLeft(formatWatts(r.watts), 9)} ${padLeft(r.gco2.toFixed(6), 10)}`;
    lines.push(line);
  }

  lines.push(sep);
  lines.push(`Grid: ${gridIntensity} gCO2/kWh | Elapsed: ${elapsed}s`);
  return lines.join('\n');
}

function printTable(rows, gridIntensity, elapsed) {
  if (process.stdout.isTTY) {
    process.stdout.write('\x1B[2J\x1B[H');
  }
  console.log(renderTable(rows, gridIntensity, elapsed));
}

module.exports = { renderTable, printTable };
