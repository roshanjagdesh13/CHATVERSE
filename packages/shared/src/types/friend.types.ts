export interface Friend {
  id: string;
  userId: string;
  friendId: string;
  friend: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    isOnline: boolean;
    lastSeen: Date;
  };
  createdAt: Date;
}

export interface FriendRequest {
  id: string;
  senderId: string;
  receiverId: string;
  status: FriendRequestStatus;
  sender: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
  };
  receiver: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export enum FriendRequestStatus {
  PENDING = "PENDING",
  ACCEPTED = "ACCEPTED",
  REJECTED = "REJECTED",
  CANCELLED = "CANCELLED",
}

export interface BlockedUser {
  id: string;
  userId: string;
  blockedUserId: string;
  blockedUser: {
    id: string;
    username: string;
    displayName: string;
  };
  reason?: string;
  createdAt: Date;
}

export interface SendFriendRequestDto {
  receiverId: string;
}

export interface RespondToFriendRequestDto {
  requestId: string;
  accept: boolean;
}

export interface BlockUserDto {
  userId: string;
  reason?: string;
}
