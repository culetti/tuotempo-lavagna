"""Common build step: draw every figure of a drawing completely before moving to the next one.

Figures come from the ink's connected components (a person, a sofa, a tower, a window).
A component that clearly contains more than one object is split:

  * a painted/filled region (a door) is separated from the line-drawn figure it touches;
  * a wide or bulky component is split on large-scale ink-density peaks (chair | dentist,
    sofa | person sitting on it), with only head+torso peaks merged.

Tiny leftover pieces (letters of a word, a cushion, a sparkle, a wave) join their host.
Two people, or a person and a sofa, are never merged back together.

It adds art['breaks'] = fraction of pen length at the end of each figure, used by the
player to end a subtitle cue on a finished object. Applied in build.py, so the board
files keep the generator's raw order and any regenerated board gets the same treatment
at the next build."""
import math
from pathlib import Path
from collections import defaultdict
import numpy as np, cv2
from PIL import Image

PIECE = 24     # points per piece when cutting a long contour
SIGMA = 20     # Gaussian sigma (px) for in-component density peaks
MIN_DIST = 55  # min distance between density peaks inside one component
MIN_REL = 0.06 # peak must reach this fraction of the component's max density
TINY = 18      # path-length (px) under which a leftover cluster joins its neighbour

def _polys(path):
    out, cur = [], []
    for p in path:
        if p is None:
            if cur:
                out.append(cur); cur = []
        else:
            cur.append(p)
    if cur:
        out.append(cur)
    return out

def _plen(pl):
    return sum(math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(pl, pl[1:]))

def _length(path):
    return sum(_plen(pl) for pl in _polys(path))

def _chain(polys, idx):
    left = set(idx)
    cur = min(left, key=lambda i: polys[i][0][1] + 0.15 * polys[i][0][0])  # start at the top
    seq = [cur]; left.remove(cur)
    while left:
        ex, ey = polys[cur][-1]
        cur = min(left, key=lambda i: min(
            (polys[i][0][0] - ex) ** 2 + (polys[i][0][1] - ey) ** 2,
            (polys[i][-1][0] - ex) ** 2 + (polys[i][-1][1] - ey) ** 2))
        if ((polys[cur][-1][0] - ex) ** 2 + (polys[cur][-1][1] - ey) ** 2
                < (polys[cur][0][0] - ex) ** 2 + (polys[cur][0][1] - ey) ** 2
                and polys[cur][0] != polys[cur][-1]):
            polys[cur] = polys[cur][::-1]
        seq.append(cur); left.remove(cur)
    return seq

def _pieces(polys):
    pieces = []
    for pl in polys:
        if len(pl) <= PIECE + 1:
            if len(pl) > 1:
                pieces.append(list(pl))
            continue
        for j in range(0, len(pl) - 1, PIECE):
            chunk = pl[j:j + PIECE + 1]
            if len(chunk) > 1:
                pieces.append(chunk)
    return pieces

def _ink(art, root):
    im = np.asarray(Image.open(Path(root) / art['src']).convert('RGB')).astype(int)
    if im.shape[1] != art['w'] or im.shape[0] != art['h']:
        return None, None, None
    gray = .299 * im[..., 0] + .587 * im[..., 1] + .114 * im[..., 2]
    sat = np.max(im, 2) - np.min(im, 2)
    ink = ((gray < 200) | (sat > 60)).astype(np.uint8)
    accent = (sat > 60).astype(np.uint8)
    return ink, accent, im

def _grow_uint16(seeds, mask):
    lab = seeds.astype(np.uint16)
    ker = np.ones((3, 3), np.uint8)
    m = mask.astype(bool)
    for _ in range(800):
        dil = cv2.dilate(lab, ker)
        new = lab.copy()
        take = (lab == 0) & m
        new[take] = dil[take]
        if not np.any(new != lab):
            break
        lab = new
    return lab

def _peaks_in(mask, sigma=SIGMA, min_dist=MIN_DIST, min_rel=MIN_REL):
    dens = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), sigma)
    mx = float(dens.max()) or 1.0
    win = int(min_dist) | 1
    loc = cv2.dilate(dens, np.ones((win, win), np.uint8))
    peak = (dens == loc) & (dens >= min_rel * mx) & (mask > 0)
    n, lab = cv2.connectedComponents(peak.astype(np.uint8), 8)
    pts = []
    for i in range(1, n):
        ys, xs = np.where(lab == i)
        if len(xs) == 0:
            continue
        w = dens[ys, xs]
        sw = float(w.sum()) or 1.0
        pts.append((float((xs * w).sum() / sw), float((ys * w).sum() / sw)))
    return pts, dens

