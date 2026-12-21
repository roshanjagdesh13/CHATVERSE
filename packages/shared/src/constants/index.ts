export const API_ROUTES = {
  AUTH: {
    REGISTER: "/auth/register",
    LOGIN: "/auth/login",
    LOGOUT: "/auth/logout",
    REFRESH: "/auth/refresh",
    VERIFY_EMAIL: "/auth/verify-email",
    FORGOT_PASSWORD: "/auth/forgot-password",
    RESET_PASSWORD: "/auth/reset-password",
    CHANGE_PASSWORD: "/auth/change-password",
  },
  USERS: {
    ME: "/users/me",
    PROFILE: "/users/:id",
    SEARCH: "/users/search",
    UPDATE_PROFILE: "/users/me/profile",
    UPDATE_AVATAR: "/users/me/avatar",
    STATUS: "/users/:id/status",
  },
  FRIENDS: {
    LIST: "/friends",
    REQUESTS: "/friends/requests",
    SEND_REQUEST: "/friends/requests",
    RESPOND_REQUEST: "/friends/requests/:id",
    REMOVE: "/friends/:id",
    BLOCK: "/friends/block",
    UNBLOCK: "/friends/unblock/:id",
    BLOCKED_LIST: "/friends/blocked",
  },
  MESSAGES: {
    CONVERSATIONS: "/messages/conversations",
    CONVERSATION: "/messages/conversations/:id",
    CREATE_CONVERSATION: "/messages/conversations",
    SEND: "/messages/conversations/:id/messages",
    HISTORY: "/messages/conversations/:id/messages",
    EDIT: "/messages/:id",
    DELETE: "/messages/:id",
    REACT: "/messages/:id/reactions",
  },
  WORLDS: {
    LIST: "/worlds",
    CREATE: "/worlds",
    GET: "/worlds/:id",
    JOIN: "/worlds/:id/join",
    LEAVE: "/worlds/:id/leave",
    INSTANCES: "/worlds/instances",
    INSTANCE: "/worlds/instances/:id",
  },
  GAME: {
    ACTION: "/game/action",
    COMMAND: "/game/command",
    STATE: "/game/state/:worldInstanceId",
  },
  MODERATION: {
    REPORT: "/moderation/reports",
    APPEAL: "/moderation/appeals",
    MY_RESTRICTIONS: "/moderation/restrictions/me",
  },
};

export const VALIDATION = {
  USERNAME: {
    MIN_LENGTH: 3,
    MAX_LENGTH: 20,
    PATTERN: /^[a-zA-Z0-9_-]+$/,
  },
  PASSWORD: {
    MIN_LENGTH: 8,
    MAX_LENGTH: 100,
  },
  DISPLAY_NAME: {
    MIN_LENGTH: 1,
    MAX_LENGTH: 50,
  },
  MESSAGE: {
    MAX_LENGTH: 2000,
  },
  BIO: {
    MAX_LENGTH: 500,
  },
};

export const LIMITS = {
  MAX_FRIENDS: 500,
  MAX_CONVERSATION_PARTICIPANTS: 50,
  MAX_WORLD_PARTICIPANTS: 20,
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  MAX_IMAGE_SIZE: 5 * 1024 * 1024, // 5MB
  RATE_LIMIT: {
    MESSAGES_PER_MINUTE: 30,
    FRIEND_REQUESTS_PER_HOUR: 10,
    REPORTS_PER_DAY: 20,
  },
};

export const DEFAULTS = {
  AVATAR: {
    SKIN_TONE: "#FFD1A1",
    HAIR_STYLE: "short",
    HAIR_COLOR: "#4A3728",
    CLOTHING_STYLE: "casual",
    CLOTHING_COLOR: "#4A90E2",
  },
  WORLD: {
    ENVIRONMENT: "DEFAULT",
    MAX_PARTICIPANTS: 10,
  },
};
