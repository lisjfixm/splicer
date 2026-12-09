# 神剪手 SPLICER — 即時剪輯動作肉鴿

你不是在打架，你是在「即時剪輯」一場失控的動作片。
手上只有一把膠片剪刀，把現實當時間軸來剪：刪掉敵人開槍的一秒、複製貼上爆炸、把上一幕的車拖進這一幕撞飛 Boss。

## 技術棧

- React 19 + TypeScript + Vite 8
- Three.js 0.187（3D 場景分層、PBR 材質、Canvas 貼圖、場景釋放）
- Tailwind CSS 4
- 純函式遊戲邏輯 + `node:test` 測試
- 程序化 Web Audio（後續接入）

## 目錄結構

```
src/
├── game/                 # 純邏輯：型別、GDD 數值常數、目錄、戰鬥模擬、測試
│   ├── constants.ts      # 玩家/能力/音效球/連擊/熱度/難度常數（對照 GDD §2.4/§4/§5/§6.3）
│   ├── catalog.ts        # 第一幕敵人配置、場景道具、插件池
│   ├── types.ts          # GameState / PlayerState / EnemyState / OrbDrop ...
│   ├── simulation.ts     # 生成、傷害公式、連擊、熱度、抓取、存讀檔守門
│   └── simulation.test.ts # 純函式測試
├── three/                # 3D 層
│   ├── stage.ts          # 舞台控制器：渲染、相機、光影、掛載與釋放
│   ├── alleyScene.ts     # 1-1 後巷場景（§9.2）
│   ├── actors.ts         # 玩家與假人占位模型
│   ├── venueKit.ts       # 共用 PBR 材質/貼圖/幾何 helper
│   └── disposeUtils.ts   # 幾何/材質/貼圖/InstancedMesh 釋放
├── components/
│   └── Hud.tsx           # HP / Reel / 熱度 / 連擊 / 音效球槽
└── App.tsx
```

## 開發

```bash
npm install
npm run dev      # 本地開發
npm run lint     # tsc 型別檢查
npm test         # 遊戲層測試
npm run build    # 生產構建
npm run preview  # 預覽構建產物
```

## 目前進度（第一幕垂直切片）

- 1-1《開鏡拜神後巷》3D 場景：拜神桌、發泡膠乳豬、標位膠帶、聚光燈架、灑水架、鐵閘、霓虹、油桶摺凳、雨夜薄霧。
- game 層：玩家/敵人狀態、傷害公式、材質反應、連擊評級、熱度等級、音效球抓取、存讀檔守門。
- HUD：HP / Reel / 票房熱度 / 連擊 / 音效球槽。

### 漸進項（後續疊加）

- 玩家移動/衝刺/普攻與五大剪輯能力的即時操作接線（跳剪、影分身、畫中畫、音畫不同步、抽格）。
- 敵人 AI 行為、音效球掉落與投放互動、Web Audio 程序化擬音與動態配樂。
- 1-2 至 1-6 場景、插件構築、龍哥 Boss。

## 數值來源

《神剪手》GDD v3.0（整合定稿）：§2.4 全域常數、§4 戰鬥系統、§5 聲畫分離、§6.3 票房熱度、§9 第一幕拆解、§9.10 敵人圖鑑。
