function normalize(text) {
  return text.trim().replace(/[.!?]+$/, "")
    .replace(/^(?:hey[, ]+)?(?:(?:can|could|would|will) you |i(?:'d like| would like| want) to |let me |let's |я хочу |хочу |давай |можешь |пожалуйста[, ]+|please[, ]+)+/i,"")
    .replace(/,? (?:please|пожалуйста)$/i,"").trim();
}

function chatRequest(input, current) {
  const explicit = input.match(/(?:^|\s)(?:on |via |in |в |через )?(telegram(?: app)?|телеграм(?:м)?(?:е|у)?|whats? ?app|ватсап(?:е)?)(?=[:, ]|$)/i);
  const site = explicit ? (/^(?:wh|ва)/i.test(explicit[1]) ? "whatsapp" : "telegram")
    : current === "whatsapp" ? current : "telegram";
  const line = input.replace(explicit?.[0] || /^$/, "").replace(/^[:, ]+/, "").trim();
  const match = line.match(/^(?:(?:write|text|message|contact|send (?:a )?(?:text|message) to|chat with|talk to|reach out to|start a chat with|написать сообщение|напиши сообщение|написать|напиши|пиши|отправь сообщение|отправить сообщение|свяжись с|перейди к) (?:to )?|(?:go to|open|select|find|switch to|pull up|take me to|show me|открой|найди|перейди в) (?:the )?(?:chat|conversation|messages|чат|диалог|переписку) (?:with |for |с )?)(.+)$/i)
    || line.match(/^(?:open|show me|go to) (.+?)(?:'s|’s) (?:chat|messages)$/i)
    || line.match(/^(?:найди|открой|find|open) (сашу|саша|sasha)$/i);
  if (!match) return null;
  const parts = match[1].split(/(?:[,.:]? (?:saying|and say|that says|со словами)[:,]? |[:,] )/i);
  const name = parts.shift().trim().replace(/^(?:саш(?:а|е|и|у|ей)|sasha|sacha|sashe|sashi)$/i,"Саша");
  if (!name || /^(?:him|her|them|someone|a message|me|ему|ей|сообщение)$/i.test(name) || name.split(" ").length>5)
    return { type:"clarifyChat",site };
  return parts.length ? {type:"compose",site,name,body:parts.join(" ")} : {type:"chat",site,name};
}
module.exports = { normalize, chatRequest };
