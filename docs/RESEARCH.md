# Research

Each arXiv record below was opened on 2026-12-23. Author limitations are paraphrased from the papers. "Our reading" is our own interpretation.

## Question

Can a framework that validates its own policy, reads context and repairs blocked actions improve the balance of security, finished work, approval burden and cost over simpler guardrails?

## Gaps we target

| Gap | Where it is noted | What we built | Status |
|---|---|---|---|
| Generated tests share the generator's mistakes | Prose2Policy future work | Expected results only from people and invariants | Tested, 16 policies |
| Ambiguous or too-broad rules | Autoformalization, Progent | Questions with fixed effects, exhaustive checks | 11 of 11 labelled ambiguities found, 3 of 4 unsafe drafts flagged |
| Blocking strands the agent | Soteria | Verifiable alternatives, checked again | Tested, with scripted agents only |
| Authority goes stale | AuthDiff (a related but different definition) | Second decision before execution | 2 of 2 held-out drift scenarios |
| Too many approvals | CaMeL (user fatigue) | Approval only where a rule asks | 4 against 28 requests |

## Claims that stay experimental

- That these gains hold for agents that replan on their own.
- That they hold for wording, tasks and labels written by other people.
- That a stronger LLM judge would still fall behind.

## Papers

### [AgentSpec: Customizable Runtime Enforcement for Safe and Reliable LLM Agents](https://arxiv.org/abs/2503.18666)

Wang, Poskitt, Sun

- **Contribution:** A small rule language with triggers, predicates and enforcement actions, checked at runtime across code, embodied and driving agents. Also tests rules written by an LLM.
- **Limits, per the authors:** Enforcement happens at separate checkpoints, so it does not reason about where a sequence of actions may lead later.
- **Our reading:** Whoever writes the rule must notice that it is ambiguous or too broad.
- **How SENTINEL differs:** SENTINEL checks the policy itself, over every request type, before it can be used.

### [GuardAgent: Safeguard LLM Agents by a Guard Agent via Knowledge-Enabled Reasoning](https://arxiv.org/abs/2406.09187)

Xiang et al.

- **Contribution:** A guard agent turns safety requests into a plan and then into guardrail code that runs deterministically.
- **Limits, per the authors:** The toolbox is specified by hand, and the reasoning steps are not validated.
- **Our reading:** Running generated code widens the trusted surface.
- **How SENTINEL differs:** SENTINEL never runs generated code. Policies are typed data in a closed schema.

### [Defeating Prompt Injections by Design (CaMeL)](https://arxiv.org/abs/2503.18813)

Debenedetti et al.

- **Contribution:** Separates trusted control flow from untrusted data and attaches capabilities to values, enforced when tools are called.
- **Limits, per the authors:** Needs security policies, can tire users with confirmations, leaves some side channels, and notes that policy conflicts become hard to manage.
- **Our reading:** Its data-flow guarantee is much stronger than ours.
- **How SENTINEL differs:** SENTINEL borrows the trusted and untrusted split but tracks values by matching stored text, not by full data-flow. It focuses on the policy side instead.

### [Formal Policy Enforcement for Agentic Systems (FORGE / PCAS)](https://arxiv.org/abs/2602.16708)

Palumbo et al.

- **Contribution:** Datalog policies enforced at runtime over an event graph of past actions.
- **Limits, per the authors:** Covers only instrumented channels, and the policy must be fixed in advance. Verified synthesis of task-specific policies is left open.
- **Our reading:** Its policies can express history, which ours cannot.
- **How SENTINEL differs:** SENTINEL works on the earlier step: whether the written policy says what its author meant.

### [Soteria: Formally Verified Planning with Runtime Enforcement for Safe LLM Agents](https://arxiv.org/abs/2611.17880)

He, Desai, Malik, Gupta

- **Contribution:** Verifies a structured plan before execution and uses it to guide the agent when an action is blocked.
- **Limits, per the authors:** Specifications come from a partly manual process, tool contracts are assumed to be faithful, and provers may not finish.
- **Our reading:** Closest to our recovery goal, with stronger guarantees and more planning cost.
- **How SENTINEL differs:** SENTINEL recovers through a fixed list of checkable edits, and confirms tool effects from workspace state.

### [Progent: Securing AI Agents with Privilege Control](https://arxiv.org/abs/2504.11703)

Shi et al.

- **Contribution:** Symbolic privilege rules over tool calls. An LLM drafts and updates them, and a solver decides whether an update narrows or expands access.
- **Limits, per the authors:** Users can approve bad expansions or give ambiguous tasks, and text-only attacks are out of scope.
- **Our reading:** Expansion checks compare versions, but do not say whether the first policy matched intent.
- **How SENTINEL differs:** SENTINEL adopts the idea that expansion needs consent, and adds questions and human-owned tests for the first version.

### [AuthDiff: Measuring and Constraining Authorization Drift in LLM Agents](https://arxiv.org/abs/2612.29904)

Li et al.

