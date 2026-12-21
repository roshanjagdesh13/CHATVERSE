import { cookie, accessCookie } from "../browser-session";
import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { ConfigService } from "@nestjs/config";
import { AuthService } from "../auth.service";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private authService: AuthService,
  ) {
    super({
      passReqToCallback: true,
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req) => cookie(req.headers.cookie, accessCookie) || null,
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get("JWT_SECRET"),
    });
  }

  async validate(req: any, payload: any) {
    const user = await this.authService.validateJwtPayload(payload);
    if (!user) {
      throw new UnauthorizedException();
    }
    if (
      !/^\/api\/(auth\/|moderation\/(appeals|restrictions\/me)$|users\/me$)/.test(
        req.path,
      ) &&
      (user.access !== "active" || (await this.authService.suspended(user.id)))
    )
      throw new ForbiddenException(
        user.access !== "active"
          ? "Open Security to complete account verification."
          : "Account suspended. Open Security to appeal.",
      );
    return Object.defineProperty(user, "sessionId", { value: payload.sid });
  }
}
