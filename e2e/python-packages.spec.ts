import { expect, test } from "@playwright/test";
import { setEditorCode } from "./helpers";

test("Python import로 Pyodide의 NumPy 패키지를 자동으로 불러와 실행한다", async ({ page }) => {
  await page.goto("/project/create");
  await page.locator('input[name="nickname"]').fill("패키지연습팀");
  await page.locator('input[name="template"][value="python-greeting"]').check();
  await page.getByRole("button", { name: "프로젝트 만들기" }).click();
  const path = await page.getByRole("link", { name: /프로젝트로 이동/ }).getAttribute("href");
  expect(path).toMatch(/^\/project\/[0-9a-f]{24}$/);
  await page.goto(path!, { waitUntil: "domcontentloaded" });

  await setEditorCode(page, "import numpy as np\nprint(np.array([1, 2, 3]).sum())\n");
  await page.getByRole("button", { name: "▶ 실행" }).click();
  const output = page.getByRole("log", { name: "실행 결과" });
  await expect(output.locator(":scope > span").filter({ hasText: /^6$/ })).toHaveCount(1, { timeout: 70_000 });
  await expect(output).not.toContainText("ModuleNotFoundError");
});
