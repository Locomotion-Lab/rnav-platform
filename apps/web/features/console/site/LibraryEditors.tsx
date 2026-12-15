"use client";
/* eslint-disable @typescript-eslint/no-explicit-any -- CMS documents are heterogeneous schema-validated JSON. */

import { useEffect, useState } from "react";
import { ConsoleAlert, ConsoleButton, ConsoleConfirmDialog, ConsoleInput, ConsoleSearchInput, ConsoleSelect } from "@/features/console/ui";
import { featuredPaperIds, nameKeys, reviewDrafts } from "./publicationReview";
import type { AuthorReviewResponse } from "@/lib/api-contract";
import type { SiteModule } from "./model";
import { asList, asRecord, cmsId, EditorPanel, Field, LocalizedFields, MediaField, MoveButtons, moveItem } from "./CmsFields";
import { PublicationSourceEditor, PublicationSyncPanel, usePublicationSyncInfo } from "./PublicationSyncPanel";

import { ScholarlyProfileForm } from "@/features/console/scholarly/ScholarlyProfileForm";
import { scholarlyApi, type AuthorMember } from "./scholarlyApi";

const label = (item: any) => item.title?.zh || item.title?.en || "未命名内容";
const textValue = (value: unknown) => typeof value === "string" ? value : String(asRecord(value).zh || asRecord(value).en || "");

function SplitList({ title, items, selected, onSelect, onCreate, renderMeta, filters }: { title: string; items: { key: string; item: any; index: number }[]; selected: number; onSelect: (key: string) => void; onCreate: () => void; renderMeta: (item: any) => string; filters: React.ReactNode }) {
  return <EditorPanel title={title} description={`${items.length} 个筛选结果`} actions={<ConsoleButton onClick={onCreate} size="sm" type="button" variant="primary">新增</ConsoleButton>}><div className="space-y-3">{filters}<div className="max-h-[48rem] space-y-2 overflow-y-auto pr-1">{items.map(({ item, key, index }) => <button className={`w-full rounded-lg border px-3 py-3 text-left transition ${index === selected ? "border-cyan-600 bg-cyan-50" : "border-slate-200 hover:border-cyan-300"}`} key={key} onClick={() => onSelect(key)} type="button"><span className="block text-sm font-semibold text-slate-900">{label(item)}</span><span className="mt-1 block truncate text-xs text-slate-500">{renderMeta(item)}</span></button>)}</div></div></EditorPanel>;
}

function AuthorMemberPicker({ author, members, onChange }: {
  author: { name?: { zh?: string; en?: string }; memberUserId?: string | null };
  members: AuthorMember[];
  onChange: (memberUserId: string | null) => void;
}) {
  const names = new Set([author.name?.zh, author.name?.en].flatMap(nameKeys));
  const suggested = members.filter((member) => [member.nameZh, member.nameEn].flatMap(nameKeys).some((key) => names.has(key)));
  const suggestedIds = new Set(suggested.map((member) => member.id));
  const options = (items: AuthorMember[]) => items.map(({ id, nameZh, nameEn }) => <option key={id} value={id}>{[nameZh, nameEn].filter(Boolean).join(" · ")}</option>);
  return <ConsoleSelect aria-label="关联课题组成员" value={author.memberUserId ?? ""} onChange={(event) => onChange(event.target.value || null)}>
    <option value="">未关联成员</option>
    {suggested.length > 0 && <optgroup label="姓名匹配建议">{options(suggested)}</optgroup>}
    <optgroup label="其他成员">{options(members.filter((member) => !suggestedIds.has(member.id)))}</optgroup>
  </ConsoleSelect>;
}

const publicationDraft = () => ({ id: cmsId("publication"), sortOrder: 0, title: { zh: "", en: "" }, year: new Date().getFullYear(), venue: { zh: "", en: "" }, type: "", topic: "", image: null, pdf: null, keywords: [], authors: [], links: [], facultyConfirmed: false });

