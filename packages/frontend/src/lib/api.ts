import axios from "axios";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:3301/api";

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    "X-Chatverse": "1",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined")
    Object.assign(config, {
      sessionRevision: localStorage.getItem("sessionRevision"),
    });
  return config;
});
let pending: Promise<string> | undefined;
if (typeof window !== "undefined") {
  localStorage.removeItem("refreshToken");
  localStorage.removeItem("accessToken");
  window.addEventListener("storage", (e) => {
    if (e.key === "user" && e.oldValue !== e.newValue) {
      location.replace(e.newValue ? "/dashboard" : "/login");
      return;
    }
    if (e.key === "sessionRevision") {
      if (!e.newValue) location.replace("/login");
      else
        window.dispatchEvent(new CustomEvent("renew", { detail: e.newValue }));
    }
  });
}
function awaitRotation(sent: string) {
  if (localStorage.sessionRevision !== sent) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("storage", receive);
      resolve();
    };
    const receive = (e: StorageEvent) => {
      if (e.key === "sessionRevision") stop();
    };
    const timer = setTimeout(stop, 1200);
    window.addEventListener("storage", receive);
  });
}
async function renew(sent: string) {
  const perform = async () => {
    const current = localStorage.getItem("sessionRevision");
    if (!current) throw Error("Signed out");
    if (sent !== current) return current;

    try {
      const { data } = await axios.post(
        API_URL + "/auth/refresh",
        {},
        {
          timeout: 15000,
          withCredentials: true,
          headers: { "X-Chatverse": "1" },
        },
      );
      if (!localStorage.sessionRevision) throw Error("Signed out");
      localStorage.setItem("sessionRevision", data.revision);
      window.dispatchEvent(new CustomEvent("renew", { detail: data.revision }));
      return data.revision as string;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        await awaitRotation(sent);
        if (
          localStorage.sessionRevision &&
          localStorage.sessionRevision !== sent
        )
          return localStorage.sessionRevision as string;
      }
      if (
        axios.isAxiosError(error) &&
        error.response?.status === 401 &&
        localStorage.getItem("sessionRevision") === sent
      ) {
        for (const key of ["sessionRevision", "refreshToken", "user"])
          localStorage.removeItem(key);
        location.replace("/login");
      }
      throw error;
    }
  };
  if (!navigator.locks) return perform();
  // A queued tab may acquire the lock before its storage event has arrived.
  const lockName = "chatverse-session";
  return navigator.locks.request(
    lockName,
    { ifAvailable: true },
    async (lock) => {
      if (lock) return perform();
      return navigator.locks.request(lockName, async () => {
        await awaitRotation(sent);
        return perform();
      });
    },
  );
}
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const req = error.config;
    if (
      error.response?.status !== 401 ||
      !req ||
      req._retry ||
      [
        "/auth/login",
        "/auth/register",
        "/auth/forgot",
        "/auth/reset",
        "/auth/change-password",
      ].includes(req.url)
    )
      throw error;
    req._retry = true;
    await (pending ??= renew(req.sessionRevision).finally(() => {
      pending = undefined;
    }));

    return api(req);
  },
);
export default api;

// Auth API
export const authApi = {
  register: (data: {
    email: string;
    username: string;
    password: string;
    displayName: string;
  }) => api.post("/auth/register", data),
  login: (data: { email: string; password: string }) =>
    api.post("/auth/login", data),
  logout: () => api.post("/auth/logout", {}),
};

// Users API
export const usersApi = {
  getMe: () => api.get("/users/me"),
  getProfile: (userId: string) => api.get(`/users/${userId}`),
  search: (query: string) =>
    api.get(`/users/search?q=${encodeURIComponent(query)}`),
  updateProfile: (data: any) => api.put("/users/me/profile", data),
};

// Friends API
export const friendsApi = {
  getFriends: () => api.get("/friends"),
  getRequests: () => api.get("/friends/requests"),
  sendRequest: (receiverId: string) =>
    api.post("/friends/requests", { receiverId }),
  acceptRequest: (requestId: string) =>
    api.post(`/friends/requests/${requestId}/accept`, {}),
  rejectRequest: (requestId: string) =>
    api.post(`/friends/requests/${requestId}/reject`, {}),
  removeFriend: (friendId: string) => api.delete(`/friends/${friendId}`),
  blockUser: (userId: string, reason?: string) =>
    api.post("/friends/block", { userId, reason }),
};

// Messages API
export const messagesApi = {
  getConversations: () => api.get("/messages/conversations"),
  getConversation: (conversationId: string) =>
    api.get(`/messages/conversations/${conversationId}`),
  createConversation: (participantIds: string[], type: string, name?: string) =>
    api.post("/messages/conversations", { participantIds, type, name }),
  getMessages: (conversationId: string, limit = 50) =>
    api.get(
      `/messages/conversations/${conversationId}/messages?limit=${limit}`,
    ),
  sendMessage: (
    conversationId: string,
    content: string,
    type = "TEXT",
    clientId?: string,
  ) =>
    api.post(`/messages/conversations/${conversationId}/messages`, {
      content,
      clientId,
      type,
    }),
  markAsRead: (conversationId: string) =>
    api.post(`/messages/conversations/${conversationId}/read`, {}),
};

// Worlds API
export const worldsApi = {
  getWorlds: () => api.get("/worlds"),
  getWorld: (worldId: string) => api.get(`/worlds/${worldId}`),
  joinWorld: (worldId: string, conversationId?: string) =>
    api.post(`/worlds/${worldId}/join`, { conversationId }),
};
