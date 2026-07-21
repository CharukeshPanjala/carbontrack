CREATE TABLE IF NOT EXISTS auth_events (
    id SERIAL PRIMARY KEY,
    operation VARCHAR(32) NOT NULL,
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS compute_results (
    id SERIAL PRIMARY KEY,
    duration_requested REAL NOT NULL,
    actual_ms INTEGER NOT NULL,
    iterations INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);
