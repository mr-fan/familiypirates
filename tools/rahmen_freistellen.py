#!/usr/bin/env python3
"""Stellt ein Rahmenbild frei: Magenta wird durchsichtig, der Rand wird abgeschnitten.

Aufruf:
    python3 tools/rahmen_freistellen.py eingang.jpg client/public/assets/oberflaeche/rahmen_neu.webp [--fuellen]

Bildgeneratoren liefern Rahmen meist auf einfarbigem Magenta (#FF00FF) statt mit
durchsichtigem Hintergrund. Dieses Werkzeug nimmt die Farbe heraus, entfernt den
rosa Saum an den Kanten und schneidet auf den Inhalt zu. Zum Schluss nennt es
die Dicke des Rahmens: Die braucht man für `border-image` in `style.css`.

Mit --fuellen bekommt das Innere die Pergamentfarbe der Tafeln. So kann ein
Fenster den Rahmen mit `border-image ... fill` als Hintergrund benutzen.

Braucht Pillow und numpy.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw

PARCHMENT = (251, 233, 198, 255)


def cut_out(path: str) -> Image.Image:
    source = Image.open(path)
    if source.mode == "RGBA" and np.array(source.split()[-1]).min() < 250:
        return source  # hat schon einen durchsichtigen Hintergrund
    pixels = np.array(source.convert("RGB")).astype(float)
    red, green, blue = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    magenta = np.minimum(red, blue) - green  # wie sehr ein Pixel Magenta ist
    alpha = 1 - np.clip((magenta - 35) / (170 - 35), 0, 1)
    part = np.clip(alpha, 0.02, 1)[..., None]
    # Die Farbe ohne den Anteil des Hintergrunds, sonst bleibt ein rosa Saum.
    colour = np.clip((pixels - (1 - part) * np.array([255.0, 0.0, 255.0])) / part, 0, 255)
    return Image.fromarray(np.dstack([colour, alpha * 255]).astype(np.uint8), "RGBA")


def crop(image: Image.Image) -> Image.Image:
    alpha = np.array(image.split()[-1])
    rows, columns = np.where(alpha > 40)
    return image.crop((columns.min(), rows.min(), columns.max() + 1, rows.max() + 1))


def first_run(line: np.ndarray) -> int:
    """Länge des ersten deckenden Stücks einer Zeile oder Spalte."""
    solid = line > 60
    start = int(np.argmax(solid))
    rest = solid[start:]
    return int(np.argmax(~rest)) if (~rest).any() else len(rest)


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    image = crop(cut_out(sys.argv[1]))
    alpha = np.array(image.split()[-1])
    height, width = alpha.shape
    thick_x, thick_y = first_run(alpha[height // 2]), first_run(alpha[:, width // 2])
    if "--fuellen" in sys.argv:
        base = Image.new("RGBA", image.size, (0, 0, 0, 0))
        inset_x, inset_y = thick_x // 2, thick_y // 2
        ImageDraw.Draw(base).rectangle([inset_x, inset_y, width - inset_x - 1, height - inset_y - 1], fill=PARCHMENT)
        image = Image.alpha_composite(base, image)
    image.save(sys.argv[2], quality=92, method=6)
    print(f"{sys.argv[2]}: {width} x {height} Pixel, Rahmen links {thick_x} und oben {thick_y} Pixel dick.")
    print("Für border-image: Schnitt etwas größer als die Ecken wählen, also Dicke plus Eckschmuck.")


if __name__ == "__main__":
    main()
