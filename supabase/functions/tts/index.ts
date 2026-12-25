// Озвучення сайту: одна репліка -> WAV (Gemini TTS); op=transcribe -> текст із запису (перевірка якості).
// Доступ: лише сервер сайту (service role / secret key Supabase). Ключ Gemini живе тут, у секретах Edge Functions.
// Копія в репо: supabase/functions/tts/index.ts (docs/AUDIO_SITE.md).
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
/** Проба Azure Speech (25.12.2026): голос "Zofia" -> pl-PL-ZofiaNeural. */
const AZURE = "azure-neural";
const AZURE_LOCALES: Record<string, string> = { pl: "pl-PL", ka: "ka-GE", uk: "uk-UA" };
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

async function azure(text: string, voice: string, language: string): Promise<Response> {
  const key = Deno.env.get("AZURE_SPEECH_KEY")?.trim();
  // регіон могли вписати назвою з порталу: "West Europe" -> westeurope
  const region = Deno.env.get("AZURE_SPEECH_REGION")?.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!key || !region) return json({ error: `Not set: ${[!key && "AZURE_SPEECH_KEY", !region && "AZURE_SPEECH_REGION"].filter(Boolean).join(", ")}` }, 400);
  const locale = AZURE_LOCALES[language];
  if (!locale || !/^[A-Za-z]+$/.test(voice)) return json({ error: `No Azure voice ${voice} for ${language}` }, 400);
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
      "User-Agent": "tts",
    },
    body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${locale}-${voice}Neural"><prosody rate="-5%">${safe}</prosody></voice></speak>`,
  });
  if (!r.ok) return json({ error: "Azure error", status: r.status, message: (await r.text()).slice(0, 200) }, r.status < 500 ? r.status : 502);
  return new Response(await r.arrayBuffer(), { headers: { "Content-Type": "audio/wav" } });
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
  if (model !== AZURE && !MODELS.includes(model)) return json({ error: "Unknown model" }, 400);
  if (typeof b?.text !== "string" || !b.text.trim() || b.text.length > 4000 || typeof b?.voice !== "string") {
    return json({ error: "Need text (<= 4000) and voice" }, 400);
  }
  if (model === AZURE) return await azure(b.text, b.voice, b.language ?? "pl");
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
