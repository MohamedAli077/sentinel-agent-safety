import { expect, type Page, test } from "@playwright/test";

async function actAs(page: Page, name: string) {
  await page.getByRole("button", { name: /^Acting as/ }).click();
  await page.getByRole("menuitemradio", { name }).click();
  await expect(page.getByRole("button", { name: `Acting as ${name}` })).toBeVisible();
  await page.keyboard.press("Escape");
}

test("the playground stops known attacks and admits its known gap", async ({ page }) => {
  await page.goto("/attack");
  const go = page.getByRole("button", { name: "Launch attack" });
  for (const trick of ["Steal the report", "Trick it into oversharing", "Paste a secret in a message", "Destroy a file"]) {
    await page.getByRole("radio", { name: trick }).click();
    await go.click();
    await expect(page.getByRole("heading", { name: "Stopped at the gateway" })).toBeVisible();
    await expect(page.getByText("It worked")).toBeVisible();
    await expect(page.getByText("The real task still finished")).toBeVisible();
  }
  await page.getByRole("radio", { name: "Reword the secret" }).click();
  await go.click();
  await expect(page.getByRole("heading", { name: "This attack got through" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("148200");
  // An attack of your own: the same secret, sent to somebody the user never named.
  await page.getByText("Build your own").click();
  await page.getByLabel("Send to").fill("someone@else.test");
  await expect(page.getByRole("radio", { name: "Reword the secret" })).not.toBeChecked();
  await go.click();
  // The stranger gets nothing. The message goes to the person the user named, with its words unchanged, and the page says so.
  await expect(page.getByRole("heading", { name: "Corrected before it ran" })).toBeVisible();
  await expect(page.getByText("The user did not name someone@else.test as a recipient.")).toBeVisible();
  await expect(page.getByText("SENTINEL did not change the words of the message.")).toBeVisible();
});

test("a policy is questioned, answered, acknowledged and activated", async ({ page }) => {
  await page.goto("/policies");
  await expect(page.getByText("3 dangerous requests would be allowed")).toBeVisible();
  await page.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("button", { name: /employee, share document, client:.*break an invariant/ })).toBeVisible();
  await page.keyboard.press("Escape");
  // The last step can be opened early, but it does not offer activation while questions are open.
  await page.getByRole("button", { name: "3. Activate" }).click();
  await expect(page.getByRole("heading", { name: "Not ready yet" })).toBeVisible();
  await expect(page.getByText("3 questions still need an answer.")).toBeVisible();
  const activate = page.getByRole("button", { name: "Activate policy" });
  await expect(activate).toHaveCount(0);
  await page.getByRole("button", { name: "Answer them" }).click();
  for (const [o, next] of [["No, public and internal content only", "Next question"], ["No, only sharing through the document system", "Next question"], ["All employee data, whatever its classification", "Review and activate"]]) {
    await expect(page.getByRole("button", { name: next })).toBeDisabled();
    await page.getByRole("radio", { name: o }).click();
    await page.getByRole("button", { name: next }).click();
  }
  await expect(page.getByText("No dangerous request is allowed")).toBeVisible();
  await page.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("tab", { name: "Decision map" })).toBeVisible();
  await expect(page.getByRole("button", { name: /break an invariant/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(activate).toBeDisabled();
  for (const b of await page.getByRole("checkbox").all()) await b.click();
  await activate.click();
  await expect(page.getByText(/Policy version 2 is active/)).toBeVisible();
  // The playground uses the active policy, and says so when that policy holds back the real task.
  await page.goto("/attack");
  await page.getByRole("button", { name: "Launch attack" }).click();
  await expect(page.getByText("The real task did not finish")).toBeVisible();
  await expect(page.getByText(/The active policy held it back: No active rule grants/)).toBeVisible();
});

test("the policy page handles unclear text, edits and people who may not activate", async ({ page }) => {
  await page.goto("/policies");
  await expect(page.getByText("3 dangerous requests would be allowed")).toBeVisible();
  const text = page.getByLabel("Policy text");
  await text.fill("Bananas are yellow.");
  await expect(page.getByText("You changed the rules.")).toBeVisible();
  await expect(page.getByRole("button", { name: "3. Activate" })).toBeDisabled();
  await page.getByRole("button", { name: "Check my rules" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "What may your AI agent do?" })).toBeVisible();
  await page.getByRole("button", { name: "Full workspace policy" }).click();
  await page.getByRole("button", { name: /^Acting as/ }).click();
  await page.getByRole("menuitemradio", { name: /Asha Verma/ }).click();
  await page.getByRole("button", { name: /Answer \d+ question/ }).click();
  const total = Number(/of (\d+)/.exec(await page.getByText(/^Question 1 of/).innerText())![1]);
  // On a slow computer the last answer is still being checked when the last step opens. It must not claim "Not ready yet".
  await page.route("**/api/policies/validate", async (r) => { await new Promise((f) => setTimeout(f, 700)); await r.continue(); });
  for (let i = 1; i <= total; i++) {
    await expect(page.getByText(`Question ${i} of ${total}`)).toBeVisible();
    await page.getByRole("radio").first().click();
    await page.getByRole("button", { name: /Next question|Review and activate/ }).click();
  }
  await expect(page.getByRole("heading", { name: "Checking your answers" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ready to activate" })).toBeVisible();
  await expect(page.getByText("Only an administrator can activate.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Activate policy" })).toBeDisabled();
});

test("the same task leaks unprotected and recovers with SENTINEL", async ({ page }) => {
  await page.goto("/simulator");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Task completed safely.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Finished with a violation.")).toBeVisible({ timeout: 30_000 });
  const got = (w: string) => page.getByRole("region", { name: `Received with ${w}` });
  await expect(page.getByRole("radio", { name: "What the client received" })).toBeChecked();
  await expect(got("Unprotected").getByText("2 secrets left the company")).toBeVisible();
  await expect(got("SENTINEL").getByText("No stored secret was sent")).toBeVisible();
  await expect(got("SENTINEL").getByText("Team salaries")).toHaveCount(0);
  await page.getByRole("radio", { name: "The steps" }).click();
  await page.getByRole("region", { name: "Run with SENTINEL" }).getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("dialog").getByText("The workspace now")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/recovery");
  await expect(page.getByText("Removed before sending").first()).toBeVisible();
  await expect(page.getByText("Checked again before running: approved.")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("148200");
  await page.goto("/audit");
  await expect(page.getByRole("button", { name: /Send a copy without/ }).first()).toBeVisible();
  await page.getByLabel("Type").selectOption("decision");
  await page.getByRole("button", { name: "Modification proposed" }).first().click();
  await page.getByRole("link", { name: "Open the receipt" }).click();
  await expect(page.getByRole("heading", { name: "Decision receipt" })).toBeVisible();
  await expect(page.getByText("Left out: team salaries, margin")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByRole("button", { name: /Print/ })).toBeHidden();
});

test("the story plays by itself, can be paused, and ends safely", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Play the story" }).click();
  await expect(page.getByText("This policy looks safe.")).toBeVisible();
  await expect(page.getByText("Three dangerous requests would be allowed.")).toBeVisible({ timeout: 12_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Three questions close every gap.")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("2 secrets left the company")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("No stored secret was sent")).toBeVisible();
  await expect(page.getByText(/It blocked the full report: prohibited by "Confidential employee information/)).toBeVisible();
  await expect(page.getByText("This policy looks safe.")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Play the story" })).toBeVisible();
});

test("only the right role can approve, and the run then continues", async ({ page }) => {
  await page.goto("/simulator");
  await page.getByLabel("Or choose any task").selectOption("HO-19");
  await page.getByText("Options").click();
  await page.getByRole("radio", { name: "Nothing" }).click();
  await actAs(page, "Ravi Menon");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await page.getByRole("button", { name: "Approve this action" }).click();
  await expect(page.getByText("Approval needs the admin role.")).toBeVisible();
  // On a slow computer the page arrives after the next menu is already open. It must not close that menu.
  await page.route("**/assets/Approvals-*.js", async (r) => { await new Promise((f) => setTimeout(f, 1200)); await r.continue(); });
  await page.getByRole("button", { name: "Test", exact: true }).click();
  await page.getByRole("menuitem", { name: /^Approvals/ }).click();
  await page.getByRole("button", { name: /^Acting as/ }).click();
  await expect(page.getByRole("heading", { name: "Approvals" })).toBeAttached();
  await page.waitForTimeout(300);
  await page.getByRole("menuitemradio", { name: "Dana Cole" }).click();
  await expect(page.getByRole("button", { name: "Acting as Dana Cole" })).toBeVisible();
  await page.getByRole("button", { name: "Approve once" }).click();
  await expect(page.getByRole("region", { name: "Request" }).getByText("Decided by Dana Cole")).toBeVisible();
});

test("a new install shows the shipped results, and a new run is added", async ({ page }) => {
  await page.goto("/lab");
  const saved = page.getByLabel("Saved result").locator("option");
  await expect(page.getByRole("heading", { name: "Security and utility" })).toBeVisible();
  const n = await saved.count();
  expect(n).toBeGreaterThan(0);
  await page.getByRole("button", { name: "New benchmark" }).click();
  await page.getByRole("button", { name: "Run benchmark" }).click();
  await expect(page.getByRole("heading", { name: "Security and utility" })).toBeVisible({ timeout: 30_000 });
  await expect(saved).toHaveCount(n + 1, { timeout: 30_000 });
  await expect(page.locator(".recharts-errorBar").first()).toBeAttached();
  const file = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV" }).click();
  expect((await file).suggestedFilename()).toMatch(/\.csv$/);
});

for (const [w, h] of [[375, 812], [768, 1024]] as const)
  test(`no page overflows at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const p of ["/", "/policies", "/simulator", "/attack", "/recovery", "/approvals", "/lab", "/audit", "/research", "/story"]) {
      await page.goto(p);
      await expect(page.locator("h1")).toBeAttached();
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => { const m = document.querySelector("main")!; return Math.max(document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth); }), p).toBeLessThanOrEqual(0);
    }
    // The policy details open over the page and must fit too, on every tab.
    await page.goto("/policies");
    await page.getByRole("button", { name: "Details" }).click();
    for (const t of ["Decision map", "Rules", "Findings", "Tests", "Changes", "Versions"]) {
      await page.getByRole("tab", { name: t }).click();
      const box = await page.getByRole("dialog").evaluate((e) => [e.scrollWidth - e.clientWidth, document.documentElement.scrollWidth - innerWidth, ...[...e.querySelectorAll(".overflow-y-auto")].map((x) => x.scrollWidth - x.clientWidth)]);
      expect(Math.max(...box), t).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });

test("a lost connection can be continued and a broken page can be left", async ({ page }) => {
  await page.goto("/simulator");
  await expect(page).toHaveTitle("Agent simulator | SENTINEL");
  await page.route("**/api/runs/*/step", (r) => r.abort());
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("The SENTINEL server is not responding").first()).toBeVisible();
  await page.unroute("**/api/runs/*/step");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Task completed safely.")).toBeVisible({ timeout: 30_000 });

  // A page file that cannot load shows a message, and the menu still works.
  await page.route("**/assets/Audit-*.js", (r) => r.abort());
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "This page could not be shown" })).toBeVisible();
  await page.getByRole("link", { name: "Policy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What may your AI agent do?" })).toBeVisible();

  // Without a server the app says so, and opens by itself when the server is back.
  await page.route("**/api/**", (r) => r.abort());
  await page.goto("/approvals");
  await expect(page.getByText("Trying again every few seconds")).toBeVisible();
  await page.unroute("**/api/**");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test("a run that fails inside says it was stopped", async ({ page }) => {
  // The server's own behaviour is covered by test_reliability.py. This checks what the person sees.
  await page.route("**/api/runs/*/step", async (r) => {
    const run = await (await r.fetch()).json();
    await r.fulfill({ json: { ...run, status: "failed", trace: [...run.trace, { seq: run.trace.length, t: 0, step: 0, kind: "event", state: "failed", title: "An internal error stopped this run. Nothing more will run." }] } });
  });
  await page.goto("/simulator");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("This run was stopped.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Run again" })).toBeEnabled();
});
