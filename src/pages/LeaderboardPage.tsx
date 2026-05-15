/**
 * Live leaderboard for a single contest.
 *
 * Data flow:
 *   1. On mount fetch the snapshot from /api/v1/contests/{id}/leaderboard
 *      (so first paint isn't blank).
 *   2. Open a WebSocket on /api/v1/ws/leaderboard/{id}, which immediately
 *      pushes another snapshot and then a `leaderboard.update` event after
 *      every judged submission.
 *   3. Reconnect with exponential backoff (handled by subscribeLeaderboard).
 *
 * The `global` route id has no backend support yet — we surface a polite
 * "pick a contest" placeholder rather than fake data.
 */
import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Trophy, Medal, ArrowLeft, Clock, CheckCircle, Crown, AlertCircle, Wifi, WifiOff,
} from 'lucide-react';
import { useTranslatedContest } from '../hooks/useTranslatedContests';
import {
  fetchLeaderboard,
  subscribeLeaderboard,
  type BackendLeaderboardEntry,
  type BackendLeaderboardSnapshot,
} from '../services/leaderboardService';
import { ApiError } from '../lib/apiClient';

function getRankIcon(rank: number) {
  if (rank === 1) return <Crown className="w-5 h-5 text-yellow-400" />;
  if (rank === 2) return <Medal className="w-5 h-5 text-gray-300" />;
  if (rank === 3) return <Medal className="w-5 h-5 text-amber-600" />;
  return null;
}

function getRankStyle(rank: number) {
  if (rank === 1) return 'bg-gradient-to-r from-yellow-900/30 to-transparent border-l-4 border-yellow-500';
  if (rank === 2) return 'bg-gradient-to-r from-gray-700/30 to-transparent border-l-4 border-gray-400';
  if (rank === 3) return 'bg-gradient-to-r from-amber-900/30 to-transparent border-l-4 border-amber-600';
  return '';
}

