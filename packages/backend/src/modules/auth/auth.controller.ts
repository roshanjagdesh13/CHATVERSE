import {
  cookie,
  refreshCookie,
  sessionResponse,
  clearSession,
} from "./browser-session";
import { Res } from "@nestjs/common";
import {
  Get,
  Controller,
  Post,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";

@Controller("auth")
export class AuthController {
  constructor(private authService: AuthService) {}

  @UseGuards(JwtAuthGuard)
  @Get("sessions")
  sessions(@Request() req) {
    return this.authService.sessions(req.user.id, req.user.sessionId);
  }
  @UseGuards(JwtAuthGuard)
  @Post("security")
  async secure(@Request() req, @Res({ passthrough: true }) res) {
    const result = await this.authService.secure(
      req.user.id,
      req.user.sessionId,
      req.body,
    );
    if (req.body.action === "close") clearSession(res);
    return result;
  }
  @Post("register")
  async register(
    @Request() req,
    @Res({ passthrough: true }) res,
    @Body()
    body: {
      adult: boolean;
      email: string;
      username: string;
      password: string;
      displayName: string;
    },
  ) {
    return sessionResponse(
      req,
      res,
      await this.authService.register(req.headers["user-agent"], body),
    );
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(@Request() req, @Res({ passthrough: true }) res) {
    return sessionResponse(
      req,
      res,
      await this.authService.login(
        req.body.email,
        req.body.password,
        req.body.code,
        req.headers["user-agent"],
        req.body.adult,
      ),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout")
  @HttpCode(HttpStatus.OK)
  async logout(@Request() req, @Res({ passthrough: true }) res) {
    const result = await this.authService.logout(
      req.user.id,
      req.user.sessionId,
    );
    clearSession(res);
    return result;
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Request() req,
    @Res({ passthrough: true }) res,
    @Body("refreshToken") refreshToken: string,
  ) {
    return sessionResponse(
      req,
      res,
      await this.authService.refreshTokens(
        req.headers.origin
          ? cookie(req.headers.cookie, refreshCookie)
          : refreshToken,
      ),
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post("change-password")
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @Res({ passthrough: true }) res,
    @Request() req,
    @Body() body: { currentPassword: string; newPassword: string },
  ) {
    const result = await this.authService.changePassword(
      req.user.id,
      body.currentPassword,
      body.newPassword,
    );
    clearSession(res);
    return result;
  }

  @Post("forgot")
  forgot(@Body("email") email: string) {
    if (process.env.CHATVERSE_PUBLIC === "1") {
      void this.authService
        .sendCode(email)
        .catch(() => console.warn("Recovery request failed"));
      return { message: "If eligible, check your inbox for the code." };
    }
    return this.authService.sendCode(email);
  }
  @Post("reset")
  reset(@Body() body: { token: string; password: string }) {
    return this.authService.reset(body.token, body.password);
  }
  @UseGuards(JwtAuthGuard)
  @Post("verification")
  verify(@Request() req) {
    return this.authService.sendCode(req.user.email, true);
  }
  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body("token") token: string) {
    return this.authService.verifyEmail(token);
  }
}
