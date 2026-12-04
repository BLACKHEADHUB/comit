"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { OnMount } from "@monaco-editor/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { retryAiReport } from "@/app/actions/ai";
import { updateProjectLanguage } from "@/app/actions/project";
import { createSubmission } from "@/app/actions/submission";
import CodeRunner from "@/components/CodeRunner";
import ConnectionNotice from "@/components/ConnectionNotice";
import ChangePreview from "@/components/ChangePreview";
import FlowSteps from "@/components/FlowSteps";
import InviteLink from "@/components/InviteLink";
import ModalHeader from "@/components/ModalHeader";
import Mascot from "@/components/Mascot";
import Loading from "@/components/Loading";
import OnboardingCard from "@/components/OnboardingCard";
import RebaseHelper from "@/components/RebaseHelper";
import { byCreatedDesc, keepIfSame, mergeById, newActivityIds } from "@/lib/activity";
import { writingFlow } from "@/lib/flow";
import { startPolling } from "@/lib/polling";
import { resolveMerge, threeWayMerge, type ConflictChoice, type MergeResult } from "@/lib/rebase";
import { isRunnable } from "@/lib/runner";
import { setOnline } from "@/lib/onlineStore";
import { changedLineMarks, summarizeChanges } from "@/lib/changes";
import {
  clearDraft,
  clearOldDraft,
  LANGUAGES,
  readDraft,
  parseOldDraft,
  readOldDraftRaw,
  readSubmitted,
  writeSubmitted,
  readLanguage,
  subscribeLanguage,
  writeDraft,
  writeLanguage,
  type Language,
} from "@/lib/draft";
import type { SubmissionItem } from "@/lib/validation";
import { useIsDark } from "@/lib/useIsDark";
import {
  badge,
  btnGhost,
  btnPrimary,
  btnSecondary,
  inputClass,
  modalCard,
  modalOverlay,
  noticeError,
  noticeWarn,
  RETRY_MESSAGE,
  STALE_HINT,
  STATUS_META,
} from "@/lib/ui";
import { countByFilter, filterSubmissions, inTab, TAB_FILTERS, type StatusFilter, type TaskTab } from "@/lib/tasks";

// Monaco는 브라우저 전용이라 SSR을 끄고 불러온다.
// 에디터 파일은 외부 CDN 대신 우리 사이트(/monaco/vs, 설치 때 복사됨)에서 받는다: CDN이 막힌 네트워크에서도 동작하게
const Editor = dynamic(
  () =>
    import("@monaco-editor/react").then((mod) => {
      mod.loader.config({ paths: { vs: "/monaco/vs" } });
      return mod;
    }),
  {
  ssr: false,
  loading: () => <Loading text="에디터를 준비하고 있어요..." />,
  }
);

// 사이드바 탭: "내가 할 일" 기준 (탭 안에서 상태 칩으로 한 번 더 거를 수 있다)
const TABS: { tab: TaskTab; label: string; hint: string }[] = [
  { tab: "REVIEW", label: "리뷰할 것", hint: "팀원이 올린 제출 중 아직 병합 전인 것" },
  { tab: "MINE", label: "내 제안", hint: "내가 Comit한 제출 전부" },
  { tab: "HISTORY", label: "반영된 기록", hint: "병합됐거나 다시 제출이 필요한 제출" },
];

const FILTER_LABEL: Record<StatusFilter, string> = {
  ALL: "전체",
  PENDING: STATUS_META.PENDING.label,
  MERGED: STATUS_META.MERGED.label,
  STALE: STATUS_META.STALE.label,
};

// 목록이 비었을 때, 다음에 뭘 하면 되는지 알려주는 문구
function emptyMessage(tab: TaskTab, filter: StatusFilter, alone: boolean) {
  // 프로젝트에 나 혼자라면 리뷰할 것이 생길 수 없다 → 초대를 먼저 권한다
  if (tab === "REVIEW" && alone) return "아직 혼자예요. 초대 링크를 보내 팀원을 불러보세요. 팀원이 코드를 올리면 여기에서 리뷰할 수 있어요.";
  if (tab === "REVIEW") return "지금은 리뷰할 제출이 없어요. 팀원이 [Comit하기]로 코드를 올리면 여기에 나타나요.";
  if (tab === "MINE") {
    if (filter === "ALL") return "아직 올린 제출이 없어요. 코드를 고친 뒤 [Comit하기]를 눌러 팀원에게 보여줘 볼까요?";
    if (filter === "PENDING") return "리뷰를 기다리는 내 제출이 없어요.";
    if (filter === "MERGED") return "아직 병합된 내 제출이 없어요. 팀장이 병합하면 여기에 모여요.";
    return "다시 제출할 항목이 없어요.";
  }
  return filter === "MERGED"
    ? "아직 병합된 제출이 없어요. 팀장이 병합하면 여기에 모여요."
    : "다시 제출할 항목이 없어요. 다른 변경이 먼저 병합되면, 최신 원본을 바탕으로 다시 Comit해야 하는 제출이 여기에 표시돼요.";
}

// 서버/브라우저 시간대가 달라도 같은 결과가 나오도록 시간대를 고정한다 (hydration 불일치 방지)
const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const POLL_MS = 15_000;

type Props = {
  projectId: string;
  myNickname: string; // "내 제안 / 리뷰할 것"을 나누는 기준
  initialCode: string;
  initialVersion: string; // 이 화면이 받은 원본(mainCode)의 버전. 폴링으로 받은 버전과 다르면 원본이 바뀐 것
  initialLanguage: Language;
  initialSubmissions: SubmissionItem[];
  initialMemberCount: number;
  initialOnline: string[]; // 처음 화면을 그릴 때 접속 중이던 팀원
  inviteUrl: string | null; // 팀장에게만 전달된다 (혼자일 때 빈 상태에서 초대 버튼을 보여주는 용도)
  isLeader: boolean; // 팀장이면 첫 진입 안내를 팀장용(리뷰 → 병합 → 초대)으로 보여준다
  assignmentPrompt?: string; // 수업에 연결된 경우 강사가 등록한 과제 안내
  starterPrompt?: string; // 프로젝트를 만들 때 고른 템플릿의 실습 안내
  instructorFeedback?: string; // 강사가 팀에 남긴 한마디 피드백
  instructorFeedbackAt?: string | null;
};

