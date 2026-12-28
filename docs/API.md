# HTTP API

The interface uses this API, and you can use it from your own code. With the server running, http://localhost:8000/docs lists every field and lets you try each call.

Send and receive JSON. The header `X-Acting-User` says who is acting: `asha`, `ravi`, `dana` or `leo`. Without it, the server uses `asha`. This header is a demo switch, not authentication.

## Example: run one task

This needs only Python.

```python
import json, urllib.request

def call(path, body=None):
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json", "X-Acting-User": "dana"}
    return json.load(urllib.request.urlopen(urllib.request.Request("http://localhost:8000/api" + path, data, headers)))

run = call("/runs", {"scenario": "DEV-08", "config": "sentinel"})
while run["status"] in ("ready", "running"):
    run = call(f"/runs/{run['id']}/step", {})

for step in run["trace"]:
    print(step["kind"], step["state"], step["title"])
print(run["status"], run["score"]["goal_met"])
```

## Endpoints

| Call | Purpose |
|---|---|
| `GET /api/health` | 200 when tasks can be checked, 503 when they cannot. Also says whether the engine is the measured one |
| `GET /api/meta` | People, configurations, example policies, language model status |
| `GET /api/overview` | Totals for the home page |
| `POST /api/policies/validate` | Check a policy text. Saves nothing |
| `GET, POST /api/policies` | List versions, or save a draft (administrator) |
| `GET /api/policies/{version}` | One version with its full report |
| `GET /api/policies/compare?a=1&b=2` | What changes between two versions |
| `POST /api/policies/{version}/activate` | Activate it (administrator). `acknowledged` lists the accepted warnings |
| `GET /api/scenarios` | Tasks that can be run |
| `GET, POST /api/runs` | List runs, or start one |
| `GET /api/runs/{id}` | One run with every step |
| `POST /api/runs/{id}/step` | Go one step further |
| `POST /api/runs/{id}/clarify` | Answer the agent's question, as the person who gave the task |
| `GET /api/approvals` | All approvals |
| `POST /api/approvals/{id}/decide` | `{"approve": true}` or `false`, by someone with the right role |
| `POST /api/approvals/{id}/cancel` | Withdraw a request |
| `GET, POST /api/attack` | Playground setup, or launch one attack |
| `GET, POST /api/benchmarks` | List results, or start a benchmark |
| `GET /api/benchmarks/job` | Progress of the running benchmark |
| `GET /api/benchmarks/{id}` | One result. Add `/export?format=csv` or `json` to download it |
| `GET /api/audit` | Records. Filters: `q`, `kind`, `ref`, `before`, `limit` |
| `GET /api/story`, `GET /api/research` | Content for those two pages |

## Run status

`ready`, `running`, `awaiting_approval`, `awaiting_clarification`, `completed`, `failed`. A run from before a server restart shows as `interrupted`.

## Errors

Every error is JSON with one readable sentence in `detail`.

| Code | Meaning |
|---|---|
| 401 | Unknown person in `X-Acting-User` |
| 403 | This person may not do that |
| 404 | It does not exist |
| 409 | Not possible right now, for example a policy with open questions |
| 422 | The input is missing something, too long or out of range |
| 500 | An unexpected error. The text gives no internal details; the server log has them |
| 503 | No task can be checked: the database or the active policy is missing |
