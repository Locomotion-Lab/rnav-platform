import type { AuthorReviewResponse } from "@/lib/api-contract";

type Evidence = AuthorReviewResponse["evidence"];
type Paper = {
  id?: string;
  title?: { en?: string };
  facultyConfirmed?: boolean;
  authors?: { name?: { en?: string }; memberUserId?: string | null }[];
};

export function featuredPaperIds(home: { featuredResearchIds?: string[]; featuredPublicationId?: string }) {
  return home.featuredResearchIds?.length ? home.featuredResearchIds :
    home.featuredPublicationId ? [home.featuredPublicationId] : [];
}

export function reviewDrafts<T extends Paper>(papers: T[], evidence: Evidence) {
  const byPaper = new Map<string, Evidence>();
  for (const row of evidence) {
    const rows = byPaper.get(row.paperId) ?? [];
    rows.push(row);
    byPaper.set(row.paperId, rows);
  }
  return papers.map((paper) => {
    const rows = paper.id && byPaper.get(paper.id);
    if (paper.facultyConfirmed || !rows || !paper.authors) return paper;
    const authors = [...paper.authors];
    const positions = new Set<number>();
    for (const row of rows) {
      const author = authors[row.position];
      if (row.title !== paper.title?.en || author?.name?.en !== row.authorName ||
          positions.has(row.position) || (author.memberUserId && author.memberUserId !== row.userId) ||
          authors.some((other, i) => i !== row.position &&
            (other.memberUserId === row.userId || other.name?.en === row.authorName))) return paper;
      positions.add(row.position);
      authors[row.position] = { ...author, memberUserId: row.userId };
    }
    return { ...paper, authors, facultyConfirmed: true };
  });
}

// Name variants are suggestions only, including when just one person matches.
export function nameKeys(value = "") {
  const words = value.normalize("NFKC").toLowerCase().trim().split(/[\s,，-]+/).filter(Boolean);
  if (words.length === 0) return [];
  const keys = [words.join("")];
  if (words.length === 2) keys.push(words[1] + words[0]);
  return keys;
}