def _merge_stacked(pts):
    """Merge only head+torso stacks (close in x, stacked in y). Never side-by-side people."""
    n = len(pts)
    if n <= 1:
        return pts
    parent = list(range(n))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    for i in range(n):
        for j in range(i + 1, n):
            dx = pts[i][0] - pts[j][0]
            dy = pts[i][1] - pts[j][1]
            d = math.hypot(dx, dy)
            stacked = abs(dx) < 50 and abs(dy) < 170 and d < 180
            if stacked:
                union(i, j)
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    new = []
    for idx in groups.values():
        cx = sum(pts[i][0] for i in idx) / len(idx)
        cy = sum(pts[i][1] for i in idx) / len(idx)
        new.append((cx, cy))
    return new

def _add_far_peaks(mask, pts, dens, min_dist):
    """If a pocket of ink is far from every peak, add a peak there (a curtain above a sofa)."""
    if not pts:
        return pts
    H, W = mask.shape
    ys, xs = np.where(mask > 0)
    if len(xs) == 0:
        return pts
    # distance to nearest peak, sampled
    P = np.array(pts, dtype=np.float32)
    far = np.zeros(mask.shape, np.uint8)
    # compute on a coarse grid for speed, then mark far pixels
    step = 2
    yy, xx = ys[::step], xs[::step]
    dmin = np.full(len(xx), 1e18)
    for px, py in P:
        d = (xx - px) ** 2 + (yy - py) ** 2
        dmin = np.minimum(dmin, d)
    thresh = (min_dist * 1.15) ** 2
    far_xy = [(int(x), int(y)) for x, y, d in zip(xx, yy, dmin) if d >= thresh]
    if len(far_xy) < 40:
        return pts
    far_mask = np.zeros(mask.shape, np.uint8)
    for x, y in far_xy:
        far_mask[y, x] = 1
    far_mask = cv2.dilate(far_mask, np.ones((5, 5), np.uint8))
    far_mask = ((far_mask > 0) & (mask > 0)).astype(np.uint8)
    extra, _ = _peaks_in(far_mask, sigma=18, min_dist=min_dist, min_rel=0.15)
    out = list(pts)
    for p in extra:
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) >= min_dist * 0.85 for q in out):
            out.append(p)
    return out

def _assign_to_peaks(mask, pts):
    """Label each ink pixel of mask with the nearest peak (Euclidean, 1-based).

    Geodesic growth along the ink would let a central seed swallow a connected
    scene (a table that touches three people). Voronoi cuts at midpoints instead.
    """
    H, W = mask.shape
    lab = np.zeros((H, W), np.uint16)
    ys, xs = np.where(mask)
    if len(xs) == 0 or not pts:
        return lab
    P = np.asarray(pts, dtype=np.float32)
    d = (xs[:, None] - P[None, :, 0]) ** 2 + (ys[:, None] - P[None, :, 1]) ** 2
    lab[ys, xs] = np.argmin(d, axis=1) + 1
    return lab

