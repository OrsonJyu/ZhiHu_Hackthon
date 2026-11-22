# ZhiHu_Hackthon

参加「知乎黑客松 S3 · 湾区共创季」的项目仓库。赛事规则、时间线和开放能力见 [docs/HACKATHON.md](docs/HACKATHON.md)。

## 从哪里开始

- 赛事简介：[docs/HACKATHON.md](docs/HACKATHON.md)
- 现状：[PROJECT_STATUS.md](PROJECT_STATUS.md)
- 决定：[docs/DECISIONS.md](docs/DECISIONS.md)
- 进行中的任务：[docs/workstreams/active/](docs/workstreams/active/)
- 文件库里有什么：[docs/LIBRARY.md](docs/LIBRARY.md)

## 文件库

`library/` 链接到仓库外的文件库，不进 Git。在这台电脑上第一次使用时指定位置，之后每个新的 checkout 或 worktree 运行 `link` 即可：

```bash
python3 scripts/library.py link --set "<文件库文件夹>"
python3 scripts/library.py link
```

## 检查

```bash
python3 scripts/check_standard.py
```
