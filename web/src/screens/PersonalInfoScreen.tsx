import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import InputAdornment from '@mui/material/InputAdornment';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AlternateEmailRounded from '@mui/icons-material/AlternateEmailRounded';
import CakeOutlined from '@mui/icons-material/CakeOutlined';
import MailOutlineRounded from '@mui/icons-material/MailOutlineRounded';
import PersonOutlineRounded from '@mui/icons-material/PersonOutlineRounded';
import PhoneIphoneRounded from '@mui/icons-material/PhoneIphoneRounded';
import {
  BackButton,
  BigTitle,
  CodeStep,
  ConfirmSheet,
  Field,
  PageState,
  Pill,
  SectionDivider,
  SectionHeader,
  SettingsPage,
  SettingsRow,
  StatusLine,
} from '../components/settings';
import {
  MESSAGES,
  formatContact,
  isEmailAddress,
  isLastLogin,
  isPhoneDigits,
  maskContact,
  normalizeHandle,
  phoneDigits,
  type AccountSnapshot,
  type Contact,
  type ContactKind,
  type HandleCheck,
  type Result,
} from '../account/types';

export type PersonalView =
  | { k: 'list' }
  | { k: 'name' }
  | { k: 'handle' }
  | { k: 'add'; kind: ContactKind; step: 'enter' | 'code'; value: string }
  /** Clerk wants a fresh code before this change: confirm, then retry `then`. */
  | { k: 'reverify'; sentTo: string; then: { kind: 'add'; contact: ContactKind; value: string } | { kind: 'remove'; id: string } };

