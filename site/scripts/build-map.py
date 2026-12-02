"""Build the route map from the repo's street plate and public elevation/map tiles.

Run from the repository root with numpy, Pillow, requests and mapbox-vector-tile.
Map data: OpenStreetMap © contributors, via OpenFreeMap / OpenMapTiles.
Elevation: USGS 3DEP, via the Mapzen Terrain Tiles dataset on AWS.
"""

import io
import json
import math
from functools import cache
from pathlib import Path

import mapbox_vector_tile
import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter
from shapely.geometry import Polygon, box

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "site/public/map-data"
PLATE = ROOT / "video"
SIZE = 1600
GRID = 257
BOUNDS = (-122.536, 37.691, -122.341, 37.835)
TILES = "https://tiles.openfreemap.org/planet"
TERRAIN = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
SESSION = requests.Session()
SESSION.headers["User-Agent"] = "LLMuni-Map/1.0 (https://github.com/almajna/LLMuni)"


def merc(lon, lat):
    return (lon + 180) / 360, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2


WEST, NORTH = merc(BOUNDS[0], BOUNDS[3])
EAST, SOUTH = merc(BOUNDS[2], BOUNDS[1])
WIDTH = EAST - WEST
DEPTH = SOUTH - NORTH
TALL = round(SIZE * DEPTH / WIDTH)


def get(url):
    response = SESSION.get(url, timeout=25)
    response.raise_for_status()
    return response.content


def jobs(zoom, scope):
    x0, y0 = merc(scope[0], scope[3])
    x1, y1 = merc(scope[2], scope[1])
    n = 2**zoom
    for y in range(math.floor(y0 * n), math.floor(y1 * n) + 1):
        for x in range(math.floor(x0 * n), math.floor(x1 * n) + 1):
            yield x, y


@cache
def tile(template, zoom, x, y):
    return mapbox_vector_tile.decode(
        get(template.format(z=zoom, x=x, y=y)), default_options={"y_coord_down": True}
    )


def points(ring, zoom, x, y, extent):
    n = 2**zoom
    return [
        (((x + a / extent) / n - WEST) / WIDTH, ((y + b / extent) / n - NORTH) / DEPTH)
        for a, b in ring
    ]


def rings(feature):
    geometry = feature["geometry"]
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiPolygon":
        return geometry["coordinates"]
    return []


def mask(template, layer_id):
    result = Image.new("L", (SIZE, TALL))
    draw = ImageDraw.Draw(result)
    for x, y in jobs(13, BOUNDS):
        layer = tile(template, 13, x, y).get(layer_id)
        if not layer:
            continue
        for feature in layer["features"]:
            for polygon in rings(feature):
                for i, ring in enumerate(polygon):
                    coords = [(u * SIZE, v * TALL) for u, v in points(ring, 13, x, y, layer["extent"])]
                    draw.polygon(coords, fill=255 if i == 0 else 0)
    return result


def elevations():
    zoom = 14
    coords = list(jobs(zoom, BOUNDS))
    left, top = map(min, zip(*coords))
    right, bottom = map(max, zip(*coords))
    mosaic = Image.new("RGB", ((right - left + 1) * 256, (bottom - top + 1) * 256))
    for x, y in coords:
        img = Image.open(io.BytesIO(get(f"{TERRAIN}/{zoom}/{x}/{y}.png")))
        mosaic.paste(img.convert("RGB"), ((x - left) * 256, (y - top) * 256))
    rgb = np.asarray(mosaic, dtype=np.float32)
    meters = rgb[:, :, 0] * 256 + rgb[:, :, 1] + rgb[:, :, 2] / 256 - 32768
    scale = 2**zoom * 256
    crop = (WEST * scale - left * 256, NORTH * scale - top * 256,
            EAST * scale - left * 256, SOUTH * scale - top * 256)
    return Image.fromarray(meters).resize((SIZE, TALL), Image.Resampling.BILINEAR, box=crop)


