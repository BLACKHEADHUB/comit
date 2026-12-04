import { describe, expect, it } from "vitest";
import { getProjectTemplate, isProjectTemplateId, PROJECT_TEMPLATES } from "@/lib/projectTemplates";

describe("project starter templates", () => {
  it("각 템플릿은 안내, 언어, 시작 코드를 함께 제공한다", () => {
    for (const template of PROJECT_TEMPLATES.filter((item) => item.id !== "blank")) {
      expect(template.prompt.length).toBeGreaterThan(0);
      expect(template.code.length).toBeGreaterThan(0);
      expect(["javascript", "python", "html"]).toContain(template.language);
    }
  });

  it("빈 프로젝트는 예전 동작과 같은 빈 코드로 시작한다", () => {
    expect(getProjectTemplate("blank")).toMatchObject({ language: "plaintext", code: "", prompt: "" });
  });

  it("알 수 없는 템플릿 ID는 입력 검증에서 거부하고 기본 선택 함수는 빈 프로젝트로 안전하게 돌아간다", () => {
    expect(isProjectTemplateId("unknown")).toBe(false);
    expect(getProjectTemplate("unknown").id).toBe("blank");
  });
});
