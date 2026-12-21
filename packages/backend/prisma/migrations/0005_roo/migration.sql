-- No existing conversation is converted or shared with Roo.
ALTER TABLE users ADD COLUMN adultConfirmedAt DATETIME;
ALTER TABLE conversations ADD COLUMN rooOwnerId TEXT;
CREATE UNIQUE INDEX conversations_rooOwnerId_key ON conversations(rooOwnerId);
ALTER TABLE conversations ADD COLUMN rooLevel TEXT NOT NULL DEFAULT 'intermediate';
ALTER TABLE conversations ADD COLUMN rooMode TEXT;
ALTER TABLE conversations ADD COLUMN rooMuted BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN rooEnded BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN matchGame TEXT;