def save_plates(land, alpha):
    # The diagram uses a quieter base than the routes, in both screen and print.
    for name, tone in [("surface", land), ("surface-print", 269 - land)]:
        img = Image.fromarray(np.uint8(np.clip(tone, 0, 255))).convert("RGB")
        img.putalpha(alpha)
        img.save(OUTPUT / f"{name}.webp", quality=91, method=6)


def texture(dem, water, parks):
    meta = json.loads((PLATE / "src/data/basemap.json").read_text())
    left, top = merc(meta["lon0"], meta["lat1"])
    right, bottom = merc(meta["lon1"], meta["lat0"])
    src = Image.open(PLATE / "public/basemap.png").convert("RGB").getchannel("G")
    streets = Image.new("L", (SIZE, TALL), 17)
    streets.paste(
        src.resize((round((right - left) / WIDTH * SIZE), round((bottom - top) / DEPTH * TALL)),
                   Image.Resampling.LANCZOS),
        (round((left - WEST) / WIDTH * SIZE), round((top - NORTH) / DEPTH * TALL)),
    )
    road = np.clip((np.asarray(streets, dtype=float) - 17) / 52, 0, 1)
    height = np.maximum(0, np.asarray(dem))
    shade = np.clip(height / 250, 0, 1)
    contour = np.maximum(0, 1 - abs(height % 14 - 7) / 0.85) * (height > 12)
    park = np.asarray(parks) / 255
    sea = np.asarray(water) / 255
    edge = (np.asarray(water.filter(ImageFilter.MaxFilter(5))) / 255 - sea)
    land = 33 + shade * 6 + road * 60 - park * 5 - contour * 3 + edge * 28
    save_plates(land, water.point(lambda value: 255 - value))
    dem = Image.fromarray(np.float32(np.maximum(0, height) * (1 - sea)))
    np.asarray(dem.resize((GRID, GRID), Image.Resampling.BILINEAR)).round().astype("<u2").tofile(OUTPUT / "heights.bin")


def buildings(template):
    out = []
    city = box(0, 0, 1, 1)
    # Citywide tile buildings are limited to larger footprints; low-rise blocks remain visible as streets.
    for x, y in jobs(14, BOUNDS):
        layer = tile(template, 14, x, y).get("building")
        if not layer:
            continue
        extent = layer["extent"]
        for f in layer["features"]:
            h = f["properties"].get("render_height", 6)
            for polygon in rings(f):
                ring = polygon[0]
                xs, ys = zip(*ring)
                # Tiles overlap at the edges. Keep the copy belonging to the footprint's center.
                if not (0 <= (min(xs) + max(xs)) / 2 < extent and 0 <= (min(ys) + max(ys)) / 2 < extent):
                    continue
                footprint = Polygon(points(ring, 14, x, y, extent)).simplify(0.00013)
                if footprint.is_empty or not city.covers(footprint) or not footprint.is_valid:
                    continue
                if h < 14 and footprint.area < 0.000008:
                    continue
                out.append([round(h, 1), *[round(k, 5) for xy in list(footprint.exterior.coords)[:-1] for k in xy]])
    (OUTPUT / "buildings.json").write_text(json.dumps(out, separators=(",", ":")))
    print(f"{len(out)} building footprints")


def main():
    OUTPUT.mkdir(exist_ok=True)
    template = json.loads(get(TILES))["tiles"][0]
    print(f"Vector tiles: {template}")
    dem = elevations()
    texture(dem, mask(template, "water"), mask(template, "park"))
    buildings(template)
    (ROOT / "site/src/map-extent.json").write_text(json.dumps({"bounds": BOUNDS, "grid": GRID, "ratio": DEPTH / WIDTH, "vector_tiles": template}))
    print(f"Map assets written to {OUTPUT}")


if __name__ == "__main__":
    main()
