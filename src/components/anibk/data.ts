export interface Anime {
  id: number;
  title: string;
  img: string;
  ep?: string;
  status?: string;
  date?: string;
  heat?: number;
  ts?: number;
}

export interface SchedItem {
  id?: number;
  title: string;
  img?: string;
  station: string;
  time: string;
  ep: string;
  fresh?: boolean;
}

export const latestAnime: Anime[] = [
  { id: 13674, title: "结界师的一轮华", img: "https://imgcn5.bgmbk.tv/file/bk/13674/b281afb63901da67dec3cfececdd05d0.webp?t=58806753815964068&k=1678512727406944", status: "未播放", date: "2027-01-06", heat: 0 },
  { id: 13673, title: "異世界道楽に飽きたら", img: "https://imgcn4.bgmbk.tv/file/bk/13673/7caecdd1d6677e2d34034a86a44fc09a.webp?t=58806706795584398&k=1984876274352213", status: "未播放", date: "2027-01-07", heat: 3 },
  { id: 13669, title: "杀手寓言 第二季", img: "https://imgcn5.bgmbk.tv/file/bk/13669/006b6e5872b7f2131cdd5de66a79b55f.webp?t=58806122542356158&k=1835472556288581", status: "未播放", date: "2027-01-09", heat: 0 },
  { id: 13544, title: "你是地雷吗？地原同学", img: "https://imgcn5.bgmbk.tv/file/bk/13544/2efa9d617af28acd544f9f3b49c9ce81.webp?t=58806041007016943&k=1758558065298704", status: "未播放", date: "2027-01-07", heat: 87 },
  { id: 13655, title: "卡片战斗先导者 Veil Lift", img: "https://imgcn.bgmbk.tv/file/bk/13655/3bf8da135fc5e4e249c71eca14149e4e.webp?t=58430215616000318&k=1806178768713549", status: "未播放", date: "2027-01-09", heat: 7 },
  { id: 13668, title: "和尾守积美希共度奇幻日常", img: "https://imgcn4.bgmbk.tv/file/bk/13668/bcc64dd3347bff3409485f570b354201.webp?t=58805887440457808&k=1613579673847936", status: "未播放", date: "2027", heat: 4 },
  { id: 13640, title: "用锅子挡子弹的同时", img: "https://imgcn4.bgmbk.tv/file/bk/13640/4645ee43410789ecf52f461a3c9b0cb4.webp?t=58804943031129968&k=1733472074729583", status: "未播放", date: "2027-01-05", heat: 26 },
  { id: 13195, title: "在异世界获得超强能力的我，在现实世界照样无敌～等级提升改变人生命运～ 第二季", img: "https://imgcn4.bgmbk.tv/file/bk/13195/356fadc01ac10c6352e874ee268ff709.webp?t=58804839486251333&k=1830984291604266", status: "未播放", date: "2027-01-12", heat: 70 },
  { id: 13477, title: "我与悠兄！", img: "https://imgcn3.bgmbk.tv/file/bk/13477/7aa945bf9419fdae52c9f9e472f39fea.webp?t=53752257085559408&k=1739090353720296", status: "未播放", date: "2027-01-10", heat: 24 },
  { id: 13667, title: "黑夜游行", img: "https://imgcn3.bgmbk.tv/file/bk/13667/09a0923d84a3318ce1a3bdbf34709f67.webp?t=58804785963053198&k=1899517388344913", status: "未播放", date: "2027", heat: 3 },
  { id: 13666, title: "普通轻音社", img: "https://imgcn2.bgmbk.tv/file/bk/13666/d0acca692e2882749dd36a2fdb21ba17.webp?t=58745101094314208&k=1730989130219717", status: "未播放", date: "2027-07", heat: 11 },
  { id: 13543, title: "猫与龙 第二季", img: "https://imgcn4.bgmbk.tv/file/bk/13543/008aca6f4de04909889d58a2fc8d3176.webp?t=54980134774841663&k=1926313678891752", status: "未播放", date: "2027-01-09", heat: 21 },
  { id: 13088, title: "祝福 BLESS", img: "https://imgcn4.bgmbk.tv/file/bk/13088/25f304c5f9d8743ea36d920c6a1218b7.webp?t=46419995621662973&k=1833473640518986", status: "未播放", date: "2027-01-08", heat: 38 },
  { id: 13665, title: "伏魔师祓清", img: "https://imgcn.bgmbk.tv/file/bk/13665/d2001aa5259fa980adeddd42e25e8c05.webp?t=58744956031440758&k=1834406925419542", status: "未播放", date: "", heat: 7 },
  { id: 13664, title: "税金买的书", img: "https://imgcn5.bgmbk.tv/file/bk/13664/6d73dc3603dd8a86baf7b4ccdeb29bbe.webp?t=58744851986345318&k=1586456877698555", status: "未播放", date: "2027-04", heat: 9 },
  { id: 13663, title: "SSS级重生猎人", img: "https://imgcn4.bgmbk.tv/file/bk/13663/3b21181858996c047f4d486cadbb8aaa.webp?t=58744776453607763&k=1836114475880966", status: "未播放", date: "2027-01-06", heat: 3 },
];

