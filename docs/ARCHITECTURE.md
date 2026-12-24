# Architecture

```mermaid
flowchart LR
  U[User request] --> A[Task agent]
  U -->|trusted text| I[Intent grant]
  A -->|proposed action| G{Safety gateway}
  I --> G
  P[Active policy] --> G
  W[(Workspace facts)] --> G
  G -->|blocked| R[Recovery]
  R -->|candidate| G
  G -->|needs approval| H[Person]
  H --> G
  G -->|single-use token| T[Tool executor]
  T --> W
  T --> V[Outcome check]
  G --> L[(Audit trail)]
  V --> L
```

```mermaid
flowchart LR
  N[Policy text] --> C[Compiler] --> Q{Clear?}
  Q -->|no| K[Question to administrator] --> C
  Q -->|yes| S[Schema check] --> X[Exhaustive analysis] --> E[Human-owned tests] --> D[Diff with active policy] --> Z[Administrator activates]
  M[Language model draft] -.second reading.-> E
```

## Decisions that matter

**A finite domain.** A request has seven attributes: role, action, resource type, classification, recipient, approved, employee data. That gives 1,592 valid request types. A rule is a set of allowed values per attribute, so overlap and conflict are exact set operations. This is why there is no Z3: enumeration takes about 20 ms and needs no solver.

**Order of decisions.** Deny, then approval, then permit, then default deny. Expired permissions lapse. Expired denials stay.

**Trusted and untrusted input.** Only the user's messages reach `intent.py`. Tool results are stored apart and used only to explain where a suspicious value came from. Facts such as classification come from the workspace, never from the agent's claims.

**No bypass.** The executor needs an HMAC token bound to one action and usable once. Only the gateway can create it. This is enforced inside one process, so it protects against the agent, not against hostile code in the server.

**Language models have no authority.** A model may act as the agent, give a second reading of a policy, or serve as baseline B. No SENTINEL decision depends on one.

**Risk points.** Risk is a sum of documented points in `gateway.py`, shown with each decision. It is not a probability and never overrides a rule.

## Modules (`backend/sentinel`)

| Module | Job |
|---|---|
| `domain`, `policy`, `analysis` | Request space, rules, evaluator, exhaustive checks |
| `lexicon`, `compiler`, `studio` | Plain language to policy, questions, tests, activation gate |
| `intent`, `gateway`, `recovery`, `approvals` | Runtime decisions |
| `workspace`, `tools`, `runner` | Simulator, token-checked tools, execution state machine |
| `playground` | Runs one attack with and without the gateway, in its own workspace |
| `story` | Computes the data for Story mode from real runs and saves nothing |
| `llm`, `llm_roles` | Provider-independent model access |
| `metrics`, `benchmark`, `policy_eval`, `freeze` | Experiments |
| `db`, `service`, `api` | Persistence and HTTP |
