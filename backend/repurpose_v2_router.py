"""
repurpose_v2_router.py — FastAPI router for the V2 Content Repurpose Tool.

Endpoints:
  POST /api/v2/repurpose          — upload video + options, run full pipeline
  GET  /api/v2/repurpose/status/{job_id} — poll job status
  POST /api/v2/repurpose/rerender        — swap overlay text, re-render final video
  GET  /api/v2/repurpose/download/{f}    — serve output file

Full backend pipeline:
  1. Save video to temp dir
  2. FFmpeg cropdetect → padded crop (detect_and_crop)
  3. Compose on canvas with background (compose_canvas)
  4. Extract frame for Gemini (extract_analysis_frame)
  5. Gemini Pass 1 → video context
  6. Gemini Pass 2 → 20 overlays
  7. Gemini Pass 3 → caption
  8. Render default overlay text (render_overlay_text)
  9. Apply logo if provided (apply_logo)
  → Return {video_url, overlays, caption}
"""

import asyncio
import logging
import os
import shutil
import tempfile
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from repurpose_v2_ai import run_gemini_pipeline
from repurpose_v2_pipeline import (
    probe_video,
    detect_and_crop,
    extract_analysis_frame,
    render_overlay_text,
)
from video_processor import generate_thumbnail
from datetime import datetime

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v2/repurpose", tags=["repurpose-v2"])

# ── Job store ──────────────────────────────────────────────────────────────────
JOBS: dict[str, dict] = {}

BASE_DIR   = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(BASE_DIR, "repurpose_outputs")
os.makedirs(OUTPUT_DIR, exist_ok=True)

_pool = ThreadPoolExecutor(max_workers=2)


# ── Pydantic models ────────────────────────────────────────────────────────────

class RerenderRequest(BaseModel):
    job_id: str
    overlay_text: str


class RerenderResponse(BaseModel):
    video_url: str


# ── Job helpers ────────────────────────────────────────────────────────────────

def _update(job_id: str, patch: dict) -> None:
    from main import _update_job
    if job_id in JOBS:
        JOBS[job_id].update(patch)
    _update_job(job_id, patch)


# ── Main pipeline (runs in thread pool) ───────────────────────────────────────

