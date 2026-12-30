/**
 * The two one-time hints, each beside the action it explains. The ids are the old tutorial's, so
 * someone who already saw one of these there doesn't see it again.
 */
export const HINTS = {
  "today.howto": "Tap an exercise for setup and form tips.",
  "run.set": "Adjust the numbers to match what you did.",
} as const;

export type HintId = keyof typeof HINTS;
