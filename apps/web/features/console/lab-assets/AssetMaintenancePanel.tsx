"use client";

import { useState } from "react";
import { ConsoleStatusBadge } from "@/features/console/ui/ConsoleStatusBadge";
import { MediaPicker } from "@/features/console/ui/MediaPicker";
import type {
  LabAsset,
  LabMaintenanceAttachment,
  LabMaintenanceRecord,
  LabMember,
} from "./model";

export type MaintenanceDraft = {
  id?: string;
  status: "open" | "completed";
  maintainerUserId: string | null;
  maintainerName: string;
  startedAt: string;
  endedAt: string;
  faultDescription: string;
  resolutionNote: string;
  attachments: LabMaintenanceAttachment[];
  restoreNormal: boolean;
};

type Props = {
  asset: LabAsset;
  busy: boolean;
  members: LabMember[];
  records: LabMaintenanceRecord[];
  writable: boolean;
  onCreate(
    assetCode: string,
    input: {
      maintainerUserId: string | null;
      maintainerName: string;
      startedAt?: string;
      endedAt?: string | null;
      faultDescription: string;
      resolutionNote: string;
      attachmentAssetIds: string[];
    },
  ): Promise<boolean>;
  onUpdate(
    assetCode: string,
    recordId: string,
    input: {
      status: "open" | "completed";
      maintainerUserId: string | null;
      maintainerName: string;
      startedAt: string;
      endedAt: string | null;
      faultDescription: string;
      resolutionNote: string;
      attachmentAssetIds: string[];
      restoreNormal: boolean;
    },
  ): Promise<boolean>;
  onDelete(assetCode: string, recordId: string): Promise<boolean>;
};

const field =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-100";
const primary =
  "rounded-lg bg-cyan-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-400";
