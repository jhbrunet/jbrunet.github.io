'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRunStore, type Locale } from '@/data/runStore';
import {
  CONTACT_EMAIL,
  INTEREST_COPY,
  INTEREST_TOPICS,
  SOCIAL_CHANNELS,
  type InterestTopicId,
} from '@/data/shopData';

const LOCAL_VOTES_KEY = 'jb_interest_votes_v1';
const MIN_PUBLIC_VOTE_DISPLAY = 10;

declare global {
  interface Window {
    va?: (event: string, payload?: Record<string, unknown>) => void;
  }
}

type CountsMap = Record<InterestTopicId, number>;

const EMPTY_COUNTS: CountsMap = {
  'private-on-snow': 0,
  'video-line-review': 0,
  'fis-points-strategy': 0,
  'alpine-lab-projects': 0,
};

function readLocalVotedIds(): InterestTopicId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_VOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const allowed = new Set<string>(INTEREST_TOPICS.map((t) => t.id));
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

interface ShopViewProps {
  routeLocale?: Locale;
}

export function ShopView({ routeLocale }: ShopViewProps = {}) {
  const storeLocale = useRunStore((s) => s.locale);
  const locale: Locale = routeLocale ?? storeLocale;
  const t = INTEREST_COPY[locale];

  const [counts, setCounts] = useState<CountsMap>(EMPTY_COUNTS);
  const [votedIds, setVotedIds] = useState<InterestTopicId[]>([]);
  const [pendingId, setPendingId] = useState<InterestTopicId | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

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
      INTEREST_TOPICS.reduce(
        (sum, topic) => sum + Math.max(0, counts[topic.id] ?? 0),
        0
      ),
    [counts]
  );

  const handleToggleVote = async (topicId: InterestTopicId) => {
    if (pendingId === topicId) return;
    const alreadyVoted = votedIds.includes(topicId);
    const action = alreadyVoted ? 'unvote' : 'vote';
    const delta = alreadyVoted ? -1 : 1;

    const nextVoted = alreadyVoted
      ? votedIds.filter((id) => id !== topicId)
      : [...votedIds, topicId];

    // Optimistic update (strictly anonymous count + local browser toggle)
    setVotedIds(nextVoted);
    saveLocalVotedIds(nextVoted);
    setCounts((prev) => ({
      ...prev,
      [topicId]: Math.max(0, (prev[topicId] ?? 0) + delta),
    }));
    setPendingId(topicId);

    // Optional Vercel Web Analytics aggregate event (zero PII)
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

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="shop-container">
      <header className="shop-header">
        <div className="shop-header-top">
          <span className="hub-page-tag">{t.tag}</span>
          <div className="interest-total-pill tabular-nums">
            {totalSignals >= MIN_PUBLIC_VOTE_DISPLAY ? (
              <>
                <span className="interest-total-label">{t.totalVotesLabel}</span>{' '}
                <span className="interest-total-val">{totalSignals}</span>
              </>
            ) : (
              <span className="interest-total-label">{t.earlyGaugeLabel}</span>
            )}
          </div>
        </div>

        <h1 className="shop-title">{t.title}</h1>
        <p className="shop-lead">{t.lead}</p>

        <div className="interest-privacy-banner" role="note">
          {t.privacyStrip}
        </div>
      </header>

      <section className="interest-grid" aria-label={t.title}>
        {INTEREST_TOPICS.map((topic) => {
          const count = Math.max(0, counts[topic.id] ?? 0);
          const isVoted = votedIds.includes(topic.id);
          const isPending = pendingId === topic.id;
          const showPublicCount = count >= MIN_PUBLIC_VOTE_DISPLAY;
          const pct = Math.min(100, Math.round((count / topic.signalGoal) * 100));

          return (
            <article
              key={topic.id}
              className={`interest-card ${isVoted ? 'is-voted' : ''}`}
            >
              <div className="interest-card-head tabular-nums">
                <span className="interest-card-code">
                  {topic.index} / {topic.category[locale]}
                </span>{' '}
                <span className="interest-goal-meta">
                  {t.goalPrefix} {topic.signalGoal}
                </span>
              </div>

              <div className="interest-card-body">
                <h2 className="interest-card-title">{topic.title[locale]}</h2>
                <p className="interest-card-desc">{topic.summary[locale]}</p>

                {showPublicCount ? (
                  <div className="interest-meter-block tabular-nums">
                    <div className="interest-meter-row">
                      <span className="interest-count-big">{count}</span>{' '}
                      <span className="interest-count-unit">{t.interestedUnit}</span>{' '}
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
                    {isVoted ? t.cardRecordedBadge : t.cardOpenBadge}
                  </div>
                )}

                <button
                  type="button"
                  className={`hub-btn interest-vote-btn ${
                    isVoted ? 'hub-btn-accent is-voted' : 'hub-btn-secondary'
                  }`}
                  aria-pressed={isVoted}
                  disabled={isPending}
                  onClick={() => void handleToggleVote(topic.id)}
                >
                  {isPending
                    ? t.syncingLabel
                    : isVoted
                    ? t.votedBtn
                    : t.voteBtn}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Contact (Email Only) + Socials + Timing Room Bridge — Zero Forms / Zero PII */}
      <section className="interest-footer-grid" aria-label={t.contactTitle}>
        <div className="interest-contact-box">
          <span className="hub-field-label">{t.contactTitle}</span>
          <p className="interest-contact-lead">{t.contactLead}</p>
          <div className="interest-contact-actions">
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="hub-btn hub-btn-accent"
            >
              {t.emailCta}
            </a>
            <button
              type="button"
              className="hub-btn hub-btn-secondary"
              onClick={() => void handleCopyEmail()}
            >
              {copiedEmail ? t.copiedEmailBtn : t.copyEmailBtn}
            </button>
          </div>
        </div>

        <div className="interest-socials-box">
          <span className="hub-field-label">{t.socialsTitle}</span>
          <div className="finish-channels is-compact">
            {SOCIAL_CHANNELS.map((s) => (
              <a
                key={s.id}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className="finish-channel-link"
              >
                {s.platform} · {s.handle} →
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="shop-footer-bridges" aria-label={t.toolsBridgeCta}>
        <div className="hub-shop-bridge">
          <p className="hub-shop-bridge-lead">{t.toolsBridgeLead}</p>
          <Link
            href={locale === 'fr' ? '/fr/chrono' : '/hub'}
            className="hub-btn hub-btn-secondary"
          >
            {t.toolsBridgeCta}
          </Link>
        </div>
      </section>
    </div>
  );
}
