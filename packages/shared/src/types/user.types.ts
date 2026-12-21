export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  isOnline: boolean;
  lastSeen: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile extends User {
  friendsCount: number;
  isFriend: boolean;
  isPending: boolean;
  isBlocked: boolean;
}

export interface UserSearchResult {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  isOnline: boolean;
}

export interface UserStatus {
  userId: string;
  isOnline: boolean;
  lastSeen: Date;
  currentWorldId?: string;
}

export interface AvatarCustomization {
  userId: string;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  clothingStyle: string;
  clothingColor: string;
  accessories: string[];
}

export enum OnlineStatus {
  ONLINE = "ONLINE",
  OFFLINE = "OFFLINE",
  AWAY = "AWAY",
  DO_NOT_DISTURB = "DO_NOT_DISTURB",
}