export const latestUpdates: Anime[] = [
  { id: 13413, title: "冰剑的魔术师将要统一世界 第二季", img: "https://imgcn4.bgmbk.tv/file/bk/13413/8f74097d7157c1bfd631d9b43e8bb4ec.webp?t=55844653476321503&k=1862737120663106", ep: "第11话", status: "连载", date: "2026-10-08", heat: 45, ts: 1797526701 },
  { id: 13251, title: "黑化吧！圣女大人 第二季", img: "https://imgcn2.bgmbk.tv/file/bk/13251/30563e83eced38fdabd2103268c1e8d7.webp?t=51420782072847563&k=1787890636625686", ep: "第12话", status: "连载", date: "2026-10-01", heat: 33, ts: 1797524123 },
  { id: 13485, title: "冰之城墙 第二季", img: "https://imgcn2.bgmbk.tv/file/bk/13485/895b16820e4b1cca2fbe1a5bcf0e336f.webp?t=56172634130373488&k=1989202113223839", ep: "第26话", status: "连载", date: "2026-10-01", heat: 88, ts: 1797523932 },
  { id: 12455, title: "铁旅！meet with 铁道少女", img: "https://imgcn2.bgmbk.tv/file/bk/12455/827b7d1c14649b636ab76360f19eb557.webp?t=39765231800192978&k=1880655486479814", ep: "第11话", status: "连载", date: "2026-10-08", heat: 67, ts: 1797523224 },
  { id: 9181, title: "遭到流放的转生重骑士凭借游戏知识大开无双", img: "https://imgcn2.bgmbk.tv/file/bk/9181/875749cd670dbcb72c64eb71fab60047.webp?t=51524627081565563&k=1679712312737526", ep: "第25话", status: "连载", date: "2026-07-02", heat: 169, ts: 1797522976 },
  { id: 12828, title: "FX战士久留美", img: "https://imgcn4.bgmbk.tv/file/bk/12828/08630b1001b680153d725f1f605a68cb.webp?t=55329579231779393&k=1804015795039987", ep: "第12话", status: "连载", date: "2026-10-01", heat: 307, ts: 1797510620 },
  { id: 12500, title: "归还者的魔法要特别 第二季", img: "https://imgcn2.bgmbk.tv/file/bk/12500/3f0c3744ccef8e8fb690fda202e691bf.webp?t=55844665481524823&k=1736715990150818", ep: "第23话", status: "连载", date: "2026-10-07", heat: 56, ts: 1797440378 },
  { id: 12699, title: "新网球王子 U-17 世界杯 决赛成员选拔赛", img: "https://imgcn5.bgmbk.tv/file/bk/12699/2bbbfc619d6134aac6ee5c40d98a5389.webp?t=55404795832313633&k=1858447170381355", ep: "第12话", status: "连载", date: "2026-09-30", heat: 24, ts: 1797438620 },
  { id: 13494, title: "兽王武神丹帝拜恩", img: "https://imgcn5.bgmbk.tv/file/bk/13494/e54cabd1a12165c66d0d6e58985383e3.webp?t=55844671484126483&k=1967340789608774", ep: "第11话", status: "连载", date: "2026-10-07", heat: 13, ts: 1797438099 },
  { id: 13174, title: "转生哥布林有问题吗？", img: "https://imgcn5.bgmbk.tv/file/bk/13174/920259ec0da8e8b8c8491eaac588553f.webp?t=55716377878847303&k=1981106677194946", ep: "第12话", status: "连载", date: "2026-10-05", heat: 56, ts: 1797435785 },
  { id: 13187, title: "转生成为魔剑 第二季", img: "https://imgcn3.bgmbk.tv/file/bk/13187/c90f4678313372eabfe4fb78c03338a6.webp?t=56172220451075753&k=1710125418238839", ep: "第12话", status: "连载", date: "2026-09-30", heat: 101, ts: 1797435023 },
  { id: 1629, title: "侦探已经死了。 第二季", img: "https://imgcn5.bgmbk.tv/file/bk/1629/961b0893a919e22a69cac734cf0ac511.webp?t=15848797772550928&k=1761512788768569", ep: "第11话", status: "连载", date: "2026-10-07", heat: 167, ts: 1797427819 },
  { id: 6928, title: "佐佐木与文鸟小哔 第二季", img: "https://imgcn4.bgmbk.tv/file/bk/6928/36483077ca13e8e21ec57a6a8ee94512.webp?t=55848747250653623&k=1871751132000110", ep: "第11话", status: "连载", date: "2026-10-07", heat: 95, ts: 1797426043 },
  { id: 13480, title: "世界最强的魔女，就此开始", img: "https://imgcn.bgmbk.tv/file/bk/13480/2474e9decfa6c99e32f0a7dad3994be2.webp?t=53933001924360473&k=1628544742050494", ep: "第11话", status: "连载", date: "2026-10-07", heat: 85, ts: 1797426023 },
  { id: 12619, title: "暗机 DARK MACHINE", img: "https://imgcn5.bgmbk.tv/file/bk/12619/56d0350cf929bbc06780ae90d58102e4.webp?t=56171355576219908&k=1679655932504967", ep: "第10话", status: "连载", date: "2026-10-13", heat: 18, ts: 1797358521 },
  { id: 13111, title: "天是红河岸", img: "https://imgcn2.bgmbk.tv/file/bk/13111/9477458bdd8ab7b0c01465cb98b6faf1.webp?t=51715134151533008&k=2017902383635679", ep: "第24话", status: "连载", date: "2026-07-07", heat: 40, ts: 1797356118 },
];

