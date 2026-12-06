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
import { ShareNoteContext } from './components/share';
import { BookHandoffContext } from './components/bet';
import { LegScoreContext } from './components/legScore';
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
import { GameInfoScreen, GameScreen, LiveGameScreen } from './screens/GameScreen';
import { SplashScreen } from './screens/SplashScreen';
import { EnterInfoScreen } from './screens/EnterInfoScreen';
import { CodeScreen } from './screens/CodeScreen';
import { NameScreen } from './screens/NameScreen';
import { AgeStopScreen, BirthdayScreen } from './screens/BirthdayScreen';
import { HandleScreen } from './screens/HandleScreen';
import { PinCreateScreen, PinUnlockScreen } from './screens/PinScreens';
import { OnboardFollowScreen, SuccessScreen } from './screens/OnboardScreens';
import { isOnGame, stateAt } from './domain/game';
import { followedIdeas, gameKey, gamesOf, showNameOf, votingClosed } from './domain/derive';
import type { BetIdea, Episode, Game, Moment, Person, ThreadRef } from './domain/types';
import * as fx from './fixtures';
import { REPLAY, feedFor, replyCount, toast, usePersistedSaves, usePrototype } from './prototype/store';
import { useLiveIdeaFallback, useLiveIdeaPage, useLiveMomentPage, useLiveSync, useLiveTakeFallback } from './prototype/liveSync';
import { fixturesSource } from './live/source';
import { LoadState } from './components/feedItems';
import { MissingScreen } from './components/chrome';
import { useRoute, type AuthStep, type Route } from './prototype/router';
import { ScreenMemory } from './components/screenMemory';
import { ToastBanner, HandoffSheet } from './prototype/overlays';
import { MentionLinks } from './components/mentionText';
import { ControlPanel } from './prototype/ControlPanel';
import { SportsArtContext } from './sports/art';
import { sportsArt } from './sports/artFiles';
import { FeedbackButton, FeedbackSheet, InstallSheet, WelcomeSheet, type SendFeedback } from './prototype/Welcome';
import { useInstall } from './prototype/install';
import { routeLabel } from './prototype/manifest';
import { toHash } from './prototype/router';
import { AuthContext, NO_CODE, useAuthAdapter } from './auth/types';
import { DemoAuthProvider, type DemoSeed } from './auth/demo';
import { DemoAccountContext } from './auth/account';
import { gate as gateFor, SIGNED_OUT_STEPS } from './auth/gate';
import { RELOCK_AFTER_MS, displayNameOf, maskIdentifier, phoneDigits, toIsoDate, type Identifier, type Ymd } from './auth/format';
import { useLiveCappers } from './live/cappers';
import { useAppearances } from './live/appearances';
import { AccountScreen } from './screens/AccountScreen';
import { PersonalInfoScreen } from './screens/PersonalInfoScreen';
import { PinChangeScreen, SecurityScreen } from './screens/SecurityScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { NotificationsScreen } from './screens/NotificationsScreen';
import { useDemoPush, useLivePush } from './live/push';
import { AccountSettingsContext, fullName, initials, shareLink } from './account/types';
import { useDemoAccountSettings } from './account/demo';
import { withAppPin } from './account/withAppPin';
import { useLiveAccount } from './live/account';
import { ReviewScreen } from './screens/ReviewScreen';
import { useReview } from './live/review';
import { FeedbackScreen } from './screens/FeedbackScreen';
import { useFeedback, type Mood } from './live/feedback';
import { useAccountSaves } from './live/saves';
import { PLAY_BY_PLAY_SPORTS, feedFromRows, liveChip, rowFor, useLiveGames, useLivePlays, useLivePlaysFor } from './live/games';
import { RECENT_FINAL_MS, liveBetsOf, type LiveGameView } from './domain/liveBets';
import { isParlay } from './domain/parlay';

/** Someone whose profile hasn't loaded (or was deleted): a neutral stand-in, never a crash. */
const unknownPerson = (id: string): Person => ({ id, kind: 'user', name: 'ROAR member', handle: 'member', hue: '#5B6478' });
const DEFAULT: Route = { name: 'tab', tab: 'feed' };
/**
 * The clickable prototype (phone frame + Prototype controls) is the demo build only: no Clerk key.
 * Vite inlines the key at build time, so on the real site this is `false` and the controls aren't
 * even in the bundle (checked in CI by scripts/check-real-build.mjs).
 */
const PROTOTYPE = !import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
/**
 * Sports art (team logos, player headshots) for the prototype, never the real site: with a Clerk
 * key this is `null`, and vite.config.ts has swapped sports/artFiles for an empty stand-in, so no
 * picture is in the build (checked in CI by scripts/check-real-build.mjs).
 */
