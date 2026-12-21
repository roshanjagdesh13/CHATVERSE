import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { suggest, unsafePattern } from "@chatverse/shared/dist/intent";
import { EventEmitter } from "node:events";
export const events = new EventEmitter();
export function check(ok: unknown, message = "Invalid input"): asserts ok {
  if (!ok) throw new BadRequestException(message);
}
export function safe(value: unknown, max = 2000) {
  check(
    typeof value === "string" && value.trim().length && value.length <= max,
    "Check text length",
  );
  if (unsafePattern.test(value.normalize("NFKC").replace(/\p{Cf}/gu, "")))
    throw new ForbiddenException("Unsafe text or external links are disabled");
  return value.trim();
}
export { suggest };
@Injectable()
export class AiService {
  analyzeConversationContext = suggest;
}
