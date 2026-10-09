import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import useMediaQuery from '@mui/material/useMediaQuery';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import { MenuContext, PhoneFrame, type NavKey } from './components/chrome';
import { BookHandoffContext } from './components/bet';
import { AutofillContext, SAMPLES } from './components/autofill';
import { FeedScreen } from './screens/FeedScreen';
import { BetIdeaScreen } from './screens/BetIdeaScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { MyBetsScreen } from './screens/MyBetsScreen';
import { CappersScreen } from './screens/CappersScreen';
import { InboxScreen } from './screens/InboxScreen';
import { BoardScreen } from './screens/BoardScreen';
import { ThreadScreen, type ThreadRoot } from './screens/ThreadScreen';
import { SearchScreen } from './screens/SearchScreen';
import { GameScreen, LiveGameScreen } from './screens/GameScreen';
import { isOnGame } from './domain/game';
import { CredentialsScreen, OnboardFollowScreen, SplashScreen, VerifyScreen } from './screens/AuthScreens';
import type { Game, ThreadRef } from './domain/types';
import * as fx from './fixtures';
import { REPLAY, feedFor, replyCount, toast, usePrototype } from './prototype/store';
import { useRoute, type Route } from './prototype/router';
import { ToastBanner, HandoffSheet } from './prototype/overlays';
import { ControlPanel } from './prototype/ControlPanel';
import { FeedbackButton, FeedbackSheet, WelcomeSheet } from './prototype/Welcome';
import { routeLabel } from './prototype/manifest';
import { AuthContext, maskEmail, useAuthAdapter, type AuthResult, type AuthStep } from './auth/types';
import { DemoAuthProvider } from './auth/demo';
import { useLiveCappers } from './live/cappers';
import { AccountScreen } from './screens/AccountScreen';
import { PersonalInfoScreen } from './screens/PersonalInfoScreen';
import { PinChangeScreen, SecurityScreen } from './screens/SecurityScreen';
import { FavoritesScreen } from './screens/FavoritesScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { AccountSettingsContext, shareLink } from './account/types';
import { useDemoAccountSettings } from './account/demo';

const people = [...fx.handicappers, fx.engine, ...fx.users];
const DEFAULT: Route = { name: 'tab', tab: 'feed' };

/**
 * The prototype. main.tsx wraps it in the real (Clerk) auth provider when a
 * publishable key is set; everywhere else — Storybook, no key — it runs on demo auth.
 */
export default function App({ initialSignedIn }: { initialSignedIn?: boolean } = {}) {
  const provided = useContext(AuthContext);
  if (provided) return <Prototype />;
  return (
    <DemoAuthProvider initialSignedIn={initialSignedIn}>
      <Prototype />
    </DemoAuthProvider>
  );
}

