"use client";

import { useState, useTransition } from "react";
import { updateProjectAssignment } from "@/app/actions/classroom";
import { LANGUAGES, type Language } from "@/lib/draft";
import { badge, btnGhost, btnPrimary, card, inputClass, noticeError, noticeOk } from "@/lib/ui";
import { MAX_CODE_CHARS } from "@/lib/validation";

// 강사가 특정 팀(프로젝트) 상세 화면에서 이 팀만을 위한 개별 과제 안내·시작 코드를 부여하는 카드
export default function ClassAssignmentForm({
  token,
  projectId,
  classPrompt,
  initialPrompt,
  initialCode,
  initialLanguage,
}: {
  token: string;
  projectId: string;
  classPrompt: string;
  initialPrompt: string;
  initialCode: string;
  initialLanguage: Language;
}) {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [savedPrompt, setSavedPrompt] = useState(initialPrompt);
  const [starterCode, setStarterCode] = useState(initialCode);
  const [starterLanguage, setStarterLanguage] = useState<Language>(initialLanguage);
  const [applyStarter, setApplyStarter] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save(nextPrompt: string, applyCode: boolean) {
    setStatus(null);
    startTransition(async () => {
      const res = await updateProjectAssignment(token, projectId, nextPrompt, starterCode, starterLanguage, applyCode);
      if (res.error) {
        setStatus({ type: "error", text: res.error });
        return;
      }
      const next = res.assignmentPrompt ?? "";
      setPrompt(next);
      setSavedPrompt(next);
      setApplyStarter(false);
      setStatus({
        type: "ok",
        text: next
          ? res.appliedStarter
            ? "이 팀의 개별 과제와 시작 코드를 저장했어요."
            : "이 팀의 개별 과제 안내를 저장했어요."
          : "개별 과제를 비워 수업 공통 과제를 따르도록 했어요.",
      });
    });
  }

  return (
    <section className={`${card} flex flex-col gap-3 p-4`} aria-label="이 팀 개별 과제 설정">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">📋 이 팀 개별 과제 설정</h2>
        <span className={`${badge} ${savedPrompt ? "bg-accent-soft text-accent-ink" : "bg-surface text-muted ring-1 ring-line"}`}>
          {savedPrompt ? "개별 과제 적용 중" : "수업 공통 과제 사용 중"}
        </span>
      </div>
      <p className="text-xs text-muted">
        이 팀만을 위한 과제 안내를 따로 적을 수 있어요. 비워두면 수업 전체 과제 안내({classPrompt ? "설정됨" : "없음"})가 그대로 보여요.
      </p>
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          save(prompt, applyStarter);
        }}
      >
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder={classPrompt ? `수업 공통 과제: ${classPrompt}` : "예) 이 팀은 회원가입 유효성 검사 함수를 먼저 구현해 보세요."}
          className={inputClass}
        />
        <label className="flex items-start gap-2 rounded-xl bg-surface px-3 py-2 text-xs leading-relaxed">
          <input
            type="checkbox"
            checked={applyStarter}
            onChange={(e) => setApplyStarter(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            <span className="font-medium text-foreground">이 팀의 시작 코드·언어도 함께 새로 부여하기</span>
            <span className="mt-0.5 block text-muted">체크하면 아래에 적은 시작 코드와 언어로 이 팀의 원본 코드(`mainCode`)를 설정해요.</span>
          </span>
        </label>
        {applyStarter && (
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface/60 p-3">
            <label className="flex flex-col gap-1 text-xs font-medium">
              언어
              <select
                value={starterLanguage}
                onChange={(e) => setStarterLanguage(e.target.value as Language)}
                className={inputClass}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>{l.label}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium">
              시작 코드
              <textarea
                value={starterCode}
                onChange={(e) => setStarterCode(e.target.value)}
                rows={4}
                maxLength={MAX_CODE_CHARS}
                placeholder="// 이 팀에 부여할 시작 코드"
                className={`${inputClass} font-mono text-xs`}
              />
            </label>
          </div>
        )}
        {status && (
          <p role={status.type === "error" ? "alert" : "status"} className={status.type === "error" ? noticeError : noticeOk}>
            {status.text}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {savedPrompt && (
            <button type="button" disabled={pending} onClick={() => save("", false)} className={btnGhost}>
              공통 과제로 되돌리기
            </button>
          )}
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending ? "저장 중..." : "개별 과제 저장"}
          </button>
        </div>
      </form>
    </section>
  );
}
