import test from 'node:test';
import assert from 'node:assert/strict';
import { addLearning, archiveWordFromSpelling, getDueReviews, isChineseSentence, submitReview, ARCHIVE_SHELVE_DAYS } from '../src/lib/wordService.ts';
import { addDays, today } from '../src/lib/date.ts';
import type { Child, ReviewLog, Sentence, Word } from '../src/lib/types.ts';
import type { Repo } from '../src/lib/repo.ts';

// 内存版 Repo：只实现 wordService 用到的读写，其余给空实现
class FakeRepo implements Repo {
  words: Word[] = [];
  sentences: Sentence[] = [];
  reviewLogs: ReviewLog[] = [];

  async listChildren(): Promise<Child[]> { return []; }
  async addChild(name: string): Promise<Child> {
    return { id: 'child-x', name, createdAt: new Date().toISOString() };
  }
  async addSentence(childId: string, text: string): Promise<Sentence> {
    const s: Sentence = { id: `s-${this.sentences.length + 1}`, childId, text, createdAt: new Date().toISOString() };
    this.sentences.push(s);
    return s;
  }
  async getSentences(childId: string): Promise<Sentence[]> {
    return this.sentences.filter((s) => s.childId === childId);
  }
  async getWords(childId: string): Promise<Word[]> {
    return this.words.filter((w) => w.childId === childId);
  }
  async upsertWord(word: Word): Promise<void> {
    const idx = this.words.findIndex((w) => w.id === word.id);
    if (idx >= 0) this.words[idx] = word;
    else this.words.push(word);
  }
  async updateExampleSentence(wordId: string, sentence: string): Promise<void> {
    const word = this.words.find((item) => item.id === wordId);
    if (word) word.exampleSentence = sentence;
  }
  async updatePronunciationExamples(wordId: string, examples: string[]): Promise<void> {
    const word = this.words.find((item) => item.id === wordId);
    if (word) word.pronunciationExamples = examples;
  }
  async deleteWord(wordId: string): Promise<void> {
    this.words = this.words.filter((w) => w.id !== wordId);
  }
  async deleteWords(wordIds: string[]): Promise<void> {
    const ids = new Set(wordIds);
    this.words = this.words.filter((w) => !ids.has(w.id));
  }
  async addReviewLog(log: ReviewLog): Promise<void> {
    this.reviewLogs.push(log);
  }
  async getReviewLogs(childId: string, wordId?: string): Promise<ReviewLog[]> {
    return this.reviewLogs.filter((l) => l.childId === childId && (wordId ? l.wordId === wordId : true));
  }
  async addFeedback(): Promise<void> {}
}

function makeWord(overrides: Partial<Word>): Word {
  return {
    id: `w-${Math.floor(Math.random() * 1e9)}`,
    childId: 'child-1',
    text: 'cat',
    lang: 'en',
    sentenceIds: [],
    firstLearnedAt: today(),
    needsSpelling: true,
    exampleSentence: null,
    pronunciationExamples: [],
    interval: 1,
    ef: 2.5,
    repetitions: 0,
    dueDate: today(),
    lastGrade: null,
    lastReviewedAt: null,
    pendingRetryCount: 0,
    spellingInterval: 0,
    spellingEf: 2.5,
    spellingRepetitions: 0,
    spellingDueDate: today(),
    spellingLastGrade: null,
    spellingLastReviewedAt: null,
    spellingPendingRetryCount: 0,
    volatilityRate: 0,
    ...overrides,
  };
}

test('spelling selection requires needsSpelling=true', async () => {
  const repo = new FakeRepo();
  repo.words = [
    makeWord({ id: 'kept', needsSpelling: true, repetitions: 4, spellingDueDate: today() }),
    makeWord({ id: 'removed', needsSpelling: false, repetitions: 4, spellingDueDate: today() }),
  ];
  const queue = await getDueReviews(repo, 'child-1', 'en', true, 0);
  assert.deepEqual(queue.map((w) => w.id), ['kept']);
});

test('archived word stays out of spelling queue even when spelling due date passes', async () => {
  const repo = new FakeRepo();
  const word = makeWord({ id: 'archived', repetitions: 4, spellingDueDate: today() });
  repo.words = [word];
  const archived = await archiveWordFromSpelling(repo, word);
  const queue = await getDueReviews(repo, 'child-1', 'en', true, 0);
  assert.equal(archived.needsSpelling, false);
  assert.equal(queue.length, 0);
});

