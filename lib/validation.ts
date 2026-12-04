import { z } from "zod";
import { isProjectTemplateId } from "@/lib/projectTemplates";

// 사용자 입력은 항상 길이 제한 + 검증 (코드는 실행하지 않고 텍스트로만 다룬다)
export const nicknameSchema = z
  .string()
  .trim()
  .min(1, "닉네임을 입력해주세요.")
  .max(20, "닉네임은 20자 이하로 입력해주세요.");

export const createProjectSchema = z.object({
  // 이름은 선택 입력 (비우면 기본 이름 사용)
  title: z.string().trim().max(50, "이름은 50자 이하로 입력해주세요."),
  description: z.string().trim().max(200, "설명은 200자 이하로 입력해주세요."),
  nickname: nicknameSchema,
  template: z.string().default("blank").refine(isProjectTemplateId, "시작 템플릿을 확인해주세요."),
});

export const joinProjectSchema = z.object({
  token: z.string().min(1).max(64),
  nickname: nicknameSchema,
});

// 생성/합류 성공 시에는 이동할 projectId와 초대 링크, 내 복구 코드를 함께 돌려준다
export type FormState = { error?: string; projectId?: string; inviteUrl?: string; recoveryCode?: string };

// 코드 최대 길이: 3만 자(보통 800~1,500줄). DB 용량과 AI 비용을 지키기 위한 한도다
export const MAX_CODE_CHARS = 30_000;

// 프로젝트 하나에 들어올 수 있는 멤버 수 (초대 링크가 퍼져도 무한히 늘지 않게)
export const MAX_MEMBERS_PER_PROJECT = 30;

// 프로젝트 하나에 쌓을 수 있는 제출 개수 (DB가 한 프로젝트 때문에 차지 않도록)
export const MAX_SUBMISSIONS_PER_PROJECT = 200;

// 제출 입력 검증: 제목/코드 길이 제한 (코드는 실행하지 않고 텍스트로만 저장)
export const createSubmissionSchema = z.object({
  title: z.string().trim().min(1, "제목을 입력해주세요.").max(80, "제목은 80자 이하로 입력해주세요."),
  afterCode: z.string().max(MAX_CODE_CHARS, "코드가 너무 길어요. (최대 3만 자)"),
  // 에디터를 열었을 때 받은 원본. 그 사이 원본이 바뀌었는지 서버가 비교하는 데 쓴다
  baseCode: z.string().max(MAX_CODE_CHARS, "코드가 너무 길어요. (최대 3만 자)"),
});

// 사이드바에 보여줄 제출 요약 (코드 본문은 제외해 가볍게 유지)
export type SubmissionItem = {
  id: string;
  title: string;
  author: string;
  status: "PENDING" | "MERGED" | "STALE";
  createdAt: string; // ISO 문자열 (서버→클라이언트 전달용)
  // 카드 배지용 집계 (DB에 저장하는 값이 아니라 목록을 조회할 때 계산한다)
  commentCount: number; // 해결 안 된 원댓글 수
  bugCount: number; // 그중 버그 지적 수
  hasWarning: boolean; // AI 분석에 경고가 있는지
  totalComments: number; // 답글·해결된 것까지 포함한 전체 개수 ("새 활동" 판정용)
};

export type SubmissionResult = { error?: string; notice?: string; submission?: SubmissionItem };

// 댓글 입력 검증: 태그는 필수, 내용은 선택(길이 제한)
export const createCommentSchema = z.object({
  lineNumber: z.number().int().min(1),
  tag: z.enum(["LIKE", "QUESTION", "BUG"]),
  content: z.string().trim().max(300, "댓글은 300자 이하로 입력해주세요."),
});

export type CommentTag = "LIKE" | "QUESTION" | "BUG";

export type CommentItem = {
  id: string;
  author: string;
  lineNumber: number;
  tag: CommentTag | null; // 답글은 태그가 없다
  content: string;
  createdAt: string;
  parentId: string | null; // 답글이면 원댓글의 id
  resolved: boolean; // 원댓글의 해결 여부
};

// 답글 입력 검증: 태그가 없으므로 내용은 필수
export const createReplySchema = z.object({
  content: z.string().trim().min(1, "답글 내용을 입력해주세요.").max(300, "답글은 300자 이하로 입력해주세요."),
});

export type CommentResult = { error?: string; comment?: CommentItem };

export type SubmissionStatus = "PENDING" | "MERGED" | "STALE";

// 병합 결과: error는 권한/입력 오류, status는 병합 시도 후의 최종 상태
export type MergeResult = { error?: string; status?: SubmissionStatus; message?: string };

// AI에게 질문하기 입력 검증 (질문은 짧게, 줄 번호는 1 이상의 정수)
export const askAiSchema = z.object({
  lineNumber: z.number().int().min(1),
  question: z.string().trim().min(1, "질문을 입력해주세요.").max(200, "질문은 200자 이하로 입력해주세요."),
});

export type AskAiResult = { error?: string; answer?: string };
