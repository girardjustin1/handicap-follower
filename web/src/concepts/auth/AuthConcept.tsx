/**
 * CONCEPT: passwordless log-in / sign-up in a big-type, lots-of-space style.
 * Approved and shipped: the building blocks now live in components/authKit.tsx and
 * the real steps in src/screens (Splash, EnterInfo, Code, Onboard). This file keeps
 * what is still concept-only (Flow A: remembered accounts, code method) and thin
 * wrappers that give the shipped screens the concept's local "any code but 000000"
 * behaviour, so these stories keep working without duplicating the screens.
 */
import { useId, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import AddRounded from '@mui/icons-material/AddRounded';
import ChatBubbleOutlineRounded from '@mui/icons-material/ChatBubbleOutlineRounded';
import ChevronRightRounded from '@mui/icons-material/ChevronRightRounded';
import MailOutlineRounded from '@mui/icons-material/MailOutlineRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import type { BetIdea, Handicapper } from '../../domain/types';
import { PersonAvatar } from '../../components/social';
import { AppIcon, BackButton, Page, Pill, Title } from '../../components/authKit';
import { CodeScreen } from '../../screens/CodeScreen';
import { EnterInfoScreen as ShippedEnterInfo } from '../../screens/EnterInfoScreen';
import { OnboardFollowScreen, SuccessScreen } from '../../screens/OnboardScreens';
import { SplashScreen } from '../../screens/SplashScreen';
import {
  RESEND_AFTER,
  WRONG_CODE,
  maskEmail,
  maskPhone,
  type CodeMethod,
  type InfoMode,
  type RememberedAccount,
} from './authConceptLogic';

export { Pill, SplashScreen, SuccessScreen as HelloScreen };

// ---- A1 · choose an account --------------------------------------------------------------------

function AccountRow({ icon, title, sub, onClick }: { icon: ReactNode; title: string; sub?: string; onClick?: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(t) => ({
        width: 'calc(100% + 24px)', mx: -1.5, px: 1.5, py: 1.5, gap: 1.75, borderRadius: '14px', justifyContent: 'flex-start', textAlign: 'left',
        '&:hover': { bgcolor: t.palette.background.subtle },
        '&.Mui-focusVisible': { outline: `2px solid ${t.palette.primary.main}` },
      })}
    >
      <Box aria-hidden sx={{ display: 'flex' }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.01em' }} noWrap>{title}</Typography>
        {sub && <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>{sub}</Typography>}
      </Box>
      <ChevronRightRounded sx={{ color: 'text.secondary' }} />
    </ButtonBase>
  );
}

export function ChooseAccountScreen({ accounts, onPick, onOther, onMenu }: {
  accounts: RememberedAccount[];
  onPick?: (a: RememberedAccount) => void;
  onOther?: () => void;
  onMenu?: () => void;
}) {
  return (
    <Page left={<AppIcon />} right={<IconButton aria-label="More options" size="large" onClick={onMenu} sx={{ color: 'text.primary' }}><MoreHorizRounded /></IconButton>}>
      <Title sx={{ mt: 2.5, mb: 2.5 }}>Choose an account</Title>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.5 }}>
        {accounts.map((a) => (
          <li key={a.person.id}>
            <AccountRow
              icon={<PersonAvatar person={a.person} size={48} />}
              title={`@${a.person.handle}`}
              sub={maskEmail(a.email)}
              onClick={() => onPick?.(a)}
            />
          </li>
        ))}
        <li>
          <AccountRow
            icon={<Box sx={{ width: 48, height: 48, borderRadius: 24, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', flexShrink: 0 }}><AddRounded /></Box>}
            title="Sign in to another account"
            onClick={onOther}
          />
        </li>
      </Box>
    </Page>
  );
}

// ---- A2 · how to get the code ---------------------------------------------------------------------

function MethodCard({ value, label, detail, icon, checked }: { value: CodeMethod; label: string; detail: string; icon: ReactNode; checked: boolean }) {
  return (
    <Box
      component="label"
      sx={(t) => ({
        display: 'flex', alignItems: 'center', gap: 2, pl: 2.25, pr: 1, py: 1.75, borderRadius: '14px', cursor: 'pointer',
        border: 2, borderColor: checked ? t.palette.text.primary : alpha(t.palette.text.primary, 0.12),
        '&:has(input:focus-visible)': { outline: `2px solid ${t.palette.primary.main}`, outlineOffset: 2 },
      })}
    >
      <Box sx={{ width: 40, height: 40, borderRadius: 20, bgcolor: 'background.subtle', display: 'grid', placeItems: 'center', flexShrink: 0 }}>{icon}</Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 800, fontSize: 17 }}>{label}</Typography>
        <Typography variant="body2" noWrap sx={{ color: 'text.secondary' }}>{detail}</Typography>
      </Box>
      <Radio value={value} sx={{ color: 'text.secondary', '&.Mui-checked': { color: 'text.primary' } }} />
    </Box>
  );
}

