"use client";
import { useEffect, useState } from "react";
import { flattenFacilities } from "@/features/public-site/ui4/content";
import { getLocalizedText } from "@/features/public-site/i18n";

type Options = ReturnType<typeof flattenFacilities>;
export function FacilityLinks({ value, onChange }: { value: unknown; onChange: (ids: string[]) => void }) {
  const [items, setItems] = useState<Options | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/public/facilities", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => setItems(flattenFacilities(data).filter((item) =>
        item.id && (item.sectionKind === "asset" || item.sectionKind === "platform"))))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  const missing = items && ids.filter((id) => !items.some((item) => item.displayKey === id));
  return <fieldset className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
    <legend className="px-1 font-semibold">关联实验平台与设备</legend>
    <p className="text-slate-600">可多选。新增设备请先在设备管理中设为公开并发布官网，再回到这里关联。</p>
    {failed ? <p role="alert">无法加载公开设备，原关联已保留。请刷新重试。</p> :
      !items ? <p>正在加载…</p> : !items.length ? <p>尚无已发布的平台或设备。</p> : null}
    <div className="grid max-h-64 gap-2 overflow-auto sm:grid-cols-2">
      {items?.map(({ displayKey, title, sectionKind }) => (
        <label key={displayKey} className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-50 p-3">
          <input type="checkbox" checked={ids.includes(displayKey)}
            onChange={(event) => onChange(event.target.checked ? [...ids, displayKey] : ids.filter((id) => id !== displayKey))}/>
          <span className="text-slate-500">{sectionKind === "asset" ? "设备" : "平台"}</span>
          {getLocalizedText(title, "zh") || displayKey}
        </label>
      ))}
    </div>
    {missing?.map((id) => <p key={id}>已停止展示的关联 {id} <button className="text-cyan-800" type="button"
      onClick={() => onChange(ids.filter((other) => other !== id))}>移除关联</button></p>)}
  </fieldset>;
}
