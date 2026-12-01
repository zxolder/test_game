# 契獸邊境（開發中）

HD-2D 風格的探索＋營地建設＋契獸養成＋場景內自動戰鬥遊戲。畫面全部由程式即時生成（three.js 體素＋程式繪製像素角色）。

## 開發

```bash
npm install
npm run dev          # 本機開發
npm run build        # 型別檢查＋建置到 dist/
npm run build:single # 建成單一 HTML（dist-single/index.html），方便分享預覽
```

## 畫面

- `#bestiary` 圖鑑：比較程式生成的契獸（物種、Lv1–4、個體差異、閃光版）
- `#world` 世界：分區塊無限生成的草原與森林、營地小屋、野生契獸

## 程式結構

| 路徑 | 內容 |
| --- | --- |
| `src/core/` | 亂數與雜訊、體素建構器、渲染舞台（天空、光影、景深、光暈） |
| `src/creatures/` | 物種資料（`species.ts`）與體素契獸產生器、動作、屬性特效（`creature.ts`） |
| `src/world/` | 分區塊地形、營地小屋、主角、野生契獸、碰撞 |
| `src/bestiary/` | 圖鑑畫面 |
| `reference/hd2d-prototype.html` | 第一版小場景原型（保留做參考） |
