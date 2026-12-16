import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { getPgPool } from '@/lib/db/pg';

/**
 * Pre-drive readiness check for an examination.
 * Verifies PostgreSQL connectivity, round question bank counts, and round timing/pass criteria.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  try {
    const { examId } = await params;

    let dbConnected = false;
    try {
      const pool = getPgPool();
      await pool.query('SELECT 1');
      dbConnected = true;
    } catch {
      dbConnected = false;
    }

    const exam = await db.getExaminationById(examId);
    if (!exam) {
      return NextResponse.json({ success: false, error: 'Examination not found' }, { status: 404 });
    }

    const rounds = await db.getRoundsByExamId(exam.id);
    rounds.sort((a, b) => a.round_number - b.round_number);

    const warnings: string[] = [];
    if (!dbConnected) {
      warnings.push('PostgreSQL is not reachable. Server is running in fallback memory mode.');
    }

    const roundChecks = await Promise.all(
      rounds.map(async (r) => {
        const approvedQuestions = await db.getQuestionsByRoundId(r.id, false);
        const allQuestions = await db.getQuestionsByRoundId(r.id, true);

        if (approvedQuestions.length === 0) {
          warnings.push(`Round ${r.round_number} (${r.name}) has 0 approved questions.`);
        } else if (approvedQuestions.length < r.total_questions) {
          warnings.push(
            `Round ${r.round_number} (${r.name}) has ${approvedQuestions.length} approved questions, fewer than total_questions (${r.total_questions}).`
          );
        }

        if (r.qualifying_marks > r.total_marks) {
          warnings.push(
            `Round ${r.round_number} (${r.name}) qualifying marks (${r.qualifying_marks}) exceed total marks (${r.total_marks}).`
          );
        }

        if (r.duration_minutes <= 0) {
          warnings.push(`Round ${r.round_number} (${r.name}) has invalid duration (${r.duration_minutes} mins).`);
        }

        return {
          roundId: r.id,
          roundNumber: r.round_number,
          name: r.name,
          approvedQuestions: approvedQuestions.length,
          totalBankQuestions: allQuestions.length,
          servedPerCandidate: r.total_questions,
          samplingStrategy: r.question_selection_strategy,
          durationMinutes: r.duration_minutes,
          nextRoundDelaySeconds: r.next_round_delay_seconds ?? 60,
          qualifyingMarks: r.qualifying_marks,
          totalMarks: r.total_marks,
        };
      })
    );

    return NextResponse.json({
      success: true,
      data: {
        ready: dbConnected && warnings.length === 0,
        dbConnected,
        examId: exam.id,
        slug: exam.slug,
        name: exam.name,
        warnings,
        rounds: roundChecks,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to check exam readiness';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
