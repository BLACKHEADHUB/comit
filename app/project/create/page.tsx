import CenteredCard from "@/components/CenteredCard";
import CreateProjectForm from "@/components/CreateProjectForm";

export default function CreateProjectPage() {
  return (
    <CenteredCard title="프로젝트 만들기" description="닉네임과 시작 템플릿을 고르면 팀 작업 공간이 만들어져요. 빈 프로젝트도 만들 수 있어요.">
      <CreateProjectForm />
    </CenteredCard>
  );
}
