#!/usr/bin/env python3
"""Macht aus einem Posenbogen für den Fechtkampf einen Bildstreifen.

Aufruf:
    python3 tools/figuren_freistellen.py bogen.jpg client/public/assets/fechten/pirat.webp

Der Bogen zeigt dieselbe Figur sechsmal auf Magenta (#FF00FF), drei Spalten und
zwei Reihen, immer mit Blick nach rechts, in dieser Reihenfolge:
stehen, angreifen, abwehren / getroffen, lachen, ins Wasser fallen.

Heraus kommt ein Streifen aus sechs gleich großen Feldern. In jedem Feld stehen
die Füße an derselben Stelle (ANCHOR), damit die Figur beim Wechsel der Pose
nicht springt. Die Feldgröße steht noch einmal in client/src/fencePanel.ts.

Braucht Pillow, numpy und scipy.
"""
import sys

import numpy as np
from PIL import Image
from rahmen_freistellen import cut_out
from scipy import ndimage

CELL = (560, 480)
ANCHOR = (210, 470)
# So groß ist die Figur im Bogen: Alle Bögen werden auf diese Breite gebracht.
SHEET_WIDTH = 1248


def main() -> None:
    source, target = sys.argv[1:3]
    sheet = cut_out(source)
    if sheet.width != SHEET_WIDTH:
        sheet = sheet.resize((SHEET_WIDTH, round(sheet.height * SHEET_WIDTH / sheet.width)), Image.LANCZOS)
    pixels = np.array(sheet)
    solid = pixels[..., 3] > 40
    # Was zusammenhängt, gehört zusammen. Säbel und Hut in der Luft liegen näher an ihrer Figur als an jeder anderen.
    labels, count = ndimage.label(ndimage.binary_dilation(solid, iterations=2))
    centres = ndimage.center_of_mass(solid, labels, range(1, count + 1))
    pose_of = np.zeros(count + 1, int) - 1
    for number, (y, x) in enumerate(centres, start=1):
        if np.count_nonzero(solid & (labels == number)) < 12:
            continue
        pose_of[number] = min(2, int(x * 3 / sheet.width)) + 3 * min(1, int(y * 2 / sheet.height))
    pose = pose_of[labels]

    strip = Image.new("RGBA", (CELL[0] * 6, CELL[1]))
    for index in range(6):
        part = pixels.copy()
        part[..., 3] = np.where(pose == index, part[..., 3], 0)
        rows, columns = np.where(part[..., 3] > 40)
        top, bottom, left, right = rows.min(), rows.max(), columns.min(), columns.max()
        if index == 5:
            # Im Fallen gibt es keine Füße: Die Mitte der Figur zählt.
            foot = (left + right) // 2
        else:
            low = columns[rows > bottom - 0.12 * (bottom - top)]
            foot = (low.min() + low.max()) // 2
        figure = Image.fromarray(part).crop((left, top, right + 1, bottom + 1))
        x, y = ANCHOR[0] - (foot - left), ANCHOR[1] - (bottom - top)
        if x < 0 or y < 0 or x + figure.width > CELL[0]:
            print(f"Achtung: Pose {index + 1} passt nicht ins Feld ({x}, {y}, {figure.size}).")
        cell = Image.new("RGBA", CELL)
        cell.paste(figure, (x, y))
        strip.paste(cell, (index * CELL[0], 0))
    strip.save(target, quality=86, method=6)
    print(target, strip.size)


main()
