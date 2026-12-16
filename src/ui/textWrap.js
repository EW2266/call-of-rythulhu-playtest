const CJK = /[⺀-鿿豈-﫿　-〿＀-￯]/;
const NO_START = /^[，。、！？：；）」』》〉】…—,.!?:;)\]]$/;

export function textUnits(text) {
  const out = [];
  let word = "", space = false;
  const flush = () => { if (word) { out.push({ s: word, space }); word = ""; space = false; } };
  for (const ch of text) {
    if (ch === " " || ch === "\t") { flush(); space = out.length > 0; continue; }
    if (CJK.test(ch)) { flush(); out.push({ s: ch, space }); space = false; continue; }
    word += ch;
  }
  flush();
  return out;
}

export function wrapLines(measure, text, maxW) {
  const lines = [];
  for (const para of String(text ?? "").split("\n")) {
    const units = textUnits(para);
    let line = "";
    for (const u of units) {
      const test = line ? line + (u.space ? " " : "") + u.s : u.s;
      if (line && measure(test) > maxW && !NO_START.test(u.s)) {
        lines.push(line);
        line = u.s;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

export function wrapClamp(measure, text, maxW, maxLines) {
  const all = wrapLines(measure, text, maxW).filter(l => l);
  if (all.length <= maxLines) return all;
  const lines = all.slice(0, maxLines);
  const chars = Array.from(lines[maxLines - 1]);
  while (chars.length && measure(chars.join("") + "…") > maxW) chars.pop();
  lines[maxLines - 1] = chars.join("").trimEnd() + "…";
  return lines;
}
