# 手机使用说明

这个项目有两种手机使用方式：一种适合临时看页面，一种适合真正扫码上课。

## 方式一：同一个 Wi-Fi 临时访问

适合：看页面、打印卡片、测试手动录入。

1. 电脑和手机连接同一个 Wi-Fi。
2. 在电脑项目目录运行：

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

3. 新开一个电脑终端，运行：

```bash
ipconfig getifaddr en0
```

4. 假设输出是：

```text
192.168.1.23
```

5. 手机浏览器打开：

```text
http://192.168.1.23:8000/index.html
```

打印页是：

```text
http://192.168.1.23:8000/cards.html
```

## 方式二：发布到 GitHub Pages

适合：真正用手机打开摄像头扫码。

手机浏览器通常要求摄像头页面必须是 `HTTPS`。GitHub Pages 发布后会得到一个 `https://...` 地址，所以更适合上课使用。

大致步骤：

1. 在 GitHub 新建一个仓库，例如 `abcd-class-cards`。
2. 把本项目所有文件上传到仓库。
3. 进入仓库的 `Settings`。
4. 找到 `Pages`。
5. Source 选择 `Deploy from a branch`。
6. Branch 选择 `main`，目录选择 `/root`。
7. 保存后等待 1 到 2 分钟。
8. 打开 GitHub 给出的 `https://用户名.github.io/仓库名/` 地址。

之后手机访问：

```text
https://用户名.github.io/仓库名/index.html
```

## 如果手机打不开摄像头

优先检查：

- 网址是不是 `https://` 开头。
- 浏览器有没有允许摄像头权限。
- iPhone 尽量用 Safari。
- Android 可以先试 Chrome。
- 纸卡中间的黑白标记要完整、清晰、不要反光。

## 上课前测试清单

- 先打印 4 张纸卡测试，不要一开始打印全班。
- 用手机打开统计页，点击“打开摄像头”。
- 把纸卡放入画面，看看能不能识别出 `ID` 和答案。
- 设置正确答案。
- 扫几张卡后，点击“导出 CSV 成绩单”。
