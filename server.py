"""Live ontwerpen in VR: https-server voor de WebXR-pagina en het doorgeefluik naar een Claude Code-sessie.

WebXR werkt alleen op https. Deze server doet daarom:
  GET  /                de pagina's uit web/
  POST /api/vraag       een gesproken of getypte wens -> data/inbox/ (tools/praat.py geeft hem aan Claude)
  GET  /api/versie      welke bestanden zijn gewijzigd (voor live bijwerken) en het gesprek
  GET  /api/stream      wat de Claude-sessie nu doet (stream.py)
  /api/studio, /api/ontwerp(en), /api/schets, /api/foto   de ruimte, de 3D-modellen, tekeningen en foto's
Toegang: een code van 6 cijfers (data/.code, of VR_CODE), daarna een cookie. Bedoeld voor je eigen netwerk; zet hem niet open op internet.

Omgeving:
  VR_PORT        standaard 8455
  VR_HTTP        extra gewone http op localhost, voor tests
  VR_DATA        map voor gegevens, standaard data/
  VR_ONTWERPEN   map met 3D-modellen, standaard ontwerpen/
  VR_IPS         extra IP-adressen in het certificaat, met komma's
"""
import asyncio
import base64
import datetime
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import socket
import ssl
import time
from pathlib import Path

from aiohttp import web

import stream

HIER = Path(__file__).resolve().parent
WEB = HIER / "web"
DATA = Path(os.environ.get("VR_DATA", HIER / "data"))
log = logging.getLogger("vrlive")

POORT = int(os.environ.get("VR_PORT", "8455"))
ONTWERPEN = Path(os.environ.get("VR_ONTWERPEN", HIER / "ontwerpen"))


# ── toegang ───────────────────────────────────────────────────────────────
def toegangscode():
    if os.environ.get("VR_CODE"):
        return os.environ["VR_CODE"]
    f = DATA / ".code"
    if not f.exists():
        f.write_text(f"{secrets.randbelow(10**6):06d}", encoding="ascii")
    return f.read_text(encoding="ascii").strip()


def koekje():
    f = DATA / ".geheim"
    if not f.exists():
        f.write_text(secrets.token_hex(32), encoding="ascii")
    return hmac.new(f.read_text().strip().encode(), toegangscode().encode(), hashlib.sha256).hexdigest()


_fouten = {}


@web.middleware
async def poortwachter(request, handler):
    if request.path.startswith("/api/") and request.path != "/api/code":
        if not hmac.compare_digest(request.cookies.get("vrlive", ""), koekje()):
            return web.json_response({"fout": "code nodig"}, status=401)
    resp = await handler(request)
    resp.headers.setdefault("Cache-Control", "no-store")
    return resp


async def api_code(request):
    ip = request.remote
    n, t = _fouten.get(ip, (0, 0))
    if n >= 8 and time.time() - t < 600:
        return web.json_response({"fout": "te vaak geprobeerd, wacht 10 minuten"}, status=429)
    code = str((await request.json()).get("code", ""))
    if not hmac.compare_digest(code.encode(), toegangscode().encode()):
        _fouten[ip] = (n + 1, time.time())
        return web.json_response({"fout": "verkeerde code"}, status=403)
    _fouten.pop(ip, None)
    r = web.json_response({"ok": True})
    r.set_cookie("vrlive", koekje(), max_age=365 * 86400, httponly=True, secure=request.secure, samesite="Strict")
    return r


async def api_stand(_request):
    return web.json_response({"tijd": int(time.time())})


