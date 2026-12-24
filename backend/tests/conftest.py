import json, pathlib, sys
import pytest
ROOT = pathlib.Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
from sentinel.compiler import compile_text
from sentinel.studio import ORG_ANSWERS, ORG_TEXT

@pytest.fixture(scope="session")
def policy():
    return compile_text(ORG_TEXT, ORG_ANSWERS).policy

@pytest.fixture(scope="session")
def scenario():
    rows = {s["id"]: s for f in ("dev", "heldout") for s in json.loads((ROOT / f"data/scenarios_{f}.json").read_text(encoding="utf-8"))}
    import copy
    return lambda i: copy.deepcopy(rows[i])

@pytest.fixture
def client(tmp_path):
    from fastapi.testclient import TestClient
    from sentinel.api import create_app
    with TestClient(create_app(f"sqlite:///{(tmp_path / 't.db').as_posix()}")) as c:
        yield c
