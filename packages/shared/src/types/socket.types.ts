// WebSocket event types for real-time communication

export enum SocketEvent {
  // Connection events
  CONNECT = "connect",
  DISCONNECT = "disconnect",
  ERROR = "error",

  // Authentication
  AUTHENTICATE = "authenticate",
  AUTHENTICATED = "authenticated",

  // User presence
  USER_ONLINE = "user:online",
  USER_OFFLINE = "user:offline",
  USER_STATUS_CHANGE = "user:status_change",

  // Messaging
  MESSAGE_SEND = "message:send",
  MESSAGE_RECEIVED = "message:received",
  MESSAGE_EDIT = "message:edit",
  MESSAGE_DELETE = "message:delete",
  MESSAGE_REACTION = "message:reaction",
  MESSAGE_READ = "message:read",
  TYPING_START = "typing:start",
  TYPING_STOP = "typing:stop",

  // Conversations
  CONVERSATION_JOIN = "conversation:join",
  CONVERSATION_LEAVE = "conversation:leave",
  CONVERSATION_UPDATE = "conversation:update",

  // World/Room events
  WORLD_JOIN = "world:join",
  WORLD_LEAVE = "world:leave",
  WORLD_STATE_UPDATE = "world:state_update",
  WORLD_ENVIRONMENT_CHANGE = "world:environment_change",
  WORLD_PARTICIPANT_JOIN = "world:participant_join",
  WORLD_PARTICIPANT_LEAVE = "world:participant_leave",

  // Player actions
  PLAYER_MOVE = "player:move",
  PLAYER_ACTION = "player:action",
  PLAYER_POSITION_UPDATE = "player:position_update",
  PLAYER_ANIMATION = "player:animation",

  // Game events
  GAME_START = "game:start",
  GAME_END = "game:end",
  GAME_STATE_UPDATE = "game:state_update",
  GAME_SCORE_UPDATE = "game:score_update",
  BALL_POSITION_UPDATE = "ball:position_update",
  OBJECT_INTERACTION = "object:interaction",

  // Friend events
  FRIEND_REQUEST_RECEIVED = "friend:request_received",
  FRIEND_REQUEST_ACCEPTED = "friend:request_accepted",
  FRIEND_REQUEST_REJECTED = "friend:request_rejected",
  FRIEND_ONLINE = "friend:online",
  FRIEND_OFFLINE = "friend:offline",

  // Notification events
  NOTIFICATION_RECEIVED = "notification:received",

  // Voice events
  VOICE_CALL_INITIATED = "voice:call_initiated",
  VOICE_CALL_ANSWERED = "voice:call_answered",
  VOICE_CALL_ENDED = "voice:call_ended",
  VOICE_SIGNAL = "voice:signal",
}

export interface SocketAuthPayload {
  token: string;
}

export interface MessageSocketPayload {
  conversationId: string;
  content: string;
  type: string;
  attachments?: any[];
}

export interface TypingSocketPayload {
  conversationId: string;
}

export interface WorldJoinPayload {
  worldInstanceId: string;
  conversationId?: string;
}

export interface PlayerMovePayload {
  worldInstanceId: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
}

export interface PlayerActionPayload {
  worldInstanceId: string;
  actionType: string;
  parameters: Record<string, any>;
}

export interface GameStateUpdatePayload {
  worldInstanceId: string;
  gameState: any;
}
