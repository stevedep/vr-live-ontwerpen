"""De kant van Claude voor de Studio (zwarte ruimte in VR). Schrijft data/studio.json; de headset volgt binnen een seconde.

  python tools/studio.py toon [tag]                      wat staat er (of alles van een tag)
  python tools/studio.py maak bureau --bij 0 0 -2 [--draai 90]   bureau|tafel|stoel|kast|plant|lamp
  python tools/studio.py zet set.json                    {"tag": {velden}, "oudeTag": null}; velden worden samengevoegd
  python tools/studio.py scherm scherm1 inhoud.json      wat er op een scherm staat
  python tools/studio.py weg tag [tag ...]
  python tools/studio.py beeld plaatje.png               kopieert; gebruik de naam in "inhoud": {"beeld": naam}
  python tools/studio.py leeg                            alles weg (kopie in data/studio.vorige.json)

3D-ontwerpen (map ontwerpen/); een onderdeel aanwijzen in VR geeft "op": "tag.n"
  python tools/studio.py ontwerpen [zoekwoord]           wat er te laden is
  python tools/studio.py ontwerp <id> [--bij x y z] [--schaal 10]
  python tools/studio.py delen <tag>                     onderdelen met maat (mm) en kleur
  python tools/studio.py deel <tag> <n> [--kleur #..] [--verberg|--toon] [--schuif x y z] [--maat fx fy fz] [--herstel]
                                                         --schuif in mm, --maat is een factor
  python tools/studio.py erbij <tag> delen.json          extra vormen op het ontwerp, in mm (zelfde velden als een model)
  python tools/studio.py ververs <tag>                   opnieuw inlezen nadat het bronontwerp is aangepast
Een echte maatwijziging doe je in de bron van het ontwerp (CAD, daarna tools/stl.py), dan hier `ververs`.

Maten in meters, y omhoog, jij begint in (0,0,0) en kijkt naar -z. pos van muur, scherm en grafiek-voet: midden
(grafiek: voet); pos van een model: het vloerpunt. draai in graden om de y-as (0 = voorkant naar +z, naar jou).

inhoud van een scherm: {"titel": "...", "beeld": "naam.png", "blokken": [
  {"soort": "cijfer", "items": [["label", "waarde"]]}, {"soort": "tekst", "tekst": "...", "groot": false},
  {"soort": "tabel", "koppen": ["a","b"], "rijen": [["1","2"]]},
  {"soort": "staven"|"lijn", "labels": [], "waarden": [], "eenheid": ""}]}
nieuw scherm: {"scherm9": {"soort":"scherm","pos":[0,1.6,-2],"maat":[1.6,0.9]}}
3D-grafiek:   {"grafiek1": {"soort":"grafiek","pos":[1,0,-2],"maat":[1.6,1],"titel":"...","labels":[],"waarden":[]}}
eigen model:  {"bank1": {"soort":"model","naam":"bank","pos":[0,0,-3],"delen":[{"vorm":"blok|cilinder|bol|kegel","pos":[],"maat":[],"kleur":"#..."}]}}
"""
import base64
import json
import os
import re
import shutil
import struct
import sys
import time
from pathlib import Path

DATA = Path(os.environ.get("VR_DATA", Path(__file__).resolve().parent.parent / "data"))
BESTAND = DATA / "studio.json"
HOUT, METAAL, DONKER = "#b9895a", "#8b93a5", "#1f2937"


def blok(pos, maat, kleur, vorm="blok", **extra):
    return {"vorm": vorm, "pos": pos, "maat": maat, "kleur": kleur, **extra}


def poten(b, d, h, kleur=METAAL, dik=0.05):
    return [blok([x * (b / 2 - dik), h / 2, z * (d / 2 - dik)], [dik, h, dik], kleur) for x in (-1, 1) for z in (-1, 1)]


