// Screenshot van elke wereld in headless Edge of Chrome. De server draait met VR_HTTP=8480.
//   node --experimental-websocket test/shot.mjs [werelden...]     -> shots/<wereld>.png, meldt paginafouten
//   VR=1: eerst test/iwer.min.js laden (Quest 2 nagebootst) en een echte XR-sessie starten
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const worlds = process.argv.slice(2).length ? process.argv.slice(2) : ["plein", "studio", "hut", "ontwerp"];
const code = readFileSync(join(ROOT, "data", ".code"), "utf8").trim();
// BROWSER = pad naar Edge of Chrome als het niet op de gewone plek staat
const EDGE = process.env.BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", port = 9300 + Math.floor(Math.random() * 500);
const edge = spawn(EDGE, ["--headless=new", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []), "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--hide-scrollbars",
  `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "vrshot-"))}`, "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page"); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r));
let id = 0; const pend = new Map(), errors = [];
const cmd = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
ws.addEventListener("message", ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); return; }
  if (m.method === "Runtime.exceptionThrown") errors.push("EXC " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) errors.push(m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 300));
});
const js = async expression => (await cmd("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))?.result?.value;
await cmd("Runtime.enable"); await cmd("Page.enable");
await cmd("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
if (process.env.VR && existsSync(join(ROOT, "test", "iwer.min.js")))
  await cmd("Page.addScriptToEvaluateOnNewDocument", { source: readFileSync(join(ROOT, "test", "iwer.min.js"), "utf8") + ";window.XRD=new IWER.XRDevice(IWER.metaQuest2);XRD.installRuntime({forceInstall:true});" });
await cmd("Page.navigate", { url: "http://127.0.0.1:8480/" }); await sleep(1500);
await js(`fetch('api/code',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:'${code}'})}).then(r=>r.status)`);
await cmd("Page.navigate", { url: "http://127.0.0.1:8480/" }); await sleep(6000);
mkdirSync(join(ROOT, "shots"), { recursive: true });
await js(`document.getElementById('${process.env.VR ? "vr" : "pc"}').click()`); await sleep(2000);
if (process.env.EVAL) { // headless tekent alleen als er een beeld gevraagd wordt: blijven vragen zolang de test loopt
  let klaar = false; const p = js(process.env.EVAL).then(v => { klaar = true; return v; });
  while (!klaar) { await cmd("Page.captureScreenshot", { format: "jpeg", quality: 20 }); await sleep(60); }
  console.log(await p); await sleep(1500); }
for (const w of worlds) {
  if (w !== 'nu') await js(`M.test.ga('${w}')`); await sleep(+(process.env.WAIT || 2500));
  if (process.env.KIJK) await js(`M.test.kijk(${process.env.KIJK})`), await sleep(400);
  const shot = await cmd("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(ROOT, "shots", w + (process.env.VR ? "-vr" : "") + ".png"), Buffer.from(shot.data, "base64"));
  console.log(w, JSON.stringify(await js("M.test.staat()")));
}
const f = await js("window.FOUTEN.join(' | ')"); if (f) console.log("FOUTEN:", f);
for (const e of errors.slice(0, 15)) console.log(e);
ws.close(); edge.kill(); process.exit(0);