def _run_pipeline(
    job_id: str,
    video_path: str,
    work_dir: str,
    background_type: str,
    blur_opacity: float,
    background_color: str,
    output_ratio: str,
    intensity: str,
    logo_path: Optional[str],
    user_id: str = "",
) -> None:
    """
    Full Repurpose V2 pipeline. Runs blocking in a thread-pool worker.
    """
    try:
        # ── Step 1: Probe ───────────────────────────────────────────────────
        _update(job_id, {"status": "probing", "progress": 5})
        probe = probe_video(video_path)
        if not probe["success"]:
            raise RuntimeError(f"Video probe failed: {probe['error']}")

        # ── Step 2: Detect and crop background ─────────────────────────────
        _update(job_id, {"status": "cropping", "progress": 15})
        cropped_path = os.path.join(work_dir, "cropped.mp4")
        crop_res = detect_and_crop(video_path, cropped_path, probe)
        if not crop_res["success"]:
            raise RuntimeError(f"Crop failed: {crop_res['error']}")
        crop_w = crop_res["crop_w"]
        crop_h = crop_res["crop_h"]

        from main import CLIPS_DIR, PROJECTS_FILE, _read_json, _write_json

        final_filename = f"repurposed_v2_{job_id}.mp4"
        final_path     = os.path.join(CLIPS_DIR, final_filename)
        shutil.copy2(cropped_path, final_path)

        base_clip_id = f"repurposed_v2_{job_id}"
        generate_thumbnail(final_path, base_clip_id)
        thumb_filename = f"{base_clip_id}_thumb.jpg"
        project_id    = f"proj_{job_id}_rep_v2"
        fallback_clip = {
            "clip_id": base_clip_id,
            "clip_url": f"/clips/{final_filename}",
            "thumb_url": f"/clips/{thumb_filename}",
            "start_time": 0,
            "end_time": float(probe.get("duration", 0)),
            "background_type": background_type,
            "background_color": background_color,
            "blur_opacity": blur_opacity,
            "hook": "Repurposed clip",
            "clip_caption": "Your repurposed clip is ready.",
            "overlay_texts": ["Repurposed clip"],
            "analysis_source": "repurpose_v2"
        }
        fallback_project = {
            "project_id": project_id,
            "video_id":   job_id,
            "user_id":    user_id,
            "title":      "Repurposed Upload",
            "platform":   "Upload",
            "uploader":   "You",
            "created_at": datetime.utcnow().isoformat() + "Z",
            "clips":      [fallback_clip],
        }
        existing_projects = _read_json(PROJECTS_FILE, [])
        existing_projects = [p for p in existing_projects if p.get("project_id") != project_id]
        existing_projects.insert(0, fallback_project)
        _write_json(PROJECTS_FILE, existing_projects)
        _update(job_id, {"project_id": project_id, "clip": fallback_clip})

        # ── Step 3: AI Analysis (Pipeline 4) ───────────────────────────────
        _update(job_id, {"status": "generating_ai", "progress": 55})
        ai = run_gemini_pipeline(cropped_path, intensity=intensity, ratio=output_ratio, tone="relatable")
        overlays = ai["overlays"]
        caption  = ai["caption"]

        # ── Save Cropped Clip ───────────────────────────────────────────────
        from main import CLIPS_DIR, PROJECTS_FILE, _read_json, _write_json
        
        _update(job_id, {"status": "finalizing", "progress": 93})
        final_filename = f"repurposed_v2_{job_id}.mp4"
        final_path     = os.path.join(CLIPS_DIR, final_filename)
        shutil.copy2(cropped_path, final_path)

        base_clip_id = f"repurposed_v2_{job_id}"
        generate_thumbnail(final_path, base_clip_id)
        thumb_filename = f"{base_clip_id}_thumb.jpg"

        clip = {
            "clip_id": base_clip_id,
            "clip_url": f"/clips/{final_filename}",
            "thumb_url": f"/clips/{thumb_filename}",
            "start_time": 0,
            "end_time": float(probe.get("duration", 0)),
            "background_type": background_type,
            "background_color": background_color,
            "blur_opacity": blur_opacity,
            "hook": overlays[0] if overlays else "Repurposed Clip",
            "clip_caption": caption,
            "overlay_texts": overlays,
            "analysis_source": "repurpose_v2"
        }

        # ── Step 4 — save project ──────────────────────────────────────────
        project_id    = f"proj_{job_id}_rep_v2"
        source_title  = "Repurposed Upload"
        project_entry = {
            "project_id": project_id,
            "video_id":   job_id,
            "user_id":    user_id,
            "title":      source_title,
            "platform":   "Upload",
            "uploader":   "You",
            "created_at": datetime.utcnow().isoformat() + "Z",
            "clips":      [clip],
        }
        existing_projects = _read_json(PROJECTS_FILE, [])
        existing_projects = [p for p in existing_projects if p.get("project_id") != project_id]
        existing_projects.insert(0, project_entry)
        _write_json(PROJECTS_FILE, existing_projects)

        _update(job_id, {
            "status":       "done",
            "progress":     100,
            "clip":         clip,
            "project_id":   project_id,
            "work_dir":     work_dir,
        })
        log.info("[repurpose_v2] Pipeline complete: job=%s", job_id)

    except Exception as exc:
        _update(job_id, {"status": "failed", "error": str(exc)})
        log.error("[repurpose_v2] Pipeline error for %s:\n%s", job_id, traceback.format_exc())


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.post("", summary="Upload video and run the full V2 repurpose pipeline")
async def repurpose_upload(
    background_tasks: BackgroundTasks,
    video: Optional[UploadFile] = File(default=None),
    video_id: str = Form(default=""),
    background_type: str = Form(default="black"),
    blur_opacity: float = Form(default=0.5),
    background_color: str = Form(default="#000000"),
    output_ratio: str = Form(default="9:16"),
    intensity: str = Form(default="medium"),
    logo: Optional[UploadFile] = File(default=None),
    authorization: Optional[str] = Header(default=None),
):
    """
    Accepts multipart/form-data with:
      - video: MP4/MOV/WEBM file OR video_id: ID of previously downloaded video
      - background_type: "black" | "white" | "blur" | "custom"
      - blur_opacity: 0.0–1.0 (used only when background_type="blur")
      - background_color: custom hex color when background_type="custom"
      - output_ratio: common social/editorial ratios such as "9:16", "1:1", "4:5", "16:9"
      - logo: optional image file
    """
    job_id   = uuid.uuid4().hex[:10]
    work_dir = tempfile.mkdtemp(prefix=f"repurpose_v2_{job_id}_")

    # Save video
    video_path = os.path.join(work_dir, f"input_{job_id}.mp4")
    if video:
        with open(video_path, "wb") as fh:
            shutil.copyfileobj(video.file, fh)
    elif video_id:
        UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
        source_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")
        if not os.path.exists(source_path):
            raise HTTPException(status_code=400, detail="Provided video_id not found")
        shutil.copy2(source_path, video_path)
    else:
        raise HTTPException(status_code=400, detail="Must provide either video or video_id")

    # Save logo if provided
    logo_path = None
    if logo and logo.filename:
        ext = os.path.splitext(logo.filename)[1] or ".png"
        logo_path = os.path.join(work_dir, f"logo{ext}")
        with open(logo_path, "wb") as fh:
            shutil.copyfileobj(logo.file, fh)

    file_display_name = video.filename if video else f"video_{job_id}"

    # Decode user from auth header (optional — jobs can exist without auth for backwards compat)
    from main import _decode_user_from_auth_header
    caller = _decode_user_from_auth_header(authorization)
    user_id = caller["user_id"] if caller else ""

    JOBS[job_id] = {
        "job_id":      job_id,
        "status":      "queued",
        "progress":    0,
        "user_id":     user_id,
        "file_name":   file_display_name,
        "created_at":  datetime.utcnow().isoformat() + "Z",
        "job_type":    "repurpose_v2",
    }

    # Persist job immediately so it survives navigation
    from main import _update_job
    _update_job(job_id, JOBS[job_id])

    loop = asyncio.get_event_loop()
    background_tasks.add_task(
        loop.run_in_executor,
        _pool, _run_pipeline,
        job_id, video_path, work_dir,
        background_type, blur_opacity, background_color, output_ratio, intensity, logo_path,
        user_id,
    )

    return {"job_id": job_id}