test('reading selection ignores needsSpelling', async () => {
  const repo = new FakeRepo();
  repo.words = [
    makeWord({ id: 'read-anyway', needsSpelling: false, repetitions: 0, dueDate: today() }),
  ];
  const queue = await getDueReviews(repo, 'child-1', 'en', false, 0);
  assert.deepEqual(queue.map((w) => w.id), ['read-anyway']);
});

test('archiveWordFromSpelling lowers familiarity and postpones due date about one month', async () => {
  const repo = new FakeRepo();
  const word = makeWord({ id: 'w1', repetitions: 5, dueDate: today() });
  repo.words = [word];
  const updated = await archiveWordFromSpelling(repo, word);
  assert.equal(updated.needsSpelling, false);
  assert.equal(updated.repetitions, 2);
  assert.equal(updated.dueDate, addDays(today(), ARCHIVE_SHELVE_DAYS));
  assert.equal(repo.words[0].needsSpelling, false);
  // 暂缓期内不会出现在读复习队列
  const readingQueue = await getDueReviews(repo, 'child-1', 'en', false, 0);
  assert.equal(readingQueue.length, 0);
});

test('new words default to needsSpelling=true', async () => {
  const repo = new FakeRepo();
  const { newWords } = await addLearning(repo, 'child-1', 'cat, dog', 'en');
  assert.deepEqual(newWords, ['cat', 'dog']);
  assert.ok(repo.words.every((w) => w.needsSpelling === true));
  assert.ok(repo.words.every((w) => Array.isArray(w.pronunciationExamples)));
  assert.ok(repo.words.every((w) => w.pronunciationExamples.length === 0));
});

// 30 个逾期 10 天、已复习过的积压词
function makeBacklog(count: number): Word[] {
  return Array.from({ length: count }, (_, i) =>
    makeWord({
      id: `backlog-${i}`,
      text: `backlog-${String(i).padStart(2, '0')}`,
      repetitions: 1,
      lastGrade: 'mastered',
      dueDate: addDays(today(), -10),
    }),
  );
}

test('never-reviewed new word is reserved even when buried in overdue backlog', async () => {
  const repo = new FakeRepo();
  const buried = makeWord({ id: 'buried-new', text: 'buriednew', dueDate: addDays(today(), -5) });
  repo.words = [...makeBacklog(30), buried];
  // 旧逻辑下它排在 30 个更早到期的积压词之后，10 个名额轮不到它
  const queue = await getDueReviews(repo, 'child-1', 'en', false, 10);
  assert.equal(queue.length, 10);
  assert.ok(queue.some((w) => w.id === 'buried-new'));
});

test('without new words the cap still picks the most overdue words first', async () => {
  const repo = new FakeRepo();
  repo.words = makeBacklog(30);
  const queue = await getDueReviews(repo, 'child-1', 'en', false, 10);
  assert.equal(queue.length, 10);
  assert.ok(queue.every((w) => w.id.startsWith('backlog-')));
});

test('recently forgotten words (repetitions=0 but graded) do not take the new-word slot', async () => {
  const repo = new FakeRepo();
  const fresh = makeWord({ id: 'fresh-new', text: 'freshnew', dueDate: addDays(today(), -5) });
  const forgotten = makeWord({
    id: 'just-forgotten',
    text: 'justforgotten',
    repetitions: 0,
    lastGrade: 'forgotten',
    dueDate: addDays(today(), -5),
  });
  repo.words = [...makeBacklog(30), fresh, forgotten];
  const queue = await getDueReviews(repo, 'child-1', 'en', false, 10);
  assert.equal(queue.length, 10);
  // 新词保底名额只给「从未评过分」的词；刚彻底陌生的词走不稳定/逾期桶，不占新词名额
  assert.ok(queue.some((w) => w.id === 'fresh-new'));
  assert.ok(!queue.some((w) => w.id === 'just-forgotten'));
});

// —— 中文读：一半老词、一半新词（严格上限），优先确保所有字都出现过 ——

