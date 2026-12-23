"""Additional consistency tests for HuisMath 95e5b6e, draft PR 22.

Use Python 3.10+ and Playwright with the selected browser installed.
Run from the root of a local Planner checkout, for example
    python3 scripts/audit-consistency.py chromium
    python3 scripts/audit-consistency.py webkit
Optional PLANNER_BROWSER_PATH overrides the browser executable.
Use a second argument such as 'fees|loan' to run matching journeys only.

Each journey uses isolated mobile browser storage. The server serves only this
checkout's app assets on loopback. Nothing is written to the project. Test
amounts are synthetic. FAIL marks an unmet proposed consistency requirement.
An ERROR is a setup, page or selector problem. Both cause a nonzero exit.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import csv
import json
import os
import re
import sys
from playwright.sync_api import sync_playwright

root = Path.cwd()
assets = {"/", "/index.html"}
for f in re.findall(r'(?:src|href)=["\'](?:\./)?([\w./-]+\.(?:css|js))(?:\?[^"\']*)?["\']',
                    (root / "index.html").read_text(encoding="utf-8")):
    if ".." not in f and not f.startswith("/"):
        assets.add("/" + f)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_head(self):
        if urlsplit(self.path).path not in assets:
            self.send_error(404)
            return
        return super().send_head()


results = {"PASS": 0, "FAIL": 0, "ERROR": 0}


def check(test, ok, **details):
    status = "PASS" if ok else "FAIL"
    results[status] += 1
    print(status, test, json.dumps(details, ensure_ascii=False), flush=True)


class Planner:
    def __init__(self, page):
        self.p = page
        self.wait = page.wait_for_timeout
        self.q = lambda key: page.locator(key if key.startswith("[") else "#" + key)
        self.text = lambda key: self.q(key).inner_text().strip()

    def reveal(self, key):
        node = self.q(key)
        for _ in range(5):
            if node.is_visible():
                return
            fold = node.locator("xpath=ancestor::details[not(@open)]/summary").first
            if not fold.count():
                break
            fold.click()
            self.wait(220)

    def put(self, **fields):
        for key, value in fields.items():
            self.reveal(key)
            node = self.q(key)
            if isinstance(value, bool):
                node.set_checked(value)
            elif node.evaluate("e=>e.tagName") == "SELECT":
                node.select_option(str(value))
            else:
                node.fill(str(value))
                node.press("Tab")
            self.wait(110)
        self.wait(460)

    def tap(self, key):
        self.q(key).tap()
        self.wait(520)

    def tab(self, name):
        self.tap("planner-tab-" + name)

    def confirm(self):
        if self.q("purchaseReviewConfirm").is_visible():
            self.tap("purchaseReviewConfirm")

    def export(self):
        self.reveal("exportAssumptionsCsv")
        with self.p.expect_download() as downloaded:
            self.q("exportAssumptionsCsv").click()
        with downloaded.value.path().open(newline="", encoding="utf-8-sig") as file:
            return {(r[0], r[1]): r[2] for r in csv.reader(file) if len(r) >= 3}


def budget(u):
    u.tab("scenarios")
    u.tap("scenarioSourceFresh")
    u.put(scenarioMonthlyBudgetNew=1650, scenarioBuyPriceNew=320000, scenarioBuyCostsNew=8000,
          scenarioDownPaymentNew=20000, scenarioRentNew=1350, scenarioBuyRateNew=4,
          scenarioBuyYearsNew=30, scenarioStartPortfolioFresh=0, scenarioStartSavingsFresh=80000,
          scenarioStartDebtFresh=0, scenarioCommonMonthlyInvestmentFresh=0,
          scenarioOwnerTotalNew=300, scenarioIncomeFresh=62000, scenarioWozFresh=320000,
          scenarioPurchaseQualifyingDebtPctNew=100, scenarioPurchaseHraYearsNew=30)
    u.confirm()
    def state():
        return u.q("scenarioBudgetStatusNew").get_attribute("data-budget-status")
    buy = state()
    check("C01 Gross cost of buying exceeds the limit", buy == "over" and "1,732.25" in u.text("scenarioBudgetStatusNew"),
          message=u.text("scenarioBudgetStatusNew"))
    u.put(comparisonType="downpayment", scenarioDpPriceNew=320000, scenarioDpCostsNew=8000,
          scenarioDownANew=20000, scenarioDownBNew=50000, scenarioDpRateNew=4, scenarioDpYearsNew=30)
    u.confirm()
    check("C02 Same cash limit uses gross costs for both decisions", state() == buy == "over",
          message=u.text("scenarioBudgetStatusNew"))
    u.put(scenarioTaxTreatmentFresh="none")
    u.confirm()
    check("C03 Without tax, deposit comparison flags the same gap", state() == "over",
          message=u.text("scenarioBudgetStatusNew"))
    u.put(scenarioTaxTreatmentFresh="auto", scenarioHorizonNew=1, comparisonType="buy-rent")
    u.confirm()
    u.put(scenarioMonthlyBudgetNew="1732.24")
    u.confirm()
    check("C04 A one-cent excess has one consistent status", state() == "over",
          budget=u.text("scenarioBudgetStatusNew"), verdict=u.text("scenarioVerdictNew")[:247])
    wording = u.p.locator("body").inner_text()
    check("C05 Singular year in the review", not re.search(r"(?<![\d.])1 years\b", wording, re.I),
          matches=[line[:80] for line in wording.splitlines() if re.search(r"(?<![\d.])1 years\b", line, re.I)])


def set_joint_purchase(u, *, include=False):
    u.tab("purchase")
    u.put(housePrice=460000, ownSavings=60000, purchaseRate=3.8, wozValue=460000, grossAnnualIncome=85000)
    u.put(purchaseTransferTaxMode="starter", purchaseBuyingWith="one", purchaseBuyerAShare=60,
          purchaseBuyerAAge=32, purchaseBuyerBAge=36, purchaseBuyerAUsed="no",
          purchaseJointTaxProfile="single-allocation", purchaseAppraisedValue=460000,
          purchaseDownPayment=45000, purchaseNhgMode="standard", purchaseOwnerMonthly=300,
          purchaseDeductFees=include)


def fees(u):
    set_joint_purchase(u)
    cases = {}
    for include, fee in [(False, 0), (False, 1660), (True, 1660), (True, 0)]:
        first = not cases
        if not first:
            u.tab("purchase")
            u.put(purchaseDeductFees=include, purchaseNhgFee=fee, qualifyingBox1DebtPct=100)
        u.tab("scenarios")
        u.tap("scenarioSourceImported" if first else "scenarioRefreshImport")
        u.put(scenarioRentNew=762, scenarioTaxPartnersFresh=2)
        if not fee:
            u.put(scenarioBindingOfferDateNew="2026-11-15", scenarioNhgNonEnergyCostStackNew=460000)
        u.confirm()
        context = u.text("planContext")
        shown = u.text("scenarioVerdictNew").splitlines()[0]
        rows = u.export()
        diff = float(rows["Decision comparison", "Difference A minus B (EUR)"].lstrip("'"))
        cases[include, fee] = (context, shown, diff)
    same_closing = all("58,340" in c and "1,660" in c for c, _, _ in cases.values())
    check("C06 Both fee paths agree on closing cash", same_closing, closing=[c[0] for c in cases.values()])
    for enabled, code in [(True, "C07"), (False, "C08")]:
        calc, paid = cases[enabled, 0], cases[enabled, 1660]
        check(code + " Same result for calculated and entered NHG, deductions " +
              ("enabled" if enabled else "disabled"), same_closing and abs(calc[2]-paid[2]) < .005,
              calculated=calc, entered=paid)


def loan(u):
    u.put(phaseCount=1, box3Savings=0, startPortfolio=0)
    u.put(**{'[data-i="0"][data-field="years"]': 10, '[data-i="0"][data-field="monthlyInvest"]': 0})
    u.p.locator("#tab-investment input[type=checkbox]:visible").first.uncheck()
    u.wait(420)
    u.tab("mortgage")
    u.put(mortBalance=300000, mortRate=4, mortYears=25, grossAnnualIncome=62000, wozValue=320000)
    u.tab("scenarios")
    u.q("scenarioSourceImported").check()
    u.wait(500)
    u.put(comparisonType="mortgage-invest", scenarioExtraMonthlyNew=500, scenarioOwnerTotalNew=0,
          scenarioReturnNew=3, scenarioMonthlyBudgetNew=2000)
    def extra():
        rows = u.export()
        return [rows["Next Euro", key] for key in ["Higher modeled wealth",
                "Absolute difference at the end (EUR)", "Break-even effective annual return (%)"]]
    standard = extra()
    u.put(nextEuroHraTreatment="off")
    excluded = extra()
    u.put(scenarioTaxTreatmentFresh="none")
    both_off = extra()
    check("C09 Explicit tax exclusion agrees with main exclusion", excluded == both_off and standard != excluded,
          automatic=standard, excluded=excluded, both_off=both_off)
    override = u.q("nextEuroHraTreatment")
    allowed = override.is_enabled() and override.locator('option[value="on"]:enabled').count() > 0
    if allowed:
        u.put(nextEuroHraTreatment="on")
        forced = extra()
        u.put(scenarioTaxTreatmentFresh="auto")
        restored = extra()
        check("C10 Include relief gives the automatic result or requests missing data",
              (forced == standard == restored) or forced[0] == "Unavailable",
              override=forced, restored=restored)
    else:
        check("C10 Unsupported override is disabled", True)
        u.put(scenarioTaxTreatmentFresh="auto")
    u.put(nextEuroHraTreatment="planner", scenarioTaxTreatmentFresh="none", scenarioHorizonNew=1,
          scenarioExtraMonthlyNew=10, scenarioReturnNew=4)
    u.put(sensitivityLowNew=1, sensitivityHighNew=7, sensitivityStepNew=.5)
    exact = ((1 + .04/12)**12 - 1)*100
    for code, amount in [("C11", 10), ("C12", 100), ("C13", 500)]:
        if amount != 10:
            u.put(scenarioExtraMonthlyNew=amount)
        rows = u.export()
        rate = rows["Next Euro", "Break-even effective annual return (%)"]
        check(code + " One break-even at EUR " + str(amount) + "/month",
              rows["Next Euro", "Break-even status"] == "found" and rate != "" and abs(float(rate)-exact) < .005,
              expected=round(exact, 6), table=u.text("sensitivitySummaryNew"),
              display=u.text("nextEuroBreakEven"), exported=rate)


def dates(u):
    u.tab("purchase")
    u.put(housePrice=320000, ownSavings=30000, purchaseRate=4, wozValue=320000, grossAnnualIncome=62000)
    u.put(purchaseTransferTaxMode="starter", purchaseStarterAge=29, singleStarterUsed="no",
          purchaseDownPayment=20000, purchaseOwnerMonthly=300, purchaseNotaryTransferDate="2027-01-02")
    u.reveal("scheduleBody")
    row = u.q("scheduleBody").locator("tr").first
    u.wait(450)
    first = row.locator("td").first
    check("C14 First mortgage month follows the 2027 transfer or payments are withheld",
          not row.is_visible() or "2026" not in first.inner_text(), first=row.inner_text() if row.is_visible() else None)
    if not row.is_visible():
        assert "transfer month" in u.text("purchaseScheduleDateHelp")
        u.tab("investment")
        u.put(startYear=2027, startMonth=1)
        u.tab("purchase")
        u.reveal("scheduleBody")
        row.wait_for(state="visible")
        assert "Jan 2027" in first.inner_text()
    if row.is_visible():
        lines = first.evaluate("""e=>{const r=document.createRange(); r.selectNodeContents(e);
            return new Set([...r.getClientRects()].filter(a=>a.width>0).map(a=>Math.round(a.top))).size;}""")
        check("C15 Mobile schedule date occupies at most two lines", 1 <= lines <= 2,
              lines=lines, date=first.inner_text())


def returns(u):
    u.put(startPortfolio=100000, annualReturn="3.875", **{'[data-i="0"][data-field="years"]': 10})
    u.tab("scenarios")
    data = u.export()
    initial = float(data["investment", "Expected annual investment return (%)"])
    base = float(data["Investment", "Base annual return (%)"])
    actual = float(data["Results", "Portfolio before Box 3 (EUR)"])
    check("C16 Projection uses the entered return", abs(actual - 100000 * (1.03875**10)) < .005,
          input=initial, actual=actual)
    check("C17 The exported base rate reproduces the projection", initial == base and
          abs(actual - 100000 * ((1+base/100)**10)) < .005, input=initial, exported=base, total=actual)



def share(u):
    set_joint_purchase(u, include=True)
    u.put(purchaseNhgFee=1660, qualifyingBox1DebtPct=100)
    u.tab("scenarios")
    u.tap("scenarioSourceImported")
    u.put(scenarioRentNew=1700, scenarioTaxPartnersFresh=2)
    u.confirm()
    u.put(scenarioPurchaseQualifyingDebtPctNew=50)
    def outcome():
        u.confirm()
        costs = u.q("scenarioDeductibleFinancingCostsNew").input_value()
        verdict = u.text("scenarioVerdictNew").splitlines()[0]
        rows = u.export()
        return [float(costs), verdict, float(rows["Decision comparison", "Difference A minus B (EUR)"].lstrip("'"))]
    edited = outcome()
    u.tab("purchase")
    u.put(qualifyingBox1DebtPct=50)
    u.tab("scenarios")
    u.tap("scenarioRefreshImport")
    u.put(scenarioRentNew=1700, scenarioTaxPartnersFresh=2)
    imported = outcome()
    check("C18 Copied costs track the same 50% qualifying share in both routes",
          edited[0] == imported[0] == 2930 and abs(edited[2] - imported[2]) < .005,
          edited_in_scenarios=edited, refreshed_from_purchase=imported)


def main():
    name = sys.argv[1] if len(sys.argv)>1 else "chromium"
    if name not in ("chromium", "webkit"):
        raise SystemExit("Select chromium or webkit")
    pattern = sys.argv[2] if len(sys.argv)>2 else ".*"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = getattr(pw, name).launch(headless=True, executable_path=os.getenv("PLANNER_BROWSER_PATH"))
        print(name, browser.version)
        for journey in (budget, fees, loan, dates, returns, share):
            if not re.search(pattern, journey.__name__, re.I):
                continue
            page = browser.new_page(viewport={"width":390, "height":844}, locale="nl-NL",
                                    is_mobile=True, has_touch=True, accept_downloads=True)
            page.set_default_timeout(22000)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            try:
                page.goto(f"http://127.0.0.1:{server.server_port}/", timeout=90000)
                page.wait_for_timeout(600)
                print(journey.__name__, page.evaluate("window.__DIMP_RELEASE_IDENTITY?.buildId"))
                journey(Planner(page))
                if errors:
                    raise RuntimeError(" | ".join(errors))
            except Exception as exc:
                results["ERROR"] += 1
                print("ERROR", journey.__name__, str(exc)[:700], flush=True)
            finally:
                page.context.close()
        browser.close()
        server.shutdown()
    print(name, results)
    return int(bool(results["FAIL"] or results["ERROR"] or not results["PASS"] or (len(sys.argv)<3 and results["PASS"]!=18)))


if __name__ == "__main__":
    sys.exit(main())
