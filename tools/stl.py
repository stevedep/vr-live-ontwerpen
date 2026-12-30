"""STL-bestanden omzetten naar een ontwerp dat in VR te laden is. Elk bestand wordt een los onderdeel. Maten in mm.

  python tools/stl.py <naam> onderdeel1.stl [onderdeel2.stl ...] [--titel "..."] [--z-omhoog]     -> ontwerpen/<naam>-v<n>.json

--z-omhoog: voor STL-bestanden waarin z omhoog wijst (de meeste slicers). De onderdelen moeten al goed ten opzichte van elkaar staan.
"""
import array
import base64
import json
import re
import struct
import sys
from pathlib import Path

ONTWERPEN = Path(__file__).resolve().parent.parent / "ontwerpen"
KLEUREN = ["#7fa8d9", "#ffc857", "#3ddc97", "#d7dde6", "#ff8a3d", "#b794f4"]


def lees(pad):
    """Binaire of ASCII-STL -> lijst hoekpunten, drie per driehoek."""
    b = Path(pad).read_bytes()
    if len(b) >= 84 and len(b) == 84 + 50 * struct.unpack_from("<I", b, 80)[0]:
        return [struct.unpack_from("<3f", b, 84 + i * 50 + 12 + k * 12) for i in range((len(b) - 84) // 50) for k in range(3)]
    return [tuple(map(float, r.split()[1:4])) for r in b.decode("ascii", "ignore").splitlines() if r.strip().startswith("vertex")]


def main(args):
    titel = args.pop(args.index("--titel") + 1) if "--titel" in args else None
    z_omhoog = "--z-omhoog" in args
    args = [a for a in args if not a.startswith("--")]
    if len(args) < 2 or not re.fullmatch(r"[\w-]+", args[0]):
        sys.exit(__doc__)
    naam, delen = args[0], [lees(p) for p in args[1:]]
    if z_omhoog:
        delen = [[(x, z, -y) for x, y, z in d] for d in delen]
    alle = [p for d in delen for p in d]
    if not alle:
        sys.exit("geen driehoeken gevonden")
    lo, hi = ([f(p[k] for p in alle) for k in range(3)] for f in (min, max))
    midden = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]          # midden op het werkblad, onderkant op 0
    stap = max(0.01, max(hi[k] - lo[k] for k in range(3)) / 32000)      # past in 16 bits
    uit = [{"o": i, "kleur": KLEUREN[i % len(KLEUREN)], "dekking": 1,
            "pos": base64.b64encode(array.array("h", [round((p[k] - midden[k]) / stap) for p in d for k in range(3)]).tobytes()).decode()}
           for i, d in enumerate(delen)]
    ONTWERPEN.mkdir(exist_ok=True)
    versies = [int(m[1]) for f in ONTWERPEN.glob("*.json") if (m := re.fullmatch(re.escape(naam) + r"-v(\d+)", f.stem))]
    v = max(versies, default=0) + 1
    doel = ONTWERPEN / f"{naam}-v{v}.json"
    doel.write_text(json.dumps({"naam": naam, "versie": v, "titel": titel or naam, "stap": stap,
                                "maten": [round(hi[k] - lo[k], 1) for k in range(3)], "delen": uit}), encoding="utf-8")
    print(doel.name, [round(hi[k] - lo[k], 1) for k in range(3)], "mm,", len(delen), "onderdelen")


if __name__ == "__main__":
    main(sys.argv[1:])
