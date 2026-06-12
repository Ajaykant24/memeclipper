from dotenv import load_dotenv
load_dotenv()
import asyncio
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr
from passlib.context import CryptContext
from jose import JWTError, jwt
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from datetime import datetime, timedelta
import os
import uuid
import shutil
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

from typing import Dict, Optional

from video_downloader import download_video
from transcriber import transcribe_video
from ai_analyzer import analyze_video
from repurpose_ai import analyze_repurpose
from video_processor import cut_clip, get_video_info, generate_thumbnail, render_editor_preview
from video_signals import analyze_video_signals
from repurpose_v2_router import router as repurpose_v2_router

if os.name == "nt":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

BASE_DIR      = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR    = os.path.join(BASE_DIR, "uploads")
OUTPUT_DIR    = os.path.join(BASE_DIR, "outputs")
CLIPS_DIR     = os.path.join(BASE_DIR, "clips")
DATA_DIR      = os.path.join(BASE_DIR, "data")
USERS_FILE    = os.path.join(DATA_DIR, "users.json")
PROJECTS_FILE = os.path.join(DATA_DIR, "projects.json")
JOBS_FILE     = os.path.join(DATA_DIR, "jobs.json")

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(CLIPS_DIR,  exist_ok=True)
os.makedirs(DATA_DIR,   exist_ok=True)

AUTH_SECRET = os.getenv("AUTH_SECRET")
if not AUTH_SECRET:
    raise RuntimeError("AUTH_SECRET environment variable is required and not set. Set it to a random 32+ character string.")
GOOGLE_CLIENT_ID           = os.getenv("GOOGLE_CLIENT_ID")
ALGORITHM                  = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 30  # 30 days
CLIP_RENDER_WORKERS = max(1, int(os.getenv("CLIP_RENDER_WORKERS", "2")))

# â"€â"€ Project retention â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€
PROJECT_RETENTION_DAYS = int(os.getenv("PROJECT_RETENTION_DAYS", "30"))
CLEANUP_INTERVAL_HOURS = int(os.getenv("CLEANUP_INTERVAL_HOURS", "6"))

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
data_lock   = threading.Lock()

app = FastAPI(title="MemeClipper API")

DEFAULT_FRONTEND_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://memeclipper.vercel.app",
    "https://memeclipper.com",
    "https://www.memeclipper.com",
]

frontend_origins = sorted({
    origin.strip().rstrip("/")
    for origin in [*DEFAULT_FRONTEND_ORIGINS, *os.getenv("FRONTEND_ORIGINS", "").split(",")]
    if origin.strip()
})

app.add_middleware(
    CORSMiddleware,
    allow_origins=frontend_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/clips", StaticFiles(directory=CLIPS_DIR), name="clips")
app.include_router(repurpose_v2_router)

jobs: Dict[str, Dict[str, object]] = {}
processing_threads: Dict[str, threading.Thread] = {}


# â"€â"€ data helpers â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

def _ensure_data_files():
    os.makedirs(DATA_DIR, exist_ok=True)
    for path, default in ((USERS_FILE, []), (PROJECTS_FILE, []), (JOBS_FILE, {})):
        if not os.path.exists(path):
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(default, fh, indent=2)
    saved = _read_json(JOBS_FILE, {})
    changed = False
    for vid, job in saved.items():
        st = str(job.get("status", "")).lower()
        if st in ("processing", "transcribing", "analyzing", "cutting clips", "queued", "probing", "cropping", "generating_ai", "finalizing"):
            saved[vid]["status"] = "interrupted"
            saved[vid]["error"]  = "Server restarted while processing. Please re-submit."
            changed = True
        jobs[vid] = saved[vid]
    if changed:
        _write_json(JOBS_FILE, saved)


def _read_json(path: str, fallback):
    with data_lock:
        try:
            with open(path, "r", encoding="utf-8") as fh:
                return json.load(fh)
        except (FileNotFoundError, json.JSONDecodeError):
            if isinstance(fallback, list):  return list(fallback)
            if isinstance(fallback, dict):  return dict(fallback)
            return fallback


def _write_json(path: str, data):
    with data_lock:
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)


def _update_job(video_id: str, updates: dict):
    if video_id not in jobs:
        jobs[video_id] = {}
    jobs[video_id].update(updates)
    with data_lock:
        try:
            with open(JOBS_FILE, "r", encoding="utf-8") as fh:
                persisted = json.load(fh)
        except (FileNotFoundError, json.JSONDecodeError):
            persisted = {}
        persisted[video_id] = jobs[video_id]
        with open(JOBS_FILE, "w", encoding="utf-8") as fh:
            json.dump(persisted, fh, indent=2)


