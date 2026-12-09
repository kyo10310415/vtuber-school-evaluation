import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transformSync } from 'esbuild';

const marker = 'SYNTHETIC_PRIVATE_DOCUMENT_SENTINEL';
const google = readFileSync(new URL('../src/lib/google-client.ts', import.meta.url), 'utf8');
const start = google.indexOf('export async function fetchDocumentsInFolderByMonth(');
const end = google.indexOf('export async function fetchAnalyticsTargetStudents(', start);
assert.ok(start >= 0 && end > start);
const googleCode = transformSync(google.slice(start, end), { loader: 'ts', format: 'cjs' }).code;
const gemini = readFileSync(new URL('../src/lib/gemini-client.ts', import.meta.url), 'utf8');
const geminiCode = transformSync(gemini.slice(gemini.indexOf('export class GeminiAnalyzer')), { loader: 'ts', format: 'cjs' }).code;
function logger(logs) {
  return Object.fromEntries(['log', 'warn', 'error'].map(level => [level, (...args) => logs.push(args)]));
}
function safe(logs) { assert.equal(JSON.stringify(logs).includes(marker), false); }
function googleFixture({ exportFailure = false, exportText } = {}) {
  const logs = [], requests = [];
  const fallback = marker + '-speaker: ' + marker + '-fallback';
  const text = exportText ?? [marker + '-speaker: ' + marker + '-first', 'Speaker: second', 'Tutor: third'].join('\n');
  const box = { module: { exports: {} }, console: logger(logs),
    getAccessToken: async () => marker + '-token', extractFolderId: () => marker + '-folder',
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (url.includes('/export?')) {
        if (exportFailure) throw new Error(marker + '-provider-error');
        return { ok: true, text: async () => text };
      }
      return { ok: true, json: async () => url.includes('/drive/v3/files?')
        ? { files: [{ id: marker + '-id', name: marker + ' - 2026/09/01' }, { id: 'other', name: 'Other - 2026/08/01' }] }
        : { title: marker + '-title', tabs: [{ tabProperties: { title: marker + '-tab' } }],
            body: { content: [{ paragraph: { elements: [{ textRun: { content: fallback } }] } }] } } };
    },
  };
  vm.runInNewContext(googleCode, box);
  return { api: box.module.exports, logs, requests, text, fallback };
}
test('actual month/document fetch preserves names, IDs, transcript and messages without console previews', async () => {
  const f = googleFixture();
  const rows = await f.api.fetchDocumentsInFolderByMonth('synthetic-account', 'synthetic-folder', '2026-09');
  assert.equal(rows.length, 1); assert.equal(rows[0].id === marker + '-id', true);
  assert.equal(rows[0].name === marker + ' - 2026/09/01', true);
  const doc = await f.api.fetchDocumentContent('synthetic-account', marker + '-id');
  assert.equal(doc.title === marker + '-title', true);
  assert.equal(doc.documentId === marker + '-id', true);
  assert.equal(doc.content === f.text, true);
  assert.equal(doc.messages.length, 3);
  assert.equal(doc.messages[0].content === marker + '-first', true);
  assert.equal(f.requests.length, 3); safe(f.logs);
  assert.equal(f.logs.some(args => args[0] === '[parseMessages] Parsed messages count:' && args[1] === 3), true);
});
test('actual document export exception keeps body fallback and never logs provider exception or body', async () => {
  const f = googleFixture({ exportFailure: true });
  const doc = await f.api.fetchDocumentContent('synthetic-account', marker + '-id');
  assert.equal(doc.content.trim() === f.fallback, true);
  assert.equal(doc.messages.length, 1); safe(f.logs);
  assert.equal(f.logs.some(args => args[0] === '[fetchDocumentContent] Export failed; using document body fallback'), true);
});

