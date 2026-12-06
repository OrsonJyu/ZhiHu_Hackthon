# 文件库清单

本文件是现状文档，直接改写。文件库是仓库外的一个文件夹，在仓库里以 `library/` 出现，不进 Git。规则见 [项目记忆规范](https://github.com/OrsonJyu/project-standards/blob/main/STANDARD.md) 5.1 节。

- 路径用代码格式写，例如 `library/localfiles/footage/`，不要写成链接：被忽略的文件在 GitHub 上打不开，校验也会报断链。
- `localdata/` 只写类别、数量和用途，不写受访者姓名等敏感信息。

## 文件库在哪

Google Drive / 我的云端硬盘 / Zhihu Hackthon

## localfiles：大文件

| 路径 | 内容 | 来源 / 怎么重新获得 |
|---|---|---|
| `library/localfiles/promo-video/` | 宣传视频的渲染结果和录屏原片（见 [ws-promo-video](workstreams/active/ws-promo-video/README.md)） | 渲染结果用 `outcomes/promo-video/` 里的源文件重新生成；录屏原片是用户录的，只有这一份 |

## localdata：调研数据和敏感资料

| 路径 | 内容 | 来源 | 备份在哪 |
|---|---|---|---|

## 只在文件库里的产出

超过 50 MB、没进仓库 `outcomes/` 的产出。

| 路径 | 内容 |
|---|---|
| `library/outcomes/promo-video/zhixin-film-final.mp4` | 宣传视频定稿（2026-12-07，1920×1080，3 分 29 秒，52 MB）。源文件和剪法在仓库 `outcomes/promo-video/`，见 [ws-promo-video](workstreams/active/ws-promo-video/README.md) |