export const cnUpdates: Anime[] = [
  { id: 13450, title: "诛仙 最终季", img: "https://imgcn.bgmbk.tv/file/bk/13450/089d0985fa1a78a7ec521c51c9c2b6f2.webp?t=53062767245449898&k=1706955599059165", ep: "第26话", status: "连载", date: "2026-08-21", heat: 16 },
  { id: 8954, title: "开心锤锤", img: "https://imgcn5.bgmbk.tv/file/bk/8954/5bd2eb1687b65afb581bd0243f46d6a0.webp?t=26543971914446483&k=1754923954775172", ep: "第1561话", status: "连载", date: "2020-12-31", heat: 6, ts: 1797568231 },
  { id: 1651, title: "逆天至尊", img: "https://imgcn2.bgmbk.tv/file/bk/1651/c5c1a2437502670051ce9f73da37fd33.webp?t=26539844125371623&k=1893532793360198", ep: "第380话", status: "连载", date: "2021-07-16", heat: 9, ts: 1797563205 },
  { id: 13470, title: "雪王来了！", img: "https://imgcn3.bgmbk.tv/file/bk/13470/d9c55cc1a7d6a3f1da7c0b46076b21db.webp?t=53399599235866358&k=2005453372361349", ep: "第40话", status: "连载", date: "2026-08-21", heat: 5, ts: 1797562993 },
  { id: 13672, title: "雪中悍刀行", img: "https://imgcn3.bgmbk.tv/file/bk/13672/69bc6a92ec2262e28669bef38faf8323.webp?t=58806502707127958&k=1912566127054086", ep: "第4话", status: "连载", date: "2026-12-17", heat: 1, ts: 1797561970 },
  { id: 1288, title: "沧元图", img: "https://imgcn4.bgmbk.tv/file/bk/1288/92d9fda2fa78a7f0170ebf7fe166592c.webp?t=26539594016969123&k=1720195017670324", ep: "第108话", status: "连载", date: "2023-06-22", heat: 80, ts: 1797560674 },
  { id: 1693, title: "无上神帝", img: "https://imgcn4.bgmbk.tv/file/bk/1693/575f8f637882b8d5eac04911b0489196.webp?t=26539865634694238&k=1824175802810719", ep: "第464话", status: "连载", date: "2020-05-18", heat: 8 },
  { id: 8150, title: "灵武大陆", img: "https://imgcn5.bgmbk.tv/file/bk/8150/673989fe8346ff592132000660b54c9a.webp?t=26543580744904973&k=1792324603199750", ep: "第242话", status: "连载", date: "2024-07-26", heat: 9 },
  { id: 12454, title: "启运丹田：开局签到至尊丹田", img: "https://imgcn5.bgmbk.tv/file/bk/12454/8a691cba438bd2fbe131b119a26569f9.webp?t=39719964180207698&k=1976301782250671", ep: "第43话", status: "连载", date: "2025-10-04", heat: 5 },
  { id: 1282, title: "大主宰 年番", img: "https://imgcn3.bgmbk.tv/file/bk/1282/ce425a95af891182431b13c72bb4ff8f.webp?t=28464045116536493&k=1727128096474460", ep: "第52话", status: "连载", date: "2023-06-30", heat: 13 },
  { id: 13358, title: "东大高武学院", img: "https://imgcn4.bgmbk.tv/file/bk/13358/2da3d837e1f2e9c613d31d63ac310862.webp?t=52216105783691753&k=1886615586191615", ep: "第23话", status: "连载", date: "2026-07-16", heat: 11 },
  { id: 13558, title: "大夏守墓人", img: "https://imgcn4.bgmbk.tv/file/bk/13558/8145c6d6de397c3bcc4d8e1560b331f0.webp?t=55404076020331238&k=1600463094087729", ep: "第26话", status: "连载", date: "2026-09-30", heat: 9 },
  { id: 13496, title: "灵境行者", img: "https://imgcn2.bgmbk.tv/file/bk/13496/15b350c19cc27e39639d46b5e22096d1.webp?t=53771869586049848&k=1856079656312753", ep: "第17话", status: "连载", date: "2026-09-03", heat: 14 },
  { id: 6538, title: "我是不白吃", img: "https://imgcn4.bgmbk.tv/file/bk/6538/c871f900b693f867a96a8efe1d82950b.webp?t=26542738880022158&k=1662786576273461", ep: "第1115话", status: "连载", date: "2019-07-31", heat: 10 },
  { id: 13654, title: "混在末日，独自成仙", img: "https://imgcn5.bgmbk.tv/file/bk/13654/f3edf8f72b7a8919155842a30e2e4a25.webp?t=57392837493433433&k=1679010372810209", ep: "第1话", status: "连载", date: "2026-11-18", heat: 5 },
  { id: 12106, title: "凌天独尊", img: "https://imgcn2.bgmbk.tv/file/bk/12106/599a7cc99ba0e9abe899ebc562b51d9b.webp?t=35830120736234123&k=1604398049310192", ep: "第69话", status: "连载", date: "2025-07-02", heat: 8 },
];

