// 오류 화면에 보여줄 "오류 번호"를 안전하게 꺼낸다.
// Next.js는 서버에서 난 오류의 상세 내용(메시지, 스택)을 브라우저로 보내지 않고, 서버 로그와 짝이 되는 짧은 번호(digest)만 준다.
// 화면에는 이 번호만 보여주고, 오류 메시지·스택은 절대 보여주지 않는다 (OWASP A10: 예외 상황을 안전하게 처리).
export function errorReference(error: unknown): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string") return null;
  // 글자·숫자·-·_ 만, 최대 24자: 예상 밖의 값(긴 문장, 태그 등)이 화면에 나오지 않게 한다
  return /^[A-Za-z0-9_-]{1,24}$/.test(digest) ? digest : null;
}
