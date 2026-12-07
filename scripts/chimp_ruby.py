#!/usr/bin/env python3
"""チンパンジーモード用の解説文を「ひらがな多め＋全漢字ルビ」に変換する。

  python3 scripts/chimp_ruby.py --review     # 用語辞典307語の変換結果を確認用に表示
  python3 scripts/chimp_ruby.py --check      # index.html 内のルビ漏れを検査
  python3 scripts/chimp_ruby.py --apply      # 結果を index.html の TERMS に書き戻す

方針（クイズ解説のチンパンジーモードと同じ基準）
- 動詞・形容詞・副詞・助詞などは、ひらがな（おくりの仮名もひらがな）
- ふだん使うやさしい名詞も、ひらがな（HIRA_NOUNS）
- 専門用語（成形・クレーン・電気）や、漢字で覚えてほしい言葉は、漢字＋<ruby>ルビ
- 数字のあとの助数詞は、ひらがな（2ほん、3かい）
- カタカナ・英数字は、そのまま
- 読みやすいように、言葉の切れ目に半角スペースを入れる
"""
import json
import re
import sys
from pathlib import Path

from janome.tokenizer import Tokenizer

ROOT = Path(__file__).resolve().parent.parent
TOK = Tokenizer()
KANJI_RE = re.compile(r"[一-龥々〆]")
KATA_RE = re.compile(r"[ァ-ヶー]")
ASCII_RE = re.compile(r"[A-Za-z0-9]")

# ひらがなで書く、やさしい名詞（表面形で指定）
HIRA_NOUNS = set("""
中 前 後 上 下 水 熱 本 状態 横 人 形 線 空気 油 料理 粉 向き 米 道 手 袋 穴 色 確認
外 端 味 場所 所 中身 跡 表面 側 方 部分 原因 流れ 量 時間 最初 最後 粒 棒
溝 先 糸 物 回 水分 板 仕組み 輪 手のひら 全体 仕事 勢い 椀 ご飯 すき間 真ん中 水道
管 鍋 外側 後ろ 次 口 全部 別 周り 音 種類 天井 傷 床 箱 腕 半分 数値 具合 原料
筒 代わり 玄関 廊下 途中 目 皿 上下 蒸気 一緒 一定 壁 不足 失敗 切り口 用 道具 日
筋 地面 波紋 生地 見た目 空 分子 水滴 出口 無理 繊維 野菜 素 絵の具 方法 元 塩
薬品 反応 使い 感電 電源 火事 別物 停電 運び 目安 言葉 木 滑り 風 水温 左右 梁
角度 余裕 止め 勝手 か月 年 玉 掛け 記録 数 水平 伸び 骨組み 物質 歯 芯 大地 化 調
水加減 火加減 汚れ 歯車 室外 奥 薬 味見 工作 湿気 手前 片側 取扱 説明 正解 かき氷
合体 ひき肉 先口 土間 仕掛け 横穴 家具 排水 配台下 保温 通路 普通 生産 お玉
切り替え 両手 練り 大きめ 割合 率 突き出し 順 側面 傾き 上側 厚み 直前 指 外観 汁
洗浄 試し 打ち 射出 回分 湯気 煙 気体 雨 窓 川 渦 陶器 粘土 砂 天 麺 飲み物 芋 心
木目 葉っぱ 氷 飴 結晶 性 良品 度 新品 鉄筋 中間 靴 底 看板 環境 効果 保険 蛇口 入口
表示 数字 足 椅子 変 家庭 毛布 動作 近道 火花 体 巨人 宙 者 字形 付き 根元 癖 意味
値段 塊 邪魔 梅雨 台所 流量 増し 調理 境目 何 姿勢 上限 半径 最上階 警報 前後 最高
外れ 一式 布製 当て 段ボール 保護 命 必要 特別 月 異常 強風 台風 平均 秒速 環 証明
携帯 証 有効 定期 合格 更新 基準 計算 磁石 直角 面積 乗 比例 秒 距離 上向き 反り 揺れ
継手 銅 通り道 磁器 落成 直接 内側 巻 節度 直列 足し算 並列 和 分かれ道 相手 軸 振動
精度 主力 両端 地上 束 安心 真下 一部 銀 溶け 豆腐 圧 引き出し 切れ 品種 掃除 液 模様
塗り 弁当 不要 水筒 注意 形式 略 話 年間 開始 用語 工事 報告 資格
""".split())

