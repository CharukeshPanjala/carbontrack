# CarbonTrack

A lightweight CLI tool that measures the carbon footprint of individual Docker microservices in real time.

CarbonTrack reads per-container CPU, memory, and network metrics straight from the Docker Stats API, applies an energy model, and multiplies by grid carbon intensity to give you per-service carbon emissions in grams of CO2. No kernel modules, no privileged access, no Kubernetes required. Works on x86 and ARM (including Apple Silicon via Docker Desktop).

## How It Works

CarbonTrack connects to the Docker Engine via the Unix socket and samples the Stats API at a configurable interval. For each container, it computes:

```
C = (E_cpu + E_ram + E_net) × I_grid
```

Where:
- **E_cpu** = fractional CPU utilization × host TDP × time
- **E_ram** = 0.375 W/GB of allocated memory
- **E_net** = 0.001875 kWh/GB of network I/O (from [Legler et al., 2025](https://arxiv.org/abs/2510.13447))
- **I_grid** = grid carbon intensity in gCO2/kWh for the deployment region

The network term matters. Omitting it underestimates auxiliary-service energy by up to 63%.

## Requirements

- Node.js >= 20
- Docker (running)

## Installation

```bash
git clone https://github.com/CharukeshPanjala/carbontrack.git
cd carbontrack
npm install
```

## Usage

Start your Docker Compose stack, then run CarbonTrack:

```bash
# Basic monitoring (uses 400 gCO2/kWh default)
node bin/carbontrack.js monitor --project myapp

# Full options
node bin/carbontrack.js monitor \
  --project myapp \
  --duration 120 \
  --interval 5 \
  --intensity 400 \
  --tdp 30 \
  --output results.csv
```

### CLI Options

| Flag | Description | Default |
|------|-------------|---------|
| `--project <name>` | Filter containers by Docker Compose project name | — |
| `--duration <seconds>` | Stop after N seconds | — (runs until Ctrl+C) |
| `--interval <seconds>` | Sampling interval | 5 |
| `--intensity <gco2kwh>` | Static grid carbon intensity | — |
| `--region <zone>` | Electricity Maps zone code (e.g. DE, US-CAL-CISO) | — |
| `--emaps-token <token>` | Electricity Maps API token for live grid data | — |
| `--tdp <watts>` | Host CPU TDP in watts | 30 |
| `--output <file>` | Write results to CSV file | — |
| `--exclude <names>` | Comma-separated service names to exclude | — |

## Running the Tests

```bash
npm test
```

## Test Application

The `testapp/` directory contains a five-service Docker Compose application built for running experiments. Each service has a deliberately different resource profile:

| Service | Role | CPU Profile | Network Profile |
|---------|------|-------------|-----------------|
| gateway | Express.js reverse proxy | Low | High |
| auth | bcrypt password hashing | High | Low |
| worker | pbkdf2 iterative compute | High | Low |
| postgres | PostgreSQL 16 database | Moderate | Moderate |
| logger | HTTP log collector | Low | High |

A sixth container (`loadgen`) generates sustained concurrent HTTP traffic against the gateway: 40% authentication, 40% compute, 20% health-check.

### Running the Test App

```bash
cd testapp
docker compose up -d --build
```

### Running Experiments

**RQ1 — Per-service vs aggregate attribution (baseline):**
```bash
node bin/carbontrack.js monitor \
  --project testapp \
  --duration 120 \
  --interval 5 \
  --intensity 400 \
  --tdp 30 \
  --output results/rq1-baseline-400.csv
```

**RQ2 — Grid intensity comparison across regions:**
```bash
# Sweden (clean grid)
node bin/carbontrack.js monitor \
  --project testapp --duration 120 --interval 5 \
  --intensity 8 --tdp 30 --output results/rq2-sweden-8.csv

# India (carbon-heavy grid)
node bin/carbontrack.js monitor \
  --project testapp --duration 120 --interval 5 \
  --intensity 700 --tdp 30 --output results/rq2-india-700.csv
```

**RQ3 — Right-sizing resource limits:**
```bash
# Oversized (2x CPU limits)
cd testapp
docker compose -f docker-compose.yml -f docker-compose.oversized.yml up -d
cd ..
node bin/carbontrack.js monitor \
  --project testapp --duration 120 --interval 5 \
  --intensity 400 --tdp 30 --output results/rq3-oversized-2x.csv

# Right-sized (0.5x CPU limits)
cd testapp
docker compose -f docker-compose.yml -f docker-compose.rightsized.yml up -d
cd ..
node bin/carbontrack.js monitor \
  --project testapp --duration 120 --interval 5 \
  --intensity 400 --tdp 30 --output results/rq3-rightsized-05x.csv
```

### Stopping the Test App

```bash
cd testapp
docker compose down
```

## Key Results

From our experiments on a MacBook M4 (10-core, 16 GB, TDP 30W):

- **RQ1:** Two of five services (auth + worker) produce 90.7% of total carbon. An aggregate tool would show one number and zero indication of which service to fix.
- **RQ2:** The same workload generates 87.6x more carbon in India (700 gCO2/kWh) than Sweden (8 gCO2/kWh). Deployment location matters more than any code optimization.
- **RQ3:** Halving CPU limits reduced total carbon by 45.6% — over-provisioning at 2x added only 0.5%.

## Screenshots

### CarbonTrack Live Monitoring (RQ1 Baseline — 400 gCO2/kWh)

Shows per-service carbon attribution with auth and worker dominating at ~100% CPU each.

![RQ1 Summary](screenshots/01-rq1-summary.png)

### Docker Services Running

All six containers active under sustained load, with `docker stats` showing real-time CPU and memory usage.

![Docker Services](screenshots/03-docker-services.png)

### RQ2 — Sweden (8 gCO2/kWh) Low-Carbon Grid

Same workload on a clean grid produces tiny carbon values.

![RQ2 Sweden](screenshots/02-rq2-sweden.png)

### RQ2 — India (700 gCO2/kWh) High-Carbon Grid

Same workload, 87.6x more carbon on a coal-heavy grid.

![RQ2 India](screenshots/04-rq2-india.png)

### CSV Data Output and Experiment Files

CarbonTrack exports per-interval measurements to CSV for analysis.

![CSV Output](screenshots/05-csv-output.png)

## Limitations

- Software-only estimation — absolute watt values are approximations, not ground truth
- Linear CPU-power model oversimplifies real processor behavior
- RAM estimate (0.375 W/GB) doesn't distinguish DDR4/DDR5 or active/idle states
- On macOS, Docker Desktop VM overhead can't be separated out
- No built-in latency measurement yet

CarbonTrack's value is **relative attribution and change detection** — showing which services to target and whether changes actually reduce emissions.

## Project Structure

```
carbontrack/
├── bin/carbontrack.js          # CLI entry point
├── src/
│   ├── cli.js                  # Commander command definitions
│   ├── collector.js            # Docker Stats API client
│   ├── energy-model.js         # CPU + RAM + network energy model
│   ├── carbon.js               # Carbon calculation orchestrator
│   ├── grid-intensity.js       # Static/live grid intensity lookup
│   ├── config.js               # Default configuration values
│   └── formatters/
│       ├── table.js            # Terminal table output
│       └── csv.js              # CSV file writer
├── test/
│   ├── energy-model.test.js    # Energy model unit tests
│   └── collector.test.js       # Collector unit tests
├── testapp/                    # Five-service Docker Compose test app
│   ├── docker-compose.yml      # Baseline config
│   ├── docker-compose.oversized.yml
│   ├── docker-compose.rightsized.yml
│   ├── gateway/                # Express.js reverse proxy
│   ├── auth/                   # bcrypt hashing service
│   ├── worker/                 # pbkdf2 compute service
│   ├── logger/                 # HTTP log collector
│   ├── postgres/               # PostgreSQL init schema
│   └── loadgen/                # Concurrent HTTP load generator
├── results/                    # Experiment CSV data
└── screenshots/                # Terminal output screenshots
```

## License

MIT
