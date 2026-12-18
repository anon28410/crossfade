import Dashboard from "@/components/dashboard";
import { getRuntimeConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function Home() {
  const config = getRuntimeConfig();
  return <Dashboard config={config} />;
}
