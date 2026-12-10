# BeeYield

Precision apiculture, colony health diagnostics, pollination management, and QR honey traceability.

**Live:** [www.beeyield.com](https://www.beeyield.com) · **Email:** [info@beeyield.com](mailto:info@beeyield.com)

## Core Features

- **BeeSound**: On-device beehive bioacoustics and colony state monitoring.
- **BeeVision**: Comb and entrance computer vision for pests, brood health, and honey readiness.
- **Ceba AI**: Apiculture co-pilot for field inspections and alert workflows.
- **Pollination & Traceability**: Frames-per-acre crop stocking and hive-to-jar QR verification.

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS
- **API & ML**: Python FastAPI (`api/`, `backend/`, `ml/`)
- **Database & Auth**: Supabase (PostgreSQL, Auth, Storage)

## Local Development

```powershell
pnpm install
Copy-Item .env.example .env
pnpm run dev:frontend
```

```powershell
# Type-check, lint & build
pnpm run type-check
pnpm run lint
pnpm run build
```

## Contact

BeeYield Farm, Kibwezi, Makueni County, Kenya · [www.beeyield.com](https://www.beeyield.com) · `+254 742 004 187`