// 中文从未复习的新字：dueDate 越早表示等待越久，应优先入选
function makeZhNew(count: number, dueOffsetDays = 0): Word[] {
  return Array.from({ length: count }, (_, i) =>
    makeWord({
      id: `zh-new-${i}`,
      text: `新${i}`,
      lang: 'zh',
      repetitions: 0,
      lastGrade: null,
      dueDate: addDays(today(), dueOffsetDays - i),
    }),
  );
}

function makeZhBacklog(count: number): Word[] {
  return Array.from({ length: count }, (_, i) =>
    makeWord({
      id: `zh-old-${i}`,
      text: `老${i}`,
      lang: 'zh',
      repetitions: 1,
      lastGrade: 'mastered',
      dueDate: addDays(today(), -10),
    }),
  );
}

test('zh reading splits the daily cap half new / half old (strict)', async () => {
  const repo = new FakeRepo();
  repo.words = [...makeZhBacklog(30), ...makeZhNew(8)];
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 10);
  assert.equal(queue.length, 10);
  const news = queue.filter((w) => w.id.startsWith('zh-new-'));
  const olds = queue.filter((w) => w.id.startsWith('zh-old-'));
  assert.equal(news.length, 5);
  assert.equal(olds.length, 5);
});

test('zh reading: odd cap gives the extra slot to new words', async () => {
  const repo = new FakeRepo();
  repo.words = [...makeZhBacklog(30), ...makeZhNew(8)];
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 9);
  const news = queue.filter((w) => w.id.startsWith('zh-new-'));
  assert.equal(queue.length, 9);
  assert.equal(news.length, 5); // ceil(9/2)
});

test('zh reading: leftover slots go to old words when few new words exist', async () => {
  const repo = new FakeRepo();
  repo.words = [...makeZhBacklog(30), ...makeZhNew(2)];
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 10);
  const news = queue.filter((w) => w.id.startsWith('zh-new-'));
  assert.equal(queue.length, 10);
  assert.equal(news.length, 2);
});

test('zh reading: leftover slots go to new words when no old words are due', async () => {
  const repo = new FakeRepo();
  repo.words = makeZhNew(12);
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 10);
  assert.equal(queue.length, 10);
  assert.ok(queue.every((w) => w.id.startsWith('zh-new-')));
});

test('zh reading: longest-waiting new words are picked first so every character appears soonest', async () => {
  const repo = new FakeRepo();
  // makeZhNew 的 dueDate 依次提前 0..7 天：zh-new-7 等得最久
  repo.words = [...makeZhBacklog(30), ...makeZhNew(8)];
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 10);
  const pickedNewIds = queue.filter((w) => w.id.startsWith('zh-new-')).map((w) => w.id);
  assert.deepEqual(pickedNewIds, ['zh-new-7', 'zh-new-6', 'zh-new-5', 'zh-new-4', 'zh-new-3']);
});

test('zh reading without cap returns everything (half-split only applies when capped)', async () => {
  const repo = new FakeRepo();
  repo.words = [...makeZhBacklog(3), ...makeZhNew(4)];
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 0);
  assert.equal(queue.length, 7);
});

test('english reading keeps the old 10% new-word reservation, not half', async () => {
  const repo = new FakeRepo();
  const enNew = Array.from({ length: 10 }, (_, i) =>
    makeWord({ id: `en-new-${i}`, text: `ennew${i}`, lang: 'en', dueDate: addDays(today(), -5) }),
  );
  const enUnstable = Array.from({ length: 10 }, (_, i) =>
    makeWord({ id: `en-unstable-${i}`, text: `enu${i}`, lang: 'en', repetitions: 1, lastGrade: 'fuzzy', dueDate: addDays(today(), -1) }),
  );
  const enNormal = Array.from({ length: 10 }, (_, i) =>
    makeWord({ id: `en-normal-${i}`, text: `enn${i}`, lang: 'en', repetitions: 2, lastGrade: 'mastered', dueDate: addDays(today(), -1) }),
  );
  repo.words = [...makeBacklog(30), ...enNew, ...enUnstable, ...enNormal];
  const queue = await getDueReviews(repo, 'child-1', 'en', false, 10);
  const news = queue.filter((w) => w.id.startsWith('en-new-'));
  assert.equal(queue.length, 10);
  assert.equal(news.length, 1); // 10% 保底，不是一半
});

