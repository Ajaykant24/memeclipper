"""Regression test for the fast-seek fix: -ss must come before -i so ffmpeg
does a keyframe seek instead of decoding from the start of the file."""

import video_processor as vp


def test_cut_clip_places_ss_before_i(monkeypatch, tmp_path):
    captured = {}

    class FakeCompletedProcess:
        stderr = ""

    def fake_run(cmd, capture_output=True, text=True):
        captured["cmd"] = cmd
        # Simulate ffmpeg producing the output file.
        output_path = cmd[-1]
        with open(output_path, "wb") as fh:
            fh.write(b"fake")
        return FakeCompletedProcess()

    monkeypatch.setattr(vp.subprocess, "run", fake_run)
    monkeypatch.setattr(vp, "CLIPS_DIR", str(tmp_path))

    result = vp.cut_clip("input.mp4", 5.0, 15.0, "clip123")

    assert result["success"] is True
    cmd = captured["cmd"]
    ss_index = cmd.index("-ss")
    i_index = cmd.index("-i")
    assert ss_index < i_index, f"-ss must precede -i for fast seek, got: {cmd}"
