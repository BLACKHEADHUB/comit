import { expect, test, type Page } from "@playwright/test";
import { createProject } from "./helpers";

const STARTER_CODE = 'print("from class starter")\n';

async function createPythonClass(page: Page) {
  await page.goto("/class/create");
  await page.locator('input[name="title"]').fill("Python 실습반");
  await page.getByRole("button", { name: "수업 만들기" }).click();
  const joinCode = (await page.locator("code").first().innerText()).trim();
  await page.getByRole("link", { name: /수업 화면으로 이동/ }).click();
  await page.getByRole("button", { name: "수업·과제 설정" }).click();
  await page.getByLabel("시작 언어").selectOption("python");
  await page.getByRole("textbox", { name: /시작 코드/ }).fill(STARTER_CODE);
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByText("수업 정보와 과제 설정을 저장했어요.")).toBeVisible();
  return joinCode;
}

test("수업에서 일괄 생성한 팀은 시작 코드와 시작 언어를 받는다", async ({ browser, page: teacher }) => {
  await createPythonClass(teacher);
  await teacher.getByRole("button", { name: "팀 일괄 생성" }).click();
  await teacher.getByLabel("만들 팀 수 (1~30)").fill("1");
  await teacher.getByRole("button", { name: "1개 팀 만들기" }).click();
  const inviteText = await teacher.locator('[aria-label="생성된 팀 초대 링크"] li').first().innerText();
  const inviteUrl = inviteText.match(/https?:\/\/\S+/)?.[0];
  expect(inviteUrl).toBeTruthy();

  const studentContext = await browser.newContext({ storageState: await teacher.context().storageState() });
  const student = await studentContext.newPage();
  await student.goto(new URL(inviteUrl!).pathname);
  await student.locator('input[name="nickname"]').fill("실습학생");
  await student.getByRole("button", { name: "합류하기" }).click();
  await expect(student.getByLabel("언어")).toHaveValue("python");
  await student.locator(".monaco-editor").first().waitFor();
  const code = await student.evaluate(() =>
    (window as unknown as { monaco: { editor: { getModels: () => { getValue: () => string }[] } } }).monaco.editor.getModels()[0].getValue()
  );
  expect(code).toBe(STARTER_CODE);
  await studentContext.close();
});

test("수업 코드로 연결한 빈 프로젝트에 시작 언어와 코드가 설정된다", async ({ browser, page: teacher }) => {
  const joinCode = await createPythonClass(teacher);
  const studentContext = await browser.newContext({ storageState: await teacher.context().storageState() });
  const student = await studentContext.newPage();
  await createProject(student, "팀장학생", "빈 Python 팀");
  const projectUrl = student.url();
  await student.goto(`${projectUrl}/report`);
  await student.getByLabel("반 코드").fill(joinCode);
  await student.getByRole("button", { name: "수업에 연결" }).click();
  await expect(student.getByText(/Python 실습반.*수업에 연결돼 있어요/)).toBeVisible();
  await student.goto(projectUrl);
  await expect(student.getByLabel("언어")).toHaveValue("python");
  await student.locator(".monaco-editor").first().waitFor();
  const code = await student.evaluate(() =>
    (window as unknown as { monaco: { editor: { getModels: () => { getValue: () => string }[] } } }).monaco.editor.getModels()[0].getValue()
  );
  expect(code).toBe(STARTER_CODE);
  await studentContext.close();
});
