import { useEffect, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Stack from '@mui/material/Stack';
import useMediaQuery from '@mui/material/useMediaQuery';
import PlayArrowRounded from '@mui/icons-material/PlayArrowRounded';
import StopRounded from '@mui/icons-material/StopRounded';
import { PhoneFrame, type NavKey } from './components/chrome';
import { BookHandoffContext } from './components/bet';
import { AutofillContext } from './components/autofill';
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
import { REPLAY, feedFor, replyCount, usePrototype } from './prototype/store';
import { useRoute, type Route } from './prototype/router';
import { ToastBanner, HandoffSheet } from './prototype/overlays';
import { ControlPanel } from './prototype/ControlPanel';
import { FeedbackButton, WelcomeSheet } from './prototype/Welcome';
import { routeLabel } from './prototype/manifest';

const people = [...fx.handicappers, fx.engine, ...fx.users];
const DEFAULT: Route = { name: 'tab', tab: 'feed' };

export default function App({ initialSignedIn }: { initialSignedIn?: boolean } = {}) {
  const [s, dispatch] = usePrototype(initialSignedIn);
  const { route, go, replace, back } = useRoute();
  const phone = useMediaQuery('(max-width: 600px)');

  // Signed-out visitors go through login, then land where their link pointed.
  const next = useRef<Route>(route.name === 'auth' ? DEFAULT : route);
  const [signupFlow, setSignupFlow] = useState(false);
  useEffect(() => {
    if (!s.signedIn && route.name !== 'auth') {
      next.current = route;
      replace({ name: 'auth', step: 'welcome' });
    }
  }, [s.signedIn, route, replace]);

  // During a live replay only the moments that have "aired" exist yet.
  const aired = s.live ? new Set(REPLAY.slice(0, s.live.index + 1).map((m) => m.id)) : null;
  const visibleIdeas = aired ? s.ideas.filter((i) => aired.has(i.momentId) || fx.momentById(i.momentId).source.kind === 'x') : s.ideas;
  const count = (ref: ThreadRef) => replyCount(s, ref);

  const openIdea = (id: string) => go({ name: 'idea', id });
  const openThread = (ref: ThreadRef) => go({ name: 'thread', kind: ref.kind, id: ref.id });
  const capperById = (id: string) => fx.handicappers.find((h) => h.id === id);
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
  if (route.name === 'auth') {
    switch (route.step) {
      case 'welcome':
        screen = (
          <SplashScreen
            onCreate={() => {
              setSignupFlow(true);
              go({ name: 'auth', step: 'signup' });
            }}
            onLogin={() => {
              setSignupFlow(false);
              go({ name: 'auth', step: 'login' });
            }}
          />
        );
        break;
      case 'login':
      case 'signup':
        screen = (
          <CredentialsScreen
            key={route.step}
            mode={route.step}
            onBack={back}
            onSwitch={() => {
              setSignupFlow(route.step === 'login');
              replace({ name: 'auth', step: route.step === 'login' ? 'signup' : 'login' });
            }}
            onSubmit={() => go({ name: 'auth', step: 'verify' })}
          />
        );
        break;
      case 'verify':
        screen = (
          <VerifyScreen
            onClose={back}
            onVerified={() => {
              dispatch({ type: 'signIn', fresh: signupFlow });
              replace(signupFlow ? { name: 'auth', step: 'onboard' } : next.current);
            }}
          />
        );
        break;
      case 'onboard':
        screen = (
          <OnboardFollowScreen
            handicappers={fx.handicappers}
            ideas={s.ideas}
            following={s.following}
            onToggle={(id) => dispatch({ type: 'toggleFollow', id })}
            onDone={() => replace(next.current)}
          />
        );
        break;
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
        handicappers={fx.handicappers}
        ideas={visibleIdeas}
        users={fx.users}
        following={s.following}
        onCancel={back}
        onToggleFollow={(id) => dispatch({ type: 'toggleFollow', id })}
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
    const h = capperById(route.id) ?? fx.handicappers[0];
    screen = (
      <ProfileScreen
        key={h.id}
        handicapper={h}
        ideas={visibleIdeas}
        moments={fx.moments.filter((m) => !aired || aired.has(m.id) || m.source.kind === 'x')}
        episode={fx.episode}
        videoAt={fx.videoAt}
        now={s.now}
        isFollowing={s.following.includes(h.id)}
        onBack={back}
        onFollow={() => dispatch({ type: 'toggleFollow', id: h.id })}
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
            handicappers={fx.handicappers}
            people={people}
            episode={fx.episode}
            videoAt={fx.videoAt}
            now={s.now}
            initialTab={s.live ? 'live' : 'following'}
            following={s.following}
            onOpenIdea={(i) => openIdea(i.id)}
            onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
            onOpenThread={openThread}
            onSearch={() => go({ name: 'search' })}
            onNavigate={nav}
          />
        );
        break;
      case 'board':
        screen = <BoardScreen ideas={visibleIdeas} handicappers={fx.handicappers} onOpenIdea={(i) => openIdea(i.id)} onOpenGame={openGame} hasGame={hasGame} onNavigate={nav} />;
        break;
      case 'cappers':
        screen = (
          <CappersScreen
            handicappers={fx.handicappers}
            ideas={visibleIdeas}
            following={s.following}
            onToggleFollow={(h) => dispatch({ type: 'toggleFollow', id: h.id })}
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
            following={fx.handicappers.filter((h) => s.following.includes(h.id))}
            onOpenIdea={(i) => openIdea(i.id)}
            onOpenHandicapper={(h) => go({ name: 'capper', id: h.id })}
            onNavigate={nav}
            onSignOut={() => dispatch({ type: 'signOut' })}
          />
        );
        break;
    }
  }

  const inApp = s.signedIn && route.name !== 'auth';
  const showFeedback = inApp && (route.name === 'tab' || route.name === 'capper');
  const body = (
    <AutofillContext.Provider value>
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
      {inApp && <WelcomeSheet onStartLive={startLive} />}
    </BookHandoffContext.Provider>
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

  return <PhoneFrame aside={<ControlPanel state={s} dispatch={dispatch} go={go} />}>{body}</PhoneFrame>;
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
