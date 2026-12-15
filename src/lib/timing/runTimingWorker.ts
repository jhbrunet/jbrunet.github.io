'use client';

import type { NormalizedRacer } from '@/components/hub/raceTelemetryUtils';
import type { RaceSummary } from '@/components/hub/types';
import { yieldToMain } from '@/lib/yieldToMain';
import {
  queryLiveBoard,
  queryRaceSheet,
  type BoardQueryInput,
  type BoardQueryOutput,
  type RaceQueryInput,
  type RaceQueryOutput,
} from './timingEngine';
import type {
  TimingWorkerRequest,
  TimingWorkerResponse,
} from './timing.worker';

export class TimingWorkerClient {
  private worker: Worker | null = null;
  private workerFailed = false;
  private raceSeq = 0;
  private boardSeq = 0;
  private pendingRace = new Map<number, (out: RaceQueryOutput) => void>();
  private pendingBoard = new Map<number, (out: BoardQueryOutput) => void>();
  private fallbackRacers: ReadonlyArray<NormalizedRacer> = [];
  private fallbackBoardRaces: ReadonlyArray<RaceSummary> = [];

  private ensureWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') {
      return null;
    }
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(
        new URL('./timing.worker.ts', import.meta.url),
        { type: 'module' }
      );
      worker.addEventListener(
        'message',
        (ev: MessageEvent<TimingWorkerResponse>) => {
          const data = ev.data;
          if (!data) return;
          if (data.type === 'RACE_RESULT') {
            const resolver = this.pendingRace.get(data.seq);
            if (resolver) {
              this.pendingRace.delete(data.seq);
              resolver(data.result);
            }
          } else if (data.type === 'BOARD_RESULT') {
            const resolver = this.pendingBoard.get(data.seq);
            if (resolver) {
              this.pendingBoard.delete(data.seq);
              resolver(data.result);
            }
          }
        }
      );
      worker.addEventListener('error', () => {
        this.workerFailed = true;
        this.worker?.terminate();
        this.worker = null;
        this.flushPendingWithFallback();
      });
      this.worker = worker;
      return worker;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  private flushPendingWithFallback(): void {
    this.pendingRace.clear();
    this.pendingBoard.clear();
  }

  public async setRaceDataset(
    racers: NormalizedRacer[],
    query: RaceQueryInput
  ): Promise<{ seq: number; result: RaceQueryOutput } | null> {
    this.fallbackRacers = racers;
    const seq = ++this.raceSeq;
    const worker = this.ensureWorker();

    if (!worker) {
      await yieldToMain();
      if (seq !== this.raceSeq) return null;
      return { seq, result: queryRaceSheet(racers, query) };
    }

    return new Promise((resolve) => {
      this.pendingRace.set(seq, (result) => {
        if (seq !== this.raceSeq) {
          resolve(null);
          return;
        }
        resolve({ seq, result });
      });
      const msg: TimingWorkerRequest = {
        type: 'SET_RACE_DATASET',
        seq,
        racers,
        query,
      };
      worker.postMessage(msg);
    });
  }

  public async queryRace(
    query: RaceQueryInput
  ): Promise<{ seq: number; result: RaceQueryOutput } | null> {
    const seq = ++this.raceSeq;
    const worker = this.ensureWorker();

    if (!worker) {
      await yieldToMain();
      if (seq !== this.raceSeq) return null;
      return { seq, result: queryRaceSheet(this.fallbackRacers, query) };
    }

    return new Promise((resolve) => {
      this.pendingRace.set(seq, (result) => {
        if (seq !== this.raceSeq) {
          resolve(null);
          return;
        }
        resolve({ seq, result });
      });
      const msg: TimingWorkerRequest = {
        type: 'QUERY_RACE',
        seq,
        query,
      };
      worker.postMessage(msg);
    });
  }

  public async setBoardDataset(
    races: RaceSummary[],
    query: BoardQueryInput
  ): Promise<{ seq: number; result: BoardQueryOutput } | null> {
    this.fallbackBoardRaces = races;
    const seq = ++this.boardSeq;
    const worker = this.ensureWorker();

    if (!worker) {
      await yieldToMain();
      if (seq !== this.boardSeq) return null;
      return { seq, result: queryLiveBoard(races, query) };
    }

    return new Promise((resolve) => {
      this.pendingBoard.set(seq, (result) => {
        if (seq !== this.boardSeq) {
          resolve(null);
          return;
        }
        resolve({ seq, result });
      });
      const msg: TimingWorkerRequest = {
        type: 'SET_BOARD_DATASET',
        seq,
        races,
        query,
      };
      worker.postMessage(msg);
    });
  }

  public async queryBoard(
    query: BoardQueryInput
  ): Promise<{ seq: number; result: BoardQueryOutput } | null> {
    const seq = ++this.boardSeq;
    const worker = this.ensureWorker();

    if (!worker) {
      await yieldToMain();
      if (seq !== this.boardSeq) return null;
      return { seq, result: queryLiveBoard(this.fallbackBoardRaces, query) };
    }

    return new Promise((resolve) => {
      this.pendingBoard.set(seq, (result) => {
        if (seq !== this.boardSeq) {
          resolve(null);
          return;
        }
        resolve({ seq, result });
      });
      const msg: TimingWorkerRequest = {
        type: 'QUERY_BOARD',
        seq,
        query,
      };
      worker.postMessage(msg);
    });
  }

  public terminate(): void {
    this.pendingRace.clear();
    this.pendingBoard.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

let sharedTimingWorker: TimingWorkerClient | null = null;

export function getSharedTimingWorker(): TimingWorkerClient {
  if (!sharedTimingWorker) {
    sharedTimingWorker = new TimingWorkerClient();
  }
  return sharedTimingWorker;
}
