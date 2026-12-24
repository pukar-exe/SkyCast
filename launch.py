"""Start backend and open the browser when the same-origin application is ready."""
import os, sys, time, subprocess, webbrowser
from pathlib import Path
from urllib.request import urlopen
from urllib.error import URLError

ROOT=Path(__file__).resolve().parent
URL="http://127.0.0.1:8000"
def main():
    os.environ.setdefault("OMP_NUM_THREADS","2")
    try:
        with urlopen(URL+"/health",timeout=1):
            print("Port 8000 already has a server. Stop it before launching SkyCast.")
            return 1
    except (URLError,TimeoutError,ConnectionError):
        pass
    process=subprocess.Popen([sys.executable,"-m","uvicorn","app.main:app","--host","127.0.0.1","--port","8000"],cwd=ROOT/"backend")
    try:
        for _ in range(100):
            if process.poll() is not None:
                print("Server could not start. Check the output above.");return 1
            try:
                with urlopen(URL+"/health",timeout=1) as r:
                    if r.status==200:break
            except (URLError,TimeoutError,ConnectionError):
                time.sleep(.3)
        else:
            print("Server readiness timed out.");return 1
        print("\nSkyCast: "+URL+" | Analytics: "+URL+"/analytics.html\nPress Ctrl+C to stop.",flush=True)
        webbrowser.open(URL)
        return process.wait()
    except KeyboardInterrupt:
        return 0
    finally:
        if process.poll() is None:
            process.terminate()
            try:process.wait(timeout=5)
            except subprocess.TimeoutExpired:process.kill();process.wait()
if __name__=="__main__":
    raise SystemExit(main())
