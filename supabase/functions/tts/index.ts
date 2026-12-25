// Озвучення сайту: одна репліка -> WAV (Gemini TTS); op=transcribe -> текст із запису (перевірка якості).
// Доступ: лише сервер сайту (service role / secret key Supabase). Ключ Gemini живе тут, у секретах Edge Functions.
// Копія в репо: supabase/functions/tts/index.ts (docs/AUDIO_SITE.md).
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
/** Проба Google Cloud Text-to-Speech (25.12.2026): голоси звуться так само, як у Gemini (Erinome, Iapetus…). */
const CHIRP = "chirp3-hd";
const CHIRP_LOCALES: Record<string, string> = { pl: "pl-PL", uk: "uk-UA", en: "en-US" };
const API = "https://generativelanguage.googleapis.com/v1beta";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Ключ сервера може бути старим (JWT) або новим (sb_secret_…), тож питаємо сам Supabase: адмінський запит проходить лише з ним. */
let knownKey = "";
async function allowed(req: Request): Promise<boolean> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  if (token === knownKey) return true;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/admin/users?page=1&per_page=1`, {
    headers: { apikey: token, Authorization: `Bearer ${token}` },
  });
  await r.body?.cancel();
  if (r.ok) knownKey = token;
  return r.ok;
}

async function chirp(text: string, voice: string, language: string): Promise<Response> {
  const key = Deno.env.get("GOOGLE_TTS_API_KEY")?.trim();
  if (!key) return json({ error: "GOOGLE_TTS_API_KEY is not set" }, 400);
  const locale = CHIRP_LOCALES[language];
  if (!locale) return json({ error: `No Chirp voice for ${language}` }, 400);
  const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: locale, name: `${locale}-Chirp3-HD-${voice}` },
      audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: 24000 },
    }),
  });
  const out = await r.json().catch(() => null);
  if (!r.ok || !out?.audioContent) {
    return json({ error: "Google TTS error", status: r.status, message: out?.error?.message ?? null }, !r.ok && r.status < 500 ? r.status : 502);
  }
  return new Response(Uint8Array.from(atob(out.audioContent), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "audio/wav" } });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await allowed(req))) return json({ error: "Server only" }, 403);
  const key = (Deno.env.get("GEMINI_API_KEY") ?? Deno.env.get("Gemini"))?.trim();
  // deno-lint-ignore no-explicit-any
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const headers = { "x-goog-api-key": key ?? "", "Content-Type": "application/json" };

  if (b?.op === "transcribe") {
    if (typeof b.audio !== "string") return json({ error: "Need audio (base64)" }, 400);
    const r = await fetch(`${API}/models/gemini-flash-latest:generateContent`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        contents: [{ parts: [
          { inlineData: { mimeType: b.mime ?? "audio/mpeg", data: b.audio } },
          { text: `Transcribe this recording verbatim (language: ${b.language ?? "pl"}). Write exactly what is heard, even if it is wrong or not a word. Output only the transcript.` },
        ] }],
        generationConfig: { temperature: 0 },
      }),
    });
    const out = await r.json().catch(() => null);
    if (!r.ok) return json({ error: "Gemini error", status: r.status, message: out?.error?.message ?? null }, r.status < 500 ? r.status : 502);
    // deno-lint-ignore no-explicit-any
    return json({ text: (out?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim() });
  }

  const model = b?.model ?? MODELS[0];
  if (model !== CHIRP && !MODELS.includes(model)) return json({ error: "Unknown model" }, 400);
  if (typeof b?.text !== "string" || !b.text.trim() || b.text.length > 4000 || typeof b?.voice !== "string") {
    return json({ error: "Need text (<= 4000) and voice" }, 400);
  }
  if (model === CHIRP) return await chirp(b.text, b.voice, b.language ?? "pl");
  if (!key) return json({ error: "Gemini key is not set" }, 400);
  const r = await fetch(`${API}/interactions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      input: [{ type: "user_input", content: [{
        type: "text",
        text: b.text,
        ...(b.style ? { annotations: [{ type: "speech_metadata", style: String(b.style) }] } : {}),
      }] }],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: b.voice }] },
    }),
  });
  const out = await r.json().catch(() => null);
  if (!r.ok) return json({ error: "Gemini error", status: r.status, message: out?.error?.message ?? null }, r.status < 500 ? r.status : 502);
  // deno-lint-ignore no-explicit-any
  const audio = (out?.steps ?? []).filter((s: any) => s.type === "model_output").flatMap((s: any) => s.content ?? [])
    // deno-lint-ignore no-explicit-any
    .filter((c: any) => c.type === "audio" && c.data).pop();
  if (!audio) return json({ error: "No audio in response" }, 502);
  return new Response(Uint8Array.from(atob(audio.data), (c) => c.charCodeAt(0)), {
    headers: { "Content-Type": audio.mime_type ?? "audio/wav" },
  });
});
