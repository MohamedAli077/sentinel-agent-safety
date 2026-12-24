# Plan and status

**MVP:** policy text to activated policy, gateway, recovery, approvals, audit, benchmark, nine pages, including an attack playground. **Done.**

**Success criteria:** safer completion than a static engine using the same policy, with the cost in false rejections reported. **Met on our own held-out set only.**

| Risk | Status |
|---|---|
| Self-written evaluation is not independent | Open. Highest priority |
| Small LLM makes baseline B weak | Open. Repeat with a stronger model |
| Parser refuses normal phrasing | Open. Measured at 3 of 27 |
| Compiler can misread without asking | Open. See PH-12 |

**Next, in order**

1. Ask two or three people outside the team to write scenarios and policies. Freeze, then test once.
2. Repeat the LLM runs with a stronger model through the OpenAI-compatible setting.
3. Handle "but" sentences and more verbs in the compiler. Then write a new held-out set, because the current one has been seen.
4. Run a small AgentDojo subset if time allows.
5. Record the video from `DEMO_SCRIPT.md`.
