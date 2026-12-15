// These are review suggestions. Only a site editor can confirm and save the draft.
export const facultyEvidenceSql = `
  SELECT r.id AS "paperId", r.title_en AS title, m.user_id AS "userId",
         m.author_position AS position, a.name_en AS "authorName"
  FROM scholarly_works w
  JOIN research_items r ON r.id=w.research_item_id
  JOIN scholarly_work_members m ON m.work_id=w.id
  JOIN users u ON u.id=m.user_id AND u.account_kind='person'
  JOIN user_profiles p ON p.user_id=u.id AND p.member_role='teacher'
  JOIN member_scholarly_profiles s ON s.user_id=u.id AND s.identity_status='verified'
  JOIN research_item_authors a ON a.research_item_id=r.id AND a.sort_order=m.author_position
  CROSS JOIN LATERAL (SELECT w.source_snapshot->'normalized'->'authors'->m.author_position AS author) src
  WHERE w.source_type='openalex' AND w.decision='accepted'
    AND m.matched_by='openalex_author_id' AND m.confidence=1 AND m.author_position>=0
    AND nullif(s.openalex_author_id,'')=src.author->>'openalexAuthorId'
    AND nullif(r.title_en,'')=w.source_snapshot->'normalized'->>'title'
    AND nullif(a.name_en,'')=src.author->>'displayName'
    AND (a.member_user_id IS NULL OR a.member_user_id=m.user_id)
  ORDER BY r.id,m.author_position`;
