# Limitations

- Our team wrote the scenarios, labels and gold policies with an AI coding tool that also helped write the engine. The held-out sets came after the engine was frozen, but they are not independent.
- The held-out set is small: 30 scenarios and 16 policies. Intervals are wide.
- The main comparison uses scripted agents. An agent that replans after a block could recover without SENTINEL, which would shrink the recovery advantage.
- The LLM judge is a 2-billion-parameter local model. A stronger model would likely do better, and this result says nothing about frontier models.
- The LLM judge has no approval step, so it cannot complete the three tasks that need approval.
- Users' requests are read by a rule-based parser. Unfamiliar phrasing is refused, which is the main cause of SENTINEL's false rejections.
- The policy compiler handles restricted English. It can still misread a sentence without asking, as PH-12 in the held-out set shows.
- Confidential text is found by exact matching. Paraphrased or translated secrets pass through. The "Reword the secret" attack in the playground shows this.
- The playground tests one fixed task. It shows how the gateway behaves and is not evidence of overall safety.
- Identity is a demo switch, not a login. Do not deploy this as it is.
- Live runs are kept in memory and stop if the server restarts.
- The language-model agent was tried live on five scenarios with the 2B model. There were no violations and four of five goals were met. It is a demo, not part of the benchmark.
- Live runs share one lock, so a slow model reply holds up other live runs.

## Future work

- Run a subset of AgentDojo
- Repeat the LLM comparison with stronger models
- Labels from people outside the team
- Policies that depend on earlier actions
- Paraphrase-aware detection of confidential content
- Several agents sharing authority, concurrent runs, and images