def _is_job_active(video_id: str) -> bool:
    thread = processing_threads.get(video_id)
    return thread is not None and thread.is_alive()


def _finish_processing_thread(video_id: str):
    thread = processing_threads.get(video_id)
    if thread is not None and not thread.is_alive():
        processing_threads.pop(video_id, None)


def _start_processing_thread(video_id: str):
    _finish_processing_thread(video_id)
    if _is_job_active(video_id):
        return
    worker = threading.Thread(
        target=run_processing,
        args=(video_id,),
        name=f"process-{video_id}",
        daemon=True,
    )
    worker.start()

def _start_repurpose_thread(video_id: str):
    _finish_processing_thread(video_id)
    if _is_job_active(video_id):
        return
    worker = threading.Thread(
        target=run_repurpose_processing,
        args=(video_id,),
        name=f"repurpose-{video_id}",
        daemon=True,
    )
    processing_threads[video_id] = worker
    worker.start()


def _render_clip(file_path: str, video_id: str, index: int, clip_data: dict) -> dict:
    clip_id = f"{video_id}_clip{index}"
    cut_result = cut_clip(file_path, clip_data["start_time"], clip_data["end_time"], clip_id)
    if not cut_result["success"]:
        return {"success": False, "error": cut_result.get("error", f"Failed to cut clip {clip_id}")}

    generate_thumbnail(cut_result["clip_path"], clip_id)
    return {
        "success": True,
        "index": index,
        "clip": {
            "clip_id": clip_id,
            "clip_url": f"/clips/{clip_id}.mp4",
            "thumb_url": f"/clips/{clip_id}_thumb.jpg",
            "start_time": clip_data["start_time"],
            "end_time": clip_data["end_time"],
            "hook": clip_data["hook"],
            "emotion": clip_data["emotion"],
            "virality_score": clip_data["virality_score"],
            "overlay_texts": clip_data["overlay_texts"],
            "clip_caption": clip_data.get("clip_caption", ""),
            "score_breakdown": clip_data.get("score_breakdown", {}),
        },
    }


# â"€â"€ Project deletion + cleanup â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€


def _clip_path_from_record(clip: dict) -> str:
    clip_url = str(clip.get("clip_url", ""))
    if clip_url.startswith("/clips/"):
        candidate = os.path.join(CLIPS_DIR, os.path.basename(clip_url))
        if os.path.exists(candidate):
            return candidate

    clip_id = str(clip.get("clip_id", ""))
    if clip_id:
        candidate = os.path.join(CLIPS_DIR, f"{clip_id}.mp4")
        if os.path.exists(candidate):
            return candidate

        legacy_repurpose = os.path.join(CLIPS_DIR, f"repurposed_v2_{clip_id}.mp4")
        if os.path.exists(legacy_repurpose):
            return legacy_repurpose

    return os.path.join(CLIPS_DIR, f"{clip_id}.mp4")


def _clip_path_from_id(clip_id: str) -> str:
    candidate = os.path.join(CLIPS_DIR, f"{clip_id}.mp4")
    if os.path.exists(candidate):
        return candidate

    legacy_repurpose = os.path.join(CLIPS_DIR, f"repurposed_v2_{clip_id}.mp4")
    if os.path.exists(legacy_repurpose):
        return legacy_repurpose

    return candidate
