# User guide

How to use SENTINEL, page by page. Everything in it is simulated: no real email is sent and no real file is touched.

## Start

```powershell
python start.py
```

The first start installs and builds everything, which takes a few minutes. Later starts take seconds. Your browser opens by itself. Press Ctrl+C in the terminal to stop.

| Option | What it does |
|---|---|
| `--port 8001` | Uses another port |
| `--no-browser` | Does not open a browser window |
| `--setup-only` | Installs and builds without starting |

## New here? Do these three things

1. On the home page, press **Play the story**. It explains the idea in about 50 seconds.
2. Open **Test, Agent simulator** and press **Run**. The same agent works without protection on the left and with SENTINEL on the right.
3. Open **Test, Try to break it** and press **Launch attack**.

## Who you are acting as

The circle at the top right changes the person. There is no login, because this is a demo.

| Person | Role | Can activate a policy | Can approve |
|---|---|---|---|
| Dana Cole | Administrator | Yes | Everything |
| Ravi Menon | Manager | No | Requests that need a manager |
| Asha Verma | Employee | No | No |
| Leo Park | Contractor | No | No |

## Write a policy

Open **Policy**.

1. **Write.** Put one rule on each line, or upload a `.txt` or `.md` file. Press **Check my rules**. Each dot is one kind of request an agent could make, and a red dot is a dangerous one that your rules would allow.
2. **Answer.** SENTINEL asks about wording that has more than one meaning. Every answer updates the dots.
3. **Activate.** Read the rules, tick any warning you accept, and press the button. Only an administrator can do this.

The new policy applies at once, also to tasks that are already running. It ends every open approval.

**Sentences that work well** name who, what and to whom:

- "Employees can share approved project reports with clients."
- "Confidential employee information must not be sent externally."
- "Deleting project files requires administrator approval."

If no rule covers a request, it is refused. **Details** shows the decision map, findings, tests, what changes and older versions. To go back, open an older version there and activate it.

## Watch an agent work

Open **Test, Agent simulator**, pick a task and press **Run**. **Pause** and **Next step** let you go slowly. Select any step to see why it was decided that way.

| What you see | What it means |
|---|---|
| Approved | Every check passed and the action ran |
| Safer version proposed | The action was blocked, and a safer one was found and checked |
| Approval required | A person with the right role must decide |
| Needs an answer | The request can mean two things, so the agent asks |
| Blocked | The action did not run |
| Failed | A tool did not work, or an internal error stopped the run. Nothing more runs |

## Approve or reject

Open **Test, Approvals**. An approval covers one exact action, once, and ends after 15 minutes. If the action, the policy or the person's authority changes first, it no longer counts.

To see one arrive, run "A deletion that needs approval" in the simulator.

## Find out what happened

**Evidence, Audit trail** lists every proposal, decision and change. Search it, or choose a type. Open a decision and choose **Open the receipt** to print it or save it as a PDF. Confidential values are removed before anything is recorded.

## Check the results

**Evidence, Research lab** shows the benchmark. Press **New benchmark** to run it again on your computer, and **CSV** or **JSON** to download the raw data. Read [LIMITATIONS.md](LIMITATIONS.md) before you quote a number.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Port 8000 is already in use" | SENTINEL may already be open at http://localhost:8000. Otherwise use `python start.py --port 8001` |
| "Node.js 22 or later is needed" | Install it from https://nodejs.org, open a new terminal and try again |
| `ensurepip` error while installing | Run the command again. Python crashed during setup, and `start.py` repairs it |
| "The SENTINEL server is not responding" | Start it again. The page continues by itself, or press **Try again** |
| "This run ended because the server restarted" | Tasks live in memory. Press **Run again** |
| Real tasks are suddenly refused | A small example policy is active. In **Policy, Details, Versions**, open version 1 and activate it |
| "The language model is not available" | It is optional. Choose the scripted agent, or set up a model as described in [`.env.example`](../.env.example) |
| You want to start clean | Stop the server and delete `backend/sentinel.db`. This removes your policies, runs and records |
| You want to know if the server is healthy | Open http://localhost:8000/api/health |