const typedPhone = (d: string) => (d.length <= 3 ? d : d.length <= 6 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`);
const valueOf = (kind: ContactKind, typed: string) => (kind === 'phone' ? `+1${phoneDigits(typed)}` : typed.trim().toLowerCase());

/**
 * Personal information: name, @handle, the 21+ flag (never the birthday), and
 * the phones/emails you log in with. Adding one sends it a code; the last way to
 * log in can't be removed.
 */
export function PersonalInfoScreen({
  account,
  initialView = { k: 'list' },
  initialError = null,
  initialNotice = null,
  demoHint = false,
  onBack,
  onRename,
  onCheckHandle,
  onSetHandle,
  onAddContact,
  onVerifyContact,
  onResendCode,
  onCancelAdd,
  onRemoveContact,
  onStartReverify,
  onVerifyReverify,
}: {
  account: AccountSnapshot;
  initialView?: PersonalView;
  /** Error to show on the starting view (stories). */
  initialError?: string | null;
  initialNotice?: string | null;
  demoHint?: boolean;
  onBack?: () => void;
  onRename?: (first: string, last: string) => Promise<Result>;
  onCheckHandle?: (handle: string) => Promise<HandleCheck>;
  onSetHandle?: (handle: string) => Promise<Result>;
  onAddContact?: (kind: ContactKind, value: string) => Promise<Result>;
  onVerifyContact?: (code: string) => Promise<Result>;
  onResendCode?: () => Promise<Result>;
  onCancelAdd?: () => void;
  onRemoveContact?: (id: string) => Promise<Result>;
  onStartReverify?: () => Promise<{ ok: true; to: string } | { ok: false; error: string }>;
  onVerifyReverify?: (code: string) => Promise<Result>;
}) {
  const [view, setView] = useState<PersonalView>(initialView);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);
  const [removing, setRemoving] = useState<Contact | null>(null);
  const [step, setStep] = useState(0); // remounts code steps after a resend / retry

  const go = (v: PersonalView, n: string | null = null) => {
    setView(v);
    setError(null);
    setNotice(n);
  };
  const call = async <T,>(f: () => Promise<T>) => {
    setBusy(true);
    setError(null);
    try {
      return await f();
    } finally {
      setBusy(false);
    }
  };
  const reverifyThen = async (then: Extract<PersonalView, { k: 'reverify' }>['then']) => {
    const r = await call(() => onStartReverify?.() ?? Promise.resolve({ ok: false as const, error: 'Can’t confirm it’s you right now.' }));
    if (r.ok) go({ k: 'reverify', sentTo: r.to, then });
    else setError(r.error);
  };

  const add = async (kind: ContactKind, value: string) => {
    const r = await call(() => onAddContact?.(kind, value) ?? Promise.resolve<Result>({ ok: true }));
    if (r.ok) {
      go({ k: 'add', kind, step: 'code', value });
      setStep((s) => s + 1);
    } else if (r.reverify) await reverifyThen({ kind: 'add', contact: kind, value });
    else setError(r.error);
  };
  const remove = async (c: Contact) => {
    const r = await call(() => onRemoveContact?.(c.id) ?? Promise.resolve<Result>({ ok: true }));
    if (r.ok) {
      setRemoving(null);
      go({ k: 'list' }, `${c.kind === 'phone' ? 'Phone' : 'Email'} removed.`);
    } else if (r.reverify) {
      setRemoving(null);
      await reverifyThen({ kind: 'remove', id: c.id });
    } else setError(r.error);
  };

  // ---- sub-views ----------------------------------------------------------------------------

  if (view.k === 'name') {
    return (
      <EditName
        first={account.firstName}
        last={account.lastName}
        busy={busy}
        error={error}
        onBack={() => go({ k: 'list' })}
        onSave={async (f, l) => {
          const r = await call(() => onRename?.(f, l) ?? Promise.resolve<Result>({ ok: true }));
          if (r.ok) go({ k: 'list' }, 'Name updated.');
          else setError(r.error);
        }}
      />
    );
  }
  if (view.k === 'handle') {
    return (
      <EditHandle
        current={account.handle}
        busy={busy}
        error={error}
        onCheck={onCheckHandle}
        onBack={() => go({ k: 'list' })}
        onSave={async (h) => {
          const r = await call(() => onSetHandle?.(h) ?? Promise.resolve<Result>({ ok: true }));
          if (r.ok) go({ k: 'list' }, `You’re @${h} now.`);
          else setError(r.error);
        }}
      />
    );
  }
  if (view.k === 'add' && view.step === 'enter') {
    return <AddContact kind={view.kind} initialValue={view.value} busy={busy} error={error} onEdit={() => setError(null)} onBack={() => go({ k: 'list' })} onNext={(v) => void add(view.kind, v)} />;
  }
  if (view.k === 'add' && view.step === 'code') {
    return (
      <CodeStep
        key={step}
        title={view.kind === 'phone' ? 'Confirm your phone' : 'Confirm your email'}
        sentTo={maskContact({ kind: view.kind, value: view.value })}
        busy={busy}
        error={error}
        notice={notice}
        demoHint={demoHint}
        onBack={() => {
          onCancelAdd?.();
          go({ k: 'add', kind: view.kind, step: 'enter', value: view.value });
        }}
        onResend={async () => {
          const r = await call(() => onResendCode?.() ?? Promise.resolve<Result>({ ok: true }));
          if (r.ok) setNotice('We sent a new code.');
          else setError(r.error);
        }}
        onSubmit={async (code) => {
          const r = await call(() => onVerifyContact?.(code) ?? Promise.resolve<Result>({ ok: true }));
          if (r.ok) go({ k: 'list' }, `${view.kind === 'phone' ? 'Phone' : 'Email'} added. You can log in with it now.`);
          else setError(r.error);
        }}
      />
    );
  }
  if (view.k === 'reverify') {
    return (
      <CodeStep
        title="Confirm it’s you"
        sentTo={view.sentTo}
        busy={busy}
        error={error}
        demoHint={demoHint}
        onBack={() => go({ k: 'list' })}
        onSubmit={async (code) => {
          const r = await call(() => onVerifyReverify?.(code) ?? Promise.resolve<Result>({ ok: true }));
          if (!r.ok) return setError(r.error);
          const t = view.then;
          if (t.kind === 'add') await add(t.contact, t.value);
          else {
            const c = account.contacts.find((x) => x.id === t.id);
            if (c) await remove(c);
            else go({ k: 'list' });
          }
        }}
      />
    );
  }

  // ---- the list --------------------------------------------------------------------------------

  const header = { left: <BackButton onClick={onBack} />, title: 'Personal information' };
  if (account.status !== 'ready') {
    return (
      <SettingsPage {...header}>
        <PageState status={account.status} error={account.error} />
      </SettingsPage>
    );
  }
  const phones = account.contacts.filter((c) => c.kind === 'phone');
  const emails = account.contacts.filter((c) => c.kind === 'email');
  const contactRow = (c: Contact) => {
    const last = isLastLogin(account.contacts, c.id);
    return (
      <Box key={c.id}>
        <SettingsRow
          icon={c.kind === 'phone' ? <PhoneIphoneRounded /> : <MailOutlineRounded />}
          label={c.kind === 'phone' ? 'Phone' : 'Email'}
          sub={formatContact(c)}
          end={
            <Pill tone="danger" size="small" disabled={last} onClick={() => { setError(null); setRemoving(c); }} aria-label={`Remove ${formatContact(c)}`}>
              Remove
            </Pill>
          }
        />
        {last && <Typography variant="body2" sx={{ color: 'text.secondary', mt: -0.75, mb: 1, pl: 5.5 }}>{MESSAGES.lastContact}</Typography>}
      </Box>
    );
  };

  return (
    <SettingsPage {...header}>
      <StatusLine tone="ok" sx={{ mt: 0, mb: 1 }}>{notice}</StatusLine>
      <SectionHeader title="Personal" sub="How you show up to other people on Handicap Follower." />
      <SettingsRow icon={<PersonOutlineRounded />} label="Name" value={`${account.firstName} ${account.lastName}`.trim() || 'Add'} chevron onClick={() => go({ k: 'name' })} />
      <SettingsRow icon={<AlternateEmailRounded />} label="Handle" value={account.handle ? `@${account.handle}` : 'Pick one'} chevron onClick={() => go({ k: 'handle' })} />
      <SettingsRow
        icon={<CakeOutlined />}
        label="Birthday"
        value={account.ageVerified ? '21+ verified' : 'Not confirmed'}
        sub="Private. Can’t be changed."
      />

      <SectionDivider />

      <SectionHeader title="Contact" sub="We use this to log you in with a code. Nobody else sees it." />
      {phones.map(contactRow)}
      {emails.map(contactRow)}
      {!account.contacts.length && <StatusLine tone="info">No phone or email yet.</StatusLine>}
      <StatusLine tone="error">{!removing ? error : null}</StatusLine>
      <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
        <Pill tone="secondary" size="small" onClick={() => go({ k: 'add', kind: 'phone', step: 'enter', value: '' })}>Add phone</Pill>
        <Pill tone="secondary" size="small" onClick={() => go({ k: 'add', kind: 'email', step: 'enter', value: '' })}>Add email</Pill>
      </Stack>

      <ConfirmSheet
        open={!!removing}
        title={removing ? `Remove ${formatContact(removing)}?` : ''}
        body="You won’t be able to log in with it any more."
        confirm="Remove"
        busy={busy}
        error={removing ? error : null}
        onConfirm={() => removing && void remove(removing)}
        onClose={() => setRemoving(null)}
      />
    </SettingsPage>
  );
}

function EditName({ first, last, busy, error, onBack, onSave }: { first: string; last: string; busy: boolean; error: string | null; onBack: () => void; onSave: (f: string, l: string) => void }) {
  const [f, setF] = useState(first);
  const [l, setL] = useState(last);
  const changed = f.trim() !== first || l.trim() !== last;
  return (
    <SettingsPage
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth busy={busy} busyLabel="Saving" disabled={!f.trim() || !changed} onClick={() => onSave(f.trim(), l.trim())}>Save</Pill>}
    >
      <BigTitle sx={{ mt: 1 }}>Your name</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1.25 }}>This is the name people see on your takes and comments.</Typography>
      <Stack spacing={2} sx={{ mt: 3 }}>
        <Field label="First name" value={f} onChange={(e) => setF(e.target.value.slice(0, 40))} autoComplete="given-name" autoFocus disabled={busy} />
        <Field label="Last name" value={l} onChange={(e) => setL(e.target.value.slice(0, 40))} autoComplete="family-name" disabled={busy} />
      </Stack>
      <StatusLine tone="error">{error}</StatusLine>
    </SettingsPage>
  );
}

function EditHandle({ current, busy, error, onCheck, onBack, onSave }: {
  current: string | null;
  busy: boolean;
  error: string | null;
  onCheck?: (h: string) => Promise<HandleCheck>;
  onBack: () => void;
  onSave: (h: string) => void;
}) {
  const [typed, setTyped] = useState(current ?? '');
  const h = normalizeHandle(typed);
  const [check, setCheck] = useState<{ for: string; result: HandleCheck } | null>(null);
  const checker = useRef(onCheck);
  checker.current = onCheck;
  useEffect(() => {
    if (!checker.current || !h) return;
    let live = true;
    const t = setTimeout(() => void checker.current?.(h).then((result) => live && setCheck({ for: h, result })), 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [h]);
  const result = check?.for === h ? check.result : null;
  const status =
    !h ? null
    : result === 'available' ? { tone: 'ok' as const, text: `@${h} is available.` }
    : result === 'taken' ? { tone: 'error' as const, text: MESSAGES.handleTaken }
    : result === 'invalid' ? { tone: 'error' as const, text: MESSAGES.handleInvalid }
    : result === 'yours' ? { tone: 'info' as const, text: 'That’s your handle now.' }
    : result === 'error' ? { tone: 'error' as const, text: 'Couldn’t check that handle. Try again.' }
    : { tone: 'info' as const, text: 'Checking…' };
  return (
    <SettingsPage
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth busy={busy} busyLabel="Saving" disabled={result !== 'available'} onClick={() => onSave(h)}>Save</Pill>}
    >
      <BigTitle sx={{ mt: 1 }}>Your @handle</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1.25 }}>3–20 letters, numbers or underscores, starting with a letter.</Typography>
      <Field
        sx={{ mt: 3 }}
        label="Handle"
        value={h}
        onChange={(e) => setTyped(e.target.value)}
        autoFocus
        disabled={busy}
        slotProps={{ input: { startAdornment: <InputAdornment position="start">@</InputAdornment> }, htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } }}
      />
      {status && <StatusLine tone={status.tone}>{status.text}</StatusLine>}
      <StatusLine tone="error">{error}</StatusLine>
    </SettingsPage>
  );
}

function AddContact({ kind, initialValue, busy, error, onEdit, onBack, onNext }: {
  kind: ContactKind;
  initialValue: string;
  busy: boolean;
  error: string | null;
  onEdit: () => void;
  onBack: () => void;
  onNext: (value: string) => void;
}) {
  const [typed, setTyped] = useState(kind === 'phone' ? phoneDigits(initialValue) : initialValue);
  const valid = kind === 'phone' ? isPhoneDigits(typed) : isEmailAddress(typed);
  const submit = () => valid && onNext(valueOf(kind, typed));
  return (
    <SettingsPage
      left={<BackButton onClick={onBack} disabled={busy} />}
      footer={<Pill fullWidth busy={busy} busyLabel="Sending a code" disabled={!valid} onClick={submit}>Next</Pill>}
    >
      <BigTitle sx={{ mt: 1 }}>{kind === 'phone' ? 'Add a phone' : 'Add an email'}</BigTitle>
      <Typography sx={{ color: 'text.secondary', mt: 1.25 }}>We’ll send a code to confirm it’s yours. Then you can log in with it.</Typography>
      <Box component="form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {kind === 'phone' ? (
          <Field
            sx={{ mt: 3 }}
            label="Phone number"
            value={typedPhone(typed)}
            onChange={(e) => { onEdit(); setTyped(phoneDigits(e.target.value)); }}
            autoFocus
            disabled={busy}
            error={!!error}
            slotProps={{ input: { startAdornment: <InputAdornment position="start">+1</InputAdornment> }, htmlInput: { inputMode: 'tel', autoComplete: 'tel-national' } }}
          />
        ) : (
          <Field
            sx={{ mt: 3 }}
            label="Email"
            type="email"
            value={typed}
            onChange={(e) => { onEdit(); setTyped(e.target.value.trim()); }}
            autoFocus
            disabled={busy}
            error={!!error}
            slotProps={{ htmlInput: { inputMode: 'email', autoComplete: 'email', autoCapitalize: 'none' } }}
          />
        )}
      </Box>
      <StatusLine tone="error">{error}</StatusLine>
    </SettingsPage>
  );
}
