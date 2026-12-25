// Озвучення сайту: пакет реплік -> один WAV (Gemini TTS); op=transcribe -> тексти із записів (перевірка якості).
// Доступ: лише сервер сайту (service role / secret key Supabase). Ключ Gemini живе тут, у секретах Edge Functions.
// Копія в репо: supabase/functions/tts/index.ts (docs/AUDIO_SITE.md).
const MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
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

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await allowed(req))) return json({ error: "Server only" }, 403);
  const key = (Deno.env.get("GEMINI_API_KEY") ?? Deno.env.get("Gemini"))?.trim();
  // deno-lint-ignore no-explicit-any
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (!key) return json({ error: "Gemini key is not set" }, 400);
  const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };

  if (b?.op === "transcribe") {
    // кілька записів одним запитом: безкоштовний рівень рахує запити, а не слова
    if (!Array.isArray(b.audios) || !b.audios.length || b.audios.length > 40) return json({ error: "Need audios (base64[], 1-40)" }, 400);
    const r = await fetch(`${API}/models/gemini-flash-latest:generateContent`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        contents: [{ parts: [
          // deno-lint-ignore no-explicit-any
          ...b.audios.flatMap((data: any, i: number) => [{ text: `Recording ${i + 1}:` }, { inlineData: { mimeType: "audio/mpeg", data } }]),
          { text: `Transcribe each of the ${b.audios.length} recordings verbatim (language: ${b.language ?? "pl"}). Write exactly what is heard, even if it is wrong, cut off or not a word. Return a JSON array of ${b.audios.length} strings, in order.` },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: { type: "ARRAY", items: { type: "STRING" } } },
      }),
    });
    const out = await r.json().catch(() => null);
    if (!r.ok) return json({ error: "Gemini error", status: r.status, message: out?.error?.message ?? null }, r.status < 500 ? r.status : 502);
    // deno-lint-ignore no-explicit-any
    const text = (out?.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
    try { return json({ texts: JSON.parse(text) }); } catch { return json({ error: "Bad transcript", text: text.slice(0, 300) }, 502); }
  }

  // turns: [{ text, voice, style? }] — усі репліки одним записом, між ними довга пауза (сайт за нею ріже)
  const model = b?.model ?? MODELS[0];
  if (!MODELS.includes(model)) return json({ error: "Unknown model" }, 400);
  // deno-lint-ignore no-explicit-any
  const turns: any[] = Array.isArray(b?.turns) ? b.turns : [];
  if (!turns.length || turns.length > 40 || turns.some((t) => typeof t?.text !== "string" || !t.text.trim() || typeof t?.voice !== "string")) {
    return json({ error: "Need turns [{text, voice}] (1-40)" }, 400);
  }
  if (turns.reduce((n, t) => n + t.text.length, 0) > 5000) return json({ error: "Text too long" }, 400);
  const voices = [...new Set(turns.map((t) => t.voice as string))];
  if (voices.length > 10) return json({ error: "Ten voices at most" }, 400);
  const r = await fetch(`${API}/interactions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      input: [{ type: "user_input", content: turns.map((t, i) => {
        const meta = { ...(voices.length > 1 ? { speaker: t.voice } : {}), ...(t.style ? { style: String(t.style) } : {}) };
        return {
          type: "text",
          text: i < turns.length - 1 ? `${t.text} <long pause>` : t.text,
          ...(Object.keys(meta).length ? { annotations: [{ type: "speech_metadata", ...meta }] } : {}),
        };
      }) }],
      response_format: { type: "audio" },
      generation_config: { speech_config: voices.length > 1 ? { speakers: voices.map((v) => ({ speaker: v, voice: v })) } : [{ voice: voices[0] }] },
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
