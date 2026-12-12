import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, tokenizeByLang, tokenizeZh } from '../src/lib/tokenizer.ts';

test('english learning input splits only on commas', () => {
  assert.deepEqual(
    tokenizeByLang('come on,good morning', 'en'),
    ['come on', 'good morning'],
  );
});

test('spaces inside entries are preserved', () => {
  assert.deepEqual(
    tokenize('Come  On,Good Morning'),
    ['Come  On', 'Good Morning'],
  );
});

test('chinese learning input splits on Chinese full stops and preserves commas', () => {
  assert.deepEqual(
    tokenizeByLang('小猫，在床上睡觉。小狗,在门口玩耍。', 'zh'),
    ['小猫，在床上睡觉', '小狗,在门口玩耍'],
  );
});

test('Chinese input without a full stop remains one entry', () => {
  assert.deepEqual(
    tokenizeZh('小猫,在床上睡觉，晚安'),
    ['小猫,在床上睡觉，晚安'],
  );
});

test('empty comma segments are ignored', () => {
  assert.deepEqual(
    tokenizeByLang('come on,,  ，good morning，', 'en'),
    ['come on', 'good morning'],
  );
});

test('exact duplicate entries are deduplicated after trimming', () => {
  assert.deepEqual(
    tokenizeByLang('come on, come on, Come on', 'en'),
    ['come on', 'Come on'],
  );
});

test('Chinese empty full-stop segments are ignored', () => {
  assert.deepEqual(tokenizeZh(' 。 。。 '), []);
  assert.deepEqual(tokenizeZh('。 小猫在睡觉 。。 小狗在玩耍。'), ['小猫在睡觉', '小狗在玩耍']);
});

test('Chinese duplicate entries are deduplicated after trimming', () => {
  assert.deepEqual(tokenizeZh(' 小猫在睡觉。小猫在睡觉 。小狗在玩耍'), ['小猫在睡觉', '小狗在玩耍']);
});

test('English comma splitting remains unchanged', () => {
  assert.deepEqual(tokenizeByLang('cat,dog，bird。fish', 'en'), ['cat', 'dog', 'bird。fish']);
  assert.deepEqual(tokenizeByLang(' , ， ,, ', 'en'), []);
});

test('Chinese input preserves non-delimiter punctuation and internal spaces', () => {
  assert.deepEqual(tokenizeZh('  小猫  来了！真的吗？.小狗也来了。  '), ['小猫  来了！真的吗？.小狗也来了']);
});
