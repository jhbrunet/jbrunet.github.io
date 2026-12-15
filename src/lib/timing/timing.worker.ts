/// <reference lib="webworker" />

import type { NormalizedRacer } from '@/components/hub/raceTelemetryUtils';
import type { RaceSummary } from '@/components/hub/types';
import {
  queryLiveBoard,
  queryRaceSheet,
  type BoardQueryInput,
  type BoardQueryOutput,
  type RaceQueryInput,
  type RaceQueryOutput,
} from './timingEngine';

export type TimingWorkerRequest =
  | {
      type: 'SET_RACE_DATASET';
      seq: number;
      racers: NormalizedRacer[];
      query: RaceQueryInput;
    }
  | {
      type: 'QUERY_RACE';
      seq: number;
      query: RaceQueryInput;
    }
  | {
      type: 'SET_BOARD_DATASET';
      seq: number;
      races: RaceSummary[];
      query: BoardQueryInput;
    }
  | {
      type: 'QUERY_BOARD';
      seq: number;
      query: BoardQueryInput;
    };

export type TimingWorkerResponse =
  | {
      type: 'RACE_RESULT';
      seq: number;
      result: RaceQueryOutput;
    }
  | {
      type: 'BOARD_RESULT';
      seq: number;
      result: BoardQueryOutput;
    };

let cachedRacers: NormalizedRacer[] = [];
let cachedBoardRaces: RaceSummary[] = [];

self.addEventListener(
  'message',
  (event: MessageEvent<TimingWorkerRequest>) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === 'SET_RACE_DATASET') {
      cachedRacers = msg.racers;
      const result = queryRaceSheet(cachedRacers, msg.query);
      const reply: TimingWorkerResponse = {
        type: 'RACE_RESULT',
        seq: msg.seq,
        result,
      };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'QUERY_RACE') {
      const result = queryRaceSheet(cachedRacers, msg.query);
      const reply: TimingWorkerResponse = {
        type: 'RACE_RESULT',
        seq: msg.seq,
        result,
      };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'SET_BOARD_DATASET') {
      cachedBoardRaces = msg.races;
      const result = queryLiveBoard(cachedBoardRaces, msg.query);
      const reply: TimingWorkerResponse = {
        type: 'BOARD_RESULT',
        seq: msg.seq,
        result,
      };
      self.postMessage(reply);
      return;
    }

    if (msg.type === 'QUERY_BOARD') {
      const result = queryLiveBoard(cachedBoardRaces, msg.query);
      const reply: TimingWorkerResponse = {
        type: 'BOARD_RESULT',
        seq: msg.seq,
        result,
      };
      self.postMessage(reply);
    }
  }
);