function relativeTime(iso: string | null): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '—';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86_400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86_400)}d ago`;
}

interface PodiumProps {
  entries: BackendLeaderboardEntry[];
}

function Podium({ entries }: PodiumProps) {
  const cell = (rank: number, color: string, glow = false) => {
    const e = entries.find((x) => x.rank === rank);
    if (!e) {
      return (
        <div className={`card-dark p-6 text-center ${rank === 1 ? '' : 'mt-8'} opacity-40`}>
          <div className={`w-${rank === 1 ? '20' : '16'} h-${rank === 1 ? '20' : '16'} rounded-full bg-gradient-to-br ${color} flex items-center justify-center mx-auto mb-3`}>
            <span className="text-2xl font-bold text-white">{rank}</span>
          </div>
          <h3 className="font-semibold text-gray-500">—</h3>
        </div>
      );
    }
    return (
      <div
        className={`card-dark p-6 text-center ${rank === 1 ? `border-2 border-yellow-500/30 ${glow ? 'glow-purple' : ''}` : 'mt-8'}`}
      >
        <div
          className={`w-${rank === 1 ? '20' : '16'} h-${rank === 1 ? '20' : '16'} rounded-full bg-gradient-to-br ${color} flex items-center justify-center mx-auto mb-3 relative`}
        >
          {rank === 1 && <Crown className="absolute -top-4 w-8 h-8 text-yellow-400" />}
          <span className={`${rank === 1 ? 'text-3xl' : 'text-2xl'} font-bold text-white`}>{rank}</span>
        </div>
        <h3 className={`font-semibold text-white ${rank === 1 ? 'text-lg' : ''}`}>{e.username}</h3>
        <p className={`${rank === 1 ? 'text-3xl gradient-text' : `text-2xl text-${rank === 2 ? 'gray-300' : 'amber-400'}`} font-bold mt-1`}>
          {e.score}
        </p>
        <p className="text-sm text-gray-500">{e.problems_solved} solved</p>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-3 gap-4 mb-8">
      {cell(2, 'from-gray-400 to-gray-600')}
      {cell(1, 'from-yellow-400 to-yellow-600', true)}
      {cell(3, 'from-amber-500 to-amber-700')}
    </div>
  );
}

export default function LeaderboardPage() {
  const { t } = useTranslation();
  const { contestId } = useParams<{ contestId: string }>();
  const isGlobal = contestId === 'global';
  const numericId = isGlobal ? null : Number(contestId);
  const validId = numericId !== null && Number.isFinite(numericId) && numericId > 0;
  const contest = useTranslatedContest(!isGlobal ? (contestId || '') : '');

  const [snapshot, setSnapshot] = useState<BackendLeaderboardSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(!isGlobal);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<boolean>(false);

  // First-paint REST snapshot.
  useEffect(() => {
    if (!validId || numericId === null) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchLeaderboard(numericId)
      .then((snap) => { if (!cancelled) setSnapshot(snap); })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? `${err.status}: ${err.message}` : String(err));
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [numericId, validId]);

  // Live updates via WebSocket — also overrides the REST snapshot once connected.
  useEffect(() => {
    if (!validId || numericId === null) return;
    const handle = subscribeLeaderboard(
      numericId,
      (snap) => { setSnapshot(snap); setLive(true); setError(null); },
      (msg) => { setError((cur) => cur ?? msg); setLive(false); },
    );
    return () => { handle.close(); setLive(false); };
  }, [numericId, validId]);

  const title = isGlobal
    ? t('leaderboard.title')
    : contest?.title || t('leaderboard.title');

  // Sort defensively in case the server hands us unsorted (it shouldn't).
  const entries = useMemo(() => {
    return (snapshot?.entries ?? []).slice().sort((a, b) => a.rank - b.rank);
  }, [snapshot]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <Link
        to={isGlobal ? '/' : `/contests/${contestId}`}
        className="inline-flex items-center gap-2 text-gray-400 hover:text-white mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('common.back')}
      </Link>

      <div className="flex items-center gap-4 mb-8">
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center">
          <Trophy className="w-6 h-6 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold text-white truncate">{title}</h1>
          <p className="text-gray-400 flex items-center gap-2">
            {live ? (
              <>
                <Wifi className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">Live</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4 text-gray-500" />
                <span>Offline</span>
              </>
            )}
            {snapshot && (
              <span className="text-gray-500">· updated {relativeTime(snapshot.updated_at)}</span>
            )}
          </p>
        </div>
      </div>

      {isGlobal && (
        <div className="card-dark p-8 text-center text-gray-400">
          <Trophy className="w-12 h-12 mx-auto mb-4 text-gray-600" />
          <p className="font-medium text-white mb-1">Global ranking is not available yet</p>
          <p className="text-sm">Pick a contest to see its live leaderboard.</p>
        </div>
      )}

      {!isGlobal && !validId && (
        <div className="card-dark p-8 text-center text-red-400 flex flex-col items-center gap-2">
          <AlertCircle className="w-8 h-8" />
          <span>Invalid contest id.</span>
        </div>
      )}

      {!isGlobal && validId && error && (
        <div className="card-dark p-4 mb-4 border border-red-500/30 text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span className="text-sm">{error}</span>
        </div>
      )}

      {!isGlobal && validId && loading && entries.length === 0 && (
        <div className="card-dark p-8 text-center text-gray-500">Loading…</div>
      )}

      {!isGlobal && validId && !loading && entries.length === 0 && !error && (
        <div className="card-dark p-8 text-center text-gray-400">
          No submissions yet. Be the first to register and submit a solution.
        </div>
      )}

      {entries.length > 0 && (
        <>
          <Podium entries={entries.slice(0, 3)} />

          <div className="card-dark overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-800/50">
                    <th className="px-6 py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      {t('leaderboard.rank')}
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      {t('leaderboard.user')}
                    </th>
                    <th className="px-6 py-4 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">
                      {t('leaderboard.score')}
                    </th>
                    <th className="px-6 py-4 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Solved
                    </th>
                    <th className="px-6 py-4 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Tokens left
                    </th>
                    <th className="px-6 py-4 text-center text-xs font-medium text-gray-400 uppercase tracking-wider">
                      {t('leaderboard.lastSubmission')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {entries.map((entry) => (
                    <tr
                      key={entry.user_id}
                      className={`hover:bg-gray-800/50 transition-colors ${getRankStyle(entry.rank)}`}
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {getRankIcon(entry.rank)}
                          <span className={`font-bold ${entry.rank <= 3 ? 'text-white' : 'text-gray-400'}`}>
                            #{entry.rank}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center">
                            <span className="text-white text-sm font-medium">
                              {entry.username.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div>
                            <p className="font-medium text-white">{entry.username}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <span className="font-bold text-white">{entry.score}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1 text-green-400">
                          <CheckCircle className="w-4 h-4" />
                          {entry.problems_solved}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center text-gray-400 font-mono">
                        {entry.remaining_tokens.toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1 text-gray-400">
                          <Clock className="w-4 h-4" />
                          {relativeTime(entry.last_submission_at)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