# 数字のあとに付く助数詞（ひらがなにする）
HIRA_NOUNS -= set("荷 値 点 温 料 金属 版 受け 所 側 部 書 分".split())
HIRA_NOUNS |= set("か所 カ所 傷 所".split())

COUNTERS = set("本 回 倍 個 人 枚 台 度 秒 分 年 月 日 週 時 階 番 位 割 等 件 種類".split())

# 品詞でひらがなにするもの
HIRA_POS = ("動詞", "形容詞", "副詞", "連体詞", "接続詞", "助詞", "助動詞", "感動詞", "フィラー")

# 助詞・助動詞など、前の言葉にくっつけるもの（スペースを入れない）
ATTACH_POS = ("助詞", "助動詞")
ATTACH_POS2 = ("接尾", "非自立")
NO_SPACE_AFTER = ("接頭詞",)

# 漢数字（単独の数詞は、数字にする）
NUMBER = {"一": "1", "二": "2", "三": "3", "四": "4", "五": "5", "六": "6", "七": "7", "八": "8", "九": "9", "十": "10"}
NUM_READING = {"1": "いち", "2": "に", "3": "さん", "4": "よん", "5": "ご", "6": "ろく", "7": "なな", "8": "はち", "9": "きゅう", "10": "じゅう"}

# 読みの上書き（成形・クレーン・電気の用語は、辞書の読みが違うことがある）
READING_FIX = {
    "金型": "かながた", "型": "かた", "型締": "かたしめ", "型締力": "かたしめりょく",
    "型開": "かたびらき", "型厚": "かたあつ", "型替え": "かたがえ", "型抜き": "かたぬき",
    "離型": "りけい", "離型剤": "りけいざい", "離型不良": "りけいふりょう",
    "保圧": "ほあつ", "背圧": "はいあつ", "溶融粘度": "ようゆうねんど", "粘度": "ねんど",
    "糸引き": "いとひき", "白化": "はっか", "黄変": "おうへん", "異方性": "いほうせい",
    "非晶性": "ひしょうせい", "難燃剤": "なんねんざい", "光電センサー": "こうでんせんさー",
    "熱電対": "ねつでんつい", "欠相": "けっそう", "過昇温防止": "かしょうおんぼうし",
    "玉掛け": "たまがけ", "玉掛": "たまがけ", "地切り": "じぎり", "素線": "そせん",
    "素線切れ": "そせんぎれ", "除湿": "じょしつ", "しきい値": "しきいち",
    "巻過": "まきすぎ", "角当て": "かどあて", "引張": "ひっぱり", "剛脚": "ごうきゃく",
    "揺脚": "ようきゃく", "巻線形": "まきせんがた", "整流子": "せいりゅうし",
    "橋形": "きょうがた", "心綱": "しんこう", "温調機": "おんちょうき", "防錆剤": "ぼうせいざい",
    "成形": "せいけい", "成形機": "せいけいき", "射出": "しゃしゅつ", "射出量": "しゃしゅつりょう",
    "保圧時間": "ほあつじかん", "金型温度": "かながたおんど", "金型温度差": "かながたおんどさ",
    "荷物": "にもつ", "荷重": "かじゅう", "吊り": "つり", "吊る": "つる",
    "米粒": "こめつぶ", "お米": "おこめ", "米びつ": "こめびつ", "各": "かく",
    "建屋": "たてや", "梁": "はり", "温風": "おんぷう", "除湿": "じょしつ",
    "除湿乾燥機": "じょしつかんそうき", "電磁弁": "でんじべん", "運転手": "うんてんしゅ",
    "長持ち": "ながもち", "入切": "いれきり", "増し締め": "ましじめ", "締め": "しめ",
    "絶縁抵抗": "ぜつえんていこう", "逆流防止弁": "ぎゃくりゅうぼうしべん",
    "配膳台下": "はいぜんだいした", "ミミズ腫れ": "みみずはれ", "不良品": "ふりょうひん",
    "試し打ち": "ためしうち", "干し芋": "ほしいも", "荷崩れ": "にずれ", "塩ビ": "しおビ",
    "ひび割れ": "ひびわれ", "安全ピン": "あんぜんピン", "各製品": "かくせいひん",
    "各部屋": "かくべや", "両手": "りょうて", "片側": "かたがわ", "上側": "うわがわ",
    "下側": "したがわ", "外側": "そとがわ", "内側": "うちがわ", "真ん中": "まんなか",
    "手のひら": "てのひら", "水道管": "すいどうかん", "取扱説明書": "とりあつかいせつめいしょ",
    "洗濯機": "せんたくき", "冷蔵庫": "れいぞうこ", "避雷針": "ひらいしん",
    "遮断器": "しゃだんき", "防火": "ぼうか", "焚き火": "たきび", "水加減": "みずかげん",
    "火加減": "ひかげん", "うるち米": "うるちまい", "発泡スチロール": "はっぽうスチロール",
    "段ボール": "だんボール", "配膳台": "はいぜんだい", "保温通路": "ほおんつうろ",
    "三角形": "さんかくけい", "傷": "きず", "値": "あたい", "異音": "いおん", "脱輪": "だつりん",
    "防止装置": "ぼうしそうち", "集電装置": "しゅうでんそうち", "巻過防止装置": "まきすぎぼうしそうち",
    "取扱説明書": "とりあつかいせつめいしょ", "過負荷防止装置": "かふかぼうしそうち",
    "カ所": "かしょ", "か所": "かしょ", "長持": "ながもち", "除湿": "じょしつ",
    "人": "ひと", "手洗い": "てあらい", "圧": "あつ", "米": "こめ", "傷": "きず",
}

