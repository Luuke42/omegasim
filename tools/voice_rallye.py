#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Synthesizes 28 modular Rallye co-driver voice clips x 2 languages (DE, EN) = 56 OGGs
for offline / Android APK playback under audio/rallye_<key>_<lang>.ogg.

Pipeline:
  1. Windows System.Speech (via tools/tts_render.ps1) renders raw WAVs for Microsoft Hedda (DE)
     and Microsoft Zira (EN) at rate=3 (crisp co-driver pace).
  2. NumPy applies tight silence trim, rally-intercom bandpass (320-3400 Hz), gentle tanh
     saturation, thin background hiss, and subtle key-up click on primary calls only (not mod_*).
  3. Encodes to Vorbis 64 kbps mono .ogg via ffmpeg if available, else via Blender 5.3 mixdown.

Usage:
    python tools/voice_rallye.py [--work-dir <tmp>]
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT = os.path.join(REPO, "audio")
SR = 22050
VOICE_NAME = {"de": "Microsoft Hedda Desktop", "en": "Microsoft Zira Desktop"}
TTS_RATE = 3
BLENDER_EXE = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"

# 28 modular co-driver phrases matching src/60d4-rallye.js vfRallyeSprechText()
PHRASES = {
    # Corners (12)
    "haarnadel_l": {"de": "Haarnadel Links", "en": "Hairpin Left"},
    "haarnadel_r": {"de": "Haarnadel Rechts", "en": "Hairpin Right"},
    "2_l": {"de": "2 Links", "en": "2 Left"},
    "3_l": {"de": "3 Links", "en": "3 Left"},
    "4_l": {"de": "4 Links", "en": "4 Left"},
    "5_l": {"de": "5 Links", "en": "5 Left"},
    "6_l": {"de": "6 Links", "en": "6 Left"},
    "2_r": {"de": "2 Rechts", "en": "2 Right"},
    "3_r": {"de": "3 Rechts", "en": "3 Right"},
    "4_r": {"de": "4 Rechts", "en": "4 Right"},
    "5_r": {"de": "5 Rechts", "en": "5 Right"},
    "6_r": {"de": "6 Rechts", "en": "6 Right"},
    # Modifiers (7) - no radio click so chained playback sounds seamless
    "mod_lang": {"de": "lang", "en": "long"},
    "mod_eng": {"de": "eng", "en": "tight"},
    "mod_machtzu": {"de": "macht zu", "en": "tightens"},
    "mod_machtauf": {"de": "macht auf", "en": "opens"},
    "mod_kuppe": {"de": "über Kuppe", "en": "over crest"},
    "mod_in": {"de": "direkt", "en": "into"},
    "mod_voll": {"de": "voll", "en": "flat"},
    # Crest (1)
    "kuppe_voll": {"de": "Kuppe voll", "en": "Crest flat"},
    # Surfaces (6)
    "belag_asphalt": {"de": "Achtung, Asphalt", "en": "Caution, Asphalt"},
    "belag_schotter": {"de": "Achtung, Schotter", "en": "Caution, Gravel"},
    "belag_erde": {"de": "Achtung, Erde", "en": "Caution, Dirt"},
    "belag_schnee": {"de": "Achtung, Schnee", "en": "Caution, Snow"},
    "belag_eis": {"de": "Achtung, Eis", "en": "Caution, Ice"},
    "belag_matsch": {"de": "Achtung, Matsch", "en": "Caution, Mud"},
    # Weather (2)
    "wetter_regen": {"de": "Regen setzt ein", "en": "Rain starting"},
    "wetter_schnee": {"de": "Schneefall setzt ein", "en": "Snowfall starting"},
}


def read_wav_mono(path):
    with wave.open(path, "rb") as w:
        assert w.getsampwidth() == 2, f"expected 16-bit PCM, got {w.getsampwidth()}"
        sr = w.getframerate()
        raw = w.readframes(w.getnframes())
    x = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
    if w.getnchannels() == 2:
        x = x.reshape(-1, 2).mean(axis=1)
    return x, sr


