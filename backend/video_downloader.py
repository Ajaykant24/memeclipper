import yt_dlp
import os
import uuid
import logging

logger = logging.getLogger(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
COOKIES_FILE = os.path.join(BASE_DIR, "youtube_cookies.txt")

# ── Browser preference order for cookie extraction ───────────────────────────
BROWSERS = ["chrome", "firefox", "edge", "brave", "opera", "vivaldi", "chromium"]


def _base_opts(output_template: str) -> dict:
    """Shared yt-dlp options (format, output, network settings)."""
    return {
        "format": (
            "best[height<=1080][ext=mp4]/"
            "best[height<=1080]/"
            "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/"
            "bestvideo[height<=1080]+bestaudio/"
            "best[height<=1080]/"
            "best"
        ),
        "outtmpl": output_template,
        "merge_output_format": "mp4",
        "noplaylist": True,
        "continuedl": True,
        "quiet": True,
        "no_warnings": True,
        "socket_timeout": 30,
        "retries": 10,
        "fragment_retries": 10,
        "file_access_retries": 5,
        "extractor_retries": 5,
        "concurrent_fragment_downloads": 4,
        "http_chunk_size": 10485760,
        "format_sort": ["+res", "+size", "ext:mp4:m4a"],
        # Realistic browser user-agent
        "http_headers": {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
        },
    }


def _try_download(ydl_opts: dict, url: str, final_path: str, video_id: str) -> dict | None:
    """
    Attempt a single yt-dlp download with the given options.
    Returns a result dict on success, or None on failure.
    """
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            downloaded = ydl.prepare_filename(info)

            # Normalise to .mp4
            if not downloaded.endswith(".mp4"):
                base, _ = os.path.splitext(downloaded)
                mp4_candidate = base + ".mp4"
                if os.path.exists(mp4_candidate):
                    downloaded = mp4_candidate
                elif os.path.exists(downloaded):
                    os.rename(downloaded, final_path)
                    downloaded = final_path

            if downloaded != final_path and os.path.exists(downloaded):
                os.rename(downloaded, final_path)

            return {
                "success":    True,
                "video_id":   video_id,
                "file_path":  final_path,
                "title":      info.get("title", "Unknown"),
                "duration":   info.get("duration", 0),
                "resolution": f"{info.get('width', '?')}x{info.get('height', '?')}",
                "uploader":   info.get("uploader", ""),
                "platform":   info.get("extractor_key", ""),
            }
    except Exception:
        return None


def download_video(url: str) -> dict:
    video_id = str(uuid.uuid4())[:8]
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    output_template = os.path.join(UPLOAD_DIR, f"{video_id}.%(ext)s")
    final_path = os.path.join(UPLOAD_DIR, f"{video_id}.mp4")

    last_error: str = "Unknown error"

    # ── Strategy 1: Use saved cookies file (if it exists) ────────────────────
    if os.path.exists(COOKIES_FILE):
        logger.info("Trying with saved cookies file …")
        opts = {**_base_opts(output_template), "cookiefile": COOKIES_FILE}
        result = _try_download(opts, url, final_path, video_id)
        if result:
            return result

    # ── Strategy 2: Extract cookies live from each installed browser ─────────
    for browser in BROWSERS:
        logger.info("Trying browser cookies from %s …", browser)
        opts = {**_base_opts(output_template), "cookiesfrombrowser": (browser,)}
        result = _try_download(opts, url, final_path, video_id)
        if result:
            # Persist cookies for future use so we skip live extraction next time
            _export_cookies(url, browser, COOKIES_FILE)
            return result

    # ── Strategy 3: Browser impersonation (no cookies needed) ────────────────
    for client in ("chrome", "safari", "firefox"):
        logger.info("Trying impersonation as %s …", client)
        opts = {
            **_base_opts(output_template),
            "extractor_args": {"youtube": {"player_client": ["web"]}},
        }
        # yt-dlp ≥ 2024.03 supports the impersonate option
        if hasattr(yt_dlp, "utils") and hasattr(yt_dlp.utils, "ImpersonateTarget"):
            try:
                opts["impersonate"] = yt_dlp.utils.ImpersonateTarget(client)
            except Exception:
                pass
        result = _try_download(opts, url, final_path, video_id)
        if result:
            return result

    # ── Strategy 4: Use web_embedded / tv player client ──────────────────────
    for player_client in (["web_embedded"], ["tv_embedded"], ["web_creator"]):
        logger.info("Trying player client %s …", player_client)
        opts = {
            **_base_opts(output_template),
            "extractor_args": {"youtube": {"player_client": player_client}},
        }
        result = _try_download(opts, url, final_path, video_id)
        if result:
            return result

    # ── Strategy 5: Plain download (no auth) ─────────────────────────────────
    logger.info("Trying plain download (no auth) …")
    try:
        with yt_dlp.YoutubeDL(_base_opts(output_template)) as ydl:
            info = ydl.extract_info(url, download=True)
            downloaded = ydl.prepare_filename(info)

            if not downloaded.endswith(".mp4"):
                base, _ = os.path.splitext(downloaded)
                mp4_candidate = base + ".mp4"
                if os.path.exists(mp4_candidate):
                    downloaded = mp4_candidate
                elif os.path.exists(downloaded):
                    os.rename(downloaded, final_path)
                    downloaded = final_path

            if downloaded != final_path and os.path.exists(downloaded):
                os.rename(downloaded, final_path)

            return {
                "success":    True,
                "video_id":   video_id,
                "file_path":  final_path,
                "title":      info.get("title", "Unknown"),
                "duration":   info.get("duration", 0),
                "resolution": f"{info.get('width', '?')}x{info.get('height', '?')}",
                "uploader":   info.get("uploader", ""),
                "platform":   info.get("extractor_key", ""),
            }
    except yt_dlp.utils.DownloadError as e:
        last_error = str(e)
    except Exception as e:
        last_error = str(e)

    return {
        "success": False,
        "error": (
            f"Download failed: {last_error}\n\n"
            "💡 Fix: Place a 'youtube_cookies.txt' (Netscape format) exported from your "
            "browser into the backend folder, or ensure Chrome/Firefox is installed and "
            "logged into YouTube."
        ),
    }


def _export_cookies(url: str, browser: str, dest: str) -> None:
    """
    Export cookies from `browser` to a Netscape cookies.txt file silently.
    Errors are swallowed — this is a best-effort optimisation.
    """
    try:
        opts = {
            "cookiesfrombrowser": (browser,),
            "cookiefile": dest,
            "quiet": True,
            "simulate": True,  # don't actually download
            "skip_download": True,
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            ydl.extract_info(url, download=False)
        logger.info("Cookies exported from %s → %s", browser, dest)
    except Exception as exc:
        logger.debug("Cookie export failed (%s): %s", browser, exc)
