"""City: every bright point as a light, the streets as a map that says how far each place is from the middle."""
from common import *
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

P = drawing("city")
reference("city", "city")
lum = P @ np.array([0.3, 0.59, 0.11], np.float32)
# lights
fine = nd.gaussian_filter(lum, 0.6)
spark = fine - nd.gaussian_filter(lum, 3)
x, y = peaks(np.where(spark > 0.08, fine, 0), 4, 0.30)
s = spark[y, x]
order = np.argsort(-s)[:15000]
x, y, s = x[order], y[order], s[order]
col = nd.maximum_filter(P, (3, 3, 1))[y, x]
out = np.zeros((len(x), 8), np.uint16)
out[:, 0], out[:, 1] = x * 32, y * 32
out[:, 2] = np.clip(nd.uniform_filter(np.clip(spark, 0, 1), 7)[y, x] * 6, 0, 1) * 65535
out[:, 3] = np.clip(s * 1.6, 0, 1) * 65535
out[:, 4:7] = np.clip(col, 0, 1) * 65535
numbers("city", "lights", out)
print("lights", len(x))
# what is left when the lights are out: streets, blocks and water
dot = np.zeros_like(lum)
dot[y, x] = 1
dot = np.clip(nd.gaussian_filter(dot, 1.1) * 7, 0, 1)[..., None]
base = P * (1 - dot) + np.minimum(P, blur(P, 2.2) * 1.05) * dot
picture("city", "base", base, 90)
# streets: long bright ridges
def ridge(a, s):
    H = [nd.gaussian_filter(a, s, order=o) * s * s for o in [(2, 0), (1, 1), (0, 2)]]
    t = np.sqrt((H[0] - H[2]) ** 2 + 4 * H[1] ** 2)
    return np.clip(-(H[0] + H[2] - t) / 2, 0, None), np.arctan2(2 * H[1], H[2] - H[0]) / 2
r, th = ridge(lum, 1.5)
long_ = np.max([nd.convolve(r, k / k.sum(), mode="constant") for k in
    [np.array(Image.fromarray(np.pad(np.ones((1, 17), np.float32), ((8, 8), (0, 0)))).rotate(d, 2)) for d in range(0, 180, 15)]], 0)
road = smooth(0.030, 0.085, long_) * smooth(0.02, 0.07, r)
h, w = 701, 561
half = nd.zoom(nd.maximum_filter(road, 2), 0.5, order=1)[:h, :w]
cost = 1 / (0.12 + half)
idx = np.arange(h * w).reshape(h, w)
I, J, V = [], [], []
for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
    a = idx[: h - dy, max(0, -dx) : w - max(0, dx)]
    b = idx[dy:, max(0, dx) : w + min(0, dx)]
    I.append(a.ravel()); J.append(b.ravel())
    V.append(((cost.ravel()[a] + cost.ravel()[b]) / 2 * np.hypot(dx, dy)).ravel())
G = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), (h * w, h * w)).tocsr()
def far(px, py):
    return dijkstra(G, directed=False, indices=idx[py // 2, px // 2]).reshape(h, w).astype(np.float32)
D = np.minimum(far(568, 480) , 60000)
M = np.minimum(np.minimum(far(415, 985), far(735, 985)), far(560, 1070))
print("way from the middle", np.percentile(D, [5, 50, 95, 100]), "from the mouth", np.percentile(M, [5, 50, 95, 100]))
numbers("city", "ways", np.dstack([D / 8, M / 8]).astype(np.float16))
picture("city", "road", road, 80)
