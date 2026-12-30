#!/usr/bin/env python3
"""Macht aus einem Bogen mit mehreren Bildern auf Magenta einen Bildstreifen für die Rätsel am Schatzort.

Aufruf:
    python3 tools/raetselbilder.py bogen.jpg spalten zeilen feldgroesse ausrichtung ziel.webp

ausrichtung: "fuss" stellt alle Figuren mit den Füßen auf dieselbe Linie und zeigt sie gleich groß,
"mitte" setzt jeden Gegenstand für sich in die Mitte seines Feldes und füllt es aus.

Heraus kommt ein Streifen aus gleich großen, quadratischen Feldern, in der Reihenfolge des Bogens.
Die Reihenfolge steht noch einmal in client/src/puzzleArt.ts. Braucht Pillow, numpy und scipy.
"""
import sys

import numpy as np
from PIL import Image
from rahmen_freistellen import cut_out
from scipy import ndimage


def main() -> None:
    source, cols, rows, cell, align, target = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6]
    sheet = cut_out(source)
    pixels = np.array(sheet)
    solid = pixels[..., 3] > 40
    labels, count = ndimage.label(ndimage.binary_dilation(solid, iterations=3))
    centres = ndimage.center_of_mass(solid, labels, range(1, count + 1))
    owner = np.zeros(count + 1, int) - 1
    for number, (y, x) in enumerate(centres, start=1):
        if np.count_nonzero(solid & (labels == number)) >= 25:
            owner[number] = min(cols - 1, int(x * cols / sheet.width)) + cols * min(rows - 1, int(y * rows / sheet.height))
    place = owner[labels]

    parts = []
    for index in range(cols * rows):
        part = pixels.copy()
        part[..., 3] = np.where(place == index, part[..., 3], 0)
        ys, xs = np.where(part[..., 3] > 40)
        parts.append(Image.fromarray(part).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)))
    room = cell * 0.96
    shared = min(room / max(p.width for p in parts), room / max(p.height for p in parts))
    strip = Image.new("RGBA", (cell * len(parts), cell))
    for index, part in enumerate(parts):
        scale = shared if align == "fuss" else min(room / part.width, room / part.height)
        part = part.resize((max(1, round(part.width * scale)), max(1, round(part.height * scale))), Image.LANCZOS)
        y = cell - part.height - round(cell * 0.02) if align == "fuss" else (cell - part.height) // 2
        strip.alpha_composite(part, (index * cell + (cell - part.width) // 2, y))
    strip.save(target, quality=88, method=6)
    print(target, strip.size)


if __name__ == "__main__":
    main()