MODELLEN = {
    "bureau": [blok([0, 0.735, 0], [1.6, 0.03, 0.8], HOUT), *poten(1.6, 0.8, 0.72),
               blok([0, 0.76, -0.22], [0.25, 0.02, 0.18], DONKER), blok([0, 0.9, -0.24], [0.04, 0.28, 0.03], DONKER),
               blok([0, 1.12, -0.23], [0.64, 0.38, 0.025], DONKER), blok([0, 1.12, -0.216], [0.6, 0.34, 0.005], "#1e3a8a", licht=True),
               blok([0, 0.76, 0.12], [0.42, 0.015, 0.15], DONKER), blok([0.32, 0.765, 0.13], [0.06, 0.025, 0.1], DONKER)],
    "tafel": [blok([0, 0.745, 0], [1.8, 0.04, 0.9], HOUT), *poten(1.8, 0.9, 0.725, HOUT, 0.08)],
    "stoel": [blok([0, 0.46, 0], [0.46, 0.06, 0.46], DONKER), blok([0, 0.78, 0.21], [0.44, 0.52, 0.05], DONKER), *poten(0.46, 0.46, 0.43)],
    "kast": [blok([0, 0.9, 0], [0.9, 1.8, 0.4], HOUT), *[blok([0, y, 0.205], [0.84, 0.015, 0.01], DONKER) for y in (0.45, 0.9, 1.35)]],
    "plant": [blok([0, 0.17, 0], [0.34, 0.34], "#9a5b3c", "cilinder"), blok([0, 0.55, 0], [0.5], "#2f7d46", "bol"),
              blok([0.08, 0.85, 0.02], [0.36], "#3d9457", "bol")],
    "lamp": [blok([0, 0.015, 0], [0.3, 0.03], DONKER, "cilinder"), blok([0, 0.75, 0], [0.025, 1.5], METAAL, "cilinder"),
             blok([0, 1.55, 0], [0.36, 0.3], "#ffd9a0", "kegel", licht=True)],
}