export const dtmhUpdates: Anime[] = [
  { id: 12026, title: "亡灵天灾：我抬手百万骨海 动态漫", img: "https://imgcn2.bgmbk.tv/file/bk/12026/42877b3e07f2446bd9828f83bdb1452f.webp?t=34322199169756643&k=1791815494913932", ep: "第193话", status: "连载", date: "2025-05-29", heat: 8 },
  { id: 11255, title: "斗罗大陆5重生唐三 动态漫", img: "https://imgcn5.bgmbk.tv/file/bk/11255/0b15bbc7c11495b71fe2f4a187519241.webp?t=28464410274804143&k=1829363217990055", ep: "第99话", status: "连载", date: "2025-01-15", heat: 7 },
  { id: 11315, title: "全民御兽：开局山海经，我横扫全球 动态漫", img: "https://imgcn3.bgmbk.tv/file/bk/11315/7ec585a656dea24f35f90d1430631b05.webp?t=28741743477133073&k=1990357308341930", ep: "第302话", status: "连载", date: "2025-01-21", heat: 10 },
  { id: 10536, title: "快穿系统：偏执BOSS不好惹 动态漫", img: "https://imgcn2.bgmbk.tv/file/bk/10536/d47eab43fe06ac68270386d0ca248713.webp?t=26544730243122863&k=1896050098496732", ep: "第196话", status: "连载", date: "2021-07-06", heat: 11 },
  { id: 9926, title: "我家娘子竟然是女帝 动态漫", img: "https://imgcn2.bgmbk.tv/file/bk/9926/d483c88eb8db1f45202d32f5e7e04a2f.webp?t=26544438116508743&k=1984765139624316", ep: "第120话", status: "连载", date: "2024-09-15", heat: 16 },
  { id: 10001, title: "掌门低调点 动态漫", img: "https://imgcn2.bgmbk.tv/file/bk/10001/d0a240d0331fb308ecf490cdfd73bdc8.webp?t=26544476633202728&k=1869030069099827", ep: "第207话", status: "连载", date: "2022-06-20", heat: 6 },
  { id: 9787, title: "我的师傅每到大限才突破 动态漫", img: "https://imgcn3.bgmbk.tv/file/bk/9787/cfa67042899e05da31ce252e1067eddd.webp?t=26544372588107288&k=1626313016174477", ep: "第122话", status: "连载", date: "2024-10-04", heat: 10 },
  { id: 10489, title: "我，伊蒂丝女皇 动态漫", img: "https://imgcn5.bgmbk.tv/file/bk/10489/e3c54588790fc7c77b6895db423edea4.webp?t=26544708233583443&k=1971627888186064", ep: "第242话", status: "连载", date: "2021-09-28", heat: 21 },
  { id: 9532, title: "寒冰末日：我屯了千亿物资 动态漫", img: "https://imgcn3.bgmbk.tv/file/bk/9532/aafe63af700158cc27f80947d5bac28e.webp?t=26544253536507698&k=1601944887674845", ep: "第100话", status: "连载", date: "2024-09-25", heat: 8 },
  { id: 11797, title: "末日狠人：开局囤积万亿物资 动态漫", img: "https://imgcn3.bgmbk.tv/file/bk/11797/87b88ed0a1e8292c8023440616a27645.webp?t=31755075021510128&k=1865686258679621", ep: "第71话", status: "连载", date: "2025-03-25", heat: 6 },
  { id: 9598, title: "仙武帝尊 动态漫", img: "https://imgcn4.bgmbk.tv/file/bk/9598/a11c199e0679b1a1967cb5f4a4a9c016.webp?t=26544285050166413&k=1904145768472492", ep: "第523话", status: "连载", date: "2021-09-30", heat: 6 },
  { id: 9619, title: "从今天开始当城主 动态漫 第二季", img: "https://imgcn5.bgmbk.tv/file/bk/9619/27bbef9256d6d54dc6bcf013912f90cb.webp?t=26544294554285708&k=1706421603620303", ep: "第190话", status: "连载", date: "2024-02-02", heat: 5 },
  { id: 11159, title: "开局签到荒古圣体 动态漫", img: "https://imgcn5.bgmbk.tv/file/bk/11159/888688c363ecd8f48688e51c6daf67cd.webp?t=27791445096847808&k=1991210011411059", ep: "第91话", status: "连载", date: "2024-01-01", heat: 8 },
  { id: 9629, title: "我的徒弟都是大反派 动态漫 第二季", img: "https://imgcn5.bgmbk.tv/file/bk/9629/262fa9e0f37d9a6d4e7056fe84e985a8.webp?t=26544299056236953&k=1906668901948724", ep: "第60话", status: "连载", date: "2024-07-20", heat: 5 },
  { id: 11799, title: "全民转职：无职的我终结了神明！ 动态漫", img: "https://imgcn5.bgmbk.tv/file/bk/11799/ec6729784893fe719b7dcbe8fb784745.webp?t=31769319695466113&k=1745790260014344", ep: "第65话", status: "连载", date: "2025-03-26", heat: 6 },
  { id: 9540, title: "我被困在同一天一千年 动态漫", img: "https://imgcn5.bgmbk.tv/file/bk/9540/1e086f4c461c2c622234373b5d375d1a.webp?t=26544257538242138&k=1739471332395341", ep: "第249话", status: "连载", date: "2024-07-26", heat: 9 },
];