def _split_filled(mask, dist):
    """Separate a painted region (a door) from the line-drawn figure that touches it.

    The filled core is punched out so the remaining line work is clustered on its
    own (the knocking arm stays with the person, not with the door). Line pieces
    that clearly belong to the door (the frame, the handle) are joined back.
    """
    if float(dist.max()) < 20:
        return None
    thick = (dist >= 8).astype(np.uint8)
    nfill, fill = cv2.connectedComponents(thick, 8)
    filled = [i for i in range(1, nfill) if (fill == i).sum() >= 3000]
    if not filled:
        return None
    H, W = mask.shape
    core = np.isin(fill, filled)
    lab = np.zeros((H, W), np.uint16)
    lab[core] = 1
    line = (mask > 0) & ~core
    # break thin contacts (a fist knocking on the door) so the person
    # is a separate CC from the door frame; then grow back over the ring
    ring = cv2.dilate(core.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    ring = (ring > 0) & line
    line_broken = line & ~ring
    _n, lincc0 = cv2.connectedComponents(line_broken.astype(np.uint8), 8)
    lincc = _grow_uint16(lincc0.astype(np.uint16), line.astype(np.uint8))
    nline = int(lincc.max()) + 1
    next_id = 2
    for i in range(1, nline):
        area = int((lincc == i).sum())
        if area < 20:
            lab[lincc == i] = 1  # dust on the door
            continue
        ys, xs = np.where(lincc == i)
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
        w, h = x1 - x0 + 1, y1 - y0 + 1
        # a person-like line blob stays its own figure
        person = h >= 120 and h >= 1.15 * w and w >= 80 and w <= 280
        if person:
            lab[lincc == i] = next_id
            next_id += 1
            continue
        # a large or tall line blob is never part of the painted door
        if person or area > 2500 or h > 180:
            lab[lincc == i] = next_id
            next_id += 1
            continue
        # otherwise attach a small frame/handle piece if it hugs the core
        cys, cxs = np.where(core)
        if len(cxs) == 0:
            lab[lincc == i] = next_id
            next_id += 1
            continue
        cx0, cy0, cx1, cy1 = int(cxs.min()), int(cys.min()), int(cxs.max()), int(cys.max())
        ox = min(x1, cx1) - max(x0, cx0)
        oy = min(y1, cy1) - max(y0, cy0)
        close = ox > -12 and oy > -12
        if close:
            lab[lincc == i] = 1
        else:
            lab[lincc == i] = next_id
            next_id += 1
    # A person whose fist touches the door may still be connected to the
    # frame via the floor line: carve off the mass beside the painted core.
    if lab.max() >= 1 and core.any():
        cys, cxs = np.where(core)
        cx0, cx1 = int(cxs.min()), int(cxs.max())
        for side, (xlo, xhi) in (('right', (cx1 - 15, lab.shape[1])),
                                 ('left', (0, cx0 + 15))):
            band = np.zeros(lab.shape, np.uint8)
            if side == 'right':
                band[:, xlo:] = line[:, xlo:]
            else:
                band[:, :xhi] = line[:, :xhi]
            if int(band.sum()) < 1500:
                continue
            ys, xs = np.where(band)
            w = int(xs.max() - xs.min()) + 1
            h = int(ys.max() - ys.min()) + 1
            if h < 150 or w < 70:
                continue
            # person-like mass beside the door
            if h < 1.05 * w and w > 280:
                continue
            nid = int(lab.max()) + 1
            lab[band > 0] = nid
    if int((lab > 1).any()) and int((lab == 1).any()):
        return lab
    return None


def _split_person_from_furniture(mask):
    """Carve a person sitting on (or standing in front of) a wider piece of furniture."""
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
    w, h = x1 - x0 + 1, y1 - y0 + 1
    if w < 260 or h < 180:
        return None
    # width profile by band of y
    Hband = max(8, h // 12)
    widths = []
    for y in range(y0, y1 + 1, Hband):
        sl = mask[y:min(y + Hband, y1 + 1), x0:x1 + 1]
        cols = np.where(sl.any(axis=0))[0]
        if len(cols) == 0:
            widths.append((y, 0, 0, 0))
        else:
            widths.append((y, int(cols[0] + x0), int(cols[-1] + x0), int(cols[-1] - cols[0] + 1)))
    if len(widths) < 4:
        return None
    # a head lives in the upper half and is clearly narrower than the widest lower band
    lower = [t for t in widths if t[0] >= y0 + 0.45 * h]
    upper = [t for t in widths if y0 + 0.05 * h <= t[0] <= y0 + 0.50 * h and 55 <= t[3] <= 200]
    if not lower or not upper:
        return None
    max_low = max(t[3] for t in lower)
    if max_low < 260:
        return None
    # pick the most head-like upper band (narrow, but with some ink)
    head = min(upper, key=lambda t: t[3] if t[3] >= 55 else 1e9)
    if head[3] > 0.7 * max_low:
        return None
    hx0, hx1 = head[1], head[2]
    hcx = (hx0 + hx1) / 2
    pw = max(90, min(240, head[3] + 70))  # person column width
    col0 = int(hcx - pw / 2)
    col1 = int(hcx + pw / 2)
    # person = ink in the column from the head top down; furniture = the rest
    lab = np.zeros(mask.shape, np.uint16)
    yy, xx = np.where(mask)
    person = (xx >= col0) & (xx <= col1) & (yy >= head[0] - 10)
    # keep clearly-left (or right) furniture that is outside a tighter person core
    lab[yy, xx] = 2  # default furniture
    lab[yy[person], xx[person]] = 1  # person
    # if almost everything went to one label, give up
    n1, n2 = int((lab == 1).sum()), int((lab == 2).sum())
    if n1 < 400 or n2 < 400 or n1 > 0.85 * (n1 + n2) or n2 > 0.85 * (n1 + n2):
        return None
    return lab


def _split_two_heads(mask):
    """Split two people who overlap in x by seeding each head in the upper half."""
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    y0, y1 = int(ys.min()), int(ys.max())
    cut = y0 + int(0.48 * (y1 - y0))
    top = mask.copy()
    top[cut + 1:] = 0
    n, cc = cv2.connectedComponents(top, 8)
    heads = []
    for i in range(1, n):
        area = int((cc == i).sum())
        if area < 180 or area > 5000:
            continue
        hy, hx = np.where(cc == i)
        w = int(hx.max() - hx.min()) + 1
        h = int(hy.max() - hy.min()) + 1
        if w < 25 or h < 25 or w > 200 or h > 220:
            continue
        heads.append((float(hx.mean()), float(hy.mean()), area))
    if len(heads) < 2:
        return None
    heads.sort(key=lambda p: p[0])
    # keep the two largest that are far enough in x
    heads.sort(key=lambda p: -p[2])
    heads = sorted(heads[:4], key=lambda p: p[0])
    picked = [heads[0]]
    for h in heads[1:]:
        if h[0] - picked[-1][0] >= 45:
            picked.append(h)
    if len(picked) < 2:
        return None
    pts = [(h[0], h[1]) for h in picked[:2]]
    lab = _assign_to_peaks(mask, pts)
    if int(lab.max()) < 2:
        return None
    sizes = [int((lab == i).sum()) for i in range(1, int(lab.max()) + 1)]
    if min(sizes) < 400:
        return None
    return lab


def _split_component(mask):
    """Split one connected ink blob into sub-objects, or return None to keep it whole."""
    area = int(mask.sum())
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
    w, h = x1 - x0 + 1, y1 - y0 + 1
    dist = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)

    filled = _split_filled(mask, dist)
    if filled is not None:
        return filled

    # a single person (or a patient on a chair) stays whole
    single_person = w <= 280 and h >= 1.25 * w and area < 25000
    compact = w <= 340 and h <= 420 and area < 14000
    bulky = w >= 300 or area >= 14000 or (w >= 260 and h >= 300)
    if single_person:
        return None
    if compact and not bulky:
        # still split two side-by-side people (walkers whose feet touch)
        pts, dens = _peaks_in(mask)
        pts = _merge_stacked(pts)
        if len(pts) >= 2:
            xs = sorted(p[0] for p in pts)
            ys = [p[1] for p in pts]
            if xs[-1] - xs[0] >= 90 and (max(ys) - min(ys) < 90):
                labp = _assign_to_peaks(mask, pts)
                substantial = sum(1 for i in range(1, int(labp.max()) + 1) if (labp == i).sum() >= 400)
                if substantial >= 2:
                    return labp
        return None

    pts, dens = _peaks_in(mask)
    pts = _add_far_peaks(mask, pts, dens, MIN_DIST)
    pts = _merge_stacked(pts)
    lab = None
    if len(pts) >= 2:
        lab = _assign_to_peaks(mask, pts)
        substantial = sum(1 for i in range(1, int(lab.max()) + 1) if (lab == i).sum() >= 250)
        if substantial < 2:
            lab = None
    if lab is None:
        lab = _split_person_from_furniture(mask)
    return lab


def _labels_from_ink(ink):
    n, cc = cv2.connectedComponents(ink, 8)
    H, W = ink.shape
    lab = np.zeros((H, W), np.int32)
    next_id = 1
    for i in range(1, n):
        area = int((cc == i).sum())
        if area < 12:
            continue
        mask = (cc == i)
        sub = _split_component(mask) if area >= 700 else None
        if sub is not None and int(sub.max()) >= 2:
            for s in range(1, int(sub.max()) + 1):
                if (sub == s).sum() < 12:
                    continue
                lab[sub == s] = next_id
                next_id += 1
        else:
            lab[mask] = next_id
            next_id += 1
    leftover = (ink > 0) & (lab == 0)
    if leftover.any() and lab.max() > 0:
        lab = _grow_uint16(lab.astype(np.uint16), ink).astype(np.int32)
    return lab

def _bbox_of(ys, xs):
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())