test('zh writing queue is unaffected by the half-split (all words are familiar there)', async () => {
  const repo = new FakeRepo();
  repo.words = Array.from({ length: 15 }, (_, i) =>
    makeWord({
      id: `zh-spell-${i}`,
      text: `字${i}`,
      lang: 'zh',
      repetitions: 4,
      lastGrade: 'mastered',
      spellingDueDate: today(),
    }),
  );
  const queue = await getDueReviews(repo, 'child-1', 'zh', true, 10);
  assert.equal(queue.length, 10);
});

test('spelling queue is unaffected by the new-word reservation', async () => {
  const repo = new FakeRepo();
  repo.words = Array.from({ length: 15 }, (_, i) =>
    makeWord({
      id: `spell-${i}`,
      text: `spell-${i}`,
      repetitions: 4, // 拼写队列门槛
      lastGrade: 'mastered',
      spellingDueDate: today(),
    }),
  );
  const queue = await getDueReviews(repo, 'child-1', 'en', true, 10);
  assert.equal(queue.length, 10);
});

const chineseSentences = ['我爱看书', '小鸟飞来了', '今天去公园', '妈妈在做饭', '小猫在睡觉', '太阳出来了', '我们去上学', '天空是蓝色的'];

function makeChinesePool(): Word[] {
  return [...['山', '水', '小鸟', '太阳', '小朋友', '大树'], ...chineseSentences].map((text, i) =>
    makeWord({ id: `zh-${i}`, text, lang: 'zh', repetitions: 4, lastGrade: 'mastered' }),
  );
}

for (const spellingOnly of [false, true]) {
  test(`Chinese ${spellingOnly ? 'writing' : 'reading'} adds five sentences outside the configured word limit`, async () => {
    const repo = new FakeRepo();
    repo.words = makeChinesePool();
    const queue = await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3);
    assert.equal(queue.filter((w) => !chineseSentences.includes(w.text)).length, 3);
    assert.equal(queue.filter((w) => chineseSentences.includes(w.text)).length, 5);
    assert.equal(queue.length, 8);
    assert.equal(new Set(queue.map((w) => w.id)).size, queue.length);
  });
}

for (const spellingOnly of [false, true]) {
  test(`Chinese sentence daily quota survives reopening (${spellingOnly ? 'writing' : 'reading'})`, async () => {
    const repo = new FakeRepo();
    repo.words = makeChinesePool();
    const first = (await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence);
    for (const word of first.slice(0, 2)) await submitReview(repo, word, 'mastered', spellingOnly);
    const resumed = (await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence);
    assert.equal(resumed.length, 3);
    assert.deepEqual(resumed.map((w) => w.id), first.slice(2).map((w) => w.id));
    for (const word of resumed) await submitReview(repo, word, 'mastered', spellingOnly);
    const finished = await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3);
    assert.equal(finished.filter(isChineseSentence).length, 0);
    assert.equal(finished.length, 3); // 句子用完配额不影响字词名额
  });
}

for (const spellingOnly of [false, true]) {
  test(`Chinese sentence retries survive reopening after all five slots are used (${spellingOnly ? 'writing' : 'reading'})`, async () => {
    const repo = new FakeRepo();
    repo.words = makeChinesePool();
    const sentences = (await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence);
    await submitReview(repo, sentences[0], 'forgotten', spellingOnly);
    for (const word of sentences.slice(1)) await submitReview(repo, word, 'mastered', spellingOnly);
    let retry = (await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence);
    assert.deepEqual(retry.map((w) => w.id), [sentences[0].id]);
    await submitReview(repo, retry[0], 'mastered', spellingOnly, true);
    retry = (await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence);
    assert.deepEqual(retry.map((w) => w.id), [sentences[0].id]);
    await submitReview(repo, retry[0], 'mastered', spellingOnly, true);
    assert.equal((await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 3)).filter(isChineseSentence).length, 0);
  });
}

