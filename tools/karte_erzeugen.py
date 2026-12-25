#!/usr/bin/env python3
"""Erzeugt die Landkarte in data/world.json aus echten Küstenlinien.

Vorlage sind die gemeinfreien Daten von Natural Earth (naturalearthdata.com),
Dateien ne_10m_land.geojson und ne_10m_minor_islands.geojson, zu finden unter
https://github.com/nvkelso/natural-earth-vector/tree/master/geojson

Aufruf für die ganze Karibik, von Yucatán bis Barbados:

    python3 tools/karte_erzeugen.py --west -89 --nord 27 --spalten 124 --zeilen 72 \\
        --grad 0.25 ne_10m_land.geojson ne_10m_minor_islands.geojson

(Bis Etappe 6 war es nur das Kerngebiet Jamaika, Ostkuba, Hispaniola:
--west -80 --nord 22 --spalten 48 --zeilen 22.)

Das Skript ersetzt in data/world.json nur "rows" und "region". Ein Zeichen
steht für einen Block (blockTiles x blockTiles Kacheln). Kleine Berichtigungen
(eine Insel, die durchs Raster fällt, oder eine Meerenge, die zugewachsen ist)
stehen in tools/karte_korrekturen.json mit Längen- und Breitengrad, damit sie
auch bei einem größeren Ausschnitt gelten.

Achtung: Ändert sich der Ausschnitt, verschieben sich alle Kacheln. Dann
müssen Startplätze und Beschriftungen in world.json sowie die Häfen in
ports.json neu gesetzt werden. Der Server meldet beim Start, was nicht passt.
"""

import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD_FILE = os.path.join(HERE, "..", "data", "world.json")
FIXES_FILE = os.path.join(HERE, "karte_korrekturen.json")

# So viele Messpunkte je Block und Richtung. Der Block wird Land, wenn
# mindestens SCHWELLE der Punkte auf Land liegen.
PUNKTE = 6
SCHWELLE = 0.38


def rings(path):
    """Alle Ringe (äußere und Löcher) aller Flächen einer GeoJSON-Datei."""
    with open(path, encoding="utf-8") as handle:
        data = json.load(handle)
    for feature in data["features"]:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        for polygon in polygons:
            for ring in polygon:
                yield ring