export function PublicationLibraryEditor({ value, modules, onChange }: { value: unknown; modules: SiteModule[]; onChange: (value: unknown) => void }) {
  const items = asList(value), home = asRecord(modules.find((item) => item.key === "home")?.value), researchPage = asRecord(modules.find((item) => item.key === "research-page")?.value);
  const [selectedKey, setSelectedKey] = useState(""), [query, setQuery] = useState(""), [year, setYear] = useState(""), [topic, setTopic] = useState(""), [type, setType] = useState(""), [tab, setTab] = useState("basic"), [pendingDelete, setPendingDelete] = useState(false), [blocked, setBlocked] = useState("");
  const keys = items.map((item, index) => String(item.id || `item-${index}`));
  const [members, setMembers] = useState<AuthorMember[]>([]);
  const [evidence, setEvidence] = useState<AuthorReviewResponse["evidence"]>([]);
  const [review, setReview] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [facultyId, setFacultyId] = useState("");
  const [memberLoadError, setMemberLoadError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void scholarlyApi.authorMembers().then(({ members, evidence }) => {
      if (!cancelled) { setMembers(members); setEvidence(evidence ?? []); }
    }).catch(() => {
      if (!cancelled) setMemberLoadError("无法加载成员名单，请刷新后重试。");
    });
    return () => { cancelled = true; };
  }, []);

  const years = [...new Set(items.map((item) => String(item.year ?? "")).filter(Boolean))].sort().reverse(), topics = [...new Set(items.map((item) => String(item.topic ?? "")).filter(Boolean))], types = [...new Set(items.map((item) => String(item.type ?? "")).filter(Boolean))];
  const drafts = reviewDrafts(items, evidence);
  const suggested = items.filter((item, index) => drafts[index] !== item);
  const checkedIds = new Set(suggested.filter((item) => checked.includes(item.id)).map((item) => item.id));
  const pending = items.filter((item) => !item.facultyConfirmed);
  const featured = featuredPaperIds(home);
  const atRisk = featured.filter((id) => !items.some((item) => item.id === id && item.facultyConfirmed));
  const memberKeys = new Set(members.flatMap((member) => [member.nameZh, member.nameEn].flatMap(nameKeys)));
  const filtered = items.map((item, index) => ({ item, index, key: keys[index] })).filter(({ item, index }) => {
    if (review === "ready" && drafts[index] === item) return false;
    if (review === "manual" && (item.facultyConfirmed || drafts[index] !== item)) return false;
    if (review === "confirmed" && !item.facultyConfirmed) return false;
    if (year && String(item.year) !== year || topic && item.topic !== topic || type && item.type !== type) return false;
    const authors = asList(item.authors);
    if (review === "matches" && !authors.some((author) => !author.memberUserId &&
        [author.name?.zh, author.name?.en].flatMap(nameKeys).some((key) => memberKeys.has(key)))) return false;
    const values = [item.title, item.venue, ...authors.map((author) => author.name)];
    return !query || values.some((value) => [value?.zh, value?.en].some((text) => text?.toLowerCase().includes(query.trim().toLowerCase())));
  });
  // Keep the edited record stable even when typing changes its search results.
  const explicitIndex = keys.indexOf(selectedKey);
  const selectedIndex = explicitIndex >= 0 ? explicitIndex : filtered[0]?.index ?? -1;
  const selected = items[selectedIndex];
  const source = usePublicationSyncInfo(selected ? String(selected.id) : undefined);
  const commit = (next: any[]) => onChange(next.map((item, index) => ({ ...item, sortOrder: Number(item.sortOrder ?? index) })));
  const update = (next: any) => {
    setSelectedKey(String(next.id || `item-${selectedIndex}`));
    commit(items.map((item, index) => index === selectedIndex ? next : item));
  };
  const create = () => { setQuery(""); setYear(""); setType(""); setTopic(""); setReview(""); const next = publicationDraft(); next.sortOrder = items.length; commit([...items, next]); setSelectedKey(next.id); };
  const referenced = selected && featured.includes(String(selected.id));
  const tabs = [["basic", "基本信息"], ["authors", "作者"], ["resources", "资源与链接"], ["display", "展示"], ["sync", "同步来源"]];
  return <>
    {memberLoadError && <ConsoleAlert title="成员名单暂不可用" tone="danger">{memberLoadError}</ConsoleAlert>}
    <details className="mb-5 rounded-xl border border-slate-200 bg-white p-5">
      <summary className="cursor-pointer font-semibold">老师论文来源</summary>
      <div className="mt-4 space-y-4">
        <ConsoleSelect aria-label="选择老师" value={facultyId} onChange={(event) => setFacultyId(event.target.value)}>
          <option value="">选择老师</option>
          {members.filter((member) => member.faculty).map((member) => <option key={member.id} value={member.id}>{member.nameZh || member.nameEn}</option>)}
        </ConsoleSelect>
        {facultyId && <ScholarlyProfileForm key={facultyId} userId={facultyId}/>}
      </div>
    </details>
    <section className="mb-5 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold">老师论文复核</h3>
      <p className="text-sm text-slate-600">共 {items.length} 篇 · 已核实 {items.length - pending.length} 篇 · 来源匹配 {suggested.length} 篇 · 来源待查 {pending.length - suggested.length} 篇</p>
      {atRisk.length > 0 && <ConsoleAlert title="首页精选中有未核实或缺失的论文" tone="warning">
        {atRisk.map((id) => items.find((item) => item.id === id) ?? { title: { en: id } }).map(label).join("、")}。请在首页更换精选，或核实归属后再启用筛选。
      </ConsoleAlert>}
      {suggested.length > 0 && <details>
        <summary className="cursor-pointer text-sm text-cyan-800">核对批量清单与作者位置</summary>
        <p className="mt-3 text-sm text-slate-600">OpenAlex 可能合并同名作者。请结合题目、发表渠道、作者及原文逐篇核对，只勾选已确认的论文。</p>
        <ol className="my-3 max-h-96 overflow-auto text-sm">
          {suggested.map((item) => <li key={item.id} className="border-b border-slate-100 py-2">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1" checked={checkedIds.has(item.id)}
                onChange={(event) => setChecked(event.target.checked ? [...checked, item.id] : checked.filter((id) => id !== item.id))}/>
              <span className="min-w-0 break-words">
                <strong>{label(item)}</strong>
                <span className="block text-slate-600">{[item.year, textValue(item.venue)].filter(Boolean).join(" · ")}</span>
                <span className="block">{asList(item.authors).map((author) => textValue(author.name)).join(", ")}</span>
                <span className="block text-cyan-800">{evidence.filter((row) => row.paperId === item.id).map((row) => `第 ${row.position + 1} 作者 ${row.authorName}`).join("、")}</span>
              </span>
            </label>
          </li>)}
        </ol>
        <ConsoleButton type="button" disabled={!checkedIds.size} onClick={() => setConfirmBatch(true)}>核实并关联这 {checkedIds.size} 篇</ConsoleButton>
      </details>}
      <ConsoleConfirmDialog open={confirmBatch} title="将复核结果写入草稿？"
        description={`确认所选 ${checkedIds.size} 篇论文的老师归属和作者关联。保存论文库后生效，官网仍需单独发布。`}
        onClose={() => setConfirmBatch(false)} onConfirm={() => {
          commit(items.map((item, index) => checkedIds.has(item.id) ? drafts[index] : item));
          setChecked([]);
          setConfirmBatch(false);
        }} confirmLabel="确认写入草稿"/>
    </section>
    <PublicationSyncPanel researchItems={items}/><div className="grid gap-5 lg:grid-cols-[minmax(17rem,.72fr)_minmax(0,1.5fr)]">
    <SplitList title="论文库" items={filtered} selected={selectedIndex} onSelect={setSelectedKey} onCreate={create} renderMeta={(item) => `${textValue(item.venue) || "未填写 Venue"} · ${item.year || "年份未填"} · ${item.facultyConfirmed ? "已核实" : "待核实"}`} filters={<>
      <ConsoleSelect aria-label="复核状态" value={review} onChange={(event) => { setSelectedKey(""); setReview(event.target.value); }}>
        <option value="">全部复核状态</option><option value="ready">来源匹配</option>
        <option value="manual">来源待查</option><option value="confirmed">已核实</option><option value="matches">有待确认的成员姓名匹配</option>
      </ConsoleSelect>
      <ConsoleSearchInput aria-label="搜索论文" onChange={(event) => { setSelectedKey(""); setQuery(event.target.value); }} placeholder="搜索标题、作者或 Venue" value={query}/><div className="grid grid-cols-3 gap-2"><ConsoleSelect aria-label="年份" onChange={(event) => { setSelectedKey(""); setYear(event.target.value); }} value={year}><option value="">全部年份</option>{years.map((item) => <option key={item}>{item}</option>)}</ConsoleSelect><ConsoleSelect aria-label="方向" onChange={(event) => { setSelectedKey(""); setTopic(event.target.value); }} value={topic}><option value="">全部方向</option>{topics.map((item) => <option key={item}>{item}</option>)}</ConsoleSelect><ConsoleSelect aria-label="类型" onChange={(event) => { setSelectedKey(""); setType(event.target.value); }} value={type}><option value="">全部类型</option>{types.map((item) => <option key={item}>{item}</option>)}</ConsoleSelect></div></>}/>
    {selected ? <EditorPanel title={label(selected)} actions={<ConsoleButton onClick={() => referenced ? setBlocked("请先在“首页 → 代表成果”中取消该论文的精选引用，再删除论文。") : setPendingDelete(true)} size="sm" type="button" variant="danger">删除</ConsoleButton>}><div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">{tabs.map(([key, name]) => <button className={`border-b-2 px-3 py-2 text-sm font-semibold ${tab === key ? "border-cyan-700 text-cyan-800" : "border-transparent text-slate-500"}`} key={key} onClick={() => setTab(key)} type="button">{name}</button>)}</div>{blocked ? <ConsoleAlert title="无法删除" tone="warning">{blocked}</ConsoleAlert> : null}{tab === "basic" ? <div className="space-y-5"><LocalizedFields label="论文标题" value={selected.title} onChange={(title) => update({ ...selected, title })}/><div className="grid gap-3 sm:grid-cols-3"><Field label="年份"><ConsoleInput min="1900" max="2200" type="number" value={Number(selected.year || new Date().getFullYear())} onChange={(event) => update({ ...selected, year: Number(event.target.value) })}/></Field><Field label="成果类型"><ConsoleInput list="publication-types" value={String(selected.type ?? "")} onChange={(event) => update({ ...selected, type: event.target.value })}/></Field><Field label="研究方向"><ConsoleInput list="publication-topics" value={String(selected.topic ?? "")} onChange={(event) => update({ ...selected, topic: event.target.value })}/></Field></div><datalist id="publication-types">{asList(researchPage.typeLabels).map((item, index) => <option key={index} value={String(item.key || textValue(item.label))}/>)}</datalist><datalist id="publication-topics">{asList(researchPage.topicLabels).map((item, index) => <option key={index} value={String(item.key || textValue(item.label))}/>)}</datalist><LocalizedFields label="Venue" value={selected.venue} onChange={(venue) => update({ ...selected, venue })}/><Field label="关键词" hint="逗号分隔"><ConsoleInput value={asList(selected.keywords).map(textValue).join(", ")} onChange={(event) => update({ ...selected, keywords: event.target.value.split(/[,，]/).map((word) => word.trim()).filter(Boolean).map((word) => ({ zh: word, en: word })) })}/></Field></div> : null}{tab === "authors" ? <div className="space-y-3">{asList(selected.authors).map((author, index, authors) => <div className="rounded-lg bg-slate-50 p-3" key={index}><div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]"><ConsoleInput aria-label="中文作者名" placeholder="中文名" value={String(author.name?.zh ?? "")} onChange={(event) => update({ ...selected, authors: authors.map((item, itemIndex) => itemIndex === index ? { ...item, memberUserId: null, name: { ...asRecord(item.name), zh: event.target.value } } : item) })}/><ConsoleInput aria-label="英文作者名" placeholder="English name" value={String(author.name?.en ?? "")} onChange={(event) => update({ ...selected, authors: authors.map((item, itemIndex) => itemIndex === index ? { ...item, memberUserId: null, name: { ...asRecord(item.name), en: event.target.value } } : item) })}/><AuthorMemberPicker author={author} members={members} onChange={(memberUserId) => update({ ...selected, authors: authors.map((item, itemIndex) => itemIndex === index ? { ...item, memberUserId } : item) })}/><div className="flex"><MoveButtons index={index} length={authors.length} onMove={(target) => update({ ...selected, authors: moveItem(authors, index, target) })}/><ConsoleButton aria-label="删除作者" onClick={() => update({ ...selected, authors: authors.filter((_, itemIndex) => itemIndex !== index) })} size="sm" type="button" variant="ghost">×</ConsoleButton></div></div></div>)}<ConsoleButton onClick={() => update({ ...selected, authors: [...asList(selected.authors), { name: { zh: "", en: "" }, highlight: false }] })} type="button">添加作者</ConsoleButton></div> : null}{tab === "resources" ? <div className="space-y-5"><MediaField label="论文配图" value={selected.image} onChange={(image) => update({ ...selected, image })}/><MediaField accept="all" label="PDF 文件" value={selected.pdf} onChange={(pdf) => update({ ...selected, pdf: pdf ? { assetId: pdf.assetId || null, src: pdf.src || null, label: asRecord(selected.pdf).label || { zh: "PDF", en: "PDF" } } : null })}/><LinkEditor links={asList(selected.links)} onChange={(links) => update({ ...selected, links })}/></div> : null}{tab === "display" ? <div className="space-y-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(selected.facultyConfirmed)} onChange={(event) => update({ ...selected, facultyConfirmed: event.target.checked })}/> 已核实为老师论文，纳入公开展示</label><Field label="稳定 ID"><ConsoleInput disabled={source.info?.source_type === "openalex"} value={String(selected.id)} onChange={(event) => update({ ...selected, id: event.target.value })}/></Field><Field label="排序"><ConsoleInput type="number" value={Number(selected.sortOrder ?? selectedIndex)} onChange={(event) => update({ ...selected, sortOrder: Number(event.target.value) })}/></Field>{source.info?.source_type === "openalex" ? <ConsoleAlert title="同步论文 ID 已锁定" tone="info">OpenAlex 同步论文的稳定 ID 不可直接修改。</ConsoleAlert> : null}{referenced ? <ConsoleAlert title="首页精选" tone="info">该论文当前被首页引用。更改 ID 或删除前请先更新首页精选。</ConsoleAlert> : null}</div> : null}{tab === "sync" ? <PublicationSourceEditor info={source.info} onChange={source.setInfo} researchItemId={String(selected.id)}/> : null}</EditorPanel> : <EditorPanel title="暂无论文"><p className="text-sm text-slate-500">没有符合条件的论文，请调整筛选条件或新增论文。</p></EditorPanel>}
    <ConsoleConfirmDialog danger description="删除将在保存论文库后生效，且无法从本模块恢复。" onClose={() => setPendingDelete(false)} onConfirm={() => { commit(items.filter((_, index) => index !== selectedIndex)); setPendingDelete(false); setSelectedKey(""); }} open={pendingDelete} title="删除这篇论文？" confirmLabel="删除论文"/>
  </div></>;
}

