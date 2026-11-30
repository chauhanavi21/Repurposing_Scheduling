import { expect, test } from "@playwright/test";
import { exampleTranscript } from "../src/repurpose/example";

test("opens source-linked sample drafts, edits a post and copies it", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Create drafts" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Try sample" }).click();
  await expect(
    page.getByText("3 drafts ready.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "X", exact: true }).click();
  const source = await page.locator("#source-excerpt blockquote").innerText();
  expect(exampleTranscript).toContain(source);

  const body = page.getByLabel("Draft text");
  const copy = page.getByRole("button", { name: "Copy post" });
  await body.fill("中".repeat(141));
  await expect(page.getByText("282 / 280 · Over limit")).toBeVisible();
  await expect(copy).toBeDisabled();
  const edited = "This is the revised draft.";
  await body.fill(edited);
  await copy.click();
  await expect(page.getByText("Draft copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    edited,
  );

  await page.getByRole("button", { name: "Newsletter", exact: true }).click();
  await expect(page.getByLabel("Draft text")).toHaveValue(/^Subject:/);
  await page.getByRole("button", { name: "X", exact: true }).click();
  await expect(body).toHaveValue(edited);
});

test("creates ten drafts from a long paste in the mobile layout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const transcript = Array.from(
    { length: 24 },
    (_, i) => `Section ${i + 1}. ${exampleTranscript}`,
  ).join("\n\n");
  await page.getByLabel("Transcript text").fill(transcript);
  await page.getByRole("button", { name: "Create drafts" }).click();
  await expect(
    page.getByText("10 drafts ready.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Draft to edit" }).locator("option"),
  ).toHaveCount(10);
  await expect(page.locator("#source-excerpt blockquote")).toContainText(
    "When I started publishing",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "X", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Draft to edit" }).locator("option"),
  ).toHaveCount(4);
});

test("cancels a pending request and can generate again", async ({ page }) => {
  await page.goto("/");
  let release: () => void = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/drafts", async (route) => {
    if (route.request().method() === "POST") await hold;
    await route.continue().catch(() => {});
  });

  try {
    await page.getByRole("button", { name: "Try sample" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Drafting canceled.")).toBeVisible();
  } finally {
    release();
    await page.unroute("**/api/drafts");
  }
  await page.getByRole("button", { name: "Try sample" }).click();
  await expect(
    page.getByText("3 drafts ready.", { exact: true }),
  ).toBeVisible();
});
