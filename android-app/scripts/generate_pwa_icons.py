
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src/assets/branding/signbridge-logo.png"
OUTPUT = ROOT / "public/icons"

OUTPUT.mkdir(parents=True, exist_ok=True)

BACKGROUND = (255, 255, 255, 255)


def make_icon(size: int, filename: str, padding: float):
    image = Image.open(SOURCE).convert("RGBA")

    canvas = Image.new(
        "RGBA", (size, size), BACKGROUND
    )

    available = round(size * (1 - padding * 2))

    logo = ImageOps.contain(
        image,
        (available, available),
        Image.Resampling.LANCZOS,
    )

    position = (
        (size - logo.width) // 2,
        (size - logo.height) // 2,
    )

    canvas.alpha_composite(logo, position)
    canvas.convert("RGB").save(OUTPUT / filename, "PNG")


make_icon(192, "icon-192.png", 0.10)
make_icon(512, "icon-512.png", 0.10)

# Maskable: đặt logo trong vùng an toàn trung tâm.
make_icon(512, "icon-maskable-512.png", 0.23)

# iPhone/iPad.
make_icon(180, "apple-touch-icon.png", 0.10)

print("Generated SignBridge PWA icons.")
