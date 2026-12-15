ALTER TABLE lab_asset_usage_requests
  ADD COLUMN IF NOT EXISTS returned_at timestamptz,
  ADD COLUMN IF NOT EXISTS returned_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS return_note text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_lab_asset_usage_requests_asset_approved
  ON lab_asset_usage_requests(asset_id, created_at DESC)
  WHERE status = 'approved' AND returned_at IS NULL;

CREATE TABLE IF NOT EXISTS lab_asset_maintenance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id bigint NOT NULL REFERENCES lab_assets(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed')),
  maintainer_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  maintainer_name text NOT NULL DEFAULT '',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  fault_description text NOT NULL DEFAULT '',
  resolution_note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lab_asset_maintenance_dates_check CHECK (ended_at IS NULL OR ended_at >= started_at),
  CONSTRAINT lab_asset_maintenance_status_end_check CHECK ((status = 'completed') = (ended_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_lab_asset_maintenance_asset_started
  ON lab_asset_maintenance_records(asset_id, started_at DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lab_asset_maintenance_open
  ON lab_asset_maintenance_records(asset_id)
  WHERE status = 'open';

CREATE TABLE IF NOT EXISTS lab_asset_maintenance_attachments (
  record_id uuid NOT NULL REFERENCES lab_asset_maintenance_records(id) ON DELETE CASCADE,
  media_asset_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, media_asset_id)
);

CREATE INDEX IF NOT EXISTS idx_lab_asset_maintenance_attachments_media
  ON lab_asset_maintenance_attachments(media_asset_id);

CREATE OR REPLACE FUNCTION rnav_media_reference_count(media_id uuid) RETURNS bigint
LANGUAGE sql STABLE AS $$
  SELECT COALESCE((
    SELECT
      (SELECT count(*) FROM storage_migration_journal WHERE storage_migration_journal.media_id=m.id)
      + (SELECT count(*) FROM user_profiles WHERE avatar_asset_id=m.id OR rnav_media_refers(m, personal_links::text))
      + (SELECT count(*) FROM research_items WHERE image_asset_id=m.id OR pdf_asset_id=m.id
        OR rnav_media_refers(m, image_src) OR rnav_media_refers(m, pdf_src))
      + (SELECT count(*) FROM research_item_links WHERE rnav_media_refers(m, href))
      + (SELECT count(*) FROM news_items WHERE image_asset_id=m.id OR rnav_media_refers(m, image_src) OR rnav_media_refers(m, link_href))
      + (SELECT count(*) FROM facility_items WHERE image_asset_id=m.id OR rnav_media_refers(m, image_src))
      + (SELECT count(*) FROM lab_asset_public_profiles WHERE image_asset_id=m.id)
      + (SELECT count(*) FROM lab_platform_public_profiles WHERE image_asset_id=m.id)
      + (SELECT count(*) FROM lab_asset_maintenance_attachments WHERE media_asset_id=m.id)
      + (SELECT count(*) FROM procurement_catalog_items WHERE image_asset_id=m.id)
      + (SELECT count(*) FROM team_members WHERE image_asset_id=m.id OR rnav_media_refers(m, image_src))
      + (SELECT count(*) FROM team_member_links WHERE rnav_media_refers(m, href))
      + (SELECT count(*) FROM contact_primary_channels WHERE rnav_media_refers(m, href))
      + (SELECT count(*) FROM contact_social_links WHERE rnav_media_refers(m, href))
      + (SELECT count(*) FROM page_content WHERE rnav_media_refers(m, content_json::text))
    FROM media_assets m WHERE m.id=$1
  ), 0)
$$;

DROP TRIGGER IF EXISTS media_validate ON lab_asset_maintenance_attachments;
CREATE TRIGGER media_validate
  BEFORE INSERT OR UPDATE ON lab_asset_maintenance_attachments
  FOR EACH ROW EXECUTE FUNCTION rnav_manage_media_references('media_asset_id');

DROP TRIGGER IF EXISTS media_retire ON lab_asset_maintenance_attachments;
CREATE CONSTRAINT TRIGGER media_retire
  AFTER UPDATE OR DELETE ON lab_asset_maintenance_attachments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION rnav_manage_media_references('media_asset_id');

CREATE INDEX IF NOT EXISTS idx_audit_logs_target_created
  ON audit_logs(target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_asset_code_created
  ON audit_logs((detail->>'assetCode'), created_at DESC)
  WHERE detail ? 'assetCode';
