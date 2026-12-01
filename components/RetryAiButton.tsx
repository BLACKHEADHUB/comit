
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { retryAiReport } from "@/app/actions/ai";
import { btnSecondary, noticeError, RETRY_MESSAGE } from "@/lib/ui";

// AI 분석이 실패했거나 건너뛴 제출에서, 버튼 한 번으로 분석을 요청한다
export default function RetryAiButton({
  projectId,
  submissionId,
  auto = false,
  skipped = false,
}: {
  projectId: string;
  submissionId: string;
  auto?: boolean;
  skipped?: boolean;
}) {
  const router = useRouter();

  // 분석 요청 진행 상태: 버튼 로딩 표시 및 비활성화에 사용
  const [pending, setPending] = useState(false);

  // 분석 실패 시 사용자에게 보여줄 오류 메시지
  const [error, setError] = useState("");

  // 중복 요청 방지용 잠금
  // useState와 달리 즉시 값이 변경되므로 거의 동시에 발생하는 요청도 차단할 수 있다
  const retryLock = useRef(false);

  // AI 분석 재시도 실행
  async function retry() {
    // 이미 다른 분석 요청이 실행 중이면 추가 요청을 막는다
    if (retryLock.current) return;

    // 요청 시작 즉시 잠금을 설정해 중복 실행을 방지한다
    retryLock.current = true;
    setPending(true);
    setError("");

    try {
      // 서버 액션을 통해 AI 분석 재요청
      const result = await retryAiReport(projectId, submissionId);

      // 서버에서 오류를 반환한 경우 오류 메시지 표시
      if (result.error) {
        setError(result.error);
      } else {
        // 분석 성공 시 최신 분석 결과를 화면에 반영
        router.refresh();
      }
    } catch {
      // 예상하지 못한 통신 또는 실행 오류 처리
      setError(RETRY_MESSAGE);
    } finally {
      // 성공 여부와 관계없이 잠금 해제 및 로딩 상태 초기화
      retryLock.current = false;
      setPending(false);
    }
  }

  // 처음 화면을 열 때 자동으로 한 번만 재분석을 시도한다
  useEffect(() => {
    if (!auto) return;

    // 비동기 실행 시점을 조절하고 컴포넌트 정리 시 타이머를 취소한다
    const timer = setTimeout(() => {
      // 제출별 자동 재시도 기록 키
      const key = `comit_ai_auto_${submissionId}`;

      try {
        // 이미 자동 재시도를 시도한 제출이면 다시 실행하지 않는다
        if (sessionStorage.getItem(key)) return;

        // 재시도 전에 기록해 새로고침으로 인한 반복 실행을 방지한다
        sessionStorage.setItem(key, "1");
      } catch {
        // sessionStorage를 사용할 수 없으면 자동 재시도는 건너뛴다
        return;
      }

      // 자동 재시도 실행
      void retry();
    }, 0);

    // 컴포넌트가 사라지면 예약된 타이머를 정리한다
    return () => clearTimeout(timer);

    // 최초 화면 진입 시에만 실행한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={retry}
        disabled={pending}
        className={`${btnSecondary} !px-3 !py-1.5 !text-xs`}
      >
        {/* 분석 중일 때 회전하는 로딩 표시 */}
        {pending && (
          <span className="size-3 animate-spin rounded-full border-2 border-current/30 border-t-current" />
        )}

        {/* 제출 상태에 따라 버튼 문구 변경 */}
        {pending
          ? "분석하는 중..."
          : skipped
            ? "🤖 AI 분석 요청하기"
            : "↻ AI 분석 다시 시도"}
      </button>

      {/* AI에 전송되는 데이터 범위 안내 */}
      <p className="text-[11px] text-muted">
        전체 코드가 아니라 바뀐 부분(diff 최대 12,000자)만 AI에 전송돼요.
      </p>

      {/* 분석 요청 실패 시 오류 메시지 표시 */}
      {error && (
        <p role="alert" className={`${noticeError} !py-1.5 text-xs`}>
          {error}
        </p>
      )}
    </div>
  );
}
