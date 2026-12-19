"""Render the CookieBridge icon set from a single 1024px composition."""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src" / "icons"
MASTER = ROOT / "assets" / "icon-1024.png"
S = 1024


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def gradient(size, start, end, angle=45):
    img = Image.new("RGBA", (size, size))
    px = img.load()
    rad = math.radians(angle)
    dx, dy = math.cos(rad), math.sin(rad)
    denom = abs(dx) + abs(dy)
    for y in range(size):
        for x in range(size):
            t = ((x / max(1, size - 1)) * dx + (y / max(1, size - 1)) * dy) / denom + 0.5
            px[x, y] = lerp(start, end, max(0.0, min(1.0, t)))
    return img


def radial_glow(size, color, center, radius, strength=1.0):
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = center
    steps = 18
    for i in range(steps, 0, -1):
        r = radius * i / steps
        alpha = int(color[3] * strength * (1 - i / steps) ** 1.6)
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=color[:3] + (alpha,))
    return layer.filter(ImageFilter.GaussianBlur(radius / 10))


def bezier(p0, p1, p2, count=160):
    points = []
    for i in range(count + 1):
        t = i / count
        x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t ** 2 * p2[0]
        y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t ** 2 * p2[1]
        points.append((x, y))
    return points


def draw_bridge(img):
    points = bezier((226, 648), (512, 300), (798, 648))
    draw = ImageDraw.Draw(img)
    for i in range(len(points) - 1):
        t = i / max(1, len(points) - 1)
        color = lerp((169, 255, 233), (111, 157, 255), t)
        draw.line([points[i], points[i + 1]], fill=color + (255,), width=44, joint="curve")
    for p, color in ((points[0], (169, 255, 233)), (points[-1], (111, 157, 255))):
        draw.ellipse((p[0] - 22, p[1] - 22, p[0] + 22, p[1] + 22), fill=color + (255,))

    # Deck line under the arch.
    deck = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ddraw = ImageDraw.Draw(deck)
    for x in range(252, 772):
        t = (x - 252) / 520
        color = lerp((169, 255, 233), (111, 157, 255), t)
        ddraw.line([(x, 738), (x + 1, 738)], fill=color + (150,), width=18)
    deck = deck.filter(ImageFilter.GaussianBlur(0.6))
    img.alpha_composite(deck)

    # Cookie dot: a soft mint bead resting on the bridge.
    bead = radial_glow(S, (169, 255, 233, 255), (512, 500), 170, 0.72)
    img.alpha_composite(bead)
    draw = ImageDraw.Draw(img)
    draw.ellipse((464, 452, 560, 548), fill=(198, 255, 240, 255))
    draw.ellipse((482, 470, 542, 530), fill=(125, 238, 210, 255))
    draw.arc((476, 464, 548, 536), 200, 320, fill=(255, 255, 255, 180), width=5)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    MASTER.parent.mkdir(parents=True, exist_ok=True)
    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # Rounded app tile with a diagonal deep-navy gradient.
    tile = gradient(S, (5, 10, 20), (12, 24, 40), angle=52)
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((32, 32, S - 32, S - 32), radius=232, fill=255)
    base.alpha_composite(Image.composite(tile, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

    # Aurora light: teal from the upper left, blue from the right, violet below.
    base.alpha_composite(radial_glow(S, (50, 220, 186, 255), (250, 170), 480, 0.55))
    base.alpha_composite(radial_glow(S, (86, 130, 255, 255), (820, 220), 420, 0.45))
    base.alpha_composite(radial_glow(S, (140, 100, 255, 255), (760, 830), 360, 0.26))

    # Keep the aurora inside the tile.
    clipped = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    clipped.paste(base, (0, 0), mask)
    base = clipped

    draw_bridge(base)

    # Top glass highlight.
    sheen = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sheen)
    sd.ellipse((120, -260, 940, 300), fill=(255, 255, 255, 44))
    sheen = sheen.filter(ImageFilter.GaussianBlur(48))
    sheen.putalpha(Image.composite(sheen.getchannel("A"), Image.new("L", (S, S), 0), mask))
    base.alpha_composite(sheen)

    # Gradient rim.
    rim = gradient(S, (220, 255, 249), (128, 166, 255), angle=60)
    rim_mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(rim_mask).rounded_rectangle((32, 32, S - 32, S - 32), radius=232, outline=255, width=9)
    base.alpha_composite(Image.composite(rim, Image.new("RGBA", (S, S), (0, 0, 0, 0)), rim_mask))

    # Inner soft rim for thickness.
    inner = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(inner).rounded_rectangle((58, 58, S - 58, S - 58), radius=208, outline=(255, 255, 255, 26), width=3)
    base.alpha_composite(inner)

    base.save(MASTER)
    for size in (16, 32, 48, 128):
        icon = base.resize((size, size), Image.LANCZOS)
        icon.save(OUT / f"icon{size}.png", optimize=True)
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
