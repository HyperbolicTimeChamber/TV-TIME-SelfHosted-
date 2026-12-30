"""
Rounds the outer corners of a font's strokes, leaving weight, widths and joins as they are. Makes the app's fonts
(sources: SIL Open Font License, no reserved names):
  pip install fonttools shapely brotli

  "Smooch Sans Round", from Smooch Sans (@expo-google-fonts/smooch-sans)
    python scripts/round-font.py SmoochSans_400Regular.ttf app/assets/fonts/SmoochSansRound_400Regular.ttf "Smooch Sans Round"

  "Nunito Narrow", from Nunito Sans (Nunito with flat ends, but with a width axis; github.com/google/fonts, ofl/nunitosans),
  for wght 500, 600, 700, 800, 900 and the italic at 500. wdth: 100 = Nunito's own width
    python scripts/round-font.py "NunitoSans[YTLC,opsz,wdth,wght].ttf" app/assets/fonts/NunitoNarrow_500Medium.ttf "Nunito Narrow" \\
      wght=500 wdth=92 opsz=12 YTLC=484
"""
import math
import sys
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

CURVE_STEPS = 10
WEIGHTS = {500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black"}
# A turn sharper than this is a corner, not a step of a curve
CORNER = math.radians(32)


def flatten(ops):
    contours, cur = [], []
    for op, a in ops:
        if op == "moveTo":
            cur = [a[0]]
        elif op == "lineTo":
            cur.append(a[0])
        elif op == "qCurveTo":
            start = cur[-1]
            for i in range(len(a) - 1):
                c = a[i]
                e = a[-1] if i == len(a) - 2 else ((c[0] + a[i + 1][0]) / 2, (c[1] + a[i + 1][1]) / 2)
                for k in range(1, CURVE_STEPS + 1):
                    t = k / CURVE_STEPS
                    cur.append(tuple((1 - t) ** 2 * start[j] + 2 * t * (1 - t) * c[j] + t * t * e[j] for j in (0, 1)))
                start = e
        elif op in ("closePath", "endPath"):
            contours.append(cur)
    return contours


def area(c):
    return sum(c[i - 1][0] * c[i][1] - c[i][0] * c[i - 1][1] for i in range(len(c))) / 2


def shape(contours):
    """Overlapping contours merged (TrueType: solids clockwise, holes the other way)"""
    polys = [(Polygon(c).buffer(0), area(c)) for c in contours if len(c) > 2]
    solid = unary_union([p for p, a in polys if a < 0])
    holes = unary_union([p for p, a in polys if a > 0])
    out = solid.difference(holes)
    return [orient(p, sign=-1) for p in getattr(out, "geoms", [out]) if not p.is_empty]


def clean(ring):
    pts = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > 0.6]
    # Points on a straight line go: corner distances are measured between real points
    out = []
    for i, p in enumerate(pts):
        a, b = pts[i - 1], pts[(i + 1) % len(pts)]
        if abs(turn(a, p, b)) > 0.004:
            out.append(p)
    return out


def turn(a, p, b):
    """Turn at p, positive = clockwise = a corner that sticks out of the ink"""
    x = math.atan2(p[1] - a[1], p[0] - a[0]) - math.atan2(b[1] - p[1], b[0] - p[0])
    return (x + math.pi) % (2 * math.pi) - math.pi


