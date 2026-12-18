#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gemeinsame Hilfsfunktionen fuer Blender-Cycles-Baking und WebP-Export in OmegaSim.

Wird von den Phasen-Skripten unter tools/blender/ genutzt.
"""
import os
import bpy
import numpy as np
from PIL import Image


def setup_cycles(scene=None, samples=64, use_denoise=True, prefer_gpu=True):
    """Konfiguriert Cycles mit GPU (OPTIX/CUDA falls verfuegbar) oder CPU-Fallback."""
    scene = scene or bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 2
    scene.cycles.transparent_max_bounces = 8
    scene.cycles.use_denoising = use_denoise

    device_used = 'CPU'
    if prefer_gpu:
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            for backend in ('CUDA', 'OPTIX'):
                try:
                    prefs.compute_device_type = backend
                    prefs.refresh_devices()
                    gpu_found = False
                    for dev in prefs.devices:
                        if dev.type == backend:
                            dev.use = True
                            gpu_found = True
                        else:
                            dev.use = False
                    if gpu_found:
                        scene.cycles.device = 'GPU'
                        device_used = f'GPU ({backend})'
                        break
                except Exception:
                    continue
        except Exception:
            pass
    if device_used == 'CPU':
        scene.cycles.device = 'CPU'
    if use_denoise:
        try:
            scene.cycles.denoiser = 'OPENIMAGEDENOISE'
        except Exception:
            pass
    return device_used


def blender_image_to_pil(bl_img):
    """Liest ein Blender-Image (float RGBA, unten-nach-oben) als PIL Image (uint8 RGBA, oben-nach-unten)."""
    w, h = bl_img.size[0], bl_img.size[1]
    pix = np.empty(w * h * 4, dtype=np.float32)
    bl_img.pixels.foreach_get(pix)
    arr = pix.reshape((h, w, 4))[::-1, :, :]
    arr_u8 = np.clip(np.round(arr * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(arr_u8, 'RGBA')


def save_webp(pil_img, path, quality=85, alpha=False, max_size=None):
    """Speichert ein PIL-Bild als kompakte WebP-Datei."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    im = pil_img
    if max_size is not None and max(im.size) > max_size:
        s = max_size / float(max(im.size))
        nw = max(1, int(round(im.size[0] * s)))
        nh = max(1, int(round(im.size[1] * s)))
        im = im.resize((nw, nh), Image.LANCZOS)
    if alpha:
        im.convert('RGBA').save(path, 'WEBP', quality=quality, method=6)
    else:
        im.convert('RGB').save(path, 'WEBP', quality=quality, method=6)
    return os.path.getsize(path)


def clear_scene():
    """Leert die aktuelle Blender-Szene vollstaendig."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def repo_root():
    """Gibt das Wurzelverzeichnis des OmegaSim-Repos zurueck."""
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.abspath(os.path.join(here, '..', '..'))
