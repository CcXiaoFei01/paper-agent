import { RouteLoading } from "@/components/route-loading";

export default function PaperDetailLoading() {
  return (
    <RouteLoading
      eyebrow="Paper Detail"
      title="正在打开论文详情"
      description="正在读取论文信息、结构化速览和你的阅读状态。"
    />
  );
}
