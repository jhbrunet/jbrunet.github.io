'use client';

import { useEffect, useRef, useState } from 'react';
import {
  COACHING_COPY,
  COACH_EMAIL,
  COURSE_GOALS,
  COURSE_ORDER,
  type CourseId,
} from '@/home/data/coachingData';
import { useRunStore, type Locale } from '@/home/data/runStore';
import { playGateSlap } from '@/lib/alpineAudio';
import { CourseStrip } from './CourseStrip';

const ENDPOINT = '/api/hub/interest';
/** Same key as the page before this one, so earlier votes still count as this visitor's gate. */
const MINE_KEY = 'jb_interest_votes_v1';

type Counts = Partial<Record<CourseId, number>>;

function readMine(): string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(MINE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveMine(ids: string[]) {
  try {
    window.localStorage.setItem(MINE_KEY, JSON.stringify(ids));
  } catch {
    // Private browsing: the gate still counts, this browser just won't remember it
  }
}

const fill = (text: string, n: number, goal: number) =>
  text.replace('{n}', String(n)).replace('{goal}', String(goal));

export function CoursesToSet({ locale }: { locale: Locale }) {
  const { items, gate } = COACHING_COPY[locale];
  /** null until the counter answers: the page never shows a number it doesn't know. */
  const [counts, setCounts] = useState<Counts | null>(null);
  const [mine, setMine] = useState<string[]>([]);
  const [busy, setBusy] = useState<CourseId | null>(null);
  const [failed, setFailed] = useState<CourseId | null>(null);
  const [planted, setPlanted] = useState<CourseId | null>(null);
  /** Becomes a live region once pressed, so screen readers hear the answer but not three counts on arrival. */
  const [asked, setAsked] = useState<CourseId | null>(null);
  const touched = useRef(false);

  useEffect(() => {
    const abort = new AbortController();
    setMine(readMine());
    fetch(ENDPOINT, { cache: 'no-store', signal: abort.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: { counts?: Counts }) => {
        // A slow first answer must not overwrite the count that came back with a new gate
        if (json.counts && !touched.current) setCounts(json.counts);
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);

  const toggle = async (id: CourseId) => {
    if (busy) return;
    const undo = mine.includes(id);
    setBusy(id);
    setAsked(id);
    setFailed(null);
    setPlanted(null);
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic_id: id, action: undo ? 'unvote' : 'vote' }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { counts?: Counts };
      touched.current = true;
      if (json.counts) setCounts(json.counts);
      const next = undo ? mine.filter((x) => x !== id) : [...mine, id];
      setMine(next);
      saveMine(next);
      if (!undo) {
        setPlanted(id);
        playGateSlap(useRunStore.getState().soundEnabled, true);
      }
    } catch {
      setFailed(id);
    } finally {
      setBusy(null);
    }
  };

  return (
    <ol className="to-set">
      {COURSE_ORDER.map((id, i) => {
        const goal = COURSE_GOALS[id];
        const item = items[id];
        const isMine = mine.includes(id);
        const known = counts !== null;
        const total = Math.max(counts?.[id] ?? 0, isMine ? 1 : 0);
        const set = Math.min(goal, total);
        const status = !known
          ? ''
          : set >= goal
            ? fill(gate.full, total, goal)
            : set > 0
              ? fill(gate.some, total, goal)
              : gate.none;
        const mailto = `mailto:${COACH_EMAIL}?subject=${encodeURIComponent(
          item.mailSubject
        )}&body=${encodeURIComponent(gate.mailBody)}`;
        return (
          <li key={id} className={`to-set-course ${i % 2 ? 'is-back' : ''}`} data-course={id}>
            <div className="to-set-row">
              <div className="to-set-text">
                <h3 id={`course-${id}`}>{item.title}</h3>
                <p>{item.copy}</p>
              </div>
              <p className="to-set-left tabular-nums">
                <b>{goal - set}</b> <span>{known ? gate.left : gate.total}</span>
              </p>
            </div>
            <CourseStrip goal={goal} set={set} planted={planted === id} back={i % 2 === 1} />
            <div className="to-set-act">
              <button
                type="button"
                className={`gate-button ${isMine ? 'is-mine' : ''}`}
                aria-describedby={`course-${id} status-${id}`}
                aria-disabled={busy !== null}
                onClick={() => void toggle(id)}
              >
                {isMine ? gate.undo : gate.set}
              </button>
              <div
                id={`status-${id}`}
                className="to-set-status"
                role={asked === id ? 'status' : undefined}
              >
                {failed === id ? <p className="is-failed">{gate.failed}</p> : <p>{status}</p>}
                {isMine && failed !== id && <p>{gate.thanks}</p>}
              </div>
              {isMine && (
                <a href={mailto} className="story-link">
                  {gate.mail}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
