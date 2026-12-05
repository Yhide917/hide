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
    { id:959, name:'デカヌチャン', kana:'でかぬちゃん', types:['フェアリー','はがね'], rare:3, comment:'おおきな ハンマーを ふりまわす ちからもち' }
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
    { cat:'なぞなぞ', q:'こおりの ポケモンを さわると どんな かんじ？', choices:['つめたい','あつい','ふわふわ'], ans:0, exp:'こおりは つめたいね。ひやっと するよ。' }
  ];

  var CAT_EMOJI = { 'かず':'🔢', 'いろ':'🎨', 'かたち':'🔺', 'ことば':'✏️', 'とけい':'🕒', 'くらべっこ':'📏', 'ポケモン':'🖼️', 'タイプ':'⚡', 'なぞなぞ':'❓', 'たしざん':'➕' };

  /* =====================================================
     たしざん（5〜6さいむけ）
     こたえが 2〜10 の 1けた＋1けたを 5もん
     ===================================================== */
  var ADD_ITEMS = ['ball', 'star', 'berry', 'candy', 'mon'];

  function dayNumber() {
    var d = new Date();
    return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  }

  function addChoices(ans, a, b) {
    var set = [ans];
    var avoid = {};
    avoid[a] = true; avoid[b] = true; /* 3±2 の 「3」「2」を まちがいの こたえに しない */
    var deltas = shuffle([-1, 1, -2, 2, -3, 3]);
    for (var i = 0; i < deltas.length && set.length < 3; i++) {
      var v = ans + deltas[i];
      if (v >= 1 && v <= 12 && set.indexOf(v) < 0 && !avoid[v]) set.push(v);
    }
    var extra = 1;
    while (set.length < 3) {
      if (set.indexOf(extra) < 0 && !avoid[extra]) set.push(extra);
      extra++;
    }
    return shuffle(set).map(function (n) { return String(n); });
  }

  function makeAdditionRun() {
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
      nope: function () { tone(340, 0, 0.1, 'triangle', 0.06); }
    };
  })();

  /* =========================================================
     ちいさな どうぐ
     ========================================================= */
  function $(id) { return document.getElementById(id); }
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
  function rareOf(m) { return Math.max(1, Math.min(4, m.rare || 1)); }
  function starStr(n) { var s = ''; for (var i = 0; i < n; i++) s += '★'; return s; }
  function rarityText(m) { return starStr(rareOf(m)) + ' ' + RARITY_LABEL[rareOf(m)]; }
  function rarityBadge(m, cls) {
    var r = rareOf(m);
    return '<span class="rarity r' + r + (cls ? ' ' + cls : '') + '">' + rarityText(m) + '</span>';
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
  var screens = ['home', 'quiz', 'grass', 'result', 'dex'];
  function showScreen(name) {
    screens.forEach(function (n) {
      var el = $('screen-' + n);
      if (el) el.classList.toggle('show', n === name);
    });
    window.scrollTo(0, 0);
    if (name === 'home') {
      renderHomeMascots();
      updateHomes();
    }
    if (name === 'dex') renderDex();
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

  function startAddition() {
    lastMode = 'add';
    run = { mode: 'add', list: makeAdditionRun(), i: 0, answered: false, correct: 0, results: [], caught: [] };
    showScreen('quiz');
    renderQuestion();
  }

  function renderQuestion() {
    if (!run) return;
    window.scrollTo(0, 0);
    var q = run.list[run.i];
    $('cat').textContent = (CAT_EMOJI[q.cat] || '') + ' ' + q.cat;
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
      var label = (typeof c === 'string') ? c : c.t;
      var dot = (typeof c === 'object' && c.c) ? '<span class="dotc" style="background:' + c.c + '"></span>' : '';
      return '<button class="choice" type="button" data-i="' + i + '">' +
        '<span class="num">' + (i + 1) + '</span>' +
        '<span class="label">' + label + '</span>' + dot +
        '</button>';
    }).join('');

    Array.prototype.forEach.call(cbox.children, function (btn) {
      btn.addEventListener('click', function () {
        answer(parseInt(btn.getAttribute('data-i'), 10));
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
    Array.prototype.forEach.call(cbox.children, function (btn, i) {
      if (i === q.ans) btn.classList.add('correct');
      else if (i === idx) btn.classList.add('wrong');
      else btn.classList.add('dim');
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
      var rl = (typeof right === 'string') ? right : right.t;
      var prefix = (q.exp.indexOf(rl) >= 0) ? '' : 'こたえは「' + rl + '」。';
      $('fbExp').textContent = prefix + q.exp;
      nextBtn.style.display = 'block';
      nextBtn.textContent = (run.i >= 4) ? 'けっかを みる →' : 'つぎへ →';
      setTimeout(function () {
        try { fb.scrollIntoView({ behavior: 'smooth', block: 'end' }); } catch (e) {}
      }, 90);
    }
  }

  function pickMonster() {
    var got = Object.keys(dex.got);
    var used = run ? run.caught : [];
    var pool = POKEMON.filter(function (m) {
      return got.indexOf(String(m.id)) < 0 && used.indexOf(m.id) < 0;
    });
    if (!pool.length) {
      pool = POKEMON.filter(function (m) { return used.indexOf(m.id) < 0; });
    }
    if (!pool.length) pool = POKEMON.slice();
    /* レアな ポケモンほど ちょっと 出にくい */
    var total = 0;
    pool.forEach(function (m) { total += (RARITY_WEIGHT[rareOf(m)] || 20); });
    var r = Math.random() * total;
    for (var i = 0; i < pool.length; i++) {
      r -= (RARITY_WEIGHT[rareOf(pool[i])] || 20);
      if (r < 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  /* =========================================================
     くさむら → モンスターボール投げ → ゲット/にげる
     ========================================================= */
  var chosenMon = null;
  var throwPhase = 'idle'; /* idle → bush → ready → throwing → done */
  var testForceCatch = null;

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

  function openGrass() {
    if (!run) return;
    chosenMon = pickMonster();
    throwPhase = 'idle';
    $('grassField').innerHTML = '';
    for (var i = 0; i < 5; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bush';
      b.setAttribute('data-i', String(i));
      b.setAttribute('aria-label', 'くさむら ' + (i + 1));
      b.innerHTML = bushSvg(i);
      b.addEventListener('click', pickBush);
      $('grassField').appendChild(b);
    }
    showScreen('grass');
    preloadPoke(chosenMon.id);
    Sound.encounter();
  }

  function pickBush(e) {
    if (throwPhase !== 'idle') return;
    var el = e.currentTarget;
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
    catchToken++;
    clearCatchTimers();
    $('ball').className = 'ball';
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
    $('throwHead').innerHTML = 'あ！ やせいの <b>' + dispName(mon) + '</b> が とびだした！<br>' + rarityBadge(mon);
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
    catchTimers.push(setTimeout(function () { $('ball').classList.add('shake'); Sound.ballShake(); }, 620));
    catchTimers.push(setTimeout(function () { Sound.ballShake(); }, 1000));
    catchTimers.push(setTimeout(function () { Sound.ballShake(); }, 1380));
    catchTimers.push(setTimeout(function () { resolveThrow(mon); }, 1760));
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
    var rate = CATCH_RATE[rareOf(mon)] || 0.8;
    var caught = (testForceCatch === true) ? true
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
      $('throwHead').innerHTML = '✨ やったー！ ' + dispName(mon) + ' を ゲットした！<br>' + rarityBadge(mon);
    } else {
      $('wild').classList.add('escape');
      $('escapeMark').classList.add('go');
      Sound.escape();
      $('throwHead').innerHTML = '💨 あーっ！ ' + dispName(mon) + ' に にげられちゃった…！<br>つぎは きっと ゲットできるよ！';
    }

    balls = 0;
    saveBalls();
    renderGauge();
    showCard(mon, caught, isNew);
  }

  function showCard(mon, caught, isNew) {
    var card = $('getCard');
    $('catchOverlay').classList.add('carded');
    $('getBadge').textContent = caught ? (isNew ? 'ゲット！' : 'また あえたね！') : 'にげられた…';
    $('getBadge').className = 'get-badge' + (caught && !isNew ? ' same' : '') + (caught ? '' : ' escape');
    $('getType').innerHTML = typeChips(mon.types);
    $('getName').innerHTML = nameHtml(mon);
    $('getComment').textContent = caught ? mon.comment : 'つぎは きっと ゲットできるよ！ もう いちど がんばろうね。';
    $('getDexLine').textContent = (caught && isNew ? 'ずかんに とうろく！ ' : 'ずかんは ') +
      gotCount() + ' / ' + POKEMON.length + ' ひき';
    $('getNext').textContent = (run && run.i >= 4) ? 'けっかを みる →' : 'つぎへ →';
    catchTimers.push(setTimeout(function () { card.classList.add('go'); }, 380));
  }

  function advance() {
    if (!run) return;
    run.i++;
    if (run.i >= 5) finish();
    else {
      showScreen('quiz');
      renderQuestion();
    }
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

  function finish() {
    var n = run.correct;
    showScreen('result');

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
  nav('addBtn', startAddition);
  nav('againBtn', function () {
    if (lastMode === 'add') startAddition();
    else startAdventure();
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
  nav('fbNext', function () {
    if (!run) return;
    if (run.throwReady) {
      run.throwReady = false;
      openGrass();
      return;
    }
    advance();
  });
  nav('getNext', closeThrowAndAdvance);
  nav('throwBtn', doThrow);

  $('soundBtn').addEventListener('click', function () {
    Sound.setOn(!Sound.isOn());
    renderSoundBtn();
  });

  $('sheetBackdrop').addEventListener('click', function (e) {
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
  renderSoundBtn();
  updateHomes();
  renderHomeMascots();
  renderGauge();

  /* 動作チェック用（?kidstest=1 の ときだけ） */
  if (location.search.indexOf('kidstest=1') >= 0) {
    window.__kidsTest = {
      run: function () { return run; },
      dex: function () { return dex; },
      POKEMON: POKEMON,
      QUESTIONS: QUESTIONS,
      makeAdditionRun: makeAdditionRun,
      balls: function () { return balls; },
      setBalls: function (n) {
        balls = Math.max(0, Math.min(BALL_MAX, parseInt(n, 10) || 0));
        saveBalls();
        renderGauge();
      },
      forceCatch: function (v) { testForceCatch = v; },
      throwPhase: function () { return throwPhase; },
      answer: answer
    };
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
})();