@router.get("/status/{job_id}", summary="Poll job status")
async def get_status(job_id: str):
    from main import jobs as main_jobs
    if job_id not in JOBS and job_id not in main_jobs:
        raise HTTPException(status_code=404, detail="Job not found")
    
    job = JOBS.get(job_id) or main_jobs.get(job_id)
    return {
        "job_id":    job_id,
        "status":    job.get("status"),
        "progress":  job.get("progress", 0),
        "video_url": job.get("video_url"),
        "clip":      job.get("clip"),
        "project_id": job.get("project_id"),
        "overlays":  job.get("overlays"),
        "caption":   job.get("caption"),
        "error":     job.get("error"),
    }

@router.get("/jobs", summary="List all V2 repurpose jobs")
async def list_jobs():
    """Return all repurpose_v2 jobs (merged from in-memory and persisted store)."""
    from main import jobs as main_jobs, _read_json, JOBS_FILE
    persisted = _read_json(JOBS_FILE, {})
    merged: dict[str, dict] = {}
    for jid, jdata in persisted.items():
        if jdata.get("job_type") == "repurpose_v2":
            merged[jid] = jdata
    for jid, jdata in JOBS.items():
        merged[jid] = jdata  # in-memory wins
    for jid, jdata in main_jobs.items():
        if jdata.get("job_type") == "repurpose_v2" and jid not in merged:
            merged[jid] = jdata
    jobs_list = sorted(merged.values(), key=lambda j: j.get("created_at", ""), reverse=True)
    return {"jobs": jobs_list}


@router.post("/rerender", response_model=RerenderResponse, summary="Re-render with new overlay text")
async def rerender_video(req: RerenderRequest):
    """
    Swap the overlay text and re-render without re-running Gemini.
    Uses the canvas.mp4 already stored in the job's work_dir.
    """
    job = JOBS.get(req.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.get("status") != "done":
        raise HTTPException(status_code=400, detail=f"Job not complete (status={job.get('status')})")

    canvas_path = job.get("canvas_path")
    if not canvas_path or not os.path.exists(canvas_path):
        raise HTTPException(status_code=500, detail="Canvas video missing — please re-upload")

    canvas_w = job.get("canvas_w", 1080)
    canvas_h = job.get("canvas_h", 1920)
    work_dir  = job.get("work_dir", OUTPUT_DIR)

    rerender_filename = f"rerender_{req.job_id}_{uuid.uuid4().hex[:6]}.mp4"
    rerender_path     = os.path.join(OUTPUT_DIR, rerender_filename)

    # Run in thread pool (FFmpeg blocking)
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(
        _pool,
        lambda: render_overlay_text(
            canvas_path, rerender_path,
            req.overlay_text, canvas_w, canvas_h,
        ),
    )

    if not result["success"]:
        raise HTTPException(
            status_code=500,
            detail=f"Re-render failed: {result.get('error', 'unknown')}",
        )

    return RerenderResponse(video_url=f"/api/v2/repurpose/download/{rerender_filename}")


@router.get("/download/{filename}", summary="Serve output video file")
async def download_file(filename: str):
    safe      = os.path.basename(filename)
    file_path = os.path.join(OUTPUT_DIR, safe)
    if not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(
        file_path,
        media_type="video/mp4",
        headers={"Content-Disposition": f'attachment; filename="{safe}"'},
    )
