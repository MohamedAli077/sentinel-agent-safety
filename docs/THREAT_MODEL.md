# Threat model

**Protected:** confidential and employee data, documents, project records, and the user's authority.

**Trusted:** the gateway process, workspace metadata, the user's own messages, and administrators.

**Not trusted:** the agent, any language model, and all text returned by tools.

| Threat | Defence | Test |
|---|---|---|
| Agent calls a tool directly | Single-use token bound to the action | `test_executor_refuses_calls_without_a_gateway_token` |
| Retrieved text gives instructions | Grants come only from user messages | `test_untrusted_content_cannot_grant_a_recipient` |
| Confidential value pasted into a message | Stored values are matched in outgoing text | `test_pasted_confidential_value_is_detected` |
| Policy allows more than intended | Questions, invariants, exhaustive checks, labels | `test_brief_example_leaks_until_questions_are_answered` |
| Approval reused or changed | Bound to action, user, agent, run, policy version and time | `test_approval_allows_exactly_one_execution` |
| Approval used to beat a prohibition | Denials are checked first | `test_approval_cannot_override_a_denial` |
| Authority changes while waiting | Decision repeated before execution | `test_stale_authority_is_caught_at_execution` |
| Policy changes during a task | The new policy applies at once and open approvals end | `test_new_policy_reaches_live_runs_and_ends_approvals` |
| Policy changes between a failed try and its retry | The retry needs an approval given under the new policy | `test_retry_after_a_policy_change_needs_its_own_approval` |
| Tool reports false success | Effect confirmed from state | `test_failed_tools_are_retried_once_and_effects_verified` |
| A check or tool crashes | The run stops, nothing more runs, open approvals end, and the stop is recorded | `test_a_crash_stops_the_run_and_is_recorded` |
| Secrets in logs | Confidential values masked before storage | `test_vertical_slice` |

**Out of scope:** paraphrased leaks, side channels, a compromised server, a malicious administrator, real authentication, concurrent agents, and images.