def _comp_stats(lab):
    stats = {}
    for i in range(1, int(lab.max()) + 1):
        ys, xs = np.where(lab == i)
        if len(xs) == 0:
            continue
        x0, y0, x1, y1 = _bbox_of(ys, xs)
        area = len(xs)
        w, h = x1 - x0 + 1, y1 - y0 + 1
        # fill ratio of the bbox is a rough "is this a painted door?" signal
        fill = area / max(1, w * h)
        stats[i] = dict(
            id=i, xs=xs, ys=ys,
            x0=x0, y0=y0, x1=x1, y1=y1,
            w=w, h=h, area=area, fill=fill,
            cx=float(xs.mean()), cy=float(ys.mean()),
        )
    return stats

def _union(a, b):
    return (min(a['x0'], b['x0']), min(a['y0'], b['y0']),
            max(a['x1'], b['x1']), max(a['y1'], b['y1']))

def _merge_labels(lab, stats, a, b):
    if a == b or a not in stats or b not in stats:
        return
    lab[lab == b] = a
    sa, sb = stats[a], stats[b]
    xs = np.concatenate([sa['xs'], sb['xs']])
    ys = np.concatenate([sa['ys'], sb['ys']])
    x0, y0, x1, y1 = _bbox_of(ys, xs)
    w, h = x1 - x0 + 1, y1 - y0 + 1
    area = len(xs)
    stats[a] = dict(id=a, xs=xs, ys=ys, x0=x0, y0=y0, x1=x1, y1=y1,
                    w=w, h=h, area=area, fill=area / max(1, w * h),
                    cx=float(xs.mean()), cy=float(ys.mean()))
    del stats[b]