function Prototype() {
  const auth = useAuthAdapter();
  const [s, dispatch] = usePrototype();
  const { route, go, replace, back } = useRoute();
  const phone = useMediaQuery('(max-width: 600px)');
  const signedIn = auth.status === 'signedIn';

  // With a real session, handicappers and follows are live (Supabase); otherwise fixtures.
  const live = useLiveCappers(auth, (msg) => dispatch({ type: 'toast', toast: toast('Something went wrong', msg) }));
  const cappers = live.handicappers ?? fx.handicappers;
  const following = live.active ? (live.following ?? []) : s.following;
  const toggleFollow = (id: string) => (live.active ? void live.toggleFollow(id) : dispatch({ type: 'toggleFollow', id }));

  // Account & settings (☰): real (Clerk + Supabase) when main.tsx provides it, demo fixtures otherwise.
  const demoSettings = useDemoAccountSettings();
  const settings = useContext(AccountSettingsContext) ?? demoSettings;
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const openMenu = useCallback(() => go({ name: 'account' }), [go]);

  // Signed-out visitors go through login, then land where their link pointed.
  const next = useRef<Route>(route.name === 'auth' ? DEFAULT : route);
  const [signupFlow, setSignupFlow] = useState(false);
  useEffect(() => {
    if (auth.status === 'signedOut' && route.name !== 'auth') {
      next.current = route;
      replace({ name: 'auth', step: 'welcome' });
    }
  }, [auth.status, route, replace]);

  // Auth requests: busy/error go to the screens as props.
  const [authBusy, setAuthBusy] = useState(false);
  // Messages belong to the step they were raised on, so they vanish when you move on.
  const [message, setMessage] = useState<{ step: string; error?: string; notice?: string } | null>(null);
  const step = route.name === 'auth' ? route.step : null;
  const authError = message && message.step === step ? (message.error ?? null) : null;
  const codeNotice = message && message.step === step ? (message.notice ?? null) : null;
  const run = useCallback(async (at: string, request: Promise<AuthResult>, onOk: (next: AuthStep) => void) => {
    setAuthBusy(true);
    setMessage(null);
    try {
      const r = await request;
      if (r.ok) onOk(r.next);
      else setMessage({ step: at, error: r.error });
    } catch (e) {
      setMessage({ step: at, error: (e as Error)?.message || 'Something went wrong. Try again.' });
    } finally {
      setAuthBusy(false);
    }
  }, []);

  // Navigate after sign-in only once the session is active, so the redirect above doesn't bounce us.
  const [landing, setLanding] = useState<Route | null>(null);
  useEffect(() => {
    if (signedIn && landing) {
      replace(landing);
      setLanding(null);
    }
  }, [signedIn, landing, replace]);
  const finish = (fresh: boolean) => {
    dispatch({ type: 'signIn', fresh });
    setLanding(fresh ? { name: 'auth', step: 'onboard' } : next.current);
  };
  // A real session restored on a login screen (reload, back button) goes straight in.
  useEffect(() => {
    if (auth.kind === 'clerk' && signedIn && !landing && !authBusy && (step === 'welcome' || step === 'login' || step === 'signup')) replace(next.current);
  }, [auth.kind, signedIn, landing, authBusy, step, replace]);

  const signOut = async () => {
    await auth.signOut();
    dispatch({ type: 'signOut' });
  };

  // During a live replay only the moments that have "aired" exist yet.
  const aired = s.live ? new Set(REPLAY.slice(0, s.live.index + 1).map((m) => m.id)) : null;
  const visibleIdeas = aired ? s.ideas.filter((i) => aired.has(i.momentId) || fx.momentById(i.momentId).source.kind === 'x') : s.ideas;
  const count = (ref: ThreadRef) => replyCount(s, ref);

  const openIdea = (id: string) => go({ name: 'idea', id });
  const openThread = (ref: ThreadRef) => go({ name: 'thread', kind: ref.kind, id: ref.id });
  const capperById = (id: string) => cappers.find((h) => h.id === id);
  const nav = (tab: NavKey) => go({ name: 'tab', tab });
  const hasGame = (g: Game) => !!fx.feedIdFor(g);
  const openGame = (g: Game) => {
    const id = fx.feedIdFor(g);
    if (id) go({ name: 'game', id });
  };
  const startLive = () => {
    dispatch({ type: 'liveStart' });
    go({ name: 'tab', tab: 'feed' });
  };

  let screen: ReactNode = null;
  if (auth.status === 'loading') {
    screen = (
      <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
        <CircularProgress aria-label="Loading" />
      </Box>
    );
  } else if (route.name === 'auth') {
    switch (route.step) {
      case 'welcome':
        screen = (
          <SplashScreen
            onCreate={() => {
              setSignupFlow(true);
              setMessage(null);
              go({ name: 'auth', step: 'signup' });
            }}
            onLogin={() => {
              setSignupFlow(false);
              setMessage(null);
              go({ name: 'auth', step: 'login' });
            }}
          />
        );
        break;
      case 'login':
      case 'signup': {
        const signup = route.step === 'signup';
        screen = (
          <CredentialsScreen
            key={route.step}
            mode={route.step}
            busy={authBusy}
            error={authError}
            onEdit={() => authError && setMessage(null)}
            onBack={back}
            onSwitch={() => {
              setSignupFlow(!signup);
              replace({ name: 'auth', step: signup ? 'login' : 'signup' });
            }}
            onSubmit={(c) => {
              setSignupFlow(signup);
              void run(route.step, signup ? auth.signUp(c.name, c.email, c.password) : auth.signIn(c.email, c.password), (n) =>
                n === 'verify' ? go({ name: 'auth', step: 'verify' }) : finish(signup),
              );
            }}
          />
        );
        break;
      }
      case 'verify':
        screen = (
          <VerifyScreen
            mode={signupFlow ? 'signup' : 'login'}
            emailHint={auth.pendingEmail ? maskEmail(auth.pendingEmail) : undefined}
            busy={authBusy}
            error={authError}
            onEdit={() => authError && setMessage(null)}
            notice={codeNotice}
            sampleCode={auth.kind === 'demo' ? SAMPLES.code : undefined}
            onClose={back}
            onSubmit={(code) => void run('verify', auth.verifyCode(code), () => finish(signupFlow))}
            onResend={() => void run('verify', auth.resendCode(), () => setMessage({ step: 'verify', notice: 'We sent a new code.' }))}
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
            onDone={() => replace(next.current)}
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
            onClose={back}
            onShare={() => shareLink(a.inviteUrl)}
            onPhoto={settings.setPhoto}
            onEditHandle={() => go({ name: 'account', page: 'personal' })}
            onEditProfile={() => go({ name: 'account', page: 'personal' })}
            onOpenPersonal={() => go({ name: 'account', page: 'personal' })}
            onOpenSecurity={() => go({ name: 'account', page: 'security' })}
            onOpenPrivacy={() => go({ name: 'account', page: 'privacy' })}
            onOpenFavorites={() => go({ name: 'account', page: 'favorites' })}
            onFeedback={() => setFeedbackOpen(true)}
            onSignOut={() => void signOut()}
          />
        );
    }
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
      <LiveGameScreen key={`${route.id}-live`} {...props} start={fx.firstPlayOf(feed, 3)} />
    ) : (
      <GameScreen key={route.id} {...props} onWatchReplay={() => go({ name: 'game', id: route.id, live: true })} />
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
        screen = <BoardScreen ideas={visibleIdeas} handicappers={cappers} onOpenIdea={(i) => openIdea(i.id)} onOpenGame={openGame} hasGame={hasGame} onNavigate={nav} />;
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
      case 'inbox':
        screen = (
          <InboxScreen
            notices={s.notices}
            now={s.now}
            onNavigate={nav}
            onOpen={(n) => {
              dispatch({ type: 'readNotice', id: n.id });
              if (n.ideaId) openIdea(n.ideaId);
              else if (n.handicapperId) go({ name: 'capper', id: n.handicapperId });
            }}
          />
        );
        break;
      case 'bets':
        screen = (
          <MyBetsScreen
            tailed={s.ideas.filter((i) => i.myVote === 'tail')}
            following={cappers.filter((h) => following.includes(h.id))}
            onOpenIdea={(i) => openIdea(i.id)}
            onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
            onNavigate={nav}
            onSignOut={() => void signOut()}
          />
        );
        break;
    }
  }

  const inApp = signedIn && route.name !== 'auth';
  const showFeedback = inApp && (route.name === 'tab' || route.name === 'capper');
  const body = (
    <AutofillContext.Provider value>
    <MenuContext.Provider value={openMenu}>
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
    </MenuContext.Provider>
    </AutofillContext.Provider>
  );

  if (phone) {
    return (
      <Box sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', pt: 'env(safe-area-inset-top)' }}>
        {body}
        {inApp && route.name === 'tab' && <MobileDemoButton live={!!s.live} onStart={startLive} onStop={() => dispatch({ type: 'liveStop' })} />}
      </Box>
    );
  }

  return (
    <PhoneFrame aside={<ControlPanel state={s} dispatch={dispatch} go={go} signedIn={signedIn} liveData={live.active} onSignOut={() => void signOut()} />}>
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
