"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createProject } from "@/app/actions/project";
import RecoveryCodeCard from "@/components/RecoveryCodeCard";
import { copyText, showForManualCopy } from "@/lib/clipboard";
import { PROJECT_TEMPLATES, type ProjectTemplateId } from "@/lib/projectTemplates";
import { btnPrimary, btnSecondary, inputClass, noticeError, noticeOk } from "@/lib/ui";

export default function CreateProjectForm() {
  const [state, formAction, pending] = useActionState(createProject, {});
  const [copied, setCopied] = useState(false);
  const [templateId, setTemplateId] = useState<ProjectTemplateId>("blank");
  const selectedTemplate = PROJECT_TEMPLATES.find((template) => template.id === templateId)!;

  // 생성 성공: 초대 링크를 보여주고, 사용자가 확인한 뒤 프로젝트로 이동한다
  if (state.projectId && state.inviteUrl) {
    const inviteUrl = state.inviteUrl;
    return (
      <div className="flex flex-col gap-4">
        <div className={noticeOk}>🎉 프로젝트가 만들어졌어요! 아래 초대 링크를 단톡방 등에 보내면, 팀원이 닉네임만 정하고 바로 들어올 수 있어요.</div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted">초대 링크</p>
          <code className="block break-all rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed">
            {inviteUrl}
          </code>
        </div>
        <button
          type="button"
          className={btnSecondary}
          onClick={async () => {
            // 클립보드를 못 쓰는 환경에서는 직접 복사할 수 있는 창을 띄운다 (조용히 실패하지 않게)
            if (await copyText(inviteUrl)) setCopied(true);
            else showForManualCopy(inviteUrl);
          }}
        >
          {copied ? "✓ 복사됨" : "링크 복사"}
        </button>
        {state.recoveryCode && <RecoveryCodeCard code={state.recoveryCode} />}
        <Link href={`/project/${state.projectId}`} className={btnPrimary}>
          프로젝트로 이동 →
        </Link>
        <p className="text-center text-xs text-muted">링크는 나중에 프로젝트 화면 오른쪽 위 [초대 링크 복사]에서 다시 볼 수 있어요.</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        내 닉네임
        <input name="nickname" required maxLength={20} placeholder="예) 코밋" aria-describedby="nickname-hint" className={inputClass} />
        {/* 회원가입이 없다는 걸 먼저 알려 망설이지 않게 한다 */}
        <span id="nickname-hint" className="text-xs font-normal text-muted">
          팀원에게 보이는 이름이에요. 회원가입은 필요 없어요.
        </span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        <span>프로젝트 이름 <span className="font-normal text-muted">(선택)</span></span>
        <input name="title" maxLength={50} placeholder="예) 우리 팀 프로젝트" className={inputClass} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">시작 템플릿 <span className="font-normal text-muted">(선택)</span></legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROJECT_TEMPLATES.map((template) => (
            <label
              key={template.id}
              className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-sm transition ${
                templateId === template.id ? "border-accent bg-accent-soft" : "border-line bg-background hover:border-line-strong"
              }`}
            >
              <input
                type="radio"
                name="template"
                value={template.id}
                checked={templateId === template.id}
                onChange={() => setTemplateId(template.id)}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <span>
                <span className="block font-medium">{template.name}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">{template.description}</span>
              </span>
            </label>
          ))}
        </div>
        {selectedTemplate.prompt && (
          <p className="rounded-xl bg-surface px-3 py-2 text-xs leading-relaxed text-muted">
            <strong className="font-medium text-foreground">해볼 일: </strong>{selectedTemplate.prompt}
          </p>
        )}
      </fieldset>
      {state.error && <p role="alert" className={noticeError}>{state.error}</p>}
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? "만드는 중..." : "프로젝트 만들기"}
      </button>
      {/* 만들기/합류 = 약관 동의 (작게, 링크는 새 탭으로 열어 입력한 내용을 잃지 않게) */}
      <p className="-mt-2 text-center text-xs text-muted">
        계속하면 <a href="/terms" target="_blank" className="underline">이용약관</a>과{" "}
        <a href="/privacy" target="_blank" className="underline">개인정보 처리방침</a>에 동의하는 거예요.
      </p>
    </form>
  );
}
