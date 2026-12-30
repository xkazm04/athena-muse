"""Ridge: the line of her profile as a curve, the land under it, the stars above it."""
from common import *
from PIL import ImageDraw
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

P = drawing("ridge")
reference("ridge", "ridge")
lum = P.max(2)
# the brightest way from the left edge to the right one is the ridge
a, b = 690, 960
band = nd.gaussian_filter(lum, 0.8)[a:b]
up = nd.gaussian_filter1d(lum, 3, axis=0, order=1)[a:b]  # dark above, light below
cost = 0.02 + np.exp(-7 * band - 60 * np.clip(up, 0, None))
h, w = band.shape
idx = np.arange(h * w).reshape(h, w)
I, J, V = [], [], []
for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
    s = idx[: h - dy, max(0, -dx) : w - max(0, dx)]
    t = idx[dy:, max(0, dx) : w + min(0, dx)]
    I.append(s.ravel()); J.append(t.ravel())
    V.append(((cost.ravel()[s] + cost.ravel()[t]) * np.hypot(dx, dy)).ravel())
G = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), (h * w, h * w)).tocsr()
start, end = idx[np.argmin(cost[:, 2]), 2], idx[np.argmin(cost[:, -3]), w - 3]
_, prev = dijkstra(G, directed=False, indices=start, return_predecessors=True)
way = [end]
while way[-1] != start:
    way.append(prev[way[-1]])
way = np.array(way[::-1])
c = np.stack([way % w, way // w + a], 1).astype(np.float32)
c = nd.gaussian_filter1d(c, 1.6, axis=0, mode="nearest")
c[0, 0], c[-1, 0] = 0, 1122
s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
n = 640
curve = np.stack([np.interp(np.linspace(0, s[-1], n), s, c[:, i]) for i in (0, 1)], 1).astype(np.float32)
numbers("ridge", "curve", curve)
print("ridge", s[-1], curve[::64].round().tolist())
m = Image.new("L", (1122 * 4, 1402 * 4))
ImageDraw.Draw(m).polygon([(x * 4 + 2, y * 4 + 2) for x, y in curve] + [(4488, 5608), (0, 5608)], fill=255)
land = np.asarray(m.resize((1122, 1402), 1)).astype(np.float32) / 255
# the glowing edge is drawn anew every moment: take most of it out of the picture
d = nd.distance_transform_edt(land > 0.5) + nd.distance_transform_edt(land < 0.5)
edge = (d < 5.5)
body = P.copy()
body[land < 0.5] = 0
base = fill(body, edge | (land < 0.5), 3, 6)
t = smooth(4, 11, d)[..., None]
col = base * (1 - t) + P * t
window = (np.hypot(X - 811, Y - 1128) < 60)
warm = np.clip(P[..., 0] - P[..., 2], 0, 1) * window
hut = np.clip(P * smooth(0.02, 0.10, warm)[..., None], 0, 1)
col = np.where((nd.binary_dilation(warm > 0.03, iterations=3))[..., None], np.array([0.02, 0.022, 0.035], np.float32), col)
picture("ridge", "land", np.dstack([np.clip(col * 2.2, 0, 1) ** 0.6, land]), 90)  # lifted, so that the dark keeps its steps
picture("ridge", "hut", hut[1060:1190, 730:890], 94)
sky = lum * (1 - land)
star = (np.hypot(X - 420, Y - 663) < 95) | (d < 24)
star |= (np.abs(X - 420) < 5) & (Y > 480) | (np.abs(Y - 663) < 4) & (np.abs(X - 420) < 90)
x, y = peaks(np.where(star, 0, nd.gaussian_filter(sky, 0.6)), 5, 0.12)
v = nd.maximum_filter(sky, 3)[y, x]
sz = nd.uniform_filter(sky, 7)[y, x]
out = np.stack([x, y, np.clip(v, 0, 1), np.clip(0.7 + sz * 9, 0.7, 3)], 1).astype(np.float32)
print("stars", len(out))
numbers("ridge", "stars", out)
