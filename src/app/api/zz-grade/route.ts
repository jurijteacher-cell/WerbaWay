import { NextResponse, type NextRequest } from 'next/server';
import { loadMockExam } from '@/lib/mock-exam/core';
import { gradeExamWriting } from '@/lib/mock-exam/writing-grade';
import texts from './texts.json';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export async function GET(req: NextRequest) {
  if (process.env.VERCEL_ENV === 'production') return new NextResponse('Not found', { status: 404 });
  const t = (texts as Record<string, { a: string; b: string }>)[req.nextUrl.searchParams.get('t') ?? ''];
  if (!t) return new NextResponse('Not found', { status: 404 });
  const exam = loadMockExam('pl-b2-probny-01')!;
  return NextResponse.json(await gradeExamWriting(exam, { 'pi1:choice': 'z1', 'pi1:z1a': t.a, 'pi1:z1b': t.b }, 'uk'));
}
