'use client';

import * as React from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Navbar } from '@/components/common/navbar';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
  CheckCircle2,
  XCircle,
  Award,
  ArrowRight,
  Clock,
  Layers,
  ShieldCheck,
  ShieldAlert,
  Check,
  Wifi,
  Eye,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatTimeRemaining, appendStudentIdToUrl } from '@/lib/utils';
import { ExaminationResult, RoundQualification, Student, ExaminationRound } from '@/types';
import { CertificateModal } from '@/components/exam/certificate-modal';
import { sounds } from '@/lib/audio/sound-effects';

function StudentResultContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const slug = params.examSlug as string;
  const attemptId = searchParams.get('attemptId');

  const [loading, setLoading] = React.useState(true);
  const [result, setResult] = React.useState<ExaminationResult | null>(null);
  const [qualification, setQualification] = React.useState<RoundQualification | null>(null);
  const [exam, setExam] = React.useState<any>(null);
  const [currentRound, setCurrentRound] = React.useState<ExaminationRound | null>(null);
  const [student, setStudent] = React.useState<Student | null>(null);
  const urlSid = searchParams.get('sid');
  const [activeSid, setActiveSid] = React.useState<string | null>(urlSid);
  const [isDisqualified, setIsDisqualified] = React.useState(false);

  // 1-minute (60 seconds) countdown timer before automatic transition to next round
  const [countdownSeconds, setCountdownSeconds] = React.useState<number>(60);
  const [readinessModalOpen, setReadinessModalOpen] = React.useState(false);
  const [readinessAgreed, setReadinessAgreed] = React.useState(false);
  const [certModalOpen, setCertModalOpen] = React.useState(false);

  React.useEffect(() => {
    async function loadResult() {
      try {
        setLoading(true);
        const isDisqParam = searchParams.get('disqualified') === 'true';
        if (isDisqParam) {
          setIsDisqualified(true);
        }

        const examRes = await fetch('/api/examinations');
        const examJson = await examRes.json();
        const found = examJson.data?.find((e: any) => e.slug === slug);
        if (found) {
          setExam(found);
          const resolvedSid = urlSid || localStorage.getItem(`exam_reg_${found.id}`);
          if (resolvedSid) {
            setActiveSid(resolvedSid);
            localStorage.setItem(`exam_reg_${found.id}`, resolvedSid);
            if (typeof window !== 'undefined') {
              const updatedUrl = appendStudentIdToUrl(window.location.pathname + window.location.search, resolvedSid);
              if (updatedUrl !== window.location.pathname + window.location.search) {
                window.history.replaceState(null, '', updatedUrl);
              }
            }
          }
        }

        const storedStudent = found ? localStorage.getItem(`exam_student_${found.id}`) : null;
        if (storedStudent) {
          try {
            const parsedSt = JSON.parse(storedStudent);
            setStudent(parsedSt);
            if (parsedSt.status === 'disqualified') setIsDisqualified(true);
          } catch {}
        }

        if (isDisqParam) {
          setLoading(false);
          return;
        }

        if (!attemptId) {
          toast.error('No attempt ID provided.');
          setLoading(false);
          return;
        }

        // Check local storage for direct submission result (normalize { result, qualification, round } shape)
        let directResult: any = null;
        if (typeof window !== 'undefined') {
          try {
            const storedRes = localStorage.getItem(`mentneo_result_${attemptId}`);
            if (storedRes) {
              const parsed = JSON.parse(storedRes);
              directResult = parsed?.result
                ? {
                    ...parsed.result,
                    roundNumber: parsed.round?.round_number ?? parsed.result?.roundNumber,
                  }
                : parsed;
            }
          } catch {}
        }

        // Fetch live results for the exam
        if (found) {
          let resultsRes = await fetch(`/api/examinations/${found.id}/results`);
          let resultsJson = await resultsRes.json();
          let myRow = resultsJson.success && resultsJson.data?.rows
            ? resultsJson.data.rows.find((r: any) => r.attemptId === attemptId)
            : null;

          // Self-heal: if monitoring still shows in_progress while student reached /result, finalize submission now
          if (myRow && myRow.attemptStatus === 'in_progress') {
            try {
              const subRes = await fetch(`/api/attempts/${attemptId}/submit`, { method: 'POST' });
              const subJson = await subRes.json();
              if (subRes.ok && subJson.success && subJson.data?.result) {
                directResult = {
                  ...subJson.data.result,
                  roundNumber: subJson.data.round?.round_number ?? myRow.roundNumber,
                };
                resultsRes = await fetch(`/api/examinations/${found.id}/results`);
                resultsJson = await resultsRes.json();
                myRow = resultsJson.success && resultsJson.data?.rows
                  ? resultsJson.data.rows.find((r: any) => r.attemptId === attemptId)
                  : myRow;
              }
            } catch {}
          }

          const activeResult = (myRow && myRow.attemptStatus !== 'in_progress') ? myRow : (directResult || myRow);
          if (activeResult) {
            const scoreVal = activeResult.score ?? 0;
            const totalVal = activeResult.totalMarks || activeResult.total_marks || 30;
            const qualVal = activeResult.qualifyingMarks || activeResult.qualifying_marks || 10;
            const isQual = Boolean(activeResult.isQualified ?? activeResult.is_qualified ?? (scoreVal >= qualVal));
            const roundNum = activeResult.roundNumber || 1;

            setResult({
              id: `res-${attemptId}`,
              attempt_id: attemptId,
              registration_id: activeResult.registration_id || '',
              round_id: activeResult.round_id || '',
              correct_count: activeResult.correct_count ?? Math.round(scoreVal),
              wrong_count: activeResult.wrong_count ?? 0,
              unanswered_count: activeResult.unanswered_count ?? 0,
              score: scoreVal,
              total_marks: totalVal,
              qualifying_marks: qualVal,
              is_qualified: isQual,
              evaluated_at: activeResult.evaluated_at || activeResult.submittedAt || new Date().toISOString(),
            });

            setQualification({
              id: `qual-${attemptId}`,
              registration_id: activeResult.registration_id || '',
              round_id: activeResult.round_id || '',
              qualified: isQual,
              next_round_number: isQual ? roundNum + 1 : null,
              qualified_at: new Date().toISOString(),
            });

            const r = (found.rounds || []).find((rnd: any) => rnd.round_number === roundNum);
            if (r) {
              setCurrentRound(r);
              const submittedTime = activeResult.evaluated_at || activeResult.submittedAt || new Date().toISOString();
              const delaySec = r.next_round_delay_seconds || 60;
              const scheduledStart = new Date(new Date(submittedTime).getTime() + delaySec * 1000).getTime();
              const remainingCountdown = Math.max(0, Math.floor((scheduledStart - Date.now()) / 1000));
              setCountdownSeconds(remainingCountdown);

              if (isQual && roundNum < (found.rounds?.length || 1) && remainingCountdown <= 0) {
                const sidToUse = urlSid || activeResult.registration_id || activeResult.registrationId || localStorage.getItem(`exam_reg_${found.id}`);
                router.push(appendStudentIdToUrl(`/exam/${slug}/round/${roundNum + 1}`, sidToUse));
                return;
              }
            }

            if (isQual) {
              try {
                sounds.playQualificationChime();
              } catch {}
            }
          }
        }
      } catch {
        toast.error('Failed to load examination results.');
      } finally {
        setLoading(false);
      }
    }

    loadResult();
  }, [slug, attemptId]);

  // Live 1-minute countdown timer for qualified students
  React.useEffect(() => {
    if (!result?.is_qualified || !qualification?.next_round_number) return;

    const nextRoundNum = qualification.next_round_number;
    const timer = setInterval(() => {
      setCountdownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          // Auto-start next round after 1 minute countdown
          router.push(appendStudentIdToUrl(`/exam/${slug}/round/${nextRoundNum}`, activeSid || result?.registration_id));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [result, qualification, router, slug]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50/50">
        <Navbar />
        <div className="flex-1 max-w-3xl w-full mx-auto p-8 animate-pulse space-y-6">
          <div className="h-48 bg-gray-200 rounded-xl" />
          <div className="h-64 bg-gray-200 rounded-xl" />
        </div>
      </div>
    );
  }

  const isQualified = result?.is_qualified ?? false;
  const nextRoundNumber = qualification?.next_round_number;
  const nextRound = exam?.rounds?.find((r: any) => r.round_number === nextRoundNumber);

  const handleStartNextRound = () => {
    if (!nextRoundNumber) return;
    router.push(appendStudentIdToUrl(`/exam/${slug}/round/${nextRoundNumber}`, activeSid || result?.registration_id));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9fe] dark:bg-[#0d0c1d] text-[#1d1a4a] dark:text-[#f4f3ff] transition-colors">
      <Navbar />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {isDisqualified ? (
          <div className="rounded-2xl border border-rose-200 bg-white dark:bg-zinc-900 p-6 sm:p-10 text-center shadow-xs">
            <div className="flex justify-center mb-4">
              <div className="w-16 h-16 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <ShieldAlert className="w-8 h-8" />
              </div>
            </div>

            <Badge variant="danger" size="md" className="mb-3 uppercase font-mono tracking-wider font-bold">
              Status: Disqualified / Failed
            </Badge>

            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mb-2">
              Candidate Test Access Revoked
            </h1>

            <p className="text-sm text-gray-600 dark:text-gray-400 max-w-lg mx-auto mb-6 leading-relaxed">
              You have been disqualified from this examination by the examination invigilator / proctor due to proctoring policy enforcement or administrator directive. You are not eligible to continue or re-attempt.
            </p>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 max-w-md mx-auto text-left text-xs text-rose-950 space-y-2 font-mono">
              <div><span className="text-rose-600 font-semibold uppercase">Examination:</span> {exam?.name || slug}</div>
              {student && (
                <>
                  <div><span className="text-rose-600 font-semibold uppercase">Candidate:</span> {student.full_name}</div>
                  <div><span className="text-rose-600 font-semibold uppercase">Roll / Login ID:</span> {student.roll_number}</div>
                </>
              )}
              <div><span className="text-rose-600 font-semibold uppercase">Verdict:</span> Permanent Disqualification</div>
            </div>
          </div>
        ) : (
          <>
            {/* Outcome Header Banner */}
            <div
              className={`rounded-2xl border p-5 sm:p-8 text-center transition-all shadow-xs ${
                isQualified ? 'border-emerald-200 bg-white' : 'border-gray-200 bg-white'
              }`}
            >
          <div className="flex justify-center mb-4">
            {isQualified ? (
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-7 h-7" />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <XCircle className="w-7 h-7" />
              </div>
            )}
          </div>

          <Badge variant={isQualified ? 'success' : 'danger'} size="md" className="mb-3">
            {isQualified
              ? !nextRound
                ? `Round ${currentRound?.round_number || 1} Complete — All Rounds Cleared`
                : `Round ${currentRound?.round_number || 1} Complete — Qualified for Round ${nextRoundNumber}`
              : `Round ${currentRound?.round_number || 1} Complete — Did Not Qualify`}
          </Badge>

          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
            {isQualified
              ? !nextRound
                ? `Round ${currentRound?.round_number || 1} Complete! Congratulations, You Pass!`
                : `Round ${currentRound?.round_number || 1} Complete! Congratulations!`
              : `Round ${currentRound?.round_number || 1} Assessment Completed`}
          </h1>

          <p className="mt-3 text-sm text-gray-600 max-w-lg mx-auto leading-relaxed">
            {isQualified
              ? !nextRound
                ? `Congratulations! You have successfully passed and completed all rounds of this examination. There are no further rounds. Your final score has been submitted for institutional merit ranking.`
                : currentRound?.success_message ||
                  `You have successfully passed ${currentRound?.name || 'this round'} with a qualifying score.`
              : currentRound?.failure_message ||
                `Thank you for applying. You have not achieved the minimum qualification marks. Best of luck for future assessments.`}
          </p>

          {/* Qualified & Final Round Confirmation (No Round 3) */}
          {isQualified && !nextRound && (
            <div className="mt-6 p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-xs text-emerald-950 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-md mx-auto">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Examination Complete:</strong> Successfully qualified in all rounds.
                </span>
              </div>
              <div className="font-mono font-bold text-emerald-800 bg-white px-2.5 py-1 rounded border border-emerald-200">
                Merit List Eligible
              </div>
            </div>
          )}

          {/* Qualified Countdown Notice for Next Round */}
          {isQualified && nextRound && (
            <div className="mt-6 p-4 rounded-xl border border-emerald-300 bg-emerald-50/80 text-xs text-emerald-950 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-xl mx-auto shadow-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Next Round: <strong>Round {nextRound.round_number} ({nextRound.name})</strong>
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="font-mono font-bold text-xs text-emerald-800 bg-white px-2.5 py-1 rounded border border-emerald-200">
                  Starts in {formatTimeRemaining(countdownSeconds)}
                </div>
                <Button
                  size="sm"
                  onClick={() => router.push(`/exam/${slug}/round/${nextRound.round_number}`)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider px-3 h-8 gap-1 cursor-pointer"
                >
                  <span>Start Now</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Student Identifiers */}
          {student && (
            <div className="mt-6 pt-6 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-6 text-xs text-gray-500">
              <div>
                <span className="text-gray-400 block font-semibold uppercase tracking-wider text-[10px]">
                  Candidate Name
                </span>
                <span className="font-semibold text-gray-900">{student.full_name}</span>
              </div>
              <div className="hidden sm:block w-px h-6 bg-gray-200" />
              <div>
                <span className="text-gray-400 block font-semibold uppercase tracking-wider text-[10px]">
                  Login Identifier
                </span>
                <span className="font-semibold text-gray-900 font-mono">
                  {student.login_id || student.roll_number}
                </span>
              </div>
            </div>
          )}

          {/* Official Certificate & Scorecard Trigger */}
          {isQualified && (
            <div className="mt-6 pt-5 border-t border-gray-100 flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCertModalOpen(true)}
                className="gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer shadow-xs"
              >
                <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>View Official Scorecard &amp; Credential</span>
              </Button>
            </div>
          )}
        </div>

        {/* Score Breakdown Card */}
        {result && (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Award className="w-4 h-4 text-gray-700" />
                <span>Performance Evaluation Summary</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl border border-gray-200 bg-gray-50 text-center">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold block">
                    Marks Awarded
                  </span>
                  <span className="text-xl font-bold text-gray-900 mt-1 block">
                    {result.score} / {result.total_marks}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold block">
                    Pass Mark Required
                  </span>
                  <span className="text-xl font-bold text-emerald-700 mt-1 block">
                    {result.qualifying_marks}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold block">
                    Percentage
                  </span>
                  <span className="text-xl font-bold text-gray-900 mt-1 block">
                    {result.total_marks > 0 ? Math.round((result.score / result.total_marks) * 100) : 0}%
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold block">
                    Final Result
                  </span>
                  <span
                    className={`text-xl font-bold mt-1 block ${
                      isQualified ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {isQualified ? 'Passed' : 'Failed'}
                  </span>
                </div>
              </div>

              <p className="text-xs text-gray-500 text-center">
                Scoring was authoritatively executed on the server and committed to transactional storage.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Actions Bar */}
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <Link href="/exam" className="w-full sm:w-auto">
            <Button variant="outline" size="md" className="w-full sm:w-auto text-xs font-semibold uppercase tracking-wider">
              Return to Examinations
            </Button>
          </Link>

          {isQualified && nextRoundNumber && nextRound ? (
            <Button
              size="md"
              onClick={handleStartNextRound}
              className="w-full sm:w-auto text-xs font-semibold uppercase tracking-wider gap-2 h-11 px-6"
            >
              <span>Start Round {nextRoundNumber} Immediately</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          ) : null}
        </div>

        {/* Pre-Round Privacy & Environment Readiness Checklist Dialog */}
        <Dialog
          isOpen={readinessModalOpen}
          onClose={() => setReadinessModalOpen(false)}
          title={`Pre-Flight Readiness: Round ${nextRoundNumber}`}
          description="Confirm your environment and integrity readiness before beginning this evaluation."
        >
          <div className="space-y-4 pt-2">
            <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50 space-y-2 text-xs text-gray-700">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Single candidate presence confirmed. No unauthorized persons in room.</span>
              </div>
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Stable internet connection active. Local answer autosaving enabled.</span>
              </div>
              {nextRound?.allow_tab_switch ? (
                <div className="p-3 rounded-lg border border-sky-300 bg-sky-50 text-xs text-sky-950 flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">AI & External Research Permitted:</span>
                    <span>You are permitted to switch tabs, browse reference documentation, and use AI tools during Round {nextRoundNumber}.</span>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Fullscreen and focus monitoring strictly enforced.</span>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer text-xs text-gray-700 pt-2 leading-relaxed">
              <input
                type="checkbox"
                checked={readinessAgreed}
                onChange={(e) => setReadinessAgreed(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded border-gray-300 text-gray-900 focus:ring-gray-900 cursor-pointer"
              />
              <span>
                I confirm that my testing environment is prepared, and I agree to proceed directly into{' '}
                <strong>{nextRound?.name}</strong>.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReadinessModalOpen(false)}
                className="text-xs uppercase tracking-wider"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!readinessAgreed}
                onClick={handleStartNextRound}
                className="text-xs uppercase tracking-wider font-semibold gap-1.5"
              >
                <span>Enter Round {nextRoundNumber}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </Dialog>

        {/* Official Certificate Modal */}
        <CertificateModal
          open={certModalOpen}
          onClose={() => setCertModalOpen(false)}
          student={student}
          examName={exam?.name || 'Examination'}
          result={result}
        />
        </>
      )}
      </main>
    </div>
  );
}

export default function StudentResultPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center text-xs text-gray-400">
          Loading result data...
        </div>
      }
    >
      <StudentResultContent />
    </React.Suspense>
  );
}