def main():
    parser = argparse.ArgumentParser(description="Landkarte aus Natural-Earth-Daten erzeugen")
    parser.add_argument("dateien", nargs="+", help="GeoJSON-Dateien mit Landflächen")
    parser.add_argument("--west", type=float, required=True, help="linker Rand in Grad (West ist negativ)")
    parser.add_argument("--nord", type=float, required=True, help="oberer Rand in Grad")
    parser.add_argument("--spalten", type=int, required=True, help="Breite in Blöcken")
    parser.add_argument("--zeilen", type=int, required=True, help="Höhe in Blöcken")
    parser.add_argument("--grad", type=float, default=0.25, help="Grad je Block")
    parser.add_argument("--nur-zeigen", action="store_true", help="Karte nur ausgeben, world.json nicht ändern")
    args = parser.parse_args()

    cols, rows, step = args.spalten, args.zeilen, args.grad
    east = args.west + cols * step
    south = args.nord - rows * step

    # Breitengrade aller Messzeilen. Für jede wird gesammelt, wo Küstenlinien
    # sie kreuzen. Ein Punkt liegt auf Land, wenn links von ihm eine ungerade
    # Zahl von Kreuzungen liegt.
    sample_lats = [args.nord - (r + (i + 0.5) / PUNKTE) * step for r in range(rows) for i in range(PUNKTE)]
    crossings = [[] for _ in sample_lats]
    sub = step / PUNKTE

    for path in args.dateien:
        for ring in rings(path):
            lats = [p[1] for p in ring]
            if max(lats) < south or min(lats) > args.nord:
                continue
            lons = [p[0] for p in ring]
            if max(lons) < args.west:
                continue
            for i in range(len(ring) - 1):
                x1, y1 = ring[i][0], ring[i][1]
                x2, y2 = ring[i + 1][0], ring[i + 1][1]
                if y1 == y2:
                    continue
                low, high = (y1, y2) if y1 < y2 else (y2, y1)
                if high < south or low > args.nord:
                    continue
                # Messzeilen zwischen low und high (Zeile 0 liegt im Norden).
                first = max(0, int((args.nord - high) / sub - 0.5))
                last = min(len(sample_lats) - 1, int((args.nord - low) / sub + 0.5))
                for k in range(first, last + 1):
                    lat = sample_lats[k]
                    if low <= lat < high:
                        crossings[k].append(x1 + (lat - y1) / (y2 - y1) * (x2 - x1))

    for line in crossings:
        line.sort()

    def is_land(lon, k):
        count = 0
        for x in crossings[k]:
            if x > lon:
                break
            count += 1
        return count % 2 == 1

    grid = []
    for r in range(rows):
        line = []
        for c in range(cols):
            hits = 0
            for i in range(PUNKTE):
                for j in range(PUNKTE):
                    lon = args.west + (c + (j + 0.5) / PUNKTE) * step
                    if is_land(lon, r * PUNKTE + i):
                        hits += 1
            line.append(hits / (PUNKTE * PUNKTE) >= SCHWELLE)
        grid.append(line)

    if os.path.exists(FIXES_FILE):
        with open(FIXES_FILE, encoding="utf-8") as handle:
            for fix in json.load(handle):
                c = int((fix["lon"] - args.west) / step)
                r = int((args.nord - fix["lat"]) / step)
                if 0 <= c < cols and 0 <= r < rows:
                    grid[r][c] = bool(fix["land"])

    # Gewässer ohne Verbindung zum größten Meer werden Land: der Pazifik hinter
    # Mittelamerika, der Maracaibo-See, kleine Seen. Dort käme kein Schiff je
    # wieder heraus.
    seen = [[False] * cols for _ in range(rows)]
    waters = []
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] or seen[r][c]:
                continue
            stack, cells = [(r, c)], []
            seen[r][c] = True
            while stack:
                y, x = stack.pop()
                cells.append((y, x))
                for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                    if 0 <= ny < rows and 0 <= nx < cols and not grid[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        stack.append((ny, nx))
            waters.append(cells)
    waters.sort(key=len, reverse=True)
    for cells in waters[1:]:
        y, x = cells[0]
        print(f"Abgeschlossenes Gewässer wird Land: {len(cells)} Blöcke bei {args.west + x * step}°, {args.nord - y * step}°")
        for y, x in cells:
            grid[y][x] = True

    text = ["".join("#" if cell else "." for cell in line) for line in grid]
    print(f"Ausschnitt: {args.west}° bis {east}° Länge, {south}° bis {args.nord}° Breite")
    print("     " + "".join(str(c // 10 % 10) for c in range(cols)))
    print("     " + "".join(str(c % 10) for c in range(cols)))
    for r, line in enumerate(text):
        print(f"{r:3d}  {line}")

    if args.nur_zeigen:
        return
    with open(WORLD_FILE, encoding="utf-8") as handle:
        world = json.load(handle)
    world["region"] = {"west": args.west, "north": args.nord, "degreesPerBlock": step}
    world["rows"] = text
    # Die Landschaft muss so groß sein wie die Karte und darf nur auf Land liegen.
    # Passt sie nicht mehr, wird sie geleert und muss neu eingetragen werden.
    landscape = world.get("landscape", [])
    fits = len(landscape) == rows and all(len(line) == cols for line in landscape)
    if fits:
        landscape = ["".join(z if text[r][c] == "#" else "." for c, z in enumerate(line)) for r, line in enumerate(landscape)]
    else:
        landscape = ["." * cols for _ in range(rows)]
        print("Die Landschaft passte nicht mehr zur Karte und wurde geleert.", file=sys.stderr)
    world["landscape"] = landscape
    out = json.dumps(world, ensure_ascii=False, indent=2)
    # Kurze Einträge wieder in eine Zeile, damit die Datei lesbar bleibt.
    out = re.sub(r"\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]", r"[\1, \2]", out)
    out = re.sub(r"\{\s*((?:\"[a-zA-Z]+\": (?:\"[^\"\n]*\"|-?[\d.]+),?\s*)+)\}", lambda m: "{ " + " ".join(m.group(1).split()) + " }", out)
    with open(WORLD_FILE, "w", encoding="utf-8") as handle:
        handle.write(out + "\n")
    print(f"\n{os.path.normpath(WORLD_FILE)} geschrieben. Startplätze, Beschriftungen und Häfen prüfen!", file=sys.stderr)


if __name__ == "__main__":
    main()
