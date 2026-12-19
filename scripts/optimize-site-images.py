"""Turn the extension screenshots into lightweight web assets."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "screenshots"
OUT = ROOT / "site-src" / "assets" / "img"


def save_webp(source: str, target: str, width: int, quality: int = 84) -> None:
    image = Image.open(SRC / source).convert("RGB")
    if image.width > width:
        height = round(image.height * width / image.width)
        image = image.resize((width, height), Image.LANCZOS)
    image.save(OUT / target, "WEBP", quality=quality, method=6)
    print(target, image.size, (OUT / target).stat().st_size // 1024, "KB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    save_webp("popup-dark.png", "popup-dark.webp", 400)
    save_webp("popup-light.png", "popup-light.webp", 400)
    save_webp("popup-import.png", "popup-import.webp", 400)
    save_webp("options-dark.png", "options-dark.webp", 1200)
    save_webp("options-light.png", "options-light.webp", 1200)
    save_webp("options-sites.png", "options-sites.webp", 1200)

    for size in (32, 128):
        image = Image.open(ROOT / "src" / "icons" / f"icon{size}.png").convert("RGBA")
        image.save(OUT / f"icon-{size}.png", optimize=True)
    print("icons copied")


if __name__ == "__main__":
    main()
