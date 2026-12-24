"""Browser walk-through. Start a server on a throwaway database first:
   LIPA_DB=:memory: PORT=8123 python3 server.py"""
import json
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:8123/"


def api(path, body, token=""):
    request = Request(URL + "api/" + path, json.dumps(body).encode(), {"Content-Type": "application/json", "Authorization": "Bearer " + token})
    return json.load(urlopen(request))


# the walk-through pays more than the unverified limit, so verify the demo customer first
photo = "data:image/jpeg;base64," + "A" * 200
customer, admin = api("demo", {"role": "customer"})["token"], api("demo", {"role": "admin"})["token"]
api("kyc", {"doc_type": "voter", "consent": True, "document": photo, "selfie": photo, "turned": photo}, customer)
api("admin/kyc", {"id": 1, "action": "approve"}, admin)
with sync_playwright() as p:
    page = p.chromium.launch().new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    btn = page.locator("form .btn")
    head = page.locator("h1")
    page.goto(URL)                      # sign-in is off: straight into the wallet and portals
    page.locator("[data-lang=fr]").click()
    expect(page.locator("#continue")).to_have_text("Continuer")
    page.locator("[data-lang=en]").click()
    page.locator("#continue").click()
    expect(page.locator("#balance")).to_have_text("••••••")   # hidden by default
    page.locator(".plus").click()
    page.fill("#amount", "10")
    page.locator("form .btn").click()
    expect(page.locator("h1")).to_have_text("Deposit received", timeout=15000)
    page.goto(URL + "portal.html")
    expect(page.locator("section h1")).to_have_text("Overview")
    for role in ("merchant", "agent", "admin"):
        page.locator(f"[data-role={role}]").click()
        expect(page.locator("section > p").first).to_contain_text(role)
    page.evaluate("sessionStorage.clear()")
    page.goto(URL + "?signin=1#login")
    page.screenshot(path="/tmp/s1.png")

    # sign up
    page.get_by_text("Create an account").click()
    page.fill("#name", "Grace Test")
    page.fill("#phone", "820000007")
    page.check("[name=terms]")
    btn.click()
    page.fill("#code", page.locator("#democode").inner_text())
    btn.click()
    page.fill("#pin", "4826")
    page.fill("#confirm", "4826")
    btn.click()
    expect(head).to_have_text("You’re all set!")
    page.get_by_text("Go to my wallet").click()
    expect(page.locator(".big")).to_have_text("••••••")
    page.locator(".eye").click()
    expect(page.locator(".big")).to_have_text("$100.00")
    page.get_by_text("Sign out").click()

    # demo user: send, review, confirm
    page.fill("#phone", "999228985")
    page.fill("#pin", "1234")
    btn.click()
    expect(page.locator(".big")).to_have_text("$2,460.00")
    page.screenshot(path="/tmp/s2.png")
    page.locator("#nav [data-go=send]").click()
    page.locator("[data-method=mobile]").click()
    page.fill("#party", "970000999")
    page.fill("#amount", "125")
    btn.click()
    expect(btn).to_have_text("Confirm $126.88")
    page.screenshot(path="/tmp/s3.png")
    page.fill("#pin", "1234")
    btn.click()
    expect(head).to_have_text("Payment pending")
    page.screenshot(path="/tmp/s4.png")
    expect(head).to_have_text("Payment successful", timeout=20000)

    # merchant, bill, airtime, other tabs
    page.locator("#nav [data-go=home]").click()
    page.locator(".actions3 .alt").click()
    page.locator("[data-go=pay]").click()
    page.locator("[data-merchant=COFFEE]").click()
    page.fill("#amount", "8.50")
    btn.click()
    page.fill("#pin", "1234")
    btn.click()
    expect(head).to_have_text("Payment successful")
    page.locator("#nav [data-go=home]").click()
    page.locator("[data-quick=bills]").click()
    page.locator("[data-bill=snel]").click()
    page.fill("#party", "AB12345")
    page.fill("#amount", "20")
    btn.click()
    expect(btn).to_have_text("Confirm $20.25")
    page.locator("#nav [data-go=home]").click()
    page.locator("[data-quick=airtime]").click()
    expect(head).to_have_text("Airtime & data")
    for tab in ("offers", "tariffs"):
        page.locator("#nav [data-go=profile]").click()
        page.locator(f"[data-item={tab}]").click()
        expect(page.locator("#nav [aria-current=page]")).to_have_text("Profile")
    page.screenshot(path="/tmp/s5.png")
    # payment link, then every portal page
    page.locator("#nav [data-go=home]").click()
    page.locator(".actions3 .alt").click()
    page.locator("[data-go=pay]").click()
    page.locator("[data-make=link]").click()
    page.fill("#amount", "3")
    btn.click()
    expect(page.locator("#code")).to_be_visible()
    page.goto(URL + "map.html")
    assert page.locator("a.card").count() >= 12
    for phone, count in (("990000001", 23), ("990000002", 10), ("990000003", 10)):
        page.goto(URL + "portal.html?signin=1")
        page.fill("#phone", phone)
        page.fill("#pin", "4826")
        page.locator("form .btn").click()
        links = page.locator("aside a[href^='#']:not(#out)")
        expect(links).to_have_count(count)
        for i in range(count):
            name = links.nth(i).inner_text()
            links.nth(i).click()
            expect(page.locator("section h1")).to_have_text(name)
        if phone == "990000003":
            page.locator("aside a", has_text="Cash in").click()
            page.fill("#phone", "999228985")
            page.fill("#amount", "10")
            page.fill("#pin", "4826")
            page.locator("form .btn").click()
            expect(page.locator(".note")).to_contain_text("Cash in confirmed")
            page.screenshot(path="/tmp/p1.png")
        page.locator("#out").click()
    assert not errors, errors
    print("browser walk-through passed")
