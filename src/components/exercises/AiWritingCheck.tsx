"use client";

import { useEffect, useState } from "react";
import { useT, useLocale } from "@/i18n/client";
import { getAccessToken } from "@/lib/embed-auth";
import type { WritingCheck } from "@/lib/writing-check";
import { isSentencesTask, targetWords } from "@/lib/writing-kind";

export type AiResult = { text: string; grade: WritingCheck };

/**
 * «Перевірити як на іспиті»: AI оцінює письмову відповідь за критеріями іспиту (державний / telc),
 * показує бали за кожен критерій, помилки з виправленнями й виправлений текст.
 * Остаточну оцінку ставить викладач — це орієнтир, як у пробних іспитах.
 */
export function AiWritingCheck({
  lessonId,
  itemKey,
  prompt,
  text,
  initial = null,
  onResult,
}: {
  lessonId: string;
  itemKey: string;
  prompt: string;
  text: string;
  /** збережена раніше перевірка (чернетка письмової відповіді) — показуємо одразу після перезавантаження */
  initial?: AiResult | null;
  /** нова оцінка: WrittenAnswer кладе її в чернетку, і її бачить викладач у «Дивитися учня» */
  onResult?: (r: AiResult) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<AiResult | null>(initial);
  useEffect(() => {
    if (initial && !res) setRes(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const stale = res !== null && res.text !== trimmed;
  const light = isSentencesTask(prompt, words, !!targetWords(prompt));

  async function run() {
    setErr(null);
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("auth");
      const r = await fetch("/api/writing/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          lessonId,
          itemKey,
          prompt,
          text: trimmed,
          locale,
        }),
      });
      const j = (await r.json().catch(() => ({}))) as {
        grade?: WritingCheck;
        error?: string;
      };
      if (!r.ok || !j.grade) throw new Error(j.error ?? String(r.status));
      setRes({ text: trimmed, grade: j.grade });
      onResult?.({ text: trimmed, grade: j.grade });
    } catch (e) {
      const m = (e as Error).message;
      setErr(
        m === "auth" || m === "unauthorized"
          ? t("Увійди в акаунт, щоб перевірити текст.")
          : m === "limit"
            ? t(
                "На сьогодні перевірок досить — спробуй завтра або надішли текст викладачеві.",
              )
            : m === "too_short"
              ? t("Напиши хоча б кілька речень — тоді є що оцінювати.")
              : t("Не вдалося перевірити. Спробуй ще раз за хвилину."),
      );
    } finally {
      setBusy(false);
    }
  }

  const g = res?.grade;
  return (
    <div className="wc">
      <div className="wc-row">
        <button
          type="button"
          className="wc-btn"
          disabled={busy || words < 5}
          onClick={() => void run()}
          data-role="ai-check"
        >
          {busy
            ? t("Перевіряю…")
            : g && !stale
              ? t("🤖 Перевірити ще раз")
              : light
                ? t("🤖 Перевірити речення")
                : t("🤖 Перевірити як на іспиті")}
        </button>
        <span className="wc-hint">
          {words < 5
            ? t("Напиши кілька речень — і AI їх перевірить.")
            : light
              ? t("AI знайде граматичні й смислові помилки в кожному реченні")
              : t("{n} слів · оцінка орієнтовна, остаточно оцінює викладач", {
                  n: words,
                })}
        </span>
      </div>
      {err && <p className="wc-err">{err}</p>}
      {g && <GradeCard g={g} stale={stale} />}
    </div>
  );
}

/** Картка AI-оцінки: та сама в учня (під полем) і в викладача («Дивитися учня», лише показ) */
export function GradeCard({ g, stale = false }: { g: WritingCheck; stale?: boolean }) {
  const t = useT();
  const [showImproved, setShowImproved] = useState(false);
  return (
        <section
          className={`wc-card${stale ? " is-stale" : ""}`}
          aria-live="polite"
        >
          <header className="wc-head">
            <div
              className={`wc-score ${(g.form === "sentences" ? g.points === g.max : g.pass) ? "ok" : "no"}`}
            >
              <b>
                {fmt(g.points)}/{g.max}
              </b>
              <span>{g.pct}%</span>
            </div>
            <div className="wc-head-text">
              <p className="wc-title">
                {g.form === "sentences"
                  ? t("Перевірка речень: граматика й сенс")
                  : g.kind === "telc"
                    ? t("Як на telc B1")
                    : t("Як на державному іспиті {lvl}", { lvl: g.level })}
                {g.form === "sentences" ? (
                  <span
                    className={`wc-badge ${g.points === g.max ? "ok" : "no"}`}
                  >
                    {g.points === g.max
                      ? t("усе правильно")
                      : t("є що виправити")}
                  </span>
                ) : (
                  <span className={`wc-badge ${g.pass ? "ok" : "no"}`}>
                    {g.pass
                      ? t("зараховано (≥ 60%)")
                      : t("поки не зараховано (< 60%)")}
                  </span>
                )}
              </p>
              <p className="wc-meta">
                {g.form === "sentences"
                  ? t("{ok} з {n} речень без помилок", {
                      ok: g.points,
                      n: g.max,
                    })
                  : t("{n} слів", { n: g.words })}
                {g.target
                  ? ` · ${t("потрібно")} ${g.target.min ?? ""}${g.target.min && g.target.max ? "–" : ""}${g.target.max ?? ""}`
                  : ""}
                {stale ? ` · ${t("текст змінився — перевір ще раз")}` : ""}
              </p>
            </div>
          </header>
          {g.comment && <p className="wc-comment">{g.comment}</p>}
          {g.criteria.length > 0 && (
            <ul className="wc-crit">
              {g.criteria.map((c) => (
                <li key={c.id}>
                  <div className="wc-crit-top">
                    <span>{c.name}</span>
                    <b>
                      {fmt(c.points)}/{c.max}
                    </b>
                  </div>
                  <span className="wc-bar">
                    <i
                      style={{
                        width: `${c.max ? (c.points / c.max) * 100 : 0}%`,
                      }}
                      className={c.points / c.max >= 0.6 ? "ok" : "no"}
                    />
                  </span>
                  {c.comment && <p>{c.comment}</p>}
                </li>
              ))}
            </ul>
          )}
          {g.corrections.length > 0 && (
            <>
              <p className="wc-sub">
                {g.form === "sentences"
                  ? t("Речення з помилками")
                  : t("Помилки й виправлення")}
              </p>
              <ul className="wc-fix">
                {g.corrections.map((x, i) => (
                  <li key={i}>
                    <s>{x.wrong}</s> → <b>{x.right}</b>
                    {x.why && <span>{x.why}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {g.improved && (
            <>
              <button
                type="button"
                className="wc-link"
                onClick={() => setShowImproved((v) => !v)}
              >
                {showImproved
                  ? t("Сховати виправлений текст")
                  : t("Показати виправлений текст")}
              </button>
              {showImproved && <p className="wc-improved">{g.improved}</p>}
            </>
          )}
        </section>
  );
}

const fmt = (n: number) =>
  Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
