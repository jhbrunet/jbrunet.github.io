import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getRedisClient } from '@/lib/redis';
import {
  checkRateLimit,
  rateLimitExceededResponse,
} from '@/lib/rateLimit';

const VALID_INTEREST_TOPICS = [
  'private-on-snow',
  'video-line-review',
  'fis-points-strategy',
  'alpine-lab-projects',
] as const;

type InterestTopicId = (typeof VALID_INTEREST_TOPICS)[number];
type CountsMap = Record<InterestTopicId, number>;

const REDIS_HASH_KEY = 'jbrunet:interest:counts:v1';
const MAX_BODY_BYTES = 2048;

const InterestVoteSchema = z
  .object({
    topic_id: z.enum(VALID_INTEREST_TOPICS),
    action: z.enum(['vote', 'unvote']).default('vote'),
  })
  .strict();

const ATOMIC_VOTE_LUA = `
local cur = tonumber(redis.call('HGET', KEYS[1], ARGV[1]) or '0') or 0
local nxt = cur + tonumber(ARGV[2])
if nxt < 0 then nxt = 0 end
redis.call('HSET', KEYS[1], ARGV[1], tostring(nxt))
return {
  tonumber(redis.call('HGET', KEYS[1], ARGV[3]) or '0') or 0,
  tonumber(redis.call('HGET', KEYS[1], ARGV[4]) or '0') or 0,
  tonumber(redis.call('HGET', KEYS[1], ARGV[5]) or '0') or 0,
  tonumber(redis.call('HGET', KEYS[1], ARGV[6]) or '0') or 0
}
`.trim();

const API_NOSTORE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
} as const;

const memoryCounts: CountsMap = {
  'private-on-snow': 0,
  'video-line-review': 0,
  'fis-points-strategy': 0,
  'alpine-lab-projects': 0,
};

let localWriteQueue: Promise<void> = Promise.resolve();

function zeroCounts(): CountsMap {
  return {
    'private-on-snow': 0,
    'video-line-review': 0,
    'fis-points-strategy': 0,
    'alpine-lab-projects': 0,
  };
}

function toNonNegativeInt(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function normalizeCountsRecord(raw: Record<string, unknown> | null): CountsMap {
  const counts = zeroCounts();
  if (!raw) {
    return counts;
  }
  for (const topic of VALID_INTEREST_TOPICS) {
    counts[topic] = toNonNegativeInt(raw[topic]);
  }
  return counts;
}

function getFallbackFilePath(): string {
  return (
    process.env.JBRUNET_INTEREST_FILE?.trim() ||
    '/tmp/jbrunet_interest_counts_v1.json'
  );
}

function readLocalCounts(): CountsMap {
  const counts: CountsMap = { ...memoryCounts };
  const filePath = getFallbackFilePath();
  try {
    if (existsSync(/*turbopackIgnore: true*/ filePath)) {
      const raw = JSON.parse(
        readFileSync(/*turbopackIgnore: true*/ filePath, 'utf8')
      ) as unknown;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const record = raw as Record<string, unknown>;
        for (const topic of VALID_INTEREST_TOPICS) {
          if (topic in record) {
            counts[topic] = toNonNegativeInt(record[topic]);
          }
        }
      }
    }
  } catch {
    // Keep memory counts cleanly if local file is unreadable or corrupt
  }
  for (const topic of VALID_INTEREST_TOPICS) {
    memoryCounts[topic] = counts[topic];
  }
  return counts;
}

function writeLocalCounts(counts: CountsMap): void {
  for (const topic of VALID_INTEREST_TOPICS) {
    memoryCounts[topic] = toNonNegativeInt(counts[topic]);
  }
  const filePath = getFallbackFilePath();
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(tmpPath, JSON.stringify(memoryCounts), 'utf8');
    renameSync(tmpPath, filePath);
  } catch {
    try {
      if (existsSync(tmpPath)) {
        unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup failure
    }
  }
}

async function mutateLocalCounts(
  topicId: InterestTopicId,
  delta: number
): Promise<CountsMap> {
  let result = zeroCounts();
  const run = localWriteQueue.then(() => {
    const counts = readLocalCounts();
    counts[topicId] = Math.max(0, counts[topicId] + delta);
    writeLocalCounts(counts);
    result = { ...counts };
  });
  localWriteQueue = run.catch(() => undefined);
  await run;
  return result;
}

function jsonSuccess(
  counts: CountsMap,
  storage: 'kv_redis' | 'memory+tmp'
): NextResponse {
  return NextResponse.json(
    {
      ok: true,
      counts,
      storage,
      privacy: 'counts_only_no_pii',
    },
    {
      status: 200,
      headers: API_NOSTORE_HEADERS,
    }
  );
}

function jsonError(
  status: number,
  error: string,
  detail: string
): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error,
      detail,
    },
    {
      status,
      headers: API_NOSTORE_HEADERS,
    }
  );
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside any try/catch for Cache Components compatibility
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:interest:get',
    limit: 60,
    window: '60 s',
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.hgetall<Record<string, unknown>>(REDIS_HASH_KEY);
      return jsonSuccess(normalizeCountsRecord(raw), 'kv_redis');
    } catch {
      // Fall back gracefully when Upstash is unreachable
    }
  }

  return jsonSuccess(readLocalCounts(), 'memory+tmp');
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Read request.headers outside any try/catch for Cache Components compatibility
  const rate = await checkRateLimit(request, {
    prefix: 'jbrunet:rl:interest:post',
    limit: 20,
    window: '60 s',
    windowMs: 60_000,
  });

  if (!rate.allowed) {
    return rateLimitExceededResponse(rate);
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonError(
        413,
        'payload_too_large',
        'Request body exceeds maximum allowed size.'
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonError(400, 'invalid_json', 'Unable to read request body.');
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return jsonError(
      413,
      'payload_too_large',
      'Request body exceeds maximum allowed size.'
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return jsonError(
      400,
      'invalid_json',
      'Request body must be a valid JSON object.'
    );
  }

  if (
    typeof parsedJson !== 'object' ||
    parsedJson === null ||
    Array.isArray(parsedJson)
  ) {
    return jsonError(
      400,
      'invalid_json',
      'Request body must be a valid JSON object.'
    );
  }

  const validation = InterestVoteSchema.safeParse(parsedJson);
  if (!validation.success) {
    const issueSummary = validation.error.issues
      .map((issue) => issue.code)
      .slice(0, 4)
      .join(', ');
    return jsonError(
      422,
      'validation_error',
      `Invalid payload (${issueSummary || 'schema_mismatch'}). Only topic_id and action ("vote" | "unvote") are accepted.`
    );
  }

  const { topic_id: topicId, action } = validation.data;
  const delta = action === 'vote' ? 1 : -1;

  const redis = getRedisClient();
  if (redis) {
    try {
      const rawEval = await redis.eval(
        ATOMIC_VOTE_LUA,
        [REDIS_HASH_KEY],
        [topicId, String(delta), ...VALID_INTEREST_TOPICS]
      );
      if (Array.isArray(rawEval) && rawEval.length === VALID_INTEREST_TOPICS.length) {
        const counts = zeroCounts();
        VALID_INTEREST_TOPICS.forEach((topic, idx) => {
          counts[topic] = toNonNegativeInt(rawEval[idx]);
        });
        return jsonSuccess(counts, 'kv_redis');
      }
    } catch {
      // Fall back gracefully when Upstash is unreachable
    }
  }

  const localCounts = await mutateLocalCounts(topicId, delta);
  return jsonSuccess(localCounts, 'memory+tmp');
}
