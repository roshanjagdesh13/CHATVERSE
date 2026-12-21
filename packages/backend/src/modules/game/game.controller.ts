import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { GameService } from "./game.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("game")
@UseGuards(JwtAuthGuard)
export class GameController {
  constructor(private gameService: GameService) {}

  @Post("action")
  async handleGameAction(@Request() req, @Body() action: any) {
    return this.gameService.validateAndExecuteAction(action, req.user.id);
  }

  @Post("command")
  async handleNaturalLanguageCommand(
    @Request() req,
    @Body() body: { text: string; worldInstanceId: string },
  ) {
    return this.gameService.parseNaturalLanguageCommand(
      body.text,
      req.user.id,
      body.worldInstanceId,
    );
  }

  @Get("state/:worldInstanceId")
  async getGameState(
    @Request() req,
    @Param("worldInstanceId") worldInstanceId: string,
  ) {
    return this.gameService.getGameState(worldInstanceId, req.user.id);
  }
}