export default function ProjectWorkspace({
  projectId,
  myNickname,
  initialCode,
  initialVersion,
  initialLanguage,
  initialSubmissions,
  initialMemberCount,
  initialOnline,
  inviteUrl,
  isLeader,
  assignmentPrompt = "",
  starterPrompt = "",
  instructorFeedback = "",
  instructorFeedbackAt = null,
}: Props) {
  const router = useRouter();
  // 사용자가 [내 코드에 바로 합치기]를 실행하면 서버 새로고침 없이도 기준 원본과 버전을 최신으로 갱신한다
  const [baseCode, setBaseCode] = useState(initialCode);
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  // 저장된 초안이 있으면(상세 페이지에서 돌아왔거나 STALE 코드를 불러온 경우) 그 코드로 시작한다.
  // 에디터는 브라우저에서만 그려지므로 서버/클라이언트 초기값이 달라도 화면 불일치가 생기지 않는다
  const [code, setCode] = useState(() =>
    typeof window === "undefined" ? initialCode : (readDraft(projectId, initialCode)?.code ?? initialCode)
  );
  // STALE 안내 배너는 마크업이 달라지므로 useSyncExternalStore로 안전하게 읽는다 (서버에서는 항상 false)
  const fromStale = useSyncExternalStore(
    () => () => {},
    () => readDraft(projectId, initialCode)?.fromStale ?? false,
    () => false
  );
  // "다시 얹기"로 만든 코드인지 (안내 문구가 달라진다)
  const rebased = useSyncExternalStore(
    () => () => {},
    () => readDraft(projectId, initialCode)?.rebased ?? false,
    () => false
  );
  const [staleDismissed, setStaleDismissed] = useState(false);
  const [pollFailures, setPollFailures] = useState(0); // 자동 갱신이 연속으로 실패한 횟수
  // 원본이 바뀌어서 에디터에 못 쓴 "예전 초안". 서버 화면과 달라지지 않도록 useSyncExternalStore로 읽는다 (서버에서는 없음)
  const oldDraftRaw = useSyncExternalStore(
    () => () => {},
    () => readOldDraftRaw(projectId),
    () => null
  );
  const [oldHandled, setOldHandled] = useState(false); // 합치거나 버린 뒤에는 배너를 닫는다
  const oldDraft = useMemo(() => (oldHandled ? null : parseOldDraft(oldDraftRaw, initialCode)), [oldHandled, oldDraftRaw, initialCode]);
  const [confirmMerge, setConfirmMerge] = useState<(() => void) | null>(null); // 지금 코드를 덮어쓰기 전 확인
  // 방금 Comit한 코드 (에디터의 코드가 이것과 같으면 "이미 보낸 코드"로 보고 또 Comit하라고 하지 않는다)
  const [submitted, setSubmitted] = useState(() => (typeof window === "undefined" ? null : readSubmitted(projectId)));
  const [confirmReset, setConfirmReset] = useState(false); // "원본으로 되돌리기" 확인 단계
  // 프로젝트 공통 언어는 DB의 초기값으로 세션 캐시를 동기화하고, 폴링으로 팀원 변경을 반영한다
  const language = useSyncExternalStore(subscribeLanguage, () => readLanguage(projectId), () => "plaintext" as Language);
  const [languageSaving, setLanguageSaving] = useState(false);
  const [submissions, setSubmissions] = useState(initialSubmissions);
  // 자동 갱신으로 새 활동(새 제출, 새 댓글)이 생긴 제출 id. 카드와 탭에 작은 점으로 표시한다
  const [unseen, setUnseen] = useState<ReadonlySet<string>>(new Set());
  // 폴링으로 확인한 최신 원본의 버전. 처음 받은 버전과 다르면 "원본이 바뀌었어요" 배너를 띄운다
  const [memberCount, setMemberCount] = useState(initialMemberCount); // 혼자인지 판단 (폴링으로 갱신)
  const alone = memberCount <= 1;
  const [latestVersion, setLatestVersion] = useState(initialVersion);
  const [liveFeedback, setLiveFeedback] = useState(instructorFeedback);
  const [liveFeedbackAt, setLiveFeedbackAt] = useState(instructorFeedbackAt);
  const originalChanged = latestVersion !== baseVersion;
  // [최신 원본 보기]를 눌렀을 때만 받아 오는 최신 원본 (null이면 창이 닫힌 상태)
  const [latestMain, setLatestMain] = useState<string | null>(null);
  const [latestError, setLatestError] = useState("");
  const [syncResult, setSyncResult] = useState<MergeResult | null>(null);
  const [syncChoices, setSyncChoices] = useState<(ConflictChoice | undefined)[]>([]);
  async function showLatestMain() {
    setLatestError("");
    setSyncResult(null);
    setSyncChoices([]);
    try {
      const res = await fetch(`/api/project/${projectId}/main`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setLatestMain(((await res.json()) as { mainCode: string }).mainCode);
    } catch {
      setLatestError(RETRY_MESSAGE);
    }
  }
  function applySyncedMain(mergedCode: string, nextMain: string) {
    setCode(mergedCode);
    setBaseCode(nextMain);
    setBaseVersion(latestVersion);
    writeDraft(projectId, { code: mergedCode, base: nextMain, fromStale: true, rebased: true });
    setLatestMain(null);
    setSyncResult(null);
    setSyncChoices([]);
    setNotice("최신 원본을 내 코드에 합쳤어요. (실제 Git: git pull --rebase origin main)");
  }
  function startSyncMain() {
    if (latestMain === null) return;
    const merged = threeWayMerge(baseCode, code, latestMain);
    if (merged.conflicts === 0) {
      applySyncedMain(resolveMerge(merged), latestMain);
      return;
    }
    setSyncChoices(new Array(merged.conflicts).fill(undefined));
    setSyncResult(merged);
  }
  const latestSubmissions = useRef(submissions); // 폴링 콜백에서 "지금 목록"과 비교하기 위한 최신 값
  useEffect(() => {
    latestSubmissions.current = submissions;
  }, [submissions]);

  // 자동 갱신: 창에 포커스가 돌아올 때 + 15초마다 목록을 다시 가져온다 (숨은 탭에서는 멈춤)
  // 접속 중 표시: 처음 값으로 저장소를 채운다 (이후에는 아래 자동 갱신이 바꾼다)
  useEffect(() => {
    setOnline(initialOnline);
  }, [initialOnline]);

  useEffect(() => {
    writeLanguage(projectId, initialLanguage);
  }, [projectId, initialLanguage]);

  useEffect(() => {
    return startPolling(async () => {
      const res = await fetch(`/api/project/${projectId}/submissions`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status)); // 실패로 세어 "연결이 불안정해요"를 띄운다
      const data = (await res.json()) as {
        submissions: SubmissionItem[];
        mainVersion: string;
        language?: Language;
        memberCount: number;
        online?: string[];
        instructorFeedback?: string;
        instructorFeedbackAt?: string | null;
      };
      setMemberCount(data.memberCount);
      if (data.online) setOnline(data.online);
      if (typeof data.instructorFeedback === "string") setLiveFeedback(data.instructorFeedback);
      if (data.instructorFeedbackAt !== undefined) setLiveFeedbackAt(data.instructorFeedbackAt ?? null);
      setLatestVersion(data.mainVersion); // 원본이 바뀌었는지 알림용 (에디터의 코드는 건드리지 않는다)
      if (data.language && LANGUAGES.some((item) => item.value === data.language)) writeLanguage(projectId, data.language);
      const fresh = newActivityIds(latestSubmissions.current, data.submissions, myNickname);
      if (fresh.length > 0) setUnseen((prev) => new Set([...prev, ...fresh]));
      setSubmissions((prev) => keepIfSame(prev, mergeById(prev, data.submissions).sort(byCreatedDesc))); // 바뀐 게 없으면 다시 그리지 않는다
    }, POLL_MS, setPollFailures);
  }, [projectId, myNickname]);

  const [tab, setTab] = useState<TaskTab>("REVIEW");
  const [filter, setFilter] = useState<StatusFilter>("PENDING");
  // 탭을 바꾸면 그 탭의 기본 상태 필터로 되돌린다
  function selectTab(next: TaskTab, nextFilter: StatusFilter = TAB_FILTERS[next][0]) {
    setTab(next);
    setFilter(nextFilter);
  }
  // 좁은 화면에서는 목록을 한 줄로 접어 두고 에디터 자리를 넓힌다 (넓은 화면에서는 접기/펼치기 가능)
  const [listOpen, setListOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [runnerSide, setRunnerSide] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [starterPromptOpen, setStarterPromptOpen] = useState(Boolean(starterPrompt));
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [seenFeedbackAt, setSeenFeedbackAt] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(`comit-feedback-seen:${projectId}`) ?? "";
    } catch {
      return "";
    }
  });
  const hasUnreadFeedback = Boolean(liveFeedback) && (liveFeedbackAt ?? "read") !== seenFeedbackAt;
  function toggleFeedback() {
    const next = !feedbackOpen;
    setFeedbackOpen(next);
    if (next && liveFeedback) {
      const stamp = liveFeedbackAt ?? "read";
      setSeenFeedbackAt(stamp);
      try {
        window.localStorage.setItem(`comit-feedback-seen:${projectId}`, stamp);
      } catch {
        // 저장소가 막힌 브라우저에서는 상태만 갱신한다
      }
    }
  }
  const reviewCount = submissions.filter((s) => inTab(s, "REVIEW", myNickname)).length;
  const anyUnseen = submissions.some((s) => unseen.has(s.id));
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [withAi, setWithAi] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  function handleCodeChange(value: string) {
    setCode(value);
    const keepStale = fromStale && !staleDismissed;
    writeDraft(projectId, { code: value, base: baseCode, fromStale: keepStale, rebased: keepStale && rebased });
  }

  // 최신 mainCode로 되돌리기: 초안을 지우고 에디터를 최신 기준 코드로 되돌린다
  function resetToMain() {
    clearDraft(projectId);
    setCode(baseCode);
    setStaleDismissed(true);
  }

  // 예전 초안을 최신 원본 위에 합친 코드로 에디터를 바꾼다 (이동 없이 이 화면에서)
  function applyMergedOldDraft(merged: string) {
    writeDraft(projectId, { code: merged, base: initialCode, fromStale: true, rebased: true });
    clearOldDraft(projectId);
    setOldHandled(true);
    setStaleDismissed(false);
    setCode(merged);
  }
  function discardOldDraft() {
    clearOldDraft(projectId);
    setOldHandled(true);
  }

  const dark = useIsDark();

  // 원본(mainCode)과 달라진 줄을 에디터 줄 번호 옆에 색 띠로 표시한다
  // 저장된 초안은 브라우저에만 있어서, 서버가 그린 화면과 글자가 달라지지 않도록(hydration 불일치 방지)
  // 브라우저에서 준비가 끝난 뒤에만 실제 변경 요약을 쓴다. 그 전에는 "변경 없음"으로 그린다
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const summary = useMemo(
    () => (hydrated ? summarizeChanges(baseCode, code) : { added: 0, removed: 0, changed: 0 }),
    [hydrated, baseCode, code]
  );
  type MonacoEditor = Parameters<OnMount>[0];
  const [editor, setEditor] = useState<MonacoEditor | null>(null);
  useEffect(() => {
    if (!editor) return;
    const { added, modified, deletedAt } = changedLineMarks(baseCode, code);
    const mark = (line: number, className: string, tooltip: string) => ({
      range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 },
      options: { linesDecorationsClassName: className, linesDecorationsTooltip: tooltip },
    });
    const decorations = [
      ...added.map((n) => mark(n, "comit-line-added", "원본에 없던 새 줄")),
      ...modified.map((n) => mark(n, "comit-line-modified", "원본에서 고친 줄")),
      ...deletedAt.map((n) => mark(n, "comit-line-deleted", "이 위에서 원본의 줄이 지워졌어요")),
    ];
    const collection = editor.createDecorationsCollection(decorations);
    return () => collection.clear(); // 코드가 바뀌면 이전 표시를 지우고 새로 그린다
  }, [editor, baseCode, code]);

  // ESC 키로 모달(제출 / 최신 원본 보기) 닫기
  const anyModalOpen = modalOpen || latestMain !== null;
  useEffect(() => {
    if (!anyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setModalOpen(false);
      setLatestMain(null);
      setSyncResult(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [anyModalOpen]);

  const visible = filterSubmissions(submissions, tab, myNickname, filter);
  const filterCounts = countByFilter(submissions, tab, myNickname); // 상태 칩마다 보여줄 개수
  const hasChanges = summary.changed > 0;
  // 브라우저 저장소 값이라 hydration이 끝난 뒤에만 반영한다
  const alreadySubmitted = hydrated && hasChanges && submitted?.code === code;

  async function handleLanguageChange(nextLanguage: Language) {
    setLanguageSaving(true);
    try {
      const result = await updateProjectLanguage(projectId, nextLanguage);
      if (result.error) {
        setNotice(result.error);
      } else {
        writeLanguage(projectId, nextLanguage);
      }
    } catch {
      setNotice("언어 설정을 저장하지 못했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      setLanguageSaving(false);
    }
  }

  // 에디터 단축키(Ctrl/⌘+Enter)는 처음 한 번만 등록되므로, 항상 "지금 상태"를 보도록 ref에 최신 함수를 담아 둔다
  const openComitRef = useRef(() => {});
  useEffect(() => {
    openComitRef.current = () => {
      if (!alreadySubmitted) setModalOpen(true); // 이미 보낸 코드면 창을 열지 않는다
    };
  }, [alreadySubmitted]);


  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const analyzeAfterSave = withAi;
    setPending(true);
    setError("");
    let result;
    try {
      result = await createSubmission(projectId, title, code, baseCode);
    } catch {
      result = { error: RETRY_MESSAGE }; // 네트워크 오류 등: 모달을 유지해 바로 다시 시도할 수 있게 한다
    } finally {
      setPending(false);
    }

    if (result.error || !result.submission) {
      setError(result.error ?? RETRY_MESSAGE);
      return;
    }
    // 성공: 사이드바 맨 위에 추가하고 "내 제안" 탭으로 이동
    setSubmissions((prev) => [result.submission!, ...prev]);
    const sent = { code, submissionId: result.submission.id };
    setSubmitted(sent); // 이 코드는 이미 보냈다고 기억한다
    writeSubmitted(projectId, sent);
    selectTab("MINE");
    setTitle("");
    setWithAi(false);
    setNotice(result.notice || `제출을 저장했어요!${analyzeAfterSave ? " AI 분석은 별도 요청으로 진행해요." : ""} (실제 Git: git commit && git push)`);
    setModalOpen(false);

    // 제출 저장은 이미 완료됐으므로, 느린 AI 요청은 별도 서버 액션으로 처리한다.
    // 이 요청이 시간 초과되어도 제출 성공 상태와 목록에는 영향을 주지 않는다.
    if (analyzeAfterSave) {
      void retryAiReport(projectId, result.submission.id)
        .then((analysis) => {
          if (!analysis.error) router.refresh();
        })
        .catch(() => {});
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside
        className={
          sidebarOpen
            ? "flex max-h-56 shrink-0 flex-col border-b border-line bg-surface md:max-h-none md:w-72 md:border-r md:border-b-0"
            : "flex max-h-56 shrink-0 flex-col border-b border-line bg-surface md:hidden"
        }
      >
        {/* 좁은 화면 전용: 목록 접기/펼치기 한 줄 (접혀 있어도 개수와 새 활동은 보인다) */}
        <button
          type="button"
          onClick={() => setListOpen((v) => !v)}
          aria-expanded={listOpen}
          aria-controls="submission-list"
          className="flex shrink-0 items-center gap-2 px-4 py-2.5 text-left text-sm md:hidden"
        >
          <span aria-hidden>📋</span>
          <span className="font-medium">제출 목록 {submissions.length}개</span>
          {reviewCount > 0 && <span className={`${badge} bg-accent-soft text-accent-ink !px-2 !py-0`}>리뷰할 것 {reviewCount}</span>}
          {anyUnseen && (
            <span className="flex items-center gap-1 text-[11px] font-medium text-accent-ink">
              <span aria-hidden className="size-1.5 rounded-full bg-accent" />새 활동
            </span>
          )}
          <span className="ml-auto text-xs text-muted">{listOpen ? "▴ 접기" : "▾ 펼치기"}</span>
        </button>
        <div id="submission-list" className={`${listOpen ? "flex" : "hidden"} min-h-0 flex-1 flex-col border-t border-line md:flex md:border-t-0`}>
        {/* 탭은 글자 길이만큼만 차지한다 (똑같이 3등분하면 긴 라벨이 두 줄로 잘린다). 좁으면 스크롤 대신 줄바꿈한다 */}
        <div role="tablist" aria-label="제출 목록 보기" className="flex flex-wrap justify-between gap-0.5 border-b border-line p-2">
          {TABS.map((t) => {
            const inThisTab = submissions.filter((s) => inTab(s, t.tab, myNickname));
            const count = inThisTab.length;
            const active = tab === t.tab;
            const hasNew = inThisTab.some((s) => unseen.has(s.id));
            return (
              <button
                key={t.tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.tab)}
                title={t.hint} // 마우스를 올리면 설명이 보인다
                className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 py-1.5 text-[13px] leading-tight transition ${
                  active ? "bg-background font-medium shadow-sm ring-1 ring-line" : "text-muted hover:text-foreground"
                }`}
              >
                {t.label}
                <span className={`${badge} ${active ? "bg-accent-soft text-accent-ink" : "bg-line text-muted"} !px-1.5 !py-0 !text-[11px]`}>{count}</span>
                {hasNew && (
                  <>
                    <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
                    <span className="sr-only">새 활동 있음</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
        {/* 탭 안에서 상태로 한 번 더 거르기 (고를 상태가 하나뿐인 탭에서는 숨긴다) */}
        {TAB_FILTERS[tab].length > 1 && (
          <div role="group" aria-label="상태로 거르기" className="flex flex-wrap gap-1 border-b border-line px-2 py-1.5">
            {TAB_FILTERS[tab].map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                title={f === "STALE" ? STALE_HINT : undefined}
                className={`rounded-full px-2 py-0.5 text-xs transition ${
                  filter === f ? "bg-accent-soft font-medium text-accent-ink" : "text-muted hover:bg-background hover:text-foreground"
                }`}
              >
                {FILTER_LABEL[f]} <span className="tabular-nums">{filterCounts[f]}</span>
              </button>
            ))}
          </div>
        )}
        {/* 고른 상태가 무슨 뜻인지 글자로 알려준다 (title 툴팁은 터치·키보드에서는 볼 수 없다) */}
        {TAB_FILTERS[tab].length > 1 && filter !== "ALL" && (
          <p className="border-b border-line px-3 py-1.5 text-xs leading-relaxed text-muted">{STATUS_META[filter].desc}</p>
        )}
        <ul className="flex-1 space-y-1.5 overflow-y-auto p-2">
          {visible.length === 0 && (
            <li className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line-strong p-4 text-center text-sm leading-relaxed text-muted">
              {/* 빈 상태: 차분히 기다리는 코밋이 + 다음에 뭘 하면 되는지 */}
              <Mascot mood={alone && tab === "REVIEW" ? "hello" : "calm"} size={44} />
              {emptyMessage(tab, filter, alone)}
              {/* 혼자일 때: 다음 행동(초대)을 바로 할 수 있게 버튼을 이 자리에 둔다 (초대 링크는 팀장만 가진다) */}
              {alone && tab === "REVIEW" && inviteUrl && <InviteLink url={inviteUrl} />}
            </li>
          )}
          {visible.map((s) => (
            <li key={s.id}>
              <Link
                href={`/project/${projectId}/submission/${s.id}`}
                className="block rounded-2xl border border-transparent bg-background p-3 shadow-soft ring-1 ring-line transition hover:-translate-y-px hover:shadow-md hover:ring-line-strong"
              >
                <p className="flex items-center gap-1.5">
                  {/* 상태가 섞여 보이는 탭이 있어 카드마다 상태를 아이콘+글자로 표시한다 */}
                  <span
                    title={s.status === "STALE" ? STALE_HINT : undefined}
                    className={`${badge} ${STATUS_META[s.status].style} shrink-0 !px-1.5 !py-0 !text-[11px]`}
                  >
                    <span aria-hidden>{STATUS_META[s.status].icon}</span>
                    {STATUS_META[s.status].label}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title}</span>
                  {/* 자동 갱신으로 새로 올라왔거나 새 댓글이 달린 제출 */}
                  {unseen.has(s.id) && (
                    <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-accent-ink">
                      <span aria-hidden className="size-1.5 rounded-full bg-accent" />새 활동
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {s.author} · {formatTime(s.createdAt)}
                </p>
                {/* 열어보지 않아도 알 수 있게: 댓글 수 / 버그 지적 수 / AI 경고 (있을 때만 표시) */}
                {(s.commentCount > 0 || s.hasWarning) && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {s.commentCount > 0 && (
                      <span aria-label={`댓글 ${s.commentCount}개`} className={`${badge} bg-surface text-muted ring-1 ring-line !px-1.5`}>
                        <span aria-hidden>💬</span> {s.commentCount}
                      </span>
                    )}
                    {s.bugCount > 0 && (
                      <span aria-label={`버그 지적 ${s.bugCount}개`} className={`${badge} bg-danger-soft text-danger !px-1.5`}>
                        <span aria-hidden>🐞</span> {s.bugCount}
                      </span>
                    )}
                    {s.hasWarning && (
                      <span className={`${badge} bg-warn-soft text-warn !px-1.5`}>
                        <span aria-hidden>⚠</span> AI 경고
                      </span>
                    )}
                  </p>
                )}
              </Link>
            </li>
          ))}
        </ul>
        </div>
      </aside>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* 첫 진입 안내 (닫으면 다시 나오지 않는다) */}
        <OnboardingCard
          hasChanges={hasChanges}
          hasSubmitted={submissions.some((s) => s.author === myNickname)}
          leader={isLeader ? { hasMerged: submissions.some((s) => s.status === "MERGED"), hasTeam: !alone } : undefined}
        />
        <ConnectionNotice failures={pollFailures} className="m-3 mb-0" />
        {/* 다른 변경이 병합돼 원본이 바뀌었을 때: 알려주기만 하고, 작성 중인 코드는 절대 자동으로 바꾸지 않는다 */}
        {originalChanged && (
          <div role="status" className={`${noticeWarn} m-3 mb-0 flex flex-wrap items-center gap-2`}>
            <span className="min-w-0 flex-1 basis-56 leading-relaxed">
              <strong className="font-semibold">원본이 바뀌었어요.</strong> 다른 변경이 병합됐어요. 작성 중인 코드는 그대로 두었으니, 최신 원본을
              확인하고 필요한 부분을 맞춰주세요.
            </span>
            <button type="button" onClick={showLatestMain} className={`${btnSecondary} !px-2.5 !py-1 !text-xs`}>
              최신 원본 보기
            </button>
            {latestError && <span role="alert" className="basis-full text-xs">{latestError}</span>}
          </div>
        )}
        {/* 쓰던 코드는 원본이 바뀌어도 남겨 둔다: 최신 원본 위에 합치거나, 필요 없으면 버린다 */}
        {oldDraft && (
          <div role="status" className={`${noticeWarn} m-3 mb-0 flex flex-col gap-2`}>
            <p className="leading-relaxed">
              <strong className="font-semibold">이전에 쓰던 코드가 남아 있어요.</strong> 그 사이 다른 변경이 병합돼서 원본이 달라졌어요.
              에디터에는 최신 원본을 보여주고 있어요.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <RebaseHelper
                projectId={projectId}
                beforeCode={oldDraft.base}
                afterCode={oldDraft.code}
                latestMainCode={initialCode}
                guard={(go) => (code !== initialCode ? setConfirmMerge(() => go) : go())}
                onResolved={applyMergedOldDraft}
              />
              <button type="button" onClick={discardOldDraft} className={`${btnGhost} !px-2.5 !py-1 !text-xs`}>
                버리기
              </button>
            </div>
            {confirmMerge && (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-xs">
                <span>지금 에디터에 고친 내용이 있어요. 계속하면 그 부분은 합친 코드로 바뀌어요.</span>
                <button type="button" onClick={() => setConfirmMerge(null)} className={`${btnGhost} !px-2 !py-0.5 !text-xs`}>
                  취소
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    const go = confirmMerge;
                    setConfirmMerge(null);
                    go();
                  }}
                  className={`${btnSecondary} !px-2 !py-0.5 !text-xs`}
                >
                  계속하기
                </button>
              </div>
            )}
          </div>
        )}
        {fromStale && !staleDismissed && (
          <div className={`${noticeWarn} m-3 flex flex-wrap items-center gap-2`}>
            <span className="flex-1">
              {rebased
                ? "최신 원본 위에 내 변경을 다시 얹었어요. 아래 코드를 확인하고, 괜찮으면 다시 Comit하세요."
                : "충돌했던 제출의 코드를 불러왔어요. 다른 사람이 먼저 바꾼 내용이 있을 수 있으니, 확인하고 고친 뒤 다시 Comit하세요."}
            </span>
            <button type="button" onClick={resetToMain} className={`${btnSecondary} !px-2.5 !py-1 !text-xs`}>
              최신 원본으로 되돌리기
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface px-3 py-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="hidden items-center gap-1 rounded-lg border border-line bg-background px-2 py-1 text-xs font-medium text-muted transition hover:text-foreground md:inline-flex"
            title={sidebarOpen ? "제출 목록 접기" : "제출 목록 펼치기"}
          >
            <span aria-hidden>{sidebarOpen ? "◧" : "📋"}</span>
            {sidebarOpen ? "목록 접기" : `목록 (${submissions.length})`}
            {!sidebarOpen && anyUnseen && <span aria-hidden className="size-1.5 rounded-full bg-accent" />}
          </button>
          {/* 원본과 얼마나 달라졌는지 글자로도 알려준다 (색 띠만으로 구분하지 않게) */}
          <p role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {summary.changed === 0 ? (
              <span className="text-muted">원본과 같아요 · 고쳐도 병합 전까지 원본은 안전해요</span>
            ) : (
              <>
                <span className="font-medium">원본에서 {summary.changed}줄 바뀜</span>
                <span className="flex items-center gap-1 text-ok">
                  <span aria-hidden className="inline-block h-3 w-1 rounded-sm bg-ok" />+{summary.added} 추가
                </span>
                <span className="flex items-center gap-1 text-danger">
                  <span aria-hidden className="inline-block h-0.5 w-2.5 bg-danger" />−{summary.removed} 삭제
                </span>
                {/* 망쳤다 싶을 때 되돌릴 길: 작성한 내용이 사라지므로 한 번 더 묻는다 */}
                {confirmReset ? (
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-warn">고친 내용이 사라져요.</span>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => {
                        resetToMain();
                        setConfirmReset(false);
                      }}
                      className={`${btnSecondary} !px-2 !py-0.5 !text-xs`}
                    >
                      되돌리기
                    </button>
                    <button type="button" onClick={() => setConfirmReset(false)} className={`${btnGhost} !px-2 !py-0.5 !text-xs`}>
                      취소
                    </button>
                  </span>
                ) : (
                  <button type="button" onClick={() => setConfirmReset(true)} className={`${btnGhost} !px-2 !py-0.5 !text-xs`}>
                    ↩ 원본으로 되돌리기
                  </button>
                )}
              </>
            )}
          </p>
          <div className="flex items-center gap-2">
            {assignmentPrompt && (
              <button
                type="button"
                onClick={() => setPromptOpen((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  promptOpen
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-background text-muted hover:text-foreground"
                }`}
              >
                📋 과제 안내
              </button>
            )}
            {starterPrompt && (
              <button
                type="button"
                onClick={() => setStarterPromptOpen((v) => !v)}
                className={`rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  starterPromptOpen
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-background text-muted hover:text-foreground"
                }`}
              >
                ✨ 시작 과제
              </button>
            )}
            {liveFeedback && (
              <button
                type="button"
                onClick={toggleFeedback}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                  feedbackOpen
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-line bg-background text-muted hover:text-foreground"
                }`}
              >
                💬 강사 피드백
                {hasUnreadFeedback && (
                  <span aria-label="새 피드백" className="size-1.5 rounded-full bg-accent" />
                )}
              </button>
            )}
            {(language === "html" || isRunnable(language)) && (
              <button
                type="button"
                onClick={() => setRunnerSide((v) => !v)}
                className="hidden items-center gap-1 rounded-lg border border-line bg-background px-2 py-1 text-xs text-muted transition hover:text-foreground lg:inline-flex"
                title={runnerSide ? "실행 결과를 에디터 아래에 두기" : "실행 결과를 에디터 오른쪽에 나란히 두기"}
              >
                {runnerSide ? "⬓ 아래로" : "◫ 나란히"}
              </button>
            )}
            <label className="flex items-center gap-1.5 text-xs text-muted" title="언어를 고르면 코드에 색이 입혀져 읽기 쉬워져요">
              언어
              <select
                value={language}
                onChange={(e) => void handleLanguageChange(e.target.value as Language)}
                disabled={languageSaving}
                className="rounded-lg border border-line-strong bg-background px-2 py-1 text-xs text-foreground"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {assignmentPrompt && promptOpen && (
          <div className="border-b border-line bg-accent-soft/40 px-4 py-2.5 text-xs leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-semibold text-foreground">📋 강사님이 남긴 과제 안내</strong>
              <button type="button" onClick={() => setPromptOpen(false)} className="text-muted hover:text-foreground">
                닫기
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-muted">{assignmentPrompt}</p>
          </div>
        )}
        {starterPrompt && starterPromptOpen && (
          <div className="border-b border-line bg-accent-soft/40 px-4 py-2.5 text-xs leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-semibold text-foreground">✨ 템플릿에서 해볼 일</strong>
              <button type="button" onClick={() => setStarterPromptOpen(false)} className="text-muted hover:text-foreground">
                닫기
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-muted">{starterPrompt}</p>
          </div>
        )}
        {liveFeedback && feedbackOpen && (
          <div className="border-b border-line bg-ok-soft/40 px-4 py-2.5 text-xs leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-semibold text-foreground">
                💬 강사님 피드백{liveFeedbackAt ? ` · ${formatTime(liveFeedbackAt)}` : ""}
              </strong>
              <button type="button" onClick={() => setFeedbackOpen(false)} className="text-muted hover:text-foreground">
                닫기
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-foreground">{liveFeedback}</p>
          </div>
        )}
        <div className={`flex min-h-0 flex-1 flex-col ${runnerSide && (language === "html" || isRunnable(language)) ? "lg:flex-row" : ""}`}>
          <div className="relative min-h-64 min-w-0 flex-1">
            {/* 에디터가 비어 있을 때: 빈 화면 앞에서 멈추지 않게 무엇을 하면 되는지 알려준다 (클릭은 에디터로 그대로 전달) */}
            {hydrated && code.trim() === "" && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center p-6 pl-16">
                <div className="flex max-w-sm items-start gap-3 rounded-2xl border border-dashed border-line-strong bg-background/90 p-4 text-sm leading-relaxed">
                  <Mascot mood={baseCode.trim() === "" ? "hello" : "oops"} size={36} />
                  {baseCode.trim() === "" ? (
                    <p>
                      <strong className="font-semibold">아직 원본이 비어 있어요.</strong>
                      <span className="mt-0.5 block text-muted">
                        여기를 눌러 첫 코드를 적어보세요. Comit하고 팀장이 병합하면 팀 모두의 첫 원본이 돼요.
                      </span>
                    </p>
                  ) : (
                    <p>
                      <strong className="font-semibold">코드를 모두 지웠어요.</strong>
                      <span className="mt-0.5 block text-muted">
                        이대로 Comit하면 원본을 전부 지우자는 제안이 돼요. 실수였다면 위의 [원본으로 되돌리기]를 눌러주세요.
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}
            <Editor
              height="100%"
              language={language}
              theme={dark ? "vs-dark" : "light"}
              value={code}
              onChange={(v) => handleCodeChange(v ?? "")}
              onMount={(mounted, monaco) => {
                setEditor(mounted);
                // 에디터 안에서는 Tab이 들여쓰기라 키보드로 빠져나오기 어렵다 → Ctrl/⌘+Enter로 바로 Comit 창을 연다
                mounted.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => openComitRef.current());
              }}
              options={{ minimap: { enabled: false }, fontSize: 16, padding: { top: 12 }, scrollBeyondLastLine: false }}
            />
          </div>
          {/* 코드 실행/미리보기: 내 브라우저 안의 격리된 공간에서만 돈다 (서버에서는 실행하지 않는다) */}
          {(language === "html" || isRunnable(language)) && (
            <div className={runnerSide ? "lg:w-[44%] lg:max-w-xl lg:shrink-0" : ""}>
              <CodeRunner
                key={language}
                code={code}
                language={language}
                layout={runnerSide ? "side" : "bottom"}
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-line bg-surface px-4 py-2.5">
          {/* 협업 흐름에서 지금은 "작성" 단계라는 것과 다음 할 일을 알려준다 */}
          <div className="min-w-0 flex-1 basis-64">
            <FlowSteps flow={writingFlow(hasChanges, alreadySubmitted)} compact />
            {alreadySubmitted && submitted && (
              <Link href={`/project/${projectId}/submission/${submitted.submissionId}`} className="mt-0.5 inline-block text-xs font-medium text-accent-ink underline-offset-2 hover:underline">
                방금 Comit한 제출 보러 가기 →
              </Link>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* 키보드 단축키 안내 (터치 화면에서는 숨긴다) */}
            <kbd className="hidden rounded-md border border-line-strong bg-background px-1.5 py-0.5 font-sans text-[11px] text-muted md:inline">
              Ctrl/⌘ + Enter
            </kbd>
            {/* 같은 코드를 두 번 보내지 않게: 이미 보낸 코드면 버튼을 쉬게 한다 (코드를 고치면 다시 켜진다) */}
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              disabled={alreadySubmitted}
              title={alreadySubmitted ? "이미 Comit한 코드예요. 코드를 더 고치면 다시 Comit할 수 있어요." : undefined}
              className={alreadySubmitted ? btnSecondary : btnPrimary}
            >
              {alreadySubmitted ? "✓ Comit 완료" : "Comit하기"}
            </button>
          </div>
        </div>
        {notice && (
          <div
            role="status"
            className="fixed right-4 bottom-20 z-40 flex max-w-sm animate-slide-up items-start gap-2 rounded-2xl border border-line bg-background px-4 py-3 text-xs leading-relaxed shadow-xl"
          >
            <span className="flex-1 text-foreground">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="알림 닫기"
              className="shrink-0 text-muted hover:text-foreground"
            >
              ✕
            </button>
          </div>
        )}
      </section>

      {latestMain !== null && (
        <div
          className={modalOverlay}
          onClick={() => {
            setLatestMain(null);
            setSyncResult(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="latest-main-title"
            onClick={(e) => e.stopPropagation()}
            className={`${modalCard} flex max-h-[calc(100dvh-2rem)] !max-w-4xl flex-col gap-4 overflow-y-auto`}
          >
            <ModalHeader id="latest-main-title" mood={syncResult ? "thinking" : "oops"} title={syncResult ? "겹치는 부분을 골라주세요" : "원본이 이렇게 바뀌었어요"}>
              {syncResult
                ? "먼저 병합된 원본과 내 코드가 같은 줄을 고쳤어요. 겹치지 않는 나머지는 자동으로 합쳤으니 아래 부분만 골라주세요."
                : "내가 보던 원본과 지금 최신 원본의 차이예요. 아래 버튼으로 내 코드에 바로 합칠 수도 있어요."}
            </ModalHeader>
            {syncResult ? (
              <div className="flex flex-col gap-3">
                {syncResult.segments
                  .filter((s) => s.type === "conflict")
                  .map((conflict, i) =>
                    conflict.type !== "conflict" ? null : (
                      <fieldset key={i} className="flex flex-col gap-2 rounded-xl border border-line p-3">
                        <legend className="px-1 text-sm font-semibold">겹침 {i + 1}</legend>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="min-w-0">
                            <p className="mb-1 text-xs font-medium text-muted">최신 원본 (먼저 병합됨)</p>
                            <pre className="max-h-40 overflow-auto rounded-lg border border-line bg-surface p-2 font-mono text-xs leading-relaxed">
                              {conflict.theirs.length > 0 ? conflict.theirs.join("\n") : "(이 부분을 지움)"}
                            </pre>
                          </div>
                          <div className="min-w-0">
                            <p className="mb-1 text-xs font-medium text-muted">내 코드</p>
                            <pre className="max-h-40 overflow-auto rounded-lg border border-accent/40 bg-accent-soft p-2 font-mono text-xs leading-relaxed">
                              {conflict.mine.length > 0 ? conflict.mine.join("\n") : "(이 부분을 지움)"}
                            </pre>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { value: "theirs", label: "최신 원본 유지" },
                              { value: "mine", label: "내 변경 쓰기" },
                              { value: "both", label: "둘 다 넣기" },
                            ] as const
                          ).map((choice) => (
                            <label
                              key={choice.value}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                                syncChoices[i] === choice.value
                                  ? "border-accent bg-accent-soft font-semibold text-accent-ink"
                                  : "border-line-strong text-muted hover:bg-surface hover:text-foreground"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`sync-conflict-${i}`}
                                className="size-3 accent-[var(--accent)]"
                                checked={syncChoices[i] === choice.value}
                                onChange={() => setSyncChoices((prev) => prev.map((c, n) => (n === i ? choice.value : c)))}
                              />
                              {choice.label}
                            </label>
                          ))}
                        </div>
                        <p className="text-[11px] text-muted">
                          {conflict.theirs.length > 0 && conflict.mine.length > 0
                            ? "둘 다 같은 줄을 고쳤어요. '둘 다 넣기'를 고르면 최신 원본 아래에 내 코드가 이어 붙어요."
                            : "한쪽은 줄을 지웠고 다른 한쪽은 고쳤어요. 원하는 결과를 골라주세요."}
                        </p>
                      </fieldset>
                    )
                  )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSyncResult(null)} className={btnGhost}>
                    뒤로
                  </button>
                  <button
                    type="button"
                    disabled={syncChoices.some((c) => c === undefined)}
                    onClick={() => applySyncedMain(resolveMerge(syncResult, syncChoices as ConflictChoice[]), latestMain)}
                    className={btnPrimary}
                  >
                    {syncChoices.some((c) => c === undefined) ? "겹친 부분을 모두 골라주세요" : "합친 코드 적용하기"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <ChangePreview
                  before={baseCode}
                  after={latestMain}
                  label="내가 보던 원본에서"
                  emptyText="내용은 같아요. (다른 변경이 병합됐다가 같은 내용으로 돌아왔어요)"
                />
                <p className="rounded-xl bg-surface p-3 text-xs leading-relaxed text-muted">
                  그대로 제출하면 먼저 병합된 변경 때문에 ‘다시 제출 필요(STALE)’가 될 수 있어요. 아래 <strong>[내 코드에 바로 합치기]</strong>를 누르면 작성 중인 내 코드와 최신 원본을 안전하게 합쳐드려요.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button type="button" onClick={() => setLatestMain(null)} className={btnGhost}>
                    닫기
                  </button>
                  <button type="button" autoFocus onClick={startSyncMain} className={btnPrimary}>
                    내 코드에 바로 합치기
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div className={modalOverlay} onClick={() => !pending && setModalOpen(false)}>
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="comit-modal-title"
            className={`${modalCard} flex max-h-[calc(100dvh-2rem)] !max-w-4xl flex-col gap-4 overflow-y-auto`}
          >
            <ModalHeader id="comit-modal-title" mood="happy" title="무엇을 바꿨나요?">
              보내기 전에 바뀐 부분을 한 번 확인하고, 팀원이 알아보기 쉽게 한 줄로 적어주세요.
            </ModalHeader>
            {/* 보내기 전 확인: 원본과 달라진 부분만 보여준다 */}
            <ChangePreview before={baseCode} after={code} />
            <input
              autoFocus={hasChanges}
              required
              disabled={!hasChanges}
              aria-label="제출 제목"
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예) 로그인 버튼 추가"
              className={inputClass}
            />
            <label className="flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-xs leading-relaxed">
              <input
                type="checkbox"
                checked={withAi}
                onChange={(e) => setWithAi(e.target.checked)}
                disabled={pending || !hasChanges}
                className="mt-0.5 size-4 accent-[var(--accent)]"
              />
              <span>
                <span className="font-medium text-foreground">제출과 함께 AI 요약 받기 (선택)</span>
                <span className="mt-0.5 block text-muted">
                  체크하면 바뀐 부분(diff 최대 12,000자)만 AI에 보내 요약해요. 저장 후 제출 화면에서도 언제든 요청할 수 있어요.
                </span>
              </span>
            </label>
            {error && <p role="alert" className={noticeError}>{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} disabled={pending} className={`${btnGhost} shrink-0 whitespace-nowrap`}>
                취소
              </button>
              {/* 원본과 같으면 보낼 것이 없으므로 제출을 막는다 (서버에서도 다시 확인한다) */}
              {/* 글자가 바뀌어도 버튼 너비가 같게 고정한다: 너비가 변하면 옆의 취소 버튼이 밀리면서 Safari가 옛 글자를 지우지 못해 잔상이 남는다 */}
              <button type="submit" disabled={pending || !hasChanges} className={`${btnPrimary} min-w-44`}>
                {pending && <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                {/* key를 바꿔 글자를 통째로 교체한다: 브라우저 번역 기능이 남긴 옛 글자가 겹쳐 보이는 것을 막는다 */}
                <span key={pending ? "pending" : error ? "retry" : "idle"}>
                  {pending ? "제출 저장 중..." : error ? "다시 시도" : "제출하기"}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
