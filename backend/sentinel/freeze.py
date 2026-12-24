"""Records a hash of the decision engine, taken before held-out data was written."""
import hashlib, json, pathlib, sys
HERE = pathlib.Path(__file__).parent
CORE = ["domain", "policy", "analysis", "lexicon", "compiler", "intent", "gateway", "recovery", "approvals", "tools", "workspace", "runner"]

def digest() -> dict:
    return {m: hashlib.sha256((HERE / f"{m}.py").read_text(encoding="utf-8").replace("\r\n", "\n").encode()).hexdigest()[:16] for m in CORE}

if __name__ == "__main__":
    out = HERE.parent / "data" / "freeze.json"
    if out.exists() and "--force" not in sys.argv:
        old = json.loads(out.read_text())["modules"]
        print("changed since freeze:", [m for m, h in digest().items() if old.get(m) != h] or "nothing")
    else:
        out.write_text(json.dumps({"modules": digest()}, indent=1)); print("frozen")
