import { devices, expect, test } from "@playwright/test";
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

const firstCue =
  "After each call I write down the question the customer asked and what changed in our reply.";
const secondCue =
  "A small example makes the workflow easier to explain and gives the reader a concrete habit to try.";
const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
  devices["Pixel 7"];

const captionWorkflows = [
  {
    device: "desktop",
    options: {},
    name: "interview.srt",
    content:
      "1\n00:08:42,000 --> 00:09:01,000\n" +
      firstCue +
      "\n\n2\n00:09:01,000 --> 00:09:08,500\n" +
      secondCue,
  },
  {
    device: "phone",
    options: {
      viewport,
      userAgent,
      deviceScaleFactor,
      isMobile,
      hasTouch,
      reducedMotion: "reduce" as const,
    },
    name: "interview.vtt",
    content:
      "WEBVTT\n\n08:42.000 --> 09:01.000\n" +
      firstCue +
      "\n\n09:01.000 --> 09:08.500\n" +
      secondCue,
  },
];

for (const workflow of captionWorkflows) {
  test.describe(workflow.device, () => {
    test.use(workflow.options);

    test("previews captions locally, then cites each selected draft's time range", async ({
      page,
    }) => {
      await page.goto("/");
      let generations = 0;
      page.on("request", (request) => {
        if (
          request.method() === "POST" &&
          request.url().endsWith("/api/drafts")
        )
          generations++;
      });
      await page.getByLabel("Transcript text").fill(exampleTranscript);
      await page.getByLabel("Upload captions").setInputFiles({
        name: workflow.name,
        mimeType: "text/plain",
        buffer: Buffer.from(workflow.content),
      });

      const preview = page.getByRole("region", { name: "Caption preview" });
      await expect(preview.getByText(workflow.name)).toBeVisible();
      await expect(preview.getByText("08:42–09:01")).toBeVisible();
      await expect(preview.getByText(firstCue)).toBeVisible();
      expect(generations).toBe(0);

      await page.getByRole("button", { name: "Create drafts" }).click();
      await expect(page.getByText("10 drafts ready.")).toBeVisible();
      expect(generations).toBe(1);
      const source = page.locator("#source-excerpt");
      await expect(source.getByText("08:42–09:01")).toBeVisible();
      await expect(source.getByText(workflow.name)).toBeVisible();
      await expect(source.locator("blockquote")).toHaveText(firstCue);
      await page.getByLabel("Draft to edit").selectOption("draft-2");
      await expect(source.getByText("09:01–09:08.500")).toBeVisible();
      await expect(source.locator("blockquote")).toHaveText(secondCue);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);

      await page.getByRole("button", { name: "Remove captions" }).click();
      await expect(page.getByLabel("Transcript text")).toHaveValue(
        exampleTranscript,
      );
      await expect(source.getByText(workflow.name)).toBeVisible();
      await page.getByRole("button", { name: "Create drafts" }).click();
      await expect(source.getByText(workflow.name)).toHaveCount(0);
      await expect(source.locator(".caption-time")).toHaveCount(0);
    });
  });
}

test("rejects invalid timing in both the browser and the draft endpoint", async ({
  page,
  request,
}) => {
  const content = "1\n00:00:08,000 --> 00:00:02,000\n" + firstCue + secondCue;
  await page.goto("/");
  await page.getByLabel("Upload captions").setInputFiles({
    name: "invalid.srt",
    mimeType: "text/plain",
    buffer: Buffer.from(content),
  });
  const form = page.getByRole("form", { name: "Transcript" });
  await expect(form.getByRole("alert")).toHaveText(
    "Caption 1 has an invalid time range.",
  );
  await expect(
    page.getByRole("button", { name: "Create drafts" }),
  ).toBeDisabled();
  const response = await request.post("/api/drafts", {
    data: { captions: { format: "srt", content }, formats: ["x"] },
  });
  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({
    error: "Caption 1 has an invalid time range.",
  });
});