def write_wav_mono(path, x, sr=SR):
    pcm = np.clip(x * 32767.0, -32768, 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def resample_linear(x, sr_in, sr_out):
    if sr_in == sr_out:
        return x
    n_out = max(1, int(round(len(x) * sr_out / sr_in)))
    t_in = np.linspace(0.0, 1.0, len(x), endpoint=False)
    t_out = np.linspace(0.0, 1.0, n_out, endpoint=False)
    return np.interp(t_out, t_in, x).astype(np.float32)


def trim_silence(x, thresh=0.018, pad_ms=12):
    above = np.where(np.abs(x) > thresh)[0]
    if len(above) == 0:
        return x
    pad = int(pad_ms * 0.001 * SR)
    return x[max(0, int(above[0]) - pad):min(len(x), int(above[-1]) + pad)]


def band_shape(n, sr, lo_hz, hi_hz):
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    hp = (freqs / lo_hz) ** 2 / (1.0 + (freqs / lo_hz) ** 2)
    lp = 1.0 / (1.0 + (freqs / hi_hz) ** 2)
    return (hp * lp).astype(np.float32)


def intercom_filter(x, sr, seed, with_click=True):
    rng = np.random.default_rng(seed)
    x = trim_silence(x)
    # Soft pre-gain + intercom bandpass (320-3400 Hz)
    spec = np.fft.rfft(x)
    spec *= band_shape(len(x), sr, 320.0, 3400.0)
    y = np.fft.irfft(spec, len(x)).astype(np.float32)
    # Peak normalize before gentle saturation
    peak = float(np.max(np.abs(y))) + 1e-9
    y = y / peak * 0.85
    drive = 1.55
    y = (np.tanh(y * drive) / np.tanh(drive)).astype(np.float32)
    # Subtle continuous helmet intercom hiss
    n_spec = np.fft.rfft(rng.uniform(-1.0, 1.0, len(y)).astype(np.float32))
    n_spec *= band_shape(len(y), sr, 420.0, 3200.0)
    hiss = np.fft.irfft(n_spec, len(y)).astype(np.float32)
    hiss = hiss / (float(np.max(np.abs(hiss))) + 1e-9) * 0.009
    y = y + hiss
    # Short fade-in/out to avoid any DC step
    fade = min(len(y) // 8, int(0.008 * sr))
    if fade > 2:
        y[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        y[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    if with_click:
        n_clk = int(0.024 * sr)
        t = np.arange(n_clk, dtype=np.float32) / sr
        clk = (
            np.exp(-t * 2000.0) * (
                np.sin(2.0 * np.pi * 1180.0 * t)
                + 0.45 * np.sin(2.0 * np.pi * 2460.0 * t)
            )
        ).astype(np.float32)
        clk = clk / (float(np.max(np.abs(clk))) + 1e-9) * 0.24
        gap = np.zeros(int(0.014 * sr), dtype=np.float32)
        y = np.concatenate([clk, gap, y])
    # Final peak target (-1.2 dBFS)
    y = y / (float(np.max(np.abs(y))) + 1e-9) * 0.87
    return y


def render_tts(work_dir):
    jobs = []
    for key, texts in PHRASES.items():
        for lang, text in texts.items():
            jobs.append({
                "text": text,
                "voice": VOICE_NAME[lang],
                "rate": TTS_RATE,
                "out": os.path.join(work_dir, f"rallye_{key}_{lang}_raw.wav"),
            })
    jobs_path = os.path.join(work_dir, "jobs.json")
    with open(jobs_path, "w", encoding="utf-8") as f:
        json.dump(jobs, f, ensure_ascii=False, indent=2)
    ps1 = os.path.join(HERE, "tts_render.ps1")
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-JobsFile", jobs_path],
        check=True,
    )
    return jobs


def encode_with_blender(pairs, work_dir):
    manifest = os.path.join(work_dir, "encode_jobs.json")
    helper_py = os.path.join(work_dir, "encode_ogg.py")
    with open(manifest, "w", encoding="utf-8") as f:
        json.dump(pairs, f)
    with open(helper_py, "w", encoding="utf-8") as f:
        f.write(
            "import bpy, json, wave\n"
            f"jobs = json.load(open(r'{manifest}', encoding='utf-8'))\n"
            "sc = bpy.context.scene\n"
            "sc.render.fps = 50\n"
            "for j in jobs:\n"
            "    with wave.open(j['wav'], 'rb') as w:\n"
            "        dur = w.getnframes() / float(w.getframerate())\n"
            "    sc.sequence_editor_clear()\n"
            "    sc.sequence_editor_create()\n"
            "    sc.sequence_editor.strips.new_sound('v', j['wav'], 1, 1)\n"
            "    sc.frame_start = 1\n"
            "    sc.frame_end = max(2, int(dur * 50.0 + 0.99))\n"
            "    bpy.ops.sound.mixdown(filepath=j['ogg'], container='OGG', codec='VORBIS', format='S16', bitrate=64, accuracy=256)\n"
            "print('BLENDER_ENCODED:', len(jobs))\n"
        )
    subprocess.run([BLENDER_EXE, "--background", "--python", helper_py], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work-dir", default="")
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    own_tmp = False
    work_dir = args.work_dir
    if not work_dir:
        work_dir = tempfile.mkdtemp(prefix="rallye_voice_")
        own_tmp = True
    os.makedirs(work_dir, exist_ok=True)

    try:
        print(f"Rendering {len(PHRASES) * 2} TTS clips via Windows System.Speech...")
        render_tts(work_dir)
        encode_pairs = []
        idx = 0
        for key in PHRASES:
            is_mod = key.startswith("mod_")
            for lang in ("de", "en"):
                raw_wav = os.path.join(work_dir, f"rallye_{key}_{lang}_raw.wav")
                proc_wav = os.path.join(work_dir, f"rallye_{key}_{lang}.wav")
                ogg_out = os.path.join(OUT, f"rallye_{key}_{lang}.ogg")
                x, sr_in = read_wav_mono(raw_wav)
                x = resample_linear(x, sr_in, SR)
                y = intercom_filter(x, SR, seed=1000 + idx, with_click=(not is_mod))
                write_wav_mono(proc_wav, y, SR)
                encode_pairs.append({"wav": proc_wav, "ogg": ogg_out})
                idx += 1

        ffmpeg = shutil.which("ffmpeg")
        if ffmpeg:
            print(f"Encoding {len(encode_pairs)} OGGs via ffmpeg...")
            for p in encode_pairs:
                subprocess.run(
                    [ffmpeg, "-y", "-loglevel", "error", "-i", p["wav"],
                     "-ac", "1", "-ar", str(SR), "-c:a", "libvorbis", "-b:a", "64k", p["ogg"]],
                    check=True,
                )
        else:
            print(f"ffmpeg not found; batch-encoding {len(encode_pairs)} OGGs via Blender 5.3 Vorbis mixdown...")
            encode_with_blender(encode_pairs, work_dir)

        bad = []
        sizes = []
        for p in encode_pairs:
            op = p["ogg"]
            if not os.path.isfile(op):
                bad.append((op, "missing"))
                continue
            with open(op, "rb") as f:
                hdr = f.read(4)
            sz = os.path.getsize(op)
            if hdr != b"OggS" or sz < 1000:
                bad.append((op, f"hdr={hdr!r} sz={sz}"))
            sizes.append(sz)
        assert not bad, f"Invalid OGG outputs: {bad[:5]}"
        print(f"OK: {len(encode_pairs)}/56 Rallye OGG files created in {OUT} (min={min(sizes)//1024}KB, max={max(sizes)//1024}KB, total={sum(sizes)//1024}KB)")
    finally:
        if own_tmp and os.path.isdir(work_dir):
            shutil.rmtree(work_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