# 漢字のままルビを付ける（やさしい名詞でも、用語として残すもの）
KEEP_KANJI = set()

# 見た目を固定する言葉（辞書が分けてしまう用語）。あとで丸ごと差しこむ
PHRASE_RUBY = {
    "取扱説明書": ("とりあつかいせつめいしょ", "ruby"),
    "集電装置": ("しゅうでんそうち", "ruby"),
    "巻過防止装置": ("まきすぎぼうしそうち", "ruby"),
    "過負荷防止装置": ("かふかぼうしそうち", "ruby"),
    "絶縁抵抗": ("ぜつえんていこう", "ruby"),
    "逆流防止弁": ("ぎゃくりゅうぼうしべん", "ruby"),
    "電磁弁": ("でんじべん", "ruby"),
    "作業開始前点検": ("さぎょうかいしまえてんけん", "ruby"),
    "三相誘導電動機": ("さんそうゆうどうでんどうき", "ruby"),
    "主要構造部": ("しゅようこうぞうぶ", "ruby"),
    "配膳台下": ("はいぜんだいした", "ruby"),
    "ひび割れ": ("ひびわれ", "ruby"),
    "試し打ち": ("ためしうち", "ruby"),
    "干し芋": ("ほしいも", "ruby"),
    "不良品": ("ふりょうひん", "ruby"),
    "荷崩れ": ("にずれ", "ruby"),
    "すき間": ("すきま", "plain"),
    "調味料": ("ちょうみりょう", "ruby"),
    "洗濯ばさみ": ("せんたくばさみ", "ruby"),
    "保温通路": ("ほおんつうろ", "ruby"),
    "排水溝": ("はいすいみぞ", "ruby"),
    "圧力鍋": ("あつりょくなべ", "ruby"),
    "空焚き": ("そらだき", "plain"),
    "ミミズ腫れ": ("ミミズはれ", "plain"),
    "安全装置": ("あんぜんそうち", "ruby"),
    "検査証": ("けんさしょう", "ruby"),
    "水平距離": ("すいへいきょり", "ruby"),
    "摩擦係数": ("まさつけいすう", "ruby"),
    "荷重試験": ("かじゅうしけん", "ruby"),
    "保圧不足": ("ほあつぶそく", "ruby"),
    "保圧": ("ほあつ", "ruby"),
    "背圧": ("はいあつ", "ruby"),
    "冷却時間": ("れいきゃくじかん", "ruby"),
    "肉厚部": ("にくあつぶ", "ruby"),
    "冷却": ("れいきゃく", "ruby"),
    "お腹": ("おなか", "plain"),
    "手洗い": ("てあらい", "plain"),
    "人をのせる": ("ひとをのせる", "plain"),
    "季節外れ": ("きせつはずれ", "plain"),
    "保圧時間": ("ほあつじかん", "ruby"),
    "揚貨装置": ("ようかそうち", "ruby"),
    "熱電対": ("ねつでんつい", "ruby"),
    "塩ビ": ("しおビ", "plain"),
    "報告書": ("ほうこくしょ", "ruby"),
    "本ロープ側": ("ほんろーぷがわ", "plain"),
    "かみ合わせ": ("かみあわせ", "plain"),
    "お梅雨": ("つゆ", "plain"),

}