function LinkEditor({ links, onChange }: { links: any[]; onChange: (links: any[]) => void }) {
  return <EditorPanel title="外部链接" description="支持 Project、Code、DOI、ArXiv 和自定义链接。"><div className="space-y-3">{links.map((link, index) => <div className="grid gap-2 sm:grid-cols-[.8fr_1fr_1.3fr_auto]" key={index}><ConsoleSelect aria-label="链接类型" value={String(link.icon || "link")} onChange={(event) => onChange(links.map((item, itemIndex) => itemIndex === index ? { ...item, icon: event.target.value } : item))}>{["project", "code", "doi", "arxiv", "link"].map((item) => <option key={item}>{item}</option>)}</ConsoleSelect><ConsoleInput aria-label="链接标签" placeholder="显示文字" value={textValue(link.label)} onChange={(event) => onChange(links.map((item, itemIndex) => itemIndex === index ? { ...item, label: { zh: event.target.value, en: event.target.value } } : item))}/><ConsoleInput aria-label="链接地址" placeholder="https://" value={String(link.href || "")} onChange={(event) => onChange(links.map((item, itemIndex) => itemIndex === index ? { ...item, href: event.target.value } : item))}/><ConsoleButton aria-label="删除链接" onClick={() => onChange(links.filter((_, itemIndex) => itemIndex !== index))} size="sm" type="button" variant="ghost">×</ConsoleButton></div>)}<ConsoleButton onClick={() => onChange([...links, { label: { zh: "", en: "" }, href: "", icon: "link", variant: "" }])} type="button">添加链接</ConsoleButton></div></EditorPanel>;
}

