import { AppError } from "@/lib/errors";

export { AppError, UnauthorizedError, NotFoundError, ValidationError } from "@/lib/errors";

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super("FORBIDDEN", message);
  }
}

export class MarketClosedError extends AppError {
  constructor(message = "Market is not open") {
    super("MARKET_CLOSED", message);
  }
}

export class InsufficientFundsError extends AppError {
  constructor(message = "Insufficient funds") {
    super("INSUFFICIENT_FUNDS", message);
  }
}

export class BonusCooldownError extends AppError {
  constructor(message = "Bonus cooldown active") {
    super("BONUS_COOLDOWN", message);
  }
}

export class InvalidMarketTypeError extends AppError {
  constructor(message = "Invalid market type") {
    super("INVALID_MARKET_TYPE", message);
  }
}

export class MarketAlreadyResolvedError extends AppError {
  constructor(message = "Market already resolved") {
    super("MARKET_ALREADY_RESOLVED", message);
  }
}
