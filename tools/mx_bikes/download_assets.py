#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Download CC BY 4.0 Sketchfab MX bikes + rigged Sketchfab rider for OmegaSim MX 3-Pack.

Reads the Sketchfab API token IN MEMORY ONLY from C:\\Users\\roese\\Documents\\luuke_access.txt.
NEVER prints or logs the token.
"""
import json
import os
import re
import sys
import urllib.request
import urllib.error
import zipfile

SCRATCH_ROOT = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\mx_build\raw"
)
TOKEN_FILE = r"C:\Users\roese\Documents\luuke_access.txt"

MODELS = {
    "mx450f":   "c80f0e732e844580af412958c9d67315",  # Honda CRF 450
    "mx450sx":  "eed38ea57cef4f96835ca13397823417",  # KTM 450 SX-F 2026
    "mx125_2t": "b20fbe158e134f059f28be8f3af93fb6",  # Yamaha YZ125 2024
    "rider":    "e4e97df9865d466c8359fbb23e757308",  # race driver (asset_for_games)
}


def _read_sketchfab_token():
    with open(TOKEN_FILE, "r", encoding="utf-8", errors="ignore") as f:
        lines = [ln.strip() for ln in f if ln.strip()]
    # Sketchfab Personal API tokens are 32-char hex strings
    for ln in lines:
        if re.fullmatch(r"[0-9a-fA-F]{32}", ln):
            return ln
    for ln in lines:
        m = re.search(r"([0-9a-fA-F]{32})", ln)
        if m and "sketchfab" in ln.lower():
            return m.group(1)
    raise RuntimeError("Could not locate 32-char Sketchfab token in access file.")


def _api_json(url, token):
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Token {token}",
            "User-Agent": "OmegaSim-MX-Builder/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _download_file(url, dst_path):
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "OmegaSim-MX-Builder/1.0"})
    with urllib.request.urlopen(req, timeout=180) as resp, open(dst_path, "wb") as out:
        while True:
            chunk = resp.read(262144)
            if not chunk:
                break
            out.write(chunk)
    return os.path.getsize(dst_path)


def _find_model_file(folder):
    for root, _dirs, files in os.walk(folder):
        for fn in files:
            low = fn.lower()
            if low.endswith(".glb"):
                return os.path.join(root, fn)
    for root, _dirs, files in os.walk(folder):
        for fn in files:
            low = fn.lower()
            if low.endswith(".gltf"):
                return os.path.join(root, fn)
    return None


def main():
    token = _read_sketchfab_token()
    os.makedirs(SCRATCH_ROOT, exist_ok=True)
    summary = {}

    for key, uid in MODELS.items():
        mdir = os.path.join(SCRATCH_ROOT, key)
        os.makedirs(mdir, exist_ok=True)
        meta_path = os.path.join(mdir, "meta.json")
        thumb_path = os.path.join(mdir, "ref_thumb.jpg")

        print(f"[{key}] Fetching metadata for {uid}...")
        info = _api_json(f"https://api.sketchfab.com/v3/models/{uid}", token)
        user = info.get("user") or {}
        lic = info.get("license") or {}
        meta_clean = {
            "key": key,
            "uid": uid,
            "name": info.get("name", ""),
            "author_display": user.get("displayName", ""),
            "author_username": user.get("username", ""),
            "viewerUrl": info.get("viewerUrl", f"https://sketchfab.com/3d-models/{uid}"),
            "license_slug": lic.get("slug", ""),
            "license_label": lic.get("label", ""),
            "vertexCount": info.get("vertexCount", 0),
            "faceCount": info.get("faceCount", 0),
            "isDownloadable": info.get("isDownloadable", False),
        }
        with open(meta_path, "w", encoding="utf-8", newline="\n") as f:
            json.dump(meta_clean, f, ensure_ascii=False, indent=2)
        print(
            f"  Title={meta_clean['name']!r} | Author={meta_clean['author_display']!r} "
            f"({meta_clean['author_username']}) | License={meta_clean['license_label']!r} "
            f"| Faces={meta_clean['faceCount']}"
        )

        # Download reference thumbnail (prefer ~1024px wide)
        thumbs = (info.get("thumbnails") or {}).get("images") or []
        if thumbs and not os.path.isfile(thumb_path):
            thumbs_sorted = sorted(thumbs, key=lambda x: abs((x.get("width") or 0) - 1024))
            turl = thumbs_sorted[0].get("url")
            if turl:
                tb = _download_file(turl, thumb_path)
                print(f"  Thumbnail -> {thumb_path} ({tb // 1024} KB)")

        # Check if already extracted
        existing_model = _find_model_file(mdir)
        if existing_model:
            print(f"  Already present: {existing_model}")
            summary[key] = {"meta": meta_clean, "model_path": existing_model, "thumb": thumb_path}
            continue

        print(f"  Requesting Sketchfab download URL...")
        dl = _api_json(f"https://api.sketchfab.com/v3/models/{uid}/download", token)
        # Prefer glb, fallback to gltf zip
        if "glb" in dl and dl["glb"].get("url"):
            glb_path = os.path.join(mdir, f"{key}.glb")
            sz = _download_file(dl["glb"]["url"], glb_path)
            print(f"  Downloaded GLB -> {glb_path} ({sz / 1e6:.2f} MB)")
            model_path = glb_path
        elif "gltf" in dl and dl["gltf"].get("url"):
            zip_path = os.path.join(mdir, f"{key}_gltf.zip")
            sz = _download_file(dl["gltf"]["url"], zip_path)
            print(f"  Downloaded GLTF ZIP -> {zip_path} ({sz / 1e6:.2f} MB)")
            extract_dir = os.path.join(mdir, "gltf")
            os.makedirs(extract_dir, exist_ok=True)
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(extract_dir)
            model_path = _find_model_file(extract_dir)
            print(f"  Extracted -> {model_path}")
        else:
            raise RuntimeError(f"No glb/gltf download format returned for {key} ({uid}): keys={list(dl.keys())}")

        summary[key] = {"meta": meta_clean, "model_path": model_path, "thumb": thumb_path}

    with open(os.path.join(SCRATCH_ROOT, "download_summary.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)
    print("ALL DOWNLOADS COMPLETE!")


if __name__ == "__main__":
    main()