def lees():
    try:
        return json.loads(BESTAND.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def bewaar(d):
    DATA.mkdir(parents=True, exist_ok=True)
    tijdelijk = BESTAND.with_suffix(".tmp")
    tijdelijk.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    tijdelijk.replace(BESTAND)


def nieuwe_tag(d, soort):
    n = 1
    while f"{soort}{n}" in d:
        n += 1
    return f"{soort}{n}"


def kort(tag, o):
    extra = o.get("naam") or (o.get("inhoud") or {}).get("titel") or o.get("titel") or ""
    maat = f" {o['maat'][0]}x{o['maat'][1]} m" if o.get("maat") else ""
    op = f" op {o['op']}" if o.get("op") else ""
    return f"{tag}: {o.get('soort')} bij {o.get('pos', '-')}{maat}{op} {extra}".rstrip()


ONTWERPEN = Path(os.environ.get("VR_ONTWERPEN", Path(__file__).resolve().parent.parent / "ontwerpen"))


def model(bron):
    for pad in (ONTWERPEN / "bibliotheek" / f"{bron}.json", ONTWERPEN / f"{bron}.json"):
        if pad.is_file():
            return json.loads(pad.read_text(encoding="utf-8"))
    sys.exit(f"onbekend ontwerp: {bron} (zie 'ontwerpen')")


def onderdelen(m):
    """n -> (maat in mm [b,h,d], midden in mm, kleuren)"""
    f, uit = m.get("stap", 1) * m.get("schaal", 1), {}
    for i, d in enumerate(m.get("delen", [])):
        ruw = base64.b64decode(d["pos"])
        q = struct.unpack(f"<{len(ruw) // 2}h", ruw)
        o = uit.setdefault(int(d.get("o", i)), [[1e9] * 3, [-1e9] * 3, []])
        for k in range(3):
            o[0][k] = min(o[0][k], min(q[k::3]) * f)
            o[1][k] = max(o[1][k], max(q[k::3]) * f)
        o[2].append(d.get("kleur"))
    return {n: ([round(hi[k] - lo[k], 1) for k in range(3)], [round((hi[k] + lo[k]) / 2, 1) for k in range(3)], sorted(set(c)))
            for n, (lo, hi, c) in sorted(uit.items())}


def drie(rest, vlag):
    i = rest.index(vlag)
    return [float(x) for x in rest[i + 1:i + 4]]


def main(args):
    opdracht, rest = (args[0] if args else ""), args[1:]
    d = lees()
    if opdracht == "toon":
        if rest:
            print(json.dumps(d.get(rest[0]), ensure_ascii=False))
        else:
            print("\n".join(kort(t, o) for t, o in d.items()) or "(leeg)")
        return
    if opdracht == "maak":
        soort = rest[0]
        if soort not in MODELLEN:
            sys.exit(f"onbekend: {soort}. Keuze: {', '.join(MODELLEN)}; iets anders maak je met 'zet' en eigen delen")
        o = {"soort": "model", "naam": soort, "pos": [0, 0, -2], "delen": MODELLEN[soort]}
        if "--bij" in rest:
            i = rest.index("--bij")
            o["pos"] = [float(x) for x in rest[i + 1:i + 4]]
        if "--draai" in rest:
            o["draai"] = float(rest[rest.index("--draai") + 1])
        tag = nieuwe_tag(d, soort)
        d[tag] = o
        print(tag)
    elif opdracht == "zet":
        for tag, o in json.loads(Path(rest[0]).read_text(encoding="utf-8")).items():
            if not re.fullmatch(r"[\w-]{1,40}", tag):
                sys.exit(f"ongeldige tag: {tag}")
            if o is None:
                d.pop(tag, None)
                continue
            if "draai" in o:
                d.get(tag, {}).pop("quat", None)
            d[tag] = {**d.get(tag, {}), **o}
            if "soort" not in d[tag]:
                sys.exit(f"{tag}: 'soort' ontbreekt")
        print(len(d), "objecten")
    elif opdracht == "scherm":
        if d.get(rest[0], {}).get("soort") != "scherm":
            sys.exit(f"geen scherm: {rest[0]}")
        d[rest[0]]["inhoud"] = json.loads(Path(rest[1]).read_text(encoding="utf-8"))
        print(rest[0], "bijgewerkt")
    elif opdracht == "weg":
        for tag in rest:
            print(tag, "weg" if d.pop(tag, None) else "bestaat niet")
    elif opdracht == "ontwerpen":
        zoek = (rest[0] if rest else "").lower()
        index = ONTWERPEN / "bibliotheek" / "index.json"
        lijst = json.loads(index.read_text(encoding="utf-8")) if index.exists() else []
        lijst.append({"naam": "Ontwerpen", "items": [{"id": f.stem, "titel": json.loads(f.read_text(encoding="utf-8")).get("titel", f.stem)}
                                                     for f in sorted(ONTWERPEN.glob("*.json"))]})
        for p in lijst:
            for i in p["items"]:
                if zoek in f"{p['naam']} {i['id']} {i['titel']}".lower():
                    print(f"{i['id']}  ({p['naam']}: {i['titel']})")
        return
    elif opdracht == "ontwerp":
        m = model(rest[0])
        groot = max(1, *m.get("maten", [100])) / 1000
        o = {"soort": "ontwerp", "bron": rest[0], "naam": m.get("titel", rest[0]), "pos": [0, 1, -1.6],
             "schaal": float(rest[rest.index("--schaal") + 1]) if "--schaal" in rest else round(max(1, 0.6 / groot), 3)}
        if "--bij" in rest:
            o["pos"] = drie(rest, "--bij")
        tag = nieuwe_tag(d, re.sub(r"-v\d+$", "", rest[0])[:30] + "_")
        d[tag] = o
        print(tag, "maten (mm):", m.get("maten"))
    elif opdracht in ("delen", "deel", "erbij", "ververs"):
        tag = rest[0].split(".")[0]
        o = d.get(tag)
        if not o or o.get("soort") != "ontwerp":
            sys.exit(f"geen ontwerp: {tag}")
        if opdracht == "delen":
            for n, (maat, midden, kleuren) in onderdelen(model(o["bron"])).items():
                print(f"{tag}.{n}: {maat} mm, midden {midden}, {','.join(kleuren)} {o.get('onderdelen', {}).get(str(n), '')}".rstrip())
            return
        if opdracht == "erbij":
            o["extra"] = o.get("extra", []) + json.loads(Path(rest[1]).read_text(encoding="utf-8"))
        elif opdracht == "ververs":
            o["rev"] = int(time.time())
        else:
            n = rest[1]
            if int(n) not in onderdelen(model(o["bron"])):
                sys.exit(f"{tag} heeft geen onderdeel {n}")
            alle = o.setdefault("onderdelen", {})
            e = {} if "--herstel" in rest else alle.get(n, {})
            if "--kleur" in rest:
                e["kleur"] = rest[rest.index("--kleur") + 1]
            if "--verberg" in rest:
                e["verberg"] = True
            if "--toon" in rest:
                e.pop("verberg", None)
            if "--schuif" in rest:
                e["pos"] = drie(rest, "--schuif")
            if "--maat" in rest:
                e["maat"] = drie(rest, "--maat")
            alle[n] = e
        print(tag, "bijgewerkt")
    elif opdracht == "beeld":
        bron = Path(rest[0])
        naam = f"{int(time.time())}{bron.suffix.lower()}"
        (DATA / "studio").mkdir(parents=True, exist_ok=True)
        shutil.copyfile(bron, DATA / "studio" / naam)
        print(naam)
        return
    elif opdracht == "leeg":
        if BESTAND.exists():
            shutil.copyfile(BESTAND, DATA / "studio.vorige.json")
        d = {}
        print("leeg")
    else:
        sys.exit(__doc__)
    bewaar(d)


if __name__ == "__main__":
    main(sys.argv[1:])
