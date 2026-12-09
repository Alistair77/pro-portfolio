"""Makes the hero portrait's turning head (jj/portrait3d.js) from views of the same portrait.

  python tools/portrait-views.py <folder of view PNGs>

The views are 1536x1024 cutouts like assets/me/portrait.webp, same framing, only the head moved.
Writes assets/me/views/: the turned views as webp, the eyes-shut crop, and flow.png, the motion of
every pixel between neighbouring views, which the page uses to morph from one to the next.
Prints the constants for jj/portrait3d.js (how far each view is turned, measured from the face).

Needs: mediapipe 0.10.18 (python 3.12), numpy<2, opencv-python-headless<4.11, scipy, pillow.
"""
import json, sys
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/me/views"
W, H = 1536, 1024
FW, FH = 192, 128  # flow grid: the fields are smooth, the page samples them with linear filtering
RANGE = 256  # flow is stored in ±256 px at 1/8 px: 12 bits a component
# The views in use, by file name; the pitch and blink views only lend their motion (and the eyes).
NAMES = {"left": "04_head_left_30deg.png", "left-near": "01_head_right_15deg.png",  # 01 turns left too, less far
         "right": "02_head_right_30deg.png", "up": "05_chin_raised_10deg.png",
         "down": "06_chin_lowered_10deg.png", "shut": "07_eyes_closed.png"}
# Fields in flow.png, 3 to a row (4 rows): [from, to]. "front" is assets/me/portrait.webp.
FIELDS = [("front", "left-near"), ("left-near", "front"), ("left-near", "left"),
          ("left", "left-near"), ("front", "right"), ("right", "front"),
          ("front", "up"), ("front", "down"), ("front", "shut"), ("up", "front")]
SHUT_BOX = (600, 400, 984, 528)  # the eyes, in photo px: all the eyes-shut view gives

fm = mp.solutions.face_mesh.FaceMesh(static_image_mode=True, refine_landmarks=True, max_num_faces=1)
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
        148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
EDGE = np.array([[x, H] for x in np.linspace(0, W, 13)] + [[0, y] for y in np.linspace(0, H, 7)]
                + [[W, y] for y in np.linspace(0, H, 7)], np.float32)


def rgb8(a):
    return ((a[..., :3] * a[..., 3:] + 0.5 * (1 - a[..., 3:])) * 255).astype(np.uint8)


def marks(a):
    found = fm.process(rgb8(a)).multi_face_landmarks
    if not found:
        sys.exit("no face found in a view")
    return np.array([[p.x * W, p.y * H] for p in found[0].landmark], np.float32)


def remap(img, f):
    xs, ys = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    return cv2.remap(img, xs + f[..., 0], ys + f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)


def flow(a, b, pa, pb):
    """For each pixel of a, the offset to the same point in b: a smooth field from the face
    landmarks (the frame's edges and the shoulders hold still), refined by optical flow."""
    idx = np.unique(np.r_[np.arange(0, 468, 3), OVAL])
    src = np.concatenate([pa[idx], EDGE])
    d = np.concatenate([pb[idx] - pa[idx], np.zeros_like(EDGE)])
    gx, gy = np.meshgrid(np.linspace(0, W, 97), np.linspace(0, H, 65))
    g = RBFInterpolator(src, d, kernel="thin_plate_spline", smoothing=2)(np.stack([gx.ravel(), gy.ravel()], 1))
    g = cv2.resize(g.reshape(65, 97, 2).astype(np.float32), (W, H))
    small = lambda x: cv2.cvtColor(cv2.resize(rgb8(x), (768, 512)), cv2.COLOR_RGB2GRAY)
    return g + cv2.resize(dis.calc(small(a), small(remap(b, g)), None), (W, H)) * 2


def pack(f):
    """Flow field to RGB: 12 bits for x and for y; red and green are their high bytes, blue the low nibbles."""
    q = np.clip(np.round((cv2.GaussianBlur(cv2.resize(f, (FW, FH), interpolation=cv2.INTER_AREA), (0, 0), 0.8) + RANGE) * 8), 0, 4095).astype(np.uint16)
    x, y = q[..., 0], q[..., 1]
    return np.stack([x >> 4, y >> 4, ((x & 15) << 4) | (y & 15)], -1).astype(np.uint8)


def turn(p):
    """How far the face is turned: the nose tip's offset from between the cheeks, in face widths."""
    return float((p[1, 0] - (p[234, 0] + p[454, 0]) / 2) / (p[454, 0] - p[234, 0]))


def main(folder):
    load = lambda path: np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255
    views = {"front": load(ROOT / "assets/me/portrait.webp")}
    views.update({k: load(Path(folder) / n) for k, n in NAMES.items()})
    for k, a in views.items():
        if a.shape[:2] != (H, W):
            sys.exit(f"{k}: expected {W}x{H}")
    lm = {k: marks(a) for k, a in views.items()}
    OUT.mkdir(parents=True, exist_ok=True)
    atlas = np.zeros((FH * 4, FW * 3, 3), np.uint8)
    for i, (a, b) in enumerate(FIELDS):
        r, c = divmod(i, 3)
        atlas[r * FH:(r + 1) * FH, c * FW:(c + 1) * FW] = pack(flow(views[a], views[b], lm[a], lm[b]))
    Image.fromarray(atlas).save(OUT / "flow.png", optimize=True)
    for k in ("left", "left-near", "right", "up"):
        Image.open(Path(folder) / NAMES[k]).convert("RGBA").save(OUT / f"{k}.webp", quality=84, method=6)
    Image.open(Path(folder) / NAMES["shut"]).convert("RGBA").crop(SHUT_BOX).save(OUT / "shut.webp", quality=88, method=6)
    front = turn(lm["front"])
    print(json.dumps({k: round(turn(lm[k]) - front, 3) for k in ("left", "left-near", "right")}))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "views")
