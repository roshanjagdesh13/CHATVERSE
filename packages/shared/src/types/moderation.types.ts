export interface Report {
  id: string;
  reporterId: string;
  reportedUserId?: string;
  reportedContentId?: string;
  reportedContentType: ReportContentType;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  reviewerId?: string;
  reviewNotes?: string;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt?: Date;
}

export enum ReportContentType {
  USER = "USER",
  MESSAGE = "MESSAGE",
  IMAGE = "IMAGE",
  VIDEO = "VIDEO",
  PROFILE = "PROFILE",
  BEHAVIOR = "BEHAVIOR",
}

export enum ReportReason {
  HARASSMENT = "HARASSMENT",
  HATE_SPEECH = "HATE_SPEECH",
  SEXUAL_CONTENT = "SEXUAL_CONTENT",
  VIOLENCE = "VIOLENCE",
  SPAM = "SPAM",
  IMPERSONATION = "IMPERSONATION",
  ILLEGAL_ACTIVITY = "ILLEGAL_ACTIVITY",
  CHILD_SAFETY = "CHILD_SAFETY",
  OTHER = "OTHER",
}

export enum ReportStatus {
  PENDING = "PENDING",
  UNDER_REVIEW = "UNDER_REVIEW",
  RESOLVED = "RESOLVED",
  DISMISSED = "DISMISSED",
}

export interface AccountRestriction {
  id: string;
  userId: string;
  restrictionType: RestrictionType;
  reason: string;
  severity: ModerationSeverity;
  expiresAt?: Date;
  isPermanent: boolean;
  issuedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

export enum RestrictionType {
  WARNING = "WARNING",
  MESSAGE_RESTRICTION = "MESSAGE_RESTRICTION",
  WORLD_ACCESS_RESTRICTION = "WORLD_ACCESS_RESTRICTION",
  TEMPORARY_SUSPENSION = "TEMPORARY_SUSPENSION",
  PERMANENT_SUSPENSION = "PERMANENT_SUSPENSION",
}

export enum ModerationSeverity {
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
  CRITICAL = "CRITICAL",
}

export interface Appeal {
  id: string;
  userId: string;
  restrictionId: string;
  reason: string;
  status: AppealStatus;
  reviewerId?: string;
  reviewNotes?: string;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt?: Date;
}

export enum AppealStatus {
  PENDING = "PENDING",
  UNDER_REVIEW = "UNDER_REVIEW",
  APPROVED = "APPROVED",
  DENIED = "DENIED",
}

export interface CreateReportDto {
  reportedUserId?: string;
  reportedContentId?: string;
  reportedContentType: ReportContentType;
  reason: ReportReason;
  description?: string;
}

export interface CreateAppealDto {
  restrictionId: string;
  reason: string;
}