# 生成前に置きかえる言い回し（辞書が分けてしまう言葉）
PHRASE_FIX = [
    ("除湿した", "じょしつした"),
    ("長持ち", "ながもち"),
    ("しきい値", "しきいち"),
    ("うるち米", "うるちまい"),
    ("水温調", "すいおんちょう"),
    ("油温調", "ゆおんちょう"),
    ("温調機", "おんちょうき"),
    ("お米", "おこめ"),
    ("米びつ", "こめびつ"),
]


def kata_to_hira(s):
    return "".join(chr(ord(c) - 0x60) if 0x30A1 <= ord(c) <= 0x30F6 else c for c in s)


def split_trailing_kana(surface):
    m = re.search(r"[ぁ-んァ-ヶー]+$", surface)
    return (surface[: m.start()], m.group(0)) if m else (surface, "")


def render_ruby(surface, reading):
    """漢字＋ルビ。前後のおくりの仮名は外に出す（ひび割れ→ひび<ruby>割<rt>わ</rt></ruby>れ）。"""
    head = ""
    m = re.match(r"^[ぁ-んァ-ヶー]+", surface)
    if m:
        head = m.group(0)
        surface = surface[len(head):]
        reading = reading[len(head):] if reading else reading
    base, tail = split_trailing_kana(surface)
    rt = reading
    if tail and len(rt) > len(tail) and rt.endswith(tail):
        rt = rt[: -len(tail)]
    if not base:
        return head + surface
    return head + "<ruby>%s<rt>%s</rt></ruby>%s" % (base, rt, tail)


def tokens_of(text):
    return list(TOK.tokenize(text))


def pos(t):
    return t.part_of_speech.split(",")


def is_noun(t):
    return pos(t)[0] == "名詞"


def is_num(t):
    p = pos(t)
    return p[0] == "名詞" and p[1] == "数"


def reading_hira(t):
    r = t.reading
    if not r or r == "*":
        return None
    return kata_to_hira(r)


SUFFIX_KANJI = set("機式性化法者具台車器管線板型材剤量度力番号目分付所代金費税届中棒")

# 接頭詞のあとに続く名詞は、くっつけて1つの言葉にする（各＋製品→各製品）
PREFIX_TOKENS = ("接頭詞",)


TERMS_KEYS = set()