def round_ring(ring, radius):
    pts = clean(ring)
    n = len(pts)
    if n < 3:
        return pts
    turns = [turn(pts[i - 1], pts[i], pts[(i + 1) % n]) for i in range(n)]
    corner = [abs(t) > CORNER for t in turns]

    def walk(i, step, dist):
        """The point `dist` along the outline from corner i, and the points passed on the way"""
        passed, at, j = [], pts[i], i
        while True:
            j = (j + step) % n
            d = math.dist(at, pts[j])
            if d >= dist:
                t = dist / d
                return (at[0] + (pts[j][0] - at[0]) * t, at[1] + (pts[j][1] - at[1]) * t), passed
            dist -= d
            at = pts[j]
            passed.append(j)

    def run(i, step):
        """Outline length from corner i to the next corner; does that one stick out too?"""
        total, j = 0, i
        while True:
            k = (j + step) % n
            total += math.dist(pts[j], pts[k])
            j = k
            if corner[j] or j == i:
                return total, turns[j] > 0

    cuts, gone = {}, set()
    for i in range(n):
        if not (corner[i] and turns[i] > 0):
            continue
        tan = math.tan(min(turns[i], 2.6) / 2)
        d = radius * tan
        for step in (-1, 1):
            length, shared = run(i, step)
            # Two corners share a stroke's end: half each makes it a half circle
            d = min(d, length * (0.5 if shared else 0.8))
        a, before = walk(i, -1, d)
        b, after = walk(i, 1, d)
        gone.update(before, after)
        cuts[i] = (a, b, 4 / 3 * math.tan(turns[i] / 4) / tan)
    out = []
    for i in range(n):
        if i in cuts:
            a, b, k = cuts[i]
            v = pts[i]
            c1, c2 = (tuple(q[j] + (v[j] - q[j]) * k for j in (0, 1)) for q in (a, b))
            for s in range(9):
                t = s / 8
                u = 1 - t
                out.append(tuple(u**3 * a[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t**3 * b[j] for j in (0, 1)))
        elif i not in gone:
            out.append(pts[i])
    return out


def main(src, dst, family, *axes):
    font = TTFont(src)
    if axes:
        location = {k: float(v) for k, v in (a.split("=") for a in axes)}
        font = instantiateVariableFont(font, location)
    glyphs, glyf, done = font.getGlyphSet(), font["glyf"], {}
    pen = DecomposingRecordingPen(glyphs)
    glyphs["I"].draw(pen)
    xs = [x for c in flatten(pen.value) for x, _ in c]
    radius = (max(xs) - min(xs)) / 2
    for name in font.getGlyphOrder():
        if glyf[name].numberOfContours == 0:
            continue
        pen = DecomposingRecordingPen(glyphs)
        glyphs[name].draw(pen)
        out = TTGlyphPen(None)
        for poly in shape(flatten(pen.value)):
            for i, ring in enumerate((poly.exterior, *poly.interiors)):
                pts = [(round(x), round(y)) for x, y in Polygon(round_ring(list(ring.coords)[:-1], radius)).simplify(0.3).exterior.coords[:-1]]
                pts = [p for j, p in enumerate(pts) if p != pts[j - 1]]
                if len(pts) < 3:
                    continue
                if (area(pts) < 0) != (i == 0):
                    pts.reverse()
                out.moveTo(pts[0])
                for p in pts[1:]:
                    out.lineTo(p)
                out.closePath()
        done[name] = out.glyph()
    for name, glyph in done.items():
        glyph.recalcBounds(glyf)
        glyf[name] = glyph
        font["hmtx"][name] = (font["hmtx"][name][0], getattr(glyph, "xMin", 0))
    # Hinting of the old outlines
    for table in ("fpgm", "prep", "cvt ", "gasp", "hdmx", "LTSH", "VDMX"):
        if table in font:
            del font[table]
    names = font["name"]
    if axes:
        # The source's own names stop at its preset widths
        italic = font["post"].italicAngle != 0
        weight = WEIGHTS[int(location["wght"])]
        style = f"{weight} Italic" if italic else weight
        post = f"{family.replace(' ', '')}-{style.replace(' ', '')}"
        new = {1: f"{family} {weight}", 2: "Italic" if italic else "Regular", 3: post, 4: f"{family} {style}", 6: post, 16: family, 17: style}
        names.names = [r for r in names.names if r.nameID not in new and r.nameID < 18]
        for name_id, text in new.items():
            names.setName(text, name_id, 3, 1, 0x409)
        if "STAT" in font:
            del font["STAT"]
    else:
        source = names.getDebugName(16) or names.getDebugName(1)
        for record in names.names:
            if record.nameID in (1, 3, 4, 6, 16):
                text = record.toUnicode().replace(source, family)
                record.string = text.replace(source.replace(" ", ""), family.replace(" ", ""))
    if dst.endswith(".woff2"):
        font.flavor = "woff2"
    font.save(dst)


if __name__ == "__main__":
    main(*sys.argv[1:])