def _delete_project_files(project: dict, projects_file_path: str = PROJECTS_FILE):
    """Delete associated files for a project and remove it from the projects list."""
    video_id = project.get("video_id", "")
    project_id = project.get("project_id", "")

    # Delete uploaded video file
    video_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")
    if os.path.exists(video_path):
        try:
            os.remove(video_path)
        except Exception:
            pass

    # Delete title and meta files
    for ext in (".title", ".meta"):
        fpath = os.path.join(UPLOAD_DIR, f"{video_id}{ext}")
        if os.path.exists(fpath):
            try:
                os.remove(fpath)
            except Exception:
                pass

    # Delete audio file
    audio_path = os.path.join(UPLOAD_DIR, f"{video_id}_audio.wav")
    if os.path.exists(audio_path):
        try:
            os.remove(audio_path)
        except Exception:
            pass

    # Delete clip files associated with this project
    clips = project.get("clips", [])
    for clip in clips:
        clip_id = clip.get("clip_id", "")
        clip_path = _clip_path_from_record(clip)
        if os.path.exists(clip_path):
            try:
                os.remove(clip_path)
            except Exception:
                pass
        thumb_path = os.path.join(CLIPS_DIR, f"{clip_id}_thumb.jpg")
        if os.path.exists(thumb_path):
            try:
                os.remove(thumb_path)
            except Exception:
                pass

    # Remove job entry
    if video_id in jobs:
        del jobs[video_id]
    with data_lock:
        try:
            with open(JOBS_FILE, "r", encoding="utf-8") as fh:
                persisted = json.load(fh)
        except (FileNotFoundError, json.JSONDecodeError):
            persisted = {}
        persisted.pop(video_id, None)
        with open(JOBS_FILE, "w", encoding="utf-8") as fh:
            json.dump(persisted, fh, indent=2)

    # Remove from projects file
    projects_list = _read_json(projects_file_path, [])
    projects_list = [p for p in projects_list if p.get("project_id") != project_id]
    _write_json(projects_file_path, projects_list)

    # Clean up upload directory â€" remove empty video entries
    for fname in os.listdir(UPLOAD_DIR):
        if fname.startswith(video_id):
            fpath = os.path.join(UPLOAD_DIR, fname)
            try:
                if os.path.isfile(fpath):
                    os.remove(fpath)
                elif os.path.isdir(fpath):
                    shutil.rmtree(fpath)
            except Exception:
                pass


def _cleanup_expired_projects():
    """Remove projects older than PROJECT_RETENTION_DAYS."""
    cutoff = datetime.utcnow() - timedelta(days=PROJECT_RETENTION_DAYS)
    projects = _read_json(PROJECTS_FILE, [])
    kept = []
    removed = []
    for p in projects:
        created_str = p.get("created_at", "")
        try:
            created = datetime.fromisoformat(created_str.replace("Z", "+00:00"))
            # Make naive for comparison
            if created.tzinfo is not None:
                created = created.replace(tzinfo=None)
        except (ValueError, TypeError):
            created = None

        if created and created < cutoff:
            removed.append(p)
        else:
            kept.append(p)

    if removed:
        _write_json(PROJECTS_FILE, kept)
        for p in removed:
            print(f"[cleanup] Deleting expired project '{p.get('title', '')}' ({p.get('project_id', '')})")
            _delete_project_files(p)
    return len(removed)


def _start_cleanup_thread():
    """Run project cleanup periodically in a daemon thread."""

    def cleanup_loop():
        # Wait a bit after startup before first cleanup
        time.sleep(60)
        while True:
            try:
                count = _cleanup_expired_projects()
                if count:
                    print(f"[cleanup] Removed {count} expired project(s)")
            except Exception as e:
                print(f"[cleanup] Error during cleanup: {e}")
            time.sleep(CLEANUP_INTERVAL_HOURS * 3600)

    thread = threading.Thread(target=cleanup_loop, name="project-cleanup", daemon=True)
    thread.start()


# â"€â"€ auth helpers â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

def _normalize_email(email: str) -> str:
    return email.strip().lower()

def _find_user_by_email(email: str) -> Optional[Dict[str, object]]:
    for user in _read_json(USERS_FILE, []):
        if user.get("email") == _normalize_email(email):
            return user
    return None

def _find_user_by_id(user_id: str) -> Optional[Dict[str, object]]:
    for user in _read_json(USERS_FILE, []):
        if user.get("user_id") == user_id:
            return user
    return None

def _persist_user(user: Dict[str, object]):
    users = [u for u in _read_json(USERS_FILE, []) if u.get("user_id") != user["user_id"]]
    users.append(user)
    _write_json(USERS_FILE, users)

def _sanitize_user(user: Dict[str, object]) -> Dict[str, object]:
    return {
        "user_id":    user["user_id"],
        "name":       user.get("name", ""),
        "email":      user.get("email", ""),
        "provider":   user.get("provider", "password"),
        "created_at": user.get("created_at"),
    }

def _hash_password(password: str) -> str:
    return pwd_context.hash(password)

def _verify_password(password: str, hashed: str) -> bool:
    if not hashed: return False
    return pwd_context.verify(password, hashed)

def _create_access_token(user_id: str) -> str:
    expire  = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload = {"sub": user_id, "exp": expire}
    return jwt.encode(payload, AUTH_SECRET, algorithm=ALGORITHM)

def _build_auth_response(user: Dict[str, object]) -> Dict[str, object]:
    return {"token": _create_access_token(user["user_id"]), "user": _sanitize_user(user)}


# â"€â"€ models â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

class SignupPayload(BaseModel):
    name:     str
    email:    EmailStr
    password: str

class LoginPayload(BaseModel):
    email:    EmailStr
    password: str

