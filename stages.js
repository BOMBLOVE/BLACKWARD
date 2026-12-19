// 3-Stage Survival Horror Campaign Definitions + Randomized Item Spawn Candidates
// Symbols:
//   # = wall, . = floor, S = player start, E = exit gate, P = breaker panel,
//   f = candidate fuse spot (randomly selects fusesNeeded each run!),
//   C = master keycard (behind electronic door X), H = hiding locker,
//   D = room door, X = electronic locked door (unlocks on power restore),
//   N = lore note, b = candidate battery spot (randomly selects batteriesCount!),
//   L = flickering ceiling lamp, G = hospital bed/gurney, M = monster spawn
(() => {
  "use strict";

  const STAGES = [
    // =========================================================================
    // STAGE 1: 3F 旧病棟 (21 x 21 — EXPANDED)
    // =========================================================================
    {
      id: 1,
      code: "STAGE 1",
      name: "3F 旧病棟",
      subtitle: "OLD PATIENT WARD",
      fusesNeeded: 2,
      batteriesCount: 5,
      fogColor: 0x010304,
      fogDensity: 0.132,
      ambientColor: 0x10161b,
      ambientIntensity: 0.42,
      lampColor: 0x9abdb2,
      lampBulbHex: 0xb7cfc4,
      poweredLampColor: 0xd9483b,
      poweredBulbHex: 0xff9a8a,
      wallTint: 0xffffff,
      enemyType: "patient09",
      enemyName: "患者09",
      enemyHint: "光と音で追跡 ― 追われたら角で視線を切りロッカーでライトを消せ",
      enemyDeathText: "暗闇の「患者09」に捕まった――",
      enemySpeed: { patrol: 2.15, investigate: 2.8, chase: 3.75 },
      exitLabelBase: "非常用エレベーター",
      directorRoomName: "院長室",
      clearTitle: "STAGE 1 CLEAR",
      clearText: "非常用エレベーターが軋みながら起動し、あなたはさらに暗い地下階（B1）へと降りた……。",
      map: [
        "#####################",
        "#S..#H..N..#..b.#..C#",
        "#.#.#.####.#.##.###X#",
        "#E..#.#Pb#.#..#.#...#",
        "###D#.##D#.#..#.#.###",
        "#N..L......L....L..H#",
        "#.###.####.####.###.#",
        "#.#Gf.#N#..f..#G..#.#",
        "#.#..b...b....#.b.#.#",
        "#.#H..#.#....H#...#.#",
        "#.###.#.#.#####D###.#",
        "#..L..#M#..L....L.N.#",
        "###D#.###.#.#####.###",
        "#f..#..b..#..f..#..b#",
        "#.#.###.###.###.#.#.#",
        "#..H..N.....#...#.H.#",
        "#.#####.###.#.###.#.#",
        "#.#G..#..b..#...#...#",
        "#.#...###D###.#.###.#",
        "#..f..H....L..#..f.G#",
        "#####################",
      ],
      roomLabels: [
        { name: "エントランス", gx: 2, gz: 1 },
        { name: "非常口", gx: 1, gz: 3, alwaysShow: true },
        { name: "配電室", gx: 7.5, gz: 3, alwaysShow: true },
        { name: "院長室", gx: 18.5, gz: 1, alwaysShow: true },
        { name: "西病室", gx: 4, gz: 8 },
        { name: "東病室", gx: 12, gz: 8 },
        { name: "霊安室", gx: 2, gz: 13 },
        { name: "南処置室", gx: 10, gz: 15 },
        { name: "隔離病棟", gx: 17, gz: 19 },
      ],
      plaques: [
        { gx: 8, gz: 4, title: "配電室", sub: "ELECTRICAL ROOM", dz: 0.16 },
        { gx: 19, gz: 2, title: "院長室", sub: "DIRECTOR OFFICE", dz: 0.16 },
        { gx: 3, gz: 12, title: "霊安室", sub: "MORGUE WING", dz: -0.16 },
        { gx: 9, gz: 18, title: "南隔離棟", sub: "ISOLATION WARD", dz: -0.16 },
      ],
      bloodSpots: [
        { gx: 5, gz: 5, size: 1.95, rot: 0.4, ox: 0.1, oz: -0.15 },
        { gx: 7, gz: 8, size: 2.35, rot: 2.1, ox: -0.2, oz: 0.1 },
        { gx: 11, gz: 11, size: 1.85, rot: 1.2, ox: 0.15, oz: 0.2 },
        { gx: 2, gz: 13, size: 2.4, rot: 3.8, ox: -0.1, oz: 0.0 },
        { gx: 9, gz: 15, size: 2.1, rot: 0.9, ox: -0.15, oz: -0.1 },
        { gx: 15, gz: 13, size: 2.0, rot: 3.1, ox: 0.0, oz: 0.1 },
        { gx: 11, gz: 19, size: 2.25, rot: 4.9, ox: 0.1, oz: -0.1 },
      ],
      notes: [
        {
          title: "警備員の引き継ぎメモ",
          body:
            "3F旧病棟の非常用エレベーターは停電と同時に停止した。\n" +
            "脱出するには以下の手順が必要だ：\n\n" +
            "1. 病室や霊安室に散らばる「高圧ヒューズ」を2本回収する\n" +
            "2. 中央北側の「配電室」で非常電源を復旧させる\n" +
            "3. 通電で開く「院長室」からカードキーを取り、西の非常口へ向かえ",
        },
        {
          title: "患者09 観察記録",
          body:
            "停電後、地下から「患者09」が這い上がってきた。\n" +
            "前方の光と走る足音に敏感に反応する。\n\n" +
            "しゃがんで歩けば [C] 足音をほとんど消せる。\n" +
            "もし追われたら角で視線を切り、スチールロッカーに隠れてライトを消せ。",
        },
        {
          title: "看護師の走り書き",
          body:
            "ロッカーの中に隠れても、ライトをつけっぱなしにしていると\n" +
            "隙間から光が漏れて扉をこじ開けられる……！\n\n" +
            "隠れたらすぐライトを消して息を潜めること。\n" +
            "奴が去るのを待てば、必ず別の区画へ移動していく。",
        },
        {
          title: "配電室担当のメモ",
          body:
            "非常電源を起動すると、発電機の大きな音が病棟全体に響き渡る。\n" +
            "間違いなく奴が配電室へ向かってくるはずだ。\n\n" +
            "電源を入れたらすぐ北の廊下へ飛び出し、\n" +
            "近くのロッカーか東の院長室へ逃げ込め。",
        },
        {
          title: "院長の遺言",
          body:
            "カードキーは机の上に置いておく。\n" +
            "エレベーターは一度地下（B1）で停止するよう設定されてしまった。\n\n" +
            "地下の霊安室には……まだ奴の秘密が残っている。\n" +
            "見取り図 [Tab] を確認しながら、生き延びてくれ。",
        },
      ],
    },

    // =========================================================================
    // STAGE 2: B1 地下霊安室・ボイラー棟 (23 x 23 — EXPANDED)
    // =========================================================================
    {
      id: 2,
      code: "STAGE 2",
      name: "B1 地下霊安室",
      subtitle: "SUB-BASEMENT MORGUE & BOILER",
      fusesNeeded: 3,
      batteriesCount: 6,
      fogColor: 0x050101,
      fogDensity: 0.138,
      ambientColor: 0x1a0e0e,
      ambientIntensity: 0.44,
      lampColor: 0xc94a3c,
      lampBulbHex: 0xff8c7a,
      poweredLampColor: 0xd9a043,
      poweredBulbHex: 0xffd28a,
      wallTint: 0xd8c8c4,
      enemyType: "watcher",
      enemyName: "執刀医「GRAFTED SURGEON」",
      enemyHint: "ライトで照らし見ている間は静止 ― 目を離すと猛スピードで迫る！",
      enemyDeathText: "目を離した一瞬で「執刀医（GRAFTED SURGEON）」に切り裂かれた――",
      enemySpeed: { patrol: 2.4, investigate: 4.4, chase: 6.4 },
      exitLabelBase: "地下非常階段",
      directorRoomName: "地下保安室",
      clearTitle: "STAGE 2 CLEAR",
      clearText: "地下非常階段の重い鉄扉を押し開け、あなたは1階正面ロビーへ這い上がった。\n――外の嵐の音が聞こえる。あと少しで脱出できる！",
      map: [
        "#######################",
        "#S..#..N..#f.G#..b.#.C#",
        "#.#.#.###.#.#.#.##.##X#",
        "#E..#.#b#.#.#...#..#..#",
        "###D#.#.#.#.###D#.##..#",
        "#N..L...L....L....L..H#",
        "#.###.###.###.###.###.#",
        "#.#f..#P#..b#.f.#...#.#",
        "#.#.G.#D#.G.#.b.#.G.#.#",
        "#.#H..#.#..H#.N.#..H#.#",
        "#.###.#.#.###.###.###.#",
        "#..L...M...L..L....L..#",
        "###D#.###.#.###D###.###",
        "#f..#..b..#...#..f#...#",
        "#.#.#.###.#.#.#.#.#.#.#",
        "#.#H..#N#..b#H#.#.#H#.#",
        "#.#.###.###.#.#.#.#.#.#",
        "#..f....L....b..L...b.#",
        "#.###.#####.###.#####.#",
        "#.#G..#...#..f#.#...#.#",
        "#.#...##D##...#.#.G.#.#",
        "#..b..H....L..#..f..b.#",
        "#######################",
      ],
      roomLabels: [
        { name: "地下昇降口", gx: 2, gz: 1 },
        { name: "非常階段", gx: 1, gz: 3, alwaysShow: true },
        { name: "ボイラー室", gx: 7, gz: 7, alwaysShow: true },
        { name: "地下保安室", gx: 21, gz: 1, alwaysShow: true },
        { name: "解剖室", gx: 4, gz: 8 },
        { name: "冷凍安置室", gx: 10, gz: 8 },
        { name: "焼却炉前", gx: 2, gz: 14 },
        { name: "地下倉庫", gx: 15, gz: 14 },
        { name: "最深部霊安室", gx: 11, gz: 21 },
      ],
      plaques: [
        { gx: 7, gz: 8, title: "ボイラー配電盤", sub: "BOILER GENERATOR", dz: 0.16 },
        { gx: 21, gz: 2, title: "地下保安室", sub: "SECURITY OFFICE", dz: 0.16 },
        { gx: 3, gz: 12, title: "焼却炉区画", sub: "INCINERATOR", dz: -0.16 },
        { gx: 8, gz: 20, title: "深部安置室", sub: "DEEP MORGUE", dz: -0.16 },
      ],
      bloodSpots: [
        { gx: 4, gz: 5, size: 2.2, rot: 1.1, ox: 0.0, oz: 0.1 },
        { gx: 7, gz: 9, size: 2.5, rot: 2.8, ox: 0.15, oz: -0.1 },
        { gx: 13, gz: 11, size: 2.1, rot: 0.3, ox: -0.1, oz: 0.2 },
        { gx: 2, gz: 13, size: 2.3, rot: 4.1, ox: 0.1, oz: -0.1 },
        { gx: 8, gz: 17, size: 2.4, rot: 5.2, ox: 0.0, oz: 0.0 },
        { gx: 15, gz: 15, size: 1.85, rot: 1.9, ox: -0.15, oz: 0.1 },
        { gx: 19, gz: 17, size: 2.15, rot: 3.4, ox: 0.0, oz: 0.0 },
        { gx: 11, gz: 21, size: 2.45, rot: 0.8, ox: -0.1, oz: 0.1 },
      ],
      notes: [
        {
          title: "地下ボイラー室 日誌",
          body:
            "地下階（B1）の非常階段ロックを解除するには、\n" +
            "中央のボイラー配電盤に「高圧ヒューズが3本」必要だ。\n\n" +
            "ヒューズは解剖室・焼却炉・北東区画などの医療ワゴンに保管されている。\n" +
            "赤い非常灯の下は視界が悪い――電池切れに気をつけろ。",
        },
        {
          title: "解剖医の記録（被験体14）",
          body:
            "地下霊安室に封じられていたのは患者09ではない――「被験体14」だ。\n" +
            "奴は強い光と視線を向けられている間、石像のように完全に静止する。\n\n" +
            "だが絶対に目を離すな。背を向けたり懐中電灯を消した瞬間、\n" +
            "人間離れした速度で一気に距離を詰めてくる！",
        },
        {
          title: "保安員のメモ",
          body:
            "ボイラー発電機を再起動すれば、北東の「地下保安室」の電子ロックが開く。\n" +
            "非常階段のカードキーは机の上に置いたままだ。\n\n" +
            "地下は通路が入り組んでいる。ロッカーの位置を [Tab] の見取り図で\n" +
            "常に頭に入れながら動け。",
        },
        {
          title: "焼け焦げた紙片",
          body:
            "【被験体14 対処法】\n" +
            "・見つけたらライトで照らし続けながら後ろ歩き（Sキー）で後退しろ\n" +
            "・扉を閉めて視線を断つ、または見られていない時にロッカーへ隠れろ\n" +
            "・乾電池が切れて光が消えたら終わりだ。電池はこまめに拾え！",
        },
      ],
    },

    // =========================================================================
    // STAGE 3: 1F 正面エントランス・封鎖ロビー (25 x 25 — GRAND FINALE)
    // =========================================================================
    {
      id: 3,
      code: "STAGE 3",
      name: "1F 正面ロビー",
      subtitle: "GROUND FLOOR LOCKDOWN",
      fusesNeeded: 3,
      batteriesCount: 7,
      fogColor: 0x010206,
      fogDensity: 0.136,
      ambientColor: 0x0d1420,
      ambientIntensity: 0.44,
      lampColor: 0x7aa4cc,
      lampBulbHex: 0xaad4ff,
      poweredLampColor: 0x4fd98b,
      poweredBulbHex: 0x99ffcc,
      wallTint: 0xd0d8e0,
      enemyType: "blind",
      enemyName: "被験体00「盲目の狩人」",
      enemyHint: "光には反応しないが音に超敏感 ― しゃがみ歩き [C] で静かにやり過ごせ！",
      enemyDeathText: "足音を聞きつけた「被験体00（盲目の狩人）」に引き裂かれた――",
      enemySpeed: { patrol: 2.25, investigate: 3.7, chase: 4.65 },
      exitLabelBase: "正面玄関シャッター",
      directorRoomName: "1F 守衛室",
      clearTitle: "ESCAPED",
      clearText: "正面玄関の重い防火シャッターが轟音とともに上がり、冷たい夜気と雨粒が頬を打った。\nあなたは封鎖病棟09から完全に生還した――。",
      map: [
        "#########################",
        "#S..#..N..#f.G#...#..b#C#",
        "#.#.#.###.#.#.#.#.#.#.#X#",
        "#E..#.#b#.#.#...#...#...#",
        "###D#.#.#.#.###D###.###.#",
        "#N..L...L....L....L...H.#",
        "#.###.#########.###.###.#",
        "#.#f..#.P.#...#..f#...#.#",
        "#.#.G.#...#.b.#.G.#.b.#.#",
        "#.#H..##D##...#..H#...#.#",
        "#.###.#...###.#.###.###.#",
        "#..L..#.M..L..#..L....L.#",
        "###D#.###.###.#.###.###.#",
        "#f..#..b..#N#..b..#..f#.#",
        "#.#.#.###.#.#.###.#.#.#.#",
        "#.#H..#...#...#..H#.#H#.#",
        "#.#.###.#####.###.#.#.#.#",
        "#..b..L...N...L..f#..b..#",
        "#.###.#.#####.#.###.###.#",
        "#f.G..#..b..H.#...#...#.#",
        "#.###.###.###.###.#.#.#.#",
        "#.#...#...#...#..b#.#G#.#",
        "#.#.###.#.#.###.###.#.#.#",
        "#..b..H.L...f...L...H.N.#",
        "#########################",
      ],
      roomLabels: [
        { name: "階段ホール", gx: 2, gz: 1 },
        { name: "正面玄関", gx: 1, gz: 3, alwaysShow: true },
        { name: "中央配電室", gx: 8, gz: 8, alwaysShow: true },
        { name: "1F 守衛室", gx: 23, gz: 1, alwaysShow: true },
        { name: "ICU 西棟", gx: 4, gz: 8 },
        { name: "薬局・処置", gx: 16, gz: 8 },
        { name: "中央ロビー", gx: 10, gz: 11 },
        { name: "南待機室", gx: 10, gz: 17 },
        { name: "東受付ホール", gx: 21, gz: 17 },
        { name: "南エントランス", gx: 12, gz: 23 },
      ],
      plaques: [
        { gx: 8, gz: 9, title: "中央配電室", sub: "MAIN LOBBY POWER", dz: 0.16 },
        { gx: 23, gz: 2, title: "1F 守衛室", sub: "GUARD STATION", dz: 0.16 },
        { gx: 3, gz: 12, title: "西待合室", sub: "WEST WAITING", dz: -0.16 },
      ],
      bloodSpots: [
        { gx: 6, gz: 5, size: 2.3, rot: 0.7, ox: 0.0, oz: 0.0 },
        { gx: 10, gz: 11, size: 2.6, rot: 2.3, ox: 0.1, oz: -0.1 },
        { gx: 15, gz: 11, size: 2.1, rot: 3.9, ox: -0.1, oz: 0.1 },
        { gx: 2, gz: 13, size: 2.2, rot: 1.4, ox: 0.15, oz: 0.0 },
        { gx: 10, gz: 17, size: 2.4, rot: 4.8, ox: 0.0, oz: 0.0 },
        { gx: 21, gz: 17, size: 2.2, rot: 5.5, ox: -0.1, oz: -0.1 },
        { gx: 12, gz: 23, size: 2.5, rot: 2.1, ox: 0.0, oz: 0.0 },
      ],
      notes: [
        {
          title: "封鎖命令書（最終通達）",
          body:
            "1階正面玄関の防火シャッターを強制開放するには、\n" +
            "中央配電盤に「高圧ヒューズ3本」を装填し主電源を復旧させた後、\n" +
            "北東「1F 守衛室」のマスターカードキーが必要となる。\n\n" +
            "これが外へ出る最後の関門だ。",
        },
        {
          title: "最後の当直メモ（被験体00）",
          body:
            "1階ロビーを徘徊する「被験体00」は、血まみれの包帯で両目を覆われている。\n" +
            "視力は完全に失われており、懐中電灯の光には一切反応しない。\n\n" +
            "その代わり聴覚が異常に発達している。\n" +
            "走る足音・通常歩行・扉の開閉音を立てた瞬間、猛スピードで突進してくる！",
        },
        {
          title: "破れた避難経路図",
          body:
            "主電源を入れると、正面玄関のEXITランプが赤く点灯する。\n" +
            "そのまま北東の守衛室へ走り、カードキーを奪って西の正面玄関へ戻れ。\n\n" +
            "扉を閉めながら逃げれば、必ず間に合う。",
        },
        {
          title: "見覚えのない走り書き",
          body:
            "「逃がさない」\n" +
            "「ここはもう、お前の病室だ」\n\n" +
            "――後ろを振り返るな。正面玄関へ走れ！",
        },
        {
          title: "封鎖病棟09 報告書（最終頁）",
          body:
            "【被験体00 対処法】\n" +
            "・ライトは点けたままで構わない！ただし必ず「しゃがみ歩き [C]」で動け\n" +
            "・音を立てて咆哮が聞こえたら、すぐ逆方向へ逃げてしゃがみ息を潜めろ\n\n" +
            "すべてのヒューズとカードキーを揃え、生きたまま外へ出ろ。",
        },
      ],
    },
  ];

  window.HORROR_STAGES = STAGES;
})();
