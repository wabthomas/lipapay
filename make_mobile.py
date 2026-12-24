"""Build the phone app's web files from demo.html: mobile/www (inside the apps) and mobile/pwa (upload to any web host).
Usage: python3 build_demo.py && python3 make_mobile.py, then `npx cap sync` in mobile/."""
import json
import os
import time
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent / "mobile"
for d in ("www", "pwa", "assets"):
    (ROOT / d).mkdir(parents=True, exist_ok=True)

# LIPA_SERVER_URL=https://... makes the phone app open your online server (shared data).
# Without it the app is the offline demo.
config_file = ROOT / "capacitor.config.json"
config = json.loads(config_file.read_text())
server = os.environ.get("LIPA_SERVER_URL", "").rstrip("/")
if server and not server.startswith("https://"):
    raise SystemExit("LIPA_SERVER_URL must start with https://")
config.pop("server", None)
if server:
    config["server"] = {"url": server}
config_file.write_text(json.dumps(config, indent=2) + "\n")

# no staff portals in the customer's phone app
html = Path(__file__).parent.joinpath("demo.html").read_text()
html = html.replace("width=device-width,initial-scale=1", "width=device-width,initial-scale=1,viewport-fit=cover", 1)
html = html.replace("<title>LIPAPay demo</title>", '<title>LIPAPay</title><style>a.pill[href="#portal"]{display:none!important}</style>', 1)
(ROOT / "www" / "index.html").write_text(html)

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def art(size, background, first, width):
    image = Image.new("RGB", (size, size), background)
    draw = ImageDraw.Draw(image)
    px = 10
    while draw.textlength("LIPAPay", ImageFont.truetype(FONT, px + 2)) < size * width:
        px += 2
    font = ImageFont.truetype(FONT, px)
    x = (size - draw.textlength("LIPAPay", font)) / 2
    draw.text((x, size / 2), "LIPA", font=font, fill=first, anchor="lm")
    draw.text((x + draw.textlength("LIPA", font), size / 2), "Pay", font=font, fill="#ff4b52" if first == "#ffffff" else "#d71920", anchor="lm")
    return image


icon = art(1024, "#1c1b20", "#ffffff", 0.66)
icon.save(ROOT / "assets" / "icon-only.png")
art(2732, "#1c1b20", "#ffffff", 0.32).save(ROOT / "assets" / "splash.png")
art(2732, "#1c1b20", "#ffffff", 0.32).save(ROOT / "assets" / "splash-dark.png")

pwa = ROOT / "pwa"
for n in (180, 192, 512):
    icon.resize((n, n), Image.LANCZOS).save(pwa / f"icon-{n}.png")
head = ('<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png">'
        '<meta name="theme-color" content="#1c1b20"><meta name="apple-mobile-web-app-capable" content="yes">'
        '<script>if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js")</script></head>')
(pwa / "index.html").write_text(html.replace("</head>", head, 1))
(pwa / "manifest.webmanifest").write_text(json.dumps({
    "name": "LIPAPay", "short_name": "LIPAPay", "start_url": "./", "display": "standalone", "orientation": "portrait",
    "background_color": "#1c1b20", "theme_color": "#1c1b20",
    "icons": [{"src": f"icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (192, 512)]}, indent=1))
# network first so a new upload is picked up; the saved copy is used when offline
(pwa / "sw.js").write_text("""const CACHE = "lipapay-%d";
addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "index.html", "manifest.webmanifest", "icon-192.png"])).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))));
addEventListener("fetch", e => { if (e.request.method === "GET") e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r }).catch(() => caches.match(e.request))) });
""" % time.time())
print("mobile/www and mobile/pwa written")
print("phone app opens:", server or "the offline demo")
