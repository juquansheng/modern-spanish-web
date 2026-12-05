/* 现代西班牙语 学生用书 1 —— 书目结构数据
 * 页码换算：PDF 页 = 印刷页码 + 15
 * 每课起止页取自教材目录（Índice）
 */
window.BOOK = {
  meta: {
    title: "现代西班牙语",
    subtitle: "ESPAÑOL MODERNO",
    volume: "学生用书 1 · Libro del Alumno",
    authors: "董燕生　刘建 编著",
    edition: "外语教学与研究出版社 · 2014 年 5 月第 1 版",
    pdfOffset: 15,
    totalPdfPages: 305,
  },

  front: [
    { id: "cover", title: "封面", sub: "Cubierta", pages: [1, 2], icon: "📕" },
    { id: "cip", title: "版权页", sub: "Créditos", pages: [3], icon: "📄" },
    { id: "preface", title: "编者的话", sub: "Prólogo del editor", pages: [4, 5], icon: "✉️" },
    { id: "alfabeto", title: "字母表", sub: "Alfabeto", pages: [6], icon: "🔤" },
    { id: "indice", title: "目录", sub: "Índice", pages: [7, 8, 9, 10, 11, 12, 13, 14], icon: "📑" },
    { id: "abreviaturas", title: "缩略语表", sub: "Abreviaturas", pages: [15], icon: "🔖" },
  ],

  units: [
    {
      id: "u1", num: 1, roman: "I", cn: "第一课", pdfStart: 16, pdfEnd: 31,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["问候", "自我介绍", "介绍他人"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["音素：元音 a, e, i, o, u", "辅音 l (ll), m, n, p, s, t", "分音节规则 (I)", "词与词之间的连读"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["普通名词与专有名词", "名词的单数 (I)", "名词的性", "主格人称代词", "系动词 SER 的陈述式现在时变位"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: ["大小写规则", "问号和感叹号的书写"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语与西班牙语国家"] },
      ],
    },
    {
      id: "u2", num: 2, roman: "II", cn: "第二课", pdfStart: 32, pdfEnd: 47,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["问候", "个人信息：国籍、职业", "评论"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["清音和浊音", "塞音和擦音", "音素", "辅音 c, q, ch, d, b, v, r", "二重元音 ia, ie, ue", "分音节规则 (II)", "单词的重音 (I)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["第一变位规则动词陈述式现在时的变位", "不规则动词 ESTAR 和 TENER 的陈述式现在时变位", "名词的数 (II)", "定冠词", "介词 DE 和 EN 的用法"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: ["重音符号的书写"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语的日常问候及相关表达"] },
      ],
    },
    {
      id: "u3", num: 3, roman: "III", cn: "第三课", pdfStart: 48, pdfEnd: 63,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["介绍家庭成员", "叙述日常活动"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["音素", "辅音 z, c (e, i), f, j, g, ñ, h", "二重元音 ai, io, iu", "位于词首或介于两个元音之间的相邻辅音的发音 (I)", "陈述句和疑问句的语调"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["形容词的性、数及其与名词的性、数一致关系", "非重读物主形容词", "不规则动词 IR 的陈述式现在时变位", "介词 A 的用法", "移行规则"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["社交礼仪规则"] },
      ],
    },
    {
      id: "u4", num: 4, roman: "IV", cn: "第四课", pdfStart: 64, pdfEnd: 79,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["谈论日常活动", "评论"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["音素", "辅音 g, rr, y", "二重元音 ua, uo, ei, oi, ui", "位于词首或介于两个元音之间的相邻辅音的发音 (II)", "二重元音中的重音和音节"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["不定冠词", "指示形容词和指示代词", "代词式动词", "不规则动词 ACOSTARSE, COMENZAR, DECIR, HACER, SALIR, VENIR 和 VOLVER 的陈述式现在时变位", "感叹句 (I)"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["休闲娱乐活动"] },
      ],
    },
    {
      id: "u5", num: 5, roman: "V", cn: "第五课", pdfStart: 80, pdfEnd: 97,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["发出邀请", "表示祝贺"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["辅音 x, k, w", "以 n 结尾的音节的发音：an, en, in, on, un", "位于词首或介于两个元音之间的相邻辅音的发音 (III)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["直接宾语与宾格人称代词", "钟点表示法", "动词短语 IR A + INF. 和 TENER QUE + INF.", "无人称动词 HABER 的用法", "介词 A, CON, DE, PARA 和 POR 的用法", "基数词 11–20", "不规则动词 CERRAR, EMPEZAR, PEDIR, PODER, QUERER, RECOMENDAR 和 SENTARSE 的陈述式现在时变位"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["餐饮礼仪和习惯"] },
      ],
    },
    {
      id: "u6", num: 6, roman: "VI", cn: "第六课", pdfStart: 98, pdfEnd: 113,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["建议", "请求"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["二重元音 au, eu, ou", "三重元音 iai, iei, ioi, iau, uay, uey, uau", "位于词首或介于两个元音之间的相邻辅音的发音 (IV)", "分音节规则 (III)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["第二变位规则动词陈述式现在时的变位", "动词 GUSTAR 和 ENCANTAR 的用法", "动词 COGER 的陈述式现在时变位", "不规则动词 DESPEDIRSE, ENCONTRAR, FREgar, PONER, SENTIRSE 和 VER 的陈述式现在时变位", "连接词 CUANDO 或介词结构 AL + INF. 与时间从句", "疑问副词 CUANDO 及其引导的疑问句", "基数词 21–50", "不定代词 NADA 的用法"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的语言差异"] },
      ],
    },
    {
      id: "u7", num: 7, roman: "VII", cn: "第七课", pdfStart: 114, pdfEnd: 129,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["接待来访", "寒暄"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["位于词首或介于两个元音之间的相邻辅音的发音 (V)", "单词的重音 (II)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["第三变位规则动词陈述式现在时的变位", "不规则动词 ADQUIRIR, DEVOLVER, OFRECER, PENSAR, PERDER, PODER, SOLER 和 TRAER 的陈述式现在时变位", "间接宾语与与格人称代词", "连接词 PORQUE 及原因从句", "疑问副词 POR QUÉ", "动词短语 VENIR A + INF.", "基数词 51–100"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家及其国旗与首都"] },
      ],
    },
    {
      id: "u8", num: 8, roman: "VIII", cn: "第八课", pdfStart: 130, pdfEnd: 145,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["用感叹句表示同意、祝贺、感慨、遗憾等"] },
        { key: "fonetica", label: "语音", es: "FONÉTICA", items: ["重读词与非重读词", "语调群", "连读"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["重读物主形容词和物主代词", "疑问代词 CUÁL 的用法", "感叹句 (II)", "如何回答否定形式的一般疑问句", "动词短语 PODER + INF.", "基数词 101–1000", "不规则动词 DAR, OÍR 和 SABER 的陈述式现在时变位"] },
        { key: "ortografia", label: "正字法", es: "ORTOGRAFÍA", items: [] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["姓名规则", "昵称", "颜色的象征意义"] },
      ],
    },
    {
      id: "u9", num: 9, roman: "IX", cn: "第九课", pdfStart: 146, pdfEnd: 163,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["如何表示命令 / 祈使"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["宾格、与格人称代词同时使用", "命令式第二人称亲昵式单数及礼貌式的单复数", "不规则动词 DECIR, HACER, IR, PONER, SALIR, TENER 和 VENIR 的命令式第二人称亲昵式单数 (tú) 及礼貌式单复数 (usted, ustedes) 变位", "连接词 SI 和条件从句", "动词短语 VOLVER A + INF.", "不规则动词 ENCENDER 的陈述式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的特产"] },
      ],
    },
    {
      id: "u10", num: 10, roman: "X", cn: "第十课", pdfStart: 164, pdfEnd: 179,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["如何命令或祈使"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["abrigar", "creer", "necesitar", "recordar", "traer / llevar"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["命令式第一人称复数 (NOSOTROS/AS) 和第二人称复数亲昵式 (VOSOTROS/AS)", "不规则动词 SABER, SER, TRAER 和 VER 的命令式变位", "直接宾语从句", "不规则动词 ELEGIR 和 MOSTRAR 的陈述式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的姓氏"] },
      ],
    },
    {
      id: "u11", num: 11, roman: "XI", cn: "第十一课", pdfStart: 180, pdfEnd: 197,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["征询意见", "发表评论"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["dejar", "hablar", "pensar", "poner", "quedar(se)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["否定命令式 (I)", "关系代词 QUE 与定语从句", "副动词与动词短语 ESTAR + GERUNDIO", "不规则动词 JUGAR 的陈述式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["世界上有几个美洲"] },
      ],
    },
    {
      id: "u12", num: 12, roman: "XII", cn: "第十二课", pdfStart: 198, pdfEnd: 215,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["如何表示否定命令"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["agradecer", "de ninguna manera", "de vez en cuando", "en vez de", "limitarse"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["否定命令式 (II)", "副词表示方式", "动词短语 QUERER + INF.", "不规则动词 AGRADECER 和 CONOCER 的陈述式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["缩略语"] },
      ],
    },
    {
      id: "u13", num: 13, roman: "XIII", cn: "第十三课", pdfStart: 216, pdfEnd: 235,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["如何引用他人说过的话"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["acercar(se)", "acompañar", "hacer", "quedar por", "saber"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["虚拟式现在时", "直接引语与间接引语 (I)", "形容词比较级 (I)", "连接词 Y/E, O/U 和 NI", "不定代词 NADIE", "动词 INCLUIR 的陈述式现在时和虚拟式现在时变位及副动词形式"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语中的亲属名称"] },
      ],
    },
    {
      id: "u14", num: 14, roman: "XIV", cn: "第十四课", pdfStart: 236, pdfEnd: 257,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["如何表示愿望和情感"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["conocer", "contar", "ir(se)", "pasar", "terminar"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["虚拟式现在时的用法 (I)", "夺格人称代词", "介词 A, CON, DE, DESDE, EN, HACIA, PARA, POR, SIN 和 SOBRE 的用法", "动词 DIVERTIRSE 和 GRADUARSE 的陈述式现在时和虚拟式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的节日"] },
      ],
    },
    {
      id: "u15", num: 15, roman: "XV", cn: "第十五课", pdfStart: 258, pdfEnd: 275,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["表示欢迎"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["deber", "encargar(se)", "encontrar", "escuchar", "oír"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["虚拟式现在时的用法 (II)", "自复被动句", "无人称句", "动词短语 LLEVAR + GERUNDIO", "形容词的位置"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的歌舞"] },
      ],
    },
    {
      id: "u16", num: 16, roman: "XVI", cn: "第十六课", pdfStart: 276, pdfEnd: 293,
      sections: [
        { key: "comunicacion", label: "交际", es: "FUNCIÓN COMUNICATIVA", items: ["描述人或事物的状态"] },
        { key: "vocabulario", label: "常用词汇例句", es: "EJEMPLOS CON ALGUNOS VOCABLOS USUALES", items: ["encender", "llevar(se)", "olvidar(se)", "preparar(se)", "temer(se)"] },
        { key: "gramatica", label: "语法", es: "GRAMÁTICA", items: ["过去分词 (I)", "系动词 ESTAR 和 SER 的区别", "动词短语 LLEVAR + P.P.", "HACER FALTA 的单一人称用法", "不规则动词 SONREÍR 的陈述式现在时和虚拟式现在时变位"] },
        { key: "cultura", label: "社会文化常识", es: "CONOCIMIENTO SOCIOCULTURAL", items: ["西班牙语国家的文化"] },
      ],
    },
  ],

  back: [
    { id: "glosario", title: "总词汇表", sub: "GLOSARIO 西班牙语—汉语", pages: [294, 295, 296, 297, 298, 299, 300, 301, 302, 303, 304], icon: "📚" },
    { id: "backcover", title: "封底", sub: "Contracubierta", pages: [305], icon: "📘" },
  ],
};

/* ---------------- 页码换算与显示标签 ----------------
 * 纸上印刷页码 = PDF 页 − pdfOffset，只对正文（UNIDAD 1–16 + 总词汇表）成立。
 * 前置内容自带 1–12 编号，会与正文 1–12 撞号；封底无编号。
 * 所以正文显示 P.<印刷页码>，其余显示名称，跳页只收正文 1–289。
 */
window.BOOK.pageInfo = (p) => {
  p = Number(p);
  const B = window.BOOK;
  const off = B.meta.pdfOffset;
  const glos = B.back.find((x) => /GLOSARIO/i.test(x.sub || ""));
  const numbered =
    B.units.some((u) => p >= u.pdfStart && p <= u.pdfEnd) ||
    (glos ? glos.pages.indexOf(p) >= 0 : false);
  if (numbered) return { kind: "body", printed: p - off, label: "P." + (p - off) };
  const f = B.front.find((x) => x.pages.indexOf(p) >= 0);
  if (f) return { kind: "front", printed: null, label: f.title };
  const b = B.back.find((x) => x.pages.indexOf(p) >= 0);
  if (b) return { kind: "back", printed: null, label: b.title };
  return { kind: "unknown", printed: null, label: "P." + p };
};

/* 印刷页码 → PDF 页码；越界或非正文返回 null */
window.BOOK.pdfOf = (printed) => {
  const n = parseInt(printed, 10);
  if (!Number.isFinite(n)) return null;
  const pdf = n + window.BOOK.meta.pdfOffset;
  if (pdf < 1 || pdf > window.BOOK.meta.totalPdfPages) return null;
  const info = window.BOOK.pageInfo(pdf);
  return info.kind === "body" && info.printed === n ? pdf : null;
};
