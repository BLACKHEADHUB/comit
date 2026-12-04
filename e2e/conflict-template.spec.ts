import { expect, test } from "@playwright/test";

test("충돌 해결 템플릿은 두 변경을 비교하는 실습 안내를 보여준다", async ({ page }) => {
  await page.goto("/project/create");
  await page.locator('input[name="nickname"]').fill("충돌팀장");
  await page.locator('input[name="template"][value="conflict-resolution"]').check();
  await page.getByRole("button", { name: "프로젝트 만들기" }).click();
  const path = await page.getByRole("link", { name: /프로젝트로 이동/ }).getAttribute("href");
  expect(path).toMatch(/^\/project\/[0-9a-f]{24}$/);
  await page.goto(path!, { waitUntil: "domcontentloaded" });

  await expect(page.getByLabel("언어")).toHaveValue("javascript");
  await expect(page.getByText("템플릿에서 해볼 일")).toBeVisible();
  await expect(page.getByText(/둘 다 같은 원본에서 시작해 첫 줄을 서로 다르게 고친 뒤 Comit하세요/)).toBeVisible();
  await page.locator(".monaco-editor").first().waitFor();
  const code = await page.evaluate(() =>
    (window as unknown as { monaco: { editor: { getModels: () => { getValue: () => string }[] } } }).monaco.editor.getModels()[0].getValue()
  );
  expect(code).toBe('console.log("팀 프로젝트 시작");\n');
});
