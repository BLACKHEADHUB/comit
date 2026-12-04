import { expect, test, type Page } from "@playwright/test";
import { comit, createProject, openSubmission, setEditorCode } from "./helpers";

const BASE = ["one", "two", "three", "four", "five", "six", ""].join("\n");

async function merge(page: Page) {
  await page.getByRole("button", { name: "병합하기" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /병합하기/ }).click();
}

async function backToProject(page: Page) {
  await page.getByRole("link", { name: /프로젝트로 돌아가기/ }).click();
  await page.locator(".monaco-editor").first().waitFor();
}

test("AI 요약을 함께 요청해도 제출 저장이 먼저 끝난다", async ({ page }) => {
  await createProject(page, "혼자", "AI 분리 저장");
  await setEditorCode(page, BASE);
  await page.getByRole("button", { name: "Comit하기" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("제출 제목").fill("AI 확인용 제출");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "제출하기" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText("제출을 저장했어요! AI 분석은 별도 요청으로 진행해요.")).toBeVisible();
  await openSubmission(page, /내 제안/, "AI 확인용 제출");
  await expect(page.getByText("괜찮아요, 제출은 잘 저장됐어요.")).toBeVisible();
});

// 서로 다른 곳을 고친 제출은 첫 병합 이후에도 재제출 없이 이어서 병합할 수 있다
test("겹치지 않는 제출은 최신 원본과 자동 병합된다", async ({ page }) => {
  await createProject(page, "혼자", "다시 얹기");
  await setEditorCode(page, BASE);
  await comit(page, "원본");
  await openSubmission(page, /내 제안/, "원본");
  await merge(page);
  await expect(page.getByText("병합 완료!")).toBeVisible();
  await backToProject(page);

  // 같은 원본에서 두 개의 제출을 만든다: A는 첫 줄, B는 마지막 줄을 고친다
  await setEditorCode(page, BASE.replace("one", "ONE"));
  await comit(page, "A: 첫 줄");
  await setEditorCode(page, BASE.replace("six", "SIX"));
  await comit(page, "B: 마지막 줄");

  await openSubmission(page, /내 제안/, "A: 첫 줄");
  await merge(page);
  await expect(page.getByText("병합 완료!")).toBeVisible();
  await backToProject(page);

  // B는 이전 원본 기준이어도 A와 다른 줄을 고쳤으므로 그대로 병합할 수 있다
  await openSubmission(page, /내 제안/, "B: 마지막 줄");
  await expect(page.getByRole("button", { name: "병합하기" })).toBeVisible();
  await merge(page);
  await expect(page.getByText("병합 완료!")).toBeVisible();

  await backToProject(page);
  const code = await page.evaluate(() =>
    (window as unknown as { monaco: { editor: { getModels: () => { getValue: () => string }[] } } }).monaco.editor.getModels()[0].getValue()
  );
  expect(code).toBe(BASE.replace("one", "ONE").replace("six", "SIX"));
});
