"""Storm: the cloud without its lightning, the lightning by itself, and her eyes as two openings."""
from common import *

P = drawing("storm")
reference("storm", "storm")
lum = P @ np.array([0.3, 0.59, 0.11], np.float32)
hole = (lum > 0.93) & (np.abs(Y - 614) < 22) & (((X > 455) & (X < 566)) | ((X > 642) & (X < 745)))
hole = nd.binary_opening(hole)
edges("storm", "eyes", hole, [(462, 562), (645, 738)])
near = nd.binary_dilation(hole, iterations=8) | ((np.abs(Y - 614) < 4) & (((X > 440) & (X < 470)) | ((X > 730) & (X < 770))))
calm = fill(P, near, 5)
L = calm @ np.array([0.3, 0.59, 0.11], np.float32)
# lightning is what is much brighter than the cloud within a few points of it
under = nd.gaussian_filter(nd.grey_opening(nd.gaussian_filter(L, 0.7)[::2, ::2], size=(9, 9)), 2.5)
under = nd.zoom(under, 2, order=1)[:1402, :1122]
bolt = np.clip((L - under - 0.035) * 2.6, 0, 1)
face = smooth(1.08, 0.86, np.hypot((X - 603) / 165, (Y - 690) / 185))
bolt *= 1 - 0.85 * face
cloud = np.clip(calm - (bolt * (L - under))[..., None] * np.array([0.92, 0.95, 1.0], np.float32), 0, 1)
picture("storm", "cloud", cloud, 90)
picture("storm", "bolt", bolt, 84)