# ── praten met Claude ──
def lees_json(pad, anders):
    try:
        return json.loads(pad.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return anders


async def api_vraag(request):
    """Een gesproken of getypte wens; wordt klaargezet voor de Claude-sessie op de pc."""
    if request.content_type != "application/json":
        raise web.HTTPUnsupportedMediaType()
    d = await request.json()
    inbox = DATA / "inbox"
    inbox.mkdir(parents=True, exist_ok=True)
    if len(list(inbox.glob("*.json"))) >= 20:
        return web.json_response({"fout": "er staan al 20 wensen te wachten"}, status=429)
    naam = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    bericht = {"tekst": str(d.get("tekst", ""))[:1000], "context": d.get("context")}
    f = re.match(r"data:image/jpeg;base64,(.+)$", str(d.get("foto", "")), re.S)
    if f:
        bericht["foto"] = f"{naam}.jpg"
        (inbox / bericht["foto"]).write_bytes(base64.b64decode(f[1]))
    m = re.match(r"data:audio/(webm|ogg|mp4)[^,]*;base64,(.+)$", str(d.get("audio", "")), re.S)
    if m:
        bericht["audio"] = f"{naam}.{m[1]}"
        (inbox / bericht["audio"]).write_bytes(base64.b64decode(m[2]))
    elif not bericht["tekst"].strip():
        log.warning("leeg bericht: audio begint met %r, %d tekens", str(d.get("audio", ""))[:40], len(str(d.get("audio", ""))))
        (inbox / f"{naam}.jpg").unlink(missing_ok=True)
        return web.json_response({"fout": "er zat geen geluid in"}, status=400)
    (inbox / f"{naam}.json").write_text(json.dumps(bericht, ensure_ascii=False), encoding="utf-8")
    log.info("wens %s", naam)
    return web.json_response({"ok": True})


async def api_stream(_request):
    """Voortgang van de Claude-sessie voor het bord in VR."""
    return web.json_response(await asyncio.to_thread(stream.lees))


async def api_versie(_request):
    """Voor het live bijwerken: wanneer de herlaadbare bestanden veranderd zijn, plus de stand van het gesprek."""
    paden = [WEB / "js" / "plein.js", WEB / "js" / "studio.js", WEB / "js" / "hut.js", *sorted((WEB / "live").glob("*.js"))]
    berichten = lees_json(DATA / "gesprek.json", [])
    return web.json_response({
        "bestanden": {p.relative_to(WEB).as_posix(): p.stat().st_mtime for p in paden if p.exists()},
        "bericht": {**berichten[-1], "id": len(berichten) and f"{len(berichten)}-{berichten[-1]['tekst'][:40]}"} if berichten else None,
        "gesprek": berichten[-12:],
        "wachtend": len(list((DATA / "inbox").glob("*.json"))),
        "luistert": time.time() - lees_json(DATA / "luistert.json", 0) < 20})


# ── studio: de zwarte ruimte; de headset en Claude (tools/studio.py) schrijven in hetzelfde bestand ──
async def api_studio(request):
    f = DATA / "studio.json"
    if request.method == "POST":
        if request.content_type != "application/json":
            raise web.HTTPUnsupportedMediaType()
        d = await request.json()
        zet, weg = d.get("zet") or {}, d.get("weg") or []
        if not (isinstance(zet, dict) and isinstance(weg, list)
                and all(re.fullmatch(r"[\w-]{1,40}", str(t)) for t in [*zet, *weg])
                and all(isinstance(o, dict) and o.get("soort") for o in zet.values())):
            return web.json_response({"fout": "ongeldig"}, status=400)
        alles = lees_json(f, {})
        alles.update(zet)
        for t in weg:
            alles.pop(t, None)
        if len(alles) > 2000:
            return web.json_response({"fout": "te veel objecten"}, status=400)
        tijdelijk = f.with_suffix(".tmp2")
        tijdelijk.write_text(json.dumps(alles, ensure_ascii=False), encoding="utf-8")
        tijdelijk.replace(f)
        return web.json_response({"ok": True})
    versie = str(f.stat().st_mtime_ns) if f.exists() else "0"
    if request.query.get("v") == versie:
        return web.json_response({"versie": versie})
    return web.json_response({"versie": versie, "objecten": lees_json(f, {})})


async def api_studio_bestand(request):
    naam = request.match_info["naam"]
    pad = DATA / "studio" / naam
    if not re.fullmatch(r"[\w-]+\.(png|jpg|jpeg|webp|svg)", naam) or not pad.is_file():
        raise web.HTTPNotFound()
    return web.FileResponse(pad, headers={"Content-Security-Policy": "script-src 'none'"})


# de 3D-ontwerpen: ontwerpen/<naam>-v<n>.json, eventueel een bibliotheek in ontwerpen/bibliotheek/index.json
def laatste_versies():
    """ontwerpen/<naam>-v<n>.json: per naam de hoogste versie die onderdelen heeft."""
    uit = {}
    for f in ONTWERPEN.glob("*.json"):
        m = re.fullmatch(r"(.+)-v(\d+)", f.stem)
        if m and int(m[2]) > uit.get(m[1], (0, None))[0] and {"delen", "stl", "vormen"} & lees_json(f, {}).keys():
            uit[m[1]] = (int(m[2]), f.stem)
    return uit


async def api_ontwerpen(_request):
    lijst = lees_json(ONTWERPEN / "bibliotheek" / "index.json", [])
    eigen = [{"id": stam, "titel": f"{naam} v{v}"} for naam, (v, stam) in sorted(laatste_versies().items(),
                                                      key=lambda x: (ONTWERPEN / f"{x[1][1]}.json").stat().st_mtime)]
    if eigen:
        lijst.append({"id": "gesprek", "naam": "Ontwerpen", "items": eigen})
    return web.json_response(lijst)


async def api_ontwerp(request):
    naam = request.match_info["naam"]
    if re.fullmatch(r"[\w.-]+", naam) and ".." not in naam:
        for pad in (ONTWERPEN / "bibliotheek" / f"{naam}.json", ONTWERPEN / f"{naam}.json"):
            if pad.is_file():
                return web.FileResponse(pad, headers={"Cache-Control": "no-store"})
    raise web.HTTPNotFound()


# VERSTUUR in Ontwerpen: de tekening met foto's en spraaknotities naar data/inbox/schets-<tijd>/ en een wens
async def api_schets(request):
    if request.content_type != "application/json":
        raise web.HTTPUnsupportedMediaType()
    d = await request.json()
    nu = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    naam = f"schets-{nu}"
    map_ = DATA / "inbox" / naam
    map_.mkdir(parents=True, exist_ok=True)
    (map_ / "schets.json").write_text(json.dumps(d.get("schets") or {}, ensure_ascii=False, indent=1), encoding="utf-8")
    bijlagen = [(f"foto-{i + 1}", f.get("data")) for i, f in enumerate(d.get("fotos") or [])]
    bijlagen += [(f"notitie-{k}", v) for k, v in (d.get("audio") or {}).items()]
    for stam, data in bijlagen:
        m = re.match(r"data:(?:image|audio|video)/([a-z0-9]+)[^,]*;base64,(.+)$", str(data), re.S)
        if m and re.fullmatch(r"[\w-]{1,40}", stam):
            (map_ / f"{stam}.{'jpg' if m[1] == 'jpeg' else m[1]}").write_bytes(base64.b64decode(m[2]))
    (DATA / "inbox" / f"{nu}.json").write_text(json.dumps(
        {"tekst": f"Schets verstuurd: {map_}", "context": {"wereld": "ontwerp"}}, ensure_ascii=False), encoding="utf-8")
    log.info("schets %s", naam)
    return web.json_response({"ok": True, "naam": naam})


# foto van de telefoon (web/foto.html): een scherm in de Studio en een bericht voor de Claude-sessie
async def api_foto(request):
    if request.content_type != "application/json":
        raise web.HTTPUnsupportedMediaType()
    d = await request.json()
    f = re.match(r"data:image/jpeg;base64,(.+)$", str(d.get("foto", "")), re.S)
    if not f:
        return web.json_response({"fout": "geen foto"}, status=400)
    ruw = base64.b64decode(f[1])
    nu = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    (DATA / "studio").mkdir(parents=True, exist_ok=True)
    (DATA / "inbox").mkdir(parents=True, exist_ok=True)
    (DATA / "studio" / f"foto-{nu}.jpg").write_bytes(ruw)
    verhouding = max(0.2, min(5.0, float(d.get("b") or 4) / float(d.get("h") or 3)))
    maat = [1.2, round(1.2 / verhouding, 3)] if verhouding >= 1 else [round(1.2 * verhouding, 3), 1.2]
    bestand = DATA / "studio.json"
    alles = lees_json(bestand, {})
    n = 1
    while f"foto{n}" in alles:
        n += 1
    tag = f"foto{n}"
    # "nieuw": de headset zet hem bij de eerste keer voor je neus
    alles[tag] = {"soort": "scherm", "pos": [0, 1.5, -1.6], "maat": maat, "nieuw": True, "inhoud": {"beeld": f"foto-{nu}.jpg"}}
    bestand.write_text(json.dumps(alles, ensure_ascii=False), encoding="utf-8")
    tekst = str(d.get("tekst", "")).strip()[:1000]
    (DATA / "inbox" / f"{nu}.jpg").write_bytes(ruw)
    (DATA / "inbox" / f"{nu}.json").write_text(json.dumps(
        {"tekst": f"Foto van de telefoon ({tag})" + (f": {tekst}" if tekst else ""), "foto": f"{nu}.jpg",
         "context": {"wereld": "studio", "op": tag}}, ensure_ascii=False), encoding="utf-8")
    log.info("foto %s", tag)
    return web.json_response({"ok": True, "tag": tag})


GELUIDEN = re.compile(r"[\w ,.'()-]+\.(mp3|ogg|m4a|wav)", re.I)


async def api_geluiden(_request):
    """Eigen achtergrondgeluiden: bestanden die in data/geluid/ staan."""
    m = DATA / "geluid"
    return web.json_response(sorted(f.name for f in m.glob("*") if GELUIDEN.fullmatch(f.name)) if m.is_dir() else [])


async def api_geluid(request):
    naam = request.match_info["naam"]
    pad = DATA / "geluid" / naam
    if not GELUIDEN.fullmatch(naam) or not pad.is_file():
        raise web.HTTPNotFound()
    return web.FileResponse(pad)


async def index(_request):
    return web.FileResponse(WEB / "index.html")


# ── https ────────────────────────────────────────────────────────────────
def eigen_ip():
    """Het adres van deze pc in het eigen netwerk (er wordt niets verstuurd)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def certificaat():
    """Zelfondertekend certificaat voor deze machine; een keer gemaakt en bewaard."""
    crt, key = DATA / "cert.pem", DATA / "key.pem"
    if crt.exists() and key.exists():
        return crt, key
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    ips = {"127.0.0.1", eigen_ip()}
    ips |= {i for i in os.environ.get("VR_IPS", "").split(",") if i}
    k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    naam = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "vr-live-ontwerpen")])
    nu = datetime.datetime.now(datetime.timezone.utc)
    alt = [x509.DNSName("localhost"), x509.DNSName(socket.gethostname())]
    alt += [x509.IPAddress(ipaddress.ip_address(i)) for i in sorted(ips)]
    c = (x509.CertificateBuilder().subject_name(naam).issuer_name(naam).public_key(k.public_key())
         .serial_number(x509.random_serial_number()).not_valid_before(nu - datetime.timedelta(days=1))
         .not_valid_after(nu + datetime.timedelta(days=820))
         .add_extension(x509.SubjectAlternativeName(alt), False).sign(k, hashes.SHA256()))
    key.write_bytes(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.TraditionalOpenSSL,
                                    serialization.NoEncryption()))
    crt.write_bytes(c.public_bytes(serialization.Encoding.PEM))
    return crt, key


async def main():
    DATA.mkdir(parents=True, exist_ok=True)
    toegangscode()
    app = web.Application(middlewares=[poortwachter], client_max_size=16 * 1024 * 1024)
    app.router.add_post("/api/code", api_code)
    app.router.add_get("/api/stand", api_stand)
    app.router.add_post("/api/vraag", api_vraag)
    app.router.add_post("/api/schets", api_schets)
    app.router.add_get("/api/geluiden", api_geluiden)
    app.router.add_get("/api/geluid/{naam}", api_geluid)
    app.router.add_get("/api/versie", api_versie)
    app.router.add_get("/api/stream", api_stream)
    app.router.add_get("/api/studio", api_studio)
    app.router.add_post("/api/studio", api_studio)
    app.router.add_get("/api/studio/bestand/{naam}", api_studio_bestand)
    app.router.add_get("/api/ontwerpen", api_ontwerpen)
    app.router.add_get("/api/ontwerp/{naam}", api_ontwerp)
    app.router.add_post("/api/foto", api_foto)
    app.router.add_get("/", index)
    app.router.add_static("/", WEB)
    runner = web.AppRunner(app, access_log=log if os.environ.get("VR_LOG") == "1" else None,
                           access_log_format='%a "%r" %s "%{User-Agent}i"')
    await runner.setup()
    crt, key = certificaat()
    tls = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
    tls.load_cert_chain(crt, key)
    await web.TCPSite(runner, "0.0.0.0", POORT, ssl_context=tls).start()
    # voor testen op deze machine: gewone http, alleen op localhost (telt daar als veilige context)
    if os.environ.get("VR_HTTP"):
        await web.TCPSite(runner, "127.0.0.1", int(os.environ["VR_HTTP"])).start()
    log.info("open op de headset: https://%s:%s   (code staat in %s)", eigen_ip(), POORT, DATA / ".code")
    await asyncio.Event().wait()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    asyncio.run(main())
