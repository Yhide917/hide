'use strict';
/* 型替えメモリー用 QRコード生成（バイトモード・誤り訂正レベルM・バージョン1〜20）
 * 外部ライブラリなしで、オフラインでもQRを作れるようにするための最小実装。
 * 使い方: katagaeQR(text) -> { version, size, modules } / 入りきらなければ null
 * modules[y][x] が true のマスを黒く塗る（余白は含まない）。 */
(function (global) {
  /* [総コードワード数, ブロックあたり誤り訂正コードワード数,
   *  [グループ1のブロック数, グループ1のデータコードワード数],
   *  [グループ2のブロック数, グループ2のデータコードワード数]] */
  var TABLE_M = [
    null,
    [26, 10, [1, 16], [0, 0]],
    [44, 16, [1, 28], [0, 0]],
    [70, 26, [1, 44], [0, 0]],
    [100, 18, [2, 32], [0, 0]],
    [134, 24, [2, 43], [0, 0]],
    [172, 16, [4, 27], [0, 0]],
    [196, 18, [4, 31], [0, 0]],
    [242, 22, [2, 38], [2, 39]],
    [292, 22, [3, 36], [2, 37]],
    [346, 26, [4, 43], [1, 44]],
    [404, 30, [1, 50], [4, 51]],
    [466, 22, [6, 36], [2, 37]],
    [532, 22, [8, 37], [1, 38]],
    [581, 24, [4, 40], [5, 41]],
    [655, 24, [5, 41], [5, 42]],
    [733, 28, [7, 45], [3, 46]],
    [815, 28, [10, 46], [1, 47]],
    [901, 26, [9, 43], [4, 44]],
    [991, 26, [3, 44], [11, 45]],
    [1085, 26, [3, 41], [13, 42]]
  ];
  var ALIGN = [
    null, [],
    [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62],
    [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74],
    [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
  ];
  var REMAINDER = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 3];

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

  function dataCapacity(version) {
    var t = TABLE_M[version];
    return t[2][0] * t[2][1] + t[3][0] * t[3][1];
  }
  function byteCapacity(version) {
    var bits = dataCapacity(version) * 8;
    var header = 4 + (version >= 10 ? 16 : 8);
    return Math.floor((bits - header) / 8);
  }

  function encodeData(bytes, version) {
    var cap = dataCapacity(version);
    var bits = [];
    function push(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    push(0x4, 4); /* バイトモード */
    push(bytes.length, version >= 10 ? 16 : 8);
    bytes.forEach(function (b) { push(b, 8); });
    var term = Math.min(4, cap * 8 - bits.length);
    for (var i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var out = [];
    for (var j = 0; j < bits.length; j += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[j + k];
      out.push(v);
    }
    var pads = [0xec, 0x11];
    var p = 0;
    while (out.length < cap) out.push(pads[p++ % 2]);
    return out;
  }

  function interleave(data, version) {
    var t = TABLE_M[version];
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

  function formatBits(mask) {
    var data = mask; /* 誤り訂正レベルM = 00 */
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

  function buildMatrix(version, codewords, mask) {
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
    var centers = ALIGN[version];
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
    for (var r = 0; r < REMAINDER[version]; r++) bits.push(0);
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
    var fb = formatBits(mask);
    var pos1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    for (var p1 = 0; p1 < 15; p1++) {
      mod[pos1[p1][1]][pos1[p1][0]] = ((fb >>> (14 - p1)) & 1) === 1;
    }
    for (var p2 = 0; p2 < 8; p2++) {
      mod[8][size - 1 - p2] = ((fb >>> (14 - p2)) & 1) === 1;
    }
    for (var p3 = 0; p3 < 7; p3++) {
      mod[size - 7 + p3][8] = ((fb >>> (6 - p3)) & 1) === 1;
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

  function katagaeQR(text) {
    var bytes = Array.from(new TextEncoder().encode(String(text)));
    var version = 0;
    for (var v = 1; v <= 20; v++) {
      if (bytes.length <= byteCapacity(v)) { version = v; break; }
    }
    if (!version) return null;
    var codewords = interleave(encodeData(bytes, version), version);
    var best = null;
    var bestScore = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      var mod = buildMatrix(version, codewords, mask);
      var s = penalty(mod);
      if (s < bestScore) { bestScore = s; best = mod; }
    }
    return { version: version, size: best.length, modules: best, byteLength: bytes.length, capacity: byteCapacity(version) };
  }
  katagaeQR.maxBytes = byteCapacity(20);

  global.katagaeQR = katagaeQR;
  if (typeof module !== 'undefined' && module.exports) module.exports = katagaeQR;
})(typeof window !== 'undefined' ? window : globalThis);
