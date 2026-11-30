export const GLOSSARY = {
  playMoney:
    "Play money isn't real dollars. You can't buy it or cash it out. It's only for playing along.",
  orderBook:
    "The list of offers from players to buy or sell shares. You trade by matching someone else's offer.",
  bid: "The highest price someone is offering to pay for a share right now, in cents. A bid of 42 means about a 42% chance.",
  ask: "The lowest price someone is asking for a share right now, in cents.",
  pricePerShare:
    "What one share costs, in cents. A share pays $1.00 if you are right and nothing if you are wrong, so 42 cents means about a 42% chance.",
  shares:
    "How many shares you want to buy or sell. Each share pays $1.00 if its answer turns out right.",
  pool: "All bets go into a YES pot and a NO pot. When the question is settled, the winners split the whole pot in proportion to what each person put in.",
  accuracyScore:
    "How close the forecasts were to what really happened. 100% is perfect. Always guessing 50/50 would score 75%.",
  averageMiss:
    "On average, how many incidents the forecast was off by. Lower is better.",
  hitRate:
    "How often a forecast said incidents were expected and at least one was really reported.",
  calibration:
    "Does 30% really mean 30%? When we said something had a 30% chance, did it happen about 30% of the time?",
  forecastWindow:
    "The stretch of time a forecast covers. A 4-hour forecast starts at 12 AM, 4 AM, 8 AM, 12 PM, 4 PM and 8 PM Toronto time, and a 24-hour forecast starts at midnight.",
  forecastConfidence:
    "How closely this forecast agrees with the recent weekly average for this incident type and city. Higher means the model and recent history agree.",
} as const;

export type GlossaryTerm = keyof typeof GLOSSARY;
