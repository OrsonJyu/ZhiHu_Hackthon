# 宣传片开场用到的声音：来源和授权

音效不再用代码合成，改用音效库里的声音。找的顺序是 Pixabay、Freesound、Mixkit、Kenney，界面上的声音（点击、勾选、弹出）先用 Kenney。这次 Pixabay 和 Kenney 就找齐了，没用到 Freesound 和 Mixkit。

文件放在文件库 `library/localfiles/promo-video/sfx-src/`，不进仓库（Pixabay 的授权不许把原文件单独再分发）。要重做就按下面的链接重新下载，文件名照表里写。哪种音效用哪个文件、放在哪一刻，写在 `sfx-map.json`，用 `tools/sfx.mjs` 摆到时间线上。

## Pixabay（[Pixabay Content License](https://pixabay.com/service/license-summary/)：可以商用，不用署名，不能把原文件单独分发）

选的时候看点赞数和下载数，再量时长和最响的那一下在哪。

| 用在哪 | 文件 | 名字和作者 | 点赞 / 下载 | 地址 |
|---|---|---|---|---|
| 键盘声（每个字随机挑一下）、删掉 | `pixabay/keyboard-335503.mp3` | Keyboard Typing Sound Effect，DRAGON-STUDIO | 2146 / 41 万 | https://cdn.pixabay.com/audio/2025/05/01/audio_555697663f.mp3 |
| 白色推进来 | `pixabay/whoosh-382724.mp3` | Simple Whoosh，DRAGON-STUDIO | 2628 / 52 万 | https://cdn.pixabay.com/audio/2025/07/30/audio_b3087a581e.mp3 |
| 卡住的那一下（轻的闷响） | `pixabay/thump-105302.mp3` | Thump，freesound_community | 140 / 4 万 | https://cdn.pixabay.com/audio/2022/03/24/audio_422c5c8b40.mp3 |
| 再推过去 | `pixabay/swoosh-383769.mp3` | Swoosh 015，Universfield | 1303 / 22 万 | https://cdn.pixabay.com/audio/2025/08/02/audio_6f4893deae.mp3 |
| 撞到底 | `pixabay/impact-352702.mp3` | Cinematic Impact Hit，Universfield | 987 / 16 万 | https://cdn.pixabay.com/audio/2025/06/02/audio_316d8e1c15.mp3 |
| 鼠标点击（发送、写回答、复制、点要点） | `pixabay/click-290204.mp3` | Mouse click，MatthewVakaliuk73627 | 2777 / 55 万 | https://cdn.pixabay.com/audio/2025/01/20/audio_9afb73ceb5.mp3 |
| 发送（点击之后的一声） | `pixabay/send-638351.mp3` | Message Sent Swoosh，Chisper | 1 / 376（刚上传，名字对得上才选的） | https://cdn.pixabay.com/audio/2026/11/17/audio_e12d5c86f7.mp3 |
| 划线（问），很轻 | `pixabay/highlighter-483867.mp3` | Highlighter on paper SFX，OxidVideos | 31 / 8 千 | https://cdn.pixabay.com/audio/2026/02/12/audio_deba683105.mp3 |
| 划线（答），很轻 | `pixabay/highlighter-483866.mp3` | Highlighter on paper SFX 3，OxidVideos | 17 / 5 千 | https://cdn.pixabay.com/audio/2026/02/12/audio_702207563a.mp3 |
| 界面往上送走 | `pixabay/swoosh-352049.mp3` | Air Swoosh，Universfield | 372 / 5 万 | https://cdn.pixabay.com/audio/2025/05/30/audio_6f836d4160.mp3 |

## Kenney（[CC0](http://creativecommons.org/publicdomain/zero/1.0/)，随便用）

两个包：[Interface Sounds](https://kenney.nl/assets/interface-sounds)（解压到 `kenney/interface-sounds/`）和 [UI Audio](https://kenney.nl/assets/ui-audio)（解压到 `kenney/ui-audio/`）。

| 用在哪 | 文件 |
|---|---|
| 状态换一行 | `interface-sounds/Audio/tick_004.ogg` |
| 零件落下 | `interface-sounds/Audio/drop_004.ogg` |

## 代码合成的

划线和点要点的那一声琴音是 `tools/sfx.mjs` 里合成的（用户听了两版，说这个好听，留着）。音高按曲子的调（C）走：划线三对一对比一对高，点要点五下一下比一下高。

## 曲子

Google Flow Music 生成的《Product Reveal (Piano-Led)》，剪法在 `score-v5.json`，授权和生成记录见 [配乐单](music-brief.md) 第 8 节。
