import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import { ChromeContext, PhoneFrame, type ChromeActions, type NavKey } from './components/chrome';
import { SaveContext, type SaveApi, type SaveKind } from './components/save';
import { BookHandoffContext } from './components/bet';
import { AutofillContext, SAMPLES } from './components/autofill';
import { FeedScreen } from './screens/FeedScreen';
import { BetIdeaScreen } from './screens/BetIdeaScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { CappersScreen } from './screens/CappersScreen';
import { InboxScreen } from './screens/InboxScreen';
import { SavedScreen, type SavedEntry } from './screens/SavedScreen';
import { BoardScreen } from './screens/BoardScreen';
import { ThreadScreen, type ThreadRoot } from './screens/ThreadScreen';
import { SearchScreen } from './screens/SearchScreen';
import { GameScreen, LiveGameScreen } from './screens/GameScreen';
import { SplashScreen } from './screens/SplashScreen';
import { EnterInfoScreen } from './screens/EnterInfoScreen';
import { CodeScreen } from './screens/CodeScreen';
import { NameScreen } from './screens/NameScreen';
import { AgeStopScreen, BirthdayScreen } from './screens/BirthdayScreen';
import { HandleScreen } from './screens/HandleScreen';
import { PinCreateScreen, PinUnlockScreen } from './screens/PinScreens';
import { OnboardFollowScreen, SuccessScreen } from './screens/OnboardScreens';
import { isOnGame } from './domain/game';
import type { Game, ThreadRef } from './domain/types';
import * as fx from './fixtures';
import { REPLAY, feedFor, replyCount, toast, usePersistedSaves, usePrototype } from './prototype/store';
import { useRoute, type AuthStep, type Route } from './prototype/router';
import { ToastBanner, HandoffSheet } from './prototype/overlays';
import { ControlPanel } from './prototype/ControlPanel';
import { FeedbackButton, FeedbackSheet, WelcomeSheet } from './prototype/Welcome';
import { routeLabel } from './prototype/manifest';
import { AuthContext, useAuthAdapter } from './auth/types';
import { DemoAuthProvider, type DemoSeed } from './auth/demo';
import { DemoAccountContext } from './auth/account';
import { gate as gateFor, SIGNED_OUT_STEPS } from './auth/gate';
import { RELOCK_AFTER_MS, displayNameOf, maskIdentifier, phoneDigits, toIsoDate, type Identifier, type Ymd } from './auth/format';
import { useLiveCappers } from './live/cappers';
import { AccountScreen } from './screens/AccountScreen';
import { PersonalInfoScreen } from './screens/PersonalInfoScreen';
import { PinChangeScreen, SecurityScreen } from './screens/SecurityScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { AccountSettingsContext, initials, shareLink } from './account/types';
import { useDemoAccountSettings } from './account/demo';
import { withAppPin } from './account/withAppPin';
import { useLiveAccount } from './live/account';
import { ReviewScreen } from './screens/ReviewScreen';
import { useReview } from './live/review';

const people = [...fx.handicappers, fx.engine, ...fx.users];
const DEFAULT: Route = { name: 'tab', tab: 'feed' };
const auth$ = (step: AuthStep): Route => ({ name: 'auth', step });

/** What sign-up has collected so far. Held in memory only, until the account exists. */
interface Draft {
  first: string;
  last: string;
  birth: Ymd | null;
  handle: string;
}
const EMPTY_DRAFT: Draft = { first: '', last: '', birth: null, handle: '' };

/**
 * The prototype. main.tsx wraps it in the real (Clerk) auth provider when a
 * publishable key is set; everywhere else — Storybook, no key — it runs on demo auth.
 */
export default function App({ demo, initialUnlocked }: { demo?: DemoSeed; initialUnlocked?: boolean } = {}) {
  const provided = useContext(AuthContext);
  if (provided) return <Prototype persist />;
  // A seeded demo (Storybook) keeps saves in memory so stories stay the same every time.
  return (
    <DemoAuthProvider seed={demo}>
      <Prototype initialUnlocked={initialUnlocked} persist={!demo} />
    </DemoAuthProvider>
  );
}

