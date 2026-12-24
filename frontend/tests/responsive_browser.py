"""Optional graphical QA, run against an already running local SkyCast server.
Install the test-only playwright package and browser separately. No app dependencies change.
"""
import argparse,json,os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright

SIZES=[(320,568),(360,800),(390,844),(430,932),(768,1024),(1024,768),(1366,768),(1920,1080),(2560,1440),(3840,2160)]
def main():
    arg=argparse.ArgumentParser()
    arg.add_argument("--url",default="http://127.0.0.1:8000")
    arg.add_argument("--channel",default=None,help="e.g. msedge or chrome; otherwise Playwright bundled Chromium")
    arg.add_argument("--executable",default=None)
    arg.add_argument("--output",default="browser-artifacts")
    args=arg.parse_args()
    out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
    results=[]
    with sync_playwright() as pw:
        opts={"headless":True}
        if args.channel:opts["channel"]=args.channel
        if args.executable:opts["executable_path"]=args.executable
        try:browser=pw.chromium.launch(**opts)
        except Exception as exc:
            print("BROWSER UNAVAILABLE:",str(exc))
            return 2
        for w,h in SIZES+[(844,390),(1024,768)]:
            context=browser.new_context(viewport={"width":w,"height":h},device_scale_factor=2 if w<=430 else 1,has_touch=w<=768,is_mobile=w<=430,accept_downloads=True)
            page=context.new_page();errs=[];requests=[]
            page.on("pageerror",lambda error:errs.append(str(error)))
            page.on("request",lambda req:requests.append(req.url))
            # Reproducible real application demo using existing demo API, with external imagery blocked.
            page.route("https://en.wikipedia.org/**",lambda r:r.abort())
            page.route("https://commons.wikimedia.org/**",lambda r:r.abort())
            page.route("https://www.wikidata.org/**",lambda r:r.abort())
            row={"width":w,"height":h,"status":"FAIL"}
            try:
                page.goto(args.url+"/",wait_until="domcontentloaded")
                page.wait_for_function("document.querySelector('#status').dataset.state==='demo'")
                def overflow():
                    return page.evaluate("({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth})")
                row["home_collapsed"]=overflow()
                assert row["home_collapsed"]["scroll"]<=row["home_collapsed"]["client"]+1
                assert page.locator("#headerSearch").is_visible() and page.locator("#searchBtn").count()==0
                assert page.locator("#hourlyForecast .forecast-tile").count()==8
                assert page.locator("#dailyForecast .forecast-tile").count()==7
                before=len([u for u in requests if '/weather/dashboard?' in u])
                page.locator("#hourlyBtn").click()
                assert page.locator("#hourlyForecast .forecast-tile").count()==24
                assert page.locator("#hourlyBtn").inner_text().startswith("Show Less")
                row["home_expanded"]=overflow()
                assert row["home_expanded"]["scroll"]<=row["home_expanded"]["client"]+1
                assert page.get_by_role("heading",name="Today's Highlights").count()==1
                assert page.get_by_role("heading",name="Explore the world").count()==1
                if w<=430:
                    for selector in ["#hourlyForecast","#dailyForecast"]:
                        assert page.locator(selector).evaluate("(el)=>el.scrollWidth>el.clientWidth")
                        page.locator(selector).evaluate("(el)=>el.scrollLeft=el.scrollWidth")
                        assert page.locator(selector).evaluate("(el)=>el.scrollLeft>0")
                page.locator("#homeBtn").click()
                assert page.locator("#hourlyForecast .forecast-tile").count()==8
                assert len([u for u in requests if '/weather/dashboard?' in u])==before
                page.locator("#headerSearch").click()
                page.locator("#cityInput").fill("Itahari")
                page.locator("#cityForm button").click()
                page.locator("#searchResults button").first.click()
                page.wait_for_function("document.querySelector('#status').dataset.state==='demo'")
                assert "Itahari" in page.locator("#placeName").inner_text()
                page.locator("#dailyForecast button").first.click()
                assert page.locator("#dayDialog").is_visible()
                page.locator("#dayDialog [data-close]").click()
                page.locator("#lightBtn").click()
                assert page.locator("html").get_attribute("data-theme")=="light"
                page.locator("#darkBtn").click()
                if w in (390,1366,3840):page.screenshot(path=str(out/f"home-{w}x{h}.png"),full_page=True)
                page.get_by_role("link",name="Analytics").click()
                page.wait_for_function("document.getElementById('rows').textContent!=='—'",timeout=60000)
                row["analytics"]=overflow()
                assert row["analytics"]["scroll"]<=row["analytics"]["client"]+1
                assert page.locator("a[href='/docs']").count()==0 and page.locator("#tempGraph").count()==0
                page.wait_for_function("document.getElementById('prediction').textContent!=='—'",timeout=60000)
                assert page.locator("#mlRows tr").count()==30
                if w in (390,1366):page.screenshot(path=str(out/f"analytics-{w}x{h}.png"),full_page=True)
                page.get_by_role("link",name="Home").first.click()
                page.wait_for_function("document.querySelector('#status').dataset.state==='demo'")
                assert "Itahari" in page.locator("#placeName").inner_text()
                assert not errs,errs
                row["status"]="PASS"
            except Exception as exc:
                row["error"]=str(exc)
            row["console_errors"]=errs
            results.append(row);print(json.dumps(row),flush=True)
            context.close()
        browser.close()
    (out/"responsive-results.json").write_text(json.dumps(results,indent=2))
    return 0 if all(r["status"]=="PASS" for r in results) else 1
if __name__=="__main__":raise SystemExit(main())
