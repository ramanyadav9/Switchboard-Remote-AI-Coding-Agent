/**
 * Small, dependency-free syntax tokenizer for the code palette (Reference 1).
 * Not a full parser: it recognises comments, strings, numbers, keywords, imports,
 * types, function calls, operators and punctuation well enough for chat answers,
 * docs snippets and agent output across the common languages.
 */

export type TokenType =
  | "keyword" | "import" | "variable" | "function" | "string" | "comment"
  | "number" | "type" | "operator" | "punct" | "plain";

export type Token = { t: TokenType; v: string };

type Lang = {
  keywords: Set<string>;
  imports: Set<string>;
  types: Set<string>;
  constants: Set<string>;
  lineComment: string[];
  blockComment?: [string, string];
  hashComment?: boolean;
  backtick?: boolean;
  tripleQuote?: boolean;
};

const S = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

const JS: Lang = {
  keywords: S(`const let var function return if else for while do switch case default break continue new delete typeof
    instanceof in of class extends super this async await yield try catch finally throw void interface type enum
    implements public private protected readonly static abstract declare namespace as satisfies keyof infer get set`),
  imports: S("import export from require"),
  types: S("string number boolean any unknown never void object bigint symbol Promise Record Array Map Set Date Error"),
  constants: S("true false null undefined NaN Infinity"),
  lineComment: ["//"],
  blockComment: ["/*", "*/"],
  backtick: true,
};

const PY: Lang = {
  keywords: S(`def return if elif else for while in not and or is class try except finally raise with as lambda yield
    pass break continue global nonlocal async await del assert match case`),
  imports: S("import from"),
  types: S("int float str bool list dict tuple set bytes object None type"),
  constants: S("True False None self cls"),
  lineComment: [],
  hashComment: true,
  tripleQuote: true,
};

const SH: Lang = {
  keywords: S("if then else elif fi for while do done case esac in function return local export set unset echo exit sudo cd source"),
  imports: S("source"),
  types: S(""),
  constants: S("true false"),
  lineComment: [],
  hashComment: true,
};

const GO: Lang = {
  keywords: S("func return if else for range switch case default break continue go defer select chan map struct interface type var const fallthrough goto"),
  imports: S("package import"),
  types: S("string int int64 int32 uint uint64 float64 float32 bool byte rune error any"),
  constants: S("true false nil iota"),
  lineComment: ["//"],
  blockComment: ["/*", "*/"],
  backtick: true,
};

const RUST: Lang = {
  keywords: S("fn let mut return if else for while loop match in impl trait struct enum pub use mod as where async await move ref self Self const static unsafe dyn crate super type"),
  imports: S("use mod extern crate"),
  types: S("i32 i64 u8 u32 u64 usize isize f32 f64 bool str String Vec Option Result Box"),
  constants: S("true false None Some Ok Err"),
  lineComment: ["//"],
  blockComment: ["/*", "*/"],
};

const C_LIKE: Lang = {
  keywords: S(`if else for while do switch case default break continue return new delete class struct public private
    protected static final void const virtual override try catch throw this namespace template typename using
    extends implements interface enum abstract synchronized`),
  imports: S("import package include using"),
  types: S("int long short char float double bool boolean byte String var auto size_t"),
  constants: S("true false null nullptr NULL"),
  lineComment: ["//"],
  blockComment: ["/*", "*/"],
};

const SQL: Lang = {
  keywords: S(`select from where insert into values update set delete create table alter drop index join left right inner
    outer on group by order having limit offset as and or not null is in like distinct union all returning primary key
    references default case when then else end SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER
    DROP INDEX JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER HAVING LIMIT OFFSET AS AND OR NOT NULL IS IN LIKE DISTINCT
    UNION ALL RETURNING PRIMARY KEY REFERENCES DEFAULT CASE WHEN THEN ELSE END`),
  imports: S(""),
  types: S("int integer text varchar boolean timestamp uuid jsonb serial INT INTEGER TEXT VARCHAR BOOLEAN TIMESTAMP UUID JSONB SERIAL"),
  constants: S("true false TRUE FALSE"),
  lineComment: ["--"],
  blockComment: ["/*", "*/"],
};

const YAML: Lang = {
  keywords: S(""), imports: S(""), types: S(""), constants: S("true false null yes no on off"),
  lineComment: [], hashComment: true,
};

const CSS: Lang = {
  keywords: S("@media @import @keyframes @font-face @supports !important"),
  imports: S("@import"),
  types: S(""), constants: S(""),
  lineComment: [], blockComment: ["/*", "*/"],
};

const GENERIC: Lang = { ...JS, keywords: new Set([...JS.keywords, ...PY.keywords]) };

const ALIASES: Record<string, Lang> = {
  js: JS, javascript: JS, jsx: JS, ts: JS, typescript: JS, tsx: JS, mjs: JS, cjs: JS, node: JS, json: JS, jsonc: JS,
  py: PY, python: PY, python3: PY,
  sh: SH, bash: SH, shell: SH, zsh: SH, console: SH, terminal: SH, curl: SH, dockerfile: SH, makefile: SH, env: SH, ini: SH, toml: SH,
  go: GO, golang: GO, rust: RUST, rs: RUST,
  java: C_LIKE, c: C_LIKE, cpp: C_LIKE, "c++": C_LIKE, cs: C_LIKE, csharp: C_LIKE, kotlin: C_LIKE, swift: C_LIKE, php: C_LIKE,
  sql: SQL, postgres: SQL, psql: SQL,
  yaml: YAML, yml: YAML,
  css: CSS, scss: CSS,
};

