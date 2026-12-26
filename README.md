## Relationship Notebook

A local-first contact journal for remembering conversations, birthdays, and follow-ups. Start with a name, add context after each meeting, and see who you wanted to contact next.

**Example.** After a campus workshop, record what you discussed with a teammate and set a reminder to follow up next week. The interface and guide below are in Chinese.

---

# 联系簿 · Relationship Notebook

一个中文个人联系簿，用来记住上次聊了什么、谁快过生日，以及和谁还有一次人情要回。可以只填姓名，等下次见面再慢慢补全。无需注册，首次打开是空通讯录。

![待联系首页，含虚构的联系人和生日提醒](docs/images/home.png)

## 下载与启动

本项目分发**源码**，内含已构建的网页。支持装有 **Node.js 22 或更高版本**的 Windows、macOS 和 Linux。可用现代 Safari、Chrome、Edge 或 Firefox 访问，需要允许网站使用 IndexedDB。移动端可以通过自行部署的 HTTPS 网站使用。

1. 在本仓库的 Releases 下载相应版本的 **Source code (zip)**，解压。也可以从仓库的 Code 菜单下载当前源码。
2. 在包含 `package.json` 的文件夹打开终端，执行 `npm start`。运行随包附带的网页无需下载 npm 依赖。
3. 在浏览器打开 [本地联系簿](http://127.0.0.1:43861/)（`http://127.0.0.1:43861/`）。点「新增联系人」，输入称呼并保存。关闭服务时在终端按 Ctrl+C，下次在同一目录执行相同命令，用同一浏览器和地址打开。
4. 想先试用？打开 [演示联系簿](http://127.0.0.1:43861/demo/)（`http://127.0.0.1:43861/demo/`）。这里的五位人物和往来均为虚构，演示和个人通讯录分别存储。回到首页地址即可使用空白的个人通讯录。

![首次启动的空通讯录](docs/images/empty.png)

## 联系人、标签与评级

在「联系人」中搜索姓名、标签、背景或交流记录，点姓名打开资料。可以修改背景、上次交流日期和生日。列表右侧可直接选 X、Y、Z，默认周期分别为 30、90、180 天，可在「设置」调整。留空时停止周期提醒。删除联系人后可在「已删除」中恢复。

![联系人列表和评级选择](docs/images/people.png)
![个人资料与交流记录](docs/images/detail.png)
![删除后可恢复](docs/images/trash.png)

点「标签管理」新建或删除标签。多人属于同一个圈子时，点「批量打标签」，勾选联系人，再选择标签并确认。

![管理自建标签](docs/images/tags.png)
![批量选择联系人](docs/images/bulk.png)

## 周期、生日与交流记录

打开首页可查看到期的联系人、生日和特殊日。点「记一次联系」选择日期并写下内容，也可以稍后提醒。生日支持公历和农历，提醒开关独立于评级。元旦、春节等按中文日历展示；教师节针对带「老师」标签的人。日期按北京时间计算。提醒显示在应用内。

![记录一次交流](docs/images/activity.png)
![添加或修改生日](docs/images/birthday.png)

## 人情与关系图

首页切换到「人情」记录请客、红包、回礼或其他往来。金额未知可以留空。双方各一次就可算有来有回，金额差继续显示；也可标记特别跟进或手动作结。

![人情往来概览](docs/images/favors.png)
![同一个人的双栏往来明细](docs/images/ledger.png)

「联系人 → 关系图」可以拖动节点、缩放、调整疏密，按圈子和评级筛选。人情图用线宽表示往来浓度，颜色显示金额方向，大小反映尚未回应的往来时长。

![按圈子和评级显示的关系图](docs/images/graph.png)
![切换到人情模式](docs/images/favor-graph.png)

## 保存、备份和恢复

本地模式的数据保存在**当前浏览器、当前网址的 IndexedDB**，个人库名为 `relationship-notebook-v1`，演示库为 `relationship-notebook-demo-v1`。网址的协议、主机或端口不同会使用不同的资料库。清理网站数据、删除浏览器配置或结束隐私浏览可能清空记录。

「设置 → 数据备份 → 导出 JSON」保存一份完整快照。换设备后打开相应资料库，点「从备份恢复」选择文件，核对人数后确认。恢复会整体替换当前资料，包含标签、往来、设置和已删除记录；已有资料时先导出。备份是明文，请自行妥善保管。

![设置、联系周期和数据备份](docs/images/settings.png)
![窄屏显示](docs/images/mobile.png)

## 可选：使用自己的 Cloudflare 在电脑和手机间共享

本地运行仅监听本机；手机上的 127.0.0.1 指向手机自己。需要跨设备共享时，可在**自己的 Cloudflare 账户**部署随附的单用户 Worker 和 SQLite Durable Object。需要该账户能创建 Workers 和 Durable Objects。共享模式使用线上数据库，和原浏览器本地库相互独立；已有记录可先导出，登录共享版后再恢复。

1. 执行 `npm ci` 和 `npm run build`。将 `wrangler.example.jsonc` 复制为 `wrangler.jsonc`。把 `name` 改为你自己的全新服务名称，避免更新同名项目。
2. 执行 `npx wrangler login`，选择自己的账号，再运行 `npx wrangler deploy`。首次部署在尚未配置密码时拒绝访问。
3. 执行 `npx wrangler secret put NOTEBOOK_PASSWORD`，在提示框输入随机生成的长密码，至少 20 个 ASCII 字符。只使用 HTTPS 访问，勿将密码写入源码。
4. 打开部署命令输出的网址，用户名为 `owner`，密码为刚配置的值。两台设备使用同一网址登录；改动保存后，在另一台点「刷新」或切回窗口读取。并发修改同一记录时，按提示刷新后再编辑。云端保存需要网络，不能离线排队。每次提交整个资料库，单次上限 8 MiB，适用于个人小型通讯录。

共享版只有一个所有者，知道密码的人可读写全部记录。它不提供多用户权限、后台微信消息、私人 AI 助手或自动 iCloud 备份。浏览器里的演示区始终在本机自行保存。云端也可在设置导出、恢复 JSON。

![自托管共享模式下的设置页](docs/images/shared.png)

## 可选：连接你自己的微信机器人或 AI 助手

共享版附带一个默认关闭的服务端接口。已有微信消息桥或 AI 助手时，可在自己的 Worker 目录执行 `npx wrangler secret put ASSISTANT_TOKEN`，设置独立的随机令牌（至少 32 个字符）。在机器人的服务端填写你自己的 Worker 地址和令牌，每次请求使用 `Authorization: Bearer <你的令牌>`。不要把令牌放进浏览器脚本。

- 读取 `GET /assistant/reminders` 得到当天应留意的人和按月汇总的人情。由你的机器人决定投递时间、渠道和去重；月汇总的 `count` 为 0 时可以跳过。
- 记一笔往来时向 `POST /assistant/favors` 发送 JSON，例如 `{"requestId":"demo-msg-001","name":"星港","direction":"received","category":"meal"}`。`received` 是对方请我或送我，`given` 是我请对方或送对方。金额选填，单位为分；日期选填，格式为 YYYY-MM-DD。
- 每条原始消息使用一个稳定的 `requestId`，重试沿用同一个值。同名返回 `choose_contact` 和候选，询问用户后带上所选 `contactId` 重试。成功后在「人情」栏可查看，重复投递不增加次数。删除 `ASSISTANT_TOKEN` 即可关闭接口。

不附带微信账号、机器人、模型或定时服务。上述令牌仅给受信任的服务端使用，它能读取提醒和候选姓名并写入人情。

![机器人写入后查看的往来](docs/images/assistant.png)

## 从源码构建

```sh
npm ci
npm test
npm run build
npm start
```

核心规则和图谱源码在 `src/`，界面及本地存储在 `public/`，可选共享后端在 `cloud/`。锁定依赖见 `package-lock.json`。本项目使用 [MIT 许可证](LICENSE)。随附的第三方作品仍按各自许可证分发，详见 [依赖许可证](licenses/)、[D3 声明](public/graph-licenses.txt)、[figma-squircle](public/vendor/figma-squircle.LICENSE) 和 [Liquid Glass Components](public/vendor/glass/LICENSE)。
