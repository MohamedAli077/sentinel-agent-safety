"""Set up SENTINEL if needed, start it and open it in the browser. Run: python start.py

Uses only the standard library. Everything is installed inside this folder.
"""
import argparse
import hashlib
import pathlib
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

ROOT = pathlib.Path(__file__).resolve().parent
VENV, WEB = ROOT / "backend" / ".venv", ROOT / "frontend"
PY = VENV / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")


def fail(text: str):
    sys.exit(f"\n{text}")


def run(*cmd, tries: int = 1) -> None:
    for left in range(tries - 1, -1, -1):
        if subprocess.run([str(c) for c in cmd], cwd=ROOT).returncode == 0:
            return
        if left:
            print("That did not work. Trying once more.")
    fail("This step failed: " + " ".join(str(c) for c in cmd) + "\nThe reason is in the messages above. See Troubleshooting in docs/USER_GUIDE.md.")


def stamp(name: str, *files: pathlib.Path) -> tuple[pathlib.Path, str]:
    """A step is repeated only when the files it depends on have changed."""
    h = hashlib.sha256()
    for f in files:
        h.update(f.relative_to(ROOT).as_posix().encode() + f.read_bytes())
    return VENV / f".{name}", h.hexdigest()


def fresh(mark: pathlib.Path, value: str) -> bool:
    return mark.exists() and mark.read_text() == value


def prepare() -> None:
    if not PY.exists() or subprocess.run([str(PY), "-m", "pip", "--version"], capture_output=True).returncode:
        print("Creating the Python environment")
        run(sys.executable, "-m", "venv", VENV, tries=2)
    mark, value = stamp("python-ready", ROOT / "backend" / "requirements.txt")
    if not fresh(mark, value):
        print("Installing Python packages")
        run(PY, "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", ROOT / "backend" / "requirements.txt", tries=2)
        mark.write_text(value)

    sources = [f for f in sorted((WEB / "src").rglob("*")) if f.is_file()] + [WEB / n for n in ("index.html", "package-lock.json", "vite.config.ts", "tsconfig.json")]
    built, value = stamp("interface-ready", *sources)
    if (WEB / "dist" / "index.html").exists() and fresh(built, value):
        return
    npm = shutil.which("npm")
    if not npm:
        fail("Node.js 22 or later is needed to build the interface. Install it from https://nodejs.org, open a new terminal and run this again.")
    packages, lock = stamp("packages-ready", WEB / "package-lock.json")
    if not (WEB / "node_modules").exists() or not fresh(packages, lock):
        print("Installing interface packages")
        run(npm, "--prefix", WEB, "ci", "--no-audit", "--no-fund", tries=2)
        packages.write_text(lock)
    print("Building the interface")
    run(npm, "--prefix", WEB, "run", "build")
    built.write_text(value)


def in_use(port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def open_when_ready(url: str) -> None:
    for _ in range(120):
        try:
            urllib.request.urlopen(f"{url}/api/health", timeout=2)
            webbrowser.open(url)
            return
        except OSError:
            time.sleep(0.5)


def main() -> None:
    sys.stdout.reconfigure(line_buffering=True)
    a = argparse.ArgumentParser(description="Set up and start SENTINEL.")
    a.add_argument("--port", type=int, default=8000)
    a.add_argument("--no-browser", action="store_true", help="do not open a browser window")
    a.add_argument("--setup-only", action="store_true", help="install and build, but do not start")
    o = a.parse_args()
    if sys.version_info < (3, 12):
        fail(f"Python 3.12 or later is needed. This is {sys.version.split()[0]}.")
    if not o.setup_only and in_use(o.port):
        fail(f"Port {o.port} is already in use. SENTINEL may be running already at http://localhost:{o.port}. To use another port: python start.py --port {o.port + 1}")
    prepare()
    if o.setup_only:
        return print("Ready. Start it with: python start.py")
    url = f"http://localhost:{o.port}"
    print(f"\nSENTINEL is starting at {url}\nPress Ctrl+C to stop it.\n", flush=True)
    if not o.no_browser:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    try:
        subprocess.run([str(PY), "-m", "uvicorn", "sentinel.api:app", "--app-dir", str(ROOT / "backend"), "--port", str(o.port)])
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
