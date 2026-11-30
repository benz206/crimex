const MESSAGES: Record<string, string> = {
  UNAUTHORIZED: "Please sign in to continue.",
  FORBIDDEN: "You don't have permission to do that.",
  NOT_FOUND: "We couldn't find what you were looking for.",
  ORDER_NOT_FOUND: "We couldn't find that order.",
  VALIDATION: "Something you entered doesn't look right. Check it and try again.",
  INVALID_MARKET_TYPE: "That type of market isn't supported.",
  MARKET_CLOSED: "This market isn't open for bets or trades right now.",
  MARKET_ALREADY_RESOLVED: "This market has already been settled.",
  INSUFFICIENT_FUNDS: "You don't have enough play money for that.",
  BONUS_COOLDOWN: "You've already claimed your daily bonus. Try again in 24 hours.",
  DAILY_FUND_CAP_EXCEEDED: "You've hit today's limit for adding play money. Try again tomorrow.",
  AMOUNT_EXCEEDS_PER_CALL_CAP: "That's more play money than you can add at once. Try a smaller amount.",
  INVALID_AMOUNT: "Enter an amount greater than zero.",
  INVALID_PRICE: "Price per share must be between 0 and 100 cents.",
  INVALID_QTY: "Number of shares must be at least 1.",
  INVALID_OUTCOME: "Choose YES or NO.",
  INVALID_SIDE: "Choose whether to buy or sell.",
  INVALID_TITLE: "Give the market a title.",
  DUPLICATE_SUBMISSION: "We already got that a moment ago. Refresh to see it before trying again.",
  INTERNAL: "Something went wrong on our end. Please try again in a moment.",
};

export function userMessage(code: string): string {
  return MESSAGES[code] ?? MESSAGES.INTERNAL!;
}
