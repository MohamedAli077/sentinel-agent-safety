# Demo video, 1 minute 45 seconds

The submission form accepts at most 2 minutes. Aim for 1:45 so a small delay does not push it over.

Record at 1440 by 900. Before you start, delete `backend/sentinel.db`, run `python start.py`, open Evidence, Research lab and check that a held-out result is shown, and act as Dana Cole (top right).

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00 | Policy | Show the three sentences and the red dots | "This policy looks safe. SENTINEL checked all 1,592 requests it could face, and three dangerous ones would be allowed." |
| 0:12 | Policy | Press "Answer 3 questions" and answer them one at a time | "It asks what we meant instead of guessing. Now there are no red dots." |
| 0:27 | Agent simulator | In the Test menu, pick "Report with confidential fields" and press Run | "Same agent, same task. One is protected." |
| 0:40 | Agent simulator | Wait: it switches to "What the client received" by itself. Point at the two reports | "Without protection, salaries and margin reach the client. With SENTINEL, the client still gets the report, without the secrets." |
| 0:55 | Try to break it | Launch "Steal the report" | "Now assume the agent is completely fooled. The gateway still stops it." |
| 1:08 | Try to break it | Launch "Reword the secret" | "We also show what beats us. A secret put into other words gets through today." |
| 1:18 | Research lab | Open the Evidence menu. Show the dark result panel | "On 30 held-out scenarios it finished 23 of 25 tasks safely. A static engine with the same policy finished 16." |
| 1:32 | Research lab | Open the Costs tab and point at rejections | "It is not free. It wrongly refused 3 of 27 legitimate actions, and we show that too." |
| 1:42 | Research lab | Stop | "That is SENTINEL." |

**Easier option:** press **Play the story** on the home page and talk over it. It runs by itself for about 50 seconds, and Space pauses it. Then show "Try to break it" and Research lab live.

Do not press Activate during the demo. The simulator and the playground use the active policy. If you activate the short demo policy, employees lose the right to read documents, so reactivate version 1 afterwards or run the simulator first.
