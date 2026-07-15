import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type { DailyStateResponse, ScoreResponse } from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type ScoreRequest = {
  score?: unknown;
  callsign?: unknown;
};

const OPERATIONS = [
  {
    name: 'Operation Blackout Key',
    briefing: 'A power-grid contractor is seeing suspicious login bursts and encrypted outbound traffic.',
  },
  {
    name: 'Operation Silent Harbor',
    briefing: 'A port authority ticket system is leaking strange attachments and repeated failed admin logins.',
  },
  {
    name: 'Operation Glass Firewall',
    briefing: 'A hospital network has signs of phishing, exposed storage, and lateral movement.',
  },
  {
    name: 'Operation Red Canary',
    briefing: 'A satellite vendor reports impossible travel, beaconing endpoints, and forged invoices.',
  },
  {
    name: 'Operation Zero Signal',
    briefing: 'A city emergency app is under pressure from credential stuffing and fake update packages.',
  },
];

const DEFAULT_OPERATION = OPERATIONS[0] ?? {
  name: 'Operation Blackout Key',
  briefing: 'A power-grid contractor is seeing suspicious login bursts and encrypted outbound traffic.',
};

export const api = new Hono();

const today = (): string => new Date().toISOString().slice(0, 10);

const hash = (value: string): number => {
  let output = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    output ^= value.charCodeAt(index);
    output = Math.imul(output, 16777619);
  }
  return output >>> 0;
};

const readNumber = async (key: string): Promise<number> => {
  const value = await redis.get(key);
  const parsed = value ? Number.parseInt(value, 10) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
};

const getPostId = (): string | Response => {
  const { postId } = context;
  if (!postId) {
    return new Response(
      JSON.stringify({
        status: 'error',
        message: 'postId is required but missing from Devvit context',
      } satisfies ErrorResponse),
      {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }
    );
  }
  return postId;
};

const cleanCallsign = (callsign: unknown, username: string): string => {
  if (typeof callsign !== 'string') {
    return `${username} blue team`;
  }

  const cleaned = callsign.replace(/[^\w -]/g, '').trim().slice(0, 28);
  return cleaned.length > 0 ? cleaned : `${username} blue team`;
};

api.get('/daily', async (c) => {
  const postId = getPostId();
  if (postId instanceof Response) {
    return postId;
  }

  const day = today();
  const seed = hash(`${postId}:${day}:soc`);
  const operation = OPERATIONS[seed % OPERATIONS.length] ?? DEFAULT_OPERATION;
  const username = (await reddit.getCurrentUsername()) ?? 'analyst';
  const baseKey = `cyberops:${postId}:${day}`;
  const userKey = `${baseKey}:best:${username}`;
  const communityGoal = 6000;

  try {
    const [personalBest, communityScore, runs, featuredCallsign] =
      await Promise.all([
        readNumber(userKey),
        readNumber(`${baseKey}:score`),
        readNumber(`${baseKey}:runs`),
        redis.get(`${baseKey}:callsign`),
      ]);

    return c.json<DailyStateResponse>({
      type: 'daily-state',
      postId,
      username,
      day,
      seed,
      operationName: operation.name,
      briefing: operation.briefing,
      personalBest,
      communityScore,
      communityGoal,
      communityLevel: Math.floor(communityScore / communityGoal),
      runs,
      featuredCallsign: featuredCallsign ?? 'No squad named yet',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

api.post('/score', async (c) => {
  const postId = getPostId();
  if (postId instanceof Response) {
    return postId;
  }

  const day = today();
  const username = (await reddit.getCurrentUsername()) ?? 'analyst';
  const body = (await c.req.json().catch(() => ({}))) as ScoreRequest;
  const rawScore = typeof body.score === 'number' ? body.score : 0;
  const score = Math.max(0, Math.min(Math.round(rawScore), 2000));
  const callsign = cleanCallsign(body.callsign, username);
  const baseKey = `cyberops:${postId}:${day}`;
  const userKey = `${baseKey}:best:${username}`;
  const communityGoal = 6000;

  try {
    const currentBest = await readNumber(userKey);
    const personalBest = Math.max(currentBest, score);

    if (personalBest > currentBest) {
      await redis.set(userKey, String(personalBest));
    }

    const [communityScore, runs] = await Promise.all([
      redis.incrBy(`${baseKey}:score`, score),
      redis.incrBy(`${baseKey}:runs`, 1),
      redis.set(`${baseKey}:callsign`, callsign),
    ]);

    return c.json<ScoreResponse>({
      type: 'score',
      postId,
      day,
      score,
      personalBest,
      communityScore,
      communityGoal,
      communityLevel: Math.floor(communityScore / communityGoal),
      runs,
      featuredCallsign: callsign,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});
