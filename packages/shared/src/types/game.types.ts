export interface GameAction {
  id: string;
  worldInstanceId: string;
  userId: string;
  actionType: GameActionType;
  parameters: Record<string, any>;
  timestamp: Date;
}

export enum GameActionType {
  MOVE = "MOVE",
  JUMP = "JUMP",
  KICK = "KICK",
  INTERACT = "INTERACT",
  SIT = "SIT",
  WAVE = "WAVE",
  DANCE = "DANCE",
  EMOTE = "EMOTE",
}

export interface MoveAction {
  direction: Direction;
  speed: number;
}

export enum Direction {
  FORWARD = "FORWARD",
  BACKWARD = "BACKWARD",
  LEFT = "LEFT",
  RIGHT = "RIGHT",
  UP = "UP",
  DOWN = "DOWN",
}

export interface InteractAction {
  objectId: string;
  interactionType: InteractionType;
}

export enum InteractionType {
  USE = "USE",
  PICKUP = "PICKUP",
  DROP = "DROP",
  OPEN = "OPEN",
  CLOSE = "CLOSE",
  SIT_ON = "SIT_ON",
}

export interface KickAction {
  force: number;
  direction: Vector3;
}

import { Vector3 } from "./world.types";

export interface NaturalLanguageCommand {
  text: string;
  conversationId?: string;
  worldInstanceId?: string;
}

export interface ParsedCommand {
  intent: CommandIntent;
  action: GameActionType;
  parameters: Record<string, any>;
  confidence: number;
}

export enum CommandIntent {
  MOVE_CHARACTER = "MOVE_CHARACTER",
  PERFORM_ACTION = "PERFORM_ACTION",
  INTERACT_OBJECT = "INTERACT_OBJECT",
  CHANGE_ENVIRONMENT = "CHANGE_ENVIRONMENT",
  START_GAME = "START_GAME",
  UNKNOWN = "UNKNOWN",
}
