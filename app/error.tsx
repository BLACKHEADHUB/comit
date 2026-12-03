"use client";

import Link from "next/link";
import CenteredCard from "@/components/CenteredCard";
import { errorReference } from "@/lib/errorInfo";
import { btnPrimary, btnSecondary } from "@/lib/ui";

// 예상 못 한 오류가 나도 하얀 화면 대신 안내와 다시 시도 버튼을 보여준다.
// 오류 내용(메시지·스택)은 화면에 보여주지 않고, 서버 로그와 짝이 되는 오류 번호만 보여준다.
// 다시 시도해도 계속 실패하면 막다른 길이 되지 않도록 [처음으로]도 함께 둔다.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const reference = errorReference(error);
  return (
    <CenteredCard
      mood="oops"
      title="앗, 문제가 생겼어요"
      description="잠깐 불러오지 못했어요. 작성하던 코드는 이 브라우저에 임시 저장돼 있으니 걱정하지 말고 다시 시도해 보세요."
    >
      <div className="flex flex-col gap-2">
        <button type="button" onClick={reset} className={`${btnPrimary} w-full`}>
          다시 시도
        </button>
        <Link href="/" className={`${btnSecondary} w-full text-center`}>
          처음으로
        </Link>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted">
        계속 같은 화면이 나오면 팀장이나 팀원에게 알려주세요.
        {reference && (
          <>
            {" "}오류 번호: <code className="rounded bg-surface px-1 py-0.5">{reference}</code>
          </>
        )}
      </p>
    </CenteredCard>
  );
}