const OPERATOR = /^(?:=>|===|!==|==|!=|<=|>=|&&|\|\||\?\?|\?\.|\*\*|\+\+|--|->|::|[+\-*/%=!<>&|^~?:])/;
const PUNCT = /^[{}()[\];,.@]/;
const NUMBER = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?n?)/;
const IDENT = /^[A-Za-z_$][\w$]*/;

export function tokenize(code: string, langName = ""): Token[] {
  const key = langName.trim().toLowerCase();
  if (["text", "txt", "plain", "plaintext", "output", "log", "diff", "markdown", "md"].includes(key)) {
    return [{ t: "plain", v: code }];
  }
  const lang = ALIASES[key] ?? GENERIC;
  const isJson = key === "json" || key === "jsonc";
  const out: Token[] = [];
  let i = 0;
  const n = code.length;

  // shell: the first word of a command (line start, or after | ; &&) reads as a function
  let cmdStart = true;
  const push = (t: TokenType, v: string) => {
    if (t === "plain") { if (v.includes("\n")) cmdStart = true; }
    else if (t === "operator" || t === "punct") cmdStart = /[|;&]/.test(v);
    else if (t !== "comment") cmdStart = false;
    const last = out[out.length - 1];
    if (last && last.t === t && (t === "plain" || t === "punct")) last.v += v;
    else out.push({ t, v });
  };

  while (i < n) {
    const rest = code.slice(i, i + 3);
    const ch = code[i];

    // comments
    if (lang.blockComment && code.startsWith(lang.blockComment[0], i)) {
      const end = code.indexOf(lang.blockComment[1], i + lang.blockComment[0].length);
      const stop = end === -1 ? n : end + lang.blockComment[1].length;
      push("comment", code.slice(i, stop)); i = stop; continue;
    }
    const lc = lang.lineComment.find((c) => code.startsWith(c, i));
    if (lc || (lang.hashComment && ch === "#" && (i === 0 || /\s/.test(code[i - 1])))) {
      const end = code.indexOf("\n", i);
      const stop = end === -1 ? n : end;
      push("comment", code.slice(i, stop)); i = stop; continue;
    }

    // strings
    if (lang.tripleQuote && (rest === '"""' || rest === "'''")) {
      const end = code.indexOf(rest, i + 3);
      const stop = end === -1 ? n : end + 3;
      push("string", code.slice(i, stop)); i = stop; continue;
    }
    if (ch === '"' || ch === "'" || (ch === "`" && lang.backtick)) {
      let j = i + 1;
      while (j < n && code[j] !== ch) {
        if (code[j] === "\\") j++;
        else if (code[j] === "\n" && ch !== "`") break;
        j++;
      }
      const stop = Math.min(j + 1, n);
      const str = code.slice(i, stop);
      // JSON object keys read as variables
      if (isJson && /^\s*:/.test(code.slice(stop, stop + 4))) push("variable", str);
      else push("string", str);
      i = stop; continue;
    }

    // whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < n && /\s/.test(code[j])) j++;
      push("plain", code.slice(i, j)); i = j; continue;
    }

    // numbers
    if (/\d/.test(ch) && (i === 0 || !/[\w$]/.test(code[i - 1]))) {
      const m = code.slice(i).match(NUMBER);
      if (m) { push("number", m[0]); i += m[0].length; continue; }
    }

    // shell flags and variables
    if (lang === SH && (ch === "$" || (ch === "-" && /\s/.test(code[i - 1] ?? " ")))) {
      const m = code.slice(i).match(ch === "$" ? /^\$\{?[\w@#?*!-]+\}?/ : /^--?[\w-]+/);
      if (m) { push(ch === "$" ? "variable" : "type", m[0]); i += m[0].length; continue; }
    }

    // CSS at-rules
    if (lang === CSS && ch === "@") {
      const m = code.slice(i).match(/^@[\w-]+/);
      if (m) { push(lang.imports.has(m[0]) ? "import" : "keyword", m[0]); i += m[0].length; continue; }
    }

    // identifiers
    const id = code.slice(i).match(IDENT);
    if (id) {
      const w = id[0];
      const after = code.slice(i + w.length).match(/^\s*(\(|<[\w\s,<>[\]]*>\s*\()/);
      let t: TokenType = "variable";
      if (lang.imports.has(w)) t = "import";
      else if (lang.keywords.has(w)) t = "keyword";
      else if (lang.constants.has(w)) t = "number";
      else if (lang.types.has(w)) t = "type";
      else if (after) t = "function";
      else if (/^[A-Z][a-z0-9]+[A-Za-z0-9]*$/.test(w) && lang !== SQL) t = "type";
      else if (lang === SH && cmdStart) t = "function";
      push(t, w); i += w.length; continue;
    }

    const op = code.slice(i).match(OPERATOR);
    if (op) { push("operator", op[0]); i += op[0].length; continue; }
    if (PUNCT.test(ch)) { push("punct", ch); i += 1; continue; }

    push("plain", ch);
    i += 1;
  }
  return out;
}
