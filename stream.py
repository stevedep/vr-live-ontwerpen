"""De voortgang van de Claude-sessie voor het bord in VR (web/live/gesprek.js).

Alleen-lezen uit het transcript: wat jij zei, Claudes tekst en per stap een korte omschrijving.
Geen tool-uitvoer, geen bestandsinhoud, geen denkstappen.
"""
import json
import os
import re
import time
from pathlib import Path

MAP = Path(os.environ.get("VR_TRANSCRIPTS") or Path.home() / ".claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(Path(__file__).resolve().parent)))
if not MAP.is_dir():      # de schrijfwijze van de schijfletter verschilt
    MAP = next((m for m in MAP.parent.glob("*") if m.name.lower() == MAP.name.lower()), MAP)
STAART = 3 * 1024 * 1024      # transcripten zijn groot: alleen het eind lezen
_cache = [None, None]         # sleutel, uitkomst

_GEHEIM = re.compile(r"\b(client_?secret|secret|token|password|passwd|wachtwoord|api[_-]?key|authorization|bearer|sleutel|code)"
                     r"(\s*[=:]\s*)[\"']?[^\s\"']+", re.I)
_LANG = re.compile(r"\b[A-Za-z0-9+_-]{40,}={0,2}")


def _schoon(t, maxi):
    t = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", t)                  # links: alleen de tekst
    t = re.sub(r"[*`#]+", "", t)
    t = _LANG.sub("…", _GEHEIM.sub(r"\1\2…", t))
    t = " ".join(t.split())
    return t if len(t) <= maxi else t[:maxi].rstrip() + " …"


def _stap(blok):
    i, naam = blok.get("input") or {}, blok.get("name", "")
    if i.get("description"):
        return i["description"]
    if naam in ("Read", "Edit", "Write"):
        soort = {"Read": "Bekijkt", "Edit": "Past aan", "Write": "Schrijft"}[naam]
        return f"{soort} {Path(str(i.get('file_path', ''))).name}"
    if naam in ("Grep", "Glob"):
        return "Zoekt in de code"
    return "Voert een commando uit" if naam in ("Bash", "PowerShell") else naam.split("__")[-1]


def _opdracht(blok):
    """Het commando of bestand van een stap: hooguit twee regels, zonder de inhoud die geschreven wordt."""
    i, naam = blok.get("input") or {}, blok.get("name", "")
    if naam in ("Bash", "PowerShell"):
        uit = []
        for r in str(i.get("command", "")).split("\n"):
            r = re.sub(r"^\s*cd \S+\s*(&&|;)\s*", "", r).strip()
            if r:
                uit.append(_schoon(r, 78))
            if len(uit) == 2 or "<<" in r:          # na een heredoc komt inhoud: niet tonen
                break
        return uit
    if naam in ("Read", "Edit", "Write"):
        delen = Path(str(i.get("file_path", ""))).parts
        return [_schoon("/".join(delen[-3:]), 78)]
    if naam in ("Grep", "Glob"):
        return [_schoon(f"{naam.lower()} {i.get('pattern', '')}", 78)]
    return []


def _gezegd(inhoud):
    """Tekst van een bericht van de gebruiker, of een spraakwens uit VR; anders niets."""
    blokken = [{"type": "text", "text": inhoud}] if isinstance(inhoud, str) else inhoud or []
    for b in blokken:
        t = b.get("text", "") if isinstance(b, dict) else ""
        wens = re.search(r"WENS uit VR: (.*?)(?: \| |</event>|\n|$)", t)
        if "<task-notification>" in t:
            if wens:
                yield wens[1]
        elif t.strip() and not t.lstrip().startswith(("<", "[", "Base directory", "This session is being continued")):
            yield t


def lees():
    bestanden = sorted(MAP.glob("*.jsonl"), key=lambda f: f.stat().st_mtime) if MAP.is_dir() else []
    if not bestanden:
        return {"regels": [], "bezig": False}
    f = bestanden[-1]
    st = f.stat()
    sleutel = (f.name, st.st_size, st.st_mtime)
    if _cache[0] != sleutel:
        with open(f, "rb") as h:
            h.seek(max(0, st.st_size - STAART))
            if st.st_size > STAART:
                h.readline()
            ruw = h.read().decode("utf-8", "replace").split("\n")
        regels, klaar, stappen = [], False, {}

        def voeg(wie, tekst, maxi):
            r = {"wie": wie, "tekst": _schoon(tekst, maxi)}
            if r["tekst"] and r not in regels[-6:]:
                regels.append(r)

        for l in ruw:
            try:
                o = json.loads(l)
            except ValueError:
                continue
            if o.get("isSidechain") or o.get("isMeta") or o.get("isCompactSummary"):
                continue
            soort, inhoud = o.get("type"), (o.get("message") or {}).get("content")
            if soort == "assistant" and isinstance(inhoud, list):
                klaar = o["message"].get("stop_reason") == "end_turn"
                for b in inhoud:
                    if b.get("type") == "text":
                        voeg("claude", b.get("text", ""), 320)
                    elif b.get("type") == "tool_use":
                        regels.append({"wie": "stap", "tekst": _schoon(_stap(b), 80), "cmd": _opdracht(b), "uit": "bezig"})
                        stappen[b.get("id")] = regels[-1]
            elif soort == "user":
                for b in inhoud if isinstance(inhoud, list) else []:      # alleen of het lukte, nooit de uitvoer
                    if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("tool_use_id") in stappen:
                        stappen[b["tool_use_id"]]["uit"] = "fout" if b.get("is_error") else "klaar"
                for t in _gezegd(inhoud):
                    voeg("jij", t, 320)
                    klaar = False
            elif soort == "attachment" and (o.get("attachment") or {}).get("type") == "queued_command":
                for t in _gezegd(o["attachment"].get("prompt")):
                    voeg("jij", t, 320)
        _cache[:] = sleutel, (regels[-30:], klaar)
    regels, klaar = _cache[1]
    return {"regels": regels, "bezig": not klaar and time.time() - st.st_mtime < 600, "stil": int(time.time() - st.st_mtime)}
