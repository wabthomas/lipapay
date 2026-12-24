"""Export the app's screens to one SVG that can be dragged into Figma.
Start a throwaway server first: LIPA_DB=:memory: PORT=8123 python3 server.py
Usage: python3 export_figma.py [port]"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

URL = f"http://127.0.0.1:{sys.argv[1] if len(sys.argv) > 1 else 8123}/"

# Turns the rendered page into SVG rects, circles, paths and text.
JS = r"""(root) => {
const app = document.querySelector(root), base = app.getBoundingClientRect(), out = [];
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const n = v => Math.round(v * 10) / 10;
const clear = c => !c || c === 'transparent' || /rgba\(.*, 0\)$/.test(c);
function paint(c) {                          // Figma wants opacity separate from the colour
  const m = c.match(/[\d.]+/g).map(Number);
  return `fill="rgb(${m[0]},${m[1]},${m[2]})"` + (m.length > 3 ? ` fill-opacity="${m[3]}"` : '');
}
function rect(x, y, w, h, s) {
  const r = s.borderTopLeftRadius, rx = Math.min(r.endsWith('%') ? w * parseFloat(r) / 100 : parseFloat(r), w / 2, h / 2);
  const border = parseFloat(s.borderTopWidth) && !clear(s.borderTopColor) && s.borderTopStyle !== 'none';
  if (clear(s.backgroundColor) && !border) return;
  const stroke = border ? ` stroke="${s.borderTopColor}" stroke-width="${parseFloat(s.borderTopWidth)}"` : '';
  out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(rx)}" ${clear(s.backgroundColor) ? 'fill="none"' : paint(s.backgroundColor)}${stroke}/>`);
}
function text(str, x, y, s, anchor = 'start') {
  if (!str.trim()) return;
  if (s.textTransform === 'uppercase') str = str.toUpperCase();
  out.push(`<text x="${n(x)}" y="${n(y)}" font-family="Inter" font-size="${parseFloat(s.fontSize)}" font-weight="${s.fontWeight}" text-anchor="${anchor}" ${paint(s.color)}${s.letterSpacing !== 'normal' ? ` letter-spacing="${parseFloat(s.letterSpacing)}"` : ''}>${esc(str)}</text>`);
}
function walk(el) {
  const s = getComputedStyle(el), b = el.getBoundingClientRect();
  if (s.display === 'none' || s.visibility === 'hidden') return;
  const x = b.x - base.x, y = b.y - base.y;
  if (el.tagName === 'svg') {
    const p = el.querySelector('path'), k = b.width / 52;
    out.push(`<path transform="translate(${n(x)} ${n(y)}) scale(${n(k)})" d="${p.getAttribute('d')}" fill="none" stroke="${s.color}" stroke-width="5" stroke-linecap="round"/>`);
    return;
  }
  rect(x, y, b.width, b.height, s);
  if (el.classList.contains('logo')) {          // keep the two-colour wordmark as one text layer
    const red = getComputedStyle(el.querySelector('b')).color;
    out.push(`<text x="${n(x + parseFloat(s.paddingLeft))}" y="${n(y + parseFloat(s.fontSize) * .95)}" font-family="Inter" font-size="${parseFloat(s.fontSize)}" font-weight="700" ${paint(s.color)}>LIPA<tspan ${paint(red)}>Pay</tspan></text>`);
    return;
  }
  for (const pseudo of ['::before', '::after']) {   // decorative circles
    const p = getComputedStyle(el, pseudo);
    if (p.content === 'none' || p.display === 'none' || p.position !== 'absolute') continue;
    const w = parseFloat(p.width), h = parseFloat(p.height);
    rect(x + b.width - parseFloat(p.right) - w, y + parseFloat(p.top), w, h, p);
  }
  if (el.tagName === 'INPUT') {
    if (el.type === 'checkbox') { out.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(b.width)}" height="${n(b.height)}" rx="3" fill="white" stroke="#999"/>`); return; }
    const value = el.type === 'password' ? '•'.repeat(el.value.length) : el.value;
    const centred = s.textAlign === 'center';
    text(value || el.placeholder, centred ? x + b.width / 2 : x + parseFloat(s.paddingLeft) + 1, y + b.height / 2 + parseFloat(s.fontSize) * .35,
         value ? s : {fontSize: s.fontSize, fontWeight: 400, color: 'rgb(150,150,150)', letterSpacing: 'normal'}, centred ? 'middle' : 'start');
    return;
  }
  for (const node of el.childNodes) {
    if (node.nodeType === 1) walk(node);
    if (node.nodeType !== 3 || !node.textContent.trim()) continue;
    const lines = [], range = document.createRange();    // split into visual lines
    for (const m of node.textContent.matchAll(/\S+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect(), last = lines[lines.length - 1];
      if (last && Math.abs(last.top - r.top) < 4) { last.words.push(m[0]); last.right = r.right; }
      else lines.push({top: r.top, height: r.height, left: r.left, right: r.right, words: [m[0]]});
    }
    for (const l of lines) {
      const centred = s.textAlign === 'center' || (el.tagName === 'BUTTON' && !el.classList.contains('row'));
      const end = s.textAlign === 'right' || s.textAlign === 'end' || Math.abs(l.right - (b.right - parseFloat(s.paddingRight))) < 2 && l.left - b.left > b.width / 2;
      const ax = end ? l.right : centred ? (l.left + l.right) / 2 : l.left;
      text(l.words.join(' '), ax - base.x, l.top - base.y + l.height / 2 + parseFloat(s.fontSize) * .35, s, end ? 'end' : centred ? 'middle' : 'start');
    }
  }
}
walk(app);
return {svg: out.join(''), height: Math.ceil(base.height)};
}"""

screens = []


def snap(page, name):
    page.wait_for_timeout(250)
    page.evaluate("document.activeElement.blur()")
    root = "#root" if "portal" in page.url else "#app"
    screens.append((name, page.evaluate(JS, root)))


def save(filename, items, cols, w, gap=60):
    body, y = [], 0
    for row in range(0, len(items), cols):
        chunk = items[row:row + cols]
        for i, (name, shot) in enumerate(chunk):
            clip = f"clip{row + i}"
            body.append(f'<g id="{name}" transform="translate({i * (w + gap)} {y})"><clipPath id="{clip}"><rect width="{w}" height="{shot["height"]}" rx="24"/></clipPath>'
                        f'<g clip-path="url(#{clip})">{shot["svg"]}</g></g>')
        y += max(shot["height"] for _, shot in chunk) + gap
    width = cols * (w + gap) - gap
    Path(filename).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{y - gap}" viewBox="0 0 {width} {y - gap}">{"".join(body)}</svg>')
    print(filename, len(items), "screens")


with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    btn, head = page.locator("form .btn"), page.locator("h1")

    def open_app():
        page.goto(URL + "?signin=1#login")
        open_style()

    def open_style():
        page.add_style_tag(content="#demo,#splash{display:none!important}#app{height:auto!important;min-height:844px}body{align-items:flex-start}")

    open_app(); expect(head).to_have_text("Welcome back"); snap(page, "00 Welcome")
    page.get_by_text("Create an account").click(); expect(head).to_have_text("Create your account"); snap(page, "01 Sign up")
    page.fill("#name", "Grace Test"); page.fill("#phone", "820000007"); page.check("[name=terms]"); btn.click()
    expect(head).to_have_text("Verify your number"); snap(page, "02 Verify code")
    page.fill("#code", page.locator("#democode").inner_text()); btn.click()
    expect(head).to_have_text("Create your secure PIN"); snap(page, "03 Create PIN")
    page.fill("#pin", "4826"); page.fill("#confirm", "4826"); btn.click()
    expect(head).to_have_text("You’re all set!"); snap(page, "04 Account ready")
    page.get_by_text("Go to my wallet").click(); page.get_by_text("Sign out").click()
    page.fill("#phone", "999228985"); page.fill("#pin", "1234"); btn.click()
    expect(page.locator(".big")).to_have_text("$2,450.00"); snap(page, "10 Home")
    page.locator("#nav [data-go=send]").click(); expect(head).to_have_text("Select payment method"); snap(page, "11 Send money")
    page.locator("[data-method=mobile]").click(); page.locator("[data-provider=airtel]").click(); page.fill("#party", "810000001"); page.fill("#amount", "125"); snap(page, "12 Amount")
    btn.click(); expect(head).to_have_text("Review and confirm"); snap(page, "13 Review")
    page.fill("#pin", "1234"); btn.click(); expect(head).to_have_text("Payment successful"); snap(page, "14 Receipt")
    for i, (tab, title, name) in enumerate([("pay", "LipaPay", "20 LipaPay"), ("offers", "Offers for you", "21 Offers"),
                                            ("tariffs", "Fees & tariffs", "22 Tariffs")]):
        page.locator(f"#nav [data-go={tab}]").click(); expect(head).to_have_text(title); snap(page, name)
    for hash_, title, name in [("make", "Request payment", "23 Request payment"), ("paycode", "Pay a request", "24 Pay with code"),
                               ("airtime", "Airtime & data", "25 Airtime"), ("language", "", "06 Language"), ("deposit", "Deposit using Airtel Money", "15 Deposit"),
                               ("profile", "Frank", "26 Profile"), ("reset", "Reset your PIN", "05 Reset PIN")]:
        page.goto(URL + "?signin=1#" + hash_); (title and expect(head).to_have_text(title)); open_style(); snap(page, name)
    save("lipapay-screens.svg", screens, 5, 390)

    screens.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    for role, phone in [("Admin", "990000001"), ("Merchant", "990000002"), ("Agent", "990000003")]:
        page.goto(URL + "portal.html?signin=1")
        page.fill("#phone", phone); page.fill("#pin", "4826"); page.locator("form .btn").click()
        links = page.locator("aside a[href^='#']:not(#out)")
        expect(links.first).to_be_visible()
        for i in range(links.count()):
            name = links.nth(i).inner_text()
            links.nth(i).click(); expect(page.locator("section h1")).to_have_text(name)
            snap(page, f"{role} - {name.replace('&', 'and')}")
        page.locator("#out").click(); expect(page.locator("#phone")).to_be_visible()
    save("lipapay-portals.svg", screens, 4, 1440)

