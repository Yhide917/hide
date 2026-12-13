'use strict';
/* 型替えメモリー用 QRコード生成（数字・英数字・バイト・漢字モードの最適分割・誤り訂正レベルL/M/Q/H・バージョン1〜40）
 * 日本語は漢字モード（1文字13ビット）で入れるので、UTF-8バイトモード（1文字24ビット）より
 * QRが粗くなる。読み取った文字列は元の日本語のまま戻る（文字は読める形で残る）。
 * 外部ライブラリなしで、オフラインでもQRを作れるようにするための最小実装。
 * 使い方: katagaeQR(text, 'L'|'M'|'Q'|'H') -> { version, size, modules } / 入りきらなければ null
 * modules[y][x] が true のマスを黒く塗る（余白は含まない）。
 * 中央にロゴを入れるQRはH（最大1273バイト）を使う。
 * 誤り訂正の定数はQR規格の表（Project NayukiのMIT実装でも使われている値）。 */
(function (global) {
  var ECC_PER_BLOCK = {
    L: [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    M: [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    Q: [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    H: [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]
  };
  var NUM_BLOCKS = {
    L: [-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
    M: [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
    Q: [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
    H: [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]
  };
  function normalizeLevel(level) {
    return ['L', 'M', 'Q', 'H'].indexOf(level) >= 0 ? level : 'M';
  }
  function numRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function tableFor(version, level) {
    var raw = Math.floor(numRawDataModules(version) / 8);
    var ecLen = ECC_PER_BLOCK[level][version];
    var numBlocks = NUM_BLOCKS[level][version];
    var numShort = numBlocks - raw % numBlocks;
    var shortLen = Math.floor(raw / numBlocks);
    return [raw, ecLen,
      [numShort, shortLen - ecLen],
      [numBlocks - numShort, shortLen - ecLen + 1]];
  }
  function alignCenters(version) {
    if (version === 1) return [];
    var size = version * 4 + 17;
    var numAlign = Math.floor(version / 7) + 2;
    var step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
    var result = [6];
    for (var pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  /* GF(256) 演算（原始多項式 0x11d） */
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();
  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }
  function rsGenerator(deg) {
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= gfMul(poly[j], EXP[i]);
        next[j + 1] ^= poly[j];
      }
      poly = next;
    }
    return poly; /* 係数は低次→高次 */
  }
  function rsRemainder(data, deg) {
    var gen = rsGenerator(deg); /* 長さ deg+1、最高次係数1 */
    var res = new Array(deg).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < deg; j++) {
          res[j] ^= gfMul(gen[deg - 1 - j], factor);
        }
      }
    }
    return res;
  }

  function dataCapacity(version, level) {
    var t = tableFor(version, normalizeLevel(level));
    return t[2][0] * t[2][1] + t[3][0] * t[3][1];
  }
  function byteCapacity(version, level) {
    var bits = dataCapacity(version, level) * 8;
    var header = 4 + (version >= 10 ? 16 : 8);
    return Math.floor((bits - header) / 8);
  }

  var ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  var COUNT_BITS = {
    numeric: [10, 12, 14],
    alnum: [9, 11, 13],
    byte: [8, 16, 16],
    kanji: [8, 10, 12]
  };
  var MODE_BITS = { numeric: 1, alnum: 2, byte: 4, kanji: 8 };
  function versionGroup(version) { return version <= 9 ? 0 : (version <= 26 ? 1 : 2); }
  function capacityBits(version, level) { return dataCapacity(version, normalizeLevel(level)) * 8; }

  /* 漢字モード用の対応表：Shift_JISの2バイトを復号して逆引きを作る。
   * 漢字モードで表せる範囲（0x8140-0x9FFC, 0xE040-0xEBBF）だけを対象にする。 */
  var kanjiMap = null;
  function buildKanjiMap() {
    kanjiMap = new Map();
    try {
      var dec = new TextDecoder('shift_jis');
      [[0x8140, 0x9ffc], [0xe040, 0xebbf]].forEach(function (range) {
        for (var code = range[0]; code <= range[1]; code++) {
          var ch = dec.decode(new Uint8Array([code >> 8, code & 255]));
          if (ch.length === 1 && ch !== '\ufffd' && !kanjiMap.has(ch)) kanjiMap.set(ch, code);
        }
      });
    } catch (e) { /* 対応していない環境では漢字モードを使わない */ }
    return kanjiMap;
  }
  function kanjiCodeOf(ch) {
    if (!kanjiMap) buildKanjiMap();
    return kanjiMap.get(ch) || 0;
  }
  function utf8Len(cp) { return cp < 0x80 ? 1 : (cp < 0x800 ? 2 : (cp < 0x10000 ? 3 : 4)); }

  /* 文字列をモード分割する。ビット数が最小になる分割を動的計画法で探す。 */
  function segmentText(text, group) {
    var chars = Array.from(String(text));
    var n = chars.length;
    var isNumeric = new Uint8Array(n);
    var isAlnum = new Uint8Array(n);
    var isKanji = new Uint8Array(n);
    var byteLens = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      var ch = chars[i];
      isNumeric[i] = ch >= '0' && ch <= '9' ? 1 : 0;
      isAlnum[i] = ALNUM.indexOf(ch) >= 0 ? 1 : 0;
      isKanji[i] = kanjiCodeOf(ch) ? 1 : 0;
      byteLens[i] = utf8Len(ch.codePointAt(0));
    }
    var headerNumeric = 4 + COUNT_BITS.numeric[group];
    var headerAlnum = 4 + COUNT_BITS.alnum[group];
    var headerByte = 4 + COUNT_BITS.byte[group];
    var headerKanji = 4 + COUNT_BITS.kanji[group];
    var maxNumeric = 1 << COUNT_BITS.numeric[group];
    var maxAlnum = 1 << COUNT_BITS.alnum[group];
    var maxByte = 1 << COUNT_BITS.byte[group];
    var maxKanji = 1 << COUNT_BITS.kanji[group];
    var dp = new Array(n + 1).fill(Infinity);
    var prev = new Array(n + 1).fill(null);
    dp[0] = 0;
    for (var start = 0; start < n; start++) {
      var base = dp[start];
      if (!isFinite(base)) continue;
      var byteCount = 0;
      var canNumeric = true, canAlnum = true, canKanji = true;
      var maxEnd = Math.min(n, start + 320);
      for (var end = start; end < maxEnd; end++) {
        byteCount += byteLens[end];
        if (!isNumeric[end]) canNumeric = false;
        if (!isAlnum[end]) canAlnum = false;
        if (!isKanji[end]) canKanji = false;
        var count = end - start + 1;
        var at = end + 1;
        if (byteCount < maxByte) {
          var costByte = base + headerByte + byteCount * 8;
          if (costByte < dp[at]) { dp[at] = costByte; prev[at] = { from: start, mode: 'byte' }; }
        }
        if (canKanji && count < maxKanji) {
          var costKanji = base + headerKanji + count * 13;
          if (costKanji < dp[at]) { dp[at] = costKanji; prev[at] = { from: start, mode: 'kanji' }; }
        }
        if (canAlnum && count < maxAlnum) {
          var costAlnum = base + headerAlnum + Math.floor(count / 2) * 11 + (count % 2) * 6;
          if (costAlnum < dp[at]) { dp[at] = costAlnum; prev[at] = { from: start, mode: 'alnum' }; }
        }
        if (canNumeric && count < maxNumeric) {
          var rem = count % 3;
          var costNumeric = base + headerNumeric + Math.floor(count / 3) * 10 + (rem === 1 ? 4 : (rem === 2 ? 7 : 0));
          if (costNumeric < dp[at]) { dp[at] = costNumeric; prev[at] = { from: start, mode: 'numeric' }; }
        }
        if (count > 400 && !canKanji && !canAlnum) break;
      }
    }
    var segments = [];
    var pos = n;
    while (pos > 0) {
      var p = prev[pos];
      if (!p) break;
      segments.unshift({ mode: p.mode, text: chars.slice(p.from, pos).join('') });
      pos = p.from;
    }
    return { segments: segments, bits: dp[n] };
  }

  /* その文字列がQRの中で何ビットになるか（バージョンも一緒に返す） */
  function measure(text, level) {
    level = normalizeLevel(level);
    /* 明らかに入らない長い文字列は、分割計算をせず下限だけで判定する（速くするため） */
    var chars = Array.from(String(text));
    if (chars.length > 3200) {
      var lower = 0;
      for (var i = 0; i < chars.length; i++) {
        var ch = chars[i];
        if (ch >= '0' && ch <= '9') lower += 10 / 3;
        else if (ALNUM.indexOf(ch) >= 0) lower += 5.5;
        else if (kanjiCodeOf(ch)) lower += 13;
        else lower += utf8Len(ch.codePointAt(0)) * 8;
      }
      if (lower > capacityBits(40, level)) {
        return { bits: Math.ceil(lower), version: 0, segments: [], level: level };
      }
    }
    /* 大きいQR（グループ2）から測ると、写真入りQRでは1回で済む */
    var seg = segmentText(text, 2);
    if (seg.bits > capacityBits(26, level)) {
      for (var v = 27; v <= 40; v++) {
        if (seg.bits <= capacityBits(v, level)) return { bits: seg.bits, version: v, segments: seg.segments, level: level };
      }
      return { bits: seg.bits, version: 0, segments: seg.segments, level: level };
    }
    seg = segmentText(text, 1);
    if (seg.bits > capacityBits(9, level)) {
      for (var v1 = 10; v1 <= 26; v1++) {
        if (seg.bits <= capacityBits(v1, level)) return { bits: seg.bits, version: v1, segments: seg.segments, level: level };
      }
    }
    seg = segmentText(text, 0);
    for (var v0 = 1; v0 <= 9; v0++) {
      if (seg.bits <= capacityBits(v0, level)) return { bits: seg.bits, version: v0, segments: seg.segments, level: level };
    }
    return { bits: seg.bits, version: 0, segments: seg.segments, level: level };
  }

  function encodeSegments(segments, version, level) {
    var cap = dataCapacity(version, level);
    var group = versionGroup(version);
    var bits = [];
    function push(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    segments.forEach(function (seg) {
      var chars = Array.from(seg.text);
      push(MODE_BITS[seg.mode], 4);
      if (seg.mode === 'byte') {
        var bytes = new TextEncoder().encode(seg.text);
        push(bytes.length, COUNT_BITS.byte[group]);
        bytes.forEach(function (b) { push(b, 8); });
      } else if (seg.mode === 'numeric') {
        push(chars.length, COUNT_BITS.numeric[group]);
        for (var i = 0; i < chars.length; i += 3) {
          var chunk = seg.text.substr(i, 3);
          push(parseInt(chunk, 10), chunk.length === 3 ? 10 : (chunk.length === 2 ? 7 : 4));
        }
      } else if (seg.mode === 'alnum') {
        push(chars.length, COUNT_BITS.alnum[group]);
        for (var j = 0; j < chars.length; j += 2) {
          if (j + 1 < chars.length) push(ALNUM.indexOf(chars[j]) * 45 + ALNUM.indexOf(chars[j + 1]), 11);
          else push(ALNUM.indexOf(chars[j]), 6);
        }
      } else if (seg.mode === 'kanji') {
        push(chars.length, COUNT_BITS.kanji[group]);
        chars.forEach(function (ch) {
          var code = kanjiCodeOf(ch);
          var adjusted = code - (code < 0xa000 ? 0x8140 : 0xc140);
          push(((adjusted >> 8) * 0xc0) + (adjusted & 0xff), 13);
        });
      }
    });
    var term = Math.min(4, cap * 8 - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var out = [];
    for (var j2 = 0; j2 < bits.length; j2 += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[j2 + k];
      out.push(v);
    }
    var pads = [0xec, 0x11];
    var p = 0;
    while (out.length < cap) out.push(pads[p++ % 2]);
    return out;
  }

  function interleave(data, version, level) {
    var t = tableFor(version, normalizeLevel(level));
    var ecLen = t[1];
    var blocks = [];
    var pos = 0;
    [[t[2][0], t[2][1]], [t[3][0], t[3][1]]].forEach(function (g) {
      for (var i = 0; i < g[0]; i++) {
        var block = data.slice(pos, pos + g[1]);
        pos += g[1];
        blocks.push({ data: block, ec: rsRemainder(block, ecLen) });
      }
    });
    var out = [];
    var maxData = Math.max.apply(null, blocks.map(function (b) { return b.data.length; }));
    for (var i = 0; i < maxData; i++) {
      blocks.forEach(function (b) { if (i < b.data.length) out.push(b.data[i]); });
    }
    for (var j = 0; j < ecLen; j++) {
      blocks.forEach(function (b) { out.push(b.ec[j]); });
    }
    return out;
  }

  function formatBits(mask, level) {
    var levelBits = { L: 1, M: 0, Q: 3, H: 2 }[normalizeLevel(level)];
    var data = (levelBits << 3) | mask; /* 誤り訂正レベル L=01 / M=00 / Q=11 / H=10 */
    var d = data << 10;
    var g = 0x537;
    for (var i = 14; i >= 10; i--) {
      if ((d >>> i) & 1) d ^= g << (i - 10);
    }
    return (((data << 10) | d) ^ 0x5412) & 0x7fff;
  }
  function versionBits(version) {
    var d = version << 12;
    var g = 0x1f25;
    for (var i = 17; i >= 12; i--) {
      if ((d >>> i) & 1) d ^= g << (i - 12);
    }
    return ((version << 12) | d) & 0x3ffff;
  }

  function buildMatrix(version, codewords, mask, level) {
    var size = version * 4 + 17;
    var mod = [];
    var fn = []; /* 機能パターン（データで上書きしない） */
    for (var y = 0; y < size; y++) {
      mod.push(new Array(size).fill(false));
      fn.push(new Array(size).fill(false));
    }
    function set(x, y, v) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      mod[y][x] = !!v;
      fn[y][x] = true;
    }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
        }
      }
    }
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    /* タイミング */
    for (var i = 0; i < size; i++) {
      if (!fn[6][i]) set(i, 6, i % 2 === 0);
      if (!fn[i][6]) set(6, i, i % 2 === 0);
    }
    /* 位置合わせ */
    var centers = alignCenters(version);
    centers.forEach(function (cy) {
      centers.forEach(function (cx) {
        var corner = (cx === centers[0] && cy === centers[0]) ||
          (cx === centers[centers.length - 1] && cy === centers[0]) ||
          (cx === centers[0] && cy === centers[centers.length - 1]);
        if (corner) return;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      });
    });
    /* 形式情報の場所を予約（値は後で入れる） */
    for (var f = 0; f < 9; f++) {
      if (!fn[8][f]) set(f, 8, false);
      if (!fn[f][8]) set(8, f, false);
    }
    for (var f2 = 0; f2 < 8; f2++) {
      if (!fn[8][size - 1 - f2]) set(size - 1 - f2, 8, false);
      if (!fn[size - 1 - f2][8]) set(8, size - 1 - f2, false);
    }
    set(8, size - 8, true); /* 常に黒のモジュール */
    /* バージョン情報（7以上） */
    if (version >= 7) {
      var vb = versionBits(version);
      for (var v = 0; v < 18; v++) {
        var bit = ((vb >>> v) & 1) === 1;
        set(Math.floor(v / 3), size - 11 + (v % 3), bit);
        set(size - 11 + (v % 3), Math.floor(v / 3), bit);
      }
    }
    /* データ配置（右下から2列ずつジグザグ、6列目は飛ばす） */
    var bits = [];
    codewords.forEach(function (cw) {
      for (var b = 7; b >= 0; b--) bits.push((cw >>> b) & 1);
    });
    for (var r = 0; r < numRawDataModules(version) % 8; r++) bits.push(0);
    var idx = 0;
    var upward = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col = 5;
      for (var row = 0; row < size; row++) {
        var yy = upward ? size - 1 - row : row;
        for (var dc = 0; dc < 2; dc++) {
          var xx = col - dc;
          if (fn[yy][xx]) continue;
          var bit = idx < bits.length ? bits[idx++] : 0;
          var masked = bit === 1;
          if (maskBit(mask, xx, yy)) masked = !masked;
          mod[yy][xx] = masked;
        }
      }
      upward = !upward;
    }
    /* 形式情報 */
    var fb = formatBits(mask, level);
    var pos1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    for (var p1 = 0; p1 < 15; p1++) {
      mod[pos1[p1][1]][pos1[p1][0]] = ((fb >>> p1) & 1) === 1;
    }
    for (var p2 = 0; p2 < 8; p2++) {
      mod[8][size - 1 - p2] = ((fb >>> p2) & 1) === 1;
    }
    for (var p3 = 0; p3 < 7; p3++) {
      mod[size - 7 + p3][8] = ((fb >>> (8 + p3)) & 1) === 1;
    }
    mod[size - 8][8] = true;
    return mod;
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      default: return false;
    }
  }

  /* マスク評価（規格のペナルティ規則に沿った近似で十分。形式情報にマスク番号が入る） */
  function penalty(mod) {
    var size = mod.length;
    var score = 0;
    var x, y, run, color;
    for (y = 0; y < size; y++) {
      run = 1; color = mod[y][0];
      for (x = 1; x < size; x++) {
        if (mod[y][x] === color) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; color = mod[y][x]; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (x = 0; x < size; x++) {
      run = 1; color = mod[0][x];
      for (y = 1; y < size; y++) {
        if (mod[y][x] === color) run++;
        else { if (run >= 5) score += 3 + (run - 5); run = 1; color = mod[y][x]; }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var c = mod[y][x];
        if (mod[y][x + 1] === c && mod[y + 1][x] === c && mod[y + 1][x + 1] === c) score += 3;
      }
    }
    var pat1 = [true, false, true, true, true, false, true, false, false, false, false];
    var pat2 = [false, false, false, false, true, false, true, true, true, false, true];
    function matchPat(get) {
      var ok1 = true, ok2 = true;
      for (var i = 0; i < 11; i++) {
        if (get(i) !== pat1[i]) ok1 = false;
        if (get(i) !== pat2[i]) ok2 = false;
      }
      return ok1 || ok2;
    }
    for (y = 0; y < size; y++) {
      for (x = 0; x + 11 <= size; x++) {
        if (matchPat(function (i) { return mod[y][x + i]; })) score += 40;
      }
    }
    for (x = 0; x < size; x++) {
      for (y = 0; y + 11 <= size; y++) {
        if (matchPat(function (i) { return mod[y + i][x]; })) score += 40;
      }
    }
    var dark = 0;
    mod.forEach(function (row) { row.forEach(function (c) { if (c) dark++; }); });
    var pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function katagaeQR(text, level) {
    level = normalizeLevel(level);
    var m = measure(text, level);
    if (!m.version) return null;
    var codewords = interleave(encodeSegments(m.segments, m.version, level), m.version, level);
    var best = null;
    var bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var mod = buildMatrix(m.version, codewords, mask, level);
      var s = penalty(mod);
      if (s < bestScore) { bestScore = s; best = mod; }
    }
    return { version: m.version, size: best.length, modules: best,
      byteLength: new TextEncoder().encode(String(text)).length,
      bits: m.bits, capacity: byteCapacity(m.version, level),
      capacityBits: capacityBits(m.version, level), level: level,
      segments: m.segments.map(function (seg) { return seg.mode; }) };
  }
  katagaeQR.maxBytes = byteCapacity(40, 'M');
  katagaeQR.maxBytesL = byteCapacity(40, 'L');
  katagaeQR.maxBytesQ = byteCapacity(40, 'Q');
  katagaeQR.maxBytesH = byteCapacity(40, 'H');
  katagaeQR.byteCapacity = byteCapacity;
  katagaeQR.capacityBits = capacityBits;
  katagaeQR.measure = measure;
  katagaeQR.bitLength = function (text, level) { return measure(text, level || 'L').bits; };

  global.katagaeQR = katagaeQR;
  if (typeof module !== 'undefined' && module.exports) module.exports = katagaeQR;
})(typeof window !== 'undefined' ? window : globalThis);
