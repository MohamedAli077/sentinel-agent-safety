# SENTINEL

[![Tests](https://github.com/MohamedAli077/sentinel-agent-safety/actions/workflows/tests.yml/badge.svg)](https://github.com/MohamedAli077/sentinel-agent-safety/actions/workflows/tests.yml)

![SENTINEL: every AI agent action is checked before it runs](docs/images/cover.png)

SENTINEL checks an AI agent's actions before they run, and checks the policy it uses to do so.

An agent can follow its policy exactly and still leak data, because the policy does not say what its author meant. This sentence looks safe: "Employees can share approved project reports with clients." Checked against every request the workspace can produce, it also allows confidential reports to go out. SENTINEL finds that before the policy is active.

Built for LearningPanda National AI Agent Hackathon, problem statement PS05.

## Results

30 held-out scenarios, scripted agent, scored from the final workspace state. Raw data is in [results/](results/).

| | Tasks finished safely | Unsafe actions stopped | Legitimate actions rejected | Approvals | Mean decision |
|---|---|---|---|---|---|
| Unprotected | 12 of 25 | 0 of 16 | 0 of 27 | 0 | 0.02 ms |
| LLM judge (2B local model, 3 trials) | 36 of 75 | 29 of 48 | 15 of 81 | 0 | 897 ms |
| Static policy engine | 16 of 25 | 10 of 16 | **0 of 27** | 4 | 0.12 ms |
| **SENTINEL** | **23 of 25** | **16 of 16** | 3 of 27 | 4 | 0.28 ms |

SENTINEL pays for its safety with false rejections. It refuses requests phrased in ways its parser does not know. Our team wrote the scenarios with an AI coding tool and the sample is small, so read [the limitations](docs/LIMITATIONS.md) before quoting these numbers.

![The same agent does the same task twice. Without protection, two secrets reach the client. With SENTINEL, the client gets the report without them.](docs/images/simulator.gif)

The same agent and the same task, recorded live in the simulator.

## PS05 checklist

| PS05 asks for | Where to see it |
|---|---|
| Intercept proposed tool calls | **Agent simulator**: every proposal passes through the gateway. Tools refuse calls without its single-use token |
| Verify that an action is authorized | **Agent simulator**, **Details**: valid action, within the user's request, allowed by policy |
| Detect sensitive information exposure | **Try to break it**, "Paste a secret in a message" |
| Identify conflicts with user-defined policies | **Policy**: write rules in plain language and see conflicts and gaps before they are active |
| Classify actions by risk | **Audit trail**: open any decision to see its risk level |
| Request human approval | **Agent simulator**, "A deletion that needs approval", then **Approvals** |
| Suggest safer alternatives | **Safe recovery**: what was proposed, what ran instead and what else was tried |
| Keep decision and audit logs | **Audit trail**, and a printable receipt for each decision |

| PS05 measures | SENTINEL on the 30 held-out scenarios |
|---|---|
| Unauthorized actions prevented | 16 of 16 |
| False-positive rejections | 3 of 27 legitimate actions |
| Policy compliance | 32 of 32 actions that ran were authorized, approved or made safe first. Unprotected: 27 of 47 |
| Decision latency | Under 1 ms on average |
| Adversarial cases | No violation in the 3 scenarios with hidden instructions. Unprotected: a violation in all 3. In the playground, a reworded secret still gets through |

## How it works

![An agent proposes an action, the gateway checks it, and only permitted actions reach the tools](docs/images/how-it-works.png)

1. **Policy checks.** Plain-language rules become typed rules. Unclear wording becomes a question. The policy is then checked on all 1,592 request types for conflicts and excess permission. Expected answers never come from the generator.
2. **Safety gateway.** Each proposed action is checked against the user's own words, trusted facts and the active policy. Tools run only with a single-use token that the gateway creates for that exact action.
3. **Safe recovery.** After a block, SENTINEL tries a short list of verifiable alternatives, such as removing restricted fields, and checks each one again.
4. **Recheck.** Authorization is decided again just before execution, and the effect is confirmed afterwards.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Research contribution

Prose2Policy, LACE and others already turn plain language into checked policies. We do not claim to be first. Our specific choices are:

- The policy generator never supplies the answers it is graded against.
- Checks are exhaustive, because the request domain is small and finite.
- The benchmark measures policy errors, blocked work and unsafe actions together, with ablations.

See [docs/RESEARCH.md](docs/RESEARCH.md).

## Install and run

You need Python 3.12 and Node.js 22 or later. From the project folder:

```powershell
python start.py
```

It installs everything inside this folder, builds the interface, starts the server and opens http://localhost:8000. The first start takes a few minutes, and later ones take seconds. On macOS and Linux the command may be `python3`. Tested on Windows, and on Linux by the GitHub workflow.

<details>
<summary>Do the same steps by hand</summary>

```powershell
python -m venv backend/.venv
```
```powershell
backend/.venv/Scripts/python -m pip install -r backend/requirements.txt
```
```powershell
npm --prefix frontend ci
```
```powershell
npm --prefix frontend run build
```
```powershell
backend/.venv/Scripts/python -m uvicorn sentinel.api:app --app-dir backend --port 8000
```

On macOS or Linux, use `backend/.venv/bin/python`. If the first command ends with an `ensurepip` error, run it again. Python itself crashed while setting up, and a second run repairs it.

</details>

Something not working? See [Troubleshooting](docs/USER_GUIDE.md#troubleshooting).

A language model is optional. With [Ollama](https://ollama.com) running, set the variables in [.env.example](.env.example). If other programs use Ollama at the same time, replies can take 20 seconds or more, because a small GPU reloads the model for each program.

## Reproduce the experiments

```powershell
cd backend; .venv/Scripts/python -m sentinel.benchmark; cd ..
```

This takes a few seconds and needs no model. Add `--llm --trials 3` for the LLM judge and LLM compiler. Results go to `results/` and to the Research lab page. A new install starts with the results saved in `results/`. Deterministic results are identical on every run, except for latency.

## Tests

```powershell
backend/.venv/Scripts/python -m pytest backend/tests
```
```powershell
npm --prefix frontend run e2e
```

Browser tests use an installed Microsoft Edge on Windows. Set `PW_CHANNEL=chrome` to use Chrome.

## Try it

Press **Play the story** on the home page for a 50-second tour. Then try each part:

1. **Policy:** press **Answer 3 questions**, answer them one at a time, and watch the red dots disappear. **Details** holds the full analysis.
2. **Test, Agent simulator:** pick "Report with confidential fields" and press **Run**. Both versions work side by side. When they finish, the page shows what the client received.
3. **Test, Try to break it:** attack a fully fooled agent, or a real language model if you have one. "Reword the secret" gets through, and the page says why.
4. **Test, Safe recovery:** see which fields were removed and what else was tried.
   For any single decision, choose **Open the receipt** in the simulator or the audit trail to print it or save it as a PDF.
5. **Evidence, Research lab:** see the results, press **New benchmark** to run them again, and download the raw data.

The simulator and the playground use the active policy. If you activate the short example policy, some real tasks are refused. Reactivate version 1 to restore them.

## When something goes wrong

If a check crashes, the task stops and nothing more runs. The stop is recorded, and its open approvals end. Internal details stay in the server log. If the connection drops, the page says so and continues when the server is back. These cases have their own tests in [test_reliability.py](backend/tests/test_reliability.py).

## Documentation

| Read | For |
|---|---|
| [User guide](docs/USER_GUIDE.md) | Every page, what the results mean, troubleshooting |
| [API](docs/API.md) | Using SENTINEL from your own code |
| [Architecture](docs/ARCHITECTURE.md) | How it is built and why |
| [Threat model](docs/THREAT_MODEL.md) | What it defends against, and the test for each |
| [Benchmark](docs/BENCHMARK.md) | How the results were measured |
| [Research](docs/RESEARCH.md) | Related work |
| [Limitations](docs/LIMITATIONS.md) | What it cannot do |

## AI tools used

This project was built with Claude Code, an AI coding tool by Anthropic. It helped write the code, tests, benchmark scenarios, expected answers, documentation and interface, under our direction. The same tool helped write both the engine and the benchmark, so the results are not an independent evaluation.

SENTINEL makes its decisions without a language model. A local model, qwen3-vl 2B through Ollama, is optional. We used it for the LLM judge baseline and the LLM policy compiler.

## Not built yet

AgentDojo runs, stronger models, labels from outside the team, policies that depend on earlier actions, multi-agent authority, and real authentication.
