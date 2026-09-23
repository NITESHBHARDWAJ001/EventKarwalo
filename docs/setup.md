# Setup

Requirements: Node 20+, PostgreSQL.

## Backend

```bash
cd backend
npm install
cp ../.env.example .env   # then fill in DATABASE_URL, JWT secrets, Cloudinary keys
npx prisma migrate dev
npm run prisma:seed
npm run dev               # http://localhost:4000/api/v1
```

`CORS_ORIGIN` accepts a comma-separated list of frontend origins.

## Frontend

```bash
cd frontend
npm install
echo "VITE_API_URL=http://localhost:4000/api/v1" > .env
npm run dev               # http://localhost:5173
```

## Demo accounts (seed)

Password for all: `EventKarwalo@123`

| Email | Role |
| --- | --- |
| superadmin@eventkarwalo.dev | Super Admin |
| admin@siet.edu | Organization Admin |
| manager@siet.edu | Event Manager |
| volunteer@siet.edu | Volunteer |
| judge@siet.edu | Judge |
| participant@siet.edu | Participant |

## Notes

- No code is shared between `frontend/` and `backend/`. Permission keys, feature flags and the theme schema are duplicated deliberately; the backend is the source of truth and the frontend uses them for UI visibility only.
- Auth: short-lived JWT access token (in memory) plus a rotating httpOnly refresh cookie.
