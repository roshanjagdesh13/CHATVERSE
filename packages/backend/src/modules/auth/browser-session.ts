import type { Request, Response, CookieOptions } from "express";
import { randomUUID } from "node:crypto";
export function cookie(header: string | undefined, name: string) {
  const prefix = name + "=";
  return header
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(prefix))
    ?.slice(prefix.length);
}
export const accessCookie = "cv2_access",
  refreshCookie = "cv2_refresh";
const options = (path: string): CookieOptions => ({
  httpOnly: true,
  sameSite: "strict",
  secure:
    process.env.NODE_ENV === "production" &&
    !(
      process.env.CHATVERSE_LOCAL_HTTP === "1" &&
      process.env.HOST === "127.0.0.1" &&
      process.env.CHATVERSE_PUBLIC !== "1"
    ),
  path,
});
export function sessionResponse(
  req: Request,
  res: Response,
  tokens: { accessToken: string; refreshToken: string; user?: unknown },
) {
  if (!req.headers.origin) return tokens;
  res.cookie(accessCookie, tokens.accessToken, {
    ...options("/"),
    maxAge: 900000,
  });
  res.cookie(refreshCookie, tokens.refreshToken, {
    ...options("/api/auth"),
    maxAge: 2592000000,
  });
  return { user: tokens.user, revision: randomUUID() };
}
export function clearSession(res: Response) {
  res.clearCookie(accessCookie, options("/"));
  res.clearCookie(refreshCookie, options("/api/auth"));
}
