import subprocess
import os
import json
import tempfile
import uuid
import re
import base64

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CLIPS_DIR = os.path.join(BASE_DIR, "clips")
STAGE_W = 405
STAGE_H = 720
EXPORT_H = 1920
TEXT_GAP = 10
TEXT_LINE_H = 22
TEXT_BLOCK_H = TEXT_LINE_H * 3
VIDEO_BELOW_CTR = 39
TEXT_LINE_LIMIT = 32
TEXT_MAX_LINES = 3

def get_video_info(file_path: str) -> dict:
    try:
        cmd = [
            "ffprobe", "-v", "quiet", "-print_format", "json",
            "-show_streams", "-show_format", file_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        info = json.loads(result.stdout)

        width = height = duration = 0
        for stream in info.get("streams", []):
            if stream.get("codec_type") == "video":
                width = stream.get("width", 0)
                height = stream.get("height", 0)
                duration = float(info.get("format", {}).get("duration", 0))

        return {"width": width, "height": height, "duration": duration}
    except Exception:
        return {"width": 0, "height": 0, "duration": 0}


def cut_clip(input_path: str, start: float, end: float, clip_id: str) -> dict:
    try:
        os.makedirs(CLIPS_DIR, exist_ok=True)
        output_path = os.path.join(CLIPS_DIR, f"{clip_id}.mp4")
        start = max(0.0, round(float(start), 3))
        end = max(start + 0.25, round(float(end), 3))
        duration = round(end - start, 3)

        cmd = [
            "ffmpeg",
            "-i", input_path,
            "-ss", str(start),
            "-t", str(duration),
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "23",
            "-c:a", "aac",
            "-b:a", "128k",
            "-avoid_negative_ts", "make_zero",
            "-movflags", "+faststart",
            "-y", output_path
        ]

        result = subprocess.run(cmd, capture_output=True, text=True)

        if os.path.exists(output_path):
            return {"success": True, "clip_path": output_path, "clip_id": clip_id}
        else:
            return {"success": False, "error": result.stderr}

    except Exception as e:
        return {"success": False, "error": str(e)}


def generate_thumbnail(clip_path: str, clip_id: str) -> str:
    try:
        thumb_path = os.path.join(CLIPS_DIR, f"{clip_id}_thumb.jpg")
        cmd = [
            "ffmpeg", "-i", clip_path,
            "-ss", "00:00:01",
            "-vframes", "1",
            "-q:v", "2",
            "-y", thumb_path
        ]
        subprocess.run(cmd, capture_output=True)
        return thumb_path if os.path.exists(thumb_path) else ""
    except Exception:
        return ""


def _round_int(value: float) -> int:
    return int(round(float(value)))


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(value, high))


def _get_preview_box(label: str) -> dict:
    ratios = {
        "3:2": (3, 2),
        "9:16": (9, 16),
        "2:3": (2, 3),
        "3:4": (3, 4),
        "16:9": (16, 9),
        "1:1": (1, 1),
        "4:5": (4, 5),
        "4:3": (4, 3),
        "21:9": (21, 9),
    }
    w, h = ratios.get(label or "3:2", (3, 2))
    if label == "9:16":
        return {"l": 0, "t": 0, "w": STAGE_W, "h": STAGE_H}
    scale = min((STAGE_W * 0.9) / w, (STAGE_H * 0.78) / h)
    box_w = w * scale
    box_h = h * scale
    return {
        "l": (STAGE_W - box_w) / 2,
        "t": (STAGE_H - box_h) / 2 + VIDEO_BELOW_CTR,
        "w": box_w,
        "h": box_h,
    }


def _default_text_pos(pb: dict) -> dict:
    text_y = max(7, pb["t"] - TEXT_BLOCK_H - TEXT_GAP + 20)
    return {"x": pb["l"], "y": text_y, "w": pb["w"]}


def _make_even(value: int) -> int:
    return value if value % 2 == 0 else value + 1


def _scaled(value: float, scale: float) -> int:
    return _round_int(float(value) * scale)


def _wrap_text(text: str) -> list[str]:
    words = str(text or "").replace("\n", " ").split()
    if not words:
        return []

    lines = []
    current = ""
    for index, word in enumerate(words):
        current = f"{current} {word}".strip() if current else word

        if len(lines) == TEXT_MAX_LINES - 1:
            remainder = " ".join([current, *words[index + 1:]]).strip()
            if remainder:
                lines.append(remainder)
            return lines

        if len(current) >= TEXT_LINE_LIMIT:
            lines.append(current)
            current = ""

    if current:
        lines.append(current)
    return lines