class GoogleLoginPayload(BaseModel):
    credential: str

class ProcessRequest(BaseModel):
    text_requirements:    str = ""
    caption_requirements: str = ""


class ExportTransform(BaseModel):
    ox: float = 0.0
    oy: float = 0.0
    scale: float = 1.0
    x: float | None = None
    y: float | None = None
    w: float | None = None
    h: float | None = None


class ExportTextTransform(BaseModel):
    x: float = 0.0
    y: float = 0.0
    w: float = 0.0


class ExportClipRequest(BaseModel):
    clip_id: str
    ratio: str = "3:2"
    bg_type: str = "black"
    bg_custom_color: str = "#1a0a00"
    blur_strength: float = 40.0
    custom_text: str = ""
    text_hidden: bool = False
    text_align: str = "center"
    text_style: str = "plain"
    text_color: str = "#ffffff"
    font_size: int = 17
    video_transform: ExportTransform = ExportTransform()
    text_transform: ExportTextTransform = ExportTextTransform()
    overlay_image: str = ""
    enable_captions: bool = False
    caption_style: str = "1_word"


class BulkDeleteProjectsRequest(BaseModel):
    project_ids: list[str]


# â"€â"€ auth dependency â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

def _decode_user_from_auth_header(authorization: Optional[str]) -> Optional[Dict]:
    """Decode user from Authorization header  -  returns None instead of raising."""
    if not authorization:
        return None
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    try:
        payload = jwt.decode(token, AUTH_SECRET, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            return None
        user = _find_user_by_id(user_id)
        return _sanitize_user(user) if user else None
    except Exception:
        return None


def _get_current_user_from_token(authorization: str = Header(None)):
    user = _decode_user_from_auth_header(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user


def _get_optional_user(authorization: Optional[str] = Header(None)):
    """Optional auth  -  returns user dict or None, never raises."""
    return _decode_user_from_auth_header(authorization)


# â"€â"€ startup â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

@app.on_event("startup")
def on_startup():
    _ensure_data_files()
    # Clean up any already-expired projects on startup
    try:
        count = _cleanup_expired_projects()
        if count:
            print(f"[startup] Cleaned up {count} expired project(s)")
    except Exception as e:
        print(f"[startup] Cleanup error: {e}")
    # Start periodic cleanup thread
    _start_cleanup_thread()


# â"€â"€ routes â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€â"€

@app.get("/")
def root():
    return {"status": "MemeClipper API is running!"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/signup")
def signup(payload: SignupPayload):
    if _find_user_by_email(payload.email):
        raise HTTPException(status_code=400, detail="Email already registered")
    user = {
        "user_id":       str(uuid.uuid4()),
        "name":          payload.name.strip(),
        "email":         _normalize_email(payload.email),
        "password_hash": _hash_password(payload.password),
        "provider":      "password",
        "created_at":    datetime.utcnow().isoformat() + "Z",
    }
    _persist_user(user)
    return _build_auth_response(user)


@app.post("/auth/login")
def login(payload: LoginPayload):
    user = _find_user_by_email(payload.email)
    if not user or not _verify_password(payload.password, user.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return _build_auth_response(user)


@app.post("/auth/google")
def google_login(payload: GoogleLoginPayload):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=500, detail="Google client ID is not configured")
    try:
        idinfo = id_token.verify_oauth2_token(payload.credential, google_requests.Request(), GOOGLE_CLIENT_ID)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid Google credential")
    email = _normalize_email(idinfo.get("email", ""))
    if not email:
        raise HTTPException(status_code=400, detail="Google credential is missing an email")
    user = _find_user_by_email(email)
    if not user:
        user = {
            "user_id":       str(uuid.uuid4()),
            "name":          idinfo.get("name") or email.split("@")[0],
            "email":         email,
            "password_hash": "",
            "provider":      "google",
            "created_at":    datetime.utcnow().isoformat() + "Z",
        }
        _persist_user(user)
    return _build_auth_response(user)


@app.get("/auth/me")
def me(user=Depends(_get_current_user_from_token)):
    return user


@app.get("/projects/library")
def project_library(user=Depends(_get_current_user_from_token)):
    uid = user["user_id"]
    projects = _read_json(PROJECTS_FILE, [])
    available = [
        p for p in projects
        if p.get("user_id") == uid
        and any(os.path.exists(_clip_path_from_record(clip)) for clip in p.get("clips", []))
    ]
    return {"projects": available}


@app.get("/clips/recent")
def recent_clips(limit: int = 20):
    """
    Public endpoint â€" returns the most recent clips across all projects.
    Used by the homepage marquee/swipe bar. No auth required.
    Returns up to `limit` clips, newest project first.
    """
    projects = _read_json(PROJECTS_FILE, [])
    # Sort projects newest-first by created_at
    def _proj_ts(p):
        try:
            return datetime.fromisoformat(p.get("created_at", "").replace("Z", "+00:00"))
        except Exception:
            return datetime.min
    projects_sorted = sorted(projects, key=_proj_ts, reverse=True)

    flat_clips = []
    for proj in projects_sorted:
        proj_title = proj.get("title", "Untitled")
        for clip in proj.get("clips", []):
            clip_id  = clip.get("clip_id", "")
            clip_url = clip.get("clip_url", f"/clips/{clip_id}.mp4")
            thumb    = clip.get("thumb_url", f"/clips/{clip_id}_thumb.jpg")
            # Only include clips whose video file actually exists
            clip_path = _clip_path_from_record(clip)
            if not os.path.exists(clip_path):
                continue
            flat_clips.append({
                "clip_id":    clip_id,
                "clip_url":   clip_url,
                "thumb_url":  thumb,
                "hook":       clip.get("hook", clip.get("overlay_texts", [""])[0] if clip.get("overlay_texts") else ""),
                "duration":   round(
                    float(clip.get("end_time", 0)) - float(clip.get("start_time", 0)), 1
                ),
                "virality_score": clip.get("virality_score", 0),
                "project_title":  proj_title,
                "created_at":     proj.get("created_at", ""),
            })
        if len(flat_clips) >= limit:
            break

    return {"clips": flat_clips[:limit]}


@app.post("/projects/save")
def save_project(video_id: str, title: str = "Untitled Project"):
    if video_id not in jobs or jobs[video_id].get("status") != "done":
        raise HTTPException(status_code=400, detail="Job not complete or not found")
    project_id = jobs[video_id].get("project_id")
    if not project_id:
        raise HTTPException(status_code=400, detail="No project_id for this job")
    return {"success": True, "project_id": project_id}


@app.delete("/projects/{project_id}")
def delete_project(project_id: str, user=Depends(_get_current_user_from_token)):
    """Delete a project and all its associated files."""
    projects = _read_json(PROJECTS_FILE, [])
    project = next((p for p in projects if p.get("project_id") == project_id), None)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if project.get("user_id") and project["user_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Not your project")

    _delete_project_files(project)
    return {"success": True, "message": f"Project '{project.get('title', '')}' deleted successfully"}


@app.post("/projects/bulk-delete")
def bulk_delete_projects(payload: BulkDeleteProjectsRequest, user=Depends(_get_current_user_from_token)):
    """Delete multiple projects and all associated files."""
    uid = user["user_id"]
    requested_ids = []
    seen = set()
    for project_id in payload.project_ids:
        clean_id = str(project_id or "").strip()
        if clean_id and clean_id not in seen:
            requested_ids.append(clean_id)
            seen.add(clean_id)

    if not requested_ids:
        raise HTTPException(status_code=400, detail="No project IDs provided")

    projects = _read_json(PROJECTS_FILE, [])
    by_id = {p.get("project_id"): p for p in projects}
    deleted = []
    not_found = []
    errors = []

    for project_id in requested_ids:
        project = by_id.get(project_id)
        if not project:
            not_found.append(project_id)
            continue
        if project.get("user_id") and project["user_id"] != uid:
            errors.append({"project_id": project_id, "error": "Not your project"})
            continue
        try:
            _delete_project_files(project)
            deleted.append(project_id)
        except Exception as exc:
            errors.append({"project_id": project_id, "error": str(exc)})

    return {
        "success": len(errors) == 0,
        "deleted": deleted,
        "not_found": not_found,
        "errors": errors,
    }


@app.post("/upload")
async def upload_video(file: UploadFile = File(...)):
    video_id  = str(uuid.uuid4())[:8]
    file_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    info = get_video_info(file_path)
    return {
        "success":  True,
        "video_id": video_id,
        "duration": info["duration"],
    }


@app.post("/download")
async def download_from_url(url: str = Form(...)):
    result = download_video(url)
    if result["success"]:
        info = get_video_info(result["file_path"])
        result["duration"] = info["duration"]

        # Save title + platform so Gemini gets more context in /process
        title    = result.get("title", "")
        platform = result.get("platform", "")
        uploader = result.get("uploader", "")

        if title:
            title_file = os.path.join(UPLOAD_DIR, f"{result['video_id']}.title")
            with open(title_file, "w", encoding="utf-8") as tf:
                tf.write(title)

        if platform or uploader:
            meta_file = os.path.join(UPLOAD_DIR, f"{result['video_id']}.meta")
            with open(meta_file, "w", encoding="utf-8") as mf:
                json.dump({"platform": platform, "uploader": uploader}, mf)

    return result


@app.post("/export/preview")
async def export_preview_clip(payload: ExportClipRequest):
    clip_path = _clip_path_from_id(payload.clip_id)
    if not os.path.exists(clip_path):
        raise HTTPException(status_code=404, detail="Clip not found")

    result = render_editor_preview(clip_path, payload.model_dump())
    if not result.get("success"):
        raise HTTPException(status_code=500, detail=result.get("error", "Export failed"))

    return FileResponse(
        result["output_path"],
        media_type="video/mp4",
        filename=f"{payload.clip_id}_preview.mp4",
    )


@app.post("/process/{video_id}")
async def process_video(
    video_id: str,
    payload: ProcessRequest | None = None,
    user=Depends(_get_current_user_from_token),
):
    file_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")
    if not os.path.exists(file_path):
        jobs[video_id] = {"status": "failed", "progress": 0, "error": "Video file not found"}
        return {"success": False, "error": "Video file not found"}

    _finish_processing_thread(video_id)
    if _is_job_active(video_id):
        return {"success": True, "job_id": video_id, "status": jobs.get(video_id, {}).get("status", "processing")}

    # Load title
    source_title = None
    title_file = os.path.join(UPLOAD_DIR, f"{video_id}.title")
    if os.path.exists(title_file):
        with open(title_file, "r", encoding="utf-8") as tf:
            source_title = tf.read().strip()

    # Load platform meta
    source_platform = ""
    source_uploader = ""
    meta_file = os.path.join(UPLOAD_DIR, f"{video_id}.meta")
    if os.path.exists(meta_file):
        try:
            meta = json.loads(open(meta_file).read())
            source_platform = meta.get("platform", "")
            source_uploader = meta.get("uploader", "")
        except Exception:
            pass

    _update_job(video_id, {
        "status":               "processing",
        "progress":             0,
        "user_id":              user["user_id"],
        "text_requirements":    (payload.text_requirements if payload else "").strip(),
        "caption_requirements": (payload.caption_requirements if payload else "").strip(),
        "source_title":         source_title or f"Project {video_id[:6].upper()}",
        "source_platform":      source_platform,
        "source_uploader":      source_uploader,
        "started_at":           datetime.utcnow().isoformat() + "Z",
    })
    _start_processing_thread(video_id)
    return {"success": True, "job_id": video_id}

@app.post("/repurpose/{video_id}")
async def repurpose_video(
    video_id: str,
    payload: ProcessRequest | None = None,
):
    file_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")
    if not os.path.exists(file_path):
        jobs[video_id] = {"status": "failed", "progress": 0, "error": "Video file not found"}
        return {"success": False, "error": "Video file not found"}

    _finish_processing_thread(video_id)
    if _is_job_active(video_id):
        return {"success": True, "job_id": video_id, "status": jobs.get(video_id, {}).get("status", "processing")}

    source_title = None
    title_file = os.path.join(UPLOAD_DIR, f"{video_id}.title")
    if os.path.exists(title_file):
        with open(title_file, "r", encoding="utf-8") as tf:
            source_title = tf.read().strip()

    source_platform = ""
    source_uploader = ""
    meta_file = os.path.join(UPLOAD_DIR, f"{video_id}.meta")
    if os.path.exists(meta_file):
        try:
            meta = json.loads(open(meta_file).read())
            source_platform = meta.get("platform", "")
            source_uploader = meta.get("uploader", "")
        except Exception:
            pass

    _update_job(video_id, {
        "status":               "processing",
        "progress":             0,
        "text_requirements":    (payload.text_requirements if payload else "").strip(),
        "caption_requirements": (payload.caption_requirements if payload else "").strip(),
        "source_title":         source_title or f"Project {video_id[:6].upper()}",
        "source_platform":      source_platform,
        "source_uploader":      source_uploader,
        "started_at":           datetime.utcnow().isoformat() + "Z",
    })
    _start_repurpose_thread(video_id)
    return {"success": True, "job_id": video_id}


def run_processing(video_id: str):
    try:
        file_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")

        # Step 1 â€" transcribe
        _update_job(video_id, {"progress": 10, "status": "transcribing"})
        transcript_result = transcribe_video(file_path)
        if not transcript_result["success"]:
            _update_job(video_id, {"status": "failed", "error": transcript_result.get("error", "Transcription failed")})
            return

        # Step 2 â€" AI analysis (two-step Gemini)
        _update_job(video_id, {"progress": 40, "status": "analyzing"})
        info = get_video_info(file_path)

        signal_context = analyze_video_signals(file_path, info["duration"], transcript_result.get("words", []))

        ai_result = analyze_video(
            transcript_result["transcript"],
            transcript_result["segments"],
            info["duration"],
            jobs[video_id].get("text_requirements", ""),
            jobs[video_id].get("caption_requirements", ""),
            {
                "title": jobs[video_id].get("source_title", ""),
                "platform": jobs[video_id].get("source_platform", ""),
                "uploader": jobs[video_id].get("source_uploader", ""),
            },
            signal_context,
        )

        if not ai_result["success"]:
            _update_job(video_id, {"status": "failed", "error": ai_result.get("error", "AI analysis failed")})
            return

        updates = {
            "progress":        80,
            "status":          "cutting clips",
            "analysis_source": ai_result.get("source", "unknown"),
        }
        if ai_result.get("warning"):
            updates["warning"] = ai_result["warning"]
        if signal_context.get("warnings"):
            updates["signal_warnings"] = signal_context["warnings"]
        if ai_result.get("context"):
            updates["video_context"] = ai_result["context"]
        _update_job(video_id, updates)


        # Step 2b â€" Hybrid Clip Scoring
        try:
            from clip_scorer import score_all_segments
            from ai_analyzer import target_clip_range
            import ffmpeg

            _update_job(video_id, {"progress": 75, "status": "scoring clips"})
            clips = ai_result["data"]["clips"]
            for c in clips:
                c["start"] = c["start_time"]
                c["end"] = c["end_time"]
                c["llm_score"] = float(c.get("virality_score", 5.0))
                
            audio_path = os.path.join(UPLOAD_DIR, f"{video_id}_audio.wav")
            try:
                if not os.path.exists(audio_path):
                    ffmpeg.input(file_path).output(audio_path, format='wav', ac=1, ar=16000).run(quiet=True, overwrite_output=True)
            except Exception as e:
                audio_path = file_path

            words = transcript_result.get("words", [])
            scored_clips = score_all_segments(clips, audio_path, file_path, words)

            # Dynamic clip count â€" scales with video duration (not a fixed 5)
            _, max_clips = target_clip_range(info.get("duration", 0))
            top_clips = scored_clips[:max_clips]
            
            for c in top_clips:
                c["start_time"] = c["start"]
                c["end_time"] = c["end"]
                c["virality_score"] = c["composite_score"]

            ai_result["data"]["clips"] = top_clips
        except Exception as e:
            print(f"Hybrid scoring skipped due to error: {e}")
            # Fallback to standard flow


        # Step 3 â€" cut clips
        clips = []
        clip_payloads = list(enumerate(ai_result["data"]["clips"]))
        with ThreadPoolExecutor(max_workers=min(CLIP_RENDER_WORKERS, max(1, len(clip_payloads)))) as executor:
            futures = [
                executor.submit(_render_clip, file_path, video_id, i, clip_data)
                for i, clip_data in clip_payloads
            ]
            total_clips = len(futures)
            completed = 0
            for future in as_completed(futures):
                render_result = future.result()
                if not render_result["success"]:
                    _update_job(video_id, {
                        "status": "failed",
                        "error": render_result["error"],
                    })
                    return
                clips.append(render_result["clip"])
                completed += 1
                progress = 80 + int((completed / max(total_clips, 1)) * 15)
                _update_job(video_id, {"status": "cutting clips", "progress": min(progress, 95)})
        clips.sort(key=lambda item: item["start_time"])

        if not clips:
            _update_job(video_id, {"status": "failed", "error": "No clips were generated"})
            return

        # Step 4 â€" save project
        project_id    = f"proj_{video_id}"
        source_title  = jobs[video_id].get("source_title", "Untitled Project")
        project_entry = {
            "project_id": project_id,
            "video_id":   video_id,
            "user_id":    jobs[video_id].get("user_id", ""),
            "title":      source_title,
            "platform":   jobs[video_id].get("source_platform", ""),
            "uploader":   jobs[video_id].get("source_uploader", ""),
            "created_at": datetime.utcnow().isoformat() + "Z",
            "clips":      clips,
        }
        existing_projects = _read_json(PROJECTS_FILE, [])
        existing_projects = [p for p in existing_projects if p.get("project_id") != project_id]
        existing_projects.insert(0, project_entry)
        _write_json(PROJECTS_FILE, existing_projects)

        _update_job(video_id, {
            "status":        "done",
            "progress":      100,
            "clips":         clips,
            "caption":       ai_result["data"]["caption"],
            "project_id":    project_id,
            "project_title": source_title,
            "completed_at":  datetime.utcnow().isoformat() + "Z",
        })

    except Exception as exc:
        _update_job(video_id, {"status": "failed", "error": str(exc)})
    finally:
        processing_threads.pop(video_id, None)

def run_repurpose_processing(video_id: str):
    try:
        file_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")

        # Step 1 â€" transcribe
        _update_job(video_id, {"progress": 10, "status": "transcribing"})
        transcript_result = transcribe_video(file_path)
        if not transcript_result["success"]:
            _update_job(video_id, {"status": "failed", "error": transcript_result.get("error", "Transcription failed")})
            return

        # Step 2 â€" Repurpose AI analysis (Gemini)
        _update_job(video_id, {"progress": 40, "status": "analyzing"})
        info = get_video_info(file_path)

        ai_result = analyze_repurpose(
            transcript_result["transcript"],
            transcript_result.get("segments", []),
            info["duration"],
            jobs[video_id].get("source_title", ""),
            jobs[video_id].get("source_platform", ""),
            jobs[video_id].get("source_uploader", "")
        )

        if not ai_result.get("success"):
            _update_job(video_id, {"status": "failed", "error": ai_result.get("error", "AI analysis failed")})
            return

        updates = {
            "progress":        80,
            "status":          "cutting clips",
            "analysis_source": "repurpose_ai",
        }
        _update_job(video_id, updates)

        # Step 3 â€" cut clips
        clips = []
        clip_payloads = list(enumerate(ai_result["data"]["clips"]))
        with ThreadPoolExecutor(max_workers=min(CLIP_RENDER_WORKERS, max(1, len(clip_payloads)))) as executor:
            futures = [
                executor.submit(_render_clip, file_path, video_id, i, clip_data)
                for i, clip_data in clip_payloads
            ]
            total_clips = len(futures)
            completed = 0
            for future in as_completed(futures):
                render_result = future.result()
                if not render_result["success"]:
                    _update_job(video_id, {
                        "status": "failed",
                        "error": render_result["error"],
                    })
                    return
                clips.append(render_result["clip"])
                completed += 1
                progress = 80 + int((completed / max(total_clips, 1)) * 15)
                _update_job(video_id, {"status": "cutting clips", "progress": min(progress, 95)})
        clips.sort(key=lambda item: item["start_time"])

        if not clips:
            _update_job(video_id, {"status": "failed", "error": "No clips were generated"})
            return

        # Step 4 â€" save project
        project_id    = f"proj_{video_id}_rep"
        source_title  = jobs[video_id].get("source_title", "Untitled Project") + " (Repurposed)"
        project_entry = {
            "project_id": project_id,
            "video_id":   video_id,
            "user_id":    jobs[video_id].get("user_id", ""),
            "title":      source_title,
            "platform":   jobs[video_id].get("source_platform", ""),
            "uploader":   jobs[video_id].get("source_uploader", ""),
            "created_at": datetime.utcnow().isoformat() + "Z",
            "clips":      clips,
        }
        existing_projects = _read_json(PROJECTS_FILE, [])
        existing_projects = [p for p in existing_projects if p.get("project_id") != project_id]
        existing_projects.insert(0, project_entry)
        _write_json(PROJECTS_FILE, existing_projects)

        _update_job(video_id, {
            "status":        "done",
            "progress":      100,
            "clips":         clips,
            "caption":       ai_result["data"].get("caption", ""),
            "project_id":    project_id,
            "project_title": source_title,
            "completed_at":  datetime.utcnow().isoformat() + "Z",
        })

    except Exception as exc:
        _update_job(video_id, {"status": "failed", "error": str(exc)})
    finally:
        processing_threads.pop(video_id, None)


@app.post("/api/clear-clips")
def clear_clips():
    try:
        for filename in os.listdir(CLIPS_DIR):
            file_path = os.path.join(CLIPS_DIR, filename)
            if os.path.isfile(file_path) or os.path.islink(file_path):
                os.unlink(file_path)
            elif os.path.isdir(file_path):
                shutil.rmtree(file_path)
        return {"success": True, "message": "Clips cleared successfully"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/status/{video_id}")
def get_status(video_id: str):
    if video_id not in jobs:
        return {"status": "not found"}
    return jobs[video_id]


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    reload = os.getenv("UVICORN_RELOAD", "").strip().lower() in {"1", "true", "yes"}
    uvicorn.run("main:app", host=host, port=port, reload=reload)
