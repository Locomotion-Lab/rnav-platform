CREATE TABLE assistant_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  revision integer NOT NULL DEFAULT 1,
  requires_assets boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_conversations_owner ON assistant_conversations(owner_id, updated_at DESC);
CREATE TABLE assistant_turns (
  conversation_id uuid NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  question text NOT NULL,
  answer jsonb NOT NULL,
  PRIMARY KEY (conversation_id, revision)
);