const newsDraft = () => ({ id: cmsId("news"), sortOrder: 0, date: { zh: new Date().toISOString().slice(0, 10), en: new Date().toISOString().slice(0, 10) }, category: { zh: "团队动态", en: "Team updates" }, badge: { zh: "", en: "" }, badgeTone: "cyan", title: { zh: "", en: "" }, excerpt: { zh: "", en: "" }, description: { zh: "", en: "" }, featured: false, image: null, link: null });
const categoryPresets = [["科研进展", "Research"], ["学术会议", "Conference"], ["团队动态", "Team updates"], ["荣誉获奖", "Awards"], ["合作交流", "Collaboration"]];

export function NewsLibraryEditor({ value, onChange }: { value: unknown; onChange: (value: unknown) => void }) {
  const items = asList(value), [selectedKey, setSelectedKey] = useState(""), [query, setQuery] = useState(""), [year, setYear] = useState(""), [category, setCategory] = useState(""), [featured, setFeatured] = useState(""), [tab, setTab] = useState("basic"), [pendingDelete, setPendingDelete] = useState(false);
  const keys = items.map((item, index) => String(item.id || `news-${index}`)), selectedIndex = Math.max(0, keys.indexOf(selectedKey)), selected = items[selectedIndex];
  const yearOf = (item: any) => textValue(item.date).match(/\b(?:19|20)\d{2}\b/)?.[0] || "";
  const years = [...new Set(items.map(yearOf).filter(Boolean))].sort().reverse(), categories = [...new Set(items.map((item) => textValue(item.category)).filter(Boolean))];
  const filtered = items.map((item, index) => ({ item, index, key: keys[index] })).filter(({ item }) => (!query || `${label(item)} ${textValue(item.excerpt)} ${textValue(item.description)}`.toLowerCase().includes(query.toLowerCase())) && (!year || yearOf(item) === year) && (!category || textValue(item.category) === category) && (!featured || String(Boolean(item.featured)) === featured));
  const commit = (next: any[]) => onChange(next), update = (next: any) => commit(items.map((item, index) => index === selectedIndex ? next : item));
  const create = () => { const next = newsDraft(); next.sortOrder = items.length; commit([...items, next]); setSelectedKey(next.id); };
  const tabs = [["basic", "基本信息"], ["copy", "正文与摘要"], ["media", "媒体"], ["display", "链接与展示"]];
  return <div className="grid gap-5 lg:grid-cols-[minmax(17rem,.72fr)_minmax(0,1.5fr)]"><SplitList title="新闻库" items={filtered} selected={selectedIndex} onSelect={setSelectedKey} onCreate={create} renderMeta={(item) => `${textValue(item.date) || "日期未填"} · ${textValue(item.category) || "未分类"}${item.featured ? " · 重点" : ""}`} filters={<><ConsoleSearchInput aria-label="搜索新闻" onChange={(event) => setQuery(event.target.value)} placeholder="搜索标题或正文" value={query}/><div className="grid grid-cols-3 gap-2"><ConsoleSelect aria-label="年份" onChange={(event) => setYear(event.target.value)} value={year}><option value="">全部年份</option>{years.map((item) => <option key={item}>{item}</option>)}</ConsoleSelect><ConsoleSelect aria-label="分类" onChange={(event) => setCategory(event.target.value)} value={category}><option value="">全部分类</option>{categories.map((item) => <option key={item}>{item}</option>)}</ConsoleSelect><ConsoleSelect aria-label="重点状态" onChange={(event) => setFeatured(event.target.value)} value={featured}><option value="">全部</option><option value="true">重点</option><option value="false">普通</option></ConsoleSelect></div></>}/>{selected ? <EditorPanel title={label(selected)} actions={<ConsoleButton onClick={() => setPendingDelete(true)} size="sm" type="button" variant="danger">删除</ConsoleButton>}><div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">{tabs.map(([key, name]) => <button className={`border-b-2 px-3 py-2 text-sm font-semibold ${tab === key ? "border-cyan-700 text-cyan-800" : "border-transparent text-slate-500"}`} key={key} onClick={() => setTab(key)} type="button">{name}</button>)}</div>{tab === "basic" ? <div className="space-y-5"><LocalizedFields label="新闻标题" value={selected.title} onChange={(title) => update({ ...selected, title })}/><LocalizedFields label="日期" value={selected.date} onChange={(date) => update({ ...selected, date })}/><LocalizedFields label="分类" value={selected.category} onChange={(category) => update({ ...selected, category })}/><div className="flex flex-wrap gap-2">{categoryPresets.map(([zh, en]) => <ConsoleButton key={zh} onClick={() => update({ ...selected, category: { zh, en } })} size="sm" type="button">{zh}</ConsoleButton>)}</div></div> : null}{tab === "copy" ? <div className="space-y-5"><LocalizedFields label="摘要" multiline value={selected.excerpt} onChange={(excerpt) => update({ ...selected, excerpt })}/><LocalizedFields label="正文" multiline value={selected.description} onChange={(description) => update({ ...selected, description })}/></div> : null}{tab === "media" ? <MediaField label="新闻封面" value={selected.image} onChange={(image) => update({ ...selected, image })}/> : null}{tab === "display" ? <div className="space-y-5"><label className="flex items-center gap-2 text-sm font-semibold"><input checked={Boolean(selected.featured)} onChange={(event) => update({ ...selected, featured: event.target.checked })} type="checkbox"/>设为重点新闻</label><LocalizedFields label="链接文字" value={asRecord(selected.link).label} onChange={(label) => update({ ...selected, link: { ...asRecord(selected.link), label } })}/><Field label="链接地址"><ConsoleInput placeholder="https://" value={String(asRecord(selected.link).href ?? "")} onChange={(event) => update({ ...selected, link: { ...asRecord(selected.link), href: event.target.value } })}/></Field><details className="rounded-lg border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-semibold">高级展示设置</summary><div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="稳定 ID"><ConsoleInput value={String(selected.id)} onChange={(event) => update({ ...selected, id: event.target.value })}/></Field><Field label="排序"><ConsoleInput type="number" value={Number(selected.sortOrder ?? selectedIndex)} onChange={(event) => update({ ...selected, sortOrder: Number(event.target.value) })}/></Field><LocalizedFields label="Badge" value={selected.badge} onChange={(badge) => update({ ...selected, badge })}/><Field label="Badge tone"><ConsoleInput value={String(selected.badgeTone ?? "cyan")} onChange={(event) => update({ ...selected, badgeTone: event.target.value })}/></Field></div></details></div> : null}</EditorPanel> : <EditorPanel title="暂无新闻"><p className="text-sm text-slate-500">新增新闻时会创建完整草稿。</p></EditorPanel>}<ConsoleConfirmDialog danger description="删除将在保存新闻库后生效。" onClose={() => setPendingDelete(false)} onConfirm={() => { commit(items.filter((_, index) => index !== selectedIndex)); setPendingDelete(false); setSelectedKey(""); }} open={pendingDelete} title="删除这条新闻？" confirmLabel="删除新闻"/></div>;
}
