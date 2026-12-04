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
