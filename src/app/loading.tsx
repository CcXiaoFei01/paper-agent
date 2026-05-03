import { RouteLoading } from "@/components/route-loading";

export default function AppLoading() {
  return (
    <RouteLoading
      eyebrow="Research Mission Control"
      title="正在加载页面"
      description="正在同步论文列表、阅读进度和当前页面内容，请稍等一下。"
    />
  );
}