export function CodeMethodScreen({ account, initialMethod = 'email', onBack, onNext, onOther }: {
  account: RememberedAccount;
  initialMethod?: CodeMethod;
  onBack?: () => void;
  onNext?: (method: CodeMethod) => void;
  onOther?: () => void;
}) {
  const [method, setMethod] = useState<CodeMethod>(initialMethod);
  const titleId = useId();
  return (
    <Page
      left={<BackButton onClick={onBack} />}
      footer={
        <Stack direction="row" spacing={1.5}>
          <Pill tone="secondary" fullWidth onClick={onOther} sx={{ fontSize: 15, px: 1.5 }}>Verify another way</Pill>
          <Pill fullWidth onClick={() => onNext?.(method)}>Next</Pill>
        </Stack>
      }
    >
      <Title id={titleId} sx={{ mt: 1, mb: 3 }}>Get a code to log into your account</Title>
      <RadioGroup aria-labelledby={titleId} name="code-method" value={method} onChange={(e) => setMethod(e.target.value as CodeMethod)} sx={{ gap: 1.5 }}>
        <MethodCard value="email" label="Email" detail={maskEmail(account.email)} icon={<MailOutlineRounded fontSize="small" />} checked={method === 'email'} />
        {account.phone && <MethodCard value="text" label="Text" detail={maskPhone(account.phone)} icon={<ChatBubbleOutlineRounded fontSize="small" />} checked={method === 'text'} />}
      </RadioGroup>
    </Page>
  );
}

// ---- A3 / B3 · enter the code (shipped CodeScreen + the concept's local check) ------------------

export function EnterCodeScreen({ destination, initialCode = '', initialError = null, initialSeconds = RESEND_AFTER, onBack, onHelp, onResend, onVerified }: {
  /** Masked email or phone, shown in the title. */
  destination: string;
  initialCode?: string;
  initialError?: string | null;
  /** Seconds left before "Resend code" unlocks. 0 = available now. */
  initialSeconds?: number;
  /** Kept for the concept stories; the shipped screen always shows the help link. */
  showHelpLink?: boolean;
  onBack?: () => void;
  onHelp?: () => void;
  onResend?: () => void;
  /** A full code that isn't 000000 was entered. */
  onVerified?: (code: string) => void;
}) {
  const [error, setError] = useState<string | null>(initialError);
  return (
    <CodeScreen
      destination={destination}
      via={destination.includes('@') ? 'email' : 'text'}
      initialCode={initialCode}
      initialSeconds={initialSeconds}
      error={error}
      sampleCode="123456"
      onEdit={() => setError(null)}
      onBack={onBack}
      onHelp={onHelp}
      onResend={() => { setError(null); onResend?.(); }}
      onSubmit={(code) => (code === WRONG_CODE ? setError('That code didn’t work. Check it and try again.') : onVerified?.(code))}
    />
  );
}

// ---- B2 · enter your info (shipped screen, concept's callback shape) -------------------------------

export function EnterInfoScreen({ initialMode = 'phone', initialValue = '', onBack, onHelp, onTerms, onNext }: {
  initialMode?: InfoMode;
  initialValue?: string;
  onBack?: () => void;
  onHelp?: () => void;
  onTerms?: () => void;
  onNext?: (mode: InfoMode, value: string) => void;
}) {
  return <ShippedEnterInfo initialMode={initialMode} initialValue={initialValue} onBack={onBack} onHelp={onHelp} onTerms={onTerms} onNext={(id) => onNext?.(id.kind, id.value)} />;
}