const PROTOTYPE_ART = PROTOTYPE ? sportsArt() : null;
/** The real app on a wide screen: a phone-width column (iPhone Pro Max width). */
const COLUMN_WIDTH = 440;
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
  // A seeded demo (Storybook) keeps saves in memory so stories stay the same every time.
  const app = provided ? <Prototype persist /> : (
    <DemoAuthProvider seed={demo}>
      <Prototype initialUnlocked={initialUnlocked} persist={!demo} />
    </DemoAuthProvider>
  );
  // Team logos and headshots: the prototype only. The real site provides nothing, so every
  // screen draws its text marks (and the pictures are not in its bundle).
  return PROTOTYPE_ART ? <SportsArtContext.Provider value={PROTOTYPE_ART}>{app}</SportsArtContext.Provider> : app;
}

function Prototype({ initialUnlocked = false, persist = false }: { initialUnlocked?: boolean; persist?: boolean }) {
  const auth = useAuthAdapter();
  const demoAccount = useContext(DemoAccountContext);
  const liveAccount = useLiveAccount(auth, !demoAccount);
  const account = demoAccount ?? liveAccount;
  const acct = account.state;
  const demo = auth.kind === 'demo';
  const [s, dispatch] = usePrototype();
  const { route, entry, go, replace, back } = useRoute();
  const phone = useMediaQuery('(max-width: 600px)');
  const signedIn = auth.status === 'signedIn';
  const step = route.name === 'auth' ? route.step : null;
  const say = useCallback((title: string, msg: string) => dispatch({ type: 'toast', toast: toast(title, msg) }), [dispatch]);
  /** The share arrow copied a bet's link (no share sheet, e.g. a laptop). */
  const shareNote = useCallback(() => say('Link copied', 'Paste it into a text, a group chat or a post. The preview shows the bet.'), [say]);

  // With a real session and a saved profile, handicappers and follows are live (Supabase); otherwise fixtures.
  const live = useLiveCappers(auth, acct.complete, (msg) => say('Something went wrong', msg));
  const cappers = live.handicappers ?? fx.handicappers;
  const following = live.active ? (live.following ?? []) : s.following;
  const toggleFollow = (id: string) => (live.active ? void live.toggleFollow(id) : dispatch({ type: 'toggleFollow', id }));
  // Review queue (owner only): demo fixtures on demo auth, the admin-checked RPCs for a real session.
  const review = useReview(auth);
  // Feedback notes: saved to Supabase for a real session (owner reads them); the demo keeps the share sheet.
  const feedbackApi = useFeedback(auth);

  // ---- bets: real (Supabase) for the same sessions as the cappers above; fixtures otherwise ----
  const viewerId = live.active ? (auth.user?.id ?? null) : null;
  const sync = useLiveSync({ active: live.active, viewerId, state: s, dispatch, say });
  const liveBets = s.data === 'live';
  const source = sync.source ?? fixturesSource;
  /** A timestamped link into a moment's episode. */
  const videoAt = (ep: Episode, t: number) => source.videoAt(ep, t);
  const episodeOf = (m: Moment) => (m.source.kind === 'youtube' ? s.episodes.find((e) => e.id === (m.source as { episodeId: string }).episodeId) : undefined);
  const momentOf = (id: string) => s.moments.find((m) => m.id === id);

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
  const [installOpen, setInstallOpen] = useState(false);
  const install = useInstall();
  // Lock-screen alerts (Web Push): real for a signed-in account with a profile; in memory otherwise.
  const livePush = useLivePush({ active: !!realSettings && live.active, userId: auth.user?.id ?? null });
  const demoPush = useDemoPush();
  const push = realSettings ? livePush : demoPush;
  const forgetPushDevice = useRef(push.forgetDevice);
  useEffect(() => {
    forgetPushDevice.current = push.forgetDevice;
  });

  // ---- Saved (♥) ---------------------------------------------------------------------------
  // Hearted handicappers ARE Favorites (Account & settings; Supabase in the real app), so the two
  // stay in sync. Bets, moments and games: on the account (public.saves) for a real signed-in
  // friend — device saves from before are moved up once — and on this device in the demo.
  const accountSaves = useAccountSaves({ active: live.active, userId: auth.user?.id ?? null, state: s, dispatch, say });
  usePersistedSaves(s, dispatch, auth.kind === 'demo' ? persistFor : null);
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
    kind === 'capper'
      ? void setFavorite(id, !isFavorite(id))
      : accountSaves.active
        ? accountSaves.toggle(kind, id)
        : dispatch({ type: 'toggleSave', kind, id, at: new Date().toISOString() });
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
  /** You, as an author of takes and replies. */
  const mePerson: Person | null = liveBets && viewerId
    ? (s.people.find((p) => p.id === viewerId) ?? { id: viewerId, kind: 'user', name: (meReady && fullName(acc)) || 'You', handle: (meReady && acc.handle) || 'you', hue: '#2F4BFF', ...(mePhoto ? { avatarUrl: mePhoto } : {}) })
    : null;
  const known: Person[] = [...cappers, fx.engine, ...(liveBets ? [...(mePerson ? [mePerson] : []), ...s.people.filter((p) => p.id !== viewerId)] : fx.users)];
  const knownIds = new Set(known.map((p) => p.id));
  const strangers = [...new Set([...s.takes.map((t) => t.authorId), ...s.replies.map((r) => r.authorId)])].filter((id) => !knownIds.has(id)).map(unknownPerson);
  const people = [...known, ...strangers];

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

  const g = gateFor({ status: auth.status, account: acct, unlocked: unlocked || lockOff, freshLogin, forgotPin, newAccount, lockedOut, draftReady, codeSent: !!auth.flow, verified: auth.verified, anyStep: demo });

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
    await forgetPushDevice.current(); // this device stops getting your alerts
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
  /** The code screen's way out of a dead end (no code waiting, wrong number): enter it again. */
  const startOver = () => {
    setMessage(null);
    go(auth$('start'));
  };
  const helpToast = () => say('Need a hand?', 'Help isn’t set up yet in this beta. Ask whoever invited you.');

  // During a live replay (demo only) only the moments that have "aired" exist yet.
  const aired = s.live ? new Set(REPLAY.slice(0, s.live.index + 1).map((m) => m.id)) : null;
  const visibleIdeas = sync.waiting ? [] : aired ? s.ideas.filter((i) => aired.has(i.momentId) || (momentOf(i.momentId)?.source.kind ?? 'youtube') !== 'youtube') : s.ideas;
  // The Board, the Feed and a game's page show only calls by people you follow (a guest's pick by
  // the guest's follow). Profiles, My bets, Saved and search still see every call.
  const followedOnly = useMemo(() => followedIdeas(visibleIdeas, following), [visibleIdeas, following]);
  // Records and streaks come from every published pick (capper_results), not the feed's page of
  // recent posts; with fixtures, from the sample ideas.
  const recordIdeas = liveBets && sync.results ? sync.results : visibleIdeas;
  // A profile loads its capper's own posts and guest credits, however old.
  const profileSlug = route.name === 'capper' ? route.id : null;
  const { loadCapper } = sync;
  useEffect(() => { if (liveBets && profileSlug) loadCapper(profileSlug); }, [liveBets, profileSlug, loadCapper]);
  const count = (ref: ThreadRef) => replyCount(s, ref);
  // Live: social actions go to Supabase too (liveSync); fixtures: the reducer alone.
  /** Tail / Fade close at kickoff (the database refuses late votes too). Live data: the real clock. */
  const wall = useWallClock(liveBets);
  const clock = () => (liveBets ? wall : s.now);
  const vote = (ideaId: string, v: 'tail' | 'fade') => {
    const idea = s.ideas.find((i) => i.id === ideaId);
    if (idea && votingClosed(idea, clock())) return say('Voting closed at kickoff', 'Tail and fade lock once the game starts.');
    sync.vote(ideaId, v);
  };
  const postTake = (ideaId: string, text: string) => sync.postTake(ideaId, text);

  // A live idea / thread page loads its conversation (and follows Realtime counts).
  const routeIdeaId = liveBets && route.name === 'idea' ? route.id : null;
  const haveRouteIdea = !!routeIdeaId && s.ideas.some((i) => i.id === routeIdeaId);
  useLiveIdeaPage(sync, haveRouteIdea ? routeIdeaId : null, dispatch);
  const ideaFallback = useLiveIdeaFallback(sync, routeIdeaId, haveRouteIdea, dispatch);
  useLiveMomentPage(sync, liveBets && route.name === 'thread' && route.kind === 'moment' ? route.id : null);
  const routeTakeIdea = liveBets && route.name === 'thread' && route.kind === 'take' ? s.takes.find((t) => t.id === route.id)?.ideaId ?? null : null;
  useLiveIdeaPage(sync, routeTakeIdea, dispatch);
  // A shared take link opened cold: load the take, its bet and the conversation.
  const routeTakeId = liveBets && route.name === 'thread' && route.kind === 'take' ? route.id : null;
  const haveRouteTake = !!routeTakeIdea && s.ideas.some((i) => i.id === routeTakeIdea);
  const takeFallback = useLiveTakeFallback(sync, routeTakeId, haveRouteTake, review.admin, useMemo(() => s.ideas.map((i) => i.id), [s.ideas]), dispatch);

  // Live scores (engine → Supabase `games` / `game_plays`, followed by Realtime) on live data only.
  const [gamesRefresh, setGamesRefresh] = useState(0);
  // Opening a game refetches too: its plays load fresh, so its score must not be hours older.
  const liveGames = useLiveGames(liveBets, `${gamesRefresh}:${route.name === 'game' || route.name === 'idea' ? route.id : ''}`);
  const routeReal = liveBets && route.name === 'game' && !fx.gameFeeds[route.id] ? gamesOf(visibleIdeas).get(route.id) : undefined;
  // A single bet's page follows its game's plays too, for the bet tracker.
  const routeIdea = route.name === 'idea' ? s.ideas.find((i) => i.id === route.id) : undefined;
  const trackedLeg = routeIdea && routeIdea.legs.length === 1 && !isParlay(routeIdea) ? routeIdea.legs[0] : undefined;
  const savedLegFeed = trackedLeg ? fx.gameFeeds[fx.feedIdFor(trackedLeg.game) ?? ''] : undefined;
  const routeRow = routeReal ? rowFor(routeReal.game, liveGames.rows) : liveBets && trackedLeg && !savedLegFeed ? rowFor(trackedLeg.game, liveGames.rows) : undefined;
  const routePlays = useLivePlays(routeRow && PLAY_BY_PLAY_SPORTS.has(routeRow.sport) ? routeRow.rundown_event_id : null, gamesRefresh);
  const ideaFeed = trackedLeg ? (savedLegFeed ?? (routeRow && PLAY_BY_PLAY_SPORTS.has(routeRow.sport) ? feedFromRows(routeRow, routePlays.rows, trackedLeg.game) : undefined)) : undefined;
  const scoreOf = (g: Game) => liveChip(rowFor(g, liveGames.rows));
  // The Feed's Live tab: every open bet on a game in progress, with each football game's plays
  // for the trackers (followed only while the feed is open).
  const onFeed = route.name === 'tab' && route.tab === 'feed';
  // Live games, and games final in the last RECENT_FINAL_MS: the Live tab keeps those bets up with
  // how they finished, so it needs their plays too (without them the trackers read 0).
  const keepsPlays = (r: (typeof liveGames.rows)[number]) => {
    const chip = liveChip(r)?.kind;
    return chip === 'live' || (chip === 'final' && Date.now() - Date.parse(r.updated_at) <= RECENT_FINAL_MS);
  };
  const liveFootballIds = onFeed ? liveGames.rows.filter((r) => keepsPlays(r) && PLAY_BY_PLAY_SPORTS.has(r.sport)).map((r) => r.rundown_event_id) : [];
  const livePlays = useLivePlaysFor(liveFootballIds, gamesRefresh);
  const liveBetRows = useMemo(() => {
    if (!liveBets) return [];
    const viewOf = (g: Game): LiveGameView | null => {
      const row = rowFor(g, liveGames.rows);
      if (!row) return null;
      const chip = liveChip(row);
      const state = stateAt(feedFromRows(row, livePlays[row.rundown_event_id] ?? [], g));
      const clock = chip?.kind === 'live' ? (chip.label === 'Half' ? 'Halftime' : chip.label) : chip?.label ?? '';
      // A final game's row was last written by the read that saw it end: close enough to when it ended.
      const endedAt = state.phase === 'final' ? Date.parse(row.updated_at) : undefined;
      return { info: { key: row.rundown_event_id, away: row.away_abbr, home: row.home_abbr, score: [row.score_away ?? 0, row.score_home ?? 0], clock, sport: row.sport }, state, endedAt };
    };
    return liveBetsOf(followedOnly, viewOf, (id) => cappers.find((h) => h.id === id));
  }, [liveBets, liveGames.rows, livePlays, followedOnly, cappers]);

  const openIdea = (id: string) => go({ name: 'idea', id });
  const openThread = (ref: ThreadRef) => go({ name: 'thread', kind: ref.kind, id: ref.id });
  const capperById = (id: string) => cappers.find((h) => h.id === id);
  // "On the show" clips for the profile being looked at (live with a real session, fixtures in the demo).
  const showClips = useAppearances(route.name === 'capper' ? route.id : '', live.active && route.name === 'capper');
  const nav = (tab: NavKey) => go(tab === 'account' ? { name: 'account' } : { name: 'tab', tab });
  // Saved TheRundown games open their full page; on live data every other real game opens too (no score).
  const hasGame = (g: Game) => liveBets || !!fx.feedIdFor(g);
  const openGame = (g: Game) => {
    const id = fx.feedIdFor(g) ?? (liveBets ? gameKey(g) : undefined);
    if (id) go({ name: 'game', id });
  };
  /** A pushed screen for something that isn't there (or isn't visible to friends). */
  const missing = (title: string, body: string, headline = `${title} not found`) => <MissingScreen title={title} headline={headline} body={body} onBack={back} />;
  const pending = (title: string) => <MissingScreen title={title} loading status={liveStatus} onBack={back} />;
  /** Pull to refresh (Feed, Board): reload the real bets and alerts; the demo just re-renders. */
  const [refreshAsked, setRefreshAsked] = useState(false);
  const refresh = () => {
    setRefreshAsked(true);
    setGamesRefresh((n) => n + 1);
    if (liveBets) {
      sync.bets.reload();
      sync.refreshNotices();
    }
  };
  const refreshing = refreshAsked && liveBets && sync.bets.loading;
  useEffect(() => {
    if (refreshAsked && !sync.bets.loading) setRefreshAsked(false);
  }, [refreshAsked, sync.bets.loading]);

  /** Board: "All games", or "My bets" (#/bets — it was the My Bets tab). The toggle swaps the URL in place. */
  const board = (view: 'games' | 'mine') => (
    <BoardScreen
      // Everyone's bets; the ★ Following chip (on by default) narrows them to who you follow.
      ideas={visibleIdeas}
      following={following}
      onFollow={(h) => toggleFollow(h.id)}
      tailed={visibleIdeas.filter((i) => i.myVote === 'tail')}
      followsNone={!following.length}
      onFindCappers={() => nav('cappers')}
      view={view}
      onViewChange={(v) => replace(v === 'mine' ? { name: 'bets' } : { name: 'tab', tab: 'board' })}
      handicappers={cappers}
      onOpenIdea={(i) => openIdea(i.id)}
      onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
      onOpenGame={openGame}
      hasGame={hasGame}
      onNavigate={nav}
      now={s.now}
      onRefresh={refresh}
      refreshing={refreshing}
      scoreOf={liveBets ? scoreOf : undefined}
    />
  );
  const startLive = () => {
    if (liveBets) return;
    dispatch({ type: 'liveStart' });
    go({ name: 'tab', tab: 'feed' });
  };


  /** Live and not loaded yet / failed: what to show instead of a list. */
  const liveStatus = sync.waiting ? (
    <LoadState
      state={sync.failure ? (sync.failure.kind === 'signed-out' ? 'signed-out' : 'error') : 'loading'}
      message={sync.failure?.message}
      onRetry={sync.bets.reload}
      onSignIn={() => void signOut()}
    />
  ) : null;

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
              void run('start', auth.start(id), () => {
                setLastId(null);
                setDraft({ ...EMPTY_DRAFT });
                setSaveError(null);
                // New or returning, the code comes first (owner, 2026-10-22).
                go(auth$('code'));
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
            onStartOver={startOver}
            stale={authError === NO_CODE}
            onSubmit={(code) => {
              const signingUp = auth.flow === 'signUp';
              // Set before verifying: a log-in's session goes live inside verifyCode(), and the gate
              // must already know this is a fresh code log-in (PIN reset allowed) and whether to onboard.
              setFreshLogin(true);
              setNewAccount(signingUp);
              void run('code', auth.verifyCode(code), (r) => {
                setStartNotice(null);
                setLockedOut(false);
                // A sign-up's code proves the number; name, birthday and handle come next.
                if (r.next === 'profile') go(auth$('name'));
                else dispatch({ type: 'signIn', fresh: false });
              });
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
              // Nothing is created before this point (the number is verified, the birthday is 21+):
              // finish the account. The profile saves once the session is live.
              setFreshLogin(true);
              setNewAccount(true);
              void run('handle', auth.createAccount({ first: d.first, last: d.last }), () => dispatch({ type: 'signIn', fresh: true }));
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
            ideas={visibleIdeas}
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
        screen = <FavoritesScreen account={a} handicappers={cappers} onBack={back} onAdd={settings.addFavorite} onRemove={settings.removeFavorite} onOpenCapper={(id) => go({ name: 'capper', id })} />;
        break;
      case 'privacy':
        screen = <PrivacyScreen account={a} onBack={back} onChange={settings.setPrivacy} />;
        break;
      case 'notifications':
        screen = (
          <NotificationsScreen
            state={push.state}
            onBack={back}
            onTurnOn={push.turnOn}
            onTurnOff={push.turnOff}
            onSetPref={push.setPref}
            onSendTest={push.sendTest}
            onInstall={() => setInstallOpen(true)}
          />
        );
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
            onOpenNotifications={() => go({ name: 'account', page: 'notifications' })}
            onOpenPrivacy={() => go({ name: 'account', page: 'privacy' })}
            onOpenFavorites={() => go({ name: 'account', page: 'favorites' })}
            onOpenReview={review.admin ? () => go({ name: 'review' }) : undefined}
            reviewCount={review.count}
            onOpenFeedbackList={review.admin ? () => go({ name: 'feedback' }) : undefined}
            onInstall={install.standalone ? undefined : () => setInstallOpen(true)}
            onFeedback={() => setFeedbackOpen(true)}
            onSignOut={() => void signOut()}
          />
        );
    }
  } else if (route.name === 'review') {
    screen = <ReviewScreen api={review.api} handicappers={cappers} onBack={back} />;
  } else if (route.name === 'feedback') {
    screen = <FeedbackScreen api={feedbackApi} now={liveBets ? wall : s.now} onBack={back} onOpenRoute={(hash) => (window.location.hash = hash)} />;
  } else if (route.name === 'game') {
    const saved = fx.gameFeeds[route.id];
    const real = routeReal;
    // A real game the engine is polling: its rows become the feed (score, plays, quarters — live).
    const polled = real && routeRow ? feedFromRows(routeRow, routePlays.rows, real.game) : undefined;
    const feed = saved ?? polled ?? (liveBets || sync.waiting ? undefined : Object.values(fx.gameFeeds)[0]);
    if (feed) {
      const props = {
        feed,
        ideas: followedIdeas(polled && real ? real.ideas : visibleIdeas.filter((i) => i.legs.some((l) => isOnGame(l, feed))), following),
        handicappers: cappers,
        pickedAt: (i: { momentId: string }) => momentOf(i.momentId)?.postedAt,
        onBack: back,
        onOpenIdea: (i: { id: string }) => openIdea(i.id),
        onOpenHandicapper: (h: { id: string }) => go({ name: 'capper', id: h.id }),
      };
      screen = route.live ? (
        <LiveGameScreen key={`${route.id}-live`} id={route.id} {...props} start={fx.firstPlayOf(feed, 3)} />
      ) : (
        <GameScreen key={route.id} id={route.id} {...props} onWatchReplay={() => go({ name: 'game', id: route.id, live: true })} />
      );
    } else if (real) {
      screen = <GameInfoScreen key={route.id} id={route.id} now={s.now} game={real.game} ideas={real.ideas} handicappers={cappers} onBack={back} onOpenIdea={(i) => openIdea(i.id)} onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })} />;
    } else {
      screen = sync.waiting ? pending('Game') : missing('Game', 'No bet ideas on this game.');
    }
  } else if (route.name === 'bets') {
    screen = board('mine');
  } else if (route.name === 'saved') {
    screen = (
      <SavedScreen
        items={savedEntries}
        ideas={visibleIdeas}
        moments={s.moments}
        handicappers={cappers}
        games={fx.gameFeeds}
        realGames={liveBets ? Object.fromEntries([...gamesOf(visibleIdeas)].map(([k, v]) => [k, v.game])) : undefined}
        note={accountSaves.active ? (accountSaves.imported ? `Saved to your account — ${accountSaves.imported} from this device moved over.` : 'Saved to your account — the same list on every device.') : undefined}
        now={s.now}
        onBack={back}
        onOpen={(e) => {
          if (e.kind === 'idea') openIdea(e.id);
          else if (e.kind === 'moment') openThread({ kind: 'moment', id: e.id });
          else if (e.kind === 'game') go({ name: 'game', id: e.id });
          else go({ name: 'capper', id: e.id });
        }}
        onUnsave={(e) => toggleSave(e.kind, e.id)}
        onRestore={(e) => {
          if (e.kind === 'capper') return void setFavorite(e.id, true);
          const item = { kind: e.kind, id: e.id, savedAt: e.savedAt ?? new Date().toISOString() };
          if (accountSaves.active) accountSaves.restore(item);
          else dispatch({ type: 'restoreSave', item });
        }}
      />
    );
  } else if (route.name === 'inbox') {
    screen = (
      <InboxScreen
        notices={s.notices}
        emptyNote={liveBets && !following.length ? 'Follow a handicapper and their new calls land here.' : undefined}
        now={s.now}
        onBack={back}
        onMarkAllRead={sync.readAllNotices}
        onOpen={(n) => {
          sync.readNotice(n.id);
          if (n.thread) openThread(n.thread);
          else if (n.ideaId) openIdea(n.ideaId);
          else if (n.handicapperId) go({ name: 'capper', id: n.handicapperId });
          else if (n.kind === 'result') go({ name: 'bets' });
          else go({ name: 'tab', tab: 'board' });
        }}
      />
    );
  } else if (route.name === 'search') {
    screen = (
      <SearchScreen
        handicappers={cappers}
        ideas={visibleIdeas}
        users={liveBets ? s.people.filter((p) => p.id !== viewerId) : fx.users}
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
      const moment = momentOf(route.id);
      const author = moment && capperById(moment.handicapperId);
      if (moment && author) {
        const ep = episodeOf(moment);
        root = {
          kind: 'moment',
          moment,
          author,
          ideas: moment.ideaIds.map((id) => s.ideas.find((i) => i.id === id)).filter((i): i is BetIdea => !!i),
          episode: ep,
          videoAt: ep ? (t: number) => videoAt(ep, t) : undefined,
        };
      }
    }
    if (root) {
      screen = (
        <ThreadScreen
          key={route.id}
          root={root}
          replies={s.replies.filter((r) => r.parent.kind === ref.kind && r.parent.id === ref.id)}
          viewerId={s.me}
          reactions={root.kind === 'take' ? root.take.reactions : (s.momentReactions[route.id] ?? {})}
          people={people}
          now={s.now}
          onBack={back}
          onReply={(text) => sync.reply(ref, text)}
          onReact={(emoji) => sync.react(ref, emoji)}
          onOpenIdea={(i) => openIdea(i.id)}
          onOpenCapper={(id) => go({ name: 'capper', id })}
        />
      );
    } else {
      screen = sync.waiting || takeFallback.loading
        ? pending('Comments')
        : takeFallback.hidden
          ? missing('Comments', 'The bet it’s on is still being checked. It shows up here once it’s confirmed.', 'This take isn’t available')
          : missing('Comments', 'This conversation isn’t here anymore, or it’s private to the person who posted it.');
    }
  } else if (route.name === 'idea') {
    // Fixtures fall back to the first idea (old demo links); live data never guesses.
    const idea = s.ideas.find((i) => i.id === route.id) ?? (liveBets || sync.waiting ? undefined : s.ideas[0]);
    const moment = idea && momentOf(idea.momentId);
    const author = idea && capperById(idea.handicapperId);
    const ep = moment && episodeOf(moment);
    if (!idea || !moment || !author) {
      screen = sync.waiting || ideaFallback.loading
        ? pending('Bet idea')
        : ideaFallback.hidden
          ? missing('Bet idea', 'This bet is still being checked. It shows up here once it’s confirmed.', 'This bet isn’t available')
          : missing('Bet idea', 'It may have been removed, or the link is wrong.');
    } else screen = (
      <BetIdeaScreen
        idea={idea}
        moment={moment}
        author={author}
        episode={ep}
        videoAt={ep ? (t) => videoAt(ep, t) : undefined}
        // Public takes, plus your own once you've said something.
        takes={s.takes.filter((t) => t.ideaId === idea.id && (t.authorId === s.me ? !!t.text : !t.private))}
        viewerId={s.me}
        replyCount={(id) => count({ kind: 'take', id })}
        people={people}
        now={s.now}
        closed={votingClosed(idea, clock())}
        onBack={back}
        onVote={(v) => vote(idea.id, v)}
        onPostTake={(text) => postTake(idea.id, text)}
        onOpenTake={(t) => openThread({ kind: 'take', id: t.id })}
        onOpenAuthor={() => go({ name: 'capper', id: idea.guestId ?? idea.handicapperId })}
        onOpenGame={openGame}
        hasGame={hasGame}
        feed={ideaFeed}
      />
    );
  } else if (route.name === 'capper') {
    const h = capperById(route.id) ?? cappers[0];
    screen = (
      <ProfileScreen
        key={h.id}
        handicapper={h}
        appearances={showClips.appearances}
        appearancesError={showClips.error}
        showName={(ep) => showNameOf(cappers, ep)}
        ideas={visibleIdeas}
        recordIdeas={recordIdeas}
        moments={sync.waiting ? [] : s.moments.filter((m) => m.ideaIds.length > 0 && (!aired || aired.has(m.id) || m.source.kind !== 'youtube'))}
        episodes={s.episodes}
        videoAt={videoAt}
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
            items={sync.waiting ? [] : feedFor(s)}
            moments={s.moments}
            ideas={followedOnly}
            takes={s.takes}
            replyCount={count}
            handicappers={cappers}
            people={people}
            episodes={s.episodes}
            videoAt={videoAt}
            now={s.now}
            status={liveStatus ?? undefined}
            onLoadMore={liveBets && sync.bets.hasMore ? sync.bets.loadMore : undefined}
            loadingMore={sync.bets.loading}
            following={following}
            onOpenIdea={(i) => openIdea(i.id)}
            onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
            onOpenThread={openThread}
            onSearch={() => go({ name: 'search' })}
            onNavigate={nav}
            onRefresh={refresh}
            refreshing={refreshing}
            liveBets={liveBetRows}
            onFindCappers={() => nav('cappers')}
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
            ideas={recordIdeas}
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
  /** Real sessions save the note for the owner; the demo hands it to the share sheet (no onSend). */
  const sendFeedback: SendFeedback | undefined =
    feedbackApi?.kind === 'live' ? (note) => feedbackApi.send({ mood: note.mood as Mood | null, text: note.text, screen: routeLabel(route), route: toHash(route) }) : undefined;
  const showFeedback = inApp && (route.name === 'tab' || route.name === 'bets' || route.name === 'capper');
  const body = (
    <AutofillContext.Provider value={demo}>
    <ChromeContext.Provider value={chrome}>
    <SaveContext.Provider value={saveApi}>
    <ShareNoteContext.Provider value={shareNote}>
    <BookHandoffContext.Provider value={(line, selection) => dispatch({ type: 'handoff', line, selection })}>
    {/* Parlay legs read the live score of their game (real data only). */}
    <LegScoreContext.Provider value={liveBets ? scoreOf : null}>
    <MentionLinks handicappers={cappers} onOpen={(id) => go({ name: 'capper', id })}>
      {/* Each history entry remembers its screen's tab and scroll, so Back returns to it as it was. */}
      <ScreenMemory.Provider key={entry} value={entry}>{screen}</ScreenMemory.Provider>
    </MentionLinks>
      <ToastBanner
        toast={s.toast && (inApp || !(s.toast.ideaId || s.toast.thread)) ? s.toast : null}
        onClose={() => dispatch({ type: 'dismissToast' })}
        onOpen={(t) => {
          dispatch({ type: 'dismissToast' });
          if (t.thread) openThread(t.thread);
          else if (t.ideaId) openIdea(t.ideaId);
        }}
      />
      <HandoffSheet handoff={s.handoff} sample={!liveBets} onClose={() => dispatch({ type: 'closeHandoff' })} />
      {showFeedback && <FeedbackButton screenLabel={routeLabel(route)} onSend={sendFeedback} />}
      {inApp && <FeedbackSheet open={feedbackOpen} screenLabel={routeLabel(route)} onSend={sendFeedback} onClose={() => setFeedbackOpen(false)} />}
      {inApp && <InstallSheet open={installOpen} platform={install.platform} onInstall={install.prompt ?? undefined} onClose={() => setInstallOpen(false)} />}
      {inApp && <WelcomeSheet live={live.active} onStartLive={live.active ? undefined : startLive} />}
    </LegScoreContext.Provider>
    </BookHandoffContext.Provider>
    </ShareNoteContext.Provider>
    </SaveContext.Provider>
    </ChromeContext.Provider>
    </AutofillContext.Provider>
  );

  // The real app is the phone layout at every width: on a laptop it's a phone-width column in the
  // middle of the page. The prototype frame and its controls exist only in the demo (no Clerk key),
  // never on the real site (owner, 2026-10-22: a visitor on a laptop got the screen directory).
  if (phone || !PROTOTYPE) {
    return (
      <Box sx={phone ? undefined : { minHeight: '100dvh', bgcolor: '#E9ECF2' }}>
        <Box
          sx={{
            height: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            overflow: 'hidden',
            pt: 'env(safe-area-inset-top)',
            ...(phone ? {} : { maxWidth: COLUMN_WIDTH, mx: 'auto', bgcolor: 'background.default', boxShadow: '0 0 0 1px rgba(14,18,32,0.06), 0 20px 50px rgba(14,18,32,0.12)' }),
          }}
        >
          {body}
          {PROTOTYPE && inApp && !live.active && (route.name === 'tab' || route.name === 'bets') && <MobileDemoButton live={!!s.live} onStart={startLive} onStop={() => dispatch({ type: 'liveStop' })} />}
        </Box>
      </Box>
    );
  }

  return (
    <PhoneFrame aside={<ControlPanel state={s} dispatch={dispatch} go={(r) => void jump(r)} signedIn={signedIn} liveData={live.active} onSignOut={() => void signOut()} />}>
      {body}
    </PhoneFrame>
  );
}

/** The real time, ticking every 30 s while `on` (so Tail / Fade lock at kickoff on an open page). */
function useWallClock(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [on]);
  return now;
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