const secondary =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-cyan-600 hover:text-cyan-800 disabled:opacity-50";

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(local: string) {
  if (!local) return null;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function emptyDraft(): MaintenanceDraft {
  return {
    status: "open",
    maintainerUserId: null,
    maintainerName: "",
    startedAt: toLocalInput(new Date().toISOString()),
    endedAt: "",
    faultDescription: "",
    resolutionNote: "",
    attachments: [],
    restoreNormal: true,
  };
}

function draftFromRecord(record: LabMaintenanceRecord, completeNow = false): MaintenanceDraft {
  return {
    id: record.id,
    status: completeNow ? "completed" : record.status,
    maintainerUserId: record.maintainerUserId,
    maintainerName: record.maintainerName,
    startedAt: toLocalInput(record.startedAt),
    endedAt: completeNow
      ? toLocalInput(new Date().toISOString())
      : toLocalInput(record.endedAt),
    faultDescription: record.faultDescription,
    resolutionNote: record.resolutionNote,
    attachments: [...record.attachments],
    restoreNormal: true,
  };
}

export function AssetMaintenancePanel({
  asset,
  busy,
  members,
  records,
  writable,
  onCreate,
  onUpdate,
  onDelete,
}: Props) {
  const [draft, setDraft] = useState<MaintenanceDraft | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  async function submit() {
    if (!draft || !draft.faultDescription.trim()) return;
    const startedIso = toIso(draft.startedAt) ?? new Date().toISOString();
    const endedIso = draft.status === "completed" ? (toIso(draft.endedAt) ?? new Date().toISOString()) : null;
    const attachmentAssetIds = draft.attachments.map((item) => item.id);
    const ok = draft.id
      ? await onUpdate(asset.code, draft.id, {
          status: draft.status,
          maintainerUserId: draft.maintainerUserId,
          maintainerName: draft.maintainerName.trim(),
          startedAt: startedIso,
          endedAt: endedIso,
          faultDescription: draft.faultDescription.trim(),
          resolutionNote: draft.resolutionNote.trim(),
          attachmentAssetIds,
          restoreNormal: draft.restoreNormal,
        })
      : await onCreate(asset.code, {
          maintainerUserId: draft.maintainerUserId,
          maintainerName: draft.maintainerName.trim(),
          startedAt: startedIso,
          endedAt: endedIso,
          faultDescription: draft.faultDescription.trim(),
          resolutionNote: draft.resolutionNote.trim(),
          attachmentAssetIds,
        });
    if (ok) setDraft(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-slate-900">设备维修履历</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            登记进行中的维修将自动把设备状况置为维护中，全部完成后自动恢复正常。
          </p>
        </div>
        {writable && !draft ? (
          <button
            className={primary}
            disabled={busy || asset.condition === "retired"}
            onClick={() => setDraft(emptyDraft())}
            type="button"
          >
            新增维修
          </button>
        ) : null}
      </div>

      {writable && draft ? (
        <div className="space-y-3 rounded-xl border border-cyan-200 bg-slate-50/90 p-4 text-sm">
          <p className="font-semibold text-slate-900">
            {draft.id ? "编辑维修记录" : "登记维修记录"}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700">
              维修负责人（组内成员）
              <select
                className={`${field} mt-1`}
                onChange={(event) => {
                  const id = event.target.value || null;
                  const member = members.find((item) => item.id === id);
                  setDraft({
                    ...draft,
                    maintainerUserId: id,
                    maintainerName: member ? member.displayName : draft.maintainerName,
                  });
                }}
                value={draft.maintainerUserId ?? ""}
              >
                <option value="">外部/手动填写</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.displayName} ({member.username})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              维修负责人姓名
              <input
                className={`${field} mt-1`}
                onChange={(event) => setDraft({ ...draft, maintainerName: event.target.value })}
                placeholder="如：王工 / 厂商售后"
                value={draft.maintainerName}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              开始时间
              <input
                className={`${field} mt-1`}
                onChange={(event) => setDraft({ ...draft, startedAt: event.target.value })}
                type="datetime-local"
                value={draft.startedAt}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              维修状态
              <select
                className={`${field} mt-1`}
                onChange={(event) => {
                  const nextStatus = event.target.value as "open" | "completed";
                  setDraft({
                    ...draft,
                    status: nextStatus,
                    endedAt:
                      nextStatus === "completed"
                        ? draft.endedAt || toLocalInput(new Date().toISOString())
                        : "",
                  });
                }}
                value={draft.status}
              >
                <option value="open">进行中</option>
                <option value="completed">已完成</option>
              </select>
            </label>
          </div>
          {draft.status === "completed" ? (
            <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
              <label className="block text-xs font-semibold text-slate-700">
                结束时间
                <input
                  className={`${field} mt-1`}
                  onChange={(event) => setDraft({ ...draft, endedAt: event.target.value })}
                  type="datetime-local"
                  value={draft.endedAt}
                />
              </label>
              {draft.id ? (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    checked={draft.restoreNormal}
                    onChange={(event) => setDraft({ ...draft, restoreNormal: event.target.checked })}
                    type="checkbox"
                  />
                  无其他进行中维修时恢复设备为正常
                </label>
              ) : null}
            </div>
          ) : null}
          <label className="block text-xs font-semibold text-slate-700">
            故障描述 *
            <textarea
              className={`${field} mt-1 min-h-20`}
              onChange={(event) => setDraft({ ...draft, faultDescription: event.target.value })}
              placeholder="描述故障现象、报错信息或异常表现"
              value={draft.faultDescription}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700">
            处理结果 / 备注
            <textarea
              className={`${field} mt-1 min-h-16`}
              onChange={(event) => setDraft({ ...draft, resolutionNote: event.target.value })}
              placeholder="维修措施、更换部件或复测结论"
              value={draft.resolutionNote}
            />
          </label>
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">维修附件（图片/PDF）</span>
              <button
                className="text-xs font-semibold text-cyan-800 hover:underline"
                onClick={() => setPickerOpen(true)}
                type="button"
              >
                + 选择/上传附件
              </button>
            </div>
            {draft.attachments.length ? (
              <ul className="mt-2 space-y-1.5">
                {draft.attachments.map((file) => (
                  <li
                    className="flex items-center justify-between gap-2 border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    key={file.id}
                  >
                    <a
                      className="truncate text-cyan-800 hover:underline"
                      href={file.url}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {file.filename || file.id}
                    </a>
                    <button
                      className="shrink-0 text-red-700 hover:underline"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          attachments: draft.attachments.filter((item) => item.id !== file.id),
                        })
                      }
                      type="button"
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-xs text-slate-500">暂无附件</p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              className={secondary}
              disabled={busy}
              onClick={() => setDraft(null)}
              type="button"
            >
              取消
            </button>
            <button
              className={primary}
              disabled={busy || !draft.faultDescription.trim()}
              onClick={() => void submit()}
              type="button"
            >
              保存记录
            </button>
          </div>
        </div>
      ) : null}

      {!records.length ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">
          暂无维修履历记录
        </p>
      ) : (
        <div className="space-y-3">
          {records.map((record) => (
            <article
              className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm"
              key={record.id}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <ConsoleStatusBadge tone={record.status === "open" ? "warning" : "success"}>
                    {record.status === "open" ? "维修中" : "已完成"}
                  </ConsoleStatusBadge>
                  <p className="mt-2 text-xs text-slate-500">
                    负责人：{record.maintainerName || "未指定"}
                  </p>
                </div>
                {writable ? (
                  <div className="flex shrink-0 gap-2 text-xs font-semibold">
                    {record.status === "open" ? (
                      <button
                        className="text-emerald-700 hover:underline"
                        disabled={busy}
                        onClick={() => setDraft(draftFromRecord(record, true))}
                        type="button"
                      >
                        标记完成
                      </button>
                    ) : null}
                    <button
                      className="text-cyan-800 hover:underline"
                      disabled={busy}
                      onClick={() => setDraft(draftFromRecord(record, false))}
                      type="button"
                    >
                      编辑
                    </button>
                    <button
                      className="text-red-700 hover:underline"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm("确认删除这条维修记录？")) {
                          void onDelete(asset.code, record.id);
                        }
                      }}
                      type="button"
                    >
                      删除
                    </button>
                  </div>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                开始：{new Date(record.startedAt).toLocaleString("zh-CN")}
                {record.endedAt ? ` · 结束：${new Date(record.endedAt).toLocaleString("zh-CN")}` : ""}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-slate-900">
                故障：{record.faultDescription}
              </p>
              {record.resolutionNote ? (
                <p className="mt-1 whitespace-pre-wrap break-words text-slate-600">
                  处理：{record.resolutionNote}
                </p>
              ) : null}
              {record.attachments.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {record.attachments.map((file) => (
                    <a
                      className="border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-cyan-800 hover:border-cyan-500"
                      href={file.url}
                      key={file.id}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {file.filename || "查看附件"} ↗
                    </a>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      <MediaPicker
        accept="all"
        category="device"
        onClose={() => setPickerOpen(false)}
        onSelect={(selected) => {
          if (!draft) return;
          if (draft.attachments.some((item) => item.id === selected.id)) return;
          setDraft({
            ...draft,
            attachments: [...draft.attachments, selected],
          });
        }}
        open={pickerOpen}
      />
    </div>
  );
}
