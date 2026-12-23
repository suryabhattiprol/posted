#!/usr/bin/env python3
"""Fetch and bake major US counties from national sources. Safe to stop and run again.

    python3 -I pipeline/national.py --raw DIR

Bridges: National Bridge Inventory. Homes: 2020 Census blocks. Stations: USGS. Roads: OpenStreetMap.
"""
import argparse
import fcntl
import gzip
import json
import math
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bake  # noqa: E402
from fetch import COUNTY, OVERPASS, STATIONS, get, save  # noqa: E402

NBI = "https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0/query"
BLOCKS = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Census2020/MapServer/10/query"
HIGHWAYS = ("motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|"
            "trunk_link|primary_link|secondary_link|tertiary_link|living_street")
PAD = 0.1
TILE = 0.2
STATES = {"01": "AL", "04": "AZ", "06": "CA", "08": "CO", "11": "DC", "12": "FL", "13": "GA", "17": "IL", "18": "IN",
          "19": "IA", "21": "KY", "22": "LA", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO",
          "31": "NE", "32": "NV", "35": "NM", "36": "NY", "37": "NC", "39": "OH", "40": "OK", "41": "OR", "42": "PA",
          "47": "TN", "48": "TX", "49": "UT", "51": "VA", "53": "WA", "55": "WI"}
# Smallest first, so a stopped run still leaves a wide spread of places.
COUNTIES = """
48453 48491 36061 48209 11001 22071 24510 42101 25025 36047 48085 13121 37119 37183 47157 47037 18097 39049 39061
42003 39035 26163 27053 08031 49035 41051 53033 32003 04013 06001 06085 06067 06059 06073 06037 17031 48113 48439
48029 48201 36081 12086 12011 12057 12095 29095 29189 55025 55079 25017 51059 21111 01073 40109 40143 35001 31055
19153 26125 19113 28049 40027 42129
""".split()


def arcgis(url, **params):
    rows, offset = [], 0
    while True:
        d = get(url, dict(params, f="json", resultOffset=offset, resultRecordCount=2000))
        rows += d["features"]
        offset += len(d["features"])
        if not d["features"] or not d.get("exceededTransferLimit"):
            return rows


def clean(text):
    return re.sub(r"\s+", " ", (text or "").strip().strip("'\"")).strip()


def bridges_for(box, name):
    """Posted bridges anywhere the roads reach, not only inside the county, so a detour cannot use a weak one."""
    out = []
    # Only status P, a limit that is actually posted.
    for f in arcgis(NBI, where="RECORD_TYPE_005A='1' AND OPEN_CLOSED_POSTED_041='P'", returnGeometry="false",
                    geometry=",".join(map(str, box)), geometryType="esriGeometryEnvelope", inSR=4326,
                    spatialRel="esriSpatialRelIntersects", outFields=(
                        "STRUCTURE_NUMBER_008,FACILITY_CARRIED_007,FEATURES_DESC_006A,OPERATING_RATING_064,LATDD,LONGDD")):
        a = f["attributes"]
        metric = a["OPERATING_RATING_064"]
        # Ratings are metric tons. 99 and above are codes for "no limit".
        if not metric or metric >= 90 or not a["LATDD"] or not a["LONGDD"]:
            continue
        tons = int(metric * 1.10231)
        if tons < 1:
            continue
        out.append(dict(
            id=clean(a["STRUCTURE_NUMBER_008"]), on=clean(a["FACILITY_CARRIED_007"]),
            under=clean(a["FEATURES_DESC_006A"]), town="", county=name, posting=f"{tons} TON", category="",
            single=None, tandem=None, gross=None, lon=a["LONGDD"], lat=a["LATDD"], estimated=True))
    return out


OVERPASS_URL = OVERPASS


