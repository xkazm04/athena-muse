"""Constellation: every star of the drawing as a point of its own, and the dust between them as a soft map."""
from common import *

P = drawing("night2")
lum = P.max(2)
reference("constellation", "night2")
# ring, lines and the stars of the face are drawn by formula: take them out of the picture first
ring = np.hypot(X - 555, Y - 580)
small = nd.median_filter(lum, 7)
spark = lum - small
FACE = [(655,372),(573,471),(518,497),(618,479),(650,491),(680,538),(693,569),(710,609),(682,628),(696,626),(708,633),(723,626),(725,612),(708,569),(702,539),(723,490),(741,479),(762,471),(780,488),(657,690),(697,668),(711,671),(722,667),(744,685),(722,683),(697,685),(693,701),(713,704),(729,697),(715,783),(490,597),(561,644),(617,756),(480,676),(513,733),(788,592),(777,651),(760,731),(589,544),(750,541)]
inner = np.zeros(lum.shape, bool)
for a, b in FACE:
    inner |= np.hypot(X - a, Y - b) < (52 if (a, b) in [(589,544),(750,541)] else 13)
def line(a, b, w=4):
    ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay
    t = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(X - ax - t * dx, Y - ay - t * dy) < w
for ex, ey in [(589,544),(750,541)]:
    inner |= line((ex - 100, ey), (ex + 90, ey)) & (X < 800)
    inner |= line((ex, ey - 60), (ex, ey + 70))
F = [tuple(p) for p in FACE]
for chain in [[1,0,17],[2,1,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18],[12,10],[10,22],[19,20,21,22,23,24,25,19,26,27,28,23],[27,29],[30,31,32,29],[30,33,34],[35,36,37]]:
    for i, j in zip(chain, chain[1:]):
        inner |= line(F[i], F[j])
hole = (np.abs(ring - 358) < 32) & (blur(nd.median_filter(lum[::2, ::2], 9), 6).repeat(2, 0).repeat(2, 1) < 0.10)
x, y = peaks(lum * (spark > 0.07), 5, 0.16)
near = hole[y, x]
ok = ~near
for a, b in FACE:
    ok &= np.hypot(x - a, y - b) > (26 if (a, b) in [(589,544),(750,541)] else 9)
# points on the drawn lines are no stars
ok &= ~inner[y, x]
x, y = x[ok], y[ok]
fine = blur(P, 0.6)
s = spark[y, x]
core = nd.uniform_filter(spark, 7)[y, x]
size = np.clip(0.75 + core * 5.5, 0.75, 4.2)
col = nd.maximum_filter(fine, (3, 3, 1))[y, x]
order = np.argsort(-s)[:16000]
x, y, s, size, col = x[order], y[order], s[order], size[order], col[order]
print("stars", len(x), "ring points left out", near.sum())
out = np.zeros((len(x), 8), np.uint16)
out[:, 0], out[:, 1] = x * 32, y * 32
out[:, 2] = np.clip(size / 6, 0, 1) * 65535
out[:, 3] = np.clip(s, 0, 1) * 65535
out[:, 4:7] = np.clip(col, 0, 1) * 65535
numbers("constellation", "stars", out)
# the dust: the drawing without its stars, its ring and the lines of the face
base = np.stack([nd.zoom(nd.median_filter(blur(P[..., c], 0.8)[::2, ::2], 5), 2, order=1) for c in range(3)], 2)  # half size: soft is all it has to be
base[hole] = 0
base = fill(base, inner, 5)
base[~inner] = (0.35 * base + 0.65 * np.minimum(blur(base, 0.8), 1))[~inner]
picture("constellation", "dust", base, 88)
