import { RouteLoading } from "@/components/route-loading";

export default function ResolveLoading() {
  return (
    <RouteLoading
      eyebrow="Resolving Input"
      title="正在识别论文链接"
      description="系统正在解析这条输入，并尝试把它映射到对应论文。"
    />
  );
}
