'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';

type InterestTopicId =
  | 'private-on-snow'
  | 'video-line-review'
  | 'fis-points-strategy'
  | 'alpine-lab-projects';

type CountsMap = Record<InterestTopicId, number>;

const LOCAL_VOTES_KEY = 'jb_interest_votes_v1';
const MIN_PUBLIC_VOTE_DISPLAY = 10;
const TOPIC_IDS: readonly InterestTopicId[] = [
  'private-on-snow',
  'video-line-review',
  'fis-points-strategy',
  'alpine-lab-projects',
];

const EMPTY_COUNTS: CountsMap = {
  'private-on-snow': 0,
  'video-line-review': 0,
  'fis-points-strategy': 0,
  'alpine-lab-projects': 0,
};

declare global {
  interface Window {
    va?: (event: string, payload?: Record<string, unknown>) => void;
  }
}

function readLocalVotedIds(): InterestTopicId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_VOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const allowed = new Set<string>(TOPIC_IDS);
    return parsed.filter(
      (x): x is InterestTopicId => typeof x === 'string' && allowed.has(x)
    );
  } catch {
    return [];
  }
}

function saveLocalVotedIds(ids: InterestTopicId[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_VOTES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore private browsing storage errors
  }
}

interface CoachingInterestContextValue {
  counts: CountsMap;
  votedIds: InterestTopicId[];
  pendingId: InterestTopicId | null;
  totalSignals: number;
  toggleVote: (topicId: InterestTopicId) => Promise<void>;
}

const CoachingInterestContext =
  createContext<CoachingInterestContextValue | null>(null);

export function CoachingInterestProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [counts, setCounts] = useState<CountsMap>(EMPTY_COUNTS);
  const [votedIds, setVotedIds] = useState<InterestTopicId[]>([]);
  const [pendingId, setPendingId] = useState<InterestTopicId | null>(null);

  useEffect(() => {
    setVotedIds(readLocalVotedIds());
    let active = true;

    const loadCounts = async () => {
      try {
        const res = await fetch('/api/hub/interest', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          counts?: Partial<CountsMap>;
        };
        if (active && json.counts) {
          setCounts({
            ...EMPTY_COUNTS,
            ...json.counts,
          });
        }
      } catch {
        // Keep zero-state fallback gracefully if API is unreachable
      }
    };

    void loadCounts();
    return () => {
      active = false;
    };
  }, []);

  const totalSignals = useMemo(
    () =>
      TOPIC_IDS.reduce(
        (sum, id) => sum + Math.max(0, counts[id] ?? 0),
        0
      ),
    [counts]
  );

  const toggleVote = async (topicId: InterestTopicId) => {
    if (pendingId === topicId) return;
    const alreadyVoted = votedIds.includes(topicId);
    const action = alreadyVoted ? 'unvote' : 'vote';
    const delta = alreadyVoted ? -1 : 1;

    const nextVoted = alreadyVoted
      ? votedIds.filter((id) => id !== topicId)
      : [...votedIds, topicId];

    setVotedIds(nextVoted);
    saveLocalVotedIds(nextVoted);
    setCounts((prev) => ({
      ...prev,
      [topicId]: Math.max(0, (prev[topicId] ?? 0) + delta),
    }));
    setPendingId(topicId);

    try {
      window.va?.('event', { name: `interest_${action}`, topic: topicId });
    } catch {
      // Ignore analytics absence
    }

    try {
      const res = await fetch('/api/hub/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic_id: topicId, action }),
      });
      if (res.ok) {
        const json = (await res.json()) as { counts?: Partial<CountsMap> };
        if (json.counts) {
          setCounts({
            ...EMPTY_COUNTS,
            ...json.counts,
          });
        }
      }
    } catch {
      // Retain optimistic local count cleanly
    } finally {
      setPendingId(null);
    }
  };

  return (
    <CoachingInterestContext.Provider
      value={{ counts, votedIds, pendingId, totalSignals, toggleVote }}
    >
      {children}
    </CoachingInterestContext.Provider>
  );
}

export function CoachingTotalPill({
  totalVotesLabel,
  earlyGaugeLabel,
}: {
  totalVotesLabel: string;
  earlyGaugeLabel: string;
}) {
  const ctx = useContext(CoachingInterestContext);
  const totalSignals = ctx?.totalSignals ?? 0;

  return (
    <div className="interest-total-pill tabular-nums">
      {totalSignals >= MIN_PUBLIC_VOTE_DISPLAY ? (
        <>
          <span className="interest-total-label">{totalVotesLabel}</span>{' '}
          <span className="interest-total-val">{totalSignals}</span>
        </>
      ) : (
        <span className="interest-total-label">{earlyGaugeLabel}</span>
      )}
    </div>
  );
}

export function CoachingTopicVoteSlot({
  topicId,
  signalGoal,
  interestedUnit,
  cardRecordedBadge,
  cardOpenBadge,
  syncingLabel,
  votedBtn,
  voteBtn,
}: {
  topicId: InterestTopicId;
  signalGoal: number;
  interestedUnit: string;
  cardRecordedBadge: string;
  cardOpenBadge: string;
  syncingLabel: string;
  votedBtn: string;
  voteBtn: string;
}) {
  const ctx = useContext(CoachingInterestContext);
  const count = Math.max(0, ctx?.counts[topicId] ?? 0);
  const isVoted = ctx ? ctx.votedIds.includes(topicId) : false;
  const isPending = ctx?.pendingId === topicId;
  const showPublicCount = count >= MIN_PUBLIC_VOTE_DISPLAY;
  const pct = Math.min(100, Math.round((count / signalGoal) * 100));

  return (
    <div className="interest-vote-slot">
      {showPublicCount ? (
        <div className="interest-meter-block tabular-nums">
          <div className="interest-meter-row">
            <span className="interest-count-big">{count}</span>{' '}
            <span className="interest-count-unit">{interestedUnit}</span>{' '}
            <span className="interest-goal-meta">{pct}%</span>
          </div>

          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="interest-meter-svg"
            aria-hidden="true"
          >
            <rect
              x="0"
              y="0"
              width="100"
              height="4"
              className="interest-meter-track"
            />
            <rect
              x="0"
              y="0"
              width={pct}
              height="4"
              className="interest-meter-fill"
            />
          </svg>
        </div>
      ) : (
        <div className="interest-early-badge">
          {isVoted ? cardRecordedBadge : cardOpenBadge}
        </div>
      )}

      <button
        type="button"
        className={`hub-btn interest-vote-btn ${
          isVoted ? 'hub-btn-accent is-voted' : 'hub-btn-secondary'
        }`}
        aria-pressed={isVoted}
        disabled={isPending}
        onClick={() => void ctx?.toggleVote(topicId)}
      >
        {isPending ? syncingLabel : isVoted ? votedBtn : voteBtn}
      </button>
    </div>
  );
}

export function CopyEmailButton({
  email,
  copyLabel,
  copiedLabel,
  copiedAnnounce,
}: {
  email: string;
  copyLabel: string;
  copiedLabel: string;
  copiedAnnounce: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <>
      <button
        type="button"
        className="hub-btn hub-btn-secondary coaching-copy-btn"
        onClick={() => void handleCopy()}
      >
        {copied ? copiedLabel : copyLabel}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? copiedAnnounce : ''}
      </span>
    </>
  );
}