// ---- B4 · pick who to follow (shipped screen + local state) ---------------------------------------

export function PickFollowScreen({ handicappers, ideas, initialFollowing = [], onContinue }: {
  handicappers: Handicapper[];
  ideas: BetIdea[];
  initialFollowing?: string[];
  onContinue?: (following: string[]) => void;
}) {
  const [following, setFollowing] = useState<string[]>(initialFollowing);
  const toggle = (id: string) => setFollowing((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  return <OnboardFollowScreen handicappers={handicappers} ideas={ideas} following={following} onToggle={toggle} onDone={() => onContinue?.(following)} />;
}

// ---- clickable flows ------------------------------------------------------------------------

type StepA = 'choose' | 'method' | 'code' | 'other' | 'otherCode' | 'hello';

/** Flow A: returning user on a device that remembers accounts. */
export function FlowReturning({ accounts }: { accounts: RememberedAccount[] }) {
  const [step, setStep] = useState<StepA>('choose');
  const [account, setAccount] = useState<RememberedAccount>(accounts[0]);
  const [destination, setDestination] = useState('');
  /** Came in through "Sign in to another account", so there's no remembered handle. */
  const [viaOther, setViaOther] = useState(false);

  switch (step) {
    case 'choose':
      return <ChooseAccountScreen accounts={accounts} onPick={(a) => { setAccount(a); setViaOther(false); setStep('method'); }} onOther={() => { setViaOther(true); setStep('other'); }} />;
    case 'method':
      return (
        <CodeMethodScreen
          key={account.person.id}
          account={account}
          onBack={() => setStep('choose')}
          onOther={() => { setViaOther(true); setStep('other'); }}
          onNext={(m) => { setDestination(m === 'email' ? maskEmail(account.email) : maskPhone(account.phone ?? '')); setStep('code'); }}
        />
      );
    case 'code':
      return <EnterCodeScreen destination={destination} onBack={() => setStep('method')} onVerified={() => setStep('hello')} />;
    case 'other':
      return (
        <EnterInfoScreen
          onBack={() => setStep('choose')}
          onNext={(mode, v) => { setDestination(mode === 'email' ? maskEmail(v) : maskPhone(v)); setStep('otherCode'); }}
        />
      );
    case 'otherCode':
      return <EnterCodeScreen destination={destination} showHelpLink onBack={() => setStep('other')} onVerified={() => setStep('hello')} />;
    case 'hello':
      return <SuccessScreen title={viaOther ? 'Hello!' : `Hello @${account.person.handle}!`} onReplay={() => { setViaOther(false); setStep('choose'); }} />;
  }
}

type StepB = 'splash' | 'info' | 'code' | 'follow' | 'hello';

/** Flow B: new or logged-out user. */
export function FlowNew({ handicappers, ideas }: { handicappers: Handicapper[]; ideas: BetIdea[] }) {
  const [step, setStep] = useState<StepB>('splash');
  const [destination, setDestination] = useState('');
  const [info, setInfo] = useState<{ mode: InfoMode; value: string }>({ mode: 'phone', value: '' });

  switch (step) {
    case 'splash':
      return <SplashScreen onStart={() => setStep('info')} />;
    case 'info':
      return (
        <EnterInfoScreen
          key={info.mode}
          initialMode={info.mode}
          initialValue={info.value}
          onBack={() => setStep('splash')}
          onNext={(mode, value) => { setInfo({ mode, value }); setDestination(mode === 'email' ? maskEmail(value) : maskPhone(value)); setStep('code'); }}
        />
      );
    case 'code':
      return <EnterCodeScreen destination={destination} showHelpLink onBack={() => setStep('info')} onVerified={() => setStep('follow')} />;
    case 'follow':
      return <PickFollowScreen handicappers={handicappers} ideas={ideas} onContinue={() => setStep('hello')} />;
    case 'hello':
      return <SuccessScreen title="You’re all set!" subtitle="Taking you to your feed…" onReplay={() => { setInfo({ mode: 'phone', value: '' }); setStep('splash'); }} />;
  }
}