def _escape_drawtext(text: str) -> str:
    # FFmpeg drawtext is fragile with ASCII apostrophes inside single-quoted
    # filter values. Use the typographic equivalent to preserve readability.
    text = str(text).replace("'", "\u2019")
    return (
        text
        .replace("\\", "\\\\")
        .replace(":", r"\:")
        .replace("%", r"\%")
        .replace(",", r"\,")
        .replace("[", r"\[")
        .replace("]", r"\]")
    )


def _contains_emoji(text: str) -> bool:
    for char in str(text or ""):
        code = ord(char)
        if (
            0x1F000 <= code <= 0x1FAFF
            or 0x2600 <= code <= 0x27BF
            or 0xFE00 <= code <= 0xFE0F
        ):
            return True
    return False


def _resolve_emoji_font() -> str:
    candidates = [
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "seguiemj.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "seguisym.ttf"),
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return ""


def _resolve_drawtext_font() -> str:
    candidates = [
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "arialbd.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "segoeuib.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "arial.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "segoeui.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "calibrib.ttf"),
        os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts", "calibri.ttf"),
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return ""


def _font_for_text(text: str, default_font: str, emoji_font: str) -> str:
    if emoji_font and _contains_emoji(text):
        return emoji_font
    return default_font


def _write_overlay_image(data_url: str) -> str:
    if not data_url:
        return ""
    try:
        payload = str(data_url)
        if "," in payload:
            payload = payload.split(",", 1)[1]
        image_bytes = base64.b64decode(payload)
        if not image_bytes:
            return ""
        path = os.path.join(tempfile.gettempdir(), f"memeclipper_overlay_{uuid.uuid4().hex[:10]}.png")
        with open(path, "wb") as file:
            file.write(image_bytes)
        return path
    except Exception:
        return ""


def _generate_caption_filters(t_res: dict, style: str, export_scale: float, pb: dict, current_label: str, font_path: str) -> tuple[list[str], str]:
    words = t_res.get("words", [])
    segments = t_res.get("segments", [])
    if not words and not segments:
        return [], current_label

    groups = []
    if style == "1_word":
        groups = [{"text": w["word"].strip(), "start": w["start"], "end": w["end"]} for w in words if w["word"].strip()]
    elif style == "2_words":
        for i in range(0, len(words), 2):
            w1 = words[i]
            if i + 1 < len(words):
                w2 = words[i+1]
                groups.append({"text": (w1["word"].strip() + " " + w2["word"].strip()).strip(), "start": w1["start"], "end": w2["end"]})
            else:
                groups.append({"text": w1["word"].strip(), "start": w1["start"], "end": w1["end"]})
    else:
        for s in segments:
            groups.append({"text": s["text"].strip(), "start": s["start"], "end": s["end"]})

    filters = []
    
    # CapCut style: Center horizontally, near the bottom of the video box
    # Video box is pb. Let's use pb scaled
    cap_y = pb["t"] + (pb["h"] * 0.8) # 80% down the video
    cap_y_scaled = _scaled(cap_y, export_scale)
    cap_font_size = max(36, _scaled(32, export_scale))

    label_idx = 0
    for g in groups:
        text = g["text"]
        if not text: continue
        escaped = _escape_drawtext(text)
        start = max(0.0, float(g["start"]))
        end = float(g["end"])
        if end <= start: end = start + 0.5
        
        # Make the words pop like CapCut
        draw = (
            f"{current_label}drawtext=text='{escaped}':"
            f"x=(w-text_w)/2:y={cap_y_scaled}:"
            f"fontsize={cap_font_size}:fontcolor=white:"
            f"shadowx={max(3, _scaled(2, export_scale))}:"
            f"shadowy={max(3, _scaled(2, export_scale))}:"
            f"shadowcolor=black@0.9:"
            f"borderw={max(2, _scaled(2, export_scale))}:bordercolor=black:"
            f"enable='between(t,{start},{end})'"
        )
        if font_path:
            draw += f":fontfile='{_escape_drawtext(font_path)}'"
            
        next_label = f"[cap{label_idx}]"
        filters.append(f"{draw}{next_label}")
        current_label = next_label
        label_idx += 1

    return filters, current_label

def render_editor_preview(clip_path: str, settings: dict) -> dict:
    try:
        os.makedirs(CLIPS_DIR, exist_ok=True)
        output_id = f"rendered_{uuid.uuid4().hex[:10]}"
        output_path = os.path.join(CLIPS_DIR, f"{output_id}.mp4")

        ratio = settings.get("ratio", "3:2")
        bg_type = settings.get("bg_type", "black")
        bg_custom_color = str(settings.get("bg_custom_color", "#1a0a00") or "#1a0a00")
        blur_strength = float(settings.get("blur_strength", 40) or 40)
        custom_text = str(settings.get("custom_text", "") or "")
        text_hidden = bool(settings.get("text_hidden", False))
        text_align = str(settings.get("text_align", "center") or "center")
        text_style = str(settings.get("text_style", "plain") or "plain")
        text_color = str(settings.get("text_color", "#ffffff") or "#ffffff")
        font_size = _round_int(settings.get("font_size", 17) or 17)
        vtx = settings.get("video_transform") or {}
        ttx = settings.get("text_transform") or {}
        enable_captions = bool(settings.get("enable_captions", False))
        caption_style = str(settings.get("caption_style", "1_word") or "1_word")
        overlay_image = str(settings.get("overlay_image", "") or "")

        info = get_video_info(clip_path)
        duration = max(0.25, float(info.get("duration", 0.0) or 0.0))

        pb = _get_preview_box(ratio)
        if all(vtx.get(key) is not None for key in ("x", "y", "w", "h")):
            vw = _clamp(float(vtx.get("w") or pb["w"]), 80, STAGE_W)
            vh = _clamp(float(vtx.get("h") or pb["h"]), 80, STAGE_H)
            vl = _clamp(float(vtx.get("x") or 0.0), -vw + 30, STAGE_W - 30)
            vt = _clamp(float(vtx.get("y") or 0.0), -vh + 30, STAGE_H - 30)
        else:
            video_scale = float(vtx.get("scale", 1.0) or 1.0)
            vw = _clamp(pb["w"] * video_scale, 80, STAGE_W)
            vh = _clamp(pb["h"] * video_scale, 80, STAGE_H)
            vl = pb["l"] + float(vtx.get("ox", 0.0) or 0.0)
            vt = pb["t"] + float(vtx.get("oy", 0.0) or 0.0)

        default_text = _default_text_pos(pb)
        text_x = float(ttx.get("x", default_text["x"]) or default_text["x"])
        text_y = float(ttx.get("y", default_text["y"]) or default_text["y"])
        text_w = float(ttx.get("w", default_text["w"]) or default_text["w"])

        export_scale = EXPORT_H / STAGE_H
        bg_hex = bg_custom_color if bg_type == "custom" else ("#ffffff" if bg_type == "white" else "#0f1116")
        canvas_w = _make_even(_scaled(STAGE_W, export_scale))
        canvas_h = _make_even(EXPORT_H)
        export_vw = _make_even(_scaled(vw, export_scale))
        export_vh = _make_even(_scaled(vh, export_scale))
        export_vl = _scaled(vl, export_scale)
        export_vt = _scaled(vt, export_scale)
        export_text_x = _scaled(text_x, export_scale)
        export_text_y = _scaled(text_y, export_scale)
        export_text_w = _scaled(text_w, export_scale)
        export_font_size = max(24, _scaled(font_size, export_scale))
        font_path = _resolve_drawtext_font()
        emoji_font_path = _resolve_emoji_font()
        overlay_image_path = _write_overlay_image(overlay_image) if not text_hidden else ""
        cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]

        if bg_type == "blur":
            cmd.extend(["-i", clip_path, "-i", clip_path])
            background_input = "[0:v]"
            foreground_input = "[1:v]"
        else:
            color_spec = f"color=c={bg_hex}:s={canvas_w}x{canvas_h}:d={duration}"
            cmd.extend(["-f", "lavfi", "-i", color_spec, "-i", clip_path])
            background_input = "[0:v]"
            foreground_input = "[1:v]"
        if overlay_image_path:
            cmd.extend(["-i", overlay_image_path])

        filters = []
        if bg_type == "blur":
            blur_px = max(1, _round_int(((blur_strength / 100.0) ** 2) * 24))
            filters.append(
                f"{background_input}scale={canvas_w}:{canvas_h}:force_original_aspect_ratio=increase,"
                f"crop={canvas_w}:{canvas_h},boxblur={blur_px}:1,eq=brightness=-0.04:saturation=1.12[bg]"
            )
        else:
            filters.append(f"{background_input}format=yuv420p[bg]")

        filters.append(
            f"{foreground_input}scale={export_vw}:{export_vh}:force_original_aspect_ratio=increase,"
            f"crop={export_vw}:{export_vh}[fg]"
        )
        filters.append(f"[bg][fg]overlay={export_vl}:{export_vt}[composite0]")

        current_label = "[composite0]"
        if overlay_image_path:
            filters.append(f"[2:v]format=rgba[overlay_text]")
            filters.append(f"{current_label}[overlay_text]overlay=0:0[composite_text]")
            current_label = "[composite_text]"
        elif not text_hidden:
            lines = _wrap_text(custom_text)
            if lines:
                line_step = _round_int(export_font_size * 1.43)
                text_color_clean = text_color.lstrip("#") or "ffffff"
                for idx, line in enumerate(lines):
                    escaped = _escape_drawtext(line)
                    next_label = f"[composite{idx + 1}]"
                    if text_align == "left":
                        x_expr = str(export_text_x)
                    elif text_align == "right":
                        x_expr = f"{export_text_x + export_text_w}-text_w"
                    else:
                        x_expr = f"{export_text_x}+({export_text_w}-text_w)/2"
                    draw = (
                        f"{current_label}drawtext=text='{escaped}':"
                        f"x={x_expr}:y={export_text_y + (idx * line_step)}:"
                        f"fontsize={export_font_size}:fontcolor=#{text_color_clean}:"
                        f"line_spacing={max(8, _scaled(6, export_scale))}:"
                        f"shadowx={max(3, _scaled(2, export_scale))}:"
                        f"shadowy={max(3, _scaled(2, export_scale))}:"
                        f"shadowcolor=black@0.96:borderw={max(1, _scaled(1.2, export_scale))}:bordercolor=black@0.78"
                    )
                    line_font_path = _font_for_text(line, font_path, emoji_font_path)
                    if line_font_path:
                        draw += f":fontfile='{_escape_drawtext(line_font_path)}'"
                    if text_style == "box":
                        draw += f":box=1:boxcolor=black@0.75:boxborderw={max(12, _scaled(10, export_scale))}"
                    filters.append(f"{draw}{next_label}")
                    current_label = next_label

        if enable_captions:
            from transcriber import transcribe_video
            t_res = transcribe_video(clip_path)
            if t_res.get("success"):
                cap_filters, current_label = _generate_caption_filters(
                    t_res, caption_style, export_scale, pb, current_label, font_path
                )
                filters.extend(cap_filters)

        cmd.extend([
            "-filter_complex", ";".join(filters),
            "-map", current_label,
            "-map", "1:a?",
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "17",
            "-c:a", "aac",
            "-b:a", "192k",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            output_path,
        ])

        result = subprocess.run(cmd, capture_output=True, text=True)
        if overlay_image_path and os.path.exists(overlay_image_path):
            try:
                os.remove(overlay_image_path)
            except Exception:
                pass
        if result.returncode != 0 or not os.path.exists(output_path) or os.path.getsize(output_path) <= 0:
            return {"success": False, "error": result.stderr or "Failed to render preview export."}
        return {"success": True, "output_path": output_path, "output_id": output_id}
    except Exception as exc:
        return {"success": False, "error": str(exc)}


def apply_visual_transform(input_path: str, output_path: str) -> bool:
    """Slightly transforms video visuals to avoid platform duplicate detection."""
    try:
        cmd = [
            "ffmpeg", "-i", input_path,
            "-vf", "scale=iw:ih,eq=brightness=0.01:contrast=1.01:saturation=1.02",
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k",
            "-y", output_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        return os.path.exists(output_path)
    except Exception:
        return False


def apply_audio_transform(input_path: str, output_path: str) -> bool:
    """Slightly shifts audio pitch to avoid platform duplicate detection."""
    try:
        cmd = [
            "ffmpeg", "-i", input_path,
            "-af", "asetrate=44100*1.01,aresample=44100",
            "-c:v", "copy",
            "-y", output_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        return os.path.exists(output_path)
    except Exception:
        return False
