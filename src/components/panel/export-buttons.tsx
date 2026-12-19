import { FileSpreadsheet, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ExportButtons({ report, params = {} }: { report: string; params?: Record<string, string | undefined> }) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const q = sp.toString();
  return (
    <div className="flex gap-2">
      <Button asChild variant="outline" size="sm"><a href={`/api/export/${report}?format=xlsx${q ? "&" + q : ""}`}><FileSpreadsheet /> Excel</a></Button>
      <Button asChild variant="outline" size="sm"><a href={`/api/export/${report}?format=pdf${q ? "&" + q : ""}`}><FileDown /> PDF</a></Button>
    </div>
  );
}
