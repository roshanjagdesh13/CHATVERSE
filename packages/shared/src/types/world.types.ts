export interface World {
  id: string;
  name: string;
  type: WorldType;
  description: string;
  thumbnailUrl?: string;
  maxParticipants: number;
  isPublic: boolean;
  environment: EnvironmentType;
  createdAt: Date;
}

export enum WorldType {
  CONVERSATION = "CONVERSATION",
  GAME = "GAME",
  SOCIAL = "SOCIAL",
  CUSTOM = "CUSTOM",
}

export enum EnvironmentType {
  HOUSE = "HOUSE",
  SCHOOL = "SCHOOL",
  FOOTBALL_STADIUM = "FOOTBALL_STADIUM",
  CINEMA = "CINEMA",
  AIRPORT = "AIRPORT",
  AIRPLANE = "AIRPLANE",
  CRUISE_SHIP = "CRUISE_SHIP",
  BEACH = "BEACH",
  WATER_PARK = "WATER_PARK",
  RESTAURANT = "RESTAURANT",
  SHOPPING_MALL = "SHOPPING_MALL",
  OFFICE = "OFFICE",
  GARDEN = "GARDEN",
  CITY_STREET = "CITY_STREET",
  GAMING_ARENA = "GAMING_ARENA",
  DEFAULT = "DEFAULT",
}

export interface WorldInstance {
  id: string;
  worldId: string;
  conversationId?: string;
  environment: EnvironmentType;
  participants: WorldParticipant[];
  state: WorldState;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorldParticipant {
  userId: string;
  username: string;
  displayName: string;
  position: Vector3;
  rotation: Vector3;
  avatarState: AvatarState;
  isHost: boolean;
  joinedAt: Date;
}

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface AvatarState {
  animation: AnimationType;
  expression: ExpressionType;
  velocity: Vector3;
}

export enum AnimationType {
  IDLE = "IDLE",
  WALK = "WALK",
  RUN = "RUN",
  JUMP = "JUMP",
  WAVE = "WAVE",
  DANCE = "DANCE",
  SIT = "SIT",
  KICK = "KICK",
  CELEBRATE = "CELEBRATE",
}

export enum ExpressionType {
  NEUTRAL = "NEUTRAL",
  HAPPY = "HAPPY",
  SAD = "SAD",
  EXCITED = "EXCITED",
  SURPRISED = "SURPRISED",
  ANGRY = "ANGRY",
}

export interface WorldState {
  objects: WorldObject[];
  gameState?: GameState;
}

export interface WorldObject {
  id: string;
  type: string;
  position: Vector3;
  rotation: Vector3;
  scale: Vector3;
  properties: Record<string, any>;
}

export interface GameState {
  gameType: GameType;
  isActive: boolean;
  score?: Record<string, number>;
  timer?: number;
  ballPosition?: Vector3;
  ballVelocity?: Vector3;
}

export enum GameType {
  FOOTBALL = "FOOTBALL",
  NONE = "NONE",
}
