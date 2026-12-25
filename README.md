# Coastline Drift

[![黄色い車がコースを走るゲーム画面。押すと遊べます](Web/play.gif)](https://yusukeharada.github.io/coastline-drift/)

**[▶ ブラウザで遊ぶ](https://yusukeharada.github.io/coastline-drift/)**（ダウンロードもインストールも不要。読み込みは約13.5MB）

海沿いのコースを12台で3周する、ドリフトが主役のレースゲームです。MacとWindowsの、新しめのChrome、Edge、Safari、Firefoxで遊べます。iPhoneとAndroidでも、リンクを開いて画面を横にすると、指で遊べます。動きが重いときは、自動で画質を下げます。

## 操作

| 操作 | キーボード | ゲームパッド |
|---|---|---|
| スタート | Enter | Start / 下ボタン |
| アクセル / ブレーキ | W / S、↑ / ↓ | 右トリガー / 左トリガー |
| ハンドル | A / D、← / → | 左スティック、十字キー |
| ニトロ | Space | 下ボタン |
| 視点の切り替え | C | 上ボタン |
| 一時停止 | P | Start |
| 最初からやり直す | R | Select |
| 音 / 全画面 | M / F | - |

**ドリフトのコツ**: 時速90km以上でハンドルを切りながら、アクセルを一瞬離します。滑り始めたらアクセルを踏み直し、角度を保ちます。滑っている間にニトロが溜まり、1本以上あれば使えます。

### スマホの操作

| 操作 | 指 |
|---|---|
| ハンドル | 画面の左側を左右になぞる |
| アクセル | 自動 |
| ドリフト | 曲がりながら「ドリフト」ボタン |
| ニトロ / ブレーキ | 右側のボタン |
| 視点、音、やり直し | 右上の一時停止ボタンから |

iPhoneでは、共有メニューの「ホーム画面に追加」から開くと、画面を広く使えます。

## ダウンロードして遊ぶ

ネットにつながない場所でも遊べます。

1. このページの緑色の「**Code**」→「**Download ZIP**」を押します。
2. ZIPを開き（Windowsでは右クリック→「すべて展開」）、中の **`index.html`** をダブルクリックします。

## コードについて

- `Source/CarGame/RaceCore/`: 車の動き、ライバル、コース、エンジン音（C++）
- `Web/`: 画面、操作、表示（JavaScriptと[three.js](https://threejs.org/)、MITライセンス）
- `Assets/`: 車と景色の素材。出典は [Assets/CREDITS.md](Assets/CREDITS.md)

`index.html` は `Web/build.sh` で作り直せます（[Emscripten](https://emscripten.org/)とNode.js 20.11以降が必要です）。
