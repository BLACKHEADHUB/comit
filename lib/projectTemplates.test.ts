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

  it("NumPy 템플릿은 지원 라이브러리를 import하고 학생 과제를 안내한다", () => {
    expect(getProjectTemplate("python-numpy")).toMatchObject({
      language: "python",
      prompt: expect.stringContaining("평균"),
      code: expect.stringContaining("import numpy as np"),
    });
  });

  it("충돌 실습은 같은 원본에서 시작해 두 변경을 직접 선택하도록 안내한다", () => {
    const template = getProjectTemplate("conflict-resolution");
    expect(template).toMatchObject({ language: "javascript", code: 'console.log("팀 프로젝트 시작");\n' });
    expect(template.prompt).toContain("같은 원본에서 시작");
    expect(template.prompt).toContain("내 코드에 바로 합치기");
    expect(template.prompt).toContain("다시 Comit");
  });

  it("알 수 없는 템플릿 ID는 입력 검증에서 거부하고 기본 선택 함수는 빈 프로젝트로 안전하게 돌아간다", () => {
    expect(isProjectTemplateId("unknown")).toBe(false);
    expect(getProjectTemplate("unknown").id).toBe("blank");
  });
});
