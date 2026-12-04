import { expect, test } from "@playwright/test";
import { createProject, joinProject } from "./helpers";

test("프로젝트 언어 설정을 저장하고 팀원 화면과 새로고침에 공유한다", async ({ browser, page: leader }) => {
  const inviteUrl = await createProject(leader, "언어팀장", "공유 언어 설정");
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await joinProject(member, inviteUrl, "언어팀원");

  const leaderLanguage = leader.getByLabel("언어");
  await leaderLanguage.selectOption("python");
  await expect(leaderLanguage).toHaveValue("python");
  await expect(leaderLanguage).toBeEnabled();

  await member.evaluate(() => window.dispatchEvent(new Event("focus")));
  const memberLanguage = member.getByLabel("언어");
  await expect(memberLanguage).toHaveValue("python");
  await memberLanguage.selectOption("html");
  await expect(memberLanguage).toHaveValue("html");
  await expect(memberLanguage).toBeEnabled();

  await leader.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(leaderLanguage).toHaveValue("html");

  await member.reload();
  await expect(member.getByLabel("언어")).toHaveValue("html");
  await memberContext.close();
});
