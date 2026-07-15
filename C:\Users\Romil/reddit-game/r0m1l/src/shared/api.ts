export type DailyStateResponse = {
  type: 'daily-state';
  postId: string;
  username: string;
  day: string;
  seed: number;
  operationName: string;
  briefing: string;
  personalBest: number;
  communityScore: number;
  communityGoal: number;
  communityLevel: number;
  runs: number;
  featuredCallsign: string;
};

export type ScoreResponse = {
  type: 'score';
  postId: string;
  day: string;
  score: number;
  personalBest: number;
  communityScore: number;
  communityGoal: number;
  communityLevel: number;
  runs: number;
  featuredCallsign: string;
};
