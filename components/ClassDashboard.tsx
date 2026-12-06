"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  createClassTeams,
  regenerateClassCode,
  regenerateOwnerToken,
  unlinkClassProject,
  updateClassroom,
  type BatchTeamInvite,
} from "@/app/actions/classroom";
import {
  buildClassCsv,
  filterAndSortTeams,
  summarizeClass,
  type ClassFilter,
  type ClassSort,
  type ClassTeamSummary,
} from "@/lib/classroomDashboard";
import { LANGUAGES, type Language } from "@/lib/draft";
import { copyText, showForManualCopy } from "@/lib/clipboard";
import { formatTime } from "@/lib/tags";
import { STALE_HINT, STATUS_META, badge, btnGhost, btnPrimary, btnSecondary, card, inputClass, noticeError, noticeOk } from "@/lib/ui";
import { MAX_CODE_CHARS } from "@/lib/validation";

const FILTERS: { id: ClassFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "concentrated", label: "몰림 주의 (80%+)" },
  { id: "no-submissions", label: "제출 0건" },
  { id: "quiet", label: "조용한 팀원 있음" },
  { id: "no-feedback", label: "피드백 미작성" },
  { id: "blocked", label: "다시 제출 필요" },
];

// 강사용 수업 대시보드: 반 요약, 검색·필터·정렬, 성적/평가용 CSV 내보내기, 반 코드·수업 설정·팀 일괄 생성·연결 해제
export default function ClassDashboard({
  token,
  initialTitle,
  initialInstructor,
  initialJoinCode,
  initialAssignmentPrompt,
  initialStarterCode,
  initialStarterLanguage,
  initialTeams,
  maxProjects,
}: {
  token: string;
  initialTitle: string;
  initialInstructor: string;
  initialJoinCode: string;
  initialAssignmentPrompt: string;
  initialStarterCode: string;
  initialStarterLanguage: Language;
  initialTeams: ClassTeamSummary[];
  maxProjects: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [instructorName, setInstructorName] = useState(initialInstructor);
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [assignmentPrompt, setAssignmentPrompt] = useState(initialAssignmentPrompt);
  const [starterCode, setStarterCode] = useState(initialStarterCode);
  const [starterLanguage, setStarterLanguage] = useState(initialStarterLanguage);
  const [teams, setTeams] = useState(initialTeams);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ClassFilter>("all");
  const [sort, setSort] = useState<ClassSort>("title");

  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchCountInput, setBatchCountInput] = useState("5");
  const [batchPrefix, setBatchPrefix] = useState("");
  const [batchInvites, setBatchInvites] = useState<BatchTeamInvite[]>([]);
  const [invitesCopied, setInvitesCopied] = useState(false);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [allTeamInvitesCopied, setAllTeamInvitesCopied] = useState(false);
  const [confirmResetLink, setConfirmResetLink] = useState(false);
  const [draftTitle, setDraftTitle] = useState(initialTitle);
  const [draftInstructor, setDraftInstructor] = useState(initialInstructor);
  const [draftPrompt, setDraftPrompt] = useState(initialAssignmentPrompt);
  const [draftStarter, setDraftStarter] = useState(initialStarterCode);
  const [draftStarterLanguage, setDraftStarterLanguage] = useState(initialStarterLanguage);
  const [applyToEmptyTeams, setApplyToEmptyTeams] = useState(false);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const summary = useMemo(() => summarizeClass(teams), [teams]);
  const visibleTeams = useMemo(() => filterAndSortTeams(teams, query, filter, sort), [teams, query, filter, sort]);

  const copyCode = async () => {
    if (await copyText(joinCode)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      showForManualCopy(joinCode);
    }
  };

  const downloadCsv = () => {
    const csv = buildClassCsv(visibleTeams);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeTitle = title.replace(/[\\/:*?"<>|]/g, "_").trim() || "comit-class";
    a.href = url;
    a.download = `${safeTitle}-기여도.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveInfo = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateClassroom(token, draftTitle, draftInstructor, draftPrompt, draftStarter, draftStarterLanguage, applyToEmptyTeams);
      if (res.error) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setTitle(res.title ?? draftTitle);
      setInstructorName(res.instructorName ?? draftInstructor);
      setAssignmentPrompt(res.assignmentPrompt ?? draftPrompt);
      setStarterCode(res.starterCode ?? draftStarter);
      setStarterLanguage(res.starterLanguage ?? draftStarterLanguage);
      setEditing(false);
      setApplyToEmptyTeams(false);
      setFeedback({
        type: "ok",
        text: res.appliedCount
          ? `수업 정보와 과제 설정을 저장하고, 비어 있던 기존 ${res.appliedCount}개 팀에도 시작 코드·언어를 적용했어요.`
          : "수업 정보와 과제 설정을 저장했어요.",
      });
    });
  };

  const handleRegenerateCode = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await regenerateClassCode(token);
      if (res.error || !res.joinCode) {
        setFeedback({ type: "error", text: res.error ?? "코드를 다시 만들지 못했어요." });
        return;
      }
      setJoinCode(res.joinCode);
      setFeedback({ type: "ok", text: "새 반 코드를 발급했어요. 이전 코드는 더 이상 쓸 수 없어요." });
    });
  };

  const handleUnlink = (projectId: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await unlinkClassProject(token, projectId);
      if (res.error) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setTeams((prev) => prev.filter((t) => t.id !== projectId));
      setConfirmUnlinkId(null);
      setFeedback({ type: "ok", text: "해당 팀의 수업 연결을 해제했어요. (팀 프로젝트 자체는 유지됩니다)" });
    });
  };

  const handleRegenerateOwnerLink = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await regenerateOwnerToken(token);
      if (res.error || !res.newToken) {
        setFeedback({ type: "error", text: res.error ?? "비밀 링크를 다시 만들지 못했어요." });
        return;
      }
      const nextUrl = `${window.location.origin}/class/${res.newToken}`;
      await copyText(nextUrl);
      router.replace(`/class/${res.newToken}`);
    });
  };

  const parsedBatchCount = Number.parseInt(batchCountInput.trim(), 10);

  const handleBatchCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!Number.isInteger(parsedBatchCount) || parsedBatchCount < 1 || parsedBatchCount > 30) {
      setFeedback({ type: "error", text: "만들 팀 수는 1부터 30 사이의 숫자로 입력해주세요." });
      return;
    }
    startTransition(async () => {
      const res = await createClassTeams(token, parsedBatchCount, batchPrefix);
      if (res.error || !res.teams || !res.inviteLinks) {
        setFeedback({ type: "error", text: res.error ?? "팀을 만들지 못했어요." });
        return;
      }
      setTeams((prev) => [...prev, ...res.teams!]);
      setBatchInvites(res.inviteLinks);
      setBatchOpen(false);
      setFeedback({ type: "ok", text: `${res.teams.length}개 팀을 만들었어요. 아래 초대 링크를 학생들에게 나눠주세요.` });
    });
  };

  const copyTeamInvite = async (teamId: string, inviteUrl: string) => {
    if (await copyText(inviteUrl)) {
      setCopiedInviteId(teamId);
      setTimeout(() => setCopiedInviteId((cur) => (cur === teamId ? null : cur)), 2000);
    } else {
      showForManualCopy(inviteUrl);
    }
  };

  const copyVisibleTeamInvites = async () => {
    const list = visibleTeams.filter((t) => Boolean(t.inviteUrl));
    if (list.length === 0) return;
    const text = list.map((t) => `${t.title}: ${t.inviteUrl}`).join("\n");
    if (await copyText(text)) {
      setAllTeamInvitesCopied(true);
      setTimeout(() => setAllTeamInvitesCopied(false), 2000);
    } else {
      showForManualCopy(text);
    }
  };

  const copyAllInvites = async () => {
    const text = batchInvites.map((item) => `${item.title}: ${item.inviteUrl}`).join("\n");
    if (await copyText(text)) {
      setInvitesCopied(true);
      setTimeout(() => setInvitesCopied(false), 2000);
    } else {
      showForManualCopy(text);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">Comit 수업 화면 · 강사용</p>
          <h1 className="mt-1 text-xl font-bold tracking-tight">{title}</h1>
          {instructorName && <p className="text-sm text-muted">{instructorName}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={btnSecondary}
            onClick={() => setBatchOpen((v) => !v)}
          >
            {batchOpen ? "닫기" : "팀 일괄 생성"}
          </button>
          <button
            type="button"
            className={btnSecondary}
            onClick={() => {
              setDraftTitle(title);
              setDraftInstructor(instructorName);
              setDraftPrompt(assignmentPrompt);
              setDraftStarter(starterCode);
              setDraftStarterLanguage(starterLanguage);
              setEditing((v) => !v);
            }}
          >
            {editing ? "닫기" : "수업·과제 설정"}
          </button>
          {confirmResetLink ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs">
              <span className="text-warn">이전 링크가 무효화돼요.</span>
              <button type="button" disabled={pending} onClick={handleRegenerateOwnerLink} className="font-semibold text-danger hover:underline">
                재발급
              </button>
              <button type="button" onClick={() => setConfirmResetLink(false)} className="text-muted hover:underline">
                취소
              </button>
            </span>
          ) : (
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setConfirmResetLink(true)}
              title="강사용 비밀 링크가 유출됐을 때 새 주소로 바꿉니다"
            >
              비밀 링크 재발급
            </button>
          )}
          <div className={`${card} flex items-center gap-2 px-3 py-1.5`}>
            <div>
              <p className="text-[11px] text-muted">반 코드</p>
              <p className="font-mono text-base font-semibold tracking-widest">{joinCode}</p>
            </div>
            <button type="button" className={btnGhost} onClick={copyCode}>
              {copied ? "✓ 복사됨" : "복사"}
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={pending}
              onClick={handleRegenerateCode}
              title="기존 코드가 외부에 유출됐을 때 새 코드를 발급합니다"
            >
              재발급
            </button>
          </div>
        </div>
      </header>

      {batchOpen && (
        <form onSubmit={handleBatchCreate} className={`${card} flex flex-col gap-3 p-4`}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium sm:w-36">
              만들 팀 수 (1~30)
              <input
                type="text"
                inputMode="numeric"
                value={batchCountInput}
                onChange={(e) => setBatchCountInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
                placeholder="예) 8"
                aria-label="만들 팀 수"
                className={inputClass}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-xs font-medium">
              팀 이름 앞말 (선택, 비우면 1조, 2조...)
              <input
                value={batchPrefix}
                onChange={(e) => setBatchPrefix(e.target.value)}
                maxLength={20}
                placeholder="예) A반"
                className={inputClass}
              />
            </label>
            <button type="submit" disabled={pending || !batchCountInput.trim()} className={btnPrimary}>
              {pending ? "생성 중..." : `${batchCountInput.trim() || 0}개 팀 만들기`}
            </button>
          </div>
          <p className="text-[11px] text-muted">
            등록된 시작 언어와 코드를 모든 팀에 적용해요. 각 팀에 첫 번째로 입장하는 학생이 자동으로 팀장이 돼요.
          </p>
        </form>
      )}

      {batchInvites.length > 0 && (
        <section className={`${card} flex flex-col gap-2 p-4 text-xs`} aria-label="생성된 팀 초대 링크">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">🔗 방금 만든 팀 초대 링크 ({batchInvites.length}팀)</h2>
            <div className="flex items-center gap-2">
              <button type="button" onClick={copyAllInvites} className={btnSecondary}>
                {invitesCopied ? "✓ 전체 복사됨" : "전체 링크 복사"}
              </button>
              <button type="button" onClick={() => setBatchInvites([])} className={btnGhost}>
                닫기
              </button>
            </div>
          </div>
          <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-line bg-surface p-2.5 font-mono text-[11px]">
            {batchInvites.map((item) => (
              <li key={item.inviteUrl} className="truncate">
                <strong className="font-sans font-semibold text-foreground">{item.title}:</strong> {item.inviteUrl}
              </li>
            ))}
          </ul>
        </section>
      )}

      {editing && (
        <form onSubmit={handleSaveInfo} className={`${card} flex flex-col gap-3 p-4`}>
          <div className="flex flex-col gap-3 sm:flex-row">
            <label className="flex flex-1 flex-col gap-1 text-xs font-medium">
              수업 이름
              <input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                required
                maxLength={50}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium sm:w-48">
              강사 이름 (선택)
              <input
                value={draftInstructor}
                onChange={(e) => setDraftInstructor(e.target.value)}
                maxLength={20}
                className={inputClass}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium">
            과제 안내 (선택, 최대 500자)
            <textarea
              value={draftPrompt}
              onChange={(e) => setDraftPrompt(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="예) 함수 2개를 나눠서 구현하고, 서로 코드 리뷰에서 질문 1개 이상 남겨보세요."
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            시작 언어
            <select
              value={draftStarterLanguage}
              onChange={(e) => setDraftStarterLanguage(e.target.value as Language)}
              className={inputClass}
            >
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>{language.label}</option>
              ))}
            </select>
            <span className="text-[11px] font-normal text-muted">
              새로 연결하거나 일괄 생성하는 빈 팀에 적용돼요. 이미 작업 중인 팀 설정은 바꾸지 않아요.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            시작 코드 (Starter Code, 선택)
            <textarea
              value={draftStarter}
              onChange={(e) => setDraftStarter(e.target.value)}
              rows={5}
              maxLength={MAX_CODE_CHARS}
              placeholder="// 빈 프로젝트가 처음 수업에 연결될 때 자동으로 채워질 시작 코드"
              className={`${inputClass} font-mono text-xs`}
            />
            <span className="text-[11px] font-normal text-muted">
              새로 연결하는 빈 프로젝트에만 자동으로 채워져요. 이미 코드가 있는 팀은 덮어쓰지 않아요.
            </span>
          </label>
          <label className="flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-xs leading-relaxed">
            <input
              type="checkbox"
              checked={applyToEmptyTeams}
              onChange={(e) => setApplyToEmptyTeams(e.target.checked)}
              className="mt-0.5 size-4 accent-[var(--accent)]"
            />
            <span>
              <span className="font-medium text-foreground">이미 연결된 빈 팀에도 시작 코드·언어 바로 적용</span>
              <span className="mt-0.5 block text-muted">
                체크하고 저장하면 이미 만들어진 프로젝트 중 아직 코드가 비어 있는 팀에도 과제를 즉시 부여해요. (과제 안내는 연결된 모든 팀에 자동 반영)
              </span>
            </span>
          </label>
          <div className="flex justify-end">
            <button type="submit" disabled={pending} className={btnPrimary}>
              {pending ? "저장 중..." : "저장"}
            </button>
          </div>
        </form>
      )}

      {(assignmentPrompt || starterCode || starterLanguage !== "plaintext") && !editing && (
        <section className={`${card} flex flex-col gap-1.5 px-4 py-3 text-xs`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">📋 등록된 과제 설정</span>
            {starterCode && (
              <span className={`${badge} bg-accent-soft text-accent-ink`}>
                시작 코드 {starterCode.split("\n").length}줄 설정됨
              </span>
            )}
            {starterLanguage !== "plaintext" && (
              <span className={`${badge} bg-accent-soft text-accent-ink`}>
                시작 언어: {LANGUAGES.find((language) => language.value === starterLanguage)?.label ?? "일반 텍스트"}
              </span>
            )}
          </div>
          {assignmentPrompt && <p className="whitespace-pre-wrap leading-relaxed text-muted">{assignmentPrompt}</p>}
        </section>
      )}

      {feedback && (
        <p role={feedback.type === "error" ? "alert" : "status"} className={feedback.type === "error" ? noticeError : noticeOk}>
          {feedback.text}
        </p>
      )}

      <p className="rounded-xl bg-surface px-3 py-2 text-sm">
        각 팀의 팀장이 프로젝트의 <strong>📊 기여도</strong> 화면 아래에 반 코드를 넣으면 이 목록에 나타나요. 이 화면에서는 기여도 숫자가 보이고, 팀을 클릭하면 최종 병합된 코드만 볼 수 있어요. 작성 중인 초안과 댓글 내용은 보이지 않아요. 이 페이지 주소는 강사님만 보관해주세요.
      </p>

      {/* 반 전체 요약 카드 */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className={`${card} px-4 py-3`}>
          <p className="text-xs text-muted">연결된 팀</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums">
            {summary.teamCount} <span className="text-xs font-normal text-muted">/ {maxProjects}</span>
          </p>
        </div>
        <div className={`${card} px-4 py-3`}>
          <p className="text-xs text-muted">전체 반영 / 제출</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums">
            {summary.totalMerged} <span className="text-sm font-normal text-muted">/ {summary.totalSubmitted}</span>
          </p>
        </div>
        <div className={`${card} px-4 py-3`}>
          <p className="text-xs text-muted">몰림 주의 (80%+)</p>
          <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${summary.concentratedCount > 0 ? "text-warn" : ""}`}>
            {summary.concentratedCount}팀
          </p>
        </div>
        <div className={`${card} px-4 py-3`}>
          <p className="text-xs text-muted">제출 0건 팀</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums">{summary.noSubmissionCount}팀</p>
        </div>
        <div className={`${card} px-4 py-3`}>
          <p className="text-xs text-muted" title={STALE_HINT}>다시 제출 필요</p>
          <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${summary.blockedTeamCount > 0 ? "text-warn" : ""}`}>
            {summary.blockedTeamCount}팀
          </p>
        </div>
      </section>

      {teams.length === 0 ? (
        <p className={`${card} p-6 text-center text-sm text-muted`}>
          아직 연결된 팀이 없어요. 학생들에게 반 코드 {joinCode}를 알려주세요.
        </p>
      ) : (
        <>
          {/* 검색 · 필터 · 정렬 · CSV 내보내기 바 */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`${badge} cursor-pointer transition ${
                    filter === f.id ? "bg-accent text-white" : "bg-surface text-muted ring-1 ring-line hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="팀명·팀원 검색"
                aria-label="팀명 또는 팀원 검색"
                className={`${inputClass} !w-44`}
              />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as ClassSort)}
                aria-label="정렬 기준"
                className={`${inputClass} !w-auto`}
              >
                <option value="title">팀명순</option>
                <option value="recent">최근 활동순</option>
                <option value="topShare">몰림 높은 순</option>
                <option value="submitted">제출 많은 순</option>
              </select>
              <button type="button" className={btnSecondary} onClick={copyVisibleTeamInvites} disabled={visibleTeams.every((t) => !t.inviteUrl)}>
                {allTeamInvitesCopied ? "✓ 초대 링크 복사됨" : "전체 초대 링크 복사"}
              </button>
              <button type="button" className={btnSecondary} onClick={downloadCsv} disabled={visibleTeams.length === 0}>
                CSV 내보내기
              </button>
            </div>
          </div>

          {visibleTeams.length === 0 ? (
            <p className={`${card} p-6 text-center text-sm text-muted`}>조건에 맞는 팀이 없어요.</p>
          ) : (
            <section className={`${card} overflow-x-auto`}>
              <table className="w-full min-w-[780px] whitespace-nowrap text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="px-4 py-2.5 font-medium">팀 (프로젝트)</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-medium">팀원</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-medium">반영 / 제출</th>
                    <th scope="col" className="px-2 py-2.5 text-right font-medium">리뷰</th>
                    <th scope="col" className="px-2 py-2.5 font-medium" title="반영된 줄 중 가장 많이 쓴 한 사람의 비율">한 사람 몰림</th>
                    <th scope="col" className="px-2 py-2.5 font-medium">최근 2주 조용한 팀원</th>
                    <th scope="col" className="px-2 py-2.5 font-medium">피드백</th>
                    <th scope="col" className="px-2 py-2.5 font-medium">마지막 활동</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">관리</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTeams.map((t) => (
                    <tr key={t.id} className="border-b border-line last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-medium">
                        <Link href={`/class/${token}/project/${t.id}`} className="text-accent-ink underline-offset-2 hover:underline">
                          {t.title}
                        </Link>
                      </th>
                      <td className="px-2 py-3 text-right tabular-nums">{t.memberCount}</td>
                      <td className="px-2 py-3 text-right tabular-nums">
                        {t.merged} / {t.submitted}
                        {/* 지금도 다시 제출을 못 한 팀원이 있으면 눈에 띄게, 이미 해결했으면 조용히 건수만 (학생 화면과 같은 이름·아이콘) */}
                        {t.blocked > 0 ? (
                          <span
                            title={STALE_HINT}
                            className={`${badge} ${STATUS_META.STALE.style} ml-2 !px-1.5 !py-0 !text-[11px]`}
                          >
                            <span aria-hidden>{STATUS_META.STALE.icon}</span>
                            {STATUS_META.STALE.label} {t.blocked}명
                          </span>
                        ) : (
                          t.stale > 0 && (
                            <span title="충돌이 있었지만 다시 제출해서 이어간 건수예요" className="ml-2 text-[11px] text-muted">
                              충돌 {t.stale}건 해결
                            </span>
                          )
                        )}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums">{t.reviews}</td>
                      <td className="px-2 py-3">
                        {t.merged === 0 ? (
                          <span className="text-xs text-muted">아직 없음</span>
                        ) : (
                          // 한 사람이 80% 이상이면 눈에 띄게 (판단은 강사가 한다)
                          <span className={`${badge} ${t.topShare >= 80 && t.memberCount > 1 ? "bg-warn-soft text-warn" : "bg-surface text-muted ring-1 ring-line"}`}>
                            {t.topShare}%
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-xs">{t.quiet.length > 0 ? t.quiet.join(", ") : <span className="text-muted">없음</span>}</td>
                      <td className="px-2 py-3">
                        <span className={`${badge} ${t.hasFeedback ? "bg-ok-soft text-ok" : "bg-surface text-muted ring-1 ring-line"}`}>
                          {t.hasFeedback ? "💬 작성됨" : "미작성"}
                        </span>
                      </td>
                      <td className="px-2 py-3 text-xs text-muted">{t.lastActiveAt ? formatTime(t.lastActiveAt) : "아직 없음"}</td>
                      <td className="px-4 py-3 text-right">
                        {confirmUnlinkId === t.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => handleUnlink(t.id)}
                              className="rounded-full bg-danger px-2.5 py-1 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                            >
                              해제 확인
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkId(null)}
                              className="rounded-full px-2 py-1 text-xs text-muted hover:bg-surface"
                            >
                              취소
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-2.5">
                            {t.inviteUrl && (
                              <button
                                type="button"
                                onClick={() => copyTeamInvite(t.id, t.inviteUrl!)}
                                className="text-xs text-accent-ink underline-offset-2 hover:underline"
                              >
                                {copiedInviteId === t.id ? "✓ 복사됨" : "초대 링크"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmUnlinkId(t.id)}
                              className="text-xs text-muted underline-offset-2 hover:text-danger hover:underline"
                            >
                              연결 해제
                            </button>
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </main>
  );
}