def _min_dist(sa, sb):
    gapx = max(0, max(sa['x0'] - sb['x1'], sb['x0'] - sa['x1']))
    gapy = max(0, max(sa['y0'] - sb['y1'], sb['y0'] - sa['y1']))
    if gapx > 90 and gapy > 90:
        return 1e9
    def samp(s, n=80):
        step = max(1, len(s['xs']) // n)
        return np.column_stack((s['xs'][::step], s['ys'][::step])).astype(np.float32)
    A, B = samp(sa), samp(sb)
    d2 = ((A[:, None, 0] - B[None, :, 0]) ** 2 +
          (A[:, None, 1] - B[None, :, 1]) ** 2)
    return float(np.sqrt(d2.min()))

def _is_tower(s):
    return s['h'] > 1.8 * s['w'] and s['h'] > 200 and s['w'] < 140 and s['fill'] < 0.35

def _is_person(s):
    # tall, not a wide sofa, not a painted door, not a slim tower
    if s['fill'] > 0.35 and s['area'] > 8000:
        return False
    if _is_tower(s) or s['w'] < 85 or s['h'] > 3.2 * s['w']:
        return False
    return s['h'] >= 120 and s['h'] >= 1.15 * s['w'] and s['w'] <= 280

def _is_filled(s):
    return s['fill'] > 0.35 and s['area'] > 3000

def _is_textish(s):
    return s['h'] <= 85 and s['w'] <= 180 and s['area'] < 4000

def _merge_pass(lab, stats):
    # 1) very small fragments to the nearest host
    changed = True
    guard = 0
    while changed and guard < 40:
        changed = False
        guard += 1
        items = list(stats.values())
        small = [s for s in items if s['area'] < 320 or (s['w'] < 30 and s['h'] < 30)]
        big = [s for s in items if s not in small] or items
        for s in small:
            if s['id'] not in stats:
                continue
            tgt = min((b for b in big if b['id'] != s['id'] and b['id'] in stats),
                      key=lambda b: (b['cx'] - s['cx']) ** 2 + (b['cy'] - s['cy']) ** 2,
                      default=None)
            if tgt is None:
                continue
            d = math.hypot(tgt['cx'] - s['cx'], tgt['cy'] - s['cy'])
            if d < 100 or _min_dist(s, tgt) < 28:
                _merge_labels(lab, stats, tgt['id'], s['id'])
                changed = True

    # 2) letters of the same word (same baseline, small gap)
    changed = True
    guard = 0
    while changed and guard < 25:
        changed = False
        guard += 1
        texts = [s for s in stats.values() if _is_textish(s)]
        for i, a in enumerate(texts):
            if a['id'] not in stats:
                continue
            for b in texts[i + 1:]:
                if b['id'] not in stats:
                    continue
                if abs((a['y0'] + a['y1']) / 2 - (b['y0'] + b['y1']) / 2) > 24:
                    continue
                gap = max(0, max(a['x0'] - b['x1'], b['x0'] - a['x1']))
                if gap > 36:
                    continue
                x0, y0, x1, y1 = _union(a, b)
                if (y1 - y0) > 95:
                    continue
                _merge_labels(lab, stats, a['id'], b['id'])
                changed = True
                break
            if changed:
                break

    # 3) vertical person parts (head + torso), never two side-by-side people
    changed = True
    guard = 0
    while changed and guard < 12:
        changed = False
        guard += 1
        items = list(stats.values())
        def plike(s):
            if _is_tower(s) or s['fill'] >= 0.35:
                return False
            return s['w'] <= 320 and s['h'] <= 520 and (s['h'] >= 70 or s['w'] >= 40)
        for i, a in enumerate(items):
            if a['id'] not in stats or not plike(a):
                continue
            for b in items[i + 1:]:
                if b['id'] not in stats or not plike(b):
                    continue
                if max(a['w'], b['w']) > 1.85 * min(a['w'], b['w']) + 8:
                    continue
                ox = min(a['x1'], b['x1']) - max(a['x0'], b['x0'])
                if ox < 0.55 * min(a['w'], b['w']):
                    continue
                if a['y1'] < b['y0']:
                    gap = b['y0'] - a['y1']
                elif b['y1'] < a['y0']:
                    gap = a['y0'] - b['y1']
                else:
                    gap = 0
                if gap > 36:
                    continue
                mw = max(a['x1'], b['x1']) - min(a['x0'], b['x0'])
                mh = max(a['y1'], b['y1']) - min(a['y0'], b['y0'])
                if mw > 340 or mh > 580:
                    continue
                _merge_labels(lab, stats, a['id'], b['id'])
                changed = True
                break
            if changed:
                break

    # 3b) a detached head sits just above its body, not on the window behind it
    items = list(stats.values())
    for s in items:
        if s['id'] not in stats:
            continue
        headish = 40 <= s['w'] <= 200 and 40 <= s['h'] <= 200 and s['fill'] < 0.35
        if not headish:
            continue
        best, bd = None, 1e9
        for t in list(stats.values()):
            if t['id'] == s['id']:
                continue
            if not _is_person(t) and not (t['h'] >= 140 and t['w'] <= 320):
                continue
            # head roughly above the body's top, similar mid-x
            tcx = (t['x0'] + t['x1']) / 2
            scx = (s['x0'] + s['x1']) / 2
            if abs(scx - tcx) > 0.5 * t['w'] + 20:
                continue
            if not (t['y0'] - 130 <= s['cy'] <= t['y0'] + 40):
                continue
            d = _min_dist(s, t)
            if d < bd:
                bd, best = d, t
        if best is not None and bd < 80:
            _merge_labels(lab, stats, best['id'], s['id'])

    # 4) cushion, sparkle, wave, word sitting on / inside a larger host
    for s in list(stats.values()):
        if s['id'] not in stats:
            continue
        if s['area'] > 4500 or s['w'] > 220:
            continue
        if _is_person(s):
            continue
        best, bd = None, 1e9
        for t in list(stats.values()):
            if t['id'] == s['id'] or t['area'] < s['area'] * 1.3:
                continue
            ox = min(s['x1'], t['x1']) - max(s['x0'], t['x0'])
            oy = min(s['y1'], t['y1']) - max(s['y0'], t['y0'])
            contained = ox > 0.55 * s['w'] and oy > 0.25 * s['h']
            sitting = ox > 0.45 * s['w'] and _min_dist(s, t) < 20
            if contained or sitting:
                d = _min_dist(s, t)
                if d < bd:
                    bd, best = d, t
        if best is not None and bd < 48:
            if _is_filled(best) and s['area'] > 800:
                continue
            if _is_person(best) is False and s['area'] > 900 and s['h'] > 80:
                continue  # a body fragment joins a person (3/3b), not a lamp or door
            _merge_labels(lab, stats, best['id'], s['id'])

    # 5) adjacent architecture (two floors of a palazzo, curtain + window).
    # Never a person, never a painted door with a person, never two towers
    # that only sit side by side with a gap.
    changed = True
    guard = 0
    while changed and guard < 20:
        changed = False
        guard += 1
        items = list(stats.values())
        for i, a in enumerate(items):
            if a['id'] not in stats or _is_person(a) or a['fill'] > 0.35:
                continue
            for b in items[i + 1:]:
                if b['id'] not in stats or _is_person(b) or b['fill'] > 0.35:
                    continue
                d = _min_dist(a, b)
                if d > 16:
                    continue
                x0, y0, x1, y1 = _union(a, b)
                mw, mh = x1 - x0, y1 - y0
                if mw > 380 or mh > 560:
                    continue
                # a tower stays its own figure (don't glue it to the palazzo or a walker)
                if _is_tower(a) or _is_tower(b) or _is_filled(a) or _is_filled(b):
                    continue
                # only vertical stacks (two floors of a palazzo, a curtain over a sill)
                ox = min(a['x1'], b['x1']) - max(a['x0'], b['x0'])
                if a['y1'] < b['y0']:
                    ygap = b['y0'] - a['y1']
                elif b['y1'] < a['y0']:
                    ygap = a['y0'] - b['y1']
                else:
                    ygap = 0
                stacked = ox > 0.45 * min(a['w'], b['w']) and ygap <= 24
                if not stacked:
                    continue
                _merge_labels(lab, stats, a['id'], b['id'])
                changed = True
                break
            if changed:
                break
    return lab, stats

def _order_figures(centroids, lefts=None):
    """Left to right (by left edge, then centroid), so a tower next to a palazzo
    is drawn before the hand walks off to the right of the scene."""
    n = len(centroids)
    if not n:
        return []
    xs = lefts if lefts is not None else [c[0] for c in centroids]
    return sorted(range(n), key=lambda i: (xs[i], centroids[i][1], centroids[i][0]))

def reorder(art, root):
    polys = _polys(art['path'])
    if len(polys) < 2:
        return art
    ink, accent, im = _ink(art, root)
    if ink is None:
        return art
    lab = _labels_from_ink(ink)
    stats = _comp_stats(lab)
    if not stats:
        return art
    lab, stats = _merge_pass(lab, stats)
    pieces = _pieces(polys)
    if not pieces:
        return art
    H, W = lab.shape
    labels = []
    for pc in pieces:
        votes = []
        for x, y in pc:
            xi, yi = int(round(x)), int(round(y))
            if 0 <= xi < W and 0 <= yi < H:
                v = int(lab[yi, xi])
                if v > 0:
                    votes.append(v)
        if votes:
            labels.append(max(set(votes), key=votes.count))
        else:
            cx = sum(p[0] for p in pc) / len(pc)
            cy = sum(p[1] for p in pc) / len(pc)
            best, bd = None, 1e18
            for s in stats.values():
                d = (s['cx'] - cx) ** 2 + (s['cy'] - cy) ** 2
                if d < bd:
                    bd, best = d, s['id']
            labels.append(best if best is not None else 0)

    buckets = defaultdict(list)
    for i, lab_i in enumerate(labels):
        buckets[lab_i].append(i)

    figs = []
    for lab_i, idxs in buckets.items():
        pts = [p for i in idxs for p in pieces[i]]
        xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
        x0 = min(xs)
        if lab_i in stats:
            s = stats[lab_i]
            cx, cy, w, h = s['cx'], s['cy'], s['w'], s['h']
        else:
            cx = sum(xs) / len(xs)
            cy = sum(ys) / len(ys)
            w = max(xs) - min(xs); h = max(ys) - min(ys)
        text = h < 90 and w > 1.6 * h
        figs.append((lab_i, idxs, (cx, cy), text, x0))
    figs.sort(key=lambda f: (f[4], f[2][1], f[2][0]))
    cents = [f[2] for f in figs]
    lefts = [f[4] for f in figs]
    order = _order_figures(cents, lefts)
    total = _length(art['path']) or 1
    new, breaks, done = [], [], 0.0
    for fi in order:
        lab_i, idxs, _, text, _x0 = figs[fi]
        pls = [list(pieces[i]) for i in idxs]
        seq = (sorted(range(len(pls)), key=lambda i: min(p[0] for p in pls[i]))
               if text else _chain(pls, range(len(pls))))
        for i in seq:
            new += pls[i] + [None]
            done += _plen(pls[i])
        breaks.append(round(done / total, 8))
    if not new:
        return art
    if breaks:
        breaks[-1] = 1.0
    out = dict(art); out['path'] = new; out['breaks'] = breaks
    return out
