import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';

// ---------------------------------------------------------------- shapes
export interface Criterion { id: string; label: string; maxScore: number; weight: number }
export type RoundStatus = 'DRAFT' | 'OPEN' | 'CLOSED';

export interface TeamMemberRow { userId: string; name: string; email: string; isLeader: boolean }
export interface TeamRow { id: string; name: string; joinCode: string; capacity: number; subEventId: string | null; members: TeamMemberRow[]; locked: boolean }

export interface Round {
  id: string; name: string; subEventId: string | null; status: RoundStatus; criteria: Criterion[];
  resultsPublished: boolean; showComments: boolean;
  judges: { id: string; name: string; email: string }[]; entries: number; scoresGiven: number;
}

export interface BoardRow {
  teamId: string; name: string; total: number | null; rank: number | null; judges: number; expectedJudges: number;
  criteria: Record<string, number>;
  scores: { judge: string; total: number; values: Record<string, number>; comment: string | null }[];
}
export interface Leaderboard {
  round: { id: string; name: string; status: RoundStatus; resultsPublished: boolean; showComments: boolean };
  criteria: Criterion[]; rows: BoardRow[];
}

export interface JudgeRound { roundId: string; name: string; status: RoundStatus; event: { name: string; slug: string } | null; teams: number; scored: number }
export interface JudgeDetail {
  round: { id: string; name: string; status: RoundStatus };
  event: { name: string; slug: string } | null;
  criteria: Criterion[];
  teams: { teamId: string; name: string; members: string[]; values: Record<string, number> | null; comment: string; total: number | null }[];
}

// ---------------------------------------------------------------- organizer: teams
const tBase = (o: string, e: string) => `/organizations/${o}/events/${e}/teams`;
const tKey = (o: string, e: string) => ['teams', o, e] as const;

export const useTeams = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: tKey(o, e), queryFn: () => api<{ teams: TeamRow[] }>(tBase(o, e)).then((r) => r.teams), enabled });
export const useUnassigned = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: [...tKey(o, e), 'unassigned'], queryFn: () => api<{ people: { id: string; name: string; email: string }[] }>(`${tBase(o, e)}/unassigned`).then((r) => r.people), enabled });

export function useTeamMutations(o: string, e: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: tKey(o, e) });
  return {
    create: useMutation({ mutationFn: (v: { name: string; capacity?: number; memberUserIds: string[] }) => api(tBase(o, e), { method: 'POST', body: v }), onSuccess: done }),
    update: useMutation({ mutationFn: (v: { id: string; patch: { name?: string; capacity?: number } }) => api(`${tBase(o, e)}/${v.id}`, { method: 'PATCH', body: v.patch }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api(`${tBase(o, e)}/${id}`, { method: 'DELETE' }), onSuccess: done }),
    addMember: useMutation({ mutationFn: (v: { id: string; userId: string }) => api(`${tBase(o, e)}/${v.id}/members`, { method: 'POST', body: { userId: v.userId } }), onSuccess: done }),
    removeMember: useMutation({ mutationFn: (v: { id: string; userId: string }) => api(`${tBase(o, e)}/${v.id}/members/${v.userId}`, { method: 'DELETE' }), onSuccess: done }),
  };
}

// ---------------------------------------------------------------- organizer: judging
const jBase = (o: string, e: string) => `/organizations/${o}/events/${e}/judging/rounds`;
const jKey = (o: string, e: string) => ['judging', o, e] as const;

export const useRounds = (o: string, e: string, enabled = true) =>
  useQuery({ queryKey: jKey(o, e), queryFn: () => api<{ rounds: Round[] }>(jBase(o, e)).then((r) => r.rounds), enabled });
export const useRoundEntries = (o: string, e: string, roundId: string) =>
  useQuery({ queryKey: [...jKey(o, e), 'entries', roundId], queryFn: () => api<{ teams: { id: string; name: string }[] }>(`${jBase(o, e)}/${roundId}/entries`).then((r) => r.teams) });
export const useLeaderboard = (o: string, e: string, roundId: string, enabled: boolean) =>
  useQuery({ queryKey: [...jKey(o, e), 'board', roundId], queryFn: () => api<Leaderboard>(`${jBase(o, e)}/${roundId}/leaderboard`), enabled });

export function useRoundMutations(o: string, e: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: jKey(o, e) });
  return {
    create: useMutation({ mutationFn: (v: { name: string; criteria: Criterion[] }) => api(jBase(o, e), { method: 'POST', body: v }), onSuccess: done }),
    update: useMutation({ mutationFn: (v: { id: string; patch: Partial<Pick<Round, 'name' | 'criteria' | 'showComments'>> }) => api(`${jBase(o, e)}/${v.id}`, { method: 'PATCH', body: v.patch }), onSuccess: done }),
    remove: useMutation({ mutationFn: (id: string) => api(`${jBase(o, e)}/${id}`, { method: 'DELETE' }), onSuccess: done }),
    judges: useMutation({ mutationFn: (v: { id: string; userIds: string[] }) => api(`${jBase(o, e)}/${v.id}/judges`, { method: 'PUT', body: { userIds: v.userIds } }), onSuccess: done }),
    addEntries: useMutation({ mutationFn: (v: { id: string; body: { all: true } | { teamIds: string[] } | { fromRoundId: string; top: number } }) => api<{ added: number }>(`${jBase(o, e)}/${v.id}/entries`, { method: 'POST', body: v.body }), onSuccess: done }),
    removeEntry: useMutation({ mutationFn: (v: { id: string; teamId: string }) => api(`${jBase(o, e)}/${v.id}/entries/${v.teamId}`, { method: 'DELETE' }), onSuccess: done }),
    status: useMutation({ mutationFn: (v: { id: string; status: RoundStatus }) => api(`${jBase(o, e)}/${v.id}/status`, { method: 'PUT', body: { status: v.status } }), onSuccess: done }),
    publish: useMutation({ mutationFn: (v: { id: string; published: boolean }) => api(`${jBase(o, e)}/${v.id}/publish`, { method: 'PUT', body: { published: v.published } }), onSuccess: done }),
  };
}

// ---------------------------------------------------------------- judge (own side)
export const useJudgeRounds = (enabled = true) =>
  useQuery({ queryKey: ['me', 'judging'], queryFn: () => api<{ rounds: JudgeRound[] }>('/me/judging').then((r) => r.rounds), enabled });
export const useJudgeRound = (roundId: string) =>
  useQuery({ queryKey: ['me', 'judging', roundId], queryFn: () => api<JudgeDetail>(`/me/judging/rounds/${roundId}`), retry: false });
export function useSubmitScore(roundId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { teamId: string; values: Record<string, number>; comment: string }) => api(`/me/judging/rounds/${roundId}/teams/${v.teamId}`, { method: 'PUT', body: { values: v.values, comment: v.comment } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['me', 'judging', roundId] }); void qc.invalidateQueries({ queryKey: ['me', 'judging'], exact: true }); },
  });
}
