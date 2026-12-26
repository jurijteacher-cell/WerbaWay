'use client';


import { useT } from '@/i18n/client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import {
  clearMessages,
  getServerState,
  getState,
  requestPasswordReset,
  signIn,
  signOut,
  signUp,
  subscribe,
} from '@/lib/embed-auth';
import {
  EMBED_RESULTS_ENABLED,
  getServerState as trackerServer,
  getState as trackerState,
  subscribe as trackerSubscribe,
} from '@/lib/embed-tracker';

/** Embeds where answers are checked and recorded */
const TRACKED = /^\/embed\/[^/]+\/(grammar|hw|exam|mock-exam|grammar-board)(\/|$)/;
/** Only the mock exam requires an account; elsewhere logging in is optional */
const REQUIRED = /^\/embed\/[^/]+\/mock-exam(\/|$)/;

type Mode = 'login' | 'register' | 'forgot';

/**
 * Account bar in the notebook brand bar + a login wall on tracked embeds.
 * Embed-only: nb-* classes / --nb-* vars only.
 */
export function AccountBar() {
  const pathname = usePathname() ?? '';
  const a = useSyncExternalStore(subscribe, getState, getServerState);
  const t = useSyncExternalStore(trackerSubscribe, trackerState, trackerServer);
  const [open, setOpen] = useState(false);
  // на сторінці сайту учень уже ввійшов і бачить себе в меню — другого рядка «хто я» не треба (Юра, 26.12.2026)
  const [inPage, setInPage] = useState(false);
  useEffect(() => setInPage(document.documentElement.classList.contains('ww-inpage')), []);

  if (!EMBED_RESULTS_ENABLED || !TRACKED.test(pathname)) return null;
  if (!a.ready) return null;

  if (!a.userId) {
    if (REQUIRED.test(pathname)) return <LoginWall />;
    if (inPage) return null;
    return (
      <>
        <div className="nb-codebar nb-codebar-ask">
          <span>
            {t.pending > 0
              ? `Zaloguj się, żeby zapisać wyniki (${t.pending})`
              : 'Zaloguj się, żeby zapisywać wyniki'}
          </span>
          <button type="button" className="nb-btn" onClick={() => setOpen(true)}>
            Zaloguj się
          </button>
        </div>
        {open ? <LoginWall onClose={() => setOpen(false)} /> : null}
      </>
    );
  }

  if (inPage) return t.error ? <span className="nb-codebar-err">{t.error}</span> : null;

  return (
    <div className="nb-codebar" title="Twoje odpowiedzi widzi nauczyciel">
      <span>
        {a.role === 'teacher' ? '👩‍🏫 tryb nauczyciela' : <>👤 {a.name ?? a.email}</>}
        {a.role !== 'teacher' ? (t.pending > 0 ? ' · zapisuję…' : ' · ✓') : null}
      </span>
      {a.info ? <span className="nb-codebar-hint">{a.info}</span> : null}
      {t.error ? <span className="nb-codebar-err">{t.error}</span> : null}
      {a.mode === 'embed' && (
        <button type="button" className="nb-codebar-link" onClick={() => void signOut()}>
          {a.role === 'teacher' ? 'wyjdź' : 'wyloguj'}
        </button>
      )}
    </div>
  );
}

function LoginWall({ onClose }: { onClose?: () => void }) {
  const t = useT();
  const a = useSyncExternalStore(subscribe, getState, getServerState);
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);

  const go = (m: Mode) => {
    setMode(m);
    setDone(null);
    setLocalErr(null);
    clearMessages();
  };

  const submit = async () => {
    setLocalErr(null);
    setDone(null);
    if (mode === 'login') {
      await signIn(email, password);
    } else if (mode === 'forgot') {
      if (await requestPasswordReset(email)) {
        setDone(t("Wysłaliśmy link do zmiany hasła. Sprawdź pocztę (także spam). / Надіслали посилання для зміни пароля — перевір пошту (і спам)."));
      }
    } else {
      if (!firstName.trim() || !lastName.trim()) {
        setLocalErr(t("Podaj imię i nazwisko. / Вкажи ім’я та прізвище."));
        return;
      }
      if (password.length < 8) {
        setLocalErr(t("Hasło: minimum 8 znaków. / Пароль: мінімум 8 символів."));
        return;
      }
      if (password !== password2) {
        setLocalErr(t("Hasła nie są takie same. / Паролі не збігаються."));
        return;
      }
      const r = await signUp({ email, password, firstName, lastName });
      if (r === 'confirm-mail') {
        setDone(t("Wysłaliśmy link potwierdzający. Kliknij go, potem wróć tutaj i zaloguj się. / Надіслали лист із посиланням — підтверди пошту, потім повернись і увійди."));
        setMode('login');
      }
    }
  };

  const err = localErr ?? a.error;

  return (
    <div
      className="nb-authwall"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nb-auth-title"
      onClick={onClose ? (e) => e.target === e.currentTarget && onClose() : undefined}
    >
      <form
        className="nb-authcard"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {onClose ? (
          <button type="button" className="nb-authclose" aria-label="Zamknij" onClick={onClose}>
            ✕
          </button>
        ) : null}
        <h2 id="nb-auth-title">
          {mode === 'login' ? 'Zaloguj się' : mode === 'register' ? 'Załóż konto' : 'Nie pamiętam hasła'}
        </h2>
        <p className="nb-authlead">
          {mode === 'forgot'
            ? t("Podaj e-mail — wyślemy link do ustawienia nowego hasła. / Вкажи e-mail — надішлемо посилання для нового пароля.")
            : t("Twoje wyniki zapisują się na koncie, a nauczyciel widzi postępy. / Результати зберігаються в акаунті, викладач бачить прогрес.")}
        </p>

        {mode === 'register' ? (
          <div className="nb-authrow">
            <input
              className="nb-blank"
              placeholder={t("Imię / Ім’я")}
              autoComplete="given-name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              maxLength={40}
            />
            <input
              className="nb-blank"
              placeholder={t("Nazwisko / Прізвище")}
              autoComplete="family-name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              maxLength={40}
            />
          </div>
        ) : null}

        <input
          className="nb-blank"
          type="email"
          placeholder="E-mail"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {mode !== 'forgot' ? (
          <input
            className="nb-blank"
            type="password"
            placeholder={mode === 'register' ? t("Hasło (min. 8) / Пароль") : t("Hasło / Пароль")}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        ) : null}
        {mode === 'register' ? (
          <input
            className="nb-blank"
            type="password"
            placeholder={t("Powtórz hasło / Повтори пароль")}
            autoComplete="new-password"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
            required
          />
        ) : null}

        {err ? <p className="nb-authmsg nb-authmsg-err">{err}</p> : null}
        {done ? <p className="nb-authmsg nb-authmsg-ok">{done}</p> : null}

        <button type="submit" className="nb-btn" disabled={a.busy || !email.trim()}>
          {a.busy ? '…' : mode === 'login' ? 'Zaloguj' : mode === 'register' ? 'Utwórz konto' : 'Wyślij link'}
        </button>

        <div className="nb-authlinks">
          {mode !== 'login' ? (
            <button type="button" className="nb-codebar-link" onClick={() => go('login')}>
              mam konto — zaloguj
            </button>
          ) : (
            <>
              <button type="button" className="nb-codebar-link" onClick={() => go('register')}>
                załóż konto
              </button>
              <button type="button" className="nb-codebar-link" onClick={() => go('forgot')}>
                nie pamiętam hasła
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
