#!/usr/bin/env python3
"""用語辞典の🍌かみくだき解説（TERMS[*].c）を検査する。

使い方: python3 scripts/check-term-chimp.py
- 全用語に c があるか
- 30文字未満の雑な要約がないか
- 自動生成の「ひとことで言うと、〇〇」が残っていないか
- 見出し語を繰り返すだけのトートロジーがないか
- 定義文の1文目を切り貼りしただけのものがないか
- 同じ解説の使い回しがないか
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
html = (ROOT / "index.html").read_text(encoding="utf-8")
start = html.index("var TERMS = ")
end = html.index("};", start) + 1
terms = json.loads(html[start + len("var TERMS = "):end])

errors = []

for key, val in terms.items():
    c = (val.get("c") or "").strip()
    if not c:
        errors.append(f"{key}: c がない")
        continue
    if len(c) < 30:
        errors.append(f"{key}: 30文字未満 ({len(c)}文字) {c}")
    if "ひとことで言うと" in c:
        errors.append(f"{key}: 自動生成の『ひとことで言うと』が残っている")
    if c.startswith(key) and len(re.sub(r"[。、\s]", "", c.replace(key, "", 1))) < 12:
        errors.append(f"{key}: 見出し語の繰り返しだけ {c}")
    d1 = re.sub(r"^【正式名称】", "", val.get("d", "")).split("。")[0].strip()
    if c.strip("。") == d1.strip("。") or (d1 and d1 in c and len(c) < len(d1) + 8):
        errors.append(f"{key}: 定義文の切り貼りだけ {c}")

dupes = [t for t, n in Counter(v.get("c") for v in terms.values()).items() if n > 1]
for t in dupes:
    errors.append(f"解説の使い回し: {t}")

print(f"用語数: {len(terms)}")
print(f"🍌解説あり: {sum(1 for v in terms.values() if v.get('c'))}")
print(f"最短: {min(len(v['c']) for v in terms.values())}文字 / 最長: {max(len(v['c']) for v in terms.values())}文字")
if errors:
    print(f"\n❌ {len(errors)}件の問題:")
    for e in errors:
        print(" -", e)
    sys.exit(1)
print("✅ 全用語に具体的な🍌かみくだき解説があります（トートロジー・自動生成・使い回し 0件）")
