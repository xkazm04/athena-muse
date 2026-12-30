"""Helm: a solid helmet, the light inside and under it, and the plume as single strands."""
from common import *
from PIL import ImageDraw

P = drawing("helm2")
reference("helm", "helm2")
lum = P @ np.array([0.3, 0.59, 0.11], np.float32)
hole = (lum > 0.80) & (((X > 536) & (X < 700) & (Y > 618) & (Y < 706)) | ((X > 760) & (X < 832) & (Y > 636) & (Y < 706)))
hole = nd.binary_opening(hole, iterations=2)
# her eyes, read off the drawing by hand: their corners fade, no threshold finds them
def eyes(*rows):
    e = np.zeros((1122, 2), np.float32)
    for top, low in rows:
        xs = np.arange(top[0][0], top[-1][0] + 1)
        for c, q in enumerate((top, low)):
            q = np.array(q, float)
            e[xs, c] = nd.gaussian_filter1d(np.interp(xs, q[:, 0], q[:, 1]), 4, mode="nearest")
    return beside(e)
numbers("helm", "eyes", eyes(
    ([(538, 622), (560, 632), (600, 636), (630, 643), (650, 653), (670, 669), (698, 703)], [(538, 623), (560, 650), (580, 668), (600, 680), (640, 686), (670, 690), (698, 704)]),
    ([(759, 703), (770, 680), (785, 662), (800, 651), (815, 644), (828, 638)], [(759, 704), (770, 695), (785, 690), (800, 687), (812, 679), (822, 664), (828, 640)])))
OUT = [(706,352),(725,368),(762,402),(800,449),(826,498),(842,540),(850,580),(850,598),(847,640),(843,690),(834,730),(820,770),(800,808),(775,852),(750,893),(733,930),(720,966),(719,945),(722,915),(732,870),(738,850),(745,828),(757,800),(775,775),(795,755),(815,733),(826,700),(832,650),(835,602),(818,607),(796,622),(776,648),(762,680),(752,715),(745,750),(740,774),(732,784),(725,781),(717,770),(717,745),(713,710),(706,680),(690,652),(668,628),(645,611),(615,602),(580,598),(548,596),(520,589),(504,580),(508,600),(520,634),(540,672),(572,706),(606,736),(630,762),(648,796),(658,830),(662,870),(663,910),(661,962),(652,935),(636,905),(612,875),(580,848),(545,822),(512,788),(490,745),(470,695),(455,640),(445,580),(443,530),(447,512),(470,480),(505,452),(545,430),(590,418),(630,416),(662,428),(688,452),(708,480),(716,470),(712,420)]
m = Image.new("L", (1122 * 4, 1402 * 4))
def loop(p, k=8):
    p = np.array(p, float); n = len(p); t = np.linspace(0, n, n * k, endpoint=False); i = t.astype(int); f = (t - i)[:, None]
    a, b, c, d = p[(i - 1) % n], p[i % n], p[(i + 1) % n], p[(i + 2) % n]
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f**2 + (3 * b - a - 3 * c + d) * f**3)
ImageDraw.Draw(m).polygon([(x * 4 + 2, y * 4 + 2) for x, y in loop(OUT)], fill=255)
helm = np.asarray(m.resize((1122, 1402), 1)).astype(np.float32) / 255
# the light behind: without the helmet and without her eyes
inside = nd.binary_dilation(helm > 0.02, iterations=3)
eye = nd.binary_dilation(hole | ((lum > 0.62) & (((X > 530) & (X < 704) & (Y > 612) & (Y < 712)) | ((X > 754) & (X < 834) & (Y > 630) & (Y < 712)))), iterations=9)
back = fill(P, eye, 4)
back = fill(back, inside, 4, 6)
back *= np.where(inside, smooth(900, 780, X) , 1)[..., None]
solid = P.copy()
ij = nd.distance_transform_edt(helm < 0.6, return_distances=False, return_indices=True)
solid = np.where((helm < 0.6)[..., None], P[ij[0], ij[1]], P)
picture("helm", "solid", np.dstack([solid, helm]), 92)
# strands: follow the grain of the drawing
g = nd.gaussian_filter(lum, 1.0)
gx, gy = nd.sobel(g, 1), nd.sobel(g, 0)
A, B_, C = [nd.gaussian_filter(q, 4) for q in (gx * gx, gx * gy, gy * gy)]
ang = 0.5 * np.arctan2(2 * B_, A - C) + np.pi / 2
line = nd.gaussian_filter(lum, 0.7) - nd.gaussian_filter(lum, 3.0)
hair = (helm < 0.5) & (lum > 0.05) & ~((X > 500) & (Y > 580) & (Y < 940)) & ~((X > 722) & (Y < 960)) & ~nd.binary_dilation(eye, iterations=6)
rs = np.random.RandomState(3)
cand = np.argwhere(hair & (line > 0.010))
cand = cand[rs.permutation(len(cand))[:9000]]
cand = cand[np.argsort(-line[cand[:, 0], cand[:, 1]])]
used = np.zeros(lum.shape, bool)
rows = []
def follow(x, y, sign):
    pts, v = [], np.array([np.cos(ang[int(y), int(x)]), np.sin(ang[int(y), int(x)])]) * sign
    for _ in range(170):
        i, j = int(round(y)), int(round(x))
        if not (3 < i < 1398 and 3 < j < 1118) or lum[i, j] < 0.03 or helm[i, j] > 0.6: break
        d = np.array([np.cos(ang[i, j]), np.sin(ang[i, j])])
        if d @ v < 0: d = -d
        v = 0.75 * v + 0.25 * d; v /= np.hypot(*v)
        # stay on the thread: a small step towards its bright middle
        nx, ny = -v[1], v[0]
        l, r = line[int(y - ny + 0.5), int(x - nx + 0.5)], line[int(y + ny + 0.5), int(x + nx + 0.5)]
        best = 0 if line[i, j] >= max(l, r) else 1 if r > l else -1
        x, y = x + v[0] * 5 + nx * best * 0.45, y + v[1] * 5 + ny * best * 0.45
        pts.append((x, y))
    return pts
