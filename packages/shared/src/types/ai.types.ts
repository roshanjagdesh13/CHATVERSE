export interface ConversationContext {
  conversationId: string;
  messages: ContextMessage[];
  currentEnvironment: string;
  participants: string[];
}

export interface ContextMessage {
  id: string;
  senderId: string;
  content: string;
  timestamp: Date;
}

export interface SceneAnalysis {
  suggestedEnvironment: string;
  confidence: number;
  reasoning: string;
  detectedTopics: string[];
  detectedActivities: string[];
  detectedLocations: string[];
  shouldTransition: boolean;
}

export interface EnvironmentTransition {
  from: string;
  to: string;
  reason: string;
  timestamp: Date;
}

export interface ModerationResult {
  contentId: string;
  contentType: ModerationContentType;
  isSafe: boolean;
  violations: ModerationViolation[];
  severity: ModerationSeverity;
  action: ModerationAction;
  reasoning: string;
}

export enum ModerationContentType {
  TEXT = "TEXT",
  IMAGE = "IMAGE",
  VIDEO = "VIDEO",
  AUDIO = "AUDIO",
  USERNAME = "USERNAME",
  PROFILE_PICTURE = "PROFILE_PICTURE",
  GAME_COMMAND = "GAME_COMMAND",
}

export interface ModerationViolation {
  category: ViolationCategory;
  severity: ModerationSeverity;
  description: string;
}

export enum ViolationCategory {
  SEXUAL_CONTENT = "SEXUAL_CONTENT",
  CHILD_SAFETY = "CHILD_SAFETY",
  VIOLENCE = "VIOLENCE",
  HATE_SPEECH = "HATE_SPEECH",
  HARASSMENT = "HARASSMENT",
  ILLEGAL_ACTIVITY = "ILLEGAL_ACTIVITY",
  SPAM = "SPAM",
  MALICIOUS_CONTENT = "MALICIOUS_CONTENT",
}

import { ModerationSeverity } from "./moderation.types";

export enum ModerationAction {
  ALLOW = "ALLOW",
  WARN = "WARN",
  BLOCK = "BLOCK",
  FLAG_FOR_REVIEW = "FLAG_FOR_REVIEW",
  RESTRICT_ACCOUNT = "RESTRICT_ACCOUNT",
  SUSPEND_ACCOUNT = "SUSPEND_ACCOUNT",
}
