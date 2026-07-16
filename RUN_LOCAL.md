# Running MemeClipper Locally

Two terminals: one for the backend, one for the frontend.

## 1. Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt   # first time only
uvicorn main:app --reload --port 8000
```

Requirements:
- **FFmpeg** installed and on PATH (`ffmpeg -version` to check)
- `backend/.env` must contain:
  - `GEMINI_API_KEY` — your Google AI Studio key (without it, clip selection uses fallback analysis)
  - `AUTH_SECRET` — any random string (already set for dev)
  - `WHISPER_MODEL` — `base` is fast; `small` is more accurate but slower and needs ~2GB RAM
  - `GOOGLE_CLIENT_ID` — optional, only needed for "Sign in with Google" (email/password works without it)

Backend is ready when you see `Uvicorn running on http://127.0.0.1:8000`.
Sanity check: open http://localhost:8000/health — should show `{"status":"ok"}`.

## 2. Frontend (Vite + React)

From the repo root (NOT the frontend folder):

```bash
npm install    # first time only
npm run dev
```

Open http://127.0.0.1:5173

In dev mode the frontend automatically talks to `http://localhost:8000`.
To point it somewhere else, create a `.env` file at the repo root:

```
VITE_API_URL=http://localhost:8000
```

## Notes

- All data (users, projects, jobs) is stored in `backend/data/*.json` — delete those files to reset.
- Generated clips land in `backend/clips/`.
- First video takes longer: Whisper downloads its model on first run.
