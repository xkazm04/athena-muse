"""Paper: the drawing cut into sheets. Every closed contour is a region; how blue it is says how deep it lies."""
from common import *

P = drawing("paper")
reference("paper", "paper")
lum = P @ np.array([0.3, 0.59, 0.11], np.float32)
alpha = nd.binary_fill_holes(blur(lum, 1) > 0.035)
lab, n = nd.label(alpha)
alpha = lab == np.argmax(np.bincount(lab.ravel())[1:]) + 1
# contours: strong edges at a small scale, the fibres of the paper stay below
g = np.sqrt(sum(nd.gaussian_gradient_magnitude(P[..., c], 1.6) ** 2 for c in range(3)))
cost = np.clip(g * 900, 0, 255).astype(np.uint8)
core = nd.label((nd.gaussian_filter(g, 1.2) < 0.0105) & alpha)[0]
size = np.bincount(core.ravel())
core[size[core] < 90] = 0
ids = np.unique(core)
mark = np.searchsorted(ids, core).astype(np.int32)
mark[~alpha] = len(ids) + 1
sheets = nd.watershed_ift(cost, mark.astype(np.int16), np.ones((3, 3)))
print("regions", len(ids))
soft = blur(P, 1)
idx = np.arange(sheets.max() + 1)
cy = np.array(nd.center_of_mass(np.ones(lum.shape), sheets, idx))
tone = np.nan_to_num(nd.median(soft[..., 0] / np.maximum(soft[..., 2], 0.02), sheets, idx))
light = np.nan_to_num(nd.median(lum, sheets, idx))
# nine sheets, 0 the deepest. White paper lies in front, blue paper deep; what glows is thin paper close to the light
level = np.digitize(tone, [0.42, 0.50, 0.57, 0.63, 0.68, 0.725])
glow = (light > 0.80) & (tone > 0.60) & (cy[:, 0] > 540) & (cy[:, 0] < 960)
level[glow] = 2
L = level[sheets]
def region(x, y):
    return sheets == sheets[y, x]
eyes = nd.binary_dilation((lum > 0.93) & (Y > 480) & (Y < 580) & (X > 365) & (X < 765), iterations=2)
u = np.abs(X - 560)
mask = (Y < 846 - 0.0035 * u**2 - 0.2 * u) & (Y > 440) & (u < 205)  # her face down to the chin
facey = region(561, 700) | eyes
hood = region(561, 350)
L[mask & (L >= 4) & (Y > 480)] = 6
L[facey] = 6
L[hood] = 7
front = (L >= 6) & (Y < 1000) & ~facey & ~hood & ~(mask & (Y > 480))
L[front & (Y < 640)] = 7
tops = np.array([o[0].start if o else 0 for o in nd.find_objects(sheets + 1, max_label=len(idx))])[sheets]
throat = (tops > 700) & (tops < 985) & (np.abs(cy[sheets, 1] - 560) < 120) & (cy[sheets, 0] < 1130) & ~facey
collar = (Y > 1010) & (L >= 5) & ~throat
L[collar] = np.where(tone[sheets][collar] > 0.735, 8, 7)
neck = (u < 105) & (Y > 800) & (Y < 1200) & ~facey & ~collar & (L >= 3)
L[neck | throat] = 4
L[~alpha] = -1
K = 9
# where the light looks through: upper and lower edge of each eye, column by column
hole = nd.binary_opening((lum > 0.90) & (Y > 490) & (Y < 575) & (((X > 376) & (X < 516)) | ((X > 606) & (X < 750))), iterations=1)
edge = np.zeros((1122, 2), np.float32)
for x in range(1122):
    y = np.nonzero(hole[:, x])[0]
    edge[x] = (y.min() - 0.5, y.max() + 0.5) if len(y) else (0, 0)
for a, b in [(376, 516), (606, 750)]:
    xs = np.arange(a, b); ok = edge[a:b, 1] > 0
    for c in range(2):
        edge[a:b, c] = nd.gaussian_filter1d(np.interp(xs, xs[ok], edge[a:b, c][ok]), 2.0)
    print("eye", xs[ok][0], xs[ok][-1], edge[xs[ok][0]], edge[(a + b) // 2])
numbers("paper", "eyes", beside(edge))
grown = nd.binary_dilation(hole, iterations=9)
for k in range(K):
    up = nd.binary_closing(L >= k, iterations=2) if k else alpha
    lb, m = nd.label(up)
    sz = np.bincount(lb.ravel()); sz[0] = 0
    up = (sz > (2600 if k > 4 else 700))[lb]
    lb, m = nd.label(~up); sz = np.bincount(lb.ravel()); up |= (sz < (1500 if k > 4 else 400))[lb] & (lb > 0)
    a = smooth(0.32, 0.68, blur(up.astype(np.float32), 1.8))
    own = (L == k) & ~grown
    # under the sheet above there is paper too: its colour goes on, soft and without a drawing on it
    ij = nd.distance_transform_edt(~own, return_distances=False, return_indices=True)
    near = P[ij[0], ij[1]][::4, ::4]
    wide = sum(w * nd.zoom(blur(near, r), (4, 4, 1), order=1)[:1402, :1122] for r, w in [(6, 0.4), (26, 0.6)])
    wide = np.pad(wide, ((0, 1402 - wide.shape[0]), (0, 1122 - wide.shape[1]), (0, 0)), "edge")
    t = smooth(0, 14, np.hypot(ij[0] - Y, ij[1] - X))[..., None]
    col = P[ij[0], ij[1]] * (1 - t) + wide * t
    print(k, "share", round(float(up.mean()), 3), round(float(own.mean()), 3))
    col[a < 0.002] = col[a >= 0.002].mean(0)
    picture("paper", f"s{k}", np.dstack([col, a]), 93)
