"use client";

import { useEffect, useState } from "react";
import { fetchLabAssetAuditLogs } from "./api";
import type { LabAuditLog } from "./model";

const actionLabels: Record<string, string> = {
  "lab-assets.asset.create": "新增设备",
  "lab-assets.asset.update": "编辑设备",
  "lab-assets.asset.delete": "删除设备",
  "lab-assets.asset.return": "归还设备",
  "lab-assets.asset.batch.set_status": "批量修改状况",
  "lab-assets.asset.batch.set_device_type": "批量修改类型",
  "lab-assets.asset.batch.set_location": "批量修改位置",
  "lab-assets.usage-request.create": "提交使用申请",
  "lab-assets.usage-request.approve": "批准使用申请",
  "lab-assets.usage-request.reject": "驳回使用申请",
  "lab-assets.usage-request.cancel": "撤回使用申请",
  "lab-assets.maintenance.create": "登记维修记录",
  "lab-assets.maintenance.update": "更新维修记录",
  "lab-assets.maintenance.complete": "完成维修记录",
  "lab-assets.maintenance.delete": "删除维修记录",
  "platform.component.add": "装载到实验平台",
  "platform.component.remove": "从实验平台拆除",
  "platform.component.transfer": "转移实验平台",
  "platform.component.role.update": "更新平台组件角色",
};

function summarizeDetail(detail: Record<string, unknown>) {
  const parts: string[] = [];
  if (detail.previousStatus && detail.nextStatus && detail.previousStatus !== detail.nextStatus) {
    parts.push(`状态 ${String(detail.previousStatus)} → ${String(detail.nextStatus)}`);
  }
  if (detail.previousCondition && detail.nextCondition && detail.previousCondition !== detail.nextCondition) {
    parts.push(`状况 ${String(detail.previousCondition)} → ${String(detail.nextCondition)}`);
  }
  if (detail.autoApproved === true) parts.push("闲置自动批准");
  if (typeof detail.maintainerName === "string" && detail.maintainerName) {
    parts.push(`负责人：${detail.maintainerName}`);
  }
  if (typeof detail.storageLocation === "string" && detail.storageLocation) {
    parts.push(`存放位置：${detail.storageLocation}`);
  }
  if (typeof detail.note === "string" && detail.note) {
    parts.push(`备注：${detail.note}`);
  }
  return parts.join(" · ");
}

export function AssetAuditPanel({ assetCode, revision }: { assetCode: string; revision: string }) {
  const [logs, setLogs] = useState<LabAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetchLabAssetAuditLogs(assetCode, 30)
      .then((rows) => {
        if (active) setLogs(rows as LabAuditLog[]);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "加载审计记录失败");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assetCode, revision]);

  if (loading) return <p className="text-sm text-slate-500">正在加载变更审计记录...</p>;
  if (error) return <p className="text-sm text-red-700" role="alert">{error}</p>;
  if (!logs.length) return <p className="text-sm text-slate-500">暂无该设备的审计记录。</p>;

  return (
    <div className="space-y-3 border-l-2 border-slate-200 pl-4">
      {logs.map((entry) => {
        const summary = summarizeDetail(entry.detail ?? {});
        return (
          <article className="border-b border-slate-100 pb-3 text-sm" key={entry.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-slate-900">
                {actionLabels[entry.action] ?? entry.action}
              </strong>
              <span className="text-xs text-slate-500">
                {new Date(entry.createdAt).toLocaleString("zh-CN")}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">操作人：{entry.actorName}</p>
            {summary ? <p className="mt-1 break-words text-xs text-slate-600">{summary}</p> : null}
          </article>
        );
      })}
    </div>
  );
}