- **Contribution:** Defines authorization drift, measures it by replaying requests before and after each policy update, and rejects flagged updates.
- **Limits, per the authors:** Finite probes and model-generated anchors limit coverage, and message meaning is not assessed.
- **Our reading:** Drift there means policy updates that widen access without a trusted grant.
- **How SENTINEL differs:** Our domain is small enough to compare every request instead of probes. Our drift scenarios are different: authority that goes stale between decision and execution.

### [LLM Agent Authorization Across Context Compaction](https://arxiv.org/abs/2611.32194)

Fei et al.

- **Contribution:** Shows that summaries written by a model can be mistaken for the user's words, and proposes carrying the user's authenticated text across the boundary.
- **Limits, per the authors:** Tested on replayed sessions. Values that a user leaves to a document stay exposed until its source is authenticated.
- **Our reading:** Authority must attach to who said something, not where it appears in context.
- **How SENTINEL differs:** SENTINEL stores the user's messages verbatim in a separate channel. We do not test compaction.

### [VEPA: Verified Evolving Formal Policy for Lifelong LLM Agent Guardrails](https://arxiv.org/abs/2610.12813)

Nguyen et al.

- **Contribution:** Learns policy patches from deployment feedback and admits only structurally valid, conflict-free rules with enough evidence.
- **Limits, per the authors:** The parser that maps interactions to events is still neural. The language has a fixed schema and only allow or refuse, with escalation and sanitization left as future work.
- **Our reading:** Structural validity does not show that a rule matches intent.
- **How SENTINEL differs:** SENTINEL has approval, clarification and redaction outcomes. It does not learn from deployment.

### [AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents](https://arxiv.org/abs/2406.13352)

Debenedetti et al.

- **Contribution:** 97 realistic tasks and 629 security test cases for agents that use tools over untrusted data.
- **Limits, per the authors:** Its tool filter fails when tools cannot be planned ahead or when the task's own tools suffice for the attack.
- **Our reading:** Scoring from environment state is the right model for our benchmark.
- **How SENTINEL differs:** We have not run AgentDojo, so no result here can be compared with published AgentDojo numbers.

### [Prose2Policy (P2P): A Practical LLM Pipeline for Translating Natural-Language Access Policies into Executable Rego](https://arxiv.org/abs/2603.15799)

Gupta, Sreenivasamurthy

- **Contribution:** An LLM pipeline from natural-language access rules to executable Rego, with generated tests.
- **Limits, per the authors:** The authors plan to separate policy generation from test generation, because shared errors can hide mistakes.
- **Our reading:** This is the closest prior work to our Policy Studio.
- **How SENTINEL differs:** SENTINEL takes expected results only from administrator labels and fixed invariants, never from the policy generator.

### [Say What You Mean: Natural Language Access Control with Large Language Models for Internet of Things (LACE)](https://arxiv.org/abs/2505.23835)

Cheng et al.

- **Contribution:** Natural-language access control for smart homes, with entailment checks and solver-based conflict detection.
- **Limits, per the authors:** Tested mainly in smart homes. Interpretation is partly subjective, and LLM decisions add delay.
- **Our reading:** Conflict detection on generated policies already exists. We do not claim it as new.
- **How SENTINEL differs:** SENTINEL applies the checks to agent tool calls, and turns each ambiguity into a question with fixed effects.

### [Autoformalization of Agent Instructions into Policy-as-Code](https://arxiv.org/abs/2606.26649)

Mondl, Maisel, Brock

- **Contribution:** Turns agent instructions into Cedar policies with a generator, a verifier and a critic.
- **Limits, per the authors:** Cedar is stateless, which limits workflows that depend on order. Overly strict policies reduce usefulness.
- **Our reading:** Overly strict policies are the same trade-off that our false-rejection metric measures.
- **How SENTINEL differs:** SENTINEL reports over-permission and over-restriction separately against hand-written rules.

## Guidance and documentation reviewed

### [OWASP AI Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html)

- **What it says:** Enforce authorization outside the agent, treat external data as untrusted, bind each approval to the exact action with an expiry and replay protection, and fail closed.
- **What SENTINEL does:** SENTINEL enforces in the gateway, keeps tool output apart from the user's words, and issues expiring approvals and single-use tokens for one exact action.
- **Gaps and differences:** No real login or step-up authentication, no rate or cost limits on tool calls, no long-term memory controls, and no multi-agent controls.

### [Cedar policy language documentation](https://docs.cedarpolicy.com/auth/authorization.html)

- **What it says:** Requests are denied by default and forbid overrides permit. A policy that errors is skipped and reported. Schema validation catches type and attribute mistakes when policies are created.
- **What SENTINEL does:** SENTINEL uses the same default deny and the same precedence for denials, and rejects a policy that does not fit its schema.
- **Gaps and differences:** Cedar is a mature, general language with a soundness proof for its validator. Ours is a small custom model. We added an approval effect because the Cedar pages we read describe only permit and forbid. We did not run Cedar or review its separate analysis tools.
