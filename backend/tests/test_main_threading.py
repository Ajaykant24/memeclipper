"""Regression test for the duplicate-job bug: _start_processing_thread must
register its worker in processing_threads (it didn't before the fix), or
_is_job_active() permanently returns False and a page refresh/retry can spawn
a second concurrent run_processing thread racing on the same output files."""

import threading
import time

import main


def test_start_processing_thread_registers_worker_and_blocks_duplicates(monkeypatch):
    release = threading.Event()
    started = threading.Event()

    def fake_run_processing(video_id):
        started.set()
        release.wait(timeout=5)
        main.processing_threads.pop(video_id, None)

    monkeypatch.setattr(main, "run_processing", fake_run_processing)
    video_id = "test-video-thread-registration"
    main.processing_threads.pop(video_id, None)

    try:
        main._start_processing_thread(video_id)
        assert started.wait(timeout=2), "worker thread never started"

        # The bug: _is_job_active() always returned False because the
        # worker thread was never stored in processing_threads.
        assert main._is_job_active(video_id) is True

        # A second call while the first is still running must be a no-op —
        # it must NOT spawn a second concurrent run_processing thread.
        threads_before = threading.active_count()
        main._start_processing_thread(video_id)
        time.sleep(0.05)
        assert threading.active_count() == threads_before
    finally:
        release.set()
        time.sleep(0.1)
        main.processing_threads.pop(video_id, None)


def test_is_job_active_false_after_thread_completes(monkeypatch):
    def fake_run_processing(video_id):
        pass

    monkeypatch.setattr(main, "run_processing", fake_run_processing)
    video_id = "test-video-thread-completion"
    main.processing_threads.pop(video_id, None)

    main._start_processing_thread(video_id)
    thread = main.processing_threads.get(video_id)
    assert thread is not None
    thread.join(timeout=2)
    time.sleep(0.05)

    assert main._is_job_active(video_id) is False