test('Chinese sentence means more than three Han characters, not punctuation or UTF-16 length', () => {
  for (const text of ['山', '小猫', '小朋友', ' 小朋友！ ', 'A1小猫？', '𠮷小猫']) {
    assert.equal(isChineseSentence({ text, lang: 'zh' }), false, text);
  }
  for (const text of ['我爱看书', ' 我，爱 看书！ ', '𠮷小猫来']) {
    assert.equal(isChineseSentence({ text, lang: 'zh' }), true, text);
  }
  assert.equal(isChineseSentence({ text: '我爱看书', lang: 'en' }), false);
});

for (const maxCount of [0, 1, 3, 20]) {
  test(`Chinese sentence quota remains five with word limit ${maxCount}`, async () => {
    const repo = new FakeRepo();
    repo.words = makeChinesePool();
    const queue = await getDueReviews(repo, 'child-1', 'zh', false, maxCount);
    assert.equal(queue.filter(isChineseSentence).length, 5);
    assert.equal(queue.filter((w) => !isChineseSentence(w)).length, maxCount === 0 ? 6 : Math.min(6, maxCount));
  });
}

for (const spellingOnly of [false, true]) {
  test(`Chinese quota respects due dates and availability (${spellingOnly ? 'writing' : 'reading'})`, async () => {
    const repo = new FakeRepo();
    repo.words = [
      makeWord({ id: 'short', lang: 'zh', text: '小朋友！', repetitions: 4 }),
      makeWord({ id: 'due-sentence', lang: 'zh', text: '小猫在睡觉', repetitions: 4 }),
      makeWord({ id: 'future', lang: 'zh', text: '小狗在玩耍', repetitions: 4,
        dueDate: addDays(today(), 1), spellingDueDate: addDays(today(), 1) }),
      makeWord({ id: 'other-child', childId: 'child-2', lang: 'zh', text: '我爱看书', repetitions: 4 }),
      makeWord({ id: 'english', lang: 'en', text: 'a long English sentence', repetitions: 4 }),
    ];
    assert.deepEqual((await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 1)).map((w) => w.id), ['short', 'due-sentence']);
    repo.words = repo.words.filter((w) => w.id !== 'due-sentence');
    assert.deepEqual((await getDueReviews(repo, 'child-1', 'zh', spellingOnly, 1)).map((w) => w.id), ['short']);
  });
}

test('Chinese writing sentences still require reading familiarity and needsSpelling', async () => {
  const repo = new FakeRepo();
  repo.words = [
    makeWord({ id: 'eligible', lang: 'zh', text: '我爱看书', repetitions: 4 }),
    makeWord({ id: 'unfamiliar', lang: 'zh', text: '小狗在玩耍', repetitions: 3 }),
    makeWord({ id: 'archived', lang: 'zh', text: '小猫在睡觉', repetitions: 4, needsSpelling: false }),
  ];
  assert.deepEqual((await getDueReviews(repo, 'child-1', 'zh', true, 1)).map((w) => w.id), ['eligible']);
});

test('Chinese reading and writing sentence quotas are independent', async () => {
  const repo = new FakeRepo();
  repo.words = makeChinesePool();
  const reading = (await getDueReviews(repo, 'child-1', 'zh', false, 3)).filter(isChineseSentence);
  for (const word of reading) await submitReview(repo, word, 'mastered');
  assert.equal((await getDueReviews(repo, 'child-1', 'zh', true, 3)).filter(isChineseSentence).length, 5);
});

test('sentence quota uses local calendar date and resets after yesterday', async () => {
  const repo = new FakeRepo();
  const localToday = new Date(today() + 'T00:01:00').toISOString();
  const reviewedIds = new Set(makeChinesePool().filter(isChineseSentence).slice(0, 5).map((w) => w.id));
  repo.words = makeChinesePool().map((w) => reviewedIds.has(w.id)
    ? { ...w, lastReviewedAt: localToday, dueDate: addDays(today(), 1) } : w);
  // Local midnight can belong to the previous UTC date; it still counts as today.
  assert.equal((await getDueReviews(repo, 'child-1', 'zh', false, 3)).filter(isChineseSentence).length, 0);
  repo.words = repo.words.map((w) => ({ ...w,
    lastReviewedAt: new Date(addDays(today(), -1) + 'T23:59:00').toISOString(), dueDate: today() }));
  assert.equal((await getDueReviews(repo, 'child-1', 'zh', false, 3)).filter(isChineseSentence).length, 5);
});

