/* ポケモン ぼうけん クイズ
 * 5さいからの ちえあそび。ぜんぶ ひらがな・カタカナ。
 * ポケモンの ずは PokéAPI の こうしきアートワークを がいぶ さんしょうしています。
 * データは この端末の localStorage だけに ほぞんします。
 */
(function () {
  'use strict';

  var ART_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/';
  var SPRITE_BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
  var PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<circle cx="50" cy="50" r="42" fill="#eef4fa" stroke="#b9c9d8" stroke-width="4"/>' +
    '<path d="M8 50a42 42 0 0 1 84 0z" fill="#dbe6f0"/>' +
    '<rect x="8" y="46" width="84" height="8" fill="#b9c9d8"/>' +
    '<circle cx="50" cy="50" r="12" fill="#fff" stroke="#b9c9d8" stroke-width="4"/>' +
    '</svg>'
  );

  /* =========================================================
     ずかん ポケモン（20ひき）
     ========================================================= */
  var POKEMON = [
    { id:25,  name:'ピカチュウ', kana:'ぴかちゅう', types:['でんき'], rare:2, comment:'ほっぺに でんきを ためるよ。ぴかぴか！' },
    { id:1,   name:'フシギダネ', kana:'ふしぎだね', types:['くさ','どく'], rare:2, comment:'せなかの たねが すこしずつ おおきくなるよ' },
    { id:4,   name:'ヒトカゲ',   kana:'ひとかげ', types:['ほのお'], rare:2, comment:'しっぽの ほのおが ゆらゆら もえてるよ' },
    { id:7,   name:'ゼニガメ',   kana:'ぜにがめ', types:['みず'], rare:2, comment:'こうらに みずを ためて とばせるよ' },
    { id:6,   name:'リザードン', kana:'りざーどん', types:['ほのお','ひこう'], rare:3, comment:'おおきな つばさで そらを とぶよ' },
    { id:133, name:'イーブイ',   kana:'いーぶい', types:['ノーマル','フェアリー'], rare:2, comment:'いろんな すがたに しんか できるんだって' },
    { id:39,  name:'プリン',     kana:'ぷりん', types:['ノーマル','フェアリー'], rare:1, comment:'うたごえが とっても きれいだよ' },
    { id:143, name:'カビゴン',   kana:'かびごん', types:['ノーマル'], rare:2, comment:'たべて ねて のんびり するのが すき' },
    { id:94,  name:'ゲンガー',   kana:'げんがー', types:['ゴースト','どく'], rare:2, comment:'かげに かくれて びっくり させるよ' },
    { id:151, name:'ミュウ',     kana:'みゅう', types:['エスパー'], rare:4, comment:'でんせつの ポケモン！ なんでも おぼえるよ' },
    { id:149, name:'カイリュー', kana:'かいりゅー', types:['ドラゴン','ひこう'], rare:3, comment:'そらを とぶのが だいすきな なかま' },
    { id:130, name:'ギャラドス', kana:'ぎゃらどす', types:['みず','ひこう'], rare:3, comment:'おこると こわいけど ほんとは やさしい？' },
    { id:384, name:'レックウザ', kana:'れっくうざ', types:['ドラゴン','ひこう'], rare:4, comment:'おおぞらを かけめぐる でんせつ！' },
    { id:445, name:'ガブリアス', kana:'がぶりあす', types:['ドラゴン','じめん'], rare:3, comment:'すなの なかを すいすい およぐよ' },
    { id:448, name:'ルカリオ',   kana:'るかりお', types:['かくとう','はがね'], rare:3, comment:'なかまを まもる かっこいい ファイター' },
    { id:658, name:'ゲッコウガ', kana:'げっこうが', types:['みず','あく'], rare:3, comment:'かげから ひょいと あらわれる にんじゃ' },
    { id:778, name:'ミミッキュ', kana:'みみっきゅ', types:['ゴースト','フェアリー'], rare:3, comment:'ばけものが すきな ふしぎな ポケモン' },
    { id:906, name:'ニャオハ',   kana:'にゃおは', types:['くさ'], rare:2, comment:'くさの かおりが する ネコの なかま' },
    { id:909, name:'ホゲータ',   kana:'ほげーた', types:['ほのお'], rare:2, comment:'おなかの ほのおで あったか ごはん' },
    { id:912, name:'クワッス',   kana:'くわっす', types:['みず'], rare:2, comment:'いつも きれいに している おしゃれさん' },
    { id:26,  name:'ライチュウ', kana:'らいちゅう', types:['でんき'], rare:2, comment:'ほっぺの でんきが もっと つよくなったよ' },
    { id:37,  name:'ロコン',     kana:'ろこん', types:['ほのお'], rare:1, comment:'ふわふわの 6ぽんの しっぽが かわいいね' },
    { id:50,  name:'ディグダ',   kana:'でぃぐだ', types:['じめん'], rare:1, comment:'つちの なかを もぐるのが とくいだよ' },
    { id:52,  name:'ニャース',   kana:'にゃーす', types:['ノーマル'], rare:1, comment:'おかねを あつめるのが だいすきな ネコ' },
    { id:54,  name:'コダック',   kana:'こだっく', types:['みず'], rare:1, comment:'あたまが いたいと ちからが でるんだって' },
    { id:58,  name:'ガーディ',   kana:'がーでぃ', types:['ほのお'], rare:1, comment:'なかよしの ひとの ために がんばるよ' },
    { id:79,  name:'ヤドン',     kana:'やどん', types:['みず','エスパー'], rare:1, comment:'のんびり していて いつも ぼーっと してるよ' },
    { id:92,  name:'ゴース',     kana:'ごーす', types:['ゴースト','どく'], rare:1, comment:'くらがりから ひょっこり あらわれるよ' },
    { id:131, name:'ラプラス',   kana:'らぷらす', types:['みず','こおり'], rare:3, comment:'ひとの せなかに のせて うみを はこぶよ' },
    { id:132, name:'メタモン',   kana:'めたもん', types:['ノーマル'], rare:2, comment:'なんにでも へんしん できちゃうよ' },
    { id:134, name:'シャワーズ', kana:'しゃわーず', types:['みず'], rare:2, comment:'みずを あやつる イーブイの なかま' },
    { id:135, name:'サンダース', kana:'さんだーす', types:['でんき'], rare:2, comment:'でんきを ピリピリっと とばすよ' },
    { id:136, name:'ブースター', kana:'ぶーすたー', types:['ほのお'], rare:2, comment:'もえさかる ほのおの イーブイの なかま' },
    { id:175, name:'トゲピー',   kana:'とげぴー', types:['フェアリー'], rare:2, comment:'かわいい こえで なかまを よぶよ' },
    { id:183, name:'マリル',     kana:'まりる', types:['みず','フェアリー'], rare:1, comment:'しっぽの まるい あわが おめかしの めじるし' },
    { id:197, name:'ブラッキー', kana:'ぶらっきー', types:['あく'], rare:3, comment:'つきよるに めを ひからせる イーブイの なかま' },
    { id:282, name:'サーナイト', kana:'さーないと', types:['エスパー','フェアリー'], rare:3, comment:'うつくしく やさしい エスパーの なかま' },
    { id:393, name:'ポッチャマ', kana:'ぽっちゃま', types:['みず'], rare:2, comment:'おすまし して あるく ペンギンの なかま' },
    { id:921, name:'パモ',       kana:'ぱも', types:['でんき'], rare:1, comment:'ほっぺを こすって でんきを だすよ' },
    { id:959, name:'デカヌチャン', kana:'でかぬちゃん', types:['フェアリー','はがね'], rare:3, comment:'おおきな ハンマーを ふりまわす ちからもち' },
    { id:3,   name:'フシギソウ', kana:'ふしぎそう', types:['くさ','どく'], rare:2, comment:'せなかの つぼみが おおきく なってきたよ' },
    { id:5,   name:'リザード',   kana:'りざーど', types:['ほのお'], rare:2, comment:'しっぽの ほのおが もっと つよくなったよ' },
    { id:8,   name:'カメール',   kana:'かめーる', types:['みず'], rare:2, comment:'ふさふさの しっぽが じまんの カメ' },
    { id:9,   name:'カメックス', kana:'かめっくす', types:['みず'], rare:3, comment:'こうらに 2ほんの ホースが ついているよ' },
    { id:12,  name:'バタフリー', kana:'ばたふりー', types:['むし','ひこう'], rare:2, comment:'はねの こなで みずを はじくよ' },
    { id:18,  name:'ピジョット', kana:'ぴじょっと', types:['ノーマル','ひこう'], rare:2, comment:'そらを はやく とぶ とりポケモン' },
    { id:24,  name:'アーボック', kana:'あーぼっく', types:['どく'], rare:2, comment:'おなかの もようが こわい ヘビ' },
    { id:35,  name:'ピッピ',     kana:'ぴっぴ', types:['フェアリー'], rare:2, comment:'つきの いしで パワーアップするよ' },
    { id:40,  name:'プクリン',   kana:'ぷくりん', types:['ノーマル','フェアリー'], rare:2, comment:'ふわふわの からだで うたうよ' },
    { id:45,  name:'ラフレシア', kana:'らふれしあ', types:['くさ','どく'], rare:3, comment:'おおきな はなびらを ひらくよ' },
    { id:59,  name:'ウインディ', kana:'ういんでぃ', types:['ほのお'], rare:3, comment:'いなずまの ように はやく はしるよ' },
    { id:65,  name:'フーディン', kana:'ふーでぃん', types:['エスパー'], rare:3, comment:'スプーンを まげる ちからを もつよ' },
    { id:68,  name:'カイリキー', kana:'かいりきー', types:['かくとう'], rare:3, comment:'4ほんの うでで いわを もちあげるよ' },
    { id:76,  name:'ゴローニャ', kana:'ごろーにゃ', types:['いわ','じめん'], rare:3, comment:'まるくなって やまを ころがるよ' },
    { id:77,  name:'ポニータ',   kana:'ぽにーた', types:['ほのお'], rare:2, comment:'たてがみが もえている こむすめ' },
    { id:87,  name:'ジュゴン',   kana:'じゅごん', types:['みず','こおり'], rare:2, comment:'うみの さむい ところが すきだよ' },
    { id:95,  name:'イワーク',   kana:'いわーく', types:['いわ','じめん'], rare:2, comment:'からだが いわで できた ヘビ' },
    { id:104, name:'カラカラ',   kana:'からから', types:['じめん'], rare:2, comment:'ほねを ぶんぶん ふりまわすよ' },
    { id:113, name:'ラッキー',   kana:'らっきー', types:['ノーマル'], rare:2, comment:'たまごを わけて げんきに するよ' },
    { id:123, name:'ストライク', kana:'すとらいく', types:['むし','ひこう'], rare:3, comment:'かまの きれあじが すごいよ' },
    { id:127, name:'カイロス',   kana:'かいろす', types:['むし'], rare:2, comment:'つのを つかって なげとばすよ' },
    { id:129, name:'コイキング', kana:'こいきんぐ', types:['みず'], rare:1, comment:'よわいけど しんかすると すごいよ' },
    { id:137, name:'ポリゴン',   kana:'ぽりごん', types:['ノーマル'], rare:3, comment:'でんのうの なかで うまれた ポケモン' },
    { id:147, name:'ミニリュウ', kana:'みにりゅう', types:['ドラゴン'], rare:3, comment:'うみを およいで そだつ ドラゴン' },
    { id:152, name:'チコリータ', kana:'ちこりーた', types:['くさ'], rare:2, comment:'くびの はっぱで においを かぐよ' },
    { id:155, name:'ヒノアラシ', kana:'ひのあらし', types:['ほのお'], rare:2, comment:'せなかから ほのおを ふくよ' },
    { id:158, name:'ワニノコ',   kana:'わにのこ', types:['みず'], rare:2, comment:'おおきな あごで かみつくよ' },
    { id:172, name:'ピチュー',   kana:'ぴちゅー', types:['でんき'], rare:2, comment:'ほっぺの でんきが まだ よわいよ' },
    { id:179, name:'メリープ',   kana:'めりーぷ', types:['でんき'], rare:1, comment:'ふわふわの けは でんきを ためるよ' },
    { id:196, name:'エーフィ',   kana:'えーふぃ', types:['エスパー'], rare:3, comment:'たいようの ひかりで パワーを ためるよ' },
    { id:212, name:'ハッサム',   kana:'はっさむ', types:['むし','はがね'], rare:3, comment:'はがねの からだで こうげきを はねかえすよ' },
    { id:243, name:'ライコウ',   kana:'らいこう', types:['でんき'], rare:4, comment:'いなずまと いっしょに はしる でんせつ' },
    { id:249, name:'ルギア',     kana:'るぎあ', types:['みず','ひこう'], rare:4, comment:'うみの そこで ねむる でんせつ' },
    { id:250, name:'ホウオウ',   kana:'ほうおう', types:['ほのお','ひこう'], rare:4, comment:'にじの おわりに すがたを みせる でんせつ' },
    { id:257, name:'バシャーモ', kana:'ばしゃーも', types:['ほのお','かくとう'], rare:3, comment:'パンチで いわを こわす ファイター' },
    { id:302, name:'ヤミラミ',   kana:'やみらみ', types:['あく','ゴースト'], rare:2, comment:'くらやみで ひかる めが とくちょう' },
    { id:330, name:'フライゴン', kana:'ふらいごん', types:['じめん','ドラゴン'], rare:3, comment:'はねで すなあらしを おこすよ' },
    { id:350, name:'ミロカロス', kana:'みろかろす', types:['みず'], rare:3, comment:'うつくしい すがたで しられてるよ' },
    { id:359, name:'アブソル',   kana:'あぶそる', types:['あく'], rare:3, comment:'さいやくを しらせる ポケモン' },
    { id:380, name:'ラティアス', kana:'らてぃあす', types:['ドラゴン','エスパー'], rare:4, comment:'そらを とぶ すがたが とっても はやいよ' },
    { id:398, name:'ムクホーク', kana:'むくほーく', types:['ノーマル','ひこう'], rare:3, comment:'おおきな つばさで まっすぐ とぶよ' },
    { id:447, name:'リオル',     kana:'りおる', types:['かくとう'], rare:2, comment:'あおい かげを おいかける こども' },
    { id:468, name:'トゲキッス', kana:'とげきっす', types:['フェアリー','ひこう'], rare:3, comment:'しあわせを はこぶと いわれているよ' },
    { id:470, name:'リーフィア', kana:'りーふぃあ', types:['くさ'], rare:3, comment:'はっぱの ような しっぽが あるよ' },
    { id:471, name:'グレイシア', kana:'ぐれいしあ', types:['こおり'], rare:3, comment:'からだを こおらせて まもるよ' },
    { id:494, name:'ビクティニ', kana:'びくてぃに', types:['エスパー','ほのお'], rare:4, comment:'あらそう ひとの こころを いやす でんせつ' },
    { id:700, name:'ニンフィア', kana:'にんふぃあ', types:['フェアリー'], rare:3, comment:'リボンの ような ふわふわで なかよし' },
    { id:725, name:'ニャビー',   kana:'にゃびー', types:['ほのお'], rare:2, comment:'くろい けを ていねいに なめる ネコ' },
    { id:813, name:'ヒバニー',   kana:'ひばにー', types:['ほのお'], rare:2, comment:'はしるのが はやい ウサギの なかま' },
    { id:373, name:'ボーマンダ', kana:'ぼーまんだ', types:['ドラゴン','ひこう'], rare:4, comment:'そらを とぶ つよい ドラゴン' }
  ];

  var TYPE_COLOR = {
    'でんき':'#E8AC00','ほのお':'#E85E22','みず':'#2B93D8','くさ':'#3F9E45','こおり':'#45B8D6',
    'かくとう':'#C4482F','どく':'#9243B8','じめん':'#B0863A','ひこう':'#5E9AD4','エスパー':'#D94C86',
    'むし':'#7AAC20','いわ':'#98805A','ゴースト':'#5C4A90','ドラゴン':'#4454BA','あく':'#473E52',
    'はがね':'#75849A','フェアリー':'#E56BAA','ノーマル':'#A08E72'
  };

  /* =========================================================
     クイズ（54もん）
     ========================================================= */
  var QUESTIONS = [
    /* --- かず --- */
    { cat:'かず', q:'ボールが 3こと 2こ。あわせて なんこ？', fig:{t:'count',item:'ball',groups:[3,2]}, choices:['4こ','5こ','6こ'], ans:1, exp:'3こと 2こで、あわせて 5こだよ。ゆびで かぞえてみよう！' },
    { cat:'かず', q:'ほしが 4つ あるよ。もう 1つ ふえたら なんこ？', fig:{t:'count',item:'star',groups:[4,1]}, choices:['5こ','4こ','6こ'], ans:0, exp:'4つの つぎは 5つ。ひとつ ふえたね！' },
    { cat:'かず', q:'ポケモンが 6ひき いるよ。2ひき かえったら のこりは なんびき？', fig:{t:'count',item:'mon',groups:[6]}, choices:['4ひき','5ひき','3ひき'], ans:0, exp:'6から 2 ひくと 4。のこりは 4ひきだよ。' },
    { cat:'かず', q:'1、2、3、… つぎの かずは どれ？', choices:['4','5','2'], ans:0, exp:'1、2、3、4。ひとつずつ ふえていくよ。' },
    { cat:'かず', q:'5より おおきい かずは どれ？', choices:['3','7','5'], ans:1, exp:'7は 5より おおきいよ。かずの ならびを みてみよう。' },
    { cat:'かず', q:'あめが 10こ。5こ たべたら のこりは なんこ？', fig:{t:'count',item:'candy',groups:[10]}, choices:['5こ','4こ','6こ'], ans:0, exp:'10から 5 ひくと 5。のこりは 5こだよ。' },
    { cat:'かず', q:'ボールが 4こと 4こ。あわせて なんこ？', fig:{t:'count',item:'ball',groups:[4,4]}, choices:['8こ','7こ','9こ'], ans:0, exp:'4と 4で 8こ。おおきい かずだね！' },
    { cat:'かず', q:'1こと 1こと 1こ。あわせて なんこ？', fig:{t:'count',item:'mon',groups:[1,1,1]}, choices:['3こ','2こ','4こ'], ans:0, exp:'1が 3つで 3こだよ。' },
    { cat:'かず', q:'「3」は なんて よむ？', choices:['さん','に','よん'], ans:0, exp:'3は「さん」と よむよ。' },
    { cat:'かず', q:'「7」は なんて よむ？', choices:['なな','ろく','はち'], ans:0, exp:'7は「なな」と よむよ。「しち」とも いうんだ。' },
    { cat:'かず', q:'ボールを 1こずつ あげます。3にんで いくつ いる？', choices:['3こ','2こ','4こ'], ans:0, exp:'1こ × 3にん = 3こだよ。' },

    /* --- いろ --- */
    { cat:'いろ', q:'ぴかちゅう（ピカチュウ）は なにいろが おおい？', choices:['きいろ','あか','あお'], ans:0, exp:'ぴかちゅう（ピカチュウ）は きいろ！ でんきの ポケモンだよ。' },
    { cat:'いろ', q:'モンスターボールの うえの いろは なにいろ？', fig:{t:'shape',kind:'pokeball'}, choices:['あか','みどり','しろ'], ans:0, exp:'うえが あか、したが しろの ボールだよ。' },
    { cat:'いろ', q:'みずは なにいろ？', choices:['あお','きいろ','あか'], ans:0, exp:'うみや みずは あおく みえるね。' },
    { cat:'いろ', q:'くさは なにいろ？', choices:['みどり','あか','むらさき'], ans:0, exp:'くさは みどりいろ。はっぱも みどりだね。' },
    { cat:'いろ', q:'いちごは なにいろ？', choices:['あか','あお','きいろ'], ans:0, exp:'いちごは あかい くだものだよ。' },
    { cat:'いろ', q:'そらは はれた ひに なにいろ？', choices:['あお','みどり','くろ'], ans:0, exp:'はれた ひの そらは あおいね。' },

    /* --- かたち --- */
    { cat:'かたち', q:'この かたちの なまえは？', fig:{t:'shape',kind:'circle'}, choices:['まる','さんかく','しかく'], ans:0, exp:'ころんと まるい かたちだよ。' },
    { cat:'かたち', q:'この かたちの なまえは？', fig:{t:'shape',kind:'triangle'}, choices:['さんかく','まる','ほし'], ans:0, exp:'かどが 3つ あるから さんかくだよ。' },
    { cat:'かたち', q:'おうちの テレビの かたちは どれ？', choices:['しかく','まる','さんかく'], ans:0, exp:'テレビは しかくい かたちだね。' },
    { cat:'かたち', q:'ボールの かたちは どれ？', choices:['まる','しかく','さんかく'], ans:0, exp:'ボールは ころころ まるいよ。' },

    /* --- ことば --- */
    { cat:'ことば', q:'「ぴかちゅう」の さいしょの もじは どれ？', fig:{t:'word',text:'ぴかちゅう'}, choices:['ぴ','か','ち'], ans:0, exp:'さいしょの もじは「ぴ」だよ。' },
    { cat:'ことば', q:'「あつい」の はんたいの ことばは？', choices:['つめたい','おおきい','たかい'], ans:0, exp:'あついの はんたいは つめたい！' },
    { cat:'ことば', q:'「おおきい」の はんたいの ことばは？', choices:['ちいさい','ながい','たかい'], ans:0, exp:'おおきいの はんたいは ちいさいだよ。' },
    { cat:'ことば', q:'「モンスターボール」の さいしょの もじは？', choices:['も','ん','す'], ans:0, exp:'さいしょの もじは「も」だよ。' },
    { cat:'ことば', q:'「あ」から はじまる ことばは どれ？', choices:['あめ','いぬ','うみ'], ans:0, exp:'「あめ」は「あ」から はじまるよ。' },
    { cat:'ことば', q:'「し」から はじまる ことばは どれ？', choices:['しか','とり','くま'], ans:0, exp:'「しか」は「し」から はじまるよ。' },
    { cat:'ことば', q:'「いぬ」の こえは どれ？', choices:['わんわん','にゃー','こけこっこ'], ans:0, exp:'いぬは「わんわん」と なくよ。' },
    { cat:'ことば', q:'「くさ」の さいごの もじは どれ？', choices:['さ','く','し'], ans:0, exp:'「くさ」の おわりは「さ」だよ。' },

    /* --- とけい --- */
    { cat:'とけい', q:'ながいはりが 12、みじかいはりが 3。なんじ？', fig:{t:'clock',h:3,m:0}, choices:['3じ','12じ','6じ'], ans:0, exp:'みじかいはりが さしている かずが じかんだよ。3じ！' },
    { cat:'とけい', q:'ながいはりが 12、みじかいはりが 6。なんじ？', fig:{t:'clock',h:6,m:0}, choices:['6じ','9じ','3じ'], ans:0, exp:'みじかいはりが 6を さしているね。6じだよ。' },
    { cat:'とけい', q:'ながいはりが 12、みじかいはりが 9。なんじ？', fig:{t:'clock',h:9,m:0}, choices:['9じ','6じ','12じ'], ans:0, exp:'みじかいはりが 9を さしているよ。9じ！' },
    { cat:'とけい', q:'ながいはりが 6。みじかいはりは 12と 1の あいだ。なんじ なんぷん？', fig:{t:'clock',h:12,m:30}, choices:['12じはん','6じはん','12じ'], ans:0, exp:'ながいはりが 6の ときは「はん」だよ。12じはん！' },

    /* --- くらべっこ --- */
    { cat:'くらべっこ', q:'いちばん おおきいのは どれ？', fig:{t:'size',shape:'star',sizes:[0.55,1,0.78]}, choices:['1ばん','2ばん','3ばん'], ans:1, noShuffle:true, exp:'2ばんの ほしが いちばん おおきいね。' },
    { cat:'くらべっこ', q:'いちばん ちいさいのは どれ？', fig:{t:'size',shape:'star',sizes:[0.9,0.5,0.72]}, choices:['1ばん','2ばん','3ばん'], ans:1, noShuffle:true, exp:'2ばんの ほしが いちばん ちいさいよ。' },
    { cat:'くらべっこ', q:'いちばん ながい せんは どれ？', fig:{t:'lines',lens:[0.55,1,0.78]}, choices:['1ばん','2ばん','3ばん'], ans:1, noShuffle:true, exp:'2ばんの せんが いちばん ながいね。' },

    /* --- しょうかいした ポケモン --- */
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:25}, choices:['ぴかちゅう（ピカチュウ）','いーぶい（イーブイ）','ぷりん（プリン）'], ans:0, exp:'ぴかちゅう（ピカチュウ）だよ！ ほっぺに でんきを ためるんだ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:1}, choices:['ふしぎだね（フシギダネ）','ぜにがめ（ゼニガメ）','ひとかげ（ヒトカゲ）'], ans:0, exp:'ふしぎだね（フシギダネ）だよ！ せなかに たねが あるね。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:4}, choices:['ひとかげ（ヒトカゲ）','りざーどん（リザードン）','ほげーた（ホゲータ）'], ans:0, exp:'ひとかげ（ヒトカゲ）だよ！ しっぽに ほのおが あるよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:7}, choices:['ぜにがめ（ゼニガメ）','くわっす（クワッス）','ぎゃらどす（ギャラドス）'], ans:0, exp:'ぜにがめ（ゼニガメ）だよ！ こうらが じょうぶなんだ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:133}, choices:['いーぶい（イーブイ）','ぷりん（プリン）','かびごん（カビゴン）'], ans:0, exp:'いーぶい（イーブイ）だよ！ しんかが たのしみだね。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:143}, choices:['かびごん（カビゴン）','がぶりあす（ガブリアス）','るかりお（ルカリオ）'], ans:0, exp:'かびごん（カビゴン）だよ！ おおきくて のんびりやさん。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:778}, choices:['みみっきゅ（ミミッキュ）','げんがー（ゲンガー）','みゅう（ミュウ）'], ans:0, exp:'みみっきゅ（ミミッキュ）だよ！ ぬのを かぶった ふしぎな ポケモン。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:906}, choices:['にゃおは（ニャオハ）','ほげーた（ホゲータ）','くわっす（クワッス）'], ans:0, exp:'にゃおは（ニャオハ）だよ！ くさの かおりが するよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:94}, choices:['げんがー（ゲンガー）','みみっきゅ（ミミッキュ）','みゅう（ミュウ）'], ans:0, exp:'げんがー（ゲンガー）だよ！ げんがーは ゴーストの ポケモン。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:151}, choices:['みゅう（ミュウ）','ぷりん（プリン）','いーぶい（イーブイ）'], ans:0, exp:'みゅう（ミュウ）だよ！ でんせつの ポケモンなんだ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:384}, choices:['れっくうざ（レックウザ）','かいりゅー（カイリュー）','ぎゃらどす（ギャラドス）'], ans:0, exp:'れっくうざ（レックウザ）だよ！ おおぞらを とぶ でんせつ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:448}, choices:['るかりお（ルカリオ）','げっこうが（ゲッコウガ）','がぶりあす（ガブリアス）'], ans:0, exp:'るかりお（ルカリオ）だよ！ かっこいい ファイターだね。' },

    /* --- タイプ --- */
    { cat:'タイプ', q:'ほのおに つよいのは どれ？', choices:[{t:'みず',c:'#2B93D8'},{t:'くさ',c:'#3F9E45'},{t:'でんき',c:'#E8AC00'}], ans:0, exp:'ほのおは みずで きえちゃうよ。みずが つよい！' },
    { cat:'タイプ', q:'みずに つよいのは どれ？', choices:[{t:'くさ',c:'#3F9E45'},{t:'ほのお',c:'#E85E22'},{t:'でんき',c:'#E8AC00'}], ans:0, exp:'くさは みずを のんで げんき！ だから くさが つよいよ。' },
    { cat:'タイプ', q:'くさに つよいのは どれ？', choices:[{t:'ほのお',c:'#E85E22'},{t:'みず',c:'#2B93D8'},{t:'こおり',c:'#45B8D6'}], ans:0, exp:'ほのおは くさを もやしちゃう。だから ほのおが つよいよ。' },
    { cat:'タイプ', q:'ぴかちゅう（ピカチュウ）の でんきに つよいのは どれ？', choices:[{t:'じめん',c:'#B0863A'},{t:'みず',c:'#2B93D8'},{t:'ひこう',c:'#5E9AD4'}], ans:0, exp:'でんきは じめんに きかないんだ。じめんが つよいよ。' },
    { cat:'タイプ', q:'ひとかげ（ヒトカゲ）の ほのおに つよいのは どれ？', choices:[{t:'みず',c:'#2B93D8'},{t:'くさ',c:'#3F9E45'},{t:'でんき',c:'#E8AC00'}], ans:0, exp:'ひとかげ（ヒトカゲ）の ほのおも みずが にがて。みずが つよいよ。' },
    { cat:'タイプ', q:'ぜにがめ（ゼニガメ）の みずに つよいのは どれ？', choices:[{t:'くさ',c:'#3F9E45'},{t:'ほのお',c:'#E85E22'},{t:'でんき',c:'#E8AC00'}], ans:0, exp:'ぜにがめ（ゼニガメ）の みずも くさが つよいよ。' },

    /* --- なぞなぞ --- */
    { cat:'なぞなぞ', q:'そらを とぶ ポケモンの タイプは？', choices:['ひこう','みず','じめん'], ans:0, exp:'そらを とぶのは ひこうタイプ！' },
    { cat:'なぞなぞ', q:'モンスターボールで なにを する？', choices:['なかまを ゲット','ごはんを たべる','ねる'], ans:0, exp:'ボールで ポケモンを ゲットするよ！' },
    { cat:'なぞなぞ', q:'よるに でてくる ふわふわの ポケモンは？', choices:['ゴースト','ほのお','いわ'], ans:0, exp:'ゴーストは よるが すきなんだって。' },
    { cat:'なぞなぞ', q:'こおりの ポケモンを さわると どんな かんじ？', choices:['つめたい','あつい','ふわふわ'], ans:0, exp:'こおりは つめたいね。ひやっと するよ。' },

    /* --- 追加30もん：ポケモンの なまえ（とうろくした なかま） --- */
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:175}, choices:['とげぴー（トゲピー）','ぴっぴ（ピッピ）','ぷくりん（プクリン）'], ans:0, exp:'とげぴー（トゲピー）だよ！ かわいい こえで なくんだ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:131}, choices:['らぷらす（ラプラス）','じゅごん（ジュゴン）','みろかろす（ミロカロス）'], ans:0, exp:'らぷらす（ラプラス）だよ！ ひとの せなかに のせて はこぶよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:197}, choices:['ぶらっきー（ブラッキー）','えーふぃ（エーフィ）','にんふぃあ（ニンフィア）'], ans:0, exp:'ぶらっきー（ブラッキー）だよ！ つきよるに めが ひかるよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:282}, choices:['さーないと（サーナイト）','みろかろす（ミロカロス）','らてぃあす（ラティアス）'], ans:0, exp:'さーないと（サーナイト）だよ！ やさしい エスパーの なかま。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:393}, choices:['ぽっちゃま（ポッチャマ）','くわっす（クワッス）','ぜにがめ（ゼニガメ）'], ans:0, exp:'ぽっちゃま（ポッチャマ）だよ！ おすまし して あるくよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:959}, choices:['でかぬちゃん（デカヌチャン）','ぽにーた（ポニータ）','ひばにー（ヒバニー）'], ans:0, exp:'でかぬちゃん（デカヌチャン）だよ！ おおきな ハンマーを もってるよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:37}, choices:['ろこん（ロコン）','ぷくりん（プクリン）','りーふぃあ（リーフィア）'], ans:0, exp:'ろこん（ロコン）だよ！ 6ぽんの しっぽが かわいいね。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:54}, choices:['こだっく（コダック）','ぜにがめ（ゼニガメ）','ぽっちゃま（ポッチャマ）'], ans:0, exp:'こだっく（コダック）だよ！ あたまが いたいと ちからが でるよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:132}, choices:['めたもん（メタモン）','ぷりん（プリン）','かびごん（カビゴン）'], ans:0, exp:'めたもん（メタモン）だよ！ なんにでも へんしん できるよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:134}, choices:['しゃわーず（シャワーズ）','さんだーす（サンダース）','ぶーすたー（ブースター）'], ans:0, exp:'しゃわーず（シャワーズ）だよ！ みずを あやつる イーブイの なかま。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:135}, choices:['さんだーす（サンダース）','しゃわーず（シャワーズ）','でかぬちゃん（デカヌチャン）'], ans:0, exp:'さんだーす（サンダース）だよ！ でんきを ピリピリ とばすよ。' },
    { cat:'ポケモン', q:'この ポケモンの なまえは なーんだ？', fig:{t:'poke',id:136}, choices:['ぶーすたー（ブースター）','ぶらっきー（ブラッキー）','らいこう（ライコウ）'], ans:0, exp:'ぶーすたー（ブースター）だよ！ もえさかる ほのおの なかま。' },

    /* --- いろ --- */
    { cat:'いろ', q:'ぷりん（プリン）の からだは なにいろ？', choices:['ぴんく','みどり','くろ'], ans:0, exp:'プリンは ぴんくの まるい からだだよ。' },
    { cat:'いろ', q:'ゼニガメの こうらは なにいろ？', choices:['ちゃいろ','あか','きいろ'], exp:'ゼニガメの こうらは ちゃいろ。かたい こうらだよ。', ans:0 },
    { cat:'いろ', q:'はっぱは なにいろ？', choices:['みどり','あか','あお'], ans:0, exp:'はっぱは みどりいろ。くさも おなじだね。' },
    { cat:'いろ', q:'つちは なにいろ？', choices:['ちゃいろ','あお','しろ'], ans:0, exp:'つちは ちゃいろ。じめんの いろだね。' },

    /* --- かたち --- */
    { cat:'かたち', q:'この かたちの なまえは？', fig:{t:'shape',kind:'square'}, choices:['しかく','まる','さんかく'], ans:0, exp:'かどが 4つ あるから しかく。テレビも しかくだね。' },
    { cat:'かたち', q:'たまごの かたちは どれに ちかい？', choices:['まる','しかく','さんかく'], ans:0, exp:'たまごは ころんと まるい かたちだよ。' },
    { cat:'かたち', q:'えんぴつの かたちは どれに ちかい？', choices:['ながい しかく','まる','さんかく'], ans:0, exp:'えんぴつは ながい しかくの かたちだね。' },

    /* --- かず --- */
    { cat:'かず', q:'ボールが 5こと 5こ。あわせて なんこ？', fig:{t:'count',item:'ball',groups:[5,5]}, choices:['10こ','9こ','8こ'], ans:0, exp:'5と 5で 10こ。りょうての ゆびで かぞえてみよう！' },
    { cat:'かず', q:'あめが 8こ。3こ たべたら のこりは なんこ？', fig:{t:'count',item:'candy',groups:[8]}, choices:['5こ','4こ','6こ'], ans:0, exp:'8から 3 ひくと 5。のこりは 5こだよ。' },
    { cat:'かず', q:'「10」は なんて よむ？', choices:['じゅう','いち','ひゃく'], ans:0, exp:'10は「じゅう」と よむよ。' },

    /* --- とけい --- */
    { cat:'とけい', q:'ながいはりが 12、みじかいはりが 7。なんじ？', fig:{t:'clock',h:7,m:0}, choices:['7じ','8じ','5じ'], ans:0, exp:'みじかいはりが 7を さしているね。7じだよ。' },
    { cat:'とけい', q:'ながいはりが 6。みじかいはりは 3と 4の あいだ。なんじ なんぷん？', fig:{t:'clock',h:3,m:30}, choices:['3じはん','4じはん','6じ'], ans:0, exp:'ながいはりが 6の ときは「はん」だよ。3じはん！' },

    /* --- ことば --- */
    { cat:'ことば', q:'「ぴかちゅう」の さいごの もじは？', fig:{t:'word',text:'ぴかちゅう'}, choices:['う','ぴ','ち'], ans:0, exp:'おわりの もじは「う」だよ。' },
    { cat:'ことば', q:'しりとり！「ぱん」の つぎに くるのは どれ？', choices:['んま?','ぱん','ぴか'], ans:0, exp:'「ぱん」は「ん」で おわるから しりとりは おわり。でも あたらしい ことばは「ぱ」からだよ。' },
    { cat:'ことば', q:'しりとり！「りんご」の つぎに くるのは どれ？', choices:['ごりら','りんご','みかん'], ans:0, exp:'「りんご」は「ご」で おわるね。「ごりら」が つづくよ。' },
    { cat:'ことば', q:'なかまはずれは どれ？', choices:['いぬ','ねこ','じゃがいも'], ans:2, exp:'いぬと ねこは いきもの。じゃがいもは やさいだよ。' },
    { cat:'ことば', q:'なかまはずれは どれ？', choices:['りんご','みかん','ごみトラック'], ans:2, exp:'りんごと みかんは くだもの。ごみトラックは のりものだね。' },
    { cat:'ことば', q:'「せんせい」の さいしょの もじは？', choices:['せ','い','ん'], ans:0, exp:'さいしょは「せ」だよ。せ・ん・せ・い。' },

    /* --- せいかつ --- */
    { cat:'せいかつ', q:'ゆきが ふるのは どんな きせつ？', choices:['ふゆ','なつ','はる'], ans:0, exp:'ゆきは ふゆ。さむい きせつだよ。' },
    { cat:'せいかつ', q:'ひまわりが さくのは どんな きせつ？', choices:['なつ','ふゆ','あき'], ans:0, exp:'ひまわりは なつに さく はなだよ。' },
    { cat:'せいかつ', q:'そらを とぶ のりものは どれ？', choices:['ひこうき','くるま','ふね'], ans:0, exp:'そらを とぶのは ひこうき。くるまは みち、ふねは うみだね。' },

    /* --- タイプ --- */
    { cat:'タイプ', q:'でんきに つよいのは どれ？', choices:[{t:'じめん',c:'#B0863A'},{t:'みず',c:'#2B93D8'},{t:'ひこう',c:'#5E9AD4'}], ans:0, exp:'でんきは じめんに きかないんだ。じめんが つよいよ。' },
    { cat:'タイプ', q:'ほのおに つよいのは どれ？', choices:[{t:'みず',c:'#2B93D8'},{t:'くさ',c:'#3F9E45'},{t:'むし',c:'#7AAC20'}], ans:0, exp:'ほのおは みずで きえちゃう。みずが つよいよ。' }
  ];

  var CAT_EMOJI = { 'かず':'🔢', 'いろ':'🎨', 'かたち':'🔺', 'ことば':'✏️', 'とけい':'🕒', 'くらべっこ':'📏', 'ポケモン':'🖼️', 'タイプ':'⚡', 'なぞなぞ':'❓', 'せいかつ':'🏠', 'たしざん':'➕' };

  /* =====================================================
     たしざん（5〜6さいむけ）
     こたえが 2〜10 の 1けた＋1けたを 5もん
     ===================================================== */
  var ADD_ITEMS = ['ball', 'star', 'berry', 'candy', 'mon'];

  function dayNumber() {
    var d = new Date();
    return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  }

  function addChoices(ans, a, b, max) {
    var set = [ans];
    var hi = max || 12;
    var avoid = {};
    avoid[a] = true; avoid[b] = true; /* 3±2 の 「3」「2」を まちがいの こたえに しない */
    var deltas = shuffle([-1, 1, -2, 2, -3, 3]);
    for (var i = 0; i < deltas.length && set.length < 3; i++) {
      var v = ans + deltas[i];
      if (v >= 1 && v <= hi && set.indexOf(v) < 0 && !avoid[v]) set.push(v);
    }
    var extra = 1;
    while (set.length < 3) {
      if (set.indexOf(extra) < 0 && !avoid[extra]) set.push(extra);
      extra++;
    }
    return shuffle(set).map(function (n) { return String(n); });
  }

  /* たしざん むずかしい（すうじ だけ・こたえ 2〜20・ときどき 3つの かず） */
  function makeAdditionHardRun() {
    var pool = [];
    for (var a = 1; a <= 9; a++) {
      for (var b = 1; b <= 9; b++) {
        if (a + b >= 3 && a + b <= 18) pool.push([a, b]);
      }
    }
    pool = shuffle(pool);
    var usedSum = {};
    var picked = [];
    for (var i = 0; i < pool.length && picked.length < 5; i++) {
      var sum = pool[i][0] + pool[i][1];
      if (usedSum[sum]) continue;
      usedSum[sum] = true;
      picked.push(pool[i]);
    }
    /* 5もん ちゅう 2もんは 3つの かずに する（こたえ 20いか） */
    var triIdx = shuffle([0, 1, 2, 3, 4]).slice(0, 2);
    return picked.map(function (p, idx) {
      var x = p[0], y = p[1];
      if (triIdx.indexOf(idx) >= 0) {
        var z = 0;
        for (var k = 0; k < 20; k++) {
          z = 1 + rand(9);
          if (x + y + z <= 20 && x + y + z >= 8) break;
        }
        if (x + y + z > 20) z = 1;
        var tot = x + y + z;
        var ch3 = addChoices(tot, x, y, 20);
        return {
          cat: 'たしざん',
          q: x + ' ＋ ' + y + ' ＋ ' + z + ' は いくつ？',
          speak: kanaNum(x) + ' たす ' + kanaNum(y) + ' たす ' + kanaNum(z) + ' は いくつ？',
          choices: ch3,
          ans: ch3.indexOf(String(tot)),
          exp: x + 'と ' + y + 'と ' + z + 'を あわせると ' + tot + 'に なるよ！'
        };
      }
      var ans = x + y;
      var choices = addChoices(ans, x, y, 20);
      return {
        cat: 'たしざん',
        q: x + ' ＋ ' + y + ' は いくつ？',
        speak: kanaNum(x) + ' たす ' + kanaNum(y) + ' は いくつ？',
        choices: choices,
        ans: choices.indexOf(String(ans)),
        exp: x + 'と ' + y + 'を あわせると ' + ans + 'に なるよ！'
      };
    });
  }

  function makeAdditionRun(level) {
    if (level === 2) return makeAdditionHardRun();
    var item = ADD_ITEMS[dayNumber() % ADD_ITEMS.length];
    var pool = [];
    for (var a = 1; a <= 9; a++) {
      for (var b = 1; b <= 9; b++) {
        if (a + b >= 2 && a + b <= 10) pool.push([a, b]);
      }
    }
    pool = shuffle(pool);
    var usedSum = {};
    var picked = [];
    for (var i = 0; i < pool.length && picked.length < 5; i++) {
      var sum = pool[i][0] + pool[i][1];
      if (usedSum[sum]) continue;
      usedSum[sum] = true;
      picked.push(pool[i]);
    }
    return picked.map(function (p) {
      var x = p[0], y = p[1], ans = x + y;
      var choices = addChoices(ans, x, y);
      return {
        cat: 'たしざん',
        q: x + ' ＋ ' + y + ' は いくつ？',
        speak: kanaNum(x) + ' たす ' + kanaNum(y) + ' は いくつ？',
        fig: { t: 'add', a: x, b: y, item: item },
        choices: choices,
        ans: choices.indexOf(String(ans)),
        exp: x + 'と ' + y + 'を あわせると ' + ans + 'に なるよ！ ゆびで かぞえてみよう。'
      };
    });
  }

  /* =========================================================
     ずの よみこみ
     ========================================================= */
  window.__pokeImgError = function (img) {
    var stage = img.getAttribute('data-stage');
    var id = img.getAttribute('data-id');
    /* マルかバツの ずは かさねる ずと いっしょに かわるので、ずが ちがう ときは かさねを けす */
    if (img.className && img.className.indexOf('mm-img') >= 0) {
      var ov = img.parentNode && img.parentNode.querySelector ? img.parentNode.querySelector('svg.mm-svg') : null;
      if (ov) ov.parentNode.removeChild(ov);
    }
    if (stage === '0' || stage === null) {
      img.setAttribute('data-stage', '1');
      img.src = SPRITE_BASE + id + '.png';
    } else {
      img.onerror = null;
      img.setAttribute('data-stage', '2');
      img.src = PLACEHOLDER;
    }
  };

  function pokeImg(id, cls, eager, size) {
    var wh = size ? ' width="' + size + '" height="' + size + '"' : '';
    return '<img class="' + (cls || '') + '" src="' + ART_BASE + id + '.png"' + wh +
      ' alt="" data-id="' + id + '" data-stage="0" loading="' + (eager ? 'eager' : 'lazy') +
      '" decoding="async" onerror="window.__pokeImgError&&window.__pokeImgError(this)">';
  }

  var preloadCache = {};
  function preloadPoke(id, cb) {
    if (preloadCache[id] === 'ok' || preloadCache[id] === 'fail') { if (cb) cb(); return; }
    var done = false;
    function finish(ok) {
      if (done) return;
      done = true;
      preloadCache[id] = ok ? 'ok' : 'fail';
      if (cb) cb();
    }
    var im = new Image();
    im.onload = function () { finish(true); };
    im.onerror = function () {
      var im2 = new Image();
      im2.onload = function () { finish(true); };
      im2.onerror = function () { finish(false); };
      im2.src = SPRITE_BASE + id + '.png';
    };
    im.src = ART_BASE + id + '.png';
    setTimeout(function () { finish(true); }, 2600);
  }

  /* =========================================================
     ほぞん
     ========================================================= */
  var DEX_KEY = 'kids_monster_dex_v1';
  var SOUND_KEY = 'kids_sound_v1';

  function loadDex() {
    try {
      var raw = localStorage.getItem(DEX_KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.v === 1 && d.got && typeof d.got === 'object') return d;
      }
    } catch (e) {}
    return { v: 1, got: {} };
  }
  var dex = loadDex();

  function saveDex() {
    try { localStorage.setItem(DEX_KEY, JSON.stringify(dex)); } catch (e) {}
  }

  /* ボールゲージ（0〜5）：せいかい 1つで +1 */
  var GAUGE_KEY = 'kids_ball_gauge_v1';
  var BALL_MAX = 5;
  function loadBalls() {
    try {
      var v = parseInt(localStorage.getItem(GAUGE_KEY), 10);
      if (!isNaN(v)) return Math.max(0, Math.min(BALL_MAX, v));
    } catch (e) {}
    return 0;
  }
  var balls = loadBalls();
  function saveBalls() {
    try { localStorage.setItem(GAUGE_KEY, String(balls)); } catch (e) {}
  }

  /* =========================================================
     おと（Web Audio）
     ========================================================= */
  var Sound = (function () {
    var ctx = null;
    var on = true;
    try { on = localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) {}

    function ensure() {
      if (!on) return null;
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }

    function tone(freq, delay, dur, type, vol) {
      var c = ensure();
      if (!c) return;
      try {
        var t = c.currentTime + (delay || 0);
        var o = c.createOscillator();
        var g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.12), t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + 0.04);
      } catch (e) {}
    }

    function slide(f1, f2, delay, dur, type, vol) {
      var c = ensure();
      if (!c) return;
      try {
        var t = c.currentTime + (delay || 0);
        var o = c.createOscillator();
        var g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(f1, t);
        o.frequency.exponentialRampToValueAtTime(f2, t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.12), t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + dur + 0.04);
      } catch (e) {}
    }

    return {
      unlock: function () { ensure(); },
      isOn: function () { return on; },
      setOn: function (v) {
        on = !!v;
        try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch (e) {}
        if (on) this.tap();
      },
      tap: function () { tone(760, 0, 0.06, 'square', 0.06); },
      correct: function () {
        [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.085, 0.2, 'triangle', 0.15); });
        tone(1568, 0.35, 0.28, 'sine', 0.08);
      },
      wrong: function () {
        tone(392, 0, 0.16, 'sine', 0.1);
        tone(294, 0.16, 0.26, 'sine', 0.09);
      },
      ballShake: function () { tone(520, 0, 0.05, 'square', 0.05); tone(300, 0.05, 0.06, 'triangle', 0.05); },
      pop: function () { slide(500, 1400, 0, 0.16, 'triangle', 0.12); },
      get: function () {
        [784, 988, 1175, 1568, 2093].forEach(function (f, i) { tone(f, i * 0.075, 0.24, 'triangle', 0.12); });
        tone(1047, 0.42, 0.4, 'sine', 0.07);
      },
      cry: function (i) {
        var base = 520 + (i % 7) * 38;
        tone(base, 0, 0.09, 'square', 0.07);
        tone(base * 1.5, 0.1, 0.12, 'square', 0.06);
        tone(base * 1.25, 0.23, 0.18, 'triangle', 0.07);
      },
      rustle: function () {
        tone(190, 0, 0.05, 'square', 0.05);
        tone(250, 0.07, 0.05, 'square', 0.05);
        tone(210, 0.14, 0.06, 'square', 0.05);
        tone(270, 0.21, 0.06, 'square', 0.04);
      },
      throwBall: function () { slide(320, 980, 0, 0.24, 'triangle', 0.1); },
      encounter: function () { tone(660, 0, 0.1, 'square', 0.08); tone(880, 0.12, 0.14, 'square', 0.08); },
      escape: function () { slide(760, 260, 0, 0.4, 'sine', 0.1); tone(300, 0.36, 0.3, 'sine', 0.07); },
      nope: function () { tone(340, 0, 0.1, 'triangle', 0.06); },
      /* ⚔️ じゃんけん バトル */
      btReady: function () { tone(620, 0, 0.06, 'square', 0.05); tone(700, 0.09, 0.06, 'square', 0.05); },
      btPon: function () { tone(980, 0, 0.05, 'square', 0.09); tone(1310, 0.06, 0.09, 'square', 0.08); },
      btWhoosh: function () { slide(240, 900, 0, 0.16, 'sine', 0.07); },
      btHit: function () { tone(170, 0, 0.13, 'square', 0.13); tone(90, 0.02, 0.2, 'triangle', 0.1); },
      btSuper: function () {
        slide(1300, 320, 0, 0.26, 'sawtooth', 0.11);
        tone(80, 0.05, 0.28, 'square', 0.14);
        tone(1568, 0.12, 0.18, 'triangle', 0.08);
      },
      btWeak: function () { tone(260, 0, 0.12, 'triangle', 0.06); tone(200, 0.1, 0.16, 'triangle', 0.05); },
      btTie: function () { tone(520, 0, 0.07, 'triangle', 0.07); tone(520, 0.12, 0.07, 'triangle', 0.06); },
      btWin: function () {
        [523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, i * 0.075, 0.22, 'triangle', 0.14); });
        tone(2093, 0.5, 0.34, 'sine', 0.07);
      },
      btLose: function () { slide(520, 200, 0, 0.5, 'sine', 0.1); tone(240, 0.45, 0.32, 'sine', 0.07); },
      btHint: function () { tone(1175, 0, 0.08, 'sine', 0.08); tone(1568, 0.08, 0.1, 'sine', 0.08); tone(2093, 0.17, 0.16, 'sine', 0.06); }
    };
  })();

  /* =========================================================
     ⏰ あそべる じかん（おうちの ひと用の タイマー）
     ========================================================= */
  var TIME_KEY = 'kids_time_limit_v1';
  var timeState = { end: 0, mins: 0, locked: false, fails: 0, lockDate: '' };
  var unlockAnswer = 0;

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function dayLocked() { return timeState.lockDate === todayKey(); }

  function loadTime() {
    try {
      var d = JSON.parse(localStorage.getItem(TIME_KEY) || 'null');
      if (d && typeof d === 'object') {
        timeState.end = d.end || 0;
        timeState.mins = d.mins || 0;
        timeState.locked = !!d.locked;
        timeState.lockDate = d.lockDate || '';
        timeState.fails = d.lockDate === todayKey() ? (d.fails || 0) : 0;
      }
    } catch (e) {}
  }
  function saveTime() {
    try { localStorage.setItem(TIME_KEY, JSON.stringify(timeState)); } catch (e) {}
  }
  function timeLeftMs() { return timeState.end ? (timeState.end - Date.now()) : 0; }

  function renderTime() {
    var chip = $('timerChip');
    if (!chip) return;
    if (!timeState.end || timeState.locked || timeLeftMs() <= 0) { chip.hidden = true; return; }
    chip.hidden = false;
    if ($('timerLeft')) $('timerLeft').textContent = Math.ceil(timeLeftMs() / 60000);
  }

  function renderTimeOpts() {
    var box = $('timeOpts');
    if (!box) return;
    var cur = timeState.end ? timeState.mins : 0;
    Array.prototype.forEach.call(box.children, function (b) {
      b.classList.toggle('on', parseInt(b.getAttribute('data-min'), 10) === cur);
    });
    if ($('timeNow')) {
      $('timeNow').textContent = timeState.locked
        ? 'いまは おしまい（おうちの ひとが かいじょ してね）'
        : (timeState.end ? ('のこり ' + Math.max(0, Math.ceil(timeLeftMs() / 60000)) + 'ぷん') : 'いまは せいげん なし');
    }
  }

  function showSleep() {
    var ov = $('sleepOverlay');
    if (!ov) return;
    timeState.locked = true;
    saveTime();
    Speech.stop();
    if ($('sleepMon') && $('sleepMon').innerHTML.indexOf('<img') < 0) {
      $('sleepMon').innerHTML = pokeImg(143, 'sleep-img', true);
    }
    var isDayLocked = dayLocked();
    if ($('unlockBox')) $('unlockBox').hidden = true;
    if ($('unlockBtn')) $('unlockBtn').hidden = isDayLocked;
    if ($('sleepNote')) {
      $('sleepNote').textContent = isDayLocked
        ? 'きょうは おしまい！ また あした あそぼうね'
        : '目を やすめて、また あした あそぼうね！';
    }
    ov.hidden = false;
    renderTime();
  }
  function hideSleep() {
    var ov = $('sleepOverlay');
    if (ov) ov.hidden = true;
  }

  function tickTime() {
    if (timeState.locked) return;
    renderTime();
    if (timeState.end && Date.now() >= timeState.end) showSleep();
    renderTimeOptsIfOpen();
  }
  function renderTimeOptsIfOpen() {
    var sh = $('timeSheet');
    if (sh && !sh.hidden) renderTimeOpts();
  }

  function setTimeLimit(mins) {
    timeState.mins = mins || 0;
    timeState.end = mins > 0 ? (Date.now() + mins * 60000) : 0;
    timeState.locked = false;
    timeState.fails = 0;
    timeState.lockDate = '';
    saveTime();
    hideSleep();
    renderTime();
    renderTimeOpts();
  }

  function newUnlockQuestion() {
    var a = 2 + rand(8), b = 2 + rand(8);
    if (a * b < 10) { a = 4 + rand(6); b = 4 + rand(6); }
    unlockAnswer = a * b;
    if ($('unlockQ')) $('unlockQ').textContent = a + ' × ' + b + ' ＝ ？';
    if ($('unlockInput')) $('unlockInput').value = '';
    if ($('unlockNote')) {
      $('unlockNote').className = 'unlock-note';
      $('unlockNote').textContent = 'せいかいに なると 10ぷん つづけて あそべるよ';
    }
  }

  function tryUnlock() {
    if (dayLocked()) { showSleep(); return false; }
    var v = parseInt(($('unlockInput') || {}).value, 10);
    if (v === unlockAnswer) {
      timeState.locked = false;
      timeState.mins = 10;
      timeState.end = Date.now() + 10 * 60000;
      timeState.fails = 0;
      saveTime();
      hideSleep();
      renderTime();
      newUnlockQuestion();
      return true;
    }
    timeState.fails = (timeState.fails || 0) + 1;
    if (timeState.fails >= 3) {
      /* 2かい れんぞく まちがえたら、きょうは もう かいじょ できない */
      timeState.lockDate = todayKey();
      timeState.locked = true;
      saveTime();
      showSleep();
      return false;
    }
    saveTime();
    newUnlockQuestion();
    if ($('unlockNote')) {
      $('unlockNote').className = 'unlock-note bad';
      $('unlockNote').textContent = 'こたえが ちがうみたい… もう いちど けいさんしてね';
    }
    return false;
  }

  /* =========================================================
     🗣️ よみあげ（Web Speech API）
     おとの オン/オフが オフの ときは よまない
     ========================================================= */
  var KANA_NUM = ['ゼロ', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう',
    'じゅう', 'じゅういち', 'じゅうに', 'じゅうさん', 'じゅうよん', 'じゅうご',
    'じゅうろく', 'じゅうなな', 'じゅうはち', 'じゅうきゅう', 'にじゅう'];
  function kanaNum(n) {
    n = parseInt(n, 10);
    return (n >= 0 && n < KANA_NUM.length) ? KANA_NUM[n] : String(n);
  }

  var Speech = (function () {
    var has = (typeof window !== 'undefined') && !!window.speechSynthesis;
    var synth = has ? window.speechSynthesis : null;
    var voice = null, looked = false;
    function chooseVoice() {
      if (!synth) return null;
      try {
        var vs = synth.getVoices() || [];
        for (var i = 0; i < vs.length; i++) {
          var l = String(vs[i].lang || '').toLowerCase();
          if (l.indexOf('ja') === 0) return vs[i];
        }
      } catch (e) {}
      return null;
    }
    return {
      available: function () { return !!synth; },
      say: function (text) {
        if (!synth || !text) return;
        if (!Sound.isOn()) return;
        try {
          if (!looked) { voice = chooseVoice(); looked = true; }
          synth.cancel();
          var u = new window.SpeechSynthesisUtterance(text);
          u.lang = 'ja-JP';
          u.rate = 0.92;
          u.pitch = 1.08;
          if (voice) u.voice = voice;
          synth.speak(u);
        } catch (e) {}
      },
      /* いくつかの ぶんを じゅんばんに よむ（もんだい＋こたえ など） */
      sayAll: function (list) {
        if (!synth || !list || !list.length) return;
        if (!Sound.isOn()) return;
        try {
          if (!looked) { voice = chooseVoice(); looked = true; }
          synth.cancel();
          for (var i = 0; i < list.length; i++) {
            if (!list[i]) continue;
            var u = new window.SpeechSynthesisUtterance(String(list[i]));
            u.lang = 'ja-JP';
            u.rate = 0.92;
            u.pitch = 1.08;
            if (voice) u.voice = voice;
            synth.speak(u);
          }
        } catch (e) {}
      },
      stop: function () { try { if (synth) synth.cancel(); } catch (e) {} }
    };
  })();

  /* きごう（○ × ＋ ＝ など）は、こどもに わかりやすい よみに かえる */
  var SPEAK_SYMBOLS = [
    /* 「ぴかちゅう（ピカチュウ）」の ように おなじ よみが 2かい つづく ときは、かなだけ よむ */
    [/（[ァ-ヶー]+）/g, ''],
    [/[⭕○◯]/g, ' まる '],
    [/[❌✕✖×]/g, ' ばつ '],
    [/[＋+]/g, ' たす '],
    [/[－−\-]/g, ' ひく '],
    [/[＝=]/g, ' は '],
    [/[〜～]/g, ' から '],
    [/[→]/g, ' から '],
    [/[／\/]/g, ' の '],
    [/[・]/g, '、']
  ];
  function speakable(s) {
    if (!s) return '';
    var t = String(s);
    for (var i = 0; i < SPEAK_SYMBOLS.length; i++) t = t.replace(SPEAK_SYMBOLS[i][0], SPEAK_SYMBOLS[i][1]);
    return t.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  /* えもじを のぞいて よみあげ ようの 文字に する */
  function speakClean(s) {
    return String(s || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{FE0E}]/gu, '');
  }

  function choiceLabel(c) {
    if (typeof c === 'string') return c;
    return (c && c.t) ? String(c.t) : '';
  }

  /* 選択肢の よみあげ（「いちばん、5こ」の ように ばんごうを つける） */
  function choiceSpeech(c, i) {
    var label = choiceLabel(c);
    var text = speakable(label);
    if (!text) return '';
    /* もう「1ばん」「2ばん」と かいて あるときは ばんごうを つけない */
    if (/^[0-9０-９]+ばん/.test(label)) return text;
    return kanaNum(i + 1) + 'ばん、' + text;
  }

  function speakQuestion(q) {
    if (!q) return;
    Speech.say(speakable(q.speak || q.q || ''));
  }

  /* 🗣️ ぜんぶ よむ：もんだい → 1ばん → 2ばん … の じゅん */
  function speakQuestionAll() {
    if (!run || !run.list) return;
    var q = run.list[run.i];
    if (!q) return;
    var parts = [speakable(q.speak || q.q || '')];
    (q.choices || []).forEach(function (c, i) {
      var line = choiceSpeech(c, i);
      if (line) parts.push(line);
    });
    Speech.sayAll(parts);
  }

  function hideSpeakIfNone() {
    if (Speech.available()) return;
    var list = document.querySelectorAll('.speak-btn, .speak-mini');
    for (var i = 0; i < list.length; i++) list[i].style.display = 'none';
  }

  /* =========================================================
     ちいさな どうぐ
     ========================================================= */
  function $(id) { return document.getElementById(id); }
  function qsa(root, sel) {
    if (!root || !root.querySelectorAll) return [];
    return Array.prototype.slice.call(root.querySelectorAll(sel));
  }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)]; }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = rand(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function starPath(cx, cy, r, inner) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var rr = (i % 2 === 0) ? r : inner;
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]);
    }
    return pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ') + ' Z';
  }
  function typeChips(types) {
    return types.map(function (t) {
      return '<span class="type-chip" style="background:' + (TYPE_COLOR[t] || '#8a9ab0') + '">' + t + '</span>';
    }).join('');
  }
  function byId(id) {
    for (var i = 0; i < POKEMON.length; i++) if (POKEMON[i].id === id) return POKEMON[i];
    return null;
  }
  function dispName(m) { return m.kana + '（' + m.name + '）'; }
  function nameHtml(m) { return '<span class="nm-h">' + m.kana + '</span><span class="nm-k">（' + m.name + '）</span>'; }

  /* レア度：★1ふつう 〜 ★4でんせつ */
  var RARITY_LABEL = { 1: 'ふつう', 2: 'めずらしい', 3: 'レア！', 4: 'でんせつ！' };
  var CATCH_RATE = { 1: 0.8, 2: 0.8, 3: 0.65, 4: 0.5 };
  var RARITY_WEIGHT = { 1: 30, 2: 22, 3: 10, 4: 4 };

  /* =========================================================
     ⚔️ じゃんけん ポケモン バトル の データ
     ・タイプ（⚡🔥💧…）と とくいな て（✊✌️✋）を もつ
     ・じゃんけんに かった とき、とくいな て と タイプ相性で ダメージが かわる
     ========================================================= */
  var BATTLE_HP = { 1: 80, 2: 100, 3: 120, 4: 140 };
  var BATTLE_ATK = { 1: 20, 2: 28, 3: 36, 4: 45 };
  /* 1ぴきも つかまえて いなくても あそべる おためしポケモン（★1） */
  var TRIAL_MON = { id: 25, name: 'ピカチュウ', kana: 'ぴかちゅう', types: ['でんき'], rare: 1, trial: true, comment: '' };

  var HANDS = [
    { k: 'rock', emoji: '✊', name: 'グー', kana: 'ぐー' },
    { k: 'scissors', emoji: '✌️', name: 'チョキ', kana: 'ちょき' },
    { k: 'paper', emoji: '✋', name: 'パー', kana: 'ぱー' }
  ];
  var HAND_INDEX = { rock: 0, scissors: 1, paper: 2 };

  var TYPE_EMOJI = {
    'でんき': '⚡', 'ほのお': '🔥', 'みず': '💧', 'くさ': '🌿', 'こおり': '❄️',
    'かくとう': '🥊', 'どく': '🧪', 'じめん': '⛰️', 'ひこう': '🕊️', 'エスパー': '🔮',
    'むし': '🐛', 'いわ': '🪨', 'ゴースト': '👻', 'ドラゴン': '🐉', 'あく': '🌑',
    'はがね': '⚙️', 'フェアリー': '🧚', 'ノーマル': '⚪'
  };

  /* こうかは ばつぐん！（あいての タイプに つよい タイプ） */
  var TYPE_STRONG = {
    'でんき': ['みず', 'ひこう'],
    'ほのお': ['くさ', 'こおり', 'むし', 'はがね'],
    'みず': ['ほのお', 'じめん', 'いわ'],
    'くさ': ['みず', 'じめん', 'いわ'],
    'こおり': ['くさ', 'じめん', 'ひこう', 'ドラゴン'],
    'かくとう': ['ノーマル', 'こおり', 'いわ', 'あく', 'はがね'],
    'どく': ['くさ', 'フェアリー'],
    'じめん': ['でんき', 'どく', 'いわ', 'はがね'],
    'ひこう': ['くさ', 'かくとう', 'むし'],
    'エスパー': ['かくとう', 'どく'],
    'むし': ['くさ', 'エスパー', 'あく'],
    'いわ': ['ほのお', 'こおり', 'ひこう', 'むし'],
    'ゴースト': ['エスパー', 'ゴースト'],
    'ドラゴン': ['ドラゴン'],
    'あく': ['エスパー', 'ゴースト'],
    'はがね': ['こおり', 'いわ', 'フェアリー'],
    'フェアリー': ['かくとう', 'ドラゴン', 'あく'],
    'ノーマル': []
  };

  /* 90ぴき それぞれの 「とくいな て」。
     きほんは タイプで きめて、すこし ポケモンごとに かえています。 */
  var FAV_HAND_BY_TYPE = {
    'でんき': 'scissors', 'ほのお': 'rock', 'みず': 'paper', 'くさ': 'paper', 'こおり': 'paper',
    'かくとう': 'rock', 'どく': 'scissors', 'じめん': 'rock', 'ひこう': 'scissors', 'エスパー': 'paper',
    'むし': 'scissors', 'いわ': 'rock', 'ゴースト': 'paper', 'ドラゴン': 'rock', 'あく': 'scissors',
    'はがね': 'rock', 'フェアリー': 'paper', 'ノーマル': 'rock'
  };
  var FAV_HAND = {
    25: 'scissors', 1: 'paper', 4: 'rock', 7: 'paper', 6: 'rock', 133: 'paper', 39: 'paper', 143: 'rock', 94: 'paper', 151: 'paper',
    149: 'rock', 130: 'paper', 384: 'scissors', 445: 'rock', 448: 'rock', 658: 'scissors', 778: 'paper', 906: 'paper', 909: 'rock', 912: 'paper',
    26: 'scissors', 37: 'rock', 50: 'rock', 52: 'rock', 54: 'paper', 58: 'rock', 79: 'paper', 92: 'paper', 131: 'paper', 132: 'paper',
    134: 'paper', 135: 'scissors', 136: 'rock', 175: 'paper', 183: 'paper', 197: 'scissors', 282: 'paper', 393: 'paper', 921: 'scissors', 959: 'rock',
    3: 'paper', 5: 'rock', 8: 'paper', 9: 'paper', 12: 'scissors', 18: 'scissors', 24: 'scissors', 35: 'paper', 40: 'paper', 45: 'paper',
    59: 'rock', 65: 'paper', 68: 'rock', 76: 'rock', 77: 'rock', 87: 'paper', 95: 'rock', 104: 'rock', 113: 'paper', 123: 'scissors',
    127: 'scissors', 129: 'paper', 137: 'paper', 147: 'rock', 152: 'paper', 155: 'rock', 158: 'paper', 172: 'scissors', 179: 'scissors', 196: 'paper',
    212: 'scissors', 243: 'scissors', 249: 'paper', 250: 'rock', 257: 'rock', 302: 'scissors', 330: 'rock', 350: 'paper', 359: 'scissors', 380: 'paper',
    398: 'scissors', 447: 'rock', 468: 'paper', 470: 'paper', 471: 'paper', 494: 'paper', 700: 'paper', 725: 'rock', 813: 'rock', 373: 'rock'
  };

  function battleType(m) {
    return (m && m.types && m.types[0]) ? m.types[0] : 'ノーマル';
  }
  function typeIconHtml(t) { return TYPE_EMOJI[t] || '⭐'; }
  function favHandOf(m) {
    if (!m) return 'rock';
    return FAV_HAND[m.id] || FAV_HAND_BY_TYPE[battleType(m)] || 'rock';
  }
  function favHandIdx(m) { return HAND_INDEX[favHandOf(m)] || 0; }
  /* あたえる ダメージの ばいりつ：1.6 ばつぐん / 0.75 いまひとつ / 1.0 ふつう */
  function typeAdvantage(myType, foeType) {
    if ((TYPE_STRONG[myType] || []).indexOf(foeType) >= 0) return 1.6;
    if ((TYPE_STRONG[foeType] || []).indexOf(myType) >= 0) return 0.75;
    return 1;
  }
  /* じゃくてんの タイプ（この タイプを こうげきすると ばつぐん） */
  function weakTypesOf(t) {
    var out = [];
    Object.keys(TYPE_STRONG).forEach(function (k) {
      if (TYPE_STRONG[k].indexOf(t) >= 0) out.push(k);
    });
    return out;
  }
  function rareOf(m) { return Math.max(1, Math.min(4, m.rare || 1)); }
  function starStr(n) { var s = ''; for (var i = 0; i < n; i++) s += '★'; return s; }
  function rarityText(m) { return starStr(rareOf(m)) + ' ' + RARITY_LABEL[rareOf(m)]; }
  function rarityBadge(m, cls) {
    var r = rareOf(m);
    return '<span class="rarity r' + r + (cls ? ' ' + cls : '') + '">' + rarityText(m) + '</span>';
  }

  /* =========================================================
     🔍 マルかバツ！ まちがいさがし
     1まいの ずを みて「ほんもの」か「どこか 1かしょ ちがう」かを あてる
     ずの うえに SVG を かさねる（ずは かえない・がいぶ ファイルなし）
     ========================================================= */
  var MM_TOTAL = 10;
  var MM_DIFFS = {
    1: { name: 'かんたん', emoji: '🟢' },
    2: { name: 'ふつう', emoji: '🟡' },
    3: { name: 'むずかしい', emoji: '🔴' }
  };

  /* からだの めやす（ずの 0〜100の わりあい座標）
       h:[あたまの ちゅうしんx, y, はんけい]
       e:[[ひだりめ x,y],[みぎめ x,y], めの おおきさ]
       b:[からだ x,y, よこはんけい, たてはんけい]
       ch:ほっぺ（2つ）  no:はな  mo:くち  ea:みみの さき（2つ）  ta:しっぽ */
  var MM_A = {
    25:  { h:[25,31,15], e:[[16,33],[29,33],3.4], b:[30,59,14,16], ch:[[11,44,4.5],[33,42,5]], no:[25,38,2], mo:[24,46], ea:[[21,11],[46,20]], ta:[68,44] },
    1:   { h:[33,42,19], e:[[24,42],[40,43],5.5], b:[42,58,20,18], no:[33,49,2.5], mo:[33,53], ea:[[19,26],[49,25]] },
    4:   { h:[34,23,12], e:[[29,23],[38,23],3.2], b:[33,50,12,16], no:[34,28,1.6], mo:[34,31], ta:[62,44] },
    7:   { h:[29,21,15], e:[[22,21],[34,21],3.6], b:[34,52,17,17], no:[28,27,1.6], mo:[29,29], ta:[74,52] },
    6:   { h:[44,19,13], e:[[37,21],[45,21],3], b:[35,45,16,16], no:[41,25,1.6], mo:[41,28], ta:[72,56] },
    133: { h:[32,33,15], e:[[28,32],[38,33],3.4], b:[32,55,14,16], no:[33,38,2], mo:[33,41], ea:[[28,14],[45,20]], ta:[56,44] },
    39:  { h:[44,38,21], e:[[36,43],[53,43],5], b:[44,58,22,20], no:[44,48,2], mo:[44,50], ea:[[28,17],[62,22]] },
    143: { h:[39,27,17], e:[[33,28],[43,28],3.4], b:[40,52,26,24], no:[38,33,2.4], mo:[38,36], ea:[[20,20],[58,22]] },
    94:  { h:[30,34,19], e:[[22,44],[40,44],4], b:[30,68,20,18], mo:[30,56], ea:[[14,14],[46,17]] },
    151: { h:[34,27,14], e:[[30,28],[40,28],3], b:[40,50,13,14], no:[35,32,1.6], mo:[35,34], ea:[[24,15],[45,20]], ta:[60,35] },
    149: { h:[37,27,14], e:[[32,26],[42,26],3.4], b:[40,50,17,18], no:[38,32,2], mo:[38,35], ea:[[29,11],[50,10]], ta:[66,62] },
    130: { h:[31,31,15], e:[[21,31],[27,35],3.4], b:[45,55,22,20], no:[24,39,2], mo:[18,42], ta:[62,50] },
    384: { h:[24,43,12], e:[[19,38],[24,41],3], b:[38,52,20,18], no:[20,47,2], mo:[22,51], ea:[[22,25],[30,23]], ta:[72,55] },
    445: { h:[33,20,13], e:[[28,21],[37,21],3.4], b:[35,48,16,20], no:[33,26,2], mo:[33,29], ea:[[20,20],[45,19]], ta:[75,52] },
    448: { h:[30,27,13], e:[[27,28],[33,27],3.2], b:[32,50,14,18], no:[30,32,1.6], mo:[30,35], ea:[[19,14],[40,12]], ta:[48,52] },
    658: { h:[31,32,13], e:[[30,34],[36,33],3.2], b:[34,58,15,18], no:[31,39,1.6], mo:[31,42] },
    778: { h:[30,36,15], e:[[27,35],[33,35],3], b:[28,64,14,16], ea:[[20,15],[28,11]], ta:[44,55] },
    906: { h:[35,31,18], e:[[28,31],[41,31],4.2], b:[35,58,15,18], no:[35,38,2], mo:[35,41], ea:[[25,14],[46,15]], ta:[52,62] },
    909: { h:[32,30,17], e:[[26,31],[38,31],3.6], b:[35,56,17,20], no:[31,40,3], mo:[31,44], ta:[60,62] },
    912: { h:[35,33,16], e:[[32,34],[40,34],3.2], b:[35,58,15,18], no:[36,40,2], mo:[36,42] },
    26:  { h:[25,33,15], e:[[20,33],[29,33],3.2], b:[26,56,13,16], ch:[[17,41,5],[32,42,5]], no:[25,38,1.8], mo:[25,41], ea:[[19,15],[41,20]], ta:[56,48] },
    37:  { h:[30,33,15], e:[[25,33],[32,33],3.2], b:[33,56,16,18], no:[30,39,2], mo:[30,42], ea:[[24,19],[38,20]], ta:[55,45] },
    50:  { h:[34,45,21], e:[[28,30],[36,30],4], b:[34,58,22,22], no:[32,42,5] },
    52:  { h:[35,33,15], e:[[31,33],[40,33],3.2], b:[35,56,14,17], no:[35,39,1.6], mo:[35,42], ea:[[24,14],[46,15]], ta:[56,60] },
    54:  { h:[30,42,18], e:[[23,38],[33,38],3.4], b:[30,60,17,17], no:[25,49,2], mo:[26,52] },
    58:  { h:[35,36,16], e:[[30,36],[39,36],3.2], b:[36,60,17,18], no:[35,43,2.4], mo:[35,46], ea:[[29,20],[46,21]], ta:[56,46] },
    79:  { h:[30,52,16], e:[[26,48],[34,48],3], b:[48,60,22,18], no:[29,58,2], mo:[29,62], ea:[[22,42],[40,42]], ta:[60,22] },
    92:  { h:[30,46,22], e:[[22,44],[36,44],5], b:[30,50,20,20], mo:[30,53] },
    131: { h:[26,27,13], e:[[22,26],[30,28],3], b:[42,66,24,20], no:[26,32,2], mo:[26,35], ea:[[22,17],[32,20]] },
    132: { h:[44,31,16], e:[[45,29],[50,29],2.6], b:[45,58,25,25], mo:[47,34] },
    134: { h:[35,31,16], e:[[31,31],[39,31],3.2], b:[35,58,15,17], no:[35,37,2], mo:[35,40], ea:[[27,14],[44,13]], ta:[60,66] },
    135: { h:[30,33,15], e:[[25,33],[33,33],3], b:[32,50,15,17], no:[30,38,1.8], mo:[30,41], ea:[[27,11],[36,12]], ta:[55,44] },
    136: { h:[30,40,15], e:[[25,41],[33,41],3], b:[35,60,17,18], no:[30,45,2], mo:[30,48], ea:[[27,14],[39,18]], ta:[58,42] },
    175: { h:[40,31,20], e:[[33,33],[46,33],3.6], b:[40,58,18,18], no:[40,39,1.6], mo:[40,41], ea:[[24,16],[57,26]] },
    183: { h:[45,33,16], e:[[42,34],[50,34],3.2], b:[45,52,17,16], no:[46,38,2], mo:[46,41], ea:[[34,20],[58,20]], ta:[25,26] },
    197: { h:[40,32,14], e:[[36,31],[43,31],3], b:[40,50,15,17], no:[40,36,1.8], mo:[40,39], ea:[[30,10],[52,10]], ta:[56,42] },
    282: { h:[38,26,12], e:[[36,28],[40,28],2.2], b:[35,52,13,16], no:[38,30,1.4], mo:[38,32] },
    393: { h:[35,38,16], e:[[31,40],[39,40],3.4], b:[35,60,15,17], no:[35,46,1.6], mo:[35,48] },
    921: { h:[30,42,16], e:[[26,43],[35,43],3.2], b:[35,60,17,17], no:[30,48,2], mo:[30,50], ea:[[19,24],[46,28]], ta:[55,62] },
    959: { h:[16,78,10], e:[[14,78],[19,79],2.2], b:[22,86,12,9], no:[15,81,1.4], mo:[15,83] },
    3:   { h:[25,58,17], e:[[18,58],[27,60],3.6], b:[33,62,18,16], no:[25,65,2], mo:[25,69] },
    5:   { h:[35,28,13], e:[[31,28],[39,28],3], b:[36,50,13,17], no:[35,34,1.6], mo:[35,37], ta:[60,45] },
    8:   { h:[30,27,15], e:[[24,26],[34,27],3.4], b:[35,55,17,17], no:[29,32,1.6], mo:[30,35], ea:[[23,18],[39,18]], ta:[72,45] },
    9:   { h:[35,28,14], e:[[30,27],[39,27],3.2], b:[40,55,22,20], no:[34,33,1.6], mo:[35,36] },
    12:  { h:[30,50,14], e:[[25,49],[33,50],3.6], b:[30,62,12,14], mo:[30,57] },
    18: { h:[54,49,13], e:[[51,49],[57,50],3], b:[48,60,16,16], no:[55,54,2], mo:[55,56], ta:[55,82] },
    24:  { h:[45,37,17], e:[[40,35],[50,36],3.4], b:[45,65,18,18], mo:[45,47], ta:[28,86] },
    35: { h:[30,38,19], e:[[25,38],[35,39],3.4], b:[35,58,20,18], no:[41,45,2], mo:[43,49], ea:[[20,22],[45,22]] },
    40: { h:[32,41,21], e:[[27,43],[37,43],4], b:[35,60,22,20], no:[46,47,2], mo:[47,50], ea:[[20,20],[45,20]] },
    45: { h:[30,53,14], e:[[29,54],[35,55],3], b:[30,70,14,16], no:[29,58,1.8], mo:[29,61] },
    59:  { h:[35,38,17], e:[[30,38],[39,39],3.2], b:[40,58,20,20], no:[35,45,2.4], mo:[35,48], ea:[[30,20],[45,20]], ta:[70,30] },
    65:  { h:[45,32,13], e:[[41,31],[48,31],3], b:[45,55,15,17], no:[45,37,1.6], mo:[45,40] },
    68: { h:[45,43,12], e:[[42,42],[48,42],2.8], b:[45,58,20,20], mo:[45,49] },
    76: { h:[37,45,14], e:[[33,43],[40,44],3], b:[45,55,22,20], mo:[37,51] },
    77:  { h:[30,32,12], e:[[27,32],[33,32],2.8], b:[42,58,18,18], no:[30,37,1.6], mo:[30,39], ea:[[29,20],[34,20]], ta:[58,47] },
    87:  { h:[25,32,13], e:[[20,30],[28,30],3], b:[42,55,24,18], no:[25,37,2], mo:[25,40], ta:[62,54] },
    95:  { h:[30,47,13], e:[[25,44],[33,45],3], b:[45,55,20,22], mo:[30,54], ta:[55,86] },
    104: { h:[45,37,15], e:[[41,36],[49,37],3], b:[45,62,18,18], no:[45,44,2], mo:[45,47] },
    113: { h:[35,32,17], e:[[30,30],[38,30],3], b:[42,58,24,20], no:[35,37,2], mo:[35,40] },
    123: { h:[40,42,12], e:[[36,40],[43,40],2.8], b:[42,58,16,18], mo:[40,47] },
    127: { h:[40,37,13], e:[[35,35],[44,36],3], b:[44,58,20,20], mo:[40,44] },
    129: { h:[30,42,14], e:[[24,40],[33,41],3.4], b:[38,52,20,14], no:[30,48,2], mo:[30,51], ta:[58,52] },
    137: { h:[40,28,13], e:[[37,27],[43,27],2.8], b:[45,52,22,20], no:[40,34,1.6], mo:[40,37] },
    147: { h:[45,30,13], e:[[43,32],[49,32],3], b:[48,55,18,18], no:[45,36,1.6], mo:[45,38], ea:[[40,20],[50,20]], ta:[35,64] },
    152: { h:[25,39,14], e:[[21,38],[28,39],3], b:[30,62,16,16], no:[25,45,1.6], mo:[25,47], ta:[48,64] },
    155: { h:[31,42,14], e:[[29,40],[36,40],2.6], b:[31,62,15,15], no:[33,46,2], mo:[33,49], ta:[15,47] },
    158: { h:[35,32,15], e:[[31,30],[39,30],3], b:[35,58,16,18], no:[35,38,2], mo:[35,42], ta:[55,74] },
    172: { h:[30,37,15], e:[[26,38],[34,38],3.2], b:[30,62,14,15], no:[30,43,1.8], mo:[30,46], ea:[[22,15],[40,15]], ta:[50,64] },
    179: { h:[35,37,14], e:[[31,35],[39,35],3], b:[38,58,20,18], no:[35,42,2], mo:[35,45], ta:[20,30] },
    196: { h:[31,32,14], e:[[27,32],[34,32],3], b:[35,58,15,17], no:[31,38,1.8], mo:[31,40], ea:[[27,15],[37,13]], ta:[60,50] },
    212: { h:[35,34,12], e:[[33,33],[40,33],2.6], b:[42,58,18,18], mo:[35,40] },
    243: { h:[30,35,14], e:[[26,33],[34,34],3], b:[42,58,22,18], no:[30,41,2], mo:[30,44], ta:[65,30] },
    249: { h:[48,32,13], e:[[45,30],[51,31],3], b:[45,58,20,18], no:[48,38,2], mo:[48,40] },
    250: { h:[48,36,12], e:[[45,35],[51,35],2.8], b:[45,58,20,18], mo:[48,42] },
    257: { h:[45,22,12], e:[[42,20],[48,21],2.8], b:[45,50,15,18], mo:[45,28] },
    302: { h:[28,37,13], e:[[24,34],[32,35],3], b:[28,58,14,15], mo:[28,44] },
    330: { h:[30,37,12], e:[[27,35],[33,36],2.6], b:[38,58,18,16], mo:[30,43], ta:[58,70] },
    350: { h:[25,37,12], e:[[22,35],[28,36],2.8], b:[35,58,20,18], no:[25,42,1.6], mo:[25,44], ta:[60,47] },
    359: { h:[40,37,13], e:[[36,35],[43,36],3], b:[35,60,16,18], no:[40,43,1.8], mo:[40,46], ta:[25,68] },
    380: { h:[30,32,12], e:[[27,30],[33,31],2.8], b:[35,55,16,16], no:[30,37,1.6], mo:[30,39] },
    398: { h:[25,32,12], e:[[22,31],[28,32],2.6], b:[35,55,18,18], no:[25,37,1.8], mo:[25,40], ta:[58,44] },
    447: { h:[30,27,12], e:[[27,25],[34,26],2.8], b:[35,52,15,18], no:[30,33,1.6], mo:[30,35], ta:[52,60] },
    468: { h:[35,37,12], e:[[32,35],[38,36],2.6], b:[42,52,18,16], mo:[35,42] },
    470: { h:[30,38,13], e:[[27,37],[33,38],2.8], b:[35,58,15,18], no:[30,44,1.6], mo:[30,46], ea:[[27,15],[37,18]], ta:[58,50] },
    471: { h:[30,38,13], e:[[27,37],[33,38],2.8], b:[35,58,15,18], no:[30,44,1.6], mo:[30,46], ea:[[28,18],[38,20]], ta:[55,57] },
    494: { h:[30,44,13], e:[[27,45],[33,46],3], b:[30,62,15,15], no:[30,51,1.6], mo:[30,54], ea:[[25,20],[37,22]] },
    700: { h:[30,38,13], e:[[27,40],[34,41],2.8], b:[35,58,15,18], no:[30,45,1.6], mo:[30,47], ta:[52,60] },
    725: { h:[30,47,13], e:[[26,46],[35,47],2.8], b:[32,64,15,15], no:[30,52,1.6], mo:[30,54], ea:[[25,35],[40,36]], ta:[55,27] },
    813: { h:[30,32,13], e:[[26,32],[34,33],2.8], b:[30,52,14,16], no:[30,38,1.6], mo:[30,40], ea:[[28,15],[39,16]] },
    373: { h:[25,37,12], e:[[21,34],[29,35],2.8], b:[40,58,20,18], no:[25,42,1.6], mo:[25,45], ta:[72,62] }
  };

  /* その ポケモンでは つかわない へんか（からだの かたちに あわない もの） */
  var MM_BAN = {
    1:   ['cheek'],
    6:   ['cheek', 'tail2', 'ribbon'],
    7:   ['cheek'],
    39:  ['cheek', 'ribbon'],
    50:  ['ear1', 'eartip', 'earnotch', 'tail2', 'ribbon', 'cheek'],
    54:  ['cheek'],
    79:  ['cheek'],
    92:  ['ear1', 'eartip', 'earnotch', 'tail2'],
    94:  ['tail2'],
    130: ['tail2'],
    131: ['tail2', 'cheek'],
    132: ['ear1', 'eartip', 'earnotch', 'tail2', 'ribbon'],
    143: ['cheek'],
    175: ['cheek'],
    282: ['tail2', 'cheek'],
    384: ['tail2'],
    393: ['cheek'],
    445: ['cheek'],
    448: ['cheek'],
    658: ['cheek', 'tail2'],
    778: ['shades'],
    906: ['cheek'],
    909: ['cheek'],
    912: ['cheek', 'tail2'],
    959: ['shades', 'tail2', 'cheek', 'ribbon', 'ear1', 'eartip', 'earnotch']
  };

  function mmSpiralPath(cx, cy, R) {
    var pts = [], N = 54, turns = 2.4;
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      var ang = t * turns * Math.PI * 2;
      var r = R * (0.1 + 0.9 * t);
      pts.push((cx + Math.cos(ang) * r).toFixed(2) + ' ' + (cy + Math.sin(ang) * r).toFixed(2));
    }
    return 'M' + pts.join(' L');
  }

  /* へんかの しゅるい。need = ひつような めやす
     diff 1=かんたん / 2=ふつう / 3=むずかしい */
  var MM_VARIANTS = [
    /* ---- かんたん ---- */
    { k:'shades', diff:1, need:['e'], where:'めの ところに おおきな サングラスが あったよ！',
      svg:function (a) {
        var l = a.e[0], r = a.e[1], er = a.e[2];
        var mx = (l[0] + r[0]) / 2, my = (l[1] + r[1]) / 2;
        var gap = Math.abs(r[0] - l[0]);
        var w = Math.min(gap + er * 3.2, a.h[2] * 2.3);
        var h = w * 0.56;
        var s = '<g>';
        s += '<rect x="' + (mx - w / 2) + '" y="' + (my - h / 2) + '" width="' + w + '" height="' + h + '" rx="' + (h * 0.46) + '" fill="#1b202a" stroke="#0b0e13" stroke-width="1.2"/>';
        s += '<rect x="' + (mx - w / 2 + w * 0.06) + '" y="' + (my - h / 2 + h * 0.14) + '" width="' + (w * 0.38) + '" height="' + (h * 0.26) + '" rx="' + (h * 0.12) + '" fill="#ffffff" opacity=".5"/>';
        s += '<path d="M' + (mx - w * 0.5) + ' ' + (my - h * 0.1) + ' L' + (mx - w * 0.66) + ' ' + (my - h * 0.55) + '" stroke="#1b202a" stroke-width="1.5" stroke-linecap="round"/>';
        s += '<path d="M' + (mx + w * 0.5) + ' ' + (my - h * 0.1) + ' L' + (mx + w * 0.66) + ' ' + (my - h * 0.55) + '" stroke="#1b202a" stroke-width="1.5" stroke-linecap="round"/>';
        s += '</g>';
        return { svg: s, mark: [mx, my, Math.max(w * 0.62, 7)] };
      } },
    { k:'flower', diff:1, need:['h'], where:'あたまに おおきな はなが さいてたよ！',
      svg:function (a) {
        var hx = a.h[0], hy = a.h[1], hr = a.h[2];
        var cx = hx, cy = hy - hr * 0.98;
        var R = Math.max(Math.min(hr, 18) * 0.52, 6.5);
        var s = '<g>';
        for (var i = 0; i < 6; i++) {
          var ang = -Math.PI / 2 + i * Math.PI / 3;
          var px = cx + Math.cos(ang) * R * 0.8, py = cy + Math.sin(ang) * R * 0.8;
          s += '<ellipse cx="' + px.toFixed(2) + '" cy="' + py.toFixed(2) + '" rx="' + (R * 0.66) + '" ry="' + (R * 0.48) + '" transform="rotate(' + (ang * 180 / Math.PI + 90).toFixed(1) + ' ' + px.toFixed(2) + ' ' + py.toFixed(2) + ')" fill="#ff7fb8" stroke="#cf3f88" stroke-width="1.1"/>';
        }
        s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R * 0.5) + '" fill="#ffe066" stroke="#e0a400" stroke-width="1.1"/>';
        s += '</g>';
        return { svg: s, mark: [cx, cy, R * 1.5] };
      } },
    { k:'hat', diff:1, need:['h'], where:'あたまに ぼうしを かぶってたよ！',
      svg:function (a) {
        var hx = a.h[0], hy = a.h[1], hr = a.h[2];
        var baseY = hy - hr * 0.78;
        var w = Math.max(Math.min(hr, 18) * 0.95, 11), hgt = Math.max(Math.min(hr, 18) * 1.15, 13);
        var s = '<g>';
        s += '<path d="M' + (hx - w / 2) + ' ' + baseY + ' L' + (hx + w / 2) + ' ' + baseY + ' L' + hx + ' ' + (baseY - hgt) + ' Z" fill="#4ca8ff" stroke="#1d6fb8" stroke-width="1.3" stroke-linejoin="round"/>';
        s += '<path d="M' + (hx - w * 0.30) + ' ' + (baseY - hgt * 0.32) + ' L' + (hx + w * 0.30) + ' ' + (baseY - hgt * 0.32) + '" stroke="#ffe066" stroke-width="2"/>';
        s += '<circle cx="' + hx + '" cy="' + (baseY - hgt) + '" r="' + (w * 0.17) + '" fill="#ffe066" stroke="#e0a400" stroke-width="1"/>';
        s += '</g>';
        return { svg: s, mark: [hx, baseY - hgt * 0.5, Math.max(hgt * 0.7, 7)] };
      } },
    { k:'star', diff:1, need:['b'], where:'からだに おおきな ほしが ついてたよ！',
      svg:function (a) {
        var b = a.b;
        var cx = b[0], cy = b[1] - b[3] * 0.12;
        var R = Math.max(Math.min(b[2], b[3]) * 0.92, 11);
        var s = '<path d="' + starPath(cx, cy, R, R * 0.44) + '" fill="#ffd23e" stroke="#e0a400" stroke-width="1.8" stroke-linejoin="round"/>';
        return { svg: s, mark: [cx, cy, R * 1.15] };
      } },
    { k:'spiral', diff:1, need:['b'], where:'からだに ぐるぐる もようが あったよ！',
      svg:function (a) {
        var b = a.b;
        var cx = b[0], cy = b[1] - b[3] * 0.1;
        var R = Math.max(Math.min(b[2], b[3]) * 0.72, 8);
        var s = '<path d="' + mmSpiralPath(cx, cy, R) + '" fill="none" stroke="#2e6ea8" stroke-width="2.3" stroke-linecap="round"/>';
        return { svg: s, mark: [cx, cy, R * 1.15] };
      } },
    { k:'beard', diff:1, need:['mo'], where:'くちの ところに おおきな ヒゲが あったよ！',
      svg:function (a) {
        var mx = a.mo[0], my = a.mo[1] + 1.2;
        var w = Math.max(a.h[2] * 0.9, 12);
        var s = '<g>';
        s += '<ellipse cx="' + (mx - w * 0.28) + '" cy="' + my + '" rx="' + (w * 0.38) + '" ry="' + (w * 0.2) + '" transform="rotate(-12 ' + (mx - w * 0.28) + ' ' + my + ')" fill="#ffffff" stroke="#b9c6d6" stroke-width="1.2"/>';
        s += '<ellipse cx="' + (mx + w * 0.28) + '" cy="' + my + '" rx="' + (w * 0.38) + '" ry="' + (w * 0.2) + '" transform="rotate(12 ' + (mx + w * 0.28) + ' ' + my + ')" fill="#ffffff" stroke="#b9c6d6" stroke-width="1.2"/>';
        s += '</g>';
        return { svg: s, mark: [mx, my, w * 0.62] };
      } },
    { k:'ear1', diff:1, need:['h', 'ea'], where:'みみが 1ぽん おおかったよ！',
      svg:function (a) {
        var hx = a.h[0], hy = a.h[1], hr = a.h[2];
        var side = (a.ea[1][0] >= a.ea[0][0]) ? 1 : -1;
        var cx = hx + side * hr * 0.62, cy = hy - hr * 0.72;
        var hh = Math.max(hr * 0.85, 10), w = Math.max(hr * 0.42, 5.5);
        var s = '<g>';
        s += '<path d="M' + (cx - w) + ' ' + cy + ' Q' + (cx - w * 0.2) + ' ' + (cy - hh * 1.15) + ' ' + (cx + w * 0.15) + ' ' + (cy - hh) +
          ' Q' + (cx + w * 0.9) + ' ' + (cy - hh * 0.3) + ' ' + (cx + w) + ' ' + cy + ' Q' + cx + ' ' + (cy + w * 0.55) + ' ' + (cx - w) + ' ' + cy + ' Z"' +
          ' fill="#ffe6c2" stroke="#8a6b4a" stroke-width="1.3" stroke-linejoin="round"/>';
        s += '<path d="M' + (cx - w * 0.35) + ' ' + (cy - w * 0.1) + ' Q' + (cx - w * 0.1) + ' ' + (cy - hh * 0.7) + ' ' + (cx + w * 0.15) + ' ' + (cy - hh * 0.65) +
          ' Q' + cx + ' ' + (cy - hh * 0.2) + ' ' + (cx + w * 0.25) + ' ' + (cy - w * 0.1) + ' Z" fill="#ffa8c4" opacity=".9"/>';
        s += '</g>';
        return { svg: s, mark: [cx, cy - hh * 0.45, Math.max(hh * 0.6, 7)] };
      } },

    /* ---- ふつう ---- */
    { k:'cheek', diff:2, need:['ch'], where:'ほっぺが あおかったよ！',
      svg:function (a) {
        var s = '<g>';
        a.ch.forEach(function (c) {
          s += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + (c[2] * 1.06) + '" fill="#3f7bff" stroke="#1f5ad8" stroke-width="1.1" opacity=".93"/>';
        });
        s += '</g>';
        return { svg: s, mark: [a.ch[0][0], a.ch[0][1], a.ch[0][2] * 2] };
      } },
    { k:'ribbon', diff:2, need:['h', 'b'], where:'くびに リボンが ついてたよ！',
      svg:function (a) {
        var nx = a.h[0], ny = a.h[1] + a.h[2] * 0.88;
        var w = Math.max(a.h[2] * 0.55, 7);
        var s = '<g>';
        s += '<path d="M' + nx + ' ' + ny + ' l' + (-w) + ' ' + (-w * 0.55) + ' l0 ' + (w * 1.1) + ' z" fill="#ff4d7d" stroke="#c62b56" stroke-width="1.1" stroke-linejoin="round"/>';
        s += '<path d="M' + nx + ' ' + ny + ' l' + w + ' ' + (-w * 0.55) + ' l0 ' + (w * 1.1) + ' z" fill="#ff4d7d" stroke="#c62b56" stroke-width="1.1" stroke-linejoin="round"/>';
        s += '<circle cx="' + nx + '" cy="' + ny + '" r="' + (w * 0.3) + '" fill="#ff4d7d" stroke="#c62b56" stroke-width="1"/>';
        s += '</g>';
        return { svg: s, mark: [nx, ny, w * 1.4] };
      } },
    { k:'band', diff:2, need:['b'], where:'ばんそうこうが はってあったよ！',
      svg:function (a) {
        var p = a.ch ? [a.ch[0][0], a.ch[0][1] - a.ch[0][2] * 0.4] : [a.b[0] - a.b[2] * 0.45, a.b[1] - a.b[3] * 0.35];
        var w = Math.max(a.h[2] * 0.72, 9), h = w * 0.44;
        var s = '<g transform="rotate(-20 ' + p[0] + ' ' + p[1] + ')">';
        s += '<rect x="' + (p[0] - w / 2) + '" y="' + (p[1] - h / 2) + '" width="' + w + '" height="' + h + '" rx="' + (h * 0.35) + '" fill="#ffe9cf" stroke="#d8a878" stroke-width="1.1"/>';
        s += '<rect x="' + (p[0] - w * 0.17) + '" y="' + (p[1] - h * 0.3) + '" width="' + (w * 0.34) + '" height="' + (h * 0.6) + '" rx="' + (h * 0.18) + '" fill="#ffd0d8"/>';
        s += '</g>';
        return { svg: s, mark: [p[0], p[1], w * 0.85] };
      } },
    { k:'tail2', diff:2, need:['ta', 'b'], where:'しっぽが 1ぽん おおかったよ！',
      svg:function (a) {
        var tx = a.ta[0], ty = a.ta[1];
        var dir = (tx >= a.h[0]) ? 1 : -1;
        var L = Math.max(a.b[2] * 0.8, 9);
        var s = '<g>';
        s += '<path d="M' + tx + ' ' + ty + ' q' + (dir * L * 0.9) + ' ' + (-L * 0.7) + ' ' + (dir * L * 1.5) + ' ' + (L * 0.1) + ' q' + (dir * L * 0.45) + ' ' + (L * 0.75) + ' ' + (-dir * L * 0.5) + ' ' + (L * 1.0) + ' q' + (dir * L * 0.5) + ' ' + (-L * 0.55) + ' ' + (dir * L * 0.1) + ' ' + (-L * 0.75) + ' q' + (-dir * L * 0.55) + ' ' + (-L * 0.35) + ' ' + (-dir * L * 1.1) + ' ' + (L * 0.05) + ' z" fill="#f0c08a" stroke="#b98a55" stroke-width="1.2" stroke-linejoin="round"/>';
        s += '</g>';
        return { svg: s, mark: [tx + dir * L * 0.75, ty - L * 0.1, L * 0.95] };
      } },
    { k:'eartip', diff:2, need:['ea'], where:'みみの さきが あかかったよ！',
      svg:function (a) {
        var s = '<g>';
        a.ea.forEach(function (p) {
          s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + Math.max(a.h[2] * 0.26, 3.2) + '" fill="#ff5a5a" stroke="#c73030" stroke-width="1" opacity=".95"/>';
        });
        s += '</g>';
        return { svg: s, mark: [a.ea[0][0], a.ea[0][1], Math.max(a.h[2] * 0.55, 7)] };
      } },
    { k:'nose', diff:2, need:['no'], where:'はなが みどりいろだったよ！',
      svg:function (a) {
        var n = a.no, r = Math.max(n[2] * 2.1, 2.6);
        var s = '<circle cx="' + n[0] + '" cy="' + n[1] + '" r="' + r + '" fill="#3ec96b" stroke="#1f8f4a" stroke-width="1.1"/>';
        return { svg: s, mark: [n[0], n[1], r * 2] };
      } },
    { k:'spots', diff:2, need:['b'], where:'からだに くろい もようが ついてたよ！',
      svg:function (a) {
        var b = a.b, s = '<g>';
        function spot(x, y, r) {
          return '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 1.25) + '" fill="#ffffff" opacity=".95"/>' +
            '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#3a2c46"/>';
        }
        s += spot(b[0] - b[2] * 0.45, b[1] - b[3] * 0.1, Math.min(b[2], b[3]) * 0.17 + 1.7);
        s += spot(b[0] + b[2] * 0.32, b[1] + b[3] * 0.42, Math.min(b[2], b[3]) * 0.14 + 1.5);
        s += spot(b[0] + b[2] * 0.05, b[1] - b[3] * 0.5, Math.min(b[2], b[3]) * 0.12 + 1.3);
        s += '</g>';
        return { svg: s, mark: [b[0] - b[2] * 0.2, b[1] - b[3] * 0.05, Math.max(b[2], b[3]) * 0.75] };
      } },

    /* ---- むずかしい ---- */
    { k:'eye', diff:3, need:['e'], where:'めの いろが あかかったよ！',
      svg:function (a) {
        var er = a.e[2], s = '<g>';
        a.e.slice(0, 2).forEach(function (p) {
          s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (er * 0.66) + '" fill="#ff3b3b" stroke="#b71c1c" stroke-width="0.7"/>';
          s += '<circle cx="' + (p[0] - er * 0.2) + '" cy="' + (p[1] - er * 0.24) + '" r="' + (er * 0.2) + '" fill="#ffffff" opacity=".9"/>';
        });
        s += '</g>';
        return { svg: s, mark: [a.e[0][0], a.e[0][1], Math.max(er * 1.7, 3.4)] };
      } },
    { k:'tinystar', diff:3, need:['h'], where:'おでこに ちいさな ほしが あったよ！',
      svg:function (a) {
        var cx = a.h[0], cy = a.h[1] - a.h[2] * 0.5, R = Math.max(a.h[2] * 0.3, 3.2);
        var s = '<path d="' + starPath(cx, cy, R, R * 0.44) + '" fill="#ffd23e" stroke="#e0a400" stroke-width="0.9" stroke-linejoin="round"/>';
        return { svg: s, mark: [cx, cy, R * 2] };
      } },
    { k:'cheekdot', diff:3, need:['ch'], where:'ほっぺに ちいさな あかい てんが あったよ！',
      svg:function (a) {
        var c = a.ch[1], r = Math.max(c[2] * 0.5, 2.2);
        var s = '<circle cx="' + (c[0] - c[2] * 0.2) + '" cy="' + (c[1] - c[2] * 0.25) + '" r="' + r + '" fill="#ff6fae" stroke="#cf3f88" stroke-width="0.8"/>';
        return { svg: s, mark: [c[0] - c[2] * 0.2, c[1] - c[2] * 0.25, r * 2.1] };
      } },
    { k:'nosetip', diff:3, need:['no'], where:'はなの さきの いろが ちがってたよ！',
      svg:function (a) {
        var n = a.no, r = Math.max(n[2] * 1.15, 1.7);
        var s = '<circle cx="' + n[0] + '" cy="' + (n[1] + n[2] * 0.15) + '" r="' + r + '" fill="#9b5de5" stroke="#6a35a8" stroke-width="0.7"/>';
        return { svg: s, mark: [n[0], n[1] + n[2] * 0.15, r * 2.3] };
      } },
    { k:'freckle', diff:3, need:['h'], where:'ほっぺの あたりに ちいさな てんが あったよ！',
      svg:function (a) {
        var hx = a.h[0], hy = a.h[1], hr = a.h[2];
        var bx = hx - hr * 0.56, by = hy + hr * 0.12, s = '<g fill="#8a5a3c" opacity=".85">';
        s += '<circle cx="' + bx + '" cy="' + by + '" r="1.5"/><circle cx="' + (bx + 2.6) + '" cy="' + (by + 2.2) + '" r="1.3"/><circle cx="' + (bx - 1.2) + '" cy="' + (by + 3.2) + '" r="1.2"/>';
        s += '</g>';
        return { svg: s, mark: [bx + 0.8, by + 1.6, 5.2] };
      } },
    { k:'earnotch', diff:3, need:['ea'], where:'みみの つけねの いろが ちがってたよ！',
      svg:function (a) {
        var p = a.ea[0], hx = a.h[0], hy = a.h[1];
        var dx = (hx - p[0]) * 0.35, dy = (hy - p[1]) * 0.35;
        var s = '<circle cx="' + (p[0] + dx) + '" cy="' + (p[1] + dy) + '" r="' + Math.max(a.h[2] * 0.17, 2.1) + '" fill="#ffb03a" stroke="#d18a1c" stroke-width="0.7"/>';
        return { svg: s, mark: [p[0] + dx, p[1] + dy, Math.max(a.h[2] * 0.34, 5)] };
      } }
  ];

  function mmCandidates(mon, diff) {
    var a = MM_A[mon.id];
    if (!a) return [];
    var ban = MM_BAN[mon.id] || [];
    return MM_VARIANTS.filter(function (v) {
      if (v.diff !== diff) return false;
      if (ban.indexOf(v.k) >= 0) return false;
      for (var i = 0; i < v.need.length; i++) if (!a[v.need[i]]) return false;
      return true;
    });
  }

  function mmMakeMutation(mon, diff) {
    var cands = mmCandidates(mon, diff);
    if (!cands.length) return null;
    var v = pick(cands);
    var g = v.svg(MM_A[mon.id]);
    return { k: v.k, where: v.where, svg: g.svg, mark: g.mark };
  }

  function mmMakeRun(diff) {
    var pool = shuffle(POKEMON).slice(0, MM_TOTAL);
    var list = pool.map(function (mon) { return { mon: mon, real: true, mut: null }; });
    var order = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    var want = 5;
    var n = 0;
    /* ばつ もんだいを 5つ（つくれる ポケモンだけ） */
    for (var i = 0; i < order.length && n < want; i++) {
      var it = list[order[i]];
      var mut = mmMakeMutation(it.mon, diff);
      if (mut) { it.mut = mut; it.real = false; n++; }
    }
    /* 5つに みたない ときは のこりから さがす */
    for (var j = 0; j < list.length && n < 4; j++) {
      if (list[j].real) {
        var m2 = mmMakeMutation(list[j].mon, diff);
        if (m2) { list[j].mut = m2; list[j].real = false; n++; }
      }
    }
    return list;
  }

  function mmMarkSvg(m) {
    return '<g class="mm-mark">' +
      '<circle cx="' + m[0] + '" cy="' + m[1] + '" r="' + m[2] + '" fill="#ffffff" opacity=".28"/>' +
      '<circle cx="' + m[0] + '" cy="' + m[1] + '" r="' + m[2] + '" fill="none" stroke="#ff2d2d" stroke-width="1.7" stroke-dasharray="3.2 2.3" stroke-linecap="round"/>' +
      '</g>';
  }

  function mmFigureHtml(q) {
    return pokeImg(q.mon.id, 'mm-img', true) +
      (q.mut ? '<svg class="mm-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' + q.mut.svg + (q.showMark ? mmMarkSvg(q.mut.mark) : '') + '</svg>' : '');
  }

  function mmRender() {
    if (!run) return;
    window.scrollTo(0, 0);
    var q = run.list[run.i];
    var d = MM_DIFFS[run.diff];
    $('mmDiffBadge').textContent = d.emoji + ' ' + d.name;
    $('mmDiffBadge').className = 'mm-diff-badge d' + run.diff;
    $('mmQ').textContent = 'この ポケモン、ほんものかな？';
    $('mmCount').textContent = (run.i + 1) + ' / ' + MM_TOTAL;
    var dots = '';
    for (var i = 0; i < MM_TOTAL; i++) {
      var cls = 'dot';
      if (run.results[i] === true) cls += ' ok';
      else if (run.results[i] === false) cls += ' ng';
      else if (i === run.i) cls += ' on';
      dots += '<span class="' + cls + '"></span>';
    }
    $('mmDots').innerHTML = dots;

    q.showMark = false;
    $('mmFigure').innerHTML = mmFigureHtml(q);
    var box = $('mmChoices');
    box.className = 'mm-choices';
    $('mmMaru').classList.remove('picked-maru', 'picked-batsu', 'dim');
    $('mmBatsu').classList.remove('picked-maru', 'picked-batsu', 'dim');
    $('mmFeedback').hidden = true;
    $('mmFeedback').className = 'feedback';
    $('mmNext').textContent = 'つぎの もんだい ▶';
    run.answered = false;
  }

  function mmAnswer(saidReal) {
    if (!run || run.answered) return;
    run.answered = true;
    var q = run.list[run.i];
    var ok = (saidReal === q.real);
    run.results[run.i] = ok;
    if (ok) run.correct++;

    q.showMark = !!q.mut;
    if (q.mut) {
      $('mmFigure').innerHTML = mmFigureHtml(q);
    }
    $('mmChoices').classList.add('locked');
    var chosen = saidReal ? $('mmMaru') : $('mmBatsu');
    chosen.classList.add(saidReal ? 'picked-maru' : 'picked-batsu');
    $(saidReal ? 'mmBatsu' : 'mmMaru').classList.add('dim');

    var fb = $('mmFeedback');
    fb.hidden = false;
    fb.className = 'feedback ' + (ok ? 'good' : 'bad');
    var kana = q.mon.kana;
    var nextBtn = $('mmNext');

    if (ok) {
      Sound.correct();
      var wasFull = balls >= BALL_MAX;
      balls = Math.min(BALL_MAX, balls + 1);
      saveBalls();
      renderGauge();
      $('mmFbTitle').textContent = 'せいかい！ ✨';
      $('mmFbExp').textContent = q.real
        ? ('これは ほんものの ' + kana + ' だよ！' + (balls >= BALL_MAX && !wasFull ? ' ボールが まんたんに なったよ！' : ''))
        : ('よく みつけたね！ ' + kana + 'の ' + q.mut.where + (balls >= BALL_MAX && !wasFull ? ' ボールが まんたんに なったよ！' : ''));
      if (balls >= BALL_MAX) {
        run.throwReady = true;
        nextBtn.textContent = '⚾ ボールを なげる！';
      } else {
        nextBtn.textContent = (run.i >= MM_TOTAL - 1) ? 'けっかを みる ▶' : 'つぎの もんだい ▶';
      }
    } else {
      run.throwReady = false;
      Sound.wrong();
      $('mmFbTitle').textContent = q.real ? 'ざんねん… これは ほんものだったよ' : 'おしい！ ここが ちがってたよ';
      $('mmFbExp').textContent = q.real
        ? (kana + ' は ぜんぜん ちがわなかったよ。 よく みて みよう！')
        : (kana + 'の ' + q.mut.where);
      nextBtn.textContent = (run.i >= MM_TOTAL - 1) ? 'けっかを みる ▶' : 'つぎの もんだい ▶';
    }
    setTimeout(function () {
      try { fb.scrollIntoView({ behavior: 'smooth', block: 'end' }); } catch (e) {}
    }, 90);
  }

  function startMM(diff) {
    lastMode = 'mm';
    lastDiff = diff;
    run = { mode: 'mm', diff: diff, list: mmMakeRun(diff), i: 0, answered: false, correct: 0, results: [], caught: [], total: MM_TOTAL, throwReady: false };
    showScreen('mm');
    mmRender();
    run.list.forEach(function (q) { preloadPoke(q.mon.id); });
  }

  function mmFinish() {
    var n = run.correct;
    showScreen('result');
    var d = MM_DIFFS[run.diff];
    $('resultDiff').hidden = false;
    $('resultDiff').textContent = '🔍 マルかバツ！ ' + d.emoji + ' ' + d.name;

    if (n === 10) $('resultTitle').textContent = 'パーフェクト！ 🎉';
    else if (n >= 8) $('resultTitle').textContent = 'すごい！ よく みてたね！';
    else if (n >= 6) $('resultTitle').textContent = 'がんばったね！';
    else $('resultTitle').textContent = 'よく がんばったね！';

    var stars = (n >= 9) ? '★★★' : (n >= 7) ? '★★☆' : (n >= 5) ? '★☆☆' : '☆☆☆';
    $('resultStars').textContent = stars;

    var line = MM_TOTAL + 'もん ちゅう ' + n + 'もん せいかい！';
    if (run.caught.length > 0) line += ' ポケモンが ' + run.caught.length + 'ひき ふえたよ！';
    $('resultLine').textContent = line;
    var againSmall = document.querySelector('#againBtn small');
    if (againSmall) againSmall.textContent = 'あたらしい 10もんに ちょうせん！';

    $('resultMons').innerHTML = run.caught.map(function (id) {
      var m = byId(id);
      return m ? '<div class="m">' + pokeImg(id, 'res-poke', true) + '<span class="rn">' + m.kana + '<small>（' + m.name + '）</small></span></div>' : '';
    }).join('');

    if (n >= 9) confetti();
    updateHomes();
  }

  /* =========================================================
     図解 SVG・画像
     ========================================================= */
  function itemIcon(kind, x, y, i, sc) {
    var s = '';
    var scale = (sc && sc !== 1) ? ' scale(' + sc + ')' : '';
    if (kind === 'ball') {
      s += '<g transform="translate(' + x + ' ' + y + ')' + scale + '">';
      s += '<circle r="16" fill="#fff" stroke="#2b3a55" stroke-width="2.5"/>';
      s += '<path d="M-16 0 A16 16 0 0 1 16 0 Z" fill="#ff5b5b" stroke="#2b3a55" stroke-width="2.5"/>';
      s += '<rect x="-16" y="-3" width="32" height="6" fill="#2b3a55"/>';
      s += '<circle r="5.5" fill="#fff" stroke="#2b3a55" stroke-width="2.5"/>';
      s += '</g>';
    } else if (kind === 'star') {
      s += '<g transform="translate(' + x + ' ' + y + ')' + scale + '">';
      s += '<path d="' + starPath(0, 0, 17, 7.5) + '" fill="#FFD23E" stroke="#E0A400" stroke-width="2.5" stroke-linejoin="round"/>';
      s += '</g>';
    } else if (kind === 'candy') {
      s += '<g transform="translate(' + x + ' ' + y + ')' + scale + '">';
      s += '<path d="M-12 -6 l-12 -9 l2 30 l10 -9 z" fill="#FF8FB8" stroke="#D4609C" stroke-width="2"/>';
      s += '<path d="M12 -6 l12 -9 l-2 30 l-10 -9 z" fill="#FF8FB8" stroke="#D4609C" stroke-width="2"/>';
      s += '<circle r="14" fill="#FFB3D9" stroke="#D4609C" stroke-width="2.5"/>';
      s += '<path d="M-6 2 q6 -9 11 -2 q4 6 -3 8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>';
      s += '</g>';
    } else if (kind === 'berry') {
      s += '<g transform="translate(' + x + ' ' + y + ')' + scale + '">';
      s += '<path d="M0 -11 q-2 -8 7 -11 q-1 8 -5 11" fill="#69c94f" stroke="#3f9a30" stroke-width="1.8" stroke-linejoin="round"/>';
      s += '<circle r="14" fill="#ff8a3d" stroke="#c85a1c" stroke-width="2.5"/>';
      s += '<circle cx="-4.5" cy="-4" r="3.6" fill="#ffd7b0" opacity=".95"/>';
      s += '</g>';
    } else {
      var cols = ['#FFD93B', '#8FE3FF', '#FFB3D9', '#B6D94C'];
      var c = cols[i % cols.length];
      s += '<g transform="translate(' + x + ' ' + y + ')' + scale + '">';
      s += '<path d="M-13 -8 L-18 -22 L-4 -13 Z" fill="' + c + '" stroke="#5b6b82" stroke-width="2"/>';
      s += '<path d="M13 -8 L18 -22 L4 -13 Z" fill="' + c + '" stroke="#5b6b82" stroke-width="2"/>';
      s += '<circle r="16" fill="' + c + '" stroke="#5b6b82" stroke-width="2.5"/>';
      s += '<circle cx="-5.5" cy="-2" r="3" fill="#2b3a55"/><circle cx="5.5" cy="-2" r="3" fill="#2b3a55"/>';
      s += '<path d="M-4 6 q4 4 8 0" fill="none" stroke="#5b6b82" stroke-width="2" stroke-linecap="round"/>';
      s += '</g>';
    }
    return s;
  }

  function countFig(f) {
    var groups = f.groups || [1];
    var total = groups.reduce(function (a, b) { return a + b; }, 0);
    var IW = 38, GAP = 16, H = 200;
    var width = total * IW + (groups.length - 1) * GAP + 24;
    var x = 12 + IW / 2;
    var out = '';
    var n = 0;
    groups.forEach(function (g, gi) {
      for (var k = 0; k < g; k++) {
        out += itemIcon(f.item || 'ball', x, 100, n);
        x += IW; n++;
      }
      if (gi < groups.length - 1) x += GAP;
    });
    return '<svg viewBox="0 0 ' + width + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out + '</svg>';
  }

  function clockFig(f) {
    var h = f.h || 12, m = f.m || 0;
    var cx = 160, cy = 104, r = 74;
    var s = '<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#fff" stroke="#79D0FF" stroke-width="9"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r - 8) + '" fill="none" stroke="#DBEEFF" stroke-width="2"/>';
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      var x1 = cx + Math.sin(a) * (r - 14), y1 = cy - Math.cos(a) * (r - 14);
      var x2 = cx + Math.sin(a) * (r - 7), y2 = cy - Math.cos(a) * (r - 7);
      s += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="#B9D8F5" stroke-width="3" stroke-linecap="round"/>';
    }
    s += '<text x="' + cx + '" y="' + (cy - r + 30) + '" text-anchor="middle" font-size="21" font-weight="900" fill="#2b3a55">12</text>';
    s += '<text x="' + (cx + r - 22) + '" y="' + (cy + 8) + '" text-anchor="middle" font-size="21" font-weight="900" fill="#2b3a55">3</text>';
    s += '<text x="' + cx + '" y="' + (cy + r - 12) + '" text-anchor="middle" font-size="21" font-weight="900" fill="#2b3a55">6</text>';
    s += '<text x="' + (cx - r + 22) + '" y="' + (cy + 8) + '" text-anchor="middle" font-size="21" font-weight="900" fill="#2b3a55">9</text>';
    var ha = (h % 12) * 30 + m * 0.5, ma = m * 6;
    s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + (cy - 40) + '" stroke="#2b3a55" stroke-width="11" stroke-linecap="round" transform="rotate(' + ha + ' ' + cx + ' ' + cy + ')"/>';
    s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + (cy - 58) + '" stroke="#FF7A2F" stroke-width="7" stroke-linecap="round" transform="rotate(' + ma + ' ' + cx + ' ' + cy + ')"/>';
    s += '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="#2b3a55"/>';
    s += '</svg>';
    return s;
  }

  function sizeFig(f) {
    var sizes = f.sizes || [0.6, 1, 0.8];
    var xs = [85, 210, 335];
    var baseR = 46;
    var s = '<svg viewBox="0 0 420 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    sizes.forEach(function (sc, i) {
      var r = baseR * sc;
      var cy = 150 - r;
      if (f.shape === 'mon') {
        s += '<g transform="translate(' + xs[i] + ' ' + cy + ') scale(' + sc + ')">';
        s += '<path d="M-22 -14 L-32 -40 L-8 -24 Z" fill="#FFD93B" stroke="#5b6b82" stroke-width="3"/>';
        s += '<path d="M22 -14 L32 -40 L8 -24 Z" fill="#FFD93B" stroke="#5b6b82" stroke-width="3"/>';
        s += '<circle r="30" fill="#FFD93B" stroke="#5b6b82" stroke-width="3.5"/>';
        s += '<circle cx="-11" cy="-4" r="6" fill="#2b3a55"/><circle cx="11" cy="-4" r="6" fill="#2b3a55"/>';
        s += '<path d="M-8 12 q8 8 16 0" fill="none" stroke="#5b6b82" stroke-width="3" stroke-linecap="round"/>';
        s += '</g>';
      } else {
        s += '<path d="' + starPath(xs[i], cy, r, r * 0.44) + '" fill="#FFD23E" stroke="#E0A400" stroke-width="3.5" stroke-linejoin="round"/>';
      }
      s += '<circle cx="' + xs[i] + '" cy="178" r="15" fill="#E8F6FF" stroke="#79D0FF" stroke-width="3"/>';
      s += '<text x="' + xs[i] + '" y="184" text-anchor="middle" font-size="17" font-weight="900" fill="#2b5d80">' + (i + 1) + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function linesFig(f) {
    var lens = f.lens || [0.6, 1, 0.8];
    var cols = ['#79C7FF', '#8FE36B', '#FFB36B'];
    var s = '<svg viewBox="0 0 420 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    lens.forEach(function (v, i) {
      var y = 45 + i * 50;
      s += '<line x1="72" y1="' + y + '" x2="' + (72 + 290 * v) + '" y2="' + y + '" stroke="' + cols[i] + '" stroke-width="18" stroke-linecap="round"/>';
      s += '<circle cx="38" cy="' + y + '" r="15" fill="#E8F6FF" stroke="#79D0FF" stroke-width="3"/>';
      s += '<text x="38" y="' + (y + 6) + '" text-anchor="middle" font-size="17" font-weight="900" fill="#2b5d80">' + (i + 1) + '</text>';
    });
    s += '</svg>';
    return s;
  }

  function shapeFig(f) {
    var k = f.kind;
    var s = '<svg viewBox="0 0 220 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    if (k === 'circle') {
      s += '<circle cx="110" cy="92" r="62" fill="#FFD93B" stroke="#E0A400" stroke-width="6"/>';
    } else if (k === 'triangle') {
      s += '<path d="M110 28 L176 152 L44 152 Z" fill="#8FE3FF" stroke="#3FA8CA" stroke-width="6" stroke-linejoin="round"/>';
    } else if (k === 'square') {
      s += '<rect x="48" y="30" width="124" height="124" rx="16" fill="#B6D94C" stroke="#6E8F16" stroke-width="6"/>';
    } else if (k === 'pokeball') {
      s += '<g transform="translate(110 92) scale(3.4)">';
      s += '<circle r="40" fill="#fff" stroke="#2b3a55" stroke-width="4"/>';
      s += '<path d="M-40 0 A40 40 0 0 1 40 0 Z" fill="#ff4d4d" stroke="#2b3a55" stroke-width="4"/>';
      s += '<rect x="-40" y="-6" width="80" height="12" fill="#2b3a55"/>';
      s += '<circle r="13" fill="#fff" stroke="#2b3a55" stroke-width="4"/>';
      s += '<circle r="5" fill="#DBEEFF" stroke="#2b3a55" stroke-width="2"/>';
      s += '</g>';
    }
    s += '</svg>';
    return s;
  }

  /* たしざん: グループごとに えを ならべ、＋ と ＝？ を つなぐ */
  function addFig(f) {
    var a = f.a || 0, b = f.b || 0;
    var kind = f.item || 'ball';
    var IW = 32, SC = 0.86, PAD = 6, PLUSW = 32, EQW = 30, QW = 40, GAP = 4;
    var PER_ROW = 5, ROW_GAP = 42;
    function rowsOf(n) { return Math.ceil(n / PER_ROW); }
    function boxW(n) { return Math.min(n, PER_ROW) * IW + 12; }
    function boxH(n) { return rowsOf(n) > 1 ? 100 : 64; }
    var H = 150, CY = 75;
    var width = PAD + boxW(a) + PLUSW + boxW(b) + GAP + EQW + QW + PAD;
    var x = PAD;
    var out = '';

    function drawGroup(n, startIdx, fill, stroke) {
      var w = boxW(n), h = boxH(n), rows = rowsOf(n);
      var s = '<rect x="' + x + '" y="' + (CY - h / 2) + '" width="' + w + '" height="' + h +
        '" rx="18" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
      for (var i = 0; i < n; i++) {
        var r = Math.floor(i / PER_ROW), col = i % PER_ROW;
        var inRow = Math.min(n - r * PER_ROW, PER_ROW);
        var cx = x + (w - inRow * IW) / 2 + IW / 2 + col * IW;
        var cy = CY + (r - (rows - 1) / 2) * ROW_GAP;
        s += itemIcon(kind, cx, cy, startIdx + i, SC);
      }
      return s;
    }

    out += drawGroup(a, 0, '#e9f6ff', '#c3e4fb');
    x += boxW(a);

    var pcx = x + PLUSW / 2;
    out += '<g stroke="#e8873a" stroke-width="7" stroke-linecap="round">' +
      '<line x1="' + (pcx - 11) + '" y1="' + CY + '" x2="' + (pcx + 11) + '" y2="' + CY + '"/>' +
      '<line x1="' + pcx + '" y1="' + (CY - 11) + '" x2="' + pcx + '" y2="' + (CY + 11) + '"/></g>';
    x += PLUSW;

    out += drawGroup(b, a, '#fff7e0', '#ffe3a3');
    x += boxW(b) + GAP;

    out += '<g stroke="#2b3a55" stroke-width="6" stroke-linecap="round">' +
      '<line x1="' + (x + 2) + '" y1="' + (CY - 8) + '" x2="' + (x + 22) + '" y2="' + (CY - 8) + '"/>' +
      '<line x1="' + (x + 2) + '" y1="' + (CY + 8) + '" x2="' + (x + 22) + '" y2="' + (CY + 8) + '"/></g>';
    x += EQW;

    out += '<rect x="' + x + '" y="' + (CY - 22) + '" width="' + QW + '" height="44" rx="13" fill="#ffe066" stroke="#e0a400" stroke-width="3"/>';
    out += '<text x="' + (x + QW / 2) + '" y="' + (CY + 12) + '" text-anchor="middle" font-size="30" font-weight="900" fill="#7a4b00">?</text>';

    return '<svg viewBox="0 0 ' + width + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + out + '</svg>';
  }

  function wordFig(f) {
    var t = f.text || '';
    return '<svg viewBox="0 0 420 170" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect x="30" y="28" width="360" height="114" rx="28" fill="#FFF6C6" stroke="#FFD23E" stroke-width="6"/>' +
      '<text x="210" y="112" text-anchor="middle" font-size="58" font-weight="900" fill="#2b3a55" letter-spacing="3">' + t + '</text>' +
      '</svg>';
  }

  function pokeFigure(f) {
    return '<div class="poke-figure"><span class="halo" aria-hidden="true"></span>' +
      pokeImg(f.id, 'poke-img', true) + '</div>';
  }

  function figureSvg(f) {
    if (!f) return '';
    if (f.t === 'count') return countFig(f);
    if (f.t === 'clock') return clockFig(f);
    if (f.t === 'size') return sizeFig(f);
    if (f.t === 'lines') return linesFig(f);
    if (f.t === 'shape') return shapeFig(f);
    if (f.t === 'add') return addFig(f);
    if (f.t === 'word') return wordFig(f);
    if (f.t === 'poke') return pokeFigure(f);
    return '';
  }

  /* =========================================================
     画面
     ========================================================= */
  var screens = ['home', 'quiz', 'grass', 'result', 'dex', 'mmdiff', 'mm', 'adddiff', 'battlepick', 'battle', 'battleresult'];
  function showScreen(name) {
    screens.forEach(function (n) {
      var el = $('screen-' + n);
      if (el) el.classList.toggle('show', n === name);
    });
    if (name !== 'quiz' && name !== 'mm') Speech.stop();
    window.scrollTo(0, 0);
    if (name === 'home') {
      renderHomeMascots();
      updateHomes();
    }
    if (name === 'dex') renderDex();
    if ($('ballGauge')) {
      var hideGauge = (name === 'battle' || name === 'battlepick' || name === 'battleresult') ||
        (name === 'grass' && run && run.mode === 'battle');
      $('ballGauge').style.display = hideGauge ? 'none' : '';
    }
  }

  function gotCount() {
    var n = 0;
    POKEMON.forEach(function (m) { if (dex.got[String(m.id)]) n++; });
    return n;
  }

  function updateHomes() {
    $('dexCountHome').textContent = gotCount() + ' / ' + POKEMON.length + ' ひき';
  }

  function renderGauge() {
    var bar = $('ballGauge');
    if (!bar) return;
    var left = BALL_MAX - balls;
    $('ballGaugeLabel').textContent = balls >= BALL_MAX
      ? '🔴 ボール まんたん！'
      : '🔴 ボールまで あと ' + left + 'もん';
    var s = '';
    for (var i = 0; i < BALL_MAX; i++) s += '<span class="b' + (i < balls ? ' on' : '') + '"></span>';
    $('ballGaugeDots').innerHTML = s;
    bar.classList.toggle('full', balls >= BALL_MAX);
  }

  function renderHomeMascots() {
    var ids = [25, 133, 151];
    $('homeMascots').innerHTML = ids.map(function (id) {
      var m = byId(id);
      return '<div class="m">' + pokeImg(id, 'home-poke', true) + (m ? '<span class="mname">' + m.kana + '</span>' : '') + '</div>';
    }).join('');
  }

  /* =========================================================
     クイズ
     ========================================================= */
  var run = null;
  var catchTimers = [];

  function goNext() {
    if (!run) return;
    if (run.throwReady) {
      run.throwReady = false;
      openGrass();
      return;
    }
    advance();
  }
  var catchToken = 0;

  function prepareQuestion(q) {
    var obj = JSON.parse(JSON.stringify(q));
    if (!obj.noShuffle) {
      var order = shuffle([0, 1, 2]);
      obj.choices = order.map(function (i) { return q.choices[i]; });
      obj.ans = order.indexOf(q.ans);
    }
    return obj;
  }

  var lastMode = 'adventure';
  var lastDiff = 1;
  var lastAddLevel = 1;
  var lastCardMon = null;

  function startAdventure() {
    lastMode = 'adventure';
    var cats = shuffle(Object.keys(CAT_EMOJI).filter(function (c) {
      return QUESTIONS.some(function (q) { return q.cat === c; });
    })).slice(0, 5);
    var list = cats.map(function (c) {
      var pool = QUESTIONS.filter(function (q) { return q.cat === c; });
      return prepareQuestion(pick(pool));
    });
    run = { mode: 'adventure', list: list, i: 0, answered: false, correct: 0, results: [], caught: [] };
    showScreen('quiz');
    renderQuestion();
    /* つぎの もんだいの ずを さきに よんでおく */
    list.forEach(function (q) {
      if (q.fig && q.fig.t === 'poke') preloadPoke(q.fig.id);
    });
  }

  function startAddition(level) {
    lastMode = 'add';
    lastAddLevel = (level === 2) ? 2 : 1;
    run = { mode: 'add', level: lastAddLevel, list: makeAdditionRun(lastAddLevel), i: 0, answered: false, correct: 0, results: [], caught: [] };
    showScreen('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    if (!run) return;
    window.scrollTo(0, 0);
    var q = run.list[run.i];
    $('cat').textContent = (CAT_EMOJI[q.cat] || '') + ' ' + q.cat +
      ((run.mode === 'add' && run.level === 2) ? '（すうじ）' : '');
    $('qtext').textContent = q.q;
    $('figure').innerHTML = figureSvg(q.fig);
    $('qcount').textContent = (run.i + 1) + ' / 5';

    var dots = '';
    for (var i = 0; i < 5; i++) {
      var cls = 'dot';
      if (run.results[i] === true) cls += ' ok';
      else if (run.results[i] === false) cls += ' ng';
      else if (i === run.i) cls += ' on';
      dots += '<span class="' + cls + '"></span>';
    }
    $('dots').innerHTML = dots;

    var cbox = $('choices');
    cbox.className = 'choices';
    cbox.innerHTML = q.choices.map(function (c, i) {
      var label = choiceLabel(c);
      var dot = (typeof c === 'object' && c.c) ? '<span class="dotc" style="background:' + c.c + '"></span>' : '';
      return '<div class="choice-row">' +
        '<button class="choice" type="button" data-i="' + i + '">' +
        '<span class="num">' + (i + 1) + '</span>' +
        '<span class="label">' + label + '</span>' + dot +
        '</button>' +
        '<button class="speak-mini choice-speak" type="button" data-say="' + i + '" ' +
        'aria-label="' + (i + 1) + 'ばんを よむ">🗣️</button>' +
        '</div>';
    }).join('');

    /* こたえの ボタンと、よみあげボタンは べつべつ（よみあげでは こたえない） */
    Array.prototype.forEach.call(qsa(cbox, '.choice'), function (btn) {
      btn.addEventListener('click', function () {
        answer(parseInt(btn.getAttribute('data-i'), 10));
      });
    });
    Array.prototype.forEach.call(qsa(cbox, '.choice-speak'), function (sp) {
      sp.addEventListener('click', function (e) {
        if (e && e.stopPropagation) e.stopPropagation();
        if (e && e.preventDefault) e.preventDefault();
        if (!run || !run.list) return;
        var qq = run.list[run.i];
        if (!qq || !qq.choices) return;
        var idx = parseInt(sp.getAttribute('data-say'), 10);
        Speech.say(speakable(choiceLabel(qq.choices[idx])));
      });
    });

    $('feedback').hidden = true;
    $('feedback').className = 'feedback';
    $('fbNext').style.display = 'block';
    run.answered = false;
  }

  function answer(idx) {
    if (!run || run.answered) return;
    run.answered = true;
    var q = run.list[run.i];
    var ok = idx === q.ans;
    run.results[run.i] = ok;
    if (ok) run.correct++;

    var cbox = $('choices');
    cbox.classList.add('locked');
    Array.prototype.forEach.call(qsa(cbox, '.choice'), function (btn) {
      var i = parseInt(btn.getAttribute('data-i'), 10);
      var cls = (i === q.ans) ? 'correct' : (i === idx ? 'wrong' : 'dim');
      btn.classList.add(cls);
      if (btn.parentNode && btn.parentNode.classList) btn.parentNode.classList.add(cls);
    });

    var fb = $('feedback');
    fb.hidden = false;
    fb.className = 'feedback ' + (ok ? 'good' : 'bad');
    var nextBtn = $('fbNext');

    if (ok) {
      Sound.correct();
      var wasFull = balls >= BALL_MAX;
      balls = Math.min(BALL_MAX, balls + 1);
      saveBalls();
      renderGauge();
      $('fbTitle').textContent = 'せいかい！ ✨';
      $('fbExp').textContent = q.exp + (balls >= BALL_MAX && !wasFull ? ' ボールが まんたんに なったよ！' : '');
      nextBtn.style.display = 'block';
      if (balls >= BALL_MAX) {
        run.throwReady = true;
        nextBtn.textContent = '⚾ ボールを なげる！';
      } else {
        nextBtn.textContent = (run.i >= 4) ? 'けっかを みる →' : 'つぎへ →';
      }
      setTimeout(function () {
        try { fb.scrollIntoView({ behavior: 'smooth', block: 'end' }); } catch (e) {}
      }, 90);
    } else {
      run.throwReady = false;
      Sound.wrong();
      $('fbTitle').textContent = 'おしい！ つぎは できるよ';
      var right = q.choices[q.ans];
      var rl = choiceLabel(right);
      var prefix = (q.exp.indexOf(rl) >= 0) ? '' : 'こたえは「' + rl + '」。';
      $('fbExp').textContent = prefix + q.exp;
      nextBtn.style.display = 'block';
      nextBtn.textContent = (run.i >= 4) ? 'けっかを みる →' : 'つぎへ →';
      setTimeout(function () {
        try { fb.scrollIntoView({ behavior: 'smooth', block: 'end' }); } catch (e) {}
      }, 90);
    }
  }

  function pickMonster(rareOnly, avoidId) {
    var got = Object.keys(dex.got);
    var used = run ? run.caught : [];
    var base = POKEMON.filter(function (m) { return used.indexOf(m.id) < 0; });
    if (rareOnly) {
      var rares = base.filter(function (m) { return rareOf(m) >= 3; });
      base = rares.length ? rares : POKEMON.filter(function (m) { return rareOf(m) >= 3; });
    }
    /* のぞきたい ポケモン（バトルで かった あいて）は、くさむら ルートでは 出さない */
    if (avoidId) {
      var without = base.filter(function (m) { return m.id !== avoidId; });
      if (without.length) base = without;
    }
    if (!base.length) base = POKEMON.slice();
    /* まだ つかまえて いない ポケモンを ちょっと 出やすく（1.5ばい）。
       でも ゲットした ポケモンも また 出てくる（ずかんが うまっても あえる）。 */
    var total = 0;
    base.forEach(function (m) {
      total += (RARITY_WEIGHT[rareOf(m)] || 20) * (got.indexOf(String(m.id)) < 0 ? 1.5 : 1);
    });
    var r = Math.random() * total;
    for (var i = 0; i < base.length; i++) {
      r -= (RARITY_WEIGHT[rareOf(base[i])] || 20) * (got.indexOf(String(base[i].id)) < 0 ? 1.5 : 1);
      if (r < 0) return base[i];
    }
    return base[base.length - 1];
  }

  /* =========================================================
     くさむら → モンスターボール投げ → ゲット/にげる
     ========================================================= */
  var chosenMon = null;
  var luckyMon = null;
  var luckyIndex = -1;
  var throwPhase = 'idle'; /* idle → bush → ready → throwing → done */
  var testForceCatch = null;
  var testForceMaster = null;
  var testForceBall = null;
  var masterMode = false;
  var ballKind = null;

  /* ボールの しゅるい（みためと つかまえやすさ） */
  var BALL_KINDS = [
    { k: 'poke', emoji: '🔴', name: 'モンスターボール', bonus: function () { return 0; }, tag: '' },
    { k: 'super', emoji: '🔵', name: 'スーパーボール', bonus: function () { return 0.10; }, tag: 'つかまえやすさ ＋10%！' },
    { k: 'hyper', emoji: '🟡', name: 'ハイパーボール', bonus: function () { return 0.20; }, tag: 'つかまえやすさ ＋20%！' },
    { k: 'premier', emoji: '⚪', name: 'プレミアボール', bonus: function () { return 0; }, tag: 'レアな いろの ボール！' },
    { k: 'love', emoji: '🩷', name: 'ラブラブボール', bonus: function () { return 0.15; }, tag: 'つかまえやすさ ＋15%！' },
    { k: 'net', emoji: '🩵', name: 'ネットボール', bonus: function (mon) {
      var t = (mon && mon.types) || [];
      return (t.indexOf('みず') >= 0 || t.indexOf('くさ') >= 0 || t.indexOf('むし') >= 0) ? 0.25 : 0;
    }, tag: 'みず・くさ・むしなら ＋25%！' }
  ];
  function ballInfo(k) {
    for (var i = 0; i < BALL_KINDS.length; i++) if (BALL_KINDS[i].k === k) return BALL_KINDS[i];
    return BALL_KINDS[0];
  }

  function bushSvg(i) {
    var s = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    s += '<ellipse cx="50" cy="86" rx="34" ry="8" fill="#5fae45" opacity=".35"/>';
    var cols = ['#4fae3f', '#63c24e', '#3f9a34', '#78d160'];
    for (var k = 0; k < 7; k++) {
      var x = 20 + k * 10;
      var h = 22 + ((k * 5 + i * 9) % 20);
      s += '<path d="M' + x + ' 86 q-8 -' + h + ' 2 -' + (h + 12) + ' q4 ' + (h - 2) + ' 2 ' + (h + 8) + '"' +
        ' fill="none" stroke="' + cols[k % cols.length] + '" stroke-width="7" stroke-linecap="round"/>';
    }
    s += '<ellipse cx="50" cy="88" rx="30" ry="8" fill="#3f9a34"/>';
    s += '</svg>';
    return s;
  }

  function openGrass(prefer, avoidId) {
    if (!run) return;
    /* バトルに かった あいてを そのまま つかまえる ルートのときだけ、その ポケモンが くさむらから とびだす。
       くさむらを えらぶ ルートでは あいて いがいの ポケモンが 出る。 */
    chosenMon = prefer ? prefer : pickMonster(false, avoidId || null);
    throwPhase = 'idle';
    /* ✨ キラキラ草むら：25〜30%で 1つ が かがやく（★3・★4 かくてい） */
    luckyIndex = (Math.random() < 0.28) ? rand(5) : -1;
    luckyMon = (luckyIndex >= 0) ? pickMonster(true, avoidId || null) : null;
    $('grassField').innerHTML = '';
    for (var i = 0; i < 5; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bush' + (i === luckyIndex ? ' sparkle' : '');
      b.setAttribute('data-i', String(i));
      b.setAttribute('aria-label', 'くさむら ' + (i + 1) + (i === luckyIndex ? ' キラキラ' : ''));
      b.innerHTML = bushSvg(i) + (i === luckyIndex ? '<span class="bush-spark" aria-hidden="true">✨</span>' : '');
      b.addEventListener('click', pickBush);
      $('grassField').appendChild(b);
    }
    $('grassNote').textContent = (run && run.mode === 'battle')
      ? ((luckyIndex >= 0) ? '✨ キラキラの くさむらには レアな ポケモンが いるよ！' : '⚔️ バトルに かった ごほうびだよ！ すきな くさむらを えらんでね')
      : ((luckyIndex >= 0) ? '✨ キラキラの くさむらには レアな ポケモンが いるよ！' : '🔴 ボールは まんたん！ 5もん せいかいの ごほうびだよ');
    showScreen('grass');
    preloadPoke(chosenMon.id);
    if (luckyMon) preloadPoke(luckyMon.id);
    Sound.encounter();
  }

  function pickBush(e) {
    if (throwPhase !== 'idle') return;
    var el = e.currentTarget;
    var idx = parseInt(el.getAttribute('data-i'), 10);
    if (idx === luckyIndex && luckyMon) chosenMon = luckyMon;
    throwPhase = 'bush';
    Sound.rustle();
    el.classList.add('picked');
    Array.prototype.forEach.call($('grassField').children, function (b) {
      if (b !== el) b.classList.add('dim');
    });
    clearCatchTimers();
    catchTimers.push(setTimeout(function () {
      if (chosenMon) openThrow(chosenMon);
    }, 950));
  }

  function openThrow(mon) {
    if (!run) return;
    throwPhase = 'ready';
    var overlay = $('catchOverlay');
    var rare = rareOf(mon);
    /* 🟣 マスターボール：★3・★4 の ときだけ 20〜25% で とうじょう（ぜったい ゲット） */
    masterMode = (testForceMaster === true) ? true
      : (testForceMaster === false) ? false
      : (rare >= 3 && Math.random() < 0.22);
    if (masterMode) {
      ballKind = 'master';
    } else if (testForceBall) {
      ballKind = testForceBall;
    } else {
      ballKind = BALL_KINDS[rand(BALL_KINDS.length)].k;
    }
    catchToken++;
    clearCatchTimers();
    $('ball').className = 'ball' + (masterMode ? ' master' : (' b-' + ballKind));
    overlay.classList.toggle('master', masterMode);
    $('flash').className = 'flash';
    $('monsterPop').className = 'monster-pop';
    $('monsterPop').innerHTML = '';
    $('getCard').className = 'get-card';
    $('getBadge').textContent = '';
    $('getType').innerHTML = '';
    $('getName').innerHTML = '';
    $('getComment').textContent = '';
    $('getDexLine').textContent = '';
    $('sparkles').innerHTML = '';
    $('escapeMark').className = 'escape-mark';
    $('wild').className = 'wild';
    $('wild').innerHTML = pokeImg(mon.id, 'wild-img', true);
    var bi = ballInfo(ballKind);
    $('throwBtn').textContent = (masterMode ? '🟣 マスターボール' : (bi.emoji + ' ' + bi.name)) + 'を なげる！';
    $('throwHead').innerHTML = masterMode
      ? '✨ すごい！ マスターボールだ！！<br>ぜったい ゲット できるぞ！<br><b>' + dispName(mon) + '</b> ' + rarityBadge(mon)
      : ('あ！ やせいの <b>' + dispName(mon) + '</b> が とびだした！<br>' + rarityBadge(mon) +
        (bi.tag ? '<br><span class="ball-tag t-' + bi.k + '">' + bi.emoji + ' ' + bi.name + '！ ' + bi.tag + '</span>' : ''));
    if (run && run.mode === 'battle') {
      $('throwHead').innerHTML += '<br><span class="ball-tag">⚔️ バトルに かったから つかまえやすい！</span>';
    }
    $('getRare').innerHTML = rarityBadge(mon);
    $('getBadge').className = 'get-badge';
    $('throwBtn').hidden = false;
    overlay.classList.remove('carded');
    overlay.classList.toggle('rare', rare >= 3);
    overlay.classList.add('show');
    overlay.setAttribute('aria-hidden', 'false');
    Sound.encounter();
    if (rare >= 3) spawnSparkles(rare); /* ★3・★4は きんいろ キラキラ */
  }

  function doThrow() {
    if (!run || !chosenMon || throwPhase !== 'ready') return;
    throwPhase = 'throwing';
    var mon = chosenMon;
    $('throwBtn').hidden = true;
    $('ball').classList.add('thrown');
    Sound.throwBall();
    /* ドキドキの あいだ：ゆれ 4回 を 3.6びょうに ひろげる（+2000ms） */
    [700, 1450, 2200, 2950].forEach(function (t) {
      catchTimers.push(setTimeout(function () {
        var b = $('ball');
        b.classList.remove('shake');
        try { void b.offsetWidth; } catch (e) {}
        b.classList.add('shake');
        Sound.ballShake();
      }, t));
    });
    catchTimers.push(setTimeout(function () { resolveThrow(mon); }, 3760));
  }

  function registerMon(mon) {
    var key = String(mon.id);
    var isNew = !dex.got[key];
    if (isNew) dex.got[key] = { first: Date.now(), n: 1 };
    else dex.got[key].n = (dex.got[key].n || 1) + 1;
    saveDex();
    if (run && run.caught.indexOf(mon.id) < 0) run.caught.push(mon.id);
    return isNew;
  }

  function resolveThrow(mon) {
    throwPhase = 'done';
    var baseRate = CATCH_RATE[rareOf(mon)] || 0.8;
    var bonus = masterMode ? 0 : ballInfo(ballKind).bonus(mon);
    /* バトルに かった あとは、つかれた ところを ねらえるので つかまえやすい */
    var battleBonus = (run && run.mode === 'battle') ? 0.25 : 0;
    var rate = Math.min(1, baseRate + bonus + battleBonus);
    var caught = masterMode ? true
      : (testForceCatch === true) ? true
      : (testForceCatch === false) ? false
      : Math.random() < rate;
    var isNew = false;

    $('ball').classList.remove('shake');
    $('ball').classList.add('open');
    $('flash').className = 'flash go';
    Sound.pop();

    if (caught) {
      isNew = registerMon(mon);
      $('wild').classList.add('caught');
      $('monsterPop').innerHTML = '<div class="pop-glow"></div>' + pokeImg(mon.id, 'pop-img', true);
      $('monsterPop').classList.add('go');
      Sound.get();
      spawnSparkles(rareOf(mon));
      $('throwHead').innerHTML = (masterMode ? '🟣 マスターボール で ' : '✨ やったー！ ') +
        (masterMode ? dispName(mon) + ' を ゲット！<br>' : '') +
        (masterMode ? rarityBadge(mon) : dispName(mon) + ' を ゲットした！<br>' + rarityBadge(mon));
    } else {
      $('wild').classList.add('escape');
      $('escapeMark').classList.add('go');
      Sound.escape();
      $('throwHead').innerHTML = '💨 あーっ！ ' + dispName(mon) + ' に にげられちゃった…！<br>つぎは きっと ゲットできるよ！';
    }

    if (!(run && run.mode === 'battle')) {
      balls = 0;
      saveBalls();
      renderGauge();
    }
    showCard(mon, caught, isNew);
  }

  function totalOf(r) { return (r && r.total) ? r.total : 5; }

  function showCard(mon, caught, isNew) {
    var card = $('getCard');
    lastCardMon = mon;
    $('catchOverlay').classList.add('carded');
    $('getBadge').textContent = caught ? (isNew ? (masterMode ? 'マスターボールで ゲット！' : 'ゲット！') : 'また ゲットしたよ！') : 'にげられた…';
    $('getBadge').className = 'get-badge' + (caught && !isNew ? ' same' : '') + (caught ? '' : ' escape');
    $('getType').innerHTML = typeChips(mon.types);
    $('getName').innerHTML = nameHtml(mon);
    $('getComment').textContent = caught ? mon.comment : 'つぎは きっと ゲットできるよ！ もう いちど がんばろうね。';
    $('getDexLine').textContent = (caught && isNew ? 'ずかんに とうろく！ ' : caught ? 'もう ずかんに いるよ！ ' : 'ずかんは ') +
      gotCount() + ' / ' + POKEMON.length + ' ひき';
    $('getNext').textContent = (run && run.i >= totalOf(run) - 1) ? 'けっかを みる →' : 'つぎへ →';
    catchTimers.push(setTimeout(function () { card.classList.add('go'); }, 380));
  }

  function advance() {
    if (!run) return;
    run.i++;
    if (run.i >= totalOf(run)) { finish(); return; }
    if (run.mode === 'mm') {
      showScreen('mm');
      mmRender();
      return;
    }
    showScreen('quiz');
    renderQuestion();
  }

  function closeThrowAndAdvance() {
    clearCatchTimers();
    var overlay = $('catchOverlay');
    overlay.classList.remove('show', 'rare', 'carded');
    overlay.setAttribute('aria-hidden', 'true');
    $('ball').className = 'ball';
    $('wild').className = 'wild';
    $('wild').innerHTML = '';
    $('monsterPop').className = 'monster-pop';
    $('monsterPop').innerHTML = '';
    $('getCard').className = 'get-card';
    $('sparkles').innerHTML = '';
    $('escapeMark').className = 'escape-mark';
    $('throwBtn').hidden = false;
    throwPhase = 'idle';
    chosenMon = null;
    advance();
  }

  function spawnSparkles(rare) {
    var box = $('sparkles');
    var chars = (rare >= 3)
      ? ['✨', '🌟', '⭐', '✨', '💫', '✨', '🌟', '✨']
      : ['✨', '⭐', '💫', '✨', '🌟', '✨'];
    var n = (rare >= 3) ? 14 : 8;
    for (var i = 0; i < n; i++) {
      var sp = document.createElement('span');
      sp.textContent = chars[i % chars.length];
      sp.style.left = (8 + Math.random() * 84) + '%';
      sp.style.top = (10 + Math.random() * 70) + '%';
      sp.style.animationDelay = (i * 0.05) + 's';
      box.appendChild(sp);
    }
  }

  function clearCatchTimers() {
    catchTimers.forEach(function (t) { clearTimeout(t); });
    catchTimers = [];
  }


  /* =========================================================
     ⚔️ じゃんけん バトル 本体
     ========================================================= */
  var battle = null;
  var battlePickList = [];
  var btTimers = [];
  var btToken = 0;
  var testFoeHand = null;
  var testFoeId = null;

  function clearBtTimers() {
    btTimers.forEach(function (t) { clearTimeout(t); });
    btTimers = [];
    cancelHintTimer();
  }
  function btTimer(fn, ms) {
    var token = btToken;
    btTimers.push(setTimeout(function () {
      if (token !== btToken) return;
      fn();
    }, ms));
  }

  /* バトル けっか の ボタン（ボタン＋🗣️ の 行ごと だす／けす） */
  function btOverRow(id, rowId, on) {
    var btn = $(id), row = rowId ? $(rowId) : null;
    if (btn) btn.hidden = !on;
    if (row) row.hidden = !on;
  }

  function battleStats(m) {
    var r = rareOf(m);
    return { hp: BATTLE_HP[r], atk: BATTLE_ATK[r] };
  }

  /* あいては じぶんと おなじ くらいの つよさから えらぶ（たまに 1つ よわい／つよい） */
  function pickBattleFoe(myRare, me) {
    var roll = Math.random();
    var target = myRare;
    if (roll < 0.06) target = Math.min(4, myRare + 1);
    else if (roll < 0.40) target = Math.max(1, myRare - 1);
    var pool = POKEMON.filter(function (m) {
      return rareOf(m) === target && (!me || m.id !== me.id);
    });
    if (!pool.length) pool = POKEMON.filter(function (m) { return !me || m.id !== me.id; });
    /* まだ つかまえて いない ポケモンが 出やすい（ずかんが うまる） */
    var fresh = pool.filter(function (m) { return !dex.got[String(m.id)]; });
    if (fresh.length && Math.random() < 0.6) pool = fresh;
    return pick(pool);
  }

  function startBattle(mon, mode) {
    if (!mon) return;
    clearBtTimers();
    btToken++;
    Speech.stop();
    run = null;
    var battleMode = (mode === 'math') ? 'math' : 'rps';
    var myRare = rareOf(mon);
    var foe = (testFoeId ? byId(testFoeId) : null) || pickBattleFoe(myRare, mon);
    battle = {
      me: mon,
      foe: foe,
      mode: battleMode,
      math: null,
      myRare: myRare,
      foeRare: rareOf(foe),
      myMax: BATTLE_HP[myRare],
      foeMax: BATTLE_HP[rareOf(foe)],
      myHp: BATTLE_HP[myRare],
      foeHp: BATTLE_HP[rareOf(foe)],
      phase: 'ready',
      speech: '',
      toGrass: false,
      hint: null,
      hintCool: 0
    };
    $('btFoeWrap').innerHTML = pokeImg(foe.id, 'bt-img', true);
    $('btMeWrap').innerHTML = pokeImg(mon.id, 'bt-img', true);
    $('btOver').hidden = true;
    btOverRow('btCatchFoe', 'btRowCatch', false);
    var isMath = battleMode === 'math';
    $('btTitle').textContent = isMath ? '➕ たしざん バトル' : '⚔️ じゃんけん バトル';
    $('btFavRow').hidden = isMath;
    $('btActions').hidden = isMath;
    $('btMath').hidden = !isMath;
    if (isMath) battleMathNext(); else $('btChoices').innerHTML = '';
    $('btPlay').hidden = false;
    $('btActions').classList.remove('locked');
    $('btHands').classList.remove('show', 'pong');
    btHandsReset();
    $('btFoeHand').textContent = '';
    $('btMeHand').textContent = '';
    $('btField').classList.remove('shake', 'shake-hard');
    $('btHint').hidden = true;
    $('btThink').hidden = true;
    $('btFly').className = 'bt-fly';
    $('btDmg').className = 'bt-dmg';
    $('btDmg').textContent = '';
    $('btBanner').className = 'bt-banner';
    $('btBanner').textContent = '';
    showScreen('battle');
    btSetPanel('foe');
    btSetPanel('me');
    renderBattleButtons();
    if (isMath) {
      btSay('やせいの ' + foe.kana + ' が あらわれた！<br>➕ こたえを えらぶと こうげき できるよ！',
        'やせいの ' + foe.kana + ' が あらわれた。たしざんの こたえを えらぶと、こうげき できるよ。');
    } else {
      btSay('やせいの ' + foe.kana + ' が あらわれた！<br>✊ ✌️ ✋ で じゃんけん しよう！',
        'やせいの ' + foe.kana + ' が あらわれた。じゃんけん しよう。');
    }
    preloadPoke(foe.id);
    preloadPoke(mon.id);
    Sound.encounter();
    if (isMath) scheduleBattleHint();
  }

  function btSetPanel(who) {
    if (!battle) return;
    var isFoe = who === 'foe';
    var mon = isFoe ? battle.foe : battle.me;
    var r = isFoe ? battle.foeRare : battle.myRare;
    var type = battleType(mon);
    $(isFoe ? 'btFoeName' : 'btMeName').textContent = mon.kana;
    $(isFoe ? 'btFoeRare' : 'btMeRare').innerHTML =
      '<span class="bt-star r' + r + '">' + starStr(r) + '</span>';
    $(isFoe ? 'btFoeType' : 'btMeType').innerHTML =
      '<span class="bt-type" style="background:' + (TYPE_COLOR[type] || '#8a9ab0') + '">' +
      typeIconHtml(type) + ' ' + type + '</span>';
    if (isFoe) {
      var weak = weakTypesOf(type);
      $('btFoeWeak').innerHTML = 'じゃくてん ' +
        (weak.length ? weak.slice(0, 4).map(typeIconHtml).join('') : 'なし');
    } else {
      var h = HANDS[favHandIdx(mon)];
      $('btMeFav').innerHTML = h.emoji + ' ' + h.name + 'が とくい';
    }
    setHp(who, isFoe ? battle.foeHp : battle.myHp);
  }

  function setHp(who, hp) {
    if (!battle) return;
    var isFoe = who === 'foe';
    var max = isFoe ? battle.foeMax : battle.myMax;
    var v = Math.max(0, Math.min(max, hp));
    var bar = $(isFoe ? 'btFoeHpBar' : 'btMeHpBar');
    var wrap = $(isFoe ? 'btFoeHpWrap' : 'btMeHpWrap');
    var num = $(isFoe ? 'btFoeHpNum' : 'btMeHpNum');
    var pct = max ? (v / max * 100) : 0;
    bar.style.width = pct + '%';
    wrap.className = 'bt-hp ' + (pct <= 25 ? 'danger' : pct <= 50 ? 'warn' : 'ok');
    num.textContent = 'HP ' + v + ' / ' + max;
    num.classList.toggle('danger', pct <= 25);
  }

  function renderBattleButtons() {
    if (!battle) return;
    var favIdx = favHandIdx(battle.me);
    var ids = ['btRock', 'btScissors', 'btPaper'];
    ids.forEach(function (id, i) {
      var b = $(id);
      if (!b) return;
      b.classList.toggle('has-fav', i === favIdx);
      b.setAttribute('data-hand', String(i));
      /* ⭐ とくい バッジは その て の まうえ（ボタンと 同じ 3れつ） */
      var mark = $('btFav' + i);
      if (mark) mark.classList.toggle('on', i === favIdx);
    });
    var myType = battleType(battle.me);
    var foeType = battleType(battle.foe);
    var mul = typeAdvantage(myType, foeType);
    var tips = [];
    if (mul > 1) {
      tips.push('<span class="bt-tip good">' + typeIconHtml(myType) + '→' + typeIconHtml(foeType) + ' ばつぐん！</span>');
    } else if (mul < 1) {
      tips.push('<span class="bt-tip">' + typeIconHtml(myType) + '→' + typeIconHtml(foeType) + ' いまひとつ…</span>');
    }
    $('btTips').innerHTML = tips.join('');
  }

  function battleFoeHand() {
    var fav = favHandIdx(battle.foe);
    var r = Math.random();
    if (r < 0.4) return fav;
    var others = [0, 1, 2].filter(function (i) { return i !== fav; });
    return others[r < 0.7 ? 0 : 1];
  }

  function btSay(html, speech) {
    if (!battle) return;
    $('btMsg').innerHTML = html;
    battle.speech = speech || '';
  }

  /* じゃんけんの て は 上＝あいて／下＝じぶん。
     かって いる ほうを ひからせて おおきく する。 */
  function btHandsReset() {
    var foeRow = $('btFoeRow'), meRow = $('btMeRow'), vs = $('btVs');
    if (foeRow) foeRow.classList.remove('win', 'lose');
    if (meRow) meRow.classList.remove('win', 'lose');
    if (vs) { vs.className = 'bt-vs'; vs.textContent = 'VS'; }
  }

  function btHandsResult(who) {
    var foeRow = $('btFoeRow'), meRow = $('btMeRow'), vs = $('btVs');
    if (!foeRow || !meRow) return;
    foeRow.classList.remove('win', 'lose');
    meRow.classList.remove('win', 'lose');
    if (who === 'me') {
      meRow.classList.add('win');
      foeRow.classList.add('lose');
      if (vs) { vs.className = 'bt-vs win'; vs.textContent = 'かった！'; }
    } else if (who === 'foe') {
      foeRow.classList.add('win');
      meRow.classList.add('lose');
      if (vs) { vs.className = 'bt-vs lose'; vs.textContent = 'まけた…'; }
    } else {
      if (vs) { vs.className = 'bt-vs tie'; vs.textContent = 'あいこ'; }
    }
  }

  function battlePlay(handIdx) {
    if (!battle || battle.phase !== 'ready') return;
    if (typeof handIdx !== 'number' || handIdx < 0 || handIdx > 2) return;
    battle.phase = 'busy';
    cancelHintTimer();
    $('btActions').classList.add('locked');
    var meHand = handIdx;
    var foeHand;
    if (testFoeHand !== null) foeHand = HAND_INDEX[testFoeHand];
    else if (battle.hint !== null && Math.random() < 0.85) foeHand = battle.hint;
    else foeHand = battleFoeHand();
    if (battle.hint !== null) battle.hintCool = 1;
    battle.hint = null;
    battle.lastFoeHand = foeHand;
    btHandsReset();
    $('btFoeHand').textContent = HANDS[foeHand].emoji;
    $('btFoeHandName').textContent = HANDS[foeHand].name;
    $('btMeHand').textContent = HANDS[meHand].emoji;
    $('btMeHandName').textContent = HANDS[meHand].name;
    $('btHands').classList.add('show');
    $('btHands').classList.remove('pong');
    btSay('じゃんけん…', 'じゃんけん');
    Sound.btReady();
    btTimer(function () {
      $('btHands').classList.add('pong');
      btSay('ぽん！', 'ぽん');
      Sound.btPon();
    }, 480);
    btTimer(function () { battleTurn(meHand, foeHand); }, 980);
  }

  function battleTurn(meHand, foeHand) {
    var diff = (meHand - foeHand + 3) % 3; /* 2 = かつ / 0 = あいこ / 1 = まける */
    if (diff === 0) {
      btHandsResult('tie');
      btSay('あいこ！ もう いっかい！', 'あいこ。もう いっかい。');
      Sound.btTie();
      btTimer(function () { endBattleTurn(); }, 1100);
      return;
    }
    var winner = diff === 2 ? 'me' : 'foe';
    btHandsResult(winner);
    battleAttack(winner, meHand, foeHand);
  }

  function battleAttack(who, meHand, foeHand, mathOnly) {
    if (!battle) return;
    var isMe = who === 'me';
    var atkMon = isMe ? battle.me : battle.foe;
    var defMon = isMe ? battle.foe : battle.me;
    var hand = isMe ? meHand : foeHand;
    var fav = (!mathOnly) && hand === favHandIdx(atkMon);
    var atkType = battleType(atkMon);
    var defType = battleType(defMon);
    var mul = typeAdvantage(atkType, defType);
    var atk = isMe ? BATTLE_ATK[battle.myRare] : BATTLE_ATK[battle.foeRare];
    var dmg = Math.max(1, Math.round(atk * (isMe ? mul : 1) * (isMe ? 1 : 0.75) * (fav ? 1.25 : 1)));

    var atkEl = $(isMe ? 'btMe' : 'btFoe');
    var defEl = $(isMe ? 'btFoe' : 'btMe');
    atkEl.classList.add('atk');
    Sound.btWhoosh();

    var tags = [];
    var sp = [];
    if (fav) {
      tags.push(HANDS[HAND_INDEX[favHandOf(atkMon)]].emoji + ' とくいの て！');
      sp.push('とくいの て。');
    }
    if (mul > 1) {
      tags.push(typeIconHtml(atkType) + ' こうかは ばつぐんだ！');
      sp.push('こうかは ばつぐんだ。');
    } else if (mul < 1) {
      tags.push('こうかは いまひとつ…');
      sp.push('こうかは いまひとつ。');
    }
    var lead = mathOnly
      ? (isMe ? '⭕ せいかい！ ' : '✖ おしい… ')
      : (isMe ? 'かった！ ' : 'まけちゃった… ');
    var html = lead + '<b>' + atkMon.kana + '</b>の こうげき！';
    if (tags.length) html += '<br>' + tags.join(' ＋ ');
    html += '<br>' + dmg + ' の ダメージ！';
    var speechLead = mathOnly
      ? (isMe ? 'せいかい。' : 'おしい。')
      : (isMe ? 'かった。' : 'まけちゃった。');
    var speech = speechLead + atkMon.kana + 'の こうげき。' +
      sp.join('') + dmg + ' の ダメージ。';

    btTimer(function () {
      defEl.classList.add('hit');
      flyTypeIcon(atkType, who);
      showBattleDamage(dmg, mul > 1, fav);
      if (mul > 1) {
        $('btField').classList.add('shake-hard');
        showBattleBanner(typeIconHtml(atkType) + ' こうかは ばつぐんだ!!');
        Sound.btSuper();
      } else if (mul < 1) {
        $('btField').classList.add('shake');
        Sound.btWeak();
      } else {
        $('btField').classList.add('shake');
        Sound.btHit();
      }
      if (isMe) {
        battle.foeHp = Math.max(0, battle.foeHp - dmg);
        setHp('foe', battle.foeHp);
      } else {
        battle.myHp = Math.max(0, battle.myHp - dmg);
        setHp('me', battle.myHp);
      }
      btSay(html, speech);
    }, 230);

    btTimer(function () {
      atkEl.classList.remove('atk');
      defEl.classList.remove('hit');
      $('btField').classList.remove('shake', 'shake-hard');
      if (battle.foeHp <= 0) { battleWin(); return; }
      if (battle.myHp <= 0) { battleLose(); return; }
      endBattleTurn();
    }, 1200);
  }

  function endBattleTurn() {
    if (!battle) return;
    battle.phase = 'ready';
    $('btActions').classList.remove('locked');
    $('btChoices').classList.remove('locked');
    $('btHands').classList.remove('show', 'pong');
    $('btHint').hidden = true;
    $('btThink').hidden = true;
    if (!battle.toGrass) {
      if (battle.mode === 'math') {
        battleMathNext();
        btSay('つぎの たしざん だよ！ こたえを えらんでね', 'つぎの たしざん。こたえを えらんでね。');
      } else {
        btSay('つぎは なにを だす？ ✊ ✌️ ✋', 'つぎは なにを だす？');
      }
      scheduleBattleHint();
    }
  }

  /* 💡 ヒントは すぐには ださず、てを えらばずに たったら ふわっと だす。
     ・あと 1かいで まける ピンチ（myHp <= あいての こうげき力）→ 2びょう
     ・それ いがい（HP はんぶん いか）→ 5びょう
     まえに てを えらんだら キャンセル。 */
  var HINT_DELAY = 5000;
  var HINT_DELAY_PINCH = 2000;
  function cancelHintTimer() {
    if (battle && battle.hintTimer) {
      clearTimeout(battle.hintTimer);
      battle.hintTimer = null;
    }
  }
  function scheduleBattleHint() {
    if (!battle) return;
    cancelHintTimer();
    var b = battle;
    var token = btToken;
    var delay = battleLastStand() ? HINT_DELAY_PINCH : HINT_DELAY;
    b.hintTimer = setTimeout(function () {
      if (battle !== b) return;
      b.hintTimer = null;
      if (token !== btToken) return;
      if (b.phase !== 'ready') return;
      maybeBattleHint();
    }, delay);
  }

  /* 💡 ピンチの とき、あいての てを おしえる。
     ・HP はんぷん いか → 50% の かくりつで
     ・あと 1かい まけると HP 0（myHp <= あいての こうげき力）→ かならず（100%） */
  function battleFoeAtk() {
    if (!battle) return 0;
    return BATTLE_ATK[battle.foeRare] || 0;
  }

  function battleLastStand() {
    if (!battle || battle.myHp <= 0) return false;
    return battle.myHp <= battleFoeAtk();
  }

  function maybeBattleHint() {
    if (!battle || battle.hint !== null || battle.phase !== 'ready') return;
    if (battle.myHp <= 0) return;
    var lastStand = battleLastStand();
    if (!lastStand && battle.myHp > battle.myMax * 0.5) return;
    /* あと 1かいで まける ときは、ヒントの あいだも くじも とばして ぜったいに だす */
    if (!lastStand) {
      if (battle.hintCool > 0) { battle.hintCool--; return; }
      if (Math.random() > 0.5) return;
    }
    if (battle.mode === 'math') { battleMathHint(lastStand); return; }
    var fav = favHandIdx(battle.foe);
    var others = [0, 1, 2].filter(function (i) { return i !== fav; });
    var hand = (Math.random() < 0.7) ? fav : others[rand(others.length)];
    battle.hint = hand;
    var h = HANDS[hand];
    if (lastStand) {
      $('btHint').innerHTML = '💡 あと 1かいで ピンチ！ <b>' + battle.foe.kana + '</b>は つぎ 『' +
        h.emoji + ' ' + h.name + '』を だしそうだよ！';
    } else {
      $('btHint').innerHTML = '💡 ピンチヒント！ <b>' + battle.foe.kana + '</b>は つぎ 『' +
        h.emoji + ' ' + h.name + '』を だしそうだよ！';
    }
    $('btHint').hidden = false;
    showBattleThinkBubble(h.emoji);
    battle.speech = (lastStand ? 'あと 1かいで ピンチ。' : 'ピンチヒント。') +
      battle.foe.kana + 'は つぎ ' + h.kana + 'を だしそうだよ。';
    Sound.btHint();
    /* よみあげは 「🗣️ よむ」を おした ときだけ（じどうで しゃべらない） */
  }

  /* あいての あたまの うえの ふきだしを だす（およそ 5びょうで きえる） */
  function showBattleThinkBubble(label) {
    if (!battle) return;
    $('btThinkHand').textContent = label;
    $('btThink').hidden = false;
    $('btThink').classList.remove('go');
    try { void $('btThink').offsetWidth; } catch (e) {}
    $('btThink').classList.add('go');
    var until = Date.now() + 5000;
    battle.thinkUntil = until;
    setTimeout(function () {
      if (!battle || battle.thinkUntil !== until) return;
      $('btThink').hidden = true;
    }, 5100);
  }

  /* ➕ たしざん バトル：ヒントは こたえの すうじ（と かぞえる え） */
  function battleMathHint(lastStand) {
    if (!battle || !battle.math) return;
    var q = battle.math;
    battle.hint = q.ans;
    var txt = lastStand
      ? '💡 あと 1かいで ピンチ！ こたえは <b>' + q.ans + '</b> だよ！'
      : '💡 こたえは <b>' + q.ans + '</b> だよ！ かぞえてみよう';
    $('btHint').innerHTML = txt +
      '<div class="bt-hint-fig">' + addFig({ t: 'add', a: q.a, b: q.b, item: q.item }) + '</div>';
    $('btHint').hidden = false;
    markMathHint(true);
    showBattleThinkBubble(String(q.ans));
    battle.speech = (lastStand ? 'あと 1かいで ピンチ。' : 'ピンチヒント。') +
      'こたえは ' + kanaNum(q.ans) + ' だよ。';
    Sound.btHint();
  }

  /* こたえの ボタンに まる（てんせん）を つける／けす */
  function markMathHint(on) {
    if (!battle || !battle.math) return;
    var q = battle.math;
    var btns = $('btChoices').children;
    for (var i = 0; i < btns.length; i++) {
      var isAns = String(q.choices[i]) === String(q.ans);
      btns[i].classList.toggle('hinted', !!(on && isAns));
    }
  }

  /* ➕ つぎの たしざんを つくる（1けた・こたえ 10まで） */
  function battleMathNext() {
    if (!battle) return;
    var a = 1 + rand(9), b = 1 + rand(9), tries = 0;
    while (a + b > 10 && tries++ < 80) { a = 1 + rand(9); b = 1 + rand(9); }
    if (a + b > 10) { a = 1 + rand(5); b = 1 + rand(5); }
    var ans = a + b;
    battle.math = {
      a: a, b: b, ans: ans,
      item: ADD_ITEMS[rand(ADD_ITEMS.length)],
      choices: addChoices(ans, a, b, 10)
    };
    battle.hint = null;
    $('btHint').hidden = true;
    $('btThink').hidden = true;
    $('btChoices').classList.remove('locked');
    renderBattleMath();
  }

  function renderBattleMath() {
    if (!battle || !battle.math) return;
    var q = battle.math;
    $('btQ').innerHTML = '<span>' + q.a + '</span><span class="qop">＋</span><span>' + q.b +
      '</span><span class="qop">＝</span><span class="qmark">？</span>';
    $('btChoices').innerHTML = q.choices.map(function (v, i) {
      return '<button class="bt-num" type="button" data-i="' + i + '">' + v + '</button>';
    }).join('');
    Array.prototype.forEach.call($('btChoices').children, function (c) {
      c.addEventListener('click', tapMathChoice);
    });
  }

  function tapMathChoice(e) {
    var el = e.currentTarget;
    var i = parseInt(el.getAttribute('data-i'), 10);
    Sound.tap();
    battleMathPick(i);
  }

  /* こたえを えらんだ：せいかい → じぶんの こうげき／まちがい → あいての こうげき */
  function battleMathPick(i) {
    if (!battle || battle.mode !== 'math' || battle.phase !== 'ready') return;
    var q = battle.math;
    if (!q || typeof i !== 'number' || i < 0 || i >= q.choices.length) return;
    battle.phase = 'busy';
    cancelHintTimer();
    $('btHint').hidden = true;
    $('btThink').hidden = true;
    $('btChoices').classList.add('locked');
    var ok = String(q.choices[i]) === String(q.ans);
    var btns = $('btChoices').children;
    for (var k = 0; k < btns.length; k++) {
      var b = btns[k];
      var isAns = String(q.choices[k]) === String(q.ans);
      b.classList.remove('hinted');
      if (k === i) b.classList.add(ok ? 'correct' : 'wrong');
      else if (isAns) b.classList.add('correct');
    }
    battle.hint = null;
    if (ok) Sound.btPon(); else Sound.btWeak();
    btSay(ok
      ? '⭕ せいかい！ <b>' + battle.me.kana + '</b>の こうげき！'
      : '✖ おしい！ こたえは <b>' + q.ans + '</b> だよ',
      ok ? 'せいかい。' + battle.me.kana + 'の こうげき。'
        : 'おしい。こたえは ' + kanaNum(q.ans) + ' だよ。');
    btTimer(function () { battleAttack(ok ? 'me' : 'foe', null, null, true); }, 520);
  }

  function flyTypeIcon(type, who) {
    var el = $('btFly');
    if (!el) return;
    el.textContent = typeIconHtml(type);
    el.className = 'bt-fly ' + who;
    try { void el.offsetWidth; } catch (e) {}
    el.className = 'bt-fly ' + who + ' go';
  }

  function showBattleDamage(dmg, strong, fav) {
    var el = $('btDmg');
    if (!el) return;
    var txt = (strong ? '💥 ' : (fav ? '⭐ ' : '')) + '-' + dmg;
    el.textContent = txt;
    el.className = 'bt-dmg';
    try { void el.offsetWidth; } catch (e) {}
    el.className = 'bt-dmg go' + (strong ? ' strong' : '');
    setTimeout(function () { if (el.textContent === txt) el.textContent = ''; }, 1400);
  }

  function showBattleBanner(text) {
    var el = $('btBanner');
    if (!el) return;
    el.textContent = text;
    el.className = 'bt-banner';
    try { void el.offsetWidth; } catch (e) {}
    el.className = 'bt-banner go';
  }

  function battleWin() {
    if (!battle) return;
    battle.phase = 'over';
    $('btHint').hidden = true;
    battle.hint = null;
    $('btActions').hidden = true;
    $('btPlay').hidden = true;
    $('btActions').classList.remove('locked');
    $('btOver').hidden = false;
    $('btThink').hidden = true;
    btOverRow('btCatchFoe', 'btRowCatch', true);
    $('btCatchFoe').textContent = '⚾ たおした ' + battle.foe.kana + ' を つかまえる！';
    btOverRow('btNext', 'btRowNext', true);
    btOverRow('btRetry', 'btRowRetry', false);
    btOverRow('btChange', 'btRowChange', false);
    $('btHands').classList.remove('show', 'pong');
    btSay('🎉 やったー！ バトルに かったよ！<br><small>どう つかまえる？</small>',
      'やったー。バトルに かったよ。どう つかまえる？');
    Sound.btWin();
    confetti();
  }

  /* たおした ポケモンに そのまま ボールを なげる */
  function battleCatchFoe() {
    if (!battle || battle.toGrass) return;
    battle.toGrass = true;
    clearBtTimers();
    var foe = battle.foe;
    run = {
      mode: 'battle', i: 0, total: 1, correct: 1,
      results: [true], caught: [], used: [], battleFoe: foe.id
    };
    $('btOver').hidden = true;
    chosenMon = foe;
    throwPhase = 'idle';
    openThrow(foe);
  }

  function battleToGrass() {
    if (!battle || battle.toGrass) return;
    battle.toGrass = true;
    clearBtTimers();
    var foe = battle.foe;
    /* ほかの クイズと おなじ くさむら → ボール投げ の 流れを そのまま つかう */
    run = {
      mode: 'battle', i: 0, total: 1, correct: 1,
      results: [true], caught: [], used: [], battleFoe: foe.id
    };
    $('btOver').hidden = true;
    openGrass(null, foe.id);
  }

  function battleLose() {
    if (!battle) return;
    battle.phase = 'over';
    $('btHint').hidden = true;
    battle.hint = null;
    $('btActions').hidden = true;
    $('btPlay').hidden = true;
    $('btActions').classList.remove('locked');
    $('btOver').hidden = false;
    $('btThink').hidden = true;
    btOverRow('btCatchFoe', 'btRowCatch', false);
    btOverRow('btNext', 'btRowNext', false);
    btOverRow('btRetry', 'btRowRetry', true);
    btOverRow('btChange', 'btRowChange', true);
    $('btHands').classList.remove('show', 'pong');
    btSay('😢 まけちゃった… もう いっかい がんばろう！',
      'まけちゃった。もう いっかい がんばろう。');
    Sound.btLose();
  }

  function battleRetry() {
    if (!battle) return;
    clearBtTimers();
    btToken++;
    battle.myHp = battle.myMax;
    battle.foeHp = battle.foeMax;
    battle.phase = 'ready';
    battle.toGrass = false;
    $('btOver').hidden = true;
    btOverRow('btCatchFoe', 'btRowCatch', false);
    $('btActions').hidden = (battle.mode === 'math');
    $('btMath').hidden = (battle.mode !== 'math');
    $('btFavRow').hidden = (battle.mode === 'math');
    $('btPlay').hidden = false;
    $('btActions').classList.remove('locked');
    btHandsReset();
    $('btHint').hidden = true;
    $('btThink').hidden = true;
    battle.hint = null;
    battle.hintCool = 0;
    if (battle.mode === 'math') battleMathNext();
    $('btMeWrap').innerHTML = pokeImg(battle.me.id, 'bt-img', true);
    $('btFoeWrap').innerHTML = pokeImg(battle.foe.id, 'bt-img', true);
    setHp('me', battle.myHp);
    setHp('foe', battle.foeHp);
    if (battle.mode === 'math') {
      btSay('もう いっかい！ たしざんの こたえを えらんでね',
        'もう いっかい。たしざんの こたえを えらんでね。');
    } else {
      btSay('もう いっかい！ ✊ ✌️ ✋ で じゃんけん しよう！',
        'もう いっかい。じゃんけん しよう。');
    }
    Sound.encounter();
    scheduleBattleHint();
  }

  /* バトルに かった あと、くさむらで つかまえた けっか */
  function battleFinish() {
    if (!battle) { showScreen('home'); return; }
    var foe = battle.foe;
    var caught = (run && run.caught) ? run.caught : [];
    var got = caught.map(function (id) { return byId(id); }).filter(Boolean);
    var sameAsFoe = (got.length === 1 && got[0].id === foe.id);
    var showMon = got.length ? got[0] : foe;
    $('brTitle').textContent = '🎉 バトルに かったよ！';
    var line = foe.kana + ' に かったよ！';
    if (got.length && sameAsFoe) line += ' ずかんに とうろく！ ' + gotCount() + ' / ' + POKEMON.length + ' ひき';
    else if (got.length) line += ' ' + showMon.kana + ' を つかまえた！';
    else line += ' つぎは きっと つかまえられるよ！';
    $('brLine').textContent = line;
    $('brFoe').innerHTML = '<div class="m">' + pokeImg(showMon.id, 'br-poke', true) +
      '<span class="rn">' + showMon.kana + '</span></div>';
    /* くさむらで ちがう ポケモンを つかまえた ときは その ポケモンも みせる */
    $('brMons').innerHTML = (!got.length || sameAsFoe) ? '' : got.map(function (m) {
      return '<div class="m">' + pokeImg(m.id, 'res-poke', true) +
        '<span class="rn">' + m.kana + '<small>（' + m.name + '）</small></span></div>';
    }).join('');
    showScreen('battleresult');
    if ($('brAgainSub')) {
      $('brAgainSub').textContent = (battle && battle.mode === 'math')
        ? 'つぎの あいてと たしざん！' : 'つぎの あいてと じゃんけん！';
    }
    Sound.btWin();
    confetti();
    updateHomes();
  }

  function renderBattlePick() {
    battlePickList = [TRIAL_MON];
    POKEMON.forEach(function (m) {
      if (dex.got[String(m.id)]) battlePickList.push(m);
    });
    $('bpGrid').innerHTML = battlePickList.map(function (m, i) {
      var r = rareOf(m);
      var type = battleType(m);
      var h = HANDS[favHandIdx(m)];
      return '<button class="bp-cell' + (m.trial ? ' trial' : '') + '" type="button" data-i="' + i + '">' +
        (m.trial ? '<span class="bp-trial">おためし</span>' : '') +
        pokeImg(m.id, 'bp-img', false, 140) +
        '<span class="bp-name">' + m.kana + '</span>' +
        '<span class="bp-star r' + r + '">' + starStr(r) + '</span>' +
        '<span class="bp-ico">' + typeIconHtml(type) + ' ' + h.emoji + '</span>' +
        '<span class="bp-stat">こうげき ' + BATTLE_ATK[r] + '</span>' +
        '<span class="bp-stat">HP ' + BATTLE_HP[r] + '</span>' +
        '</button>';
    }).join('');
    $('bpNote').textContent = battlePickList.length > 1
      ? 'つかまえた ポケモンと いっしょに たたかえるよ！'
      : 'クイズで ポケモンを つかまえると、ここで いっしょに たたかえるよ！';
    Array.prototype.forEach.call($('bpGrid').children, function (c) {
      c.addEventListener('click', tapBattlePick);
    });
  }

  function openBattlePick() {
    renderBattlePick();
    showScreen('battlepick');
  }

  function tapBattlePick(e) {
    var el = e.currentTarget;
    var i = parseInt(el.getAttribute('data-i'), 10);
    var m = battlePickList[i];
    if (!m) return;
    Sound.tap();
    openBattleMode(m);
  }

  /* ➕ どっちの バトル？ を えらぶ */
  var modePickMon = null;
  function openBattleMode(m) {
    modePickMon = m || null;
    $('battleMode').hidden = false;
    Speech.stop();
  }
  function closeBattleMode() {
    $('battleMode').hidden = true;
  }
  function startPickedBattle(mode) {
    var m = modePickMon;
    closeBattleMode();
    if (!m) return;
    startBattle(m, mode);
  }

  function finish() {
    if (run && run.mode === 'mm') { mmFinish(); return; }
    if (run && run.mode === 'battle') { battleFinish(); return; }
    var n = run.correct;
    showScreen('result');
    $('resultDiff').hidden = true;

    if (n === 5) $('resultTitle').textContent = 'パーフェクト！ 🎉';
    else if (n === 4) $('resultTitle').textContent = 'すごい！ あと ちょっと！';
    else if (n === 3) $('resultTitle').textContent = 'がんばったね！';
    else $('resultTitle').textContent = 'よく がんばったね！';

    var stars = '';
    for (var i = 0; i < 5; i++) stars += run.results[i] ? '⭐' : '☆';
    $('resultStars').textContent = stars;

    var newCount = run.caught.length;
    var head = (run.mode === 'add') ? 'たしざん ' : '';
    var line = head + n + 'もん せいかい！ ';
    line += newCount > 0 ? ('ポケモンが ' + newCount + 'ひき ふえたよ！') : 'つぎは きっと ゲットできるよ！';
    if (n === 5) line = head + '5もん ぜんぶ せいかい！ ポケモンが ' + newCount + 'ひき ふえたよ！';
    $('resultLine').textContent = line;
    var againSmall = document.querySelector('#againBtn small');
    if (againSmall) againSmall.textContent = 'あたらしい 10もんに ちょうせん！';

    $('resultMons').innerHTML = run.caught.map(function (id) {
      var m = byId(id);
      return m ? '<div class="m">' + pokeImg(id, 'res-poke', true) + '<span class="rn">' + m.kana + '<small>（' + m.name + '）</small></span></div>' : '';
    }).join('');

    if (n === 5) confetti();
    updateHomes();
  }

  function confetti() {
    var box = document.createElement('div');
    box.className = 'confetti';
    var chars = ['🎉', '⭐', '✨', '🎊', '💫'];
    for (var i = 0; i < 26; i++) {
      var sp = document.createElement('span');
      sp.textContent = chars[i % chars.length];
      sp.style.left = Math.random() * 100 + '%';
      sp.style.animationDuration = (2.2 + Math.random() * 1.6) + 's';
      sp.style.animationDelay = (Math.random() * 0.9) + 's';
      sp.style.fontSize = (16 + Math.random() * 16) + 'px';
      box.appendChild(sp);
    }
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 4600);
  }

  /* =========================================================
     ずかん
     ========================================================= */
  function renderDex() {
    var count = gotCount();
    $('dexCount').textContent = count + ' / ' + POKEMON.length + ' ひき';
    $('dexBar').style.width = (count / POKEMON.length * 100) + '%';
    $('dexComplete').classList.toggle('show', count >= POKEMON.length);

    $('dexGrid').innerHTML = POKEMON.map(function (m) {
      var has = !!dex.got[String(m.id)];
      return '<button class="dex-cell" type="button" data-id="' + m.id + '" aria-label="' + (has ? m.name : 'まだ いない ポケモン') + '">' +
        (has
          ? pokeImg(m.id, 'dex-img', false, 120)
          : '<img class="dex-img unk" src="' + PLACEHOLDER + '" alt="" width="120" height="120"><span class="qm">？</span>') +
        (has
          ? '<span class="nm">' + m.kana + '</span><span class="nm2">（' + m.name + '）</span><span class="dex-rare rr' + rareOf(m) + '">' + starStr(rareOf(m)) + '</span>'
          : '<span class="nm">？？？</span>') +
        '</button>';
    }).join('');

    Array.prototype.forEach.call($('dexGrid').children, function (cell) {
      cell.addEventListener('click', function () {
        var id = parseInt(cell.getAttribute('data-id'), 10);
        if (dex.got[String(id)]) openSheet(id);
        else Sound.nope();
      });
    });
  }

  var sheetId = null;
  function openSheet(id) {
    var m = byId(id);
    if (!m) return;
    sheetId = id;
    $('sheetMon').innerHTML = pokeImg(id, 'sheet-img', true);
    $('sheetName').innerHTML = nameHtml(m);
    $('sheetRare').innerHTML = rarityBadge(m);
    $('sheetType').innerHTML = typeChips(m.types);
    $('sheetComment').textContent = m.comment;
    $('sheetBackdrop').hidden = false;
    Sound.cry(POKEMON.indexOf(m));
  }
  function closeSheet() {
    $('sheetBackdrop').hidden = true;
    sheetId = null;
  }

  /* =========================================================
     おと ボタン
     ========================================================= */
  function renderSoundBtn() {
    var on = Sound.isOn();
    var b = $('soundBtn');
    b.textContent = on ? '🔊 おと オン' : '🔇 おと オフ';
    b.classList.toggle('off', !on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  /* =========================================================
     イベント
     ========================================================= */
  function nav(id, fn) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('click', function () {
      Sound.tap();
      fn();
    });
  }

  nav('playBtn', startAdventure);
  nav('addBtn', function () { showScreen('adddiff'); });
  nav('addBack', function () { showScreen('home'); });
  nav('addEasy', function () { startAddition(1); });
  nav('addHard', function () { startAddition(2); });
  nav('mmBtn', function () { showScreen('mmdiff'); });
  nav('mmBack', function () { showScreen('home'); });
  nav('diffEasy', function () { startMM(1); });
  nav('diffNormal', function () { startMM(2); });
  nav('diffHard', function () { startMM(3); });
  nav('mmMaru', function () { mmAnswer(true); });
  nav('mmBatsu', function () { mmAnswer(false); });
  nav('mmNext', function () { goNext(); });
  nav('mmQuit', function () {
    run = null;
    clearCatchTimers();
    $('catchOverlay').classList.remove('show');
    $('catchOverlay').setAttribute('aria-hidden', 'true');
    showScreen('home');
  });
  nav('timeSetBtn', function () {
    if (!$('timeSheet')) return;
    $('timeSheet').hidden = false;
    renderTimeOpts();
  });
  nav('timeClose', function () { if ($('timeSheet')) $('timeSheet').hidden = true; });
  if ($('timeOpts')) Array.prototype.forEach.call($('timeOpts').children, function (b) {
    b.addEventListener('click', function () {
      Sound.tap();
      setTimeLimit(parseInt(b.getAttribute('data-min'), 10));
    });
  });
  nav('unlockBtn', function () {
    if (!$('unlockBox')) return;
    if (dayLocked()) { showSleep(); return; }
    $('unlockBox').hidden = false;
    newUnlockQuestion();
  });
  nav('unlockOk', function () { tryUnlock(); });
  if ($('unlockInput')) $('unlockInput').addEventListener('keydown', function (e) {
    if (e && e.key === 'Enter') tryUnlock();
  });
  nav('againBtn', function () {
    if (lastMode === 'mm') startMM(lastDiff);
    else if (lastMode === 'add') startAddition(lastAddLevel);
    else startAdventure();
  });
  nav('quizSpeak', function () { if (run && run.list) speakQuestion(run.list[run.i]); });
  nav('quizSpeakAll', speakQuestionAll);
  nav('mmSpeak', function () { Speech.say(speakable('この ポケモン、ほんものかな？')); });
  nav('mmSpeakAll', function () {
    Speech.sayAll([
      speakable('この ポケモン、ほんものかな？'),
      'ほんものなら いちばん、マル。どこか ちがうなら にばん、バツ。'
    ]);
  });
  nav('mmMaruSpeak', function () { Speech.say(speakable('マル。ほんもの！')); });
  nav('mmBatsuSpeak', function () { Speech.say(speakable('バツ。なんか おかしい！')); });
  nav('getSpeak', function () {
    if (lastCardMon) Speech.say(lastCardMon.kana + '。' + lastCardMon.comment);
  });
  nav('dexBtn', function () { showScreen('dex'); });
  nav('resultDexBtn', function () { showScreen('dex'); });
  nav('homeBtn', function () { showScreen('home'); });
  nav('quitBtn', function () {
    run = null;
    clearCatchTimers();
    $('catchOverlay').classList.remove('show');
    $('catchOverlay').setAttribute('aria-hidden', 'true');
    showScreen('home');
  });
  nav('grassQuit', function () {
    run = null;
    clearCatchTimers();
    showScreen('home');
  });
  nav('dexBack', function () { showScreen('home'); });
  nav('sheetClose', closeSheet);
  nav('sheetCry', function () {
    if (!sheetId) return;
    var m = byId(sheetId);
    if (m) Sound.cry(POKEMON.indexOf(m));
  });
  nav('sheetSpeak', function () {
    if (!sheetId) return;
    var m = byId(sheetId);
    if (m) Speech.say(m.kana + '。' + m.comment);
  });
  nav('fbNext', goNext);
  nav('getNext', closeThrowAndAdvance);
  nav('throwBtn', doThrow);

  /* ⚔️ じゃんけん／➕ たしざん バトル */
  nav('battleBtn', openBattlePick);
  nav('bpBack', function () { showScreen('home'); });
  nav('bpModeRps', function () { startPickedBattle('rps'); });
  nav('bpModeMath', function () { startPickedBattle('math'); });
  nav('bpModeClose', closeBattleMode);
  nav('bpModeSpeak', function () {
    Speech.say(speakable('どっちの バトルにする？ じゃんけん バトルか、たしざん バトルだよ。'));
  });
  nav('btQSpeak', function () {
    if (!battle || !battle.math) return;
    var q = battle.math;
    var s = kanaNum(q.a) + ' たす ' + kanaNum(q.b) + ' は いくつ？';
    if (battle.hint !== null) s += ' こたえは ' + kanaNum(q.ans) + ' だよ。';
    Speech.say(speakable(s));
  });
  nav('btRock', function () { battlePlay(0); });
  nav('btScissors', function () { battlePlay(1); });
  nav('btPaper', function () { battlePlay(2); });
  nav('btQuit', function () {
    clearBtTimers();
    btToken++;
    battle = null;
    run = null;
    showScreen('home');
  });
  nav('btSpeak', function () {
    if (battle && battle.speech) Speech.say(speakable(battle.speech));
  });
  /* ポケモン えらびの みだし を よむ */
  nav('bpSpeak', function () {
    Speech.say(speakable('いっしょに たたかう ポケモンは だれにする？'));
  });
  /* けっか ボタンの 🗣️（ボタンの ことばを よむ） */
  nav('btCatchSpeak', function () {
    if (battle) Speech.say(speakable('たおした ' + battle.foe.kana + ' を つかまえる！'));
  });
  nav('btNextSpeak', function () { Speech.say(speakable('くさむらを えらぶ！')); });
  nav('btRetrySpeak', function () { Speech.say(speakable('もう いっかい！')); });
  nav('btChangeSpeak', function () { Speech.say(speakable('ポケモンを かえる')); });
  nav('brSpeak', function () {
    var head = speakClean($('brTitle').textContent).replace(/[！!。、]+$/, '');
    var line = speakClean($('brLine').textContent);
    Speech.say(speakable(head + '。' + line));
  });
  nav('btCatchFoe', battleCatchFoe);
  nav('btNext', battleToGrass);
  nav('btRetry', battleRetry);
  nav('btChange', function () {
    clearBtTimers();
    btToken++;
    battle = null;
    run = null;
    openBattlePick();
  });
  nav('brAgain', function () {
    if (battle && battle.me) startBattle(battle.me, battle.mode);
    else openBattlePick();
  });
  nav('brChange', function () {
    battle = null;
    run = null;
    openBattlePick();
  });
  nav('brHome', function () {
    clearBtTimers();
    battle = null;
    run = null;
    showScreen('home');
  });

  if ($('soundBtn')) $('soundBtn').addEventListener('click', function () {
    Sound.setOn(!Sound.isOn());
    renderSoundBtn();
  });

  if ($('sheetBackdrop')) $('sheetBackdrop').addEventListener('click', function (e) {
    if (e.target === $('sheetBackdrop')) closeSheet();
  });

  document.addEventListener('pointerdown', function () { Sound.unlock(); }, { once: true, passive: true });

  document.addEventListener('keydown', function (e) {
    if (!run || !$('screen-quiz').classList.contains('show')) return;
    if (/^[1-3]$/.test(e.key) && !run.answered) {
      answer(parseInt(e.key, 10) - 1);
    }
  });

  /* =========================================================
     スタート
     ========================================================= */
  if ($('soundBtn')) renderSoundBtn();
  hideSpeakIfNone();
  loadTime();
  renderTime();
  if (timeState.locked || (timeState.end && Date.now() >= timeState.end)) showSleep();
  if (typeof setInterval === 'function') {
    try { setInterval(tickTime, 1000); } catch (e) {}
  }
  if ($('dexCountHome')) updateHomes();
  if ($('homeMascots')) renderHomeMascots();
  if ($('ballGauge')) renderGauge();

  /* 動作チェック用（?kidstest=1 の ときだけ） */
  if (location.search.indexOf('kidstest=1') >= 0) {
    window.__kidsTest = {
      run: function () { return run; },
      dex: function () { return dex; },
      POKEMON: POKEMON,
      QUESTIONS: QUESTIONS,
      makeAdditionRun: makeAdditionRun,
      startMM: startMM,
      mmAnswer: mmAnswer,
      mmRender: mmRender,
      MM_A: MM_A,
      MM_VARIANTS: MM_VARIANTS,
      mmCandidates: mmCandidates,
      speakable: speakable,
      choiceSpeech: choiceSpeech,
      speakQuestionAll: speakQuestionAll,
      mmMakeRun: mmMakeRun,
      goNext: goNext,
      balls: function () { return balls; },
      setBalls: function (n) {
        balls = Math.max(0, Math.min(BALL_MAX, parseInt(n, 10) || 0));
        saveBalls();
        renderGauge();
      },
      forceCatch: function (v) { testForceCatch = v; },
      forceMaster: function (v) { testForceMaster = v; },
      forceBall: function (v) { testForceBall = v; },
      setTimeLimit: setTimeLimit,
      tryUnlock: tryUnlock,
      newUnlockQuestion: newUnlockQuestion,
      timeState: function () { return timeState; },
      showSleep: showSleep,
      ballKind: function () { return ballKind; },
      luckyIndex: function () { return luckyIndex; },
      throwPhase: function () { return throwPhase; },
      answer: answer,
      /* ⚔️ じゃんけん バトル */
      startBattle: function (id, mode) {
        var m = (id === 'trial' || id === 25) ? TRIAL_MON : byId(id);
        if (m) startBattle(m, mode);
      },
      battleMath: function () { return battle ? battle.math : null; },
      battleMathPick: battleMathPick,
      battleMathNext: battleMathNext,
      openBattleMode: openBattleMode,
      battleMode: function () { return battle ? battle.mode : null; },
      chosenMon: function () { return chosenMon; },
      battle: function () { return battle; },
      battlePlay: battlePlay,
      battleToGrass: battleToGrass,
      battleCatchFoe: battleCatchFoe,
      battleFinish: battleFinish,
      openBattlePick: openBattlePick,
      battlePickList: function () { return battlePickList; },
      battleSetHp: function (foeHp, myHp) {
        if (!battle) return;
        if (typeof foeHp === 'number') { battle.foeHp = foeHp; setHp('foe', foeHp); }
        if (typeof myHp === 'number') { battle.myHp = myHp; setHp('me', myHp); }
      },
      forceFoeHand: function (h) { testFoeHand = h; },
      battleHint: function () { return battle ? battle.hint : null; },
      maybeBattleHint: maybeBattleHint,
      forceFoeId: function (id) { testFoeId = id; },
      favHandOf: function (mon) { return favHandOf(mon || (battle && battle.me)); },
      typeAdvantage: typeAdvantage,
      openGrass: openGrass,
      showScreen: showScreen,
      currentScreen: function () {
        var el = document.querySelector('.screen.show');
        return el ? el.id.replace('screen-', '') : '';
      }
    };
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
