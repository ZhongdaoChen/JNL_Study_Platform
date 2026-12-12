// 拆分引擎：把录入内容拆成规范化的学习条目列表。
//
// 录入页支持单词、词组和句子。英文按英文/中文逗号拆分，中文仅按中文句号「。」拆分；
// 分隔符之间的内容作为一个条目保存，内部空格、大小写和其他标点保持用户输入原样。

const ENTRY_SEPARATOR_RE = /[,，]/;

export function tokenizeEntries(text: string, separator: string | RegExp = ENTRY_SEPARATOR_RE): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawEntry of text.split(separator)) {
    const entry = rawEntry.trim();
    if (!entry) continue;
    if (seen.has(entry)) continue;
    seen.add(entry);
    result.push(entry);
  }

  return result;
}

// 英文：按逗号拆分条目，允许单词、词组和短句作为一个复习单位。
export function tokenize(sentence: string): string[] {
  return tokenizeEntries(sentence);
}

// 中文：只按中文句号拆分条目，逗号留在句内。字词也使用「。」分隔。
export function tokenizeZh(sentence: string): string[] {
  return tokenizeEntries(sentence, '。');
}

// 预览和保存共用按语言拆分的规则。
export function tokenizeByLang(text: string, lang: 'en' | 'zh'): string[] {
  return lang === 'zh' ? tokenizeZh(text) : tokenize(text);
}
