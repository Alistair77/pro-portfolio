# Makes assets/me/portrait-depth.png, the depth that jj/portrait3d.js turns the hero portrait into a 3D head with.
# Run it again whenever assets/me/portrait.webp changes:
#   python3.12 -m venv /tmp/mp && /tmp/mp/bin/pip install "mediapipe==0.10.18" "numpy<2" scipy pillow
#   /tmp/mp/bin/python tools/portrait-depth.py
# (mediapipe 0.10.18 ships its face-mesh model inside the wheel, so nothing else is downloaded.)
# Output: a 384 x 256 PNG; depth toward the camera in photo px * 100, as 16 bits: red the high byte, green the low.
# The face comes from the face mesh; hair, ears, neck and shoulders are a rounded volume round it.
import pathlib
import numpy as np, mediapipe as mp
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator

ROOT = pathlib.Path(__file__).resolve().parent.parent
im = Image.open(ROOT / "assets/me/portrait.webp").convert("RGBA")
W, H = im.size
alpha = np.asarray(im)[..., 3] / 255.0

# face landmarks: x, y in px; z in px with negative toward the camera
grey = Image.new("RGB", im.size, (128, 128, 128)); grey.paste(im, mask=im.split()[3])
with mp.solutions.face_mesh.FaceMesh(static_image_mode=True, refine_landmarks=True, max_num_faces=1) as fm:
    found = fm.process(np.array(grey)).multi_face_landmarks
if not found:
    raise SystemExit("no face found in the portrait")
lm = np.array([[p.x * W, p.y * H, p.z * W] for p in found[0].landmark])[:468]

R, HB = 170.0, 150.0                                         # shoulders and hair: edge rounding, height
RX, RY_UP, RY_DOWN, A, S = 420.0, 420.0, 330.0, 140.0, 0.85  # head dome radii and height; face relief scale

# 1. body volume: a closed, softened silhouette, so wisps of hair belong to the mass beside them
solid = ndimage.binary_fill_holes(ndimage.gaussian_filter(alpha, 10) > 0.35)
pad = np.vstack([solid, np.ones((200, W), bool)])            # the torso runs on below the frame
d = ndimage.distance_transform_edt(pad)[:H]
body = HB * np.sqrt(1 - (1 - np.minimum(d / R, 1)) ** 2)
dout, (iy, ix) = ndimage.distance_transform_edt(~solid, return_indices=True)
body = np.where(solid, body, body[iy, ix] * np.exp(-dout / 50))  # outside: the nearest depth, fading
# the head and hair as a dome on the body, highest at the head's centre and gone by the chin
cx, cy = lm[:, 0].mean(), lm[:, 1].min() + 40
yy, xx = np.mgrid[0:H, 0:W]
r2 = ((xx - cx) / RX) ** 2 + ((yy - cy) / np.where(yy < cy, RY_UP, RY_DOWN)) ** 2
body = body + A * np.sqrt(np.clip(1 - r2, 0, 1)) * ndimage.gaussian_filter(solid.astype(float), 18)

# 2. the face's own relief inside the face oval, set flush into the dome and feathered at its edge
edges = list(mp.solutions.face_mesh.FACEMESH_FACE_OVAL)
nxt = dict(edges); k = start = edges[0][0]; loop = []
while True:
    loop.append(k); k = nxt[k]
    if k == start: break
oval = Image.new("L", (W, H), 0); ImageDraw.Draw(oval).polygon([tuple(lm[i, :2]) for i in loop], fill=255)
oval = np.asarray(oval) > 0
face = np.full((H, W), np.nan)
face[oval] = LinearNDInterpolator(lm[:, :2], -lm[:, 2] * S)(np.c_[xx[oval], yy[oval]])
ring = oval & ~ndimage.binary_erosion(oval, iterations=6)
face += np.nanmedian(body[ring] - face[ring])
w = np.clip(ndimage.distance_transform_edt(oval) / 45.0, 0, 1); w = w * w * (3 - 2 * w)
depth = ndimage.gaussian_filter(np.where(oval, w * np.nan_to_num(face) + (1 - w) * body, body), 2.5)

small = np.asarray(Image.fromarray(depth.astype(np.float32)).resize((384, 256), Image.BILINEAR))
q = np.clip(small * 100, 0, 65535).astype(np.uint16)
rgb = np.zeros((*q.shape, 3), np.uint8); rgb[..., 0] = q >> 8; rgb[..., 1] = q & 255
Image.fromarray(rgb, "RGB").save(ROOT / "assets/me/portrait-depth.png", optimize=True)
eyes = lm[[33, 263], :2].mean(0)
print(f"written; depth {depth.min():.0f}..{depth.max():.0f} px. If the photo changed, set P in jj/portrait3d.js to about "
      f"{{ x: {eyes[0]:.0f}, y: {eyes[1] + 40:.0f}, z: {np.median(depth[oval]) - 40:.0f} }}")