test('sentence quota prioritizes never-reviewed sentences so every one appears soonest', async () => {
  const repo = new FakeRepo();
  // 6 句老句（都复习过、已到期）+ 3 句从未复习的新句
  const oldSentences = Array.from({ length: 6 }, (_, i) =>
    makeWord({
      id: `sent-old-${i}`, text: chineseSentences[i], lang: 'zh',
      repetitions: 3, lastGrade: 'mastered', dueDate: addDays(today(), -10 + i),
    }),
  );
  const newSentences = ['新句子一号', '新句子二号', '新句子三号'].map((text, i) =>
    makeWord({
      id: `sent-new-${i}`, text, lang: 'zh',
      repetitions: 0, lastGrade: null, dueDate: addDays(today(), -i),
    }),
  );
  repo.words = [...oldSentences, ...newSentences];
  const queue = (await getDueReviews(repo, 'child-1', 'zh', false, 0)).filter(isChineseSentence);
  assert.equal(queue.length, 5);
  // 3 句新句全部入选（等待最久的排前），剩余 2 个名额给最逾期的老句
  const ids = queue.map((w) => w.id);
  assert.ok(ids.includes('sent-new-2') && ids.includes('sent-new-1') && ids.includes('sent-new-0'));
  assert.ok(ids.includes('sent-old-0') && ids.includes('sent-old-1'));
});

test('sentence quota still prioritizes never-reviewed sentences for writing', async () => {
  const repo = new FakeRepo();
  const oldSentences = Array.from({ length: 6 }, (_, i) =>
    makeWord({
      id: `wsent-old-${i}`, text: chineseSentences[i], lang: 'zh',
      repetitions: 4, lastGrade: 'mastered',
      spellingRepetitions: 2, spellingLastGrade: 'mastered',
      spellingDueDate: addDays(today(), -10 + i),
    }),
  );
  const newSentences = ['新句子一号', '新句子二号', '新句子三号'].map((text, i) =>
    makeWord({
      id: `wsent-new-${i}`, text, lang: 'zh',
      repetitions: 4, lastGrade: 'mastered',
      spellingRepetitions: 0, spellingLastGrade: null,
      spellingDueDate: addDays(today(), -i),
    }),
  );
  repo.words = [...oldSentences, ...newSentences];
  const queue = (await getDueReviews(repo, 'child-1', 'zh', true, 0)).filter(isChineseSentence);
  const ids = queue.map((w) => w.id);
  assert.equal(queue.length, 5);
  assert.ok(ids.includes('wsent-new-2') && ids.includes('wsent-new-1') && ids.includes('wsent-new-0'));
});

test('sentence quota without never-reviewed sentences keeps most-overdue order', async () => {
  const repo = new FakeRepo();
  repo.words = Array.from({ length: 8 }, (_, i) =>
    makeWord({
      id: `sent-${i}`, text: chineseSentences[i], lang: 'zh',
      repetitions: 3, lastGrade: 'mastered', dueDate: addDays(today(), -i),
    }),
  );
  const queue = (await getDueReviews(repo, 'child-1', 'zh', false, 0)).filter(isChineseSentence);
  assert.equal(queue.length, 5);
  assert.deepEqual(queue.map((w) => w.id), ['sent-7', 'sent-6', 'sent-5', 'sent-4', 'sent-3']);
});

test('Chinese full-stop input saves whole sentences and reviews them outside word quota', async () => {
  const repo = new FakeRepo();
  const sentences = ['小猫，在床上睡觉', ...chineseSentences];
  const text = ['山', '水', ...sentences].join('。') + '。';
  const result = await addLearning(repo, 'child-1', text, 'zh', addDays(today(), -1));
  assert.deepEqual(result.newWords, ['山', '水', ...sentences]);
  assert.equal(repo.sentences[0].text, text);
  assert.ok(repo.words.every((w) => w.sentenceIds.includes(repo.sentences[0].id)));
  const queue = await getDueReviews(repo, 'child-1', 'zh', false, 2);
  assert.equal(queue.length, 7);
  assert.equal(queue.filter(isChineseSentence).length, 5);
});
