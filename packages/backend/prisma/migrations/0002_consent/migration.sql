ALTER TABLE "users" ADD COLUMN "allowInvites" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "conversation_members" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "conversation_members" ADD COLUMN "invitedBy" TEXT;
ALTER TABLE "messages" ADD COLUMN "clientId" TEXT;
CREATE UNIQUE INDEX "messages_senderId_clientId_key" ON "messages"("senderId","clientId");
CREATE INDEX "conversation_members_userId_status_idx" ON "conversation_members"("userId","status");
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId","createdAt");
UPDATE conversation_members AS m SET status='PAUSED',unreadCount=0 WHERE
EXISTS (SELECT 1 FROM conversations c WHERE c.id=m.conversationId AND c.type='GROUP')
AND EXISTS (SELECT 1 FROM blocked_users b JOIN conversation_members other ON other.userId=b.blockedUserId WHERE b.userId=m.userId AND other.conversationId=m.conversationId);
