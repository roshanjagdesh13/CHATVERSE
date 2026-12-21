import { Injectable } from "@nestjs/common";
import { Arena } from "./arena";
import { check, events } from "../ai/ai.service";
@Injectable()
export class GameService {
  rooms = new Map<string, Arena>();
  getGameState(id: string, user: string) {
    const arena = this.rooms.get(id);
    check(arena?.players.has(user), "Join the world first");
    return arena.snapshot();
  }
  validateAndExecuteAction(action: any, user: string) {
    return this.parseNaturalLanguageCommand(
      action.actionType,
      user,
      action.worldInstanceId,
    );
  }
  parseNaturalLanguageCommand(text: string, user: string, id: string) {
    this.getGameState(id, user);
    this.rooms.get(id).command(user, text);
    events.emit("room:changed", id);
    return this.getGameState(id, user);
  }
}