function Prototype({ initialUnlocked = false, persist = false }: { initialUnlocked?: boolean; persist?: boolean }) {
  const auth = useAuthAdapter();
  const demoAccount = useContext(DemoAccountContext);
  const liveAccount = useLiveAccount(auth, !demoAccount);
  const account = demoAccount ?? liveAccount;
  const acct = account.state;
  const demo = auth.kind === 'demo';
  const [s, dispatch] = usePrototype();
  const { route, go, replace, back } = useRoute();
  const phone = useMediaQuery('(max-width: 600px)');
  const signedIn = auth.status === 'signedIn';
  const step = route.name === 'auth' ? route.step : null;
  const say = useCallback((title: string, msg: string) => dispatch({ type: 'toast', toast: toast(title, msg) }), [dispatch]);

  // With a real session and a saved profile, handicappers and follows are live (Supabase); otherwise fixtures.
  const live = useLiveCappers(auth, acct.complete, (msg) => say('Something went wrong', msg));
  const cappers = live.handicappers ?? fx.handicappers;
  const following = live.active ? (live.following ?? []) : s.following;
  const toggleFollow = (id: string) => (live.active ? void live.toggleFollow(id) : dispatch({ type: 'toggleFollow', id }));
  // Review queue (owner only): demo fixtures on demo auth, the admin-checked RPCs for a real session.
  const review = useReview(auth);

  // Account & settings (☰): real (Clerk + Supabase) when main.tsx provides it, demo fixtures otherwise.
  // The PIN pieces go through `account` (the same PIN the unlock screen checks).
  const realSettings = useContext(AccountSettingsContext);
  /** Whose saves (and demo Favorites) this device keeps across reloads; null = memory only. */
  const persistFor = persist && signedIn ? (auth.user?.id ?? null) : null;
  const demoSettings = useDemoAccountSettings(undefined, realSettings ? null : persistFor);
  const settings = withAppPin(realSettings ?? demoSettings, account);
  /** Security lock off (saved in profile_settings): no "Enter your PIN" on open. */
  const lockOff = settings.account.status === 'ready' && !settings.account.lock;
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // ---- Saved (♥) ---------------------------------------------------------------------------
  // Hearted handicappers ARE Favorites (Account & settings; Supabase in the real app), so the two
  // stay in sync. Bets, moments and games are fixture data: saved in the prototype store, on this
  // device per signed-in user, until real bets are live.
  usePersistedSaves(s, dispatch, persistFor);
  const favorites = settings.account.favorites;
  /** Hearts flip at once; the Favorites write catches up (or flips back with a toast). */
  const [favPending, setFavPending] = useState<Record<string, { on: boolean; at: string }>>({});
  const isFavorite = (id: string) => favPending[id]?.on ?? favorites.includes(id);
  const setFavorite = async (id: string, on: boolean) => {
    setFavPending((p) => ({ ...p, [id]: { on, at: new Date().toISOString() } }));
    const r = on ? await settings.addFavorite(id) : await settings.removeFavorite(id);
    setFavPending((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
    if (!r.ok) say('Couldn’t update Saved', r.error);
  };
  const isSaved = (kind: SaveKind, id: string) => (kind === 'capper' ? isFavorite(id) : s.saved.items.some((x) => x.kind === kind && x.id === id));
  const toggleSave = (kind: SaveKind, id: string) =>
    kind === 'capper' ? void setFavorite(id, !isFavorite(id)) : dispatch({ type: 'toggleSave', kind, id, at: new Date().toISOString() });
  const saveApi: SaveApi = { isSaved, toggle: toggleSave };
  const favIds = [...new Set([...favorites, ...Object.keys(favPending)])].filter(isFavorite);
  const savedEntries: SavedEntry[] = [
    ...s.saved.items,
    ...favIds.map((id) => ({ kind: 'capper' as const, id, savedAt: settings.account.favoritedAt?.[id] ?? favPending[id]?.at })),
  ];
  const unread = s.notices.filter((n) => !n.read).length;
  // The top bar (🔔 Inbox, 🔍 Search) and the Account tab's avatar, on every tab.
  const acc = settings.account;
  const meReady = signedIn && acc.status === 'ready';
  const mePhoto = meReady ? acc.photoUrl : null;
  const meInitials = meReady ? initials(acc).replace('?', '') : '';
  const chrome = useMemo<ChromeActions>(
    () => ({
      onInbox: () => go({ name: 'inbox' }),
      onSearch: () => go({ name: 'search' }),
      unread,
      me: meReady ? { photoUrl: mePhoto, initials: meInitials } : null,
    }),
    [go, unread, meReady, mePhoto, meInitials],
  );

  // ---- auth state (memory only) ----------------------------------------------------------
  /** Where to land after log-in: the link the visitor came in on. */
  const next = useRef<Route>(route.name === 'auth' ? DEFAULT : route);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const draftReady = !!(draft.first && draft.birth && draft.handle);
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  const [freshLogin, setFreshLogin] = useState(false);
  const [forgotPin, setForgotPin] = useState(false);
  const [lockedOut, setLockedOut] = useState(false);
  // Demo deep links / "Jump to" straight to onboarding show it.
  const [newAccount, setNewAccount] = useState(() => demo && step === 'onboard');
  const [celebrate, setCelebrate] = useState(false);
  /** The identifier to pre-fill after a forgot-PIN / lock-out log-out. */
  const [lastId, setLastId] = useState<Identifier | null>(null);
  const [startNotice, setStartNotice] = useState<string | null>(null);
  const [pinTry, setPinTry] = useState<{ n: number; error?: string; left?: number | null }>({ n: 0 });
  const [saving, setSaving] = useState(false);
  /** A failed profile save waits for a new handle instead of retrying in a loop. */
  const [saveError, setSaveError] = useState<string | null>(null);

  const g = gateFor({ status: auth.status, account: acct, unlocked: unlocked || lockOff, freshLogin, forgotPin, newAccount, lockedOut, draftReady });

  // Redirect to whatever step the gate requires; remember app links for after log-in.
  useEffect(() => {
    if (g.kind === 'steps') {
      if (step && g.allowed.includes(step)) return;
      if (route.name !== 'auth') next.current = route;
      replace(auth$(g.target));
    } else if (g.kind === 'in' && route.name === 'auth' && !celebrate) {
      replace(next.current);
    }
  }, [g, step, route, replace, celebrate]);

  // Coming back after 5+ minutes in the background asks for the PIN again.
  useEffect(() => {
    let hiddenAt = 0;
    const on = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS) setUnlocked(false);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // Auth requests: busy/error go to the screens as props.
  const [authBusy, setAuthBusy] = useState(false);
  const [sending, setSending] = useState(false);
  // Messages belong to the step they were raised on, so they vanish when you move on.
  const [message, setMessage] = useState<{ step: string; error?: string; notice?: string } | null>(null);
  const authError = message && message.step === step ? (message.error ?? null) : null;
  const notice = message && message.step === step ? (message.notice ?? null) : null;
  const clearError = () => authError && setMessage(null);
  const run = useCallback(async <R extends { ok: boolean; error?: string }>(at: string, request: Promise<R>, onOk: (r: Extract<R, { ok: true }>) => void) => {
    setAuthBusy(true);
    setMessage(null);
    try {
      const r = await request;
      if (r.ok) onOk(r as Extract<R, { ok: true }>);
      else setMessage({ step: at, error: r.error ?? 'Something went wrong. Try again.' });
    } catch (e) {
      setMessage({ step: at, error: (e as Error)?.message || 'Something went wrong. Try again.' });
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const identifierOfUser = useCallback((): Identifier | null => {
    const u = auth.user;
    if (u?.phone) return { kind: 'phone', value: phoneDigits(u.phone) };
    if (u?.email) return { kind: 'email', value: u.email };
    return auth.pending;
  }, [auth.user, auth.pending]);

  /** Log out and reset everything this tab remembers about the session. */
  const signOut = useCallback(async () => {
    await auth.signOut();
    dispatch({ type: 'signOut' });
    setUnlocked(false);
    setFreshLogin(false);
    setNewAccount(false);
    setDraft(EMPTY_DRAFT);
    setSaveError(null);
    setPinTry({ n: 0 });
  }, [auth, dispatch]);

  /** Too many wrong PINs (or a locked PIN found on open): log out and explain. */
  const lockOut = useCallback(async () => {
    setLastId(identifierOfUser());
    setLockedOut(true);
    setForgotPin(true);
    setFreshLogin(false);
    await signOut();
  }, [identifierOfUser, signOut]);
  useEffect(() => {
    if (g.kind === 'lockout') void lockOut();
  }, [g.kind, lockOut]);

  const forgot = async () => {
    setLastId(identifierOfUser());
    setForgotPin(true);
    setStartNotice('Log in with a code, then create a new PIN.');
    await signOut();
    replace(auth$('start'));
  };

  // ---- profile save (after the code, or from the handle step when already logged in) ----------
  const saveProfile = useCallback(
    async (d: Draft) => {
      if (!d.birth) return;
      setSaving(true);
      setSaveError(null);
      const r = await account.saveProfile({ handle: d.handle, displayName: displayNameOf(d.first, d.last), birthdate: toIsoDate(d.birth) });
      setSaving(false);
      if (r.ok) return;
      setSaveError(r.message);
      if (r.error === 'under_21') replace(auth$('under21'));
      else replace(auth$('handle'));
    },
    [account, replace],
  );
  useEffect(() => {
    if (signedIn && acct.status === 'ready' && !acct.complete && draftReady && !saving && !saveError) void saveProfile(draft);
  }, [signedIn, acct.status, acct.complete, draftReady, saving, saveError, draft, saveProfile]);

  /** Demo "Jump to": put the demo session in the state that screen needs, then go. */
  const jump = async (r: Route) => {
    if (demo && r.name === 'auth') {
      if (SIGNED_OUT_STEPS.includes(r.step) && signedIn) await signOut();
      if (r.step === 'unlock') setUnlocked(false);
      if (r.step === 'pin') {
        setForgotPin(true);
        setFreshLogin(true);
      }
      if (r.step === 'onboard') setNewAccount(true);
    }
    go(r);
  };
  const helpToast = () => say('Need a hand?', 'Help isn’t set up yet in this beta. Ask whoever invited you.');

  // During a live replay only the moments that have "aired" exist yet.
  const aired = s.live ? new Set(REPLAY.slice(0, s.live.index + 1).map((m) => m.id)) : null;
  const visibleIdeas = aired ? s.ideas.filter((i) => aired.has(i.momentId) || fx.momentById(i.momentId).source.kind === 'x') : s.ideas;
  const count = (ref: ThreadRef) => replyCount(s, ref);

  const openIdea = (id: string) => go({ name: 'idea', id });
  const openThread = (ref: ThreadRef) => go({ name: 'thread', kind: ref.kind, id: ref.id });
  const capperById = (id: string) => cappers.find((h) => h.id === id);
  const nav = (tab: NavKey) => go(tab === 'account' ? { name: 'account' } : { name: 'tab', tab });
  const hasGame = (g: Game) => !!fx.feedIdFor(g);
  const openGame = (g: Game) => {
    const id = fx.feedIdFor(g);
    if (id) go({ name: 'game', id });
  };
  /** Board: "All games", or "My bets" (#/bets — it was the My Bets tab). The toggle swaps the URL in place. */
  const board = (view: 'games' | 'mine') => (
    <BoardScreen
      ideas={visibleIdeas}
      tailed={s.ideas.filter((i) => i.myVote === 'tail')}
      view={view}
      onViewChange={(v) => replace(v === 'mine' ? { name: 'bets' } : { name: 'tab', tab: 'board' })}
      handicappers={cappers}
      onOpenIdea={(i) => openIdea(i.id)}
      onOpenGame={openGame}
      hasGame={hasGame}
      onNavigate={nav}
    />
  );
  const startLive = () => {
    dispatch({ type: 'liveStart' });
    go({ name: 'tab', tab: 'feed' });
  };


  let screen: ReactNode = null;
  const spinner = (
    <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
      <CircularProgress aria-label="Loading" />
    </Box>
  );
  const destination = auth.pending ? maskIdentifier(auth.pending) : 'your phone';
  // Nothing from the app renders until the gate says so (no flash of the feed before the PIN).
  const showAuth = g.kind === 'steps' && step !== null && g.allowed.includes(step);
  if (celebrate) {
    screen = <SuccessScreen title="You’re all set!" />;
  } else if (g.kind === 'wait' || g.kind === 'lockout' || (g.kind === 'steps' && !showAuth) || (g.kind === 'in' && route.name === 'auth')) {
    screen = spinner;
  } else if (g.kind === 'error') {
    screen = (
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', px: 3, gap: 2 }}>
        <Typography variant="h5">Couldn’t load your account</Typography>
        <Typography color="text.secondary">Check your connection and try again. ({g.message})</Typography>
        <Button variant="contained" onClick={account.reload}>Try again</Button>
        <Button onClick={() => void signOut()}>Log out</Button>
      </Box>
    );
  } else if (route.name === 'auth') {
    switch (route.step) {
      case 'welcome':
        screen = <SplashScreen onStart={() => go(auth$('start'))} onLogin={() => go(auth$('start'))} />;
        break;
      case 'start':
        screen = (
          <EnterInfoScreen
            key={lastId ? `${lastId.kind}-${lastId.value}` : 'start'}
            initialMode={lastId?.kind ?? auth.pending?.kind ?? 'phone'}
            initialValue={lastId?.value ?? auth.pending?.value ?? ''}
            busy={authBusy}
            error={authError}
            notice={startNotice}
            onEdit={clearError}
            onBack={back}
            onHelp={helpToast}
            onTerms={() => say('Terms and Privacy', 'The beta’s terms and privacy policy are on the way.')}
            onNext={(id) =>
              void run('start', auth.start(id), (r) => {
                setLastId(null);
                setDraft({ ...EMPTY_DRAFT });
                setSaveError(null);
                go(auth$(r.next === 'code' ? 'code' : 'name'));
              })
            }
          />
        );
        break;
      case 'code':
        screen = (
          <CodeScreen
            destination={destination}
            via={auth.pending?.kind === 'email' ? 'email' : 'text'}
            busy={authBusy}
            sending={sending}
            error={authError}
            notice={notice}
            sampleCode={demo ? SAMPLES.code : undefined}
            onEdit={clearError}
            onBack={back}
            onHelp={helpToast}
            onSubmit={(code) => {
              const signingUp = auth.flow === 'signUp';
              // Set before verifying: the session goes live inside verifyCode(), and the gate must
              // already know this is a fresh code log-in (PIN reset allowed) and whether to onboard.
              setFreshLogin(true);
              setNewAccount(signingUp);
              void (async () => {
                await run('code', auth.verifyCode(code), () => {
                  setStartNotice(null);
                  setLockedOut(false);
                  dispatch({ type: 'signIn', fresh: signingUp });
                });
              })();
            }}
            onResend={async () => {
              setSending(true);
              setMessage(null);
              const r = await auth.resendCode();
              setSending(false);
              setMessage(r.ok ? { step: 'code', notice: 'We sent a new code.' } : { step: 'code', error: r.error });
            }}
          />
        );
        break;
      case 'name':
        screen = (
          <NameScreen
            initial={{ first: draft.first || auth.user?.firstName || '', last: draft.last || auth.user?.lastName || '' }}
            onBack={signedIn ? undefined : back}
            onNext={(n) => {
              setDraft((d) => ({ ...d, first: n.first, last: n.last }));
              go(auth$('birthday'));
            }}
          />
        );
        break;
      case 'birthday':
        screen = (
          <BirthdayScreen
            onBack={back}
            onNext={(birth) => {
              setDraft((d) => ({ ...d, birth }));
              go(auth$('handle'));
            }}
            onTooYoung={() => {
              setDraft((d) => ({ ...d, birth: null }));
              go(auth$('under21'));
            }}
          />
        );
        break;
      case 'under21':
        screen = <AgeStopScreen onBack={back} onSignOut={signedIn ? () => void signOut() : undefined} />;
        break;
      case 'handle':
        screen = (
          <HandleScreen
            initialHandle={draft.handle || acct.profile?.handle || ''}
            check={account.checkHandle}
            firstName={draft.first}
            lastName={draft.last}
            busy={authBusy || saving}
            error={authError ?? saveError}
            onEdit={() => {
              clearError();
              if (saveError) setSaveError(null);
            }}
            onBack={back}
            onNext={(handle) => {
              const d = { ...draft, handle };
              setDraft(d);
              if (signedIn) {
                // Already logged in (finishing a profile, or the handle was taken meanwhile): just save.
                void saveProfile(d);
                return;
              }
              // Nothing is created before this point. Now start the account and send the code.
              void run('handle', auth.createAccount({ first: d.first, last: d.last }), () => go(auth$('code')));
            }}
          />
        );
        break;
      case 'pin':
        screen = (
          <PinCreateScreen
            key={`pin-${pinTry.n}`}
            reset={forgotPin || acct.pin === 'locked'}
            busy={authBusy}
            error={pinTry.error}
            onSubmit={(pin) =>
              void (async () => {
                setAuthBusy(true);
                const r = await account.setPin(pin);
                setAuthBusy(false);
                if (r.ok) {
                  setForgotPin(false);
                  setUnlocked(true);
                  setPinTry({ n: 0 });
                } else if (r.error === 'reauth_required') {
                  void lockOut();
                } else {
                  setPinTry((t) => ({ n: t.n + 1, error: r.message }));
                }
              })()
            }
          />
        );
        break;
      case 'unlock':
        screen = (
          <PinUnlockScreen
            locked={lockedOut}
            who={acct.profile ? `@${acct.profile.handle}` : undefined}
            attempt={pinTry.n}
            error={pinTry.error}
            attemptsLeft={pinTry.left ?? undefined}
            busy={authBusy}
            demoHint={demo}
            onSubmit={(pin) =>
              void (async () => {
                setAuthBusy(true);
                const r = await account.verifyPin(pin);
                setAuthBusy(false);
                if (r.ok) {
                  setUnlocked(true);
                  setPinTry({ n: 0 });
                } else if (r.locked) {
                  setPinTry({ n: 0 });
                  void lockOut();
                } else {
                  setPinTry((t) => ({ n: t.n + 1, error: r.message, left: r.attemptsLeft }));
                }
              })()
            }
            onForgot={() => void forgot()}
            onLoginAgain={() => {
              setLockedOut(false);
              setStartNotice('Log in with a code, then create a new PIN.');
              replace(auth$('start'));
            }}
          />
        );
        break;
      case 'onboard':
        screen = (
          <OnboardFollowScreen
            handicappers={cappers}
            ideas={s.ideas}
            following={following}
            onToggle={toggleFollow}
            onDone={() => {
              setNewAccount(false);
              setCelebrate(true);
              setTimeout(() => setCelebrate(false), 1200);
            }}
          />
        );
        break;
    }
  } else if (route.name === 'account') {
    const a = settings.account;
    const demoHint = settings.kind === 'demo';
    const reverify = { onStartReverify: settings.startReverify, onVerifyReverify: settings.verifyReverify };
    switch (route.page) {
      case 'personal':
        screen = (
          <PersonalInfoScreen
            account={a}
            demoHint={demoHint}
            onBack={back}
            onRename={settings.rename}
            onCheckHandle={settings.checkHandle}
            onSetHandle={settings.setHandle}
            onAddContact={settings.addContact}
            onVerifyContact={settings.verifyContact}
            onResendCode={settings.resendContactCode}
            onCancelAdd={() => void settings.cancelContact()}
            onRemoveContact={settings.removeContact}
            {...reverify}
          />
        );
        break;
      case 'security':
        screen = (
          <SecurityScreen
            account={a}
            onBack={back}
            onChangePin={() => go({ name: 'account', page: 'pin' })}
            onSetLock={settings.setLock}
            onCheckPin={settings.checkPin}
            onLoadSessions={settings.listSessions}
            onRevokeSession={settings.revokeSession}
          />
        );
        break;
      case 'pin':
        screen = (
          <PinChangeScreen
            hasPin={a.pin === 'set'}
            demoHint={demoHint}
            onClose={back}
            onCheckPin={settings.checkPin}
            onChangePin={settings.changePin}
            {...reverify}
            onDone={(msg) => {
              dispatch({ type: 'toast', toast: toast('Security', msg) });
              back();
            }}
          />
        );
        break;
      case 'favorites':
        screen = <FavoritesScreen account={a} handicappers={cappers} onBack={back} onAdd={settings.addFavorite} onRemove={settings.removeFavorite} />;
        break;
      case 'privacy':
        screen = <PrivacyScreen account={a} onBack={back} onChange={settings.setPrivacy} />;
        break;
      default:
        screen = (
          <AccountScreen
            account={a}
            savedCount={savedEntries.length}
            onNavigate={nav}
            onOpenSaved={() => go({ name: 'saved' })}
            onShare={() => shareLink(a.inviteUrl)}
            onPhoto={settings.setPhoto}
            onEditHandle={() => go({ name: 'account', page: 'personal' })}
            onEditProfile={() => go({ name: 'account', page: 'personal' })}
            onOpenPersonal={() => go({ name: 'account', page: 'personal' })}
            onOpenSecurity={() => go({ name: 'account', page: 'security' })}
            onOpenPrivacy={() => go({ name: 'account', page: 'privacy' })}
            onOpenFavorites={() => go({ name: 'account', page: 'favorites' })}
            onOpenReview={review.admin ? () => go({ name: 'review' }) : undefined}
            reviewCount={review.count}
            onFeedback={() => setFeedbackOpen(true)}
            onSignOut={() => void signOut()}
          />
        );
    }
  } else if (route.name === 'review') {
    screen = <ReviewScreen api={review.api} handicappers={cappers} onBack={back} />;
  } else if (route.name === 'game') {
    const feed = fx.gameFeeds[route.id] ?? Object.values(fx.gameFeeds)[0];
    const props = {
      feed,
      ideas: s.ideas.filter((i) => i.legs.some((l) => isOnGame(l, feed))),
      handicappers: fx.handicappers,
      pickedAt: (i: { momentId: string }) => fx.momentById(i.momentId)?.postedAt,
      onBack: back,
      onOpenIdea: (i: { id: string }) => openIdea(i.id),
    };
    screen = route.live ? (
      <LiveGameScreen key={`${route.id}-live`} id={route.id} {...props} start={fx.firstPlayOf(feed, 3)} />
    ) : (
      <GameScreen key={route.id} id={route.id} {...props} onWatchReplay={() => go({ name: 'game', id: route.id, live: true })} />
    );
  } else if (route.name === 'bets') {
    screen = board('mine');
  } else if (route.name === 'saved') {
    screen = (
      <SavedScreen
        items={savedEntries}
        ideas={s.ideas}
        moments={fx.moments}
        handicappers={cappers}
        games={fx.gameFeeds}
        now={s.now}
        onBack={back}
        onOpen={(e) => {
          if (e.kind === 'idea') openIdea(e.id);
          else if (e.kind === 'moment') openThread({ kind: 'moment', id: e.id });
          else if (e.kind === 'game') go({ name: 'game', id: e.id });
          else go({ name: 'capper', id: e.id });
        }}
        onUnsave={(e) => toggleSave(e.kind, e.id)}
        onRestore={(e) =>
          e.kind === 'capper' ? void setFavorite(e.id, true) : dispatch({ type: 'restoreSave', item: { kind: e.kind, id: e.id, savedAt: e.savedAt ?? new Date().toISOString() } })
        }
      />
    );
  } else if (route.name === 'inbox') {
    screen = (
      <InboxScreen
        notices={s.notices}
        now={s.now}
        onBack={back}
        onOpen={(n) => {
          dispatch({ type: 'readNotice', id: n.id });
          if (n.ideaId) openIdea(n.ideaId);
          else if (n.handicapperId) go({ name: 'capper', id: n.handicapperId });
        }}
      />
    );
  } else if (route.name === 'search') {
    screen = (
      <SearchScreen
        handicappers={cappers}
        ideas={visibleIdeas}
        users={fx.users}
        following={following}
        onCancel={back}
        onToggleFollow={toggleFollow}
        onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
        onOpenIdea={(i) => openIdea(i.id)}
      />
    );
  } else if (route.name === 'thread') {
    const ref: ThreadRef = { kind: route.kind, id: route.id };
    let root: ThreadRoot | null = null;
    if (route.kind === 'take') {
      const take = s.takes.find((t) => t.id === route.id);
      const idea = take && s.ideas.find((i) => i.id === take.ideaId);
      if (take && idea) root = { kind: 'take', take, idea, author: people.find((p) => p.id === take.authorId)! };
    } else {
      const moment = fx.moments.find((m) => m.id === route.id);
      if (moment) {
        root = {
          kind: 'moment',
          moment,
          author: capperById(moment.handicapperId)!,
          ideas: moment.ideaIds.map((id) => s.ideas.find((i) => i.id === id)!),
          episode: fx.episode,
          videoAt: fx.videoAt,
        };
      }
    }
    if (root) {
      screen = (
        <ThreadScreen
          key={route.id}
          root={root}
          replies={s.replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id)}
          reactions={root.kind === 'take' ? root.take.reactions : (s.momentReactions[route.id] ?? {})}
          people={people}
          now={s.now}
          onBack={back}
          onReply={(text) => dispatch({ type: 'reply', ref, text })}
          onReact={(emoji) => dispatch({ type: 'react', ref, emoji })}
          onOpenIdea={(i) => openIdea(i.id)}
        />
      );
    }
  } else if (route.name === 'idea') {
    const idea = s.ideas.find((i) => i.id === route.id) ?? s.ideas[0];
    screen = (
      <BetIdeaScreen
        idea={idea}
        moment={fx.momentById(idea.momentId)}
        author={capperById(idea.handicapperId)!}
        episode={fx.episode}
        videoAt={fx.videoAt}
        // Public takes, plus your own once you've said something.
        takes={s.takes.filter((t) => t.ideaId === idea.id && (t.authorId === 'me' ? !!t.text : !t.private))}
        replyCount={(id) => count({ kind: 'take', id })}
        people={people}
        now={s.now}
        onBack={back}
        onVote={(vote) => dispatch({ type: 'vote', ideaId: idea.id, vote })}
        onPostTake={(text) => dispatch({ type: 'postTake', ideaId: idea.id, text })}
        onOpenTake={(t) => openThread({ kind: 'take', id: t.id })}
        onOpenAuthor={() => go({ name: 'capper', id: idea.guestId ?? idea.handicapperId })}
        onOpenGame={openGame}
        hasGame={hasGame}
      />
    );
  } else if (route.name === 'capper') {
    const h = capperById(route.id) ?? cappers[0];
    screen = (
      <ProfileScreen
        key={h.id}
        handicapper={h}
        ideas={visibleIdeas}
        moments={fx.moments.filter((m) => !aired || aired.has(m.id) || m.source.kind === 'x')}
        episode={fx.episode}
        videoAt={fx.videoAt}
        now={s.now}
        isFollowing={following.includes(h.id)}
        onBack={back}
        onFollow={() => toggleFollow(h.id)}
        onOpenIdea={(i) => openIdea(i.id)}
        onNavigate={nav}
      />
    );
  } else {
    switch (route.tab) {
      case 'feed':
        screen = (
          <FeedScreen
            key={s.live ? 'live' : 'replayed'}
            items={feedFor(s)}
            moments={fx.moments}
            ideas={visibleIdeas}
            takes={s.takes}
            replyCount={count}
            handicappers={cappers}
            people={people}
            episode={fx.episode}
            videoAt={fx.videoAt}
            now={s.now}
            initialTab={s.live ? 'live' : 'following'}
            following={following}
            onOpenIdea={(i) => openIdea(i.id)}
            onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
            onOpenThread={openThread}
            onSearch={() => go({ name: 'search' })}
            onNavigate={nav}
          />
        );
        break;
      case 'board':
        screen = board('games');
        break;
      case 'cappers':
        screen = (
          <CappersScreen
            handicappers={cappers}
            ideas={visibleIdeas}
            following={following}
            onToggleFollow={(h) => toggleFollow(h.id)}
            onOpen={(h) => go({ name: 'capper', id: h.id })}
            onNavigate={nav}
          />
        );
        break;
    }
  }

  const inApp = g.kind === 'in' && route.name !== 'auth' && !celebrate;
  const showFeedback = inApp && (route.name === 'tab' || route.name === 'bets' || route.name === 'capper');
  const body = (
    <AutofillContext.Provider value={demo}>
    <ChromeContext.Provider value={chrome}>
    <SaveContext.Provider value={saveApi}>
    <BookHandoffContext.Provider value={(line, selection) => dispatch({ type: 'handoff', line, selection })}>
      {screen}
      <ToastBanner
        toast={s.toast}
        onClose={() => dispatch({ type: 'dismissToast' })}
        onOpen={(t) => {
          dispatch({ type: 'dismissToast' });
          if (t.ideaId) openIdea(t.ideaId);
        }}
      />
      <HandoffSheet handoff={s.handoff} onClose={() => dispatch({ type: 'closeHandoff' })} />
      {showFeedback && <FeedbackButton screenLabel={routeLabel(route)} />}
      {inApp && <FeedbackSheet open={feedbackOpen} screenLabel={routeLabel(route)} onClose={() => setFeedbackOpen(false)} />}
      {inApp && <WelcomeSheet live={live.active} onStartLive={startLive} />}
    </BookHandoffContext.Provider>
    </SaveContext.Provider>
    </ChromeContext.Provider>
    </AutofillContext.Provider>
  );

  if (phone) {
    return (
      <Box sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', pt: 'env(safe-area-inset-top)' }}>
        {body}
        {inApp && (route.name === 'tab' || route.name === 'bets') && <MobileDemoButton live={!!s.live} onStart={startLive} onStop={() => dispatch({ type: 'liveStop' })} />}
      </Box>
    );
  }

  return (
    <PhoneFrame aside={<ControlPanel state={s} dispatch={dispatch} go={(r) => void jump(r)} signedIn={signedIn} liveData={live.active} onSignOut={() => void signOut()} />}>
      {body}
    </PhoneFrame>
  );
}

/** On a real phone there's no side panel — a small pill starts/stops the live replay. */
function MobileDemoButton({ live, onStart, onStop }: { live: boolean; onStart: () => void; onStop: () => void }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <Stack direction="row" spacing={0.5} sx={{ position: 'absolute', right: 10, bottom: 92, zIndex: 15 }}>
      <ButtonBase
        onClick={live ? onStop : onStart}
        sx={{ px: 1.5, py: 0.75, borderRadius: 99, bgcolor: 'rgba(14,18,32,0.82)', color: '#fff', fontSize: 12, fontWeight: 700, gap: 0.5 }}
      >
        {live ? <StopRounded sx={{ fontSize: 16 }} /> : <PlayArrowRounded sx={{ fontSize: 16 }} />}
        {live ? 'End live demo' : 'Live demo'}
      </ButtonBase>
      {!live && (
        <ButtonBase onClick={() => setHidden(true)} sx={{ width: 28, borderRadius: 99, bgcolor: 'rgba(14,18,32,0.5)', color: '#fff', fontSize: 14 }}>
          ×
        </ButtonBase>
      )}
    </Stack>
  );
}
