import type { RawStylePayload } from "./style-rules";

export type SampleEntry = {
	public_id: string;
	title: string;
	content: string;
	paper_color: string;
	style: RawStylePayload;
	ageHours: number;
};

function highlight(
	content: string,
	snippet: string,
	color: string,
): { from: number; to: number; color: string } {
	const from = content.indexOf(snippet);
	if (from < 0) throw new Error(`Sample highlight snippet not found: ${snippet}`);
	return { from, to: from + snippet.length, color };
}

const firstContent = [
	"# 嗨，欢迎来到我的日记本",
	"",
	"这里没有热搜、没有信息流，也没有需要维护的复杂功能。",
	"只有一张纸、一支笔，和今天愿意被记下来的小事。",
	"",
	"> 生活不是等待风暴过去，而是学会在雨中，给自己的句子挑一个喜欢的颜色。",
	"",
	"## 今天可以做的三件小事",
	"",
	"- 用 **调色板** 给一句话换一种颜色",
	"- 给重要的词加一点 *荧光标记*",
	"- 用 `Markdown` 写下此刻的心情",
	"",
	"- [x] 打开日记本",
	"- [ ] 写下一件值得记住的事",
	"",
	"晚安，明天见。",
].join("\n");

const rainyContent = [
	"# 下雨天，也要出门走走",
	"",
	"下午四点，雨忽然小了。我决定不带伞，去街角转一圈。",
	"",
	"## 路上遇见",
	"",
	"1. 一只蹲在屋檐下躲雨的橘猫",
	"2. 便利店门口冒着热气的关东煮",
	"3. 被雨洗得发亮的梧桐叶",
	"",
	"> 原来慢下来的时候，城市会悄悄把声音调小。",
	"",
	"**今日份的小确幸：** 买了一瓶热牛奶，老板多送了一颗糖。",
	"",
	"![雨后的街角](/images/rainy-street.svg)",
].join("\n");

const playlistContent = [
	"# 夜晚播放列表",
	"",
	"写日记的时候，总得有一点背景声音。今晚循环的是这三首：",
	"",
	"- **《City of Stars》** — 适合发呆",
	"- **《Fix You》** — 适合走很长的路",
	"- **《晴天》** — 适合想起某个夏天",
	"",
	"## 一句摘抄",
	"",
	"> 星星发亮，是为了让每一个人有一天都能找到属于自己的星星。",
	">",
	"> ——《小王子》",
	"",
	"今天把音量调小了一格，房间忽然变得很温柔。",
].join("\n");

const pancakeContent = [
	"# 星期天松饼实验报告",
	"",
	"## 材料",
	"",
	"| 材料 | 用量 | 备注 |",
	"| --- | --- | --- |",
	"| 低筋面粉 | 100 g | 过筛两次 |",
	"| 牛奶 | 120 ml | 冰箱里剩下的 |",
	"| 鸡蛋 | 1 个 | 常温 |",
	"| 蜂蜜 | 随意 | 多一点也没关系 |",
	"",
	"## 步骤",
	"",
	"1. 把所有材料搅匀，不要害怕小疙瘩。",
	"2. 平底锅小火预热，倒入一勺面糊。",
	"3. 表面冒泡泡时翻面，再等三十秒。",
	"",
	"**实验结论：** 卖相一般，但配上 *黄油和蜂蜜* 之后，味道是满分的。",
	"下次想试着加一点柠檬皮。",
].join("\n");

const cheatsheetContent = [
	"# 给未来的自己：Markdown 小抄",
	"",
	"怕以后忘记怎么写，干脆留一张小抄在这里。",
	"",
	"## 最常用的几种",
	"",
	"- `# 标题`：给今天起个名字",
	"- `**加粗**`：强调重点",
	"- `*斜体*`：轻轻地说",
	"- `> 引用`：摘抄喜欢的句子",
	"- `- [ ] 待办`：留给明天的事",
	"",
	"## 还能这样玩",
	"",
	"```js",
	"// 今天的快乐值",
	"const mood = '开心';",
	"console.log('今天' + mood + '！');",
	"```",
	"",
	"> 写日记不是考试，怎么顺手就怎么写。",
	"",
	"需要更完整的语法，可以点编辑器右边的「Markdown 指南」。",
].join("\n");

export const SAMPLE_ENTRIES: readonly SampleEntry[] = [
	{
		public_id: "hello-firefly",
		title: "把今天写成一张会呼吸的纸",
		content: firstContent,
		paper_color: "#fffdf5",
		ageHours: 2,
		style: {
			textColors: [
				{ text: "一张纸、一支笔", color: "#f97316" },
				{ text: "今天愿意被记下来的小事", color: "#8b5cf6" },
			],
			fontStyles: [
				{ text: "嗨，欢迎来到我的日记本", style: "hand" },
				{ text: "晚安，明天见。", style: "serif" },
			],
			highlights: [
				highlight(firstContent, "生活不是等待风暴过去", "#f3ff5c"),
				highlight(firstContent, "今天愿意被记下来的小事", "#ffd6e7"),
			],
		},
	},
	{
		public_id: "rainy-afternoon-walk",
		title: "下雨天，也要出门走走",
		content: rainyContent,
		paper_color: "#e3f2ff",
		ageHours: 27,
		style: {
			textColors: [
				{ text: "慢下来", color: "#0ea5e9" },
				{ text: "热牛奶", color: "#f97316" },
			],
			fontStyles: [{ text: "一只蹲在屋檐下躲雨的橘猫", style: "hand" }],
			highlights: [highlight(rainyContent, "原来慢下来的时候，城市会悄悄把声音调小。", "#a7f3d0")],
		},
	},
	{
		public_id: "playlist-for-night",
		title: "夜晚播放列表：三首循环的歌",
		content: playlistContent,
		paper_color: "#eee7ff",
		ageHours: 96,
		style: {
			textColors: [
				{ text: "发呆", color: "#8b5cf6" },
				{ text: "很长的路", color: "#0ea5e9" },
				{ text: "某个夏天", color: "#ec4899" },
			],
			fontStyles: [{ text: "温柔", style: "serif" }],
			highlights: [
				highlight(
					playlistContent,
					"星星发亮，是为了让每一个人有一天都能找到属于自己的星星。",
					"#ffd6e7",
				),
			],
		},
	},
	{
		public_id: "sunday-pancakes",
		title: "星期天松饼实验报告",
		content: pancakeContent,
		paper_color: "#f7ffb8",
		ageHours: 8 * 24 + 4,
		style: {
			textColors: [
				{ text: "卖相一般", color: "#ec4899" },
				{ text: "味道是满分的", color: "#10b981" },
			],
			fontStyles: [{ text: "黄油和蜂蜜", style: "hand" }],
			highlights: [highlight(pancakeContent, "表面冒泡泡时翻面", "#f3ff5c")],
		},
	},
	{
		public_id: "markdown-cheatsheet",
		title: "给未来的自己：Markdown 小抄",
		content: cheatsheetContent,
		paper_color: "#e3f8ec",
		ageHours: 15 * 24 + 2,
		style: {
			textColors: [
				{ text: "怎么顺手就怎么写", color: "#0ea5e9" },
				{ text: "给今天起个名字", color: "#8b5cf6" },
			],
			fontStyles: [{ text: "写日记不是考试", style: "hand" }],
			highlights: [highlight(cheatsheetContent, "给今天起个名字", "#ffd6e7")],
		},
	},
];