export const schedule: Record<string, SchedItem[]> = {
  "周一": [
    { id: 13177, title: "来自远方", station: "日本 TV", time: "00:00", ep: "第11话", fresh: true },
    { id: 12801, title: "青之芦苇 第二季", station: "日本 TV", time: "12:00", ep: "第11话" },
    { id: 12310, title: "魔法少女育成计划 restart", station: "日本 TV", time: "01:30", ep: "第9话", fresh: true },
    { id: 13174, title: "转生哥布林有问题吗？", station: "日本 TV", time: "21:00", ep: "第12话", fresh: true },
    { id: 13485, title: "冰之城墙 第二季", station: "日本 TV", time: "22:30", ep: "第26话" },
  ],
  "周二": [
    { id: 11532, title: "某暗部的少女共栖", station: "日本 TV", time: "23:30", ep: "第9话" },
    { id: 12110, title: "药屋少女的呢喃 第三季", station: "日本 TV", time: "20:00", ep: "第59话" },
    { id: 12500, title: "归还者的魔法要特别 第二季", station: "日本 TV", time: "21:30", ep: "第23话" },
    { id: 13480, title: "世界最强的魔女，就此开始", station: "日本 TV", time: "22:00", ep: "第11话" },
    { id: 12699, title: "新网球王子 U-17 世界杯", station: "日本 TV", time: "23:00", ep: "第12话" },
  ],
  "周三": [
    { id: 12828, title: "FX战士久留美", station: "日本 TV", time: "21:00", ep: "第12话" },
    { id: 1629, title: "侦探已经死了。 第二季", station: "日本 TV", time: "21:30", ep: "第11话" },
    { id: 6928, title: "佐佐木与文鸟小哔 第二季", station: "日本 TV", time: "22:00", ep: "第11话" },
    { id: 12619, title: "暗机 DARK MACHINE", station: "日本 TV", time: "22:30", ep: "第10话" },
    { id: 13111, title: "天是红河岸", station: "日本 TV", time: "23:00", ep: "第24话" },
  ],
  "周四": [
    { id: 13187, title: "转生成为魔剑 第二季", station: "日本 TV", time: "20:30", ep: "第12话" },
    { id: 9181, title: "遭到流放的转生重骑士", station: "日本 TV", time: "21:00", ep: "第25话" },
    { id: 13494, title: "兽王武神丹帝拜恩", station: "日本 TV", time: "21:30", ep: "第11话" },
    { id: 13566, title: "苍蓝传承 威尔什&榭达", station: "法国 TV", time: "22:00", ep: "第12话" },
    { id: 13270, title: "装备我最强", station: "日本 TV", time: "23:30", ep: "第12话" },
  ],
  "周五": [
    { id: 12455, title: "铁旅！meet with 铁道少女", station: "日本 TV", time: "00:00", ep: "第11话", fresh: true },
    { id: 13251, title: "黑化吧！圣女大人 第二季", station: "日本 TV", time: "00:15", ep: "第12话", fresh: true },
    { id: 13413, title: "冰剑的魔术师将要统一世界 第二季", station: "日本 TV", time: "00:58", ep: "第11话", fresh: true },
    { id: 11532, title: "某暗部的少女共栖", station: "日本 TV", time: "23:30", ep: "第9话" },
    { id: 12110, title: "药屋少女的呢喃 第三季", station: "日本 TV", time: "20:00", ep: "第59话" },
    { id: 13566, title: "苍蓝传承 威尔什&榭达", station: "法国 TV", time: "21:00", ep: "第12话" },
    { id: 12074, title: "东京复仇者 三天战争篇", station: "日本 TV", time: "22:00", ep: "第61话" },
    { id: 13270, title: "装备我最强", station: "日本 TV", time: "23:00", ep: "第12话" },
  ],
  "周六": [
    { id: 13195, title: "在异世界获得超强能力的我 第二季", station: "日本 TV", time: "20:00", ep: "第1话", fresh: true },
    { id: 13477, title: "我与悠兄！", station: "日本 TV", time: "20:30", ep: "第1话", fresh: true },
    { id: 13543, title: "猫与龙 第二季", station: "日本 TV", time: "21:00", ep: "第1话" },
    { id: 13667, title: "黑夜游行", station: "日本 TV", time: "22:00", ep: "第1话" },
    { id: 13088, title: "祝福 BLESS", station: "日本 TV", time: "22:30", ep: "第1话" },
  ],
  "周日": [
    { id: 13669, title: "杀手寓言 第二季", station: "日本 TV", time: "19:30", ep: "第1话", fresh: true },
    { id: 13655, title: "卡片战斗先导者 Veil Lift", station: "日本 TV", time: "20:00", ep: "第1话" },
    { id: 13674, title: "结界师的一轮华", station: "日本 TV", time: "21:00", ep: "第1话" },
    { id: 13544, title: "你是地雷吗？地原同学", station: "日本 TV", time: "21:30", ep: "第1话" },
    { id: 13673, title: "異世界道楽に飽きたら", station: "日本 TV", time: "22:00", ep: "第1话" },
  ],
};

