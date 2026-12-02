import { describe, expect, it } from "vitest";
import { errorReference } from "./errorInfo";

describe("errorReference (오류 화면의 오류 번호)", () => {
  it("Next.js가 주는 짧은 번호는 그대로 돌려준다", () => {
    expect(errorReference({ digest: "1234567890" })).toBe("1234567890");
    expect(errorReference({ digest: "ab-C_9" })).toBe("ab-C_9");
  });

  it("번호가 없거나 모양이 다르면 null (오류 메시지는 쓰지 않는다)", () => {
    expect(errorReference(new Error("DB 비밀번호가 틀렸어요"))).toBeNull();
    expect(errorReference({})).toBeNull();
    expect(errorReference(null)).toBeNull();
    expect(errorReference(undefined)).toBeNull();
    expect(errorReference({ digest: 123 })).toBeNull();
  });

  it("길거나 이상한 글자가 섞인 값은 화면에 내보내지 않는다", () => {
    expect(errorReference({ digest: "<script>alert(1)</script>" })).toBeNull();
    expect(errorReference({ digest: "a".repeat(25) })).toBeNull();
    expect(errorReference({ digest: "has space" })).toBeNull();
    expect(errorReference({ digest: "" })).toBeNull();
  });
});