def convert(text):
    # すでにルビが入っていても、二重にならないように、いったん漢字だけに戻す
    text = re.sub(r"<ruby>([\s\S]*?)<rt>[\s\S]*?</rt></ruby>", r"\1", str(text))
    text = text
    holes = []
    for a, (rd, kind) in PHRASE_RUBY.items():
        if a in text:
            ph = "\ue000%d\ue001" % len(holes)
            html = "<ruby>%s<rt>%s</rt></ruby>" % (a, rd) if kind == "ruby" else rd
            holes.append((ph, html))
            text = text.replace(a, ph)
    for a, b in PHRASE_FIX:
        if a in text:
            ph = "\ue000%d\ue001" % len(holes)
            holes.append((ph, b))
            text = text.replace(a, ph)
    toks = tokens_of(text)
    items = []
    for t in toks:
        s = t.surface
        rd = READING_FIX.get(s) or reading_hira(t)
        items.append({"tok": t, "surface": s, "reading": rd})

    # 1) 接頭詞（漢字）＋名詞／2) 名詞＋名詞 を、1つの言葉にまとめる
    merged = []
    for it in items:
        s = it["surface"]
        p = pos(it["tok"])
        if merged:
            prev = merged[-1]
            pp = pos(prev["tok"])
            combined = prev["surface"] + s
            can = False
            # 接頭詞＋名詞（お米・各製品・不良品）
            if pp[0] in PREFIX_TOKENS and is_noun(it["tok"]) and prev["reading"] and it["reading"]:
                can = True
            # 名詞＋名詞（室外機・金型）: あいだに仮名がなく、2つ目が接尾的な漢字
            elif (
                KANJI_RE.search(s)
                and is_noun(it["tok"])
                and not is_num(it["tok"])
                and is_noun(prev["tok"])
                and not is_num(prev["tok"])
                and KANJI_RE.search(prev["surface"][-1])
                and prev["reading"]
                and it["reading"]
                and (s[-1] in SUFFIX_KANJI or combined in READING_FIX or combined in TERMS_KEYS)
                and len(combined) <= 6
            ):
                can = True
            if can:
                prev["surface"] = combined
                prev["reading"] = READING_FIX.get(combined) or (prev["reading"] + it["reading"])
                continue
        merged.append(dict(it))

    out = []
    prev = None
    for i, m in enumerate(merged):
        s, t, rd = m["surface"], m["tok"], m["reading"]
        p = pos(t)

        def add_space():
            if not out:
                return
            last = out[-1][-1]
            if last in " 　、。」）】・…「（/÷×＝%-":
                return
            if s[:1] in "、。」），…":
                return
            if p[0] == "記号" or p[0] == "空白":
                return
            # ひらがなだけの言葉（おくりがな・助詞など）の前にはスペースを入れない
            if not (KANJI_RE.search(s) or KATA_RE.search(s) or ASCII_RE.search(s)):
                return
            if prev is not None and pos(prev["tok"])[0] == "名詞" and pos(prev["tok"])[1] == "数":
                return
            # カタカナの言葉の途中で切らない（エア シリンダーなど）
            if KATA_RE.match(last) and KATA_RE.match(s[0]):
                return
            out.append(" ")

        # 漢数字の数詞は、数字にする（一皿分→1皿分）
        if p[0] == "名詞" and p[1] == "数" and s in NUMBER:
            if prev is None or pos(prev["tok"])[0] not in ATTACH_POS:
                add_space()
            out.append(NUMBER[s])
            prev = m
            continue

        before = prev is not None and pos(prev["tok"])[0] in NO_SPACE_AFTER
        after_num = prev is not None and pos(prev["tok"])[0] == "名詞" and pos(prev["tok"])[1] == "数"
        after_aux = (
            prev is not None
            and pos(prev["tok"])[0] == "助動詞"
            and (p[0] == "動詞" or s in ("いる", "いた", "おく", "おいた", "しまう", "みる", "くる", "いく", "ない", "なかっ"))
        )
        prev_renyou = (
            prev is not None
            and pos(prev["tok"])[0] == "動詞"
            and "連用" in str(getattr(prev["tok"], "infl_form", ""))
        )
        sahen = s in ("し", "する", "され", "さ", "せ") and prev is not None and pos(prev["tok"])[0] == "名詞"
        attach = (
            p[0] in ATTACH_POS
            or p[1] in ATTACH_POS2
            or before
            or after_num
            or after_aux
            or prev_renyou
            or sahen
            or (p[0] == "名詞" and p[1] == "数")
        )
        if not attach:
            add_space()

        if "\ue000" in s:
            out.append(s)
            prev = m
            continue
        if not KANJI_RE.search(s):
            out.append(s)
            prev = m
            continue
        if not rd:
            out.append(s)
            prev = m
            continue

        # 数字のあとの助数詞は、ひらがな
        if is_noun(t) and s in COUNTERS and i > 0 and is_num(merged[i - 1]["tok"]):
            out.append(rd)
            prev = m
            continue

        if s in KEEP_KANJI:
            out.append(render_ruby(s, rd))
        elif p[0] in HIRA_POS:
            out.append(rd)
        elif p[0] == "名詞" and s in HIRA_NOUNS:
            out.append(rd)
        else:
            out.append(render_ruby(s, rd))
        prev = m
    res = "".join(out)
    for ph, html in holes:
        res = res.replace(ph, html)
    return res


def load_terms():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    start = html.index("var TERMS = ")
    end = html.index("};", start) + 1
    return json.loads(html[start + len("var TERMS = ") : end])


def check_ruby(text):
    stripped = re.sub(r"<ruby>[\s\S]*?</ruby>", "", text)
    return [m.start() for m in KANJI_RE.finditer(stripped)]


if __name__ == "__main__":
    terms = load_terms()
    if "--check" in sys.argv:
        n = 0
        for k, v in terms.items():
            for p in check_ruby(v.get("c", "")):
                c = v["c"]
                print(k, "|", c[max(0, p - 10) : p + 10])
                n += 1
        print("ルビ漏れ:", n)
        sys.exit(0 if n == 0 else 1)
    keys = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not keys:
        keys = list(terms)
    for k in keys:
        print(k, "|", convert(terms[k]["c"]))