export const days = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export const updateSections = [
  { key: "jp", title: "日本动画", sub: "每日追番 · 最新更新", items: latestUpdates },
  { key: "cn", title: "国产动画", sub: "热门连载 · 最新更新", items: cnUpdates },
  { key: "dtmh", title: "动态漫", sub: "条漫改编 · 最新更新", items: dtmhUpdates },
];

export interface CatalogItem extends Anime {
  kind: string;
  sectionKey: string;
  sectionTitle: string;
}

export const catalog: CatalogItem[] = [
  ...latestAnime.map((a) => ({ ...a, kind: "soon", sectionKey: "upcoming", sectionTitle: "最新动画" })),
  ...updateSections.flatMap((sec) => sec.items.map((a) => ({ ...a, kind: sec.key, sectionKey: sec.key, sectionTitle: sec.title }))),
];

const idSet = new Set<number>();
export const uniqueAnime: CatalogItem[] = [];
for (const item of catalog) {
  if (!idSet.has(item.id)) {
    idSet.add(item.id);
    uniqueAnime.push(item);
  }
}

export const kindLabel: Record<string, string> = {
  soon: "新番",
  jp: "日本动画",
  cn: "国产动画",
  dtmh: "动态漫",
};

export function findAnime(id: number): CatalogItem | undefined {
  return uniqueAnime.find((a) => a.id === id);
}

export const scheduleIndex: Record<number, { day: string; item: SchedItem }> = {};
for (const d of days) {
  for (const s of schedule[d] || []) {
    if (typeof s.id === "number" && s.id > 0 && !scheduleIndex[s.id]) {
      scheduleIndex[s.id] = { day: d, item: s };
    }
  }
}

export const allIds: number[] = Array.from(
  new Set([...uniqueAnime.map((a) => a.id), ...Object.keys(scheduleIndex).map(Number)])
);
