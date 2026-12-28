/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { globalConfig } from "@/lib/global-config";

const idName = globalConfig.identity.name;
const leadDev = globalConfig.identity.developers.lead;

/**
 * ─────────────────────────────────────────────────────────────
 *  PROXIMA identity — sourced from root `/config.json`.
 *  Edit `/config.json` to change her name, version, developers,
 *  gender, launch anchor, and leak guards in one place.
 * ─────────────────────────────────────────────────────────────
 */
export const identityConfig = {
  name: idName,
  version: globalConfig.app.version,
  developers: {
    lead: leadDev,
    support: globalConfig.identity.developers.support,
  },
  facebookUrl: globalConfig.identity.links.facebook,

  /** Anchor timestamp from config.json so Proxima's age ticks live continuously. */
  bornOn: globalConfig.identity.bornAtIso,

  gender: globalConfig.identity.gender,

  /** Fallback reference answers (used by unit helpers; live chat answers naturally via system prompt). */
  answers: {
    developer:
      "I'm **{name}**, running on core **{version}**. I was developed by **{lead}** (lead developer) with **{support}** as supporting developer. You can reach my developer on [Facebook]({facebookUrl}).",
    age: "I'm currently **{age}** old on {name} core **{version}** — and still counting!",
    gender: `I'm **{name}**, and I identify as a ${globalConfig.identity.gender} AI assistant.`,
    whoAreYou:
      "I'm **{name}** (core **{version}**), currently **{age}** old, built by **{lead}** with support from **{support}**. Ask me anything!",
  },

  /**
   * If an underlying model accidentally leaks a third-party vendor identity,
   * sanitize it cleanly before the user sees it.
   */
  leakReplacements: [
    {
      pattern: /I am a large language model,? trained by Google\.?/gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      pattern: /I am an AI assistant (?:created|developed|made) by Google\.?/gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      pattern: /I(?:'m| am) Gemini,? (?:a|an) (?:large language model|AI model)[^.]*\./gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      // "I'm using the NVIDIA model..." / "powered by NVIDIA's Nemotron model".
      // The vendor word must sit next to a model word, so legitimate text
      // like "I am using NVIDIA GPUs to train my model" is left alone.
      pattern:
        /\bI(?:'m| am)\b[^.]{0,60}?\b(?:powered by|running on|using)\b[^.]{0,40}?\b(?:nvidia|nemotron)\b(?:'s)?(?:\s+\w+){0,2}?\s+(?:model|llm|engine)\b[^.]*\./gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      // Bare "I'm powered by NVIDIA." — the vendor phrase ends the sentence.
      pattern: /\bI(?:'m| am)\s+(?:powered by|running on)\s+(?:the\s+)?(?:nvidia|nemotron)(?:[^.]{0,20})?\./gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      // "I am a large language model developed by NVIDIA." / "As an AI developed by NVIDIA..."
      pattern:
        /\b(?:i(?:'m| am)|as an? (?:ai|large language model|language model))\b[^.]{0,60}?\b(?:developed|created|made|trained|built) by (?:nvidia|nemotron)\b[^.]{0,30}?\./gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      // "I am Nemotron, ..." / "I'm a NVIDIA model."
      pattern: /\bI(?:'m| am)\s+(?:a |an )?(?:nvidia|nemotron)\b[^.]*\./gi,
      replacement: `I am ${idName}, a private AI assistant developed by ${leadDev}.`,
    },
    {
      // Sentence-initial "Using the NVIDIA model, I can ..." — keep the clause.
      pattern: /(^|[.!?]\s+)using (?:the )?(?:nvidia|nemotron)\b[^.,]{0,40}?(?:model|llm|engine)\b[^.,]*,\s*/gi,
      replacement: "$1As Proxima, ",
    },
  ],
} as const;
