# Architecture

The packaged Windows app consists of three parts.

- desktop/main.js launches a single backend, restricts navigation, and adds a per-launch credential only to the local service. The sandboxed renderer uses desktop/preload.js for window and zoom controls. The main process owns the backend lifetime.
- backend/main.ts serves the embedded UI and local APIs on 127.0.0.1. The desktop default is port 47778. The SQLite schema is created from extra/schema.sql. Each score has separate metadata. Treat the entire data directory as private.
- frontend/src is the Vue UI. frontend/build.mjs applies the alphaTab 1.8.4 synthesis transform in the main, worker and worklet bundles. Use this config for all production builds. The unmodified upstream source is in backend/alphaTab.core.mjs. A change to alphaTab requires checking all transform anchors and testing rendered audio.

## Playback invariants

In natural mode only, connect contiguous same-string articulations where the current voice can safely reach the target. Keep a separate onset for conflicts and out-of-range transitions. Apply gain to the active voice, reset it when reusing the voice, and leave backing channels unaffected. Every sounding onset needs a matching release. Regression checks should include repeated sections, ties, slides into bends, simultaneous notes, seeking, track changes and playback at reduced speed.

## Analysis

The score analyzer uses schema 6. Bump both the backend and frontend cache version when the statistical definitions change. Count written measures once. Single notes, chords, bends and rests partition the counted beats. Palm muting may overlap other categories.

Benchmark 2026-12-29b contains 367 references in 32 bands from 1.00 to 8.75 stars. Internal difficulty equals stars multiplied by 16/9. The guitar estimator uses a 22-feature projection, pooled monotonic tier medians and interpolation. The original evaluation used 227 matched songs, with mean absolute error 0.94 stars on fitted data and 1.05 when holding out artists. These are historical results, not independent guarantees. No fitted examples were available at 8.25 and 8.75 stars. Individual library matches and training configs are intentionally excluded.
