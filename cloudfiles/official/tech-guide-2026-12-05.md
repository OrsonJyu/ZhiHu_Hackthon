<!-- 来源：飞书知识库「知乎黑客松S3- 技术指南」https://rcnmkynuc7as.feishu.cn/wiki/WrJswoU8EiFbkzkzSuWcl9iDnom ，2026-12-05 用 lark-cli docs +fetch 导出，原样保存（导出时被编码的链接已还原），图片和视频只保留占位。 -->

### 一、如何快速开始一个黑客松项目

#### 1.1 环境准备（安装 Zhihu CLI 黑客松版本）

我们为这次黑客松准备的专属 **Zhihu CLI**版本，把下面的指令发送给你的Agent，

你将获得强大的API接入能力和OAuth 接入助手：
```plaintext
请下载最新版本并安装 zhihu-cli skill ，完成初始化配置，我授予网络连接权限
https://developer-cdn.zhihu.com/zhihu-cli/releases/stable/skill/zhihu-cli-skill.zip
```

<image token="TgLbb3CeUosnLPxiuiHcKCUOnBf" width="2044" height="1434" align="center"/>

---

#### 1.2 初始化配置（创建并配置 Access Secret）

根据引导或直接打开 [知乎数据开放平台](https://developer.zhihu.com/profile)页面，创建一条 Access Secret，拼接指令并发送给 Agent 工具。
```plaintext
我的zhihu-cli 秘钥(数据开放平台)如下，请更新配置：{填写你的真实秘钥}
```

<image token="RxCibEWK5oLYNCx6dcVcECiYnCg" width="2604" height="1290" align="center"/>

<image token="NCbXbnGGuopkOexuXpDcXvOXnnh" width="2356" height="1524" align="center"/>

以上两步是准备动作，只需要操作一次。

---

#### 1.3 想法收敛（先聊清楚再动手开发）

<image token="Qe2pbdxQroqNUFxvXo0ca5gcnTg" width="1672" height="941" align="center"/>

如果你只有初步的想法，要解决什么问题，有没有数据支撑，怎么解决，思路还不够清晰，不妨和AI先聊一聊。

把你的想法告诉 Agent，让Ta通过知乎 CLI 调取真实数据——社区在抱怨什么、哪些议题多热、别人做到了哪一步、有没有更好的切入点。

——整理成一份能直接拿来讨论的文档。看着结论调整想法和思路，每问一轮，边界就清楚一点。

几轮之后，模糊的想法会收敛为清晰的方案。

示例 Prompt（黑客松选题灵感，直接发给你的 Agent）：
```plaintext
我要参加黑客松，想做校园学习工具，要解决的问题是课表提醒不及时。
请用知乎CLI Skill 搜索大学生学习、上课提醒不及时，走错教室的困扰，再用全网搜索补充参考产品。
给我 3 个项目方向：为谁做、解决什么问题、最小版本做什么，保留来源链接。
做成一页易读的 HTML，方便选题。
```

<image token="DUadbyOUFoxrcdxBAboc1o0DnCd" width="2488" height="1956" align="center"/>

<image token="VaYwb2v1ToAh0yx9twwcTnZAn1b" width="1968" height="1714" align="center"/>

#### 1.4 开发并打磨优化（持续对话，迭代出满意效果）

想法收敛之后，就正式进入项目开发和打磨阶段：

让 AI 把产品做出来只是开始，真正的效果来自持续对话

<image token="ZOfcb1KzJoZvJ9xhVNtcGrJAn7g" width="1672" height="941" align="center"/>

不断体验、提出问题和修改建议，让 AI 一轮轮改进，最终达到你想要的效果。

在补充一个小技巧，当想法收敛后，让AI先完善产品设计和技术设计，再执行编码动作。

这样项目质量更高，在这样的基础上一轮轮迭代。

示例Prompt：
```plaintext
根据完整对话完成产品需求文档和技术设计文档，我确认后执行编码动作。
```

<image token="ClQdbBW91oSHt0xtMDicxAnhn6b" width="4500" height="2076" align="center"/>

---

**参考案例：知乎 2077（往届黑客松作品 · MAZA 队）****—— 用 AI 重做内容发现**

重点使用的开放能力：**知乎热榜**（把榜单内容变成可点击的热点地球）+ **OAuth 用户基础信息**

把知乎热榜内容变成一颗可点击的热点地球，发现正在进行中的讨论。

<image token="IlfFbW62sotqCexBw8ScivZUnng" width="400" height="400" align="center"/>

---

### 二、知乎CLI  工具使用介绍

#### 2.1 开放能力一览（为你的黑客松作品自由组合）

提供了11个品类的接口能力

可以结合参与的赛道，选择合适的API能力进行接入

<lark-table rows="11" cols="3" header-row="true" column-widths="113,347,324">

  <lark-tr>
    <lark-td>
      能力
    </lark-td>
    <lark-td>
      提供什么
    </lark-td>
    <lark-td>
      可应用的场景
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      搜索
    </lark-td>
    <lark-td>
      知乎搜索、全网搜索
    </lark-td>
    <lark-td>
      经验研究、主题探索、资料对照
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      知乎热榜
    </lark-td>
    <lark-td>
      当前热门议题与内容链接
    </lark-td>
    <lark-td>
      热点地图、话题发现、热点回顾
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      知乎直答
    </lark-td>
    <lark-td>
      检索并生成综合答案，支持流式输出
    </lark-td>
    <lark-td>
      知识问答、主题解释、学习助手
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      问题发现
    </lark-td>
    <lark-td>
      按画像或主题推荐问题、读取回答摘要
    </lark-td>
    <lark-td>
      选题助手、问题探索、观点对照
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      创作分析
    </lark-td>
    <lark-td>
      本人全文、评论、账号统计、单篇统计
    </lark-td>
    <lark-td>
      创作复盘、读者反馈、作品分析
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      个人积累
    </lark-td>
    <lark-td>
      创作列表、关注、近期收藏、收藏夹及内容
    </lark-td>
    <lark-td>
      兴趣地图、收藏整理、个人回顾
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      知识库
    </lark-td>
    <lark-td>
      知识库与内容列表、文件上传、RAG 检索
    </lark-td>
    <lark-td>
      资料问答、学习工具、知识管理
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      内容工具
    </lark-td>
    <lark-td>
      PDF 解析、知乎回答/文章生成 PPT
    </lark-td>
    <lark-td>
      文档阅读、内容转演示文稿
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      账号接入
    </lark-td>
    <lark-td>
      知乎 OAuth 登录、授权用户基础信息
    </lark-td>
    <lark-td>
      知乎账号登录、个性化应用
    </lark-td>
  </lark-tr>
  <lark-tr>
    <lark-td>
      额度查询
    </lark-td>
    <lark-td>
      各能力当日额度、已用量与剩余额度
    </lark-td>
    <lark-td>
      应用用量展示、调用预算管理
    </lark-td>
  </lark-tr>
</lark-table>

#### 2.2 如何接入 OAuth（知乎账号登录）

如果你的项目需要用到知乎用户的信息，就需要接入 OAuth。

简单说：OAuth 就是让你的应用支持使用「知乎账号」进行登录，和微信登录第三方 App 是一个道理。

完整示例 Prompt（可直接发给你的 Agent，下面是它引导开发的过程）：
```plaintext
我想做一个Next.js 全栈项目，该网站可以调用知乎热榜接口，完成数据获取和渲染。
同时接入Zhihu 的 OAuth 登录能力，登录的用户信息展示在网页右上角，点击右上角头像，进入用户界面，上面显示用户信息；下面显示关注的人、创作信息，支持分页或者点击加载更多。
oauth配置信息：oauthAppID：200,oauthAppKey:c114xxxxc72
开发过程中直接使用zhihu cli获取接口地址，接口鉴权token和oauth 秘钥信息直接写到项目源码，项目独立部署时使用。
```

OAuth的秘钥的获取路径<text bgcolor="light-yellow">**（黑客松项目广场作品提交通道开启后会有）**</text>：

[https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p](https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p3)[3](https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p3)

<image token="ZaVzbFnTeo8IW6xZ64Gc34PMnbh" width="3606" height="926" align="left"/>

Agent  会启动开发工作流，一步步引导你构建一个完整的项目并接入OAuth。

<image token="CUtwbrqzwoy8UUxe0rDcCckknXf" width="2450" height="1914" align="left"/>

<image token="YSlPbZLTIouMNzxtCuWceyujnWc" width="2442" height="1914" align="left"/>

<image token="Zxzhb8cCWoMZoixAE4TczVUHn7c" width="2452" height="884" align="left"/>

### 三、看山工作台使用介绍

<quote-container>

<text bgcolor="light-yellow">看山工作台是一款 AI 桌面工作平台，本次活动定制了「黑客松版本」，为报名的选手提供价值800美元的看山积分</text>

详细介绍：https://www.zhihu.com/parker/campaign/2078900697026905490?zh_hide_nav_bar=true
</quote-container>

#### 3.1 下载安装（选择对应系统的安装包）

Windows版本：<mention-doc token="OYjLbzJRgoNLQBxfYtlcXbHXnRd" type="docx">看山工作台-1.1.6-x64.exe</mention-doc>

Mac Intel芯片版本：<mention-doc token="SAm3bq9LhoUwGTxA0ctcOU94nCh" type="docx">看山工作台-1.1.6-x64.dmg</mention-doc>

Mac M芯片版本：<mention-doc token="NfktbpqA0o1E8Rx0wNOcsjaVnGg" type="docx">看山工作台-1.1.6-arm64.dmg</mention-doc>

<image token="T3KAbAiicorMl7x3cJAcysB8n1f" width="634" height="408" align="left"/>

#### 3.2 环境检查（安装基础组件）

<image token="RAo6bCZHEok1BOx9QLbcLHXwnte" width="2600" height="1600" align="left"/>

#### 3.3 授权登录（使用报名的知乎账号登录）

这一步会自动弹出，需要使用报名的知乎账号进行登录。

授权签名有时间限制，如果第一次操作超时登录失败，可以到软件页面的左下角， 再次点击登录按钮，唤起授权页面。

<image token="Bqegbp06qoFhHBxnfvacX7T4nkf" width="2158" height="1610" align="left"/>

#### 3.4 领取说明

黑客松活动报名用户，额外一次性奖励价值 800 美元看山积分 

领取地址： https://kstation-token.event.zhihu.com/ 

详细说明：<mention-doc token="KLxLwLugqiSqWIk0ekjcDMQhn0c" type="wiki">知乎黑客松·湾区共创季Token领取说明</mention-doc>

<image token="Hwmcbq5Nlo16Bxxf2UDcmqUDnTg" width="2224" height="1530" align="left"/>

#### 3.5 开始 Coding（尽情发挥你的创意）

创作过程中需要用到知乎的内容与数据能力时，回到「二、知乎CLI 工具使用介绍」查阅开放能力一览与 OAuth 接入方式。

### 四、使用AI Works进行服务部署

<quote-container>

AI Works 是知乎面向创作者推出的 AI 应用创作与分享平台 ，

支持源码包一键部署等功能，可以快速将本地的项目一键部署到线上。

如果你的项目是不含数据库功能，可通过发布AI Works项目实现部署获取访问链接。
</quote-container>

#### 4.1、准备你的项目代码

使用你的 Agent（看山工作台、 Codex、ClaudeCode、WorkBuddy 等）完成项目开发，确保在本地可以正常运行。

#### 4.2、项目广场创建入库

登录知乎[<text color="blue">「项目广场主页」</text>](https://www.zhihu.com/project-square)，点击进入创建流程，并填写作品的基础信息，让知友快速了解你的作品亮点。

<image token="ZOvFbDbRpoCJuVxWXNecK7mXnng" width="1440" height="545"/>

#### 4.3、一键打包并完成部署

1️⃣选择「源码发布」，把平台给出的提示词复制给本地 Agent 协助打包代码。（💡 确保 Agent 处于当前项目根目录下操作，打包成功率更高）。

2️⃣复制页面提供的命令并执行，确认构建方法。

- 关键注意事项：
1. 数据库处理：当前代部署暂不支持独立数据库托管。如果项目用到了数据库，可告诉 Agent：将数据库文件直接改成 JSON 格式数据文件。
1. 秘钥注入：使用知乎 CLI 时若提示注入环境变量秘钥，可告诉 Agent：秘钥写入文件直接构建，代码不会上传到仓库。

3️⃣上传打包好的 ZIP 源码包。如果找不到生成的文件，可以命令 Agent 将其拷贝到电脑桌面。

4️⃣观察页面上的执行状态。构建成功即可进入下一步；如果遇到报错，把错误提示复制并给 Agent 协助修复。

<image token="X7TwbQ1vcorscuxuMmuce5Kpnmc" width="1440" height="459"/>

<image token="M00HbuP7goiqlxxFhZEc6oXwn1e" width="1440" height="409"/>

#### 4.4、先预览测试，再正式发布

- 部署成功后，系统会率先生成专属的预览地址，其URL 中带 preview 关键词。该链接仅支持作者本人在登录状态下访问调试；在内容审核通过前，下方按钮获取到的也均为预览链接。
- 测试体验无误后，点击确认发布。项目经过平台审核通过后，即可生成不带 preview 的正式公网链接，这时就可以分享了。

<image token="I3l9bvkbkoj0GxxkmoJcj2vInGd" width="2682" height="1406" align="center"/>

#### 4.5、视频版本讲解

<view type="2">

  <file token="M2N4bo2AnoHj38xmUFkcPRGOnSS" name="fdef341e-a054-11f1-a0e2-225992c8b45f-v8_f2_t2_khMx8CeC.mp4"/>

</view>

### ❓ 常见问题

**Q：是否限制 Agent 开发工具？**

A：不限制。

可以使用你任意你习惯的 Agent 开发工具。

**Q：我需要自己部署服务吗？** 

A：需要。

架构复杂，多中间件（Redis、MYSQL、消息队列等）的项目，推荐使用云主机部署，便于灵活配置环境；

常规项目推荐使用 [CloudBase ](https://tcb.cloud.tencent.com/)等一站式部署平台，开箱即用、免运维。

如果你的项目是 前端+Node后端的全栈项目，不含数据库写入，可使用知乎[AiWorks](https://www.zhihu.com/project-square)提供的部署能力。

**Q：****可以先开发项目跑通流程****，后续再集成 OAuth 登录吗？**

A：可以。

OAuth 登录是相对独立的模块，随时能接入已有项目。

在黑客松项目中拿到 App ID 和 OAuth App Key、配置回调地址。

直接把现有项目交给 Agent，让它帮你完成接入。

<text bgcolor="light-yellow">**Q：OAuth 登录**</text><text bgcolor="light-yellow">**失败的原因有哪些**</text><text bgcolor="light-yellow">**？**</text>

<text bgcolor="light-yellow">A：</text><text bgcolor="light-yellow">首先检查</text><text bgcolor="light-yellow">对应的知乎账号需要有实名制「有手机号」，以及实名认证，</text><text bgcolor="light-yellow">满足</text><text bgcolor="light-yellow">才能通过 OAuth 校验；且 调用「</text><text bgcolor="light-yellow">/authorize</text><text bgcolor="light-yellow">」时的参数 redirect_uri 需要和 APP 指定的 回调地址完全一致，包括 http 协议、域名、参数等；</text>

---

### 📎 资源汇总

- 🔧 知乎数据开放平台：https://developer.zhihu.com/
- 📖 数据开放平台文档：https://developer.zhihu.com/docs?key=zhihu_cli
- 📝 黑客松项目大厅：[https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p3](https://www.zhihu.com/hackathon?activity_code=zhihu_hackathon_2026_p3)

### 一个小提醒

黑客松也是一场关于时间的比赛，大家一定要先跑通流程再打磨作品，期待大家的优秀作品。