def roads_for(box, fips=None, raw=None):
    w, s, e, n = box
    ways = {}
    nx, ny = math.ceil((e - w) / TILE), math.ceil((n - s) / TILE)
    tiles = os.path.join(raw, f"{fips}.tiles") if fips and raw else None
    if tiles:
        os.makedirs(tiles, exist_ok=True)
    for i in range(nx):
        for j in range(ny):
            tile = (s + j * (n - s) / ny, w + i * (e - w) / nx, s + (j + 1) * (n - s) / ny, w + (i + 1) * (e - w) / nx)
            saved = os.path.join(tiles, f"{i}_{j}.json.gz") if tiles else None
            if saved and os.path.exists(saved):
                elements = json.load(gzip.open(saved, "rt"))
            else:
                q = f'[out:json][timeout:180];way["highway"~"^({HIGHWAYS})$"]({",".join(f"{v:.5f}" for v in tile)});out body geom qt;'
                elements = get(OVERPASS_URL, data={"data": q})["elements"]
                if saved:
                    with gzip.open(saved + ".part", "wt", compresslevel=5) as f:
                        json.dump(elements, f)
                    os.replace(saved + ".part", saved)
                time.sleep(1)
            for way in elements:
                tags = way["tags"]
                if tags.get("access") != "no":
                    ways[way["id"]] = dict(type="way", nodes=way["nodes"], geometry=way["geometry"], tags={
                        k: tags[k] for k in ("highway", "name", "ref", "oneway", "junction", "bridge") if k in tags})
    return list(ways.values())


def county(raw, out, fips):
    state, code = fips[:2], fips[2:]
    path = os.path.join(out, f"{fips}.json.gz")
    if os.path.exists(path):
        return
    shape = get(COUNTY, dict(where=f"GEOID='{fips}'", outFields="GEOID,BASENAME,NAME", outSR=4326,
                             geometryPrecision=4, maxAllowableOffset=0.001, f="geojson"))["features"][0]
    name = shape["properties"]["BASENAME"]
    g = shape["geometry"]
    rings = g["coordinates"] if g["type"] == "Polygon" else [r for p in g["coordinates"] for r in p]
    xs, ys = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
    box = (min(xs) - PAD, min(ys) - PAD, max(xs) + PAD, max(ys) + PAD)
    print(f"{fips} {shape['properties']['NAME']}", flush=True)

    bridges = bridges_for(box, name)
    homes = [(float(a["INTPTLON"]), float(a["INTPTLAT"]), a["HU100"]) for a in (f["attributes"] for f in arcgis(
        BLOCKS, where=f"STATE='{state}' AND COUNTY='{code}' AND HU100>0",
        outFields="INTPTLAT,INTPTLON,HU100", returnGeometry="false", orderByFields="OBJECTID"))]
    stations = [(f["attributes"].get("name") or "Fire station", f["geometry"]["x"], f["geometry"]["y"]) for f in arcgis(
        STATIONS, where="1=1", geometry=",".join(map(str, box)), geometryType="esriGeometryEnvelope", inSR=4326,
        outSR=4326, spatialRel="esriSpatialRelIntersects", outFields="name")]
    # Roads are the slow download, so they are kept: a county can be rebuilt without fetching them again.
    cache = os.path.join(raw, f"{fips}.roads.json.gz")
    if not os.path.exists(cache):
        ways = roads_for(box, fips, raw)
        with gzip.open(cache + ".part", "wt", compresslevel=5) as f:
            json.dump(ways, f)
        os.replace(cache + ".part", cache)
    # Several workers can download at once, but building a county takes gigabytes, so only one builds at a time.
    with open(os.path.join(raw, "build.lock"), "w") as turn:
        fcntl.flock(turn, fcntl.LOCK_EX)
        bake.bake(out, dict(name=name, label="Washington, DC" if fips == "11001" else shape["properties"]["NAME"], state=STATES[state], retrieved=time.strftime("%Y-%m-%d"), source="nbi"),
                  json.load(gzip.open(cache, "rt")), shape, bridges, stations, homes)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--overpass", default=OVERPASS, help="road server; workers on different servers go faster")
    args = ap.parse_args()
    raw, OVERPASS_URL = args.raw, args.overpass
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "data")
    os.makedirs(raw, exist_ok=True)
    failed = []
    for fips in COUNTIES:
        with open(os.path.join(raw, f"{fips}.lock"), "w") as claim:
            try:
                fcntl.flock(claim, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue  # another worker has this county
            try:
                county(raw, out, fips)
            except (Exception, SystemExit) as err:  # one bad county must not end the run
                print("FAILED", fips, err, flush=True)
                failed.append(fips)
    print("done, failed:", failed)
