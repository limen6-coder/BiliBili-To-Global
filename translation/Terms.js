(function () {
  const ROOT = window.BTE;
  const literal = /https?:\/\/[^\s，。！？、<>]+|BV[1-9a-zA-Z]{10}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu;
  const mention = /@[\p{L}\p{N}_·-]+/gu;
  const marker = /ZXQ(\d+)QXZ/gi;
  function compile(lines) {
    const terms = new Map();
    for (const line of String(lines || "").split(/\r?\n/)) {
      const i = line.indexOf("=");
      const key = (i < 0 ? line : line.slice(0,i)).trim();
      if (key) terms.set(key, i < 0 ? key : line.slice(i+1).trim() || key);
    }
    const words = [...terms.keys()].sort((a,b) => b.length - a.length);
    const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = words.length ? new RegExp(words.map(escape).join("|"),"gu") : null;
    const make = hideMention => new RegExp([literal.source,hideMention && mention.source,pattern?.source].filter(Boolean).join("|"),"gu");
    return {terms,all:make(true),explicit:make(false)};
  }
  function prepare(text, glossary, translateMention) {
    const values = [];
    const hide = s => "ZXQ" + (values.push(s) - 1) + "QXZ";
    const body = text.replace(translateMention ? glossary.explicit : glossary.all, word => hide(glossary.terms.get(word) || word));
    return { body, values, local: values.length && !/[\p{L}\p{N}]/u.test(body.replace(marker,"")) ? restore(body, values) : null };
  }
  function restore(reply, values) {
    if (!reply || /BTE[\s_]*SPLIT[\s_]*TOKEN|<\/?(?:html|script|body)\b/i.test(reply)) return null;
    const seen = new Set();
    let ok = true;
    const result = reply.replace(marker, (_, id) => {
      const i=Number(id);
      if (seen.has(i) || i>=values.length) ok=false;
      seen.add(i);
      return values[i] || "";
    });
    return ok && seen.size === values.length && !/ZXQ\s*\d|\d\s*QXZ/i.test(result) ? result : null;
  }
  ROOT.Terms = {compile,prepare,restore};
})();
