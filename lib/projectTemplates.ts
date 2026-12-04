import type { Language } from "@/lib/draft";

export const PROJECT_TEMPLATES = [
  {
    id: "blank",
    name: "빈 프로젝트",
    description: "코드 없이 팀의 작업 공간만 만들어요.",
    language: "plaintext",
    prompt: "",
    code: "",
  },
  {
    id: "python-greeting",
    name: "Python 인사말",
    description: "함수를 읽고 반환 문구를 바꿔보는 짧은 연습이에요.",
    language: "python",
    prompt: "반환 문구를 한국어로 바꾸고, 다른 이름으로도 실행해 보세요. 팀원은 줄 옆에 질문이나 개선 의견을 남겨보세요.",
    code: 'def make_greeting(name):\n    return f"Hello, {name}!"\n\nprint(make_greeting("Comit"))\n',
  },
  {
    id: "python-numpy",
    name: "Python 배열 맛보기",
    description: "NumPy 배열을 만들고 합계를 구해봐요. 필요한 라이브러리는 자동으로 준비돼요.",
    language: "python",
    prompt: "배열의 숫자를 바꾸고 합계를 다시 실행해 보세요. 팀원은 평균이나 가장 큰 값을 구하는 코드를 더해 리뷰해 주세요.",
    code: 'import numpy as np\n\nvalues = np.array([1, 2, 3])\nprint(values.sum())\n',
  },
  {
    id: "javascript-greeting",
    name: "JavaScript 인사말",
    description: "함수를 고치고 팀원과 변경 사항을 리뷰해요.",
    language: "javascript",
    prompt: "인사말을 한국어로 바꾸고, 함수가 다른 이름도 받을 수 있는지 확인해 보세요. 팀원은 변경된 줄을 리뷰해 주세요.",
    code: 'function makeGreeting(name) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(makeGreeting("Comit"));\n',
  },
  {
    id: "conflict-resolution",
    name: "충돌 해결 실습",
    description: "같은 줄을 다르게 고쳐 충돌을 만들고, 서로의 변경을 살려 합치는 연습이에요.",
    language: "javascript",
    prompt: "팀원을 초대하고 둘 다 같은 원본에서 시작해 첫 줄을 서로 다르게 고친 뒤 Comit하세요. 한 제출을 먼저 병합하고, 다른 제출의 [다시 제출 필요]에서 [내 코드에 바로 합치기]를 눌러 겹친 부분을 선택해요. '최신 원본 유지'와 '내 변경 쓰기'를 골라 결과를 비교하고, 합친 코드를 확인한 뒤 다시 Comit해 보세요.",
    code: 'console.log("팀 프로젝트 시작");\n',
  },
  {
    id: "html-profile",
    name: "HTML 소개 카드",
    description: "제목과 소개 문장을 팀과 함께 다듬어요.",
    language: "html",
    prompt: "소개 카드의 이름과 문장을 바꿔보세요. 팀원은 문구가 잘 보이는지 확인하고 개선 의견을 남겨주세요.",
    code: '<!doctype html>\n<html lang="ko">\n  <body>\n    <article>\n      <h1>Comit 팀</h1>\n      <p>함께 배우고 함께 고쳐요.</p>\n    </article>\n  </body>\n</html>\n',
  },
] as const satisfies readonly {
  id: string;
  name: string;
  description: string;
  language: Language;
  prompt: string;
  code: string;
}[];

export type ProjectTemplateId = (typeof PROJECT_TEMPLATES)[number]["id"];

export function isProjectTemplateId(id: unknown): id is ProjectTemplateId {
  return PROJECT_TEMPLATES.some((template) => template.id === id);
}

export function getProjectTemplate(id: unknown) {
  return PROJECT_TEMPLATES.find((template) => template.id === id) ?? PROJECT_TEMPLATES[0];
}