for y, x in cand:
    if used[y, x]: continue
    p = follow(x, y, -1)[::-1] + [(x, y)] + follow(x, y, 1)
    if len(p) < 14: 
        used[y, x] = True; continue
    p = np.array(p)
    q = np.clip(np.round(p).astype(int), 0, [1121, 1401])
    if used[q[:, 1], q[:, 0]].mean() > 0.62: continue
    for o in range(-1, 2):
        used[np.clip(q[:, 1] + o, 0, 1401), q[:, 0]] = True; used[q[:, 1], np.clip(q[:, 0] + o, 0, 1121)] = True
    rows.append(p)
    if len(rows) >= 1100: break
N = 40
data = np.zeros((len(rows), N, 4), np.float32)
for i, p in enumerate(rows):
    if np.hypot(*(p[0] - (712, 440))) > np.hypot(*(p[-1] - (712, 440))): p = p[::-1]
    p = nd.gaussian_filter1d(p, 2, axis=0, mode="nearest")
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    for c in range(2): data[i, :, c] = np.interp(np.linspace(0, s[-1], N), s, p[:, c])
    q = np.clip(np.round(data[i, :, :2]).astype(int), 0, [1121, 1401])
    data[i, :, 2] = nd.gaussian_filter1d(np.clip(nd.maximum_filter(line, 3)[q[:, 1], q[:, 0]], 0, 1), 1.5)
    data[i, :, 3] = nd.gaussian_filter1d(lum[q[:, 1], q[:, 0]], 1.5)
print("strands", len(rows), "mean length", np.mean([len(p) * 5 for p in rows]))
numbers("helm", "strands", data.astype(np.float16))
thin = np.clip(line, 0, None)[..., None] * hair[..., None]
back = np.clip(back - 0.75 * thin * back / np.maximum(back.max(2, keepdims=True), 0.05), 0, 1)
picture("helm", "glow", back, 90)