test('blank lines before a transcript end marker do not drop preceding dialogue', async () => {
  const f = googleFixture({ exportText: [
    'メモの見出し', '先生: 質問です', '生徒: 回答です', '', '',
    '00:00:04 文字起こしが終了しました', 'この行は文字起こし外です',
  ].join('\r\n') });
  const doc = await f.api.fetchDocumentContent('synthetic-account', 'synthetic-document');
  assert.equal(doc.messages.length, 2);
  assert.equal(doc.messages[0].content, '質問です');
  assert.equal(doc.messages[1].content, '回答です');
  safe(f.logs);
});
function geminiFixture(fail, comprehension = { grade: 'C', correctAnswers: 2, totalQuestions: 7 }) {
  const logs = [], prompts = [], calls = [], delays = [];
  const box = { module: { exports: {} }, console: logger(logs),
    setTimeout: (callback, delay) => { delays.push(delay); callback(); },
    GoogleGenerativeAI: class { getGenerativeModel(options) { calls.push(options); return { generateContent: async prompt => {
      prompts.push(prompt);
      const status = Array.isArray(fail) ? fail[prompts.length - 1] : undefined;
      if (status) throw Object.assign(new Error(marker), { status });
      if (fail === 'quota') throw Object.assign(new Error(marker), { status: 429, errorDetails: [{ violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests' }] }] });
      if (fail === true) throw new Error(marker + '-provider-error');
      return { response: { text: () => '```json\n' + JSON.stringify(fail === 'incomplete' ? {} : { lateness: { grade: 'S' }, mission: { grade: 'a', reason: marker + '-reason' }, activeListening: { grade: 'B' }, comprehension }) + '\n```' } };
    } }; } },
  };
  vm.runInNewContext(geminiCode, box);
  return { analyzer: new box.module.exports.GeminiAnalyzer('synthetic-key'), logs, prompts, calls, delays };
}
const memo = { documentId: marker + '-id', title: marker + '-title', content: marker,
  messages: [{ speaker: marker + '-speaker', content: marker + '-message' }] };
test('scheduled Gemini analysis retries only transient request failures with bounded delays', async () => {
  const recovered = geminiFixture([500, 503]);
  const result = await recovered.analyzer.analyzeTrainingSession(memo, { retryTransient: true });
  assert.equal(result.mission.grade, 'A');
  assert.equal(recovered.prompts.length, 3);
  assert.ok(recovered.delays[0] >= 1000 && recovered.delays[0] < 1250);
  assert.ok(recovered.delays[1] >= 2000 && recovered.delays[1] < 2250);
  safe(recovered.logs);

  for (const [statuses, retryTransient, attempts] of [
    [[503, 503, 503, 503], true, 3],
    [[429], true, 1],
    [[400], true, 1],
    [[503], false, 1],
  ]) {
    const f = geminiFixture(statuses);
    await assert.rejects(() => f.analyzer.analyzeTrainingSession(memo, { retryTransient }),
      statuses[0] === 429 ? /利用上限/ : /分析に失敗/);
    assert.equal(f.prompts.length, attempts);
    assert.equal(f.delays.length, attempts - 1);
    safe(f.logs);
  }
});

test('actual Gemini analysis keeps private prompt and parsed response while logging only phases and lengths', async () => {
  const f = geminiFixture(false); const result = await f.analyzer.analyzeTrainingSession(memo);
  assert.equal(f.prompts.length, 1); assert.equal(f.prompts[0].includes(marker + '-message'), true);
  assert.equal(result.mission.grade, 'A'); assert.equal(result.mission.reason === marker + '-reason', true);
  assert.equal(result.comprehension.totalQuestions, 7);
  assert.equal(result.comprehension.correctAnswers, 2);
  assert.equal(f.calls[0].model, 'gemini-2.5-flash'); safe(f.logs);
  assert.equal(f.logs.some(args => args[0] === '[GeminiAnalyzer] Response text length:' && args[1] > 0), true);
});

test('comprehension is unevaluated without a question and rejects inconsistent counts', async () => {
  const undetermined = geminiFixture(false, { grade: null, correctAnswers: 0, totalQuestions: 0 });
  const result = await undetermined.analyzer.analyzeTrainingSession(memo);
  assert.equal(result.comprehension.grade, null);
  assert.equal(result.comprehension.totalQuestions, 0);

  const inconsistent = geminiFixture(false, { grade: 'S', correctAnswers: 3, totalQuestions: 2 });
  await assert.rejects(() => inconsistent.analyzer.analyzeTrainingSession(memo), /分析に失敗/);
});
test('Gemini failures and incomplete grades cannot become stored evaluation results', async () => {
  for (const failure of [true, 'incomplete', 'quota']) {
    const f = geminiFixture(failure);
    await assert.rejects(() => f.analyzer.analyzeTrainingSession(memo),
      failure === 'quota' ? /利用上限/ : /分析に失敗/);
    assert.equal(f.prompts.length, 1); safe(f.logs);
    if (failure === 'quota') {
      assert.ok(JSON.stringify(f.logs).includes('generate_content_free_tier_requests'));
    }
  }
  const f = geminiFixture(false);
  await assert.rejects(() => f.analyzer.analyzeTrainingSession({ ...memo, messages: [] }), /発言がありません/);
  assert.equal(f.prompts.length, 0);
});
